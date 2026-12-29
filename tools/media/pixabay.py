"""Real exercise clips under the Pixabay Content License, through the official Pixabay API.

export PIXABAY_API_KEY=…                       your free key from https://pixabay.com/api/docs/ (terminal only, never in Git)
python pixabay.py search [exerciseId...]       candidates for exercises without a clip; gallery out/pixabay/index.html
python pixabay.py look <videoId> [from] [to]   12 frames of one clip (whole clip or between two seconds) to pick the trim
"""

import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse

import commons

API = "https://pixabay.com/api/videos/"
LICENSE = "Pixabay Content License"
LICENSE_URL = "https://pixabay.com/service/license-summary/"
OUT = commons.HERE / "out" / "pixabay"
CACHE = OUT / "cache"
CACHE_TTL_S = 24 * 3600
REQUEST_GAP_S = 1.0
PER_PAGE = 50
MAX_CANDIDATES = 8
MIN_SECONDS, MAX_SECONDS = 6, 120
NOT_REAL = re.compile(r"\bai\b|ai[- ]generated|generated|animation|cartoon|3d|render|illustration", re.IGNORECASE)


def key() -> str:
    value = os.environ.get("PIXABAY_API_KEY", "").strip()
    if not value:
        sys.exit("Set PIXABAY_API_KEY in this terminal first (export PIXABAY_API_KEY=…); see docs/MEDIA.md.")
    return value


def api(**params: str | int) -> dict:
    query = {"video_type": "film", "safesearch": "true", **params}
    cached = CACHE / f"{hashlib.sha1(json.dumps(query, sort_keys=True).encode()).hexdigest()[:20]}.json"
    if cached.exists() and time.time() - cached.stat().st_mtime < CACHE_TTL_S:
        return json.loads(cached.read_text(encoding="utf-8"))
    time.sleep(REQUEST_GAP_S)
    try:
        data = json.loads(commons.request(f"{API}?{urllib.parse.urlencode({'key': key(), **query})}"))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Pixabay API answered {e.code}") from None
    CACHE.mkdir(parents=True, exist_ok=True)
    cached.write_text(json.dumps(data), encoding="utf-8")
    return data


def describe(hit: dict) -> dict | None:
    if NOT_REAL.search(hit.get("tags", "")) or commons.UNSAFE.search(hit.get("tags", "")):
        return None
    sizes = [v for v in hit.get("videos", {}).values() if v.get("url") and v.get("height")]
    if not sizes or not MIN_SECONDS <= hit.get("duration", 0) <= MAX_SECONDS:
        return None
    best = max(sizes, key=lambda v: v["height"])
    return {
        "id": hit["id"],
        "title": hit["tags"],
        "license": LICENSE,
        "licenseUrl": LICENSE_URL,
        "author": hit.get("user") or "Pixabay",
        "sourceUrl": hit["pageURL"],
        "durationS": float(hit["duration"]),
        "width": best["width"],
        "height": best["height"],
        "original": best["url"],
        "derivatives": [{"src": v["url"], "height": min(v["width"], v["height"])} for v in sizes],
        "preview": min(sizes, key=lambda v: v["height"])["url"],
        "downloads": hit.get("downloads", 0),
    }


def lookup(video_id: int) -> dict:
    hits = api(id=str(video_id)).get("hits", [])
    clip = describe(hits[0]) if hits else None
    if not clip:
        sys.exit(f"Pixabay {video_id}: not found or not a real-footage clip")
    return clip


def find(terms: list[str]) -> list[dict]:
    seen: dict[int, dict] = {}
    for term in terms:
        for hit in api(q=term, per_page=PER_PAGE).get("hits", []):
            clip = describe(hit)
            if clip and clip["id"] not in seen:
                seen[clip["id"]] = clip
    return sorted(seen.values(), key=lambda c: -c["downloads"])[:MAX_CANDIDATES]


def search(ids: list[str]) -> None:
    sources = json.loads(commons.SOURCES.read_text(encoding="utf-8"))
    pending = ids or [k for k in sources["exercises"] if k not in sources["clips"]]
    OUT.mkdir(parents=True, exist_ok=True)
    for exercise_id in pending:
        found = find(sources["exercises"][exercise_id]["terms"])
        (OUT / f"{exercise_id}.json").write_text(json.dumps(found, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"{exercise_id}: {len(found)} candidates", flush=True)
    gallery(sources["exercises"])


def gallery(exercises: dict) -> None:
    blocks = []
    for exercise_id, ex in exercises.items():
        path = OUT / f"{exercise_id}.json"
        if not path.exists():
            continue
        rows = "".join(
            f'<figure><video src="{html.escape(c["preview"])}" muted loop controls preload="none"></video>'
            f'<figcaption><b>{c["id"]}</b> · {c["durationS"]:g} s · {html.escape(c["author"])} · '
            f'<a href="{html.escape(c["sourceUrl"])}">{html.escape(c["title"])}</a></figcaption></figure>'
            for c in json.loads(path.read_text(encoding="utf-8"))
        )
        blocks.append(f"<section><h2>{html.escape(ex['name'])} <code>{exercise_id}</code></h2>{rows or '<p>няма</p>'}</section>")
    (OUT / "index.html").write_text(
        "<!doctype html><html lang=bg><meta charset=utf-8><title>Pixabay кандидати</title>"
        "<style>body{font:15px system-ui;margin:24px}section{margin-bottom:24px}figure{display:inline-block;width:360px;margin:6px}"
        "video{width:100%}</style>" + "".join(blocks) + "</html>",
        encoding="utf-8",
    )
    print(OUT / "index.html")


def look(video_id: int, start: float | None = None, end: float | None = None) -> None:
    clip = lookup(video_id)
    first, last = start or 0.0, end or clip["durationS"]
    out = OUT / "look" / f"{video_id}-{first:g}-{last:g}.jpg"
    times = commons.sheet(commons.download(clip, commons.PREVIEW_HEIGHT), first, last, out)
    print(out, clip["durationS"], clip["author"], clip["title"], times)


def main() -> None:
    command, args = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else ("", [])
    if command == "search":
        search(args)
    elif command == "look" and len(args) in (1, 3):
        look(int(args[0]), *(float(a) for a in args[1:]))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
