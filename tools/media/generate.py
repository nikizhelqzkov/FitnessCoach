"""Generates raw AI demo clips locally with Wan 2.2 TI2V-5B (Apache-2.0). Resumable: finished clips are skipped.

A clip is built from segments: the first is text-to-video, each next one continues from the previous last frame.
"""

import argparse
import ctypes
import gc
import json
import os
import subprocess
import threading
import time
import zlib
from datetime import datetime, timezone
from pathlib import Path

import truststore

truststore.inject_into_ssl()

import imageio_ffmpeg  # noqa: E402
import numpy as np  # noqa: E402
import torch  # noqa: E402
from diffusers import (  # noqa: E402
    AutoencoderKLWan,
    UniPCMultistepScheduler,
    WanImageToVideoPipeline,
    WanPipeline,
    WanTransformer3DModel,
)
from diffusers.utils import export_to_video  # noqa: E402
from PIL import Image  # noqa: E402
from transformers import AutoTokenizer, UMT5EncoderModel  # noqa: E402

HERE = Path(__file__).resolve().parent
RAW = HERE / "out" / "raw"
SHEETS = HERE / "out" / "sheets"
FPS = 24
GIB = 2**30
WATCH_EVERY_SEC = 2
RUSAGE_INFO_V2 = 2


class RusageInfoV2(ctypes.Structure):
    _fields_ = [("uuid", ctypes.c_uint8 * 16)] + [(name, ctypes.c_uint64) for name in (
        "user_time", "system_time", "pkg_idle_wkups", "interrupt_wkups", "pageins", "wired_size", "resident_size",
        "phys_footprint", "proc_start_abstime", "proc_exit_abstime", "child_user_time", "child_system_time",
        "child_pkg_idle_wkups", "child_interrupt_wkups", "child_pageins", "child_elapsed_abstime",
        "diskio_bytesread", "diskio_byteswritten")]


LIBPROC = ctypes.CDLL("/usr/lib/libproc.dylib")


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
    ap.add_argument("--max-gb", type=float, default=24.0, help="hard memory limit for the whole process (GPU + CPU)")
    return ap.parse_args()


def footprint_gb(pid: int) -> float:
    """Physical footprint as Activity Monitor shows it (includes Metal/GPU buffers on Apple silicon)."""
    info = RusageInfoV2()
    if LIBPROC.proc_pid_rusage(pid, RUSAGE_INFO_V2, ctypes.byref(info)) != 0:
        return 0.0
    return info.phys_footprint / GIB


class MemoryGuard:
    """Caps GPU allocations and stops cleanly when the whole process grows over the limit."""

    def __init__(self, max_gb: float, device: str) -> None:
        self.max_gb = max_gb
        self.peak_gb = 0.0
        self.exceeded = threading.Event()
        if device == "mps":
            torch.mps.set_per_process_memory_fraction(min(1.0, max_gb * GIB / torch.mps.recommended_max_memory()))
        threading.Thread(target=self._watch, daemon=True).start()

    def _watch(self) -> None:
        pid = os.getpid()
        while True:
            used = footprint_gb(pid)
            self.peak_gb = max(self.peak_gb, used)
            if used > self.max_gb:
                self.exceeded.set()
            time.sleep(WATCH_EVERY_SEC)

    def check(self, *_args) -> dict:
        if self.exceeded.is_set():
            raise MemoryError(f"memory over the {self.max_gb:g} GB limit (peak {self.peak_gb:.1f} GB)")
        return {}


def free_memory(device: str) -> None:
    gc.collect()
    if device == "mps":
        torch.mps.empty_cache()


