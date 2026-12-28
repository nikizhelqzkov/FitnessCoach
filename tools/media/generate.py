"""Generates raw AI demo clips locally with Wan 2.2 TI2V-5B (Apache-2.0). Resumable: finished clips are skipped."""

import argparse
import json
import time
import zlib
from datetime import datetime, timezone
from pathlib import Path

import truststore

truststore.inject_into_ssl()

import torch  # noqa: E402
from diffusers import AutoencoderKLWan, WanPipeline  # noqa: E402
from diffusers.utils import export_to_video  # noqa: E402

HERE = Path(__file__).resolve().parent
RAW = HERE / "out" / "raw"
FPS = 24


def build_prompt(cfg: dict, item: dict) -> str:
    return " ".join([cfg["trainers"][item["trainer"]], item["action"], cfg["scenes"][item["scene"]], cfg["style"]])


def seed_for(item_id: str, attempt: int) -> int:
    return zlib.crc32(f"{item_id}:{attempt}".encode())


def parse_args() -> argparse.Namespace:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", help="exercise ids to generate")
    ap.add_argument("--attempt", type=int, default=0, help="new seed for clips the trainer rejected")
    ap.add_argument("--force", action="store_true", help="regenerate even if the clip exists")
    ap.add_argument("--width", type=int, default=704)
    ap.add_argument("--height", type=int, default=416)
    ap.add_argument("--frames", type=int, default=61, help="4n+1 frames at 24 fps")
    ap.add_argument("--steps", type=int, default=30)
    ap.add_argument("--guidance", type=float, default=5.0)
    return ap.parse_args()


def load_pipeline(model: str, device: str) -> WanPipeline:
    path = HERE / "out" / "model" / model.split("/")[-1]
    if not (path / "model_index.json").exists():
        raise SystemExit(f"model missing: run `pnpm media:download` first ({path})")
    vae = AutoencoderKLWan.from_pretrained(path, subfolder="vae", torch_dtype=torch.float32)
    return WanPipeline.from_pretrained(path, vae=vae, torch_dtype=torch.bfloat16).to(device)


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
    pipe = load_pipeline(cfg["model"], device)
    for n, item in enumerate(todo, 1):
        prompt = build_prompt(cfg, item)
        seed = seed_for(item["id"], args.attempt)
        started = time.monotonic()
        frames = pipe(
            prompt=prompt,
            negative_prompt=cfg["negative"],
            width=args.width,
            height=args.height,
            num_frames=args.frames,
            num_inference_steps=args.steps,
            guidance_scale=args.guidance,
            generator=torch.Generator("cpu").manual_seed(seed),
        ).frames[0]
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
            "frames": args.frames,
            "fps": FPS,
            "elapsedSec": round(time.monotonic() - started),
            "generatedAtUtc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        }
        (RAW / f"{item['id']}.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
        tmp.replace(RAW / f"{item['id']}.mp4")
        print(f"[{n}/{len(todo)}] {item['id']} {meta['elapsedSec']}s", flush=True)
        if device == "mps":
            torch.mps.empty_cache()


if __name__ == "__main__":
    main()
