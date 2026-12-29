"""Builds out/review.html: every exercise with its real clip from the app, author, licence, source and trainer status."""

import html
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
MEDIA = HERE.parents[1] / "packages" / "content" / "media"
OUT = HERE / "out" / "review.html"

STATUS_BG = {"draft": "чака преглед", "reviewed": "одобрено", "rejected": "отхвърлено"}
STYLE = (
    "body{font:16px system-ui;margin:24px;background:#f6f6f2}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:16px}"
    "figure{margin:0;background:#fff;border-radius:12px;padding:8px;border:3px solid #ddd}figure.reviewed{border-color:#2e7d32}"
    "figure.rejected{border-color:#c62828;opacity:.6}figure.missing{opacity:.5}video,img{width:100%;border-radius:8px}"
    "figcaption{display:grid;gap:4px;padding:6px}code{color:#555}details{font-size:13px;color:#444}"
)


def card(exercise_id: str, name: str, video: dict | None) -> str:
    title = f"<b>{html.escape(name)}</b><code>{exercise_id}</code>"
    if not video:
        return f'<figure class="missing"><figcaption>{title}<span>няма видео – показва се илюстрация</span></figcaption></figure>'
    clip = MEDIA / "video" / video["file"]
    return (
        f'<figure class="{html.escape(video["status"])}"><video src="{clip.as_uri()}" controls muted loop playsinline preload="metadata"></video>'
        f"<figcaption>{title}<span>{video['durationMs'] / 1000:.1f} s · {STATUS_BG[video['status']]}</span>"
        f"<span>{html.escape(video['author'])} · {html.escape(video['license'])} · "
        f'<a href="{html.escape(video["sourceUrl"])}">{html.escape(video["title"])}</a></span></figcaption></figure>'
    )


def main() -> None:
    exercises = json.loads((HERE / "sources.json").read_text(encoding="utf-8"))["exercises"]
    videos = {v["exerciseId"]: v for v in json.loads((MEDIA / "videos.json").read_text(encoding="utf-8"))["videos"]}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        f"<!doctype html><html lang=bg><meta charset=utf-8><title>FitnessCoach – видео</title><style>{STYLE}</style>"
        f"<h1>Реални клипове: {len(videos)} от {len(exercises)} упражнения</h1>"
        "<p>Одобри: <code>pnpm media:status reviewed &lt;id…&gt;</code> · Отхвърли: <code>pnpm media:status rejected &lt;id…&gt;</code></p>"
        f"<main>{''.join(card(k, ex['name'], videos.get(k)) for k, ex in exercises.items())}</main></html>",
        encoding="utf-8",
    )
    print(OUT)


if __name__ == "__main__":
    main()
