"""Downloads the open-weights model once into the Hugging Face cache (resumable)."""

import json
from pathlib import Path

import truststore

truststore.inject_into_ssl()

from huggingface_hub import snapshot_download  # noqa: E402

model = json.loads((Path(__file__).resolve().parent / "prompts.json").read_text(encoding="utf-8"))["model"]
print(snapshot_download(model, max_workers=12), flush=True)
