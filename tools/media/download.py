"""Downloads the open-weights model into out/model with HTTP range resume, retries and SHA-256 checks."""

import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import truststore

truststore.inject_into_ssl()

from huggingface_hub import HfApi, hf_hub_url  # noqa: E402

HERE = Path(__file__).resolve().parent
CHUNK = 1 << 20
PROGRESS_EVERY = 512 * CHUNK
RETRY_PAUSE_SEC = 5


def model_dir(model: str) -> Path:
    return HERE / "out" / "model" / model.split("/")[-1]


def fetch(url: str, part: Path, size: int) -> None:
    while (have := part.stat().st_size if part.exists() else 0) < size:
        req = urllib.request.Request(url, headers={"Range": f"bytes={have}-"})
        try:
            with urllib.request.urlopen(req, timeout=120) as resp, part.open("ab") as out:
                # Without range support the body restarts at byte 0; skip what is already on disk.
                skip = have if resp.status != 206 else 0
                while skip > 0 and (dropped := resp.read(min(CHUNK, skip))):
                    skip -= len(dropped)
                    if skip % PROGRESS_EVERY < CHUNK:
                        print(f"{part.name}: skipping, {skip // CHUNK} MB to go", flush=True)
                # The proxy may keep the connection open after the last byte, so never wait for EOF.
                left = size - have
                while left > 0 and (chunk := resp.read(min(CHUNK, left))):
                    out.write(chunk)
                    left -= len(chunk)
                    if left % PROGRESS_EVERY < CHUNK:
                        print(f"{part.name}: {left // CHUNK} MB left", flush=True)
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
            print(f"retry {part.name} at {have // CHUNK} MB: {e}", flush=True)
            time.sleep(RETRY_PAUSE_SEC)


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while block := f.read(CHUNK * 8):
            h.update(block)
    return h.hexdigest()


def download(model: str, revision: str, sibling, root: Path) -> str:
    dest = root / sibling.rfilename
    if dest.exists() and dest.stat().st_size == sibling.size:
        return f"ok {sibling.rfilename}"
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_name(dest.name + ".part")
    fetch(hf_hub_url(model, sibling.rfilename, revision=revision), part, sibling.size)
    if sibling.lfs and sha256(part) != sibling.lfs.sha256:
        part.unlink()
        raise RuntimeError(f"checksum mismatch: {sibling.rfilename}")
    part.replace(dest)
    return f"done {sibling.rfilename} ({sibling.size // CHUNK} MB)"


def main() -> None:
    model = json.loads((HERE / "prompts.json").read_text(encoding="utf-8"))["model"]
    info = HfApi().model_info(model, files_metadata=True)
    root = model_dir(model)
    files = sorted(info.siblings, key=lambda s: -(s.size or 0))
    with ThreadPoolExecutor(max_workers=int(os.environ.get("FC_DL_WORKERS", "3"))) as pool:
        for line in pool.map(lambda s: download(model, info.sha, s, root), files):
            print(line, flush=True)
    print(f"model ready: {root}", flush=True)


if __name__ == "__main__":
    sys.exit(main())
