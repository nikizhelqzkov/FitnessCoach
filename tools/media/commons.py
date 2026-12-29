"""Real exercise clips with free licences from Wikimedia Commons.

python commons.py search [exerciseId...]       candidates + frame sheets in out/candidates (without ids: only exercises not searched yet),
                                               gallery out/candidates/index.html
python commons.py look "File:…" [from] [to]   12 frames of a Commons clip (whole clip or between two seconds) to pick the trim
python commons.py build                        downloads the clips chosen in sources.json and encodes them for the app
"""

import hashlib
import html
import http.client
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import imageio_ffmpeg
import truststore

truststore.inject_into_ssl()

HERE = Path(__file__).resolve().parent
CANDIDATES = HERE / "out" / "candidates"
DOWNLOADS = HERE / "out" / "downloads"
MEDIA = HERE.parents[1] / "packages" / "content" / "media"
VIDEO = MEDIA / "video"
MANIFEST = MEDIA / "videos.json"
SOURCES = HERE / "sources.json"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
API = "https://commons.wikimedia.org/w/api.php"
USER_AGENT = "FitnessCoach-media/1.0 (https://github.com/nikizhelqzkov/FitnessCoach)"
FREE_LICENSE = re.compile(r"^(CC0|Public domain|CC BY(-SA)? [1-4]\.0)", re.IGNORECASE)
UNSAFE = re.compile(r"sex|nud|naked|porn|erot|orgasm|ejacul|masturb|fap|intercourse|penis|vagin|genital|fetish", re.IGNORECASE)
PER_TERM = 10
MAX_CANDIDATES = 8
MAX_SECONDS = 6 * 60
SHEET_FRAMES = 12
TILE = "200:112"
PREVIEW_HEIGHT = 240
PREVIEW_WORKERS = 4
APP_HEIGHT = 720
RETRIES = 40
RETRY_WAIT_S = 6


def request(url: str) -> bytes:
    for attempt in range(RETRIES):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": USER_AGENT}), timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or attempt == RETRIES - 1:
                raise
        except (urllib.error.URLError, http.client.HTTPException, ConnectionError, TimeoutError):
            if attempt == RETRIES - 1:
                raise
        time.sleep(RETRY_WAIT_S)
    raise RuntimeError(url)


def api(**params: str | int) -> dict:
    query = urllib.parse.urlencode({"format": "json", "formatversion": 2, **params})
    for attempt in range(RETRIES):
        data = json.loads(request(f"{API}?{query}"))
        if "error" not in data:
            return data
        if "busy" not in data["error"].get("code", "") or attempt == RETRIES - 1:
            raise RuntimeError(data["error"])
        time.sleep(RETRY_WAIT_S)
    raise RuntimeError(params)


INFO = {
    "prop": "videoinfo|categories",
    "cllimit": "max",
    "viprop": "url|size|extmetadata|derivatives",
    "viextmetadatafilter": "LicenseShortName|Artist|LicenseUrl",
}


def plain(markup: str) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", markup)).split())[:160]


def describe(page: dict) -> dict | None:
    info = (page.get("videoinfo") or [None])[0]
    labels = " ".join([page["title"], *(c["title"] for c in page.get("categories", []))])
    if not info or "duration" not in info or UNSAFE.search(labels):
        return None
    meta = {k: str(v.get("value", "")) for k, v in info.get("extmetadata", {}).items()}
    return {
        "title": page["title"],
        "license": meta.get("LicenseShortName", ""),
        "licenseUrl": meta.get("LicenseUrl", ""),
        "author": plain(meta.get("Artist", "")) or "Wikimedia Commons",
        "sourceUrl": info["descriptionurl"],
        "durationS": round(info["duration"], 1),
        "width": info["width"],
        "height": info["height"],
        "original": info["url"],
        "derivatives": [
            {"src": d["src"], "height": d.get("height", 0)}
            for d in info.get("derivatives", [])
            if d.get("transcodekey") and d.get("height")
        ],
    }


