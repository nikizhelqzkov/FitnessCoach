"""Encodes raw clips into compact app videos + posters and updates packages/content/media/videos.json."""

import hashlib
import json
import subprocess
from pathlib import Path

import imageio_ffmpeg

HERE = Path(__file__).resolve().parent
RAW = HERE / "out" / "raw"
MEDIA = HERE.parents[1] / "packages" / "content" / "media"
VIDEO = MEDIA / "video"
MANIFEST = MEDIA / "videos.json"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def run(*args: str) -> None:
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def encode(item_id: str) -> tuple[Path, Path]:
    src = RAW / f"{item_id}.mp4"
    video = VIDEO / f"{item_id}.mp4"
    poster = VIDEO / f"{item_id}.jpg"
    run("-i", str(src), "-an", "-c:v", "libx264", "-profile:v", "main", "-pix_fmt", "yuv420p",
        "-crf", "27", "-preset", "slow", "-movflags", "+faststart", str(video))
    run("-ss", "0.4", "-i", str(video), "-frames:v", "1", "-q:v", "4", str(poster))
    return video, poster


def main() -> None:
    VIDEO.mkdir(parents=True, exist_ok=True)
    previous = {v["exerciseId"]: v for v in json.loads(MANIFEST.read_text(encoding="utf-8"))["videos"]} if MANIFEST.exists() else {}
    entries = []
    for meta_path in sorted(RAW.glob("*.json")):
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        item_id = meta["exerciseId"]
        video, poster = encode(item_id)
        digest = sha256(video)
        old = previous.get(item_id)
        keep_status = old is not None and old.get("sha256") == digest
        entries.append({
            "exerciseId": item_id,
            "file": video.name,
            "poster": poster.name,
            "trainer": meta["trainer"],
            "model": meta["model"],
            "license": meta["license"],
            "seed": meta["seed"],
            "width": meta["width"],
            "height": meta["height"],
            "durationMs": round(meta["frames"] / meta["fps"] * 1000),
            "sha256": digest,
            "generatedAtUtc": meta["generatedAtUtc"],
            "status": old["status"] if keep_status else "draft",
        })
        print(f"{item_id}: {video.stat().st_size // 1024} KB", flush=True)
    keep = {e["file"] for e in entries} | {e["poster"] for e in entries}
    for stale in [*VIDEO.glob("*.mp4"), *VIDEO.glob("*.jpg")]:
        if stale.name not in keep:
            stale.unlink()
    MANIFEST.write_text(json.dumps({"version": 1, "videos": entries}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
