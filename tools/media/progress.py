"""Shows what the local video model is doing: running or not, current clip and step, finished clips, time left."""

import json
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE / "out" / "raw"
LOG = HERE / "out" / "generate.log"
APP_VIDEO = HERE.parents[1] / "packages" / "content" / "media" / "video"


def running_pid() -> str | None:
    found = subprocess.run(["pgrep", "-f", "python generate.py"], capture_output=True, text=True).stdout.split()
    return found[0] if found else None


def log_state() -> tuple[str, str]:
    if not LOG.exists():
        return "", ""
    lines = LOG.read_bytes().decode("utf-8", "replace").replace("\r", "\n").splitlines()
    clip = next((ln for ln in reversed(lines) if re.search(r"\] \S+ (started|done in)", ln)), "")
    step = next((ln.strip() for ln in reversed(lines) if re.search(r"\d+/\d+ \[", ln)), "")
    return clip, step


def main() -> None:
    total = len(json.loads((HERE / "prompts.json").read_text(encoding="utf-8"))["items"])
    metas = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(RAW.glob("*.json"))]
    pid = running_pid()
    clip, step = log_state()
    print(f"Генериране:     {'ВЪРВИ (PID ' + pid + ')' if pid else 'СПРЯНО'}")
    if pid:
        print(f"Текущ клип:     {clip}")
        print(f"Стъпка:         {step}  (всеки клип = 2 части по 30 стъпки)")
    print(f"Готови клипове: {len(metas)} от {total}")
    if metas:
        avg = sum(m["elapsedSec"] for m in metas) / len(metas)
        left = (total - len(metas)) * avg / 3600
        print(f"Среден клип:    {avg / 60:.0f} мин · оставащо време ≈ {left:.1f} ч")
    print(f"Сурови клипове: {RAW}")
    print(f"Листове кадри:  {HERE / 'out' / 'sheets'}")
    print(f"В приложението: {APP_VIDEO}")


if __name__ == "__main__":
    main()
