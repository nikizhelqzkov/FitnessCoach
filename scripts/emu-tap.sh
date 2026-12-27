#!/usr/bin/env bash
# Dev helper for emulator smoke checks: tap the first on-screen element whose text matches exactly,
# scrolling down up to 8 times. Usage: scripts/emu-tap.sh "Продължи"
set -euo pipefail
TEXT="$1"
for _ in 1 2 3 4 5 6 7 8 9; do
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  XML="$(adb exec-out cat /sdcard/ui.xml)"
  BOUNDS="$(python3 - "$TEXT" <<'EOF' "$XML"
import re, sys
text, xml = sys.argv[1], sys.argv[2]
for m in re.finditer(r'<node [^>]*>', xml):
    node = m.group(0)
    t = re.search(r' text="([^"]*)"', node); d = re.search(r'content-desc="([^"]*)"', node)
    if (t and t.group(1) == text) or (d and d.group(1) == text):
        b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', node)
        if b:
            x1, y1, x2, y2 = map(int, b.groups()); print((x1 + x2) // 2, (y1 + y2) // 2); break
EOF
)"
  if [ -n "$BOUNDS" ]; then
    adb shell input tap $BOUNDS
    exit 0
  fi
  adb shell input swipe 540 1800 540 700 300
done
echo "not found: $TEXT" >&2
exit 1