def find(terms: list[str]) -> list[dict]:
    seen: dict[str, dict] = {}
    queries = [f'intitle:"{t}" filetype:video' for t in terms] + [f'"{t}" filetype:video' for t in terms]
    for query in queries:
        data = api(action="query", generator="search", gsrsearch=query, gsrnamespace=6, gsrlimit=PER_TERM, **INFO)
        for page in sorted(data.get("query", {}).get("pages", []), key=lambda p: p.get("index", 0)):
            clip = describe(page)
            if clip and clip["title"] not in seen and FREE_LICENSE.match(clip["license"]) and clip["durationS"] <= MAX_SECONDS:
                seen[clip["title"]] = clip
        time.sleep(1)
    return list(seen.values())[:MAX_CANDIDATES]


def lookup(title: str) -> dict:
    page = api(action="query", titles=title, **INFO)["query"]["pages"][0]
    clip = describe(page)
    if not clip or not FREE_LICENSE.match(clip["license"]):
        sys.exit(f"{title}: missing or not freely licensed ({clip and clip['license']})")
    return clip


def source_url(clip: dict, height: int) -> str:
    fitting = [d for d in clip["derivatives"] if d["height"] <= height and d["src"].endswith(".webm")]
    if min(clip["width"], clip["height"]) <= height or not fitting:
        return clip["original"]
    return max(fitting, key=lambda d: d["height"])["src"]


def download(clip: dict, height: int) -> Path:
    url = source_url(clip, height)
    target = DOWNLOADS / f"{hashlib.sha1(url.encode()).hexdigest()[:16]}{Path(urllib.parse.urlparse(url).path).suffix}"
    if not target.exists():
        DOWNLOADS.mkdir(parents=True, exist_ok=True)
        part = target.with_suffix(".part")
        part.write_bytes(request(url))
        part.rename(target)
    return target


def ffmpeg(*args: str) -> None:
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def sheet(src: Path, start: float, end: float, out: Path) -> list[float]:
    span = max(end - start, 0.5)
    tile = f"scale={TILE}:force_original_aspect_ratio=decrease,pad={TILE}:(ow-iw)/2:(oh-ih)/2"
    out.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg("-ss", f"{start:.2f}", "-t", f"{span:.2f}", "-i", str(src), "-vf",
           f"fps={SHEET_FRAMES / span:.5f},{tile},tile=6x2", "-frames:v", "1", "-q:v", "4", str(out))
    return [round(start + k * span / SHEET_FRAMES, 1) for k in range(SHEET_FRAMES)]


def preview(exercise_id: str, n: int, clip: dict) -> None:
    try:
        clip["sheetTimesS"] = sheet(download(clip, PREVIEW_HEIGHT), 0, clip["durationS"], CANDIDATES / exercise_id / f"{n}.jpg")
    except (subprocess.CalledProcessError, urllib.error.URLError, RuntimeError, TimeoutError) as e:
        clip["error"] = str(e)[:200]


