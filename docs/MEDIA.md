# AI видео за упражненията

Реалистичните клипове с въображаеми хора се генерират **локално на Mac-а** с отворения модел
[Wan 2.2 TI2V-5B](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B-Diffusers) (лиценз Apache-2.0).
Без облак, без абонаменти, без чужди клипове. Илюстрациите остават и се избират от
„Профил → Демонстрации на упражненията“.

## Как работи

| Стъпка | Команда | Резултат |
|---|---|---|
| Среда (веднъж) | `pnpm media:setup` | `tools/media/.venv` (Python 3.12, PyTorch, diffusers – фиксирани версии) |
| Модел (веднъж, ~34 GB) | `pnpm media:download` | кеш на Hugging Face в `~/.cache/huggingface` |
| Генериране | `pnpm media:generate` | `tools/media/out/raw/<id>.mp4` + `.json` (prompt, seed, модел); пропуска готовите |
| Компресиране | `pnpm media:encode` | `packages/content/media/video/<id>.mp4` + `.jpg`, обновен `videos.json` (SHA-256) |
| Преглед | `pnpm media:review` | галерия `tools/media/out/review.html` |
| Решение на треньора | `pnpm media:status reviewed\|rejected <id>…` | статус в `videos.json` |

- Промптовете са в [tools/media/prompts.json](../tools/media/prompts.json): двама постоянни треньори
  (жена и мъж с фиксирано облекло), студио у дома или фитнес зала, статична камера, цялото тяло в кадър.
- Отхвърлен клип: `pnpm media:generate --only <id> --attempt 1 --force` (нов seed), после `media:encode`.
- Тестовете проверяват, че всяка карта има промпт и всеки клип от манифеста съществува.

## Правила

- Всеки клип е **AI-генериран** и приложението го казва под видеото (прозрачност по чл. 50 от EU AI Act).
- Нов клип е `draft` („очаква преглед от треньор“), докато треньорът не го одобри. `rejected` никога не се показва –
  вместо него излиза илюстрацията.
- Моделите грешат с анатомията и техниката. Треньорът гледа всеки клип преди одобрение.
- Android чете клиповете като assets (`video/<id>.mp4`) директно от `packages/content/media`; PWA ще ги
  кешира от същата папка.
