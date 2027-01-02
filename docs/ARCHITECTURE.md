# Архитектура на FitnessCoach

## Принципи

1. **Офлайн първо.** Всичко основно работи без мрежа и без акаунт. Няма сървър в семейната версия.
2. **Една логика.** `packages/planner` е чист TypeScript (без React, Node, мрежа) и захранва Android, PWA, PDF и часовника.
3. **Безопасност преди цел.** Филтрите за риск и ограничения се прилагат преди всяко класиране.
4. **Честност.** Изтекло време ≠ изпълнено упражнение. Непроверено съдържание се маркира като демонстрационно.
5. **Портове и адаптери.** Платформените разлики стоят зад тесни интерфейси.

## Структура

```
apps/
  mobile/            React Native 0.89 (Android + iOS), TurboModules
    android/app      телефонен APK (bg.fitnesscoach.family)
    android/wear     Wear OS модул – Kotlin + Compose (същият applicationId и подпис)
    ios/             нативен iOS проект (Simulator; устройство – блокирано, виж AUDIT)
  web-family/        PWA за iPhone – Vite + react-native-web, ползва същите екрани
packages/
  contracts/         zod схеми, типове, версии, JSON фикстури за TS/Kotlin/Swift
  planner/           генератор на план, адаптация, таймери (чисти редуктори), дати
  content/           каталог упражнения (54 + загрявка/разпускане), статус draft/reviewed; media/ – реални клипове (Commons) + videos.json
  figure/            параметрични анимирани фигури → примитиви → SVG / react-native-svg
  i18n/              BG (основен) и EN речници
  pdf/               HTML/CSS шаблон за PDF със защитено вмъкване на текст
  app/               общи екрани, състояние, адаптерни интерфейси (React Native + web)
docs/                одит, архитектура, ръководства (MEDIA.md – видео)
tools/media/         търсене и изрязване на реални клипове от Wikimedia Commons (Python, ffmpeg)
```

## Поток на данните

```mermaid
flowchart LR
  Q[Анкета] --> P[(Profile)]
  P --> G[planner.generatePlan]
  C[(Catalog)] --> G
  G --> PL[(Plan · 56 дни, 7 конкретни)]
  PL --> T[Днес / Сесия]
  T --> RT[Timed/Strength runtime<br/>чист редуктор]
  CLK[Clock adapter<br/>монотонен] --> RT
  RT --> CUE[CuePlayer: TTS, тон, вибрация, надпис]
  RT --> SR[(SessionRecord)]
  SR --> AD[planner.decide*Adaptation]
  AD -->|потвърждение| PL
  PL --> PDF[pdf.render → Print]
  SR --> W[WearBridge ⇄ Galaxy Watch]
```

## Адаптери по платформа

| Порт | Android | PWA (iPhone) | Тестове |
|---|---|---|---|
| `StorageAdapter` | SQLite + SQLCipher, ключ в Android Keystore | IndexedDB + WebCrypto (AES-GCM, неизвличаем ключ) | in-memory |
| `Clock` | `SystemClock.elapsedRealtime` през `SessionEngine` | `performance.timeOrigin + performance.now()` | фиктивен |
| `CuePlayer` | Android TextToSpeech (bg-BG), ToneGenerator, Vibrator | SpeechSynthesis, Web Audio | запис |
| `SessionEngine` | foreground service тип `health` (ACTIVITY_RECOGNITION), монотонен планиращ на сигнали, известие с пауза/стоп | активен екран + Wake Lock API, без обещание за фон | Kotlin тестове на графика, Jest с фиктивен двигател |
| `PdfExporter` | WebView + PrintManager → „Запази като PDF“ | `window.print()` | HTML snapshot |
| `WearBridge` | Wear Data Layer (MessageClient/DataClient) | няма | протоколни фикстури |
| `HealthStore` | Health Connect (connect-client 1.1.0, `clientRecordId` + версия) | няма | съпоставяне в Vitest |
| `VideoSurface` | Fabric компонент `FcVideoView` (MediaPlayer + TextureView, assets) | `<video muted loop playsinline>` | фиктивен компонент |
| `BackupCrypto` | `javax.crypto` PBKDF2WithHmacSHA256 + AES/GCM (TurboModule `FcBackupCrypto`) | WebCrypto (същият формат) | WebCrypto в Node + обща фикстура |
| `FileExchange` | Storage Access Framework (TurboModule `FcFiles`) | Blob + `<a download>`, `<input type=file>` | фиктивен |
| `MusicControl` | медийни бутони през `AudioManager` + избор на музикално приложение (TurboModule `FcMusic`); гласът стихва музиката (`AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK`) | няма | фиктивен |
| `ExternalDisplay` | системно предаване на екрана (`Settings.ACTION_CAST_SETTINGS`) + `Presentation` с втори React surface `FitnessCoachTv` (TurboModule `FcDisplay`) | няма (AirPlay огледало от системата) | фиктивен + `TvScreen` |

## Данни

Всеки личен запис има UUID, `schemaVersion`, собственик (`profileId`), `updatedAtUtc`, а когато има смисъл –
локална дата и часова зона, записани веднъж. Таблиците отговарят на раздел 7 от изискванията:
`profiles`, `plans`, `sessions`, `measurements`, `food_entries`, `settings`. Съдържанието на каталога е
пакетирано и версионирано (`catalogVersion`), не е в личната база.

Миграциите са номерирани и се тестват върху копие на стара база преди всяко издание.

## Таймер и сесия

- `TimedRuntime` и `StrengthRuntime` са чисти редуктори: команда + показание на монотонен часовник → ново състояние.
- Команди с `commandId` са идемпотентни; стар `seq` се игнорира; `completed`/`stopped` не приемат нов старт.
- `cuesBetween` не възпроизвежда пропуснати сигнали след връщане от фон.
- Изтичане на почивката само сигнализира; повторенията се записват само с действие на човека.
- `finalizeTimedSession` различава `completed`, `unconfirmed`, `partial`, `skipped`.

## Часовник (Wear OS)

Протокол v1 (`packages/contracts/src/watch.ts`): `plan`, `command`, `state`, `ack`. Полета `sessionId`,
`seq`, `commandId`, `elapsedMs`, `activeMs`, `pausedMs`, `stepIndex`. Китката продължава локално без връзка;
телефонът показва непотвърдени команди. Един финален запис; `clientRecordId` за Health Connect.

## Сигурност и поверителност

- Няма сървър, акаунти, аналитика, реклами, crash reporting към трети страни.
- Release: `debuggable=false`, `allowBackup=false`, SQLCipher, ключ в Keystore.
- PDF по подразбиране скрива име, тегло, пулс и ограничения.
- Архив: PBKDF2-SHA256 (≥ 600 000 итерации) + AES-256-GCM; паролата не се пази.
- Ключове за подписване: само локално на Mac, извън Git (`.gitignore`), с резервно копие.

## Версии

| Поле | Къде | Кога се увеличава |
|---|---|---|
| SemVer на приложението | `package.json`, `versionCode` | всяко издание |
| `schemaVersion` | всеки запис | несъвместима промяна на формата + миграция |
| `RULES_VERSION` | `packages/planner/src/rules.ts` | всяка промяна на правило |
| `CATALOG_VERSION` | `packages/content/src/index.ts` | всяка промяна на карта |
| `WATCH_PROTOCOL_VERSION` | `packages/contracts/src/watch.ts` | несъвместима промяна на съобщенията |
