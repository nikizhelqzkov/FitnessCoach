"""Builds out/review.html: every generated clip next to its exercise name, trainer and status."""

import html
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
MEDIA = HERE.parents[1] / "packages" / "content" / "media"
OUT = HERE / "out" / "review.html"

STATUS_BG = {"draft": "чака преглед", "reviewed": "одобрено", "rejected": "отхвърлено"}


def main() -> None:
    names = {i["id"]: i["name"] for i in json.loads((HERE / "prompts.json").read_text(encoding="utf-8"))["items"]}
    videos = json.loads((MEDIA / "videos.json").read_text(encoding="utf-8"))["videos"]
    cards = []
    for v in videos:
        src = (MEDIA / "video" / v["file"]).as_uri()
        cards.append(
            f'<figure class="{html.escape(v["status"])}">'
            f'<video src="{html.escape(src)}" autoplay muted loop playsinline></video>'
            f'<figcaption><b>{html.escape(names.get(v["exerciseId"], v["exerciseId"]))}</b>'
            f'<code>{html.escape(v["exerciseId"])}</code>'
            f'<span>{"жена" if v["trainer"] == "f" else "мъж"} · {STATUS_BG[v["status"]]}</span></figcaption></figure>'
        )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        "<!doctype html><html lang=bg><meta charset=utf-8><title>FitnessCoach – преглед на AI видео</title>"
        "<style>body{font:16px system-ui;margin:24px;background:#f6f6f2}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:16px}"
        "figure{margin:0;background:#fff;border-radius:12px;padding:8px;border:3px solid #ddd}figure.reviewed{border-color:#2e7d32}"
        "figure.rejected{border-color:#c62828;opacity:.6}video{width:100%;border-radius:8px}figcaption{display:grid;gap:2px;padding:6px}"
        "code{color:#555}</style>"
        f"<h1>AI видео за преглед ({len(videos)})</h1><p>Одобри: <code>pnpm media:status reviewed &lt;id…&gt;</code> · "
        f"Отхвърли: <code>pnpm media:status rejected &lt;id…&gt;</code></p><main>{''.join(cards)}</main></html>",
        encoding="utf-8",
    )
    print(OUT)


if __name__ == "__main__":
    main()
