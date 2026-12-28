"""Sets the trainer decision for clips: python status.py reviewed|rejected|draft <exerciseId>..."""

import json
import sys
from pathlib import Path

MANIFEST = Path(__file__).resolve().parents[2] / "packages" / "content" / "media" / "videos.json"
STATUSES = {"draft", "reviewed", "rejected"}


def main() -> None:
    if len(sys.argv) < 3 or sys.argv[1] not in STATUSES:
        sys.exit("usage: status.py reviewed|rejected|draft <exerciseId>...")
    status, ids = sys.argv[1], set(sys.argv[2:])
    data = json.loads(MANIFEST.read_text(encoding="utf-8"))
    known = {v["exerciseId"] for v in data["videos"]}
    unknown = ids - known
    if unknown:
        sys.exit(f"no clip for: {', '.join(sorted(unknown))}")
    for v in data["videos"]:
        if v["exerciseId"] in ids:
            v["status"] = status
    MANIFEST.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{status}: {len(ids)}")


if __name__ == "__main__":
    main()