def search(ids: list[str]) -> None:
    exercises = json.loads(SOURCES.read_text(encoding="utf-8"))["exercises"]
    for exercise_id in ids or [k for k in exercises if not (CANDIDATES / f"{k}.json").exists()]:
        found = find(exercises[exercise_id]["terms"])
        with ThreadPoolExecutor(PREVIEW_WORKERS) as pool:
            list(pool.map(lambda nc: preview(exercise_id, *nc), enumerate(found)))
        (CANDIDATES / exercise_id).mkdir(parents=True, exist_ok=True)
        (CANDIDATES / f"{exercise_id}.json").write_text(json.dumps(found, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"{exercise_id}: {len(found)} candidates", flush=True)
    gallery(exercises)


def gallery(exercises: dict) -> None:
    blocks = []
    for exercise_id, ex in exercises.items():
        path = CANDIDATES / f"{exercise_id}.json"
        found = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
        rows = "".join(
            f'<figure><img src="{exercise_id}/{n}.jpg" alt=""><figcaption>{n}. '
            f'<a href="{html.escape(c["sourceUrl"])}">{html.escape(c["title"][5:])}</a> · {c["durationS"]} s · '
            f'{html.escape(c["license"])} · {html.escape(c["author"])}</figcaption></figure>'
            for n, c in enumerate(found)
        )
        blocks.append(f"<section><h2>{html.escape(ex['name'])} <code>{exercise_id}</code></h2>{rows or '<p>няма</p>'}</section>")
    (CANDIDATES / "index.html").write_text(
        "<!doctype html><html lang=bg><meta charset=utf-8><title>Кандидати</title>"
        "<style>body{font:15px system-ui;margin:24px}img{max-width:100%}figure{margin:8px 0}</style>"
        + "".join(blocks) + "</html>",
        encoding="utf-8",
    )
    print(CANDIDATES / "index.html")


def look(title: str, start: float | None = None, end: float | None = None) -> None:
    clip = lookup(title)
    first, last = start or 0.0, end or clip["durationS"]
    slug = re.sub(r"[^a-z0-9]+", "-", clip["title"][5:].lower()).strip("-")[:60]
    out = CANDIDATES / "look" / f"{slug}-{first:g}-{last:g}.jpg"
    times = sheet(download(clip, PREVIEW_HEIGHT), first, last, out)
    print(out, clip["durationS"], clip["license"], clip["author"], times)


def encode(src: Path, exercise_id: str, start: float, end: float) -> tuple[Path, Path]:
    video, poster = VIDEO / f"{exercise_id}.mp4", VIDEO / f"{exercise_id}.jpg"
    ffmpeg("-ss", f"{start:.2f}", "-to", f"{end:.2f}", "-i", str(src), "-an",
           "-vf", f"scale='if(gt(iw,ih),-2,min({APP_HEIGHT},iw))':'if(gt(iw,ih),min({APP_HEIGHT},ih),-2)'",
           "-c:v", "libx264", "-profile:v", "main",
           "-pix_fmt", "yuv420p", "-crf", "27", "-preset", "slow", "-movflags", "+faststart", str(video))
    ffmpeg("-ss", "0.4", "-i", str(video), "-frames:v", "1", "-q:v", "4", str(poster))
    return video, poster


def probe(video: Path) -> tuple[int, int, int]:
    out = subprocess.run([FFMPEG, "-hide_banner", "-i", str(video)], capture_output=True, text=True).stderr
    size = re.search(r", (\d{2,5})x(\d{2,5})", out)
    dur = re.search(r"Duration: (\d+):(\d+):([\d.]+)", out)
    if not size or not dur:
        sys.exit(f"cannot read {video}")
    h, m, s = dur.groups()
    return int(size[1]), int(size[2]), round((int(h) * 3600 + int(m) * 60 + float(s)) * 1000)


def build() -> None:
    chosen = json.loads(SOURCES.read_text(encoding="utf-8"))["clips"]
    previous = {v["exerciseId"]: v for v in json.loads(MANIFEST.read_text(encoding="utf-8"))["videos"]} if MANIFEST.exists() else {}
    VIDEO.mkdir(parents=True, exist_ok=True)
    entries = []
    for exercise_id, pick in chosen.items():
        clip = lookup(pick["title"])
        video, poster = encode(download(clip, APP_HEIGHT), exercise_id, pick["startS"], pick["endS"])
        width, height, duration_ms = probe(video)
        digest = hashlib.sha256(video.read_bytes()).hexdigest()
        old = previous.get(exercise_id)
        entries.append({
            "exerciseId": exercise_id,
            "file": video.name,
            "poster": poster.name,
            "title": clip["title"][5:],
            "author": clip["author"],
            "license": clip["license"],
            **({"licenseUrl": clip["licenseUrl"]} if clip["licenseUrl"] else {}),
            "sourceUrl": clip["sourceUrl"],
            "startMs": round(pick["startS"] * 1000),
            "width": width,
            "height": height,
            "durationMs": duration_ms,
            "sha256": digest,
            "status": old["status"] if old and old["sha256"] == digest else "draft",
        })
        print(f"{exercise_id}: {video.stat().st_size // 1024} KB · {clip['license']} · {clip['author']}", flush=True)
    keep = {e["file"] for e in entries} | {e["poster"] for e in entries}
    for stale in [*VIDEO.glob("*.mp4"), *VIDEO.glob("*.jpg")]:
        if stale.name not in keep:
            stale.unlink()
    MANIFEST.write_text(json.dumps({"version": 2, "videos": entries}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def main() -> None:
    command, args = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else ("", [])
    if command == "search":
        search(args)
    elif command == "look" and len(args) in (1, 3):
        look(args[0], *(float(a) for a in args[1:]))
    elif command == "build":
        build()
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