def encode_prompts(path: Path, prompts: dict[str, str], negative: str, device: str) -> tuple[AutoTokenizer, dict]:
    """Embeds every prompt with the 11 GB text encoder, then drops it before the video model is loaded."""
    tokenizer = AutoTokenizer.from_pretrained(path, subfolder="tokenizer")
    encoder = UMT5EncoderModel.from_pretrained(path, subfolder="text_encoder", torch_dtype=torch.bfloat16, device_map=device)
    helper = WanPipeline(tokenizer=tokenizer, text_encoder=encoder, vae=None, scheduler=None, transformer=None)
    with torch.no_grad():
        embeds = {
            key: tuple(e.to("cpu") for e in helper.encode_prompt(
                prompt=text, negative_prompt=negative, device=torch.device(device), max_sequence_length=512))
            for key, text in prompts.items()
        }
    del helper, encoder
    free_memory(device)
    return tokenizer, embeds


def load_pipelines(path: Path, tokenizer: AutoTokenizer, device: str) -> tuple[WanPipeline, WanImageToVideoPipeline]:
    transformer = WanTransformer3DModel.from_pretrained(path, subfolder="transformer", torch_dtype=torch.bfloat16, device_map=device)
    free_memory(device)
    vae = AutoencoderKLWan.from_pretrained(path, subfolder="vae", torch_dtype=torch.float32, device_map=device)
    vae.enable_tiling()
    scheduler = UniPCMultistepScheduler.from_pretrained(path, subfolder="scheduler")
    parts = dict(tokenizer=tokenizer, text_encoder=None, vae=vae, scheduler=scheduler, transformer=transformer, expand_timesteps=True)
    return WanPipeline(**parts), WanImageToVideoPipeline(**parts)


def model_path(model: str) -> Path:
    path = HERE / "out" / "model" / model.split("/")[-1]
    if not (path / "model_index.json").exists():
        raise SystemExit(f"model missing: run `pnpm media:download` first ({path})")
    return path


def to_image(frame: np.ndarray) -> Image.Image:
    return Image.fromarray((frame * 255).round().clip(0, 255).astype(np.uint8))


def render(t2v: WanPipeline, i2v: WanImageToVideoPipeline, args: argparse.Namespace, embeds: tuple, seed: int,
           guard: MemoryGuard, device: str):
    common = dict(prompt_embeds=embeds[0].to(device), negative_prompt_embeds=embeds[1].to(device), width=args.width,
                  height=args.height, num_frames=args.frames, num_inference_steps=args.steps, guidance_scale=args.guidance,
                  callback_on_step_end=guard.check)
    frames = list(t2v(**common, generator=torch.Generator("cpu").manual_seed(seed)).frames[0])
    for segment in range(1, args.segments):
        free_memory(device)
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
    guard = MemoryGuard(args.max_gb, device)
    path = model_path(cfg["model"])
    prompts = {item["id"]: build_prompt(cfg, item) for item in todo}
    tokenizer, embeds = encode_prompts(path, prompts, cfg["negative"], device)
    t2v, i2v = load_pipelines(path, tokenizer, device)
    print(f"memory limit {args.max_gb:g} GB · after loading {guard.peak_gb:.1f} GB peak", flush=True)
    for n, item in enumerate(todo, 1):
        prompt = prompts[item["id"]]
        seed = seed_for(item["id"], args.attempt)
        started = time.monotonic()
        print(f"[{n}/{len(todo)}] {item['id']} started", flush=True)
        try:
            frames = render(t2v, i2v, args, embeds[item["id"]], seed, guard, device)
        except (MemoryError, RuntimeError) as e:
            print(f"[{n}/{len(todo)}] {item['id']} STOPPED: {e}", flush=True)
            raise SystemExit(2) from e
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
            "peakMemoryGb": round(guard.peak_gb, 1),
            "generatedAtUtc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        }
        (RAW / f"{item['id']}.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
        tmp.replace(RAW / f"{item['id']}.mp4")
        contact_sheet(RAW / f"{item['id']}.mp4", SHEETS / f"{item['id']}.jpg")
        print(f"[{n}/{len(todo)}] {item['id']} done in {meta['elapsedSec']}s · peak {guard.peak_gb:.1f} GB", flush=True)
        free_memory(device)


if __name__ == "__main__":
    main()
