"""Builds out/review.html: every exercise with its generated clip, a 16-frame sheet, trainer status and prompt."""

import html
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE / "out" / "raw"
SHEETS = HERE / "out" / "sheets"
MEDIA = HERE.parents[1] / "packages" / "content" / "media"
OUT = HERE / "out" / "review.html"

STATUS_BG = {"draft": "чака преглед", "reviewed": "одобрено", "rejected": "отхвърлено"}
STYLE = (
    "body{font:16px system-ui;margin:24px;background:#f6f6f2}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:16px}"
    "figure{margin:0;background:#fff;border-radius:12px;padding:8px;border:3px solid #ddd}figure.reviewed{border-color:#2e7d32}"
    "figure.rejected{border-color:#c62828;opacity:.6}figure.missing{opacity:.5}video,img{width:100%;border-radius:8px}"
    "figcaption{display:grid;gap:4px;padding:6px}code{color:#555}details{font-size:13px;color:#444}"
)


def card(item: dict, statuses: dict[str, str]) -> str:
    clip = RAW / f"{item['id']}.mp4"
    name = html.escape(item["name"])
    if not clip.exists():
        return f'<figure class="missing"><figcaption><b>{name}</b><code>{item["id"]}</code><span>чака генериране</span></figcaption></figure>'
    meta = json.loads((RAW / f"{item['id']}.json").read_text(encoding="utf-8"))
    status = statuses.get(item["id"], "")
    sheet = SHEETS / f"{item['id']}.jpg"
    label = STATUS_BG.get(status, "не е добавено в приложението (pnpm media:encode)")
    return (
        f'<figure class="{html.escape(status)}"><video src="{clip.as_uri()}" controls muted loop playsinline preload="metadata"></video>'
        + (f'<img src="{sheet.as_uri()}" alt="кадри">' if sheet.exists() else "")
        + f'<figcaption><b>{name}</b><code>{item["id"]}</code>'
        f'<span>{"жена" if item["trainer"] == "f" else "мъж"} · {meta["frames"] / meta["fps"]:.1f} s · {label}</span>'
        f'<details><summary>промпт</summary>{html.escape(meta["prompt"])}</details></figcaption></figure>'
    )


def main() -> None:
    items = json.loads((HERE / "prompts.json").read_text(encoding="utf-8"))["items"]
    manifest = MEDIA / "videos.json"
    videos = json.loads(manifest.read_text(encoding="utf-8"))["videos"] if manifest.exists() else []
    statuses = {v["exerciseId"]: v["status"] for v in videos}
    done = sum(1 for i in items if (RAW / f"{i['id']}.mp4").exists())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        f"<!doctype html><html lang=bg><meta charset=utf-8><title>FitnessCoach – AI видео</title><style>{STYLE}</style>"
        f"<h1>AI видео: {done} от {len(items)} готови</h1>"
        "<p>Одобри: <code>pnpm media:status reviewed &lt;id…&gt;</code> · Отхвърли: <code>pnpm media:status rejected &lt;id…&gt;</code></p>"
        f"<main>{''.join(card(i, statuses) for i in items)}</main></html>",
        encoding="utf-8",
    )
    print(OUT)


if __name__ == "__main__":
    main()
