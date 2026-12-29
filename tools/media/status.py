"""Sets the trainer decision for clips, or for the YouTube link of exercises without a clip:
python status.py reviewed|rejected|draft <exerciseId>..."""

import json
import sys
from pathlib import Path

MEDIA = Path(__file__).resolve().parents[2] / "packages" / "content" / "media"
MANIFESTS = ((MEDIA / "videos.json", "videos"), (MEDIA / "links.json", "links"))
STATUSES = {"draft", "reviewed", "rejected"}


def main() -> None:
    if len(sys.argv) < 3 or sys.argv[1] not in STATUSES:
        sys.exit("usage: status.py reviewed|rejected|draft <exerciseId>...")
    status, pending = sys.argv[1], set(sys.argv[2:])
    for path, key in MANIFESTS:
        data = json.loads(path.read_text(encoding="utf-8"))
        hits = [item for item in data[key] if item["exerciseId"] in pending]
        for item in hits:
            item["status"] = status
            print(f"{status}: {item['exerciseId']} ({key})")
        pending -= {item["exerciseId"] for item in hits}
        path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if pending:
        sys.exit(f"no clip or link for: {', '.join(sorted(pending))}")


if __name__ == "__main__":
    main()
