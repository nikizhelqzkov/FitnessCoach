"""Generates raw AI demo clips locally with Wan 2.2 TI2V-5B (Apache-2.0). Resumable: finished clips are skipped.

A clip is built from segments: the first is text-to-video, each next one continues from the previous last frame.
"""

import argparse
import json
import subprocess
import time
import zlib
from datetime import datetime, timezone
from pathlib import Path

import truststore

truststore.inject_into_ssl()

import imageio_ffmpeg  # noqa: E402
import numpy as np  # noqa: E402
import torch  # noqa: E402
from diffusers import AutoencoderKLWan, WanImageToVideoPipeline, WanPipeline  # noqa: E402
from diffusers.utils import export_to_video  # noqa: E402
from PIL import Image  # noqa: E402

HERE = Path(__file__).resolve().parent
RAW = HERE / "out" / "raw"
SHEETS = HERE / "out" / "sheets"
FPS = 24


def build_prompt(cfg: dict, item: dict) -> str:
    motion = cfg["motions"][item.get("motion", "reps")]
    return " ".join([cfg["trainers"][item["trainer"]], item["action"], cfg["scenes"][item["scene"]], motion, cfg["style"]])


def seed_for(item_id: str, attempt: int) -> int:
    return zlib.crc32(f"{item_id}:{attempt}".encode())


def parse_args() -> argparse.Namespace:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", help="exercise ids to generate")
    ap.add_argument("--attempt", type=int, default=0, help="new seed for clips the trainer rejected")
    ap.add_argument("--force", action="store_true", help="regenerate even if the clip exists")
    ap.add_argument("--width", type=int, default=704)
    ap.add_argument("--height", type=int, default=416)
    ap.add_argument("--frames", type=int, default=121, help="frames per segment, 4n+1 (121 = 5 s, the model maximum)")
    ap.add_argument("--segments", type=int, default=2, help="segments per clip (2 x 5 s = about 10 s)")
    ap.add_argument("--steps", type=int, default=30)
    ap.add_argument("--guidance", type=float, default=5.0)
    return ap.parse_args()


def load_pipelines(model: str, device: str) -> tuple[WanPipeline, WanImageToVideoPipeline]:
    path = HERE / "out" / "model" / model.split("/")[-1]
    if not (path / "model_index.json").exists():
        raise SystemExit(f"model missing: run `pnpm media:download` first ({path})")
    vae = AutoencoderKLWan.from_pretrained(path, subfolder="vae", torch_dtype=torch.float32)
    t2v = WanPipeline.from_pretrained(path, vae=vae, torch_dtype=torch.bfloat16).to(device)
    i2v = WanImageToVideoPipeline(
        tokenizer=t2v.tokenizer,
        text_encoder=t2v.text_encoder,
        vae=t2v.vae,
        scheduler=t2v.scheduler,
        transformer=t2v.transformer,
        expand_timesteps=True,
    )
    return t2v, i2v


def to_image(frame: np.ndarray) -> Image.Image:
    return Image.fromarray((frame * 255).round().clip(0, 255).astype(np.uint8))


def render(t2v: WanPipeline, i2v: WanImageToVideoPipeline, args: argparse.Namespace, prompt: str, negative: str, seed: int):
    common = dict(prompt=prompt, negative_prompt=negative, width=args.width, height=args.height, num_frames=args.frames,
                  num_inference_steps=args.steps, guidance_scale=args.guidance)
    frames = list(t2v(**common, generator=torch.Generator("cpu").manual_seed(seed)).frames[0])
    for segment in range(1, args.segments):
        nxt = i2v(image=to_image(frames[-1]), **common, generator=torch.Generator("cpu").manual_seed(seed + segment)).frames[0]
        frames.extend(nxt[1:])
    return frames


def contact_sheet(video: Path, sheet: Path) -> None:
    """16 evenly spaced frames, to check at a glance that each repetition is complete."""
    sheet.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-i", str(video),
                    "-vf", "fps=1.5,scale=264:-2,tile=4x4", "-frames:v", "1", str(sheet)], check=True)


def main() -> None:
    args = parse_args()
    cfg = json.loads((HERE / "prompts.json").read_text(encoding="utf-8"))
    items = [i for i in cfg["items"] if not args.only or i["id"] in args.only]
    todo = [i for i in items if args.force or not (RAW / f"{i['id']}.mp4").exists()]
    if not todo:
        print("nothing to generate", flush=True)
        return
    RAW.mkdir(parents=True, exist_ok=True)
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    t2v, i2v = load_pipelines(cfg["model"], device)
    for n, item in enumerate(todo, 1):
        prompt = build_prompt(cfg, item)
        seed = seed_for(item["id"], args.attempt)
        started = time.monotonic()
        print(f"[{n}/{len(todo)}] {item['id']} started", flush=True)
        frames = render(t2v, i2v, args, prompt, cfg["negative"], seed)
        tmp = RAW / f"{item['id']}.part.mp4"
        export_to_video(frames, str(tmp), fps=FPS)
        meta = {
            "exerciseId": item["id"],
            "trainer": item["trainer"],
            "model": cfg["model"],
            "license": "Apache-2.0",
            "prompt": prompt,
            "negativePrompt": cfg["negative"],
            "seed": seed,
            "attempt": args.attempt,
            "steps": args.steps,
            "guidance": args.guidance,
            "width": args.width,
            "height": args.height,
            "frames": len(frames),
            "segments": args.segments,
            "fps": FPS,
            "elapsedSec": round(time.monotonic() - started),
            "generatedAtUtc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        }
        (RAW / f"{item['id']}.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
        tmp.replace(RAW / f"{item['id']}.mp4")
        contact_sheet(RAW / f"{item['id']}.mp4", SHEETS / f"{item['id']}.jpg")
        print(f"[{n}/{len(todo)}] {item['id']} done in {meta['elapsedSec']}s", flush=True)
        if device == "mps":
            torch.mps.empty_cache()


if __name__ == "__main__":
    main()
