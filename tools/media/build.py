"""Downloads the clips chosen in sources.json (Wikimedia Commons or Pixabay) and encodes them for the app.

python build.py        Pixabay picks need PIXABAY_API_KEY in the terminal (licence and author are re-checked)
"""

import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

import commons
import pixabay

MEDIA = commons.HERE.parents[1] / "packages" / "content" / "media"
VIDEO = MEDIA / "video"
MANIFEST = MEDIA / "videos.json"
MANIFEST_VERSION = 3
APP_HEIGHT = 720


def encode(src: Path, exercise_id: str, start: float, end: float) -> tuple[Path, Path]:
    video, poster = VIDEO / f"{exercise_id}.mp4", VIDEO / f"{exercise_id}.jpg"
    commons.ffmpeg("-ss", f"{start:.2f}", "-to", f"{end:.2f}", "-i", str(src), "-an",
                   "-vf", f"scale='if(gt(iw,ih),-2,min({APP_HEIGHT},iw))':'if(gt(iw,ih),min({APP_HEIGHT},ih),-2)'",
                   "-c:v", "libx264", "-profile:v", "main",
                   "-pix_fmt", "yuv420p", "-crf", "27", "-preset", "slow", "-movflags", "+faststart", str(video))
    commons.ffmpeg("-ss", "0.4", "-i", str(video), "-frames:v", "1", "-q:v", "4", str(poster))
    return video, poster


def probe(video: Path) -> tuple[int, int, int]:
    out = subprocess.run([commons.FFMPEG, "-hide_banner", "-i", str(video)], capture_output=True, text=True).stderr
    size = re.search(r", (\d{2,5})x(\d{2,5})", out)
    dur = re.search(r"Duration: (\d+):(\d+):([\d.]+)", out)
    if not size or not dur:
        sys.exit(f"cannot read {video}")
    h, m, s = dur.groups()
    return int(size[1]), int(size[2]), round((int(h) * 3600 + int(m) * 60 + float(s)) * 1000)


def chosen(pick: dict) -> tuple[str, dict]:
    if "pixabay" in pick:
        return "pixabay", pixabay.lookup(pick["pixabay"])
    clip = commons.lookup(pick["title"])
    return "commons", {**clip, "title": clip["title"][5:]}


def build() -> None:
    picks = json.loads(commons.SOURCES.read_text(encoding="utf-8"))["clips"]
    previous = {v["exerciseId"]: v for v in json.loads(MANIFEST.read_text(encoding="utf-8"))["videos"]} if MANIFEST.exists() else {}
    VIDEO.mkdir(parents=True, exist_ok=True)
    entries = []
    for exercise_id, pick in picks.items():
        source, clip = chosen(pick)
        video, poster = encode(commons.download(clip, APP_HEIGHT), exercise_id, pick["startS"], pick["endS"])
        width, height, duration_ms = probe(video)
        digest = hashlib.sha256(video.read_bytes()).hexdigest()
        old = previous.get(exercise_id)
        entries.append({
            "exerciseId": exercise_id,
            "file": video.name,
            "poster": poster.name,
            "source": source,
            "title": clip["title"],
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
        print(f"{exercise_id}: {video.stat().st_size // 1024} KB · {source} · {clip['license']} · {clip['author']}", flush=True)
    keep = {e["file"] for e in entries} | {e["poster"] for e in entries}
    for stale in [*VIDEO.glob("*.mp4"), *VIDEO.glob("*.jpg")]:
        if stale.name not in keep:
            stale.unlink()
    MANIFEST.write_text(json.dumps({"version": MANIFEST_VERSION, "videos": entries}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    build()
