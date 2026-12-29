# FitnessCoach

Семейно приложение за класически фитнес, калистеника (по избор с военен тон на командите), домашни и
смесени тренировки. Работи без интернет, без акаунт и без месечни разходи.

> **Състояние:** На Android 17 емулатор работят анкетата, 8-седмичният план, тренировката (таймер, сигнали,
> глас, работа при изгасен екран, възстановяване след затваряне), обратната връзка и адаптацията, историята,
> теглото/храната, PDF печатът, криптираният архив и изборът „видео / илюстрации“. Galaxy Watch
> приложението работи на Wear OS емулатор; PWA за iPhone – в браузър и без интернет. Видеата са реални
> откъси от Wikimedia Commons със свободен лиценз. Нищо не е проверявано на физическо устройство. Подробно: [TASKS.md](TASKS.md).

| Документ | Съдържание |
|---|---|
| [docs/AUDIT.md](docs/AUDIT.md) | Технически одит на изискванията, противоречия и решения |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Архитектура, адаптери, данни, сигурност |
| [docs/RELEASE_ANDROID.md](docs/RELEASE_ANDROID.md) | Подписване и инсталиране на телефон и Galaxy Watch |
| [docs/PWA_IPHONE.md](docs/PWA_IPHONE.md) | Уеб приложението за iPhone |
| [docs/MEDIA.md](docs/MEDIA.md) | Видео: реални клипове със свободен лиценз и преглед от треньора |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Етапи и критерии за приемане |
| [TASKS.md](TASKS.md) | Напредък с чекбоксове |
| [AGENTS.md](AGENTS.md) | Постоянни правила за разработка |
| [CHANGELOG.md](CHANGELOG.md) | Промени |

## Изисквания към Mac

| Инструмент | Версия | Как |
|---|---|---|
| macOS | 26.5+ (Apple silicon) | – |
| Node.js | ≥ 22.11 (проверено с 24.14) | `nvm install 24` |
| pnpm | 10.x | `corepack enable` |
| JDK | 17 | `brew install openjdk@17` |
| Watchman | последна | `brew install watchman` |
| Android SDK | platform 37, build-tools 36, emulator | виж по-долу |
| Android Studio | по желание за дебъг | `brew install --cask android-studio` |
| Xcode | 26.6 (максимумът за macOS 26.5) | App Store – **само Simulator**, виж [одита](docs/AUDIT.md) |

### Първоначална настройка

```bash
cd fitnessApp
source scripts/env.sh                 # JAVA_HOME, ANDROID_HOME, PATH, NODE_OPTIONS
bash scripts/make-truststore.sh       # само зад корпоративен TLS прокси (Gradle, sdkmanager)
pnpm install
pnpm verify                           # typecheck + lint + тестове
```

`scripts/env.sh` не променя `~/.zshrc`. За постоянна настройка добави ред `source <път>/scripts/env.sh`
в `~/.zshrc` сам.

### Android SDK

Командата `sdkmanager` от Homebrew (v24) пренасочва към новия `android` CLI, който на тази машина не
отговаря. Затова използваме официалните Java-базирани command-line tools v21 (SHA-1 проверен):

```bash
source scripts/env.sh
curl -O https://dl.google.com/android/repository/commandlinetools-mac-15641748_latest.zip
echo "b62a5d8cf63ded173b47be867be4ee058ceda6df  commandlinetools-mac-15641748_latest.zip" | shasum -a 1 -c -
unzip -q commandlinetools-mac-15641748_latest.zip -d /tmp/clt
mkdir -p "$ANDROID_HOME/cmdline-tools" && mv /tmp/clt/cmdline-tools "$ANDROID_HOME/cmdline-tools/latest"
yes | sdkmanager --licenses
sdkmanager "platform-tools" "emulator" "platforms;android-37.0" "build-tools;36.0.0" \
  "system-images;android-37.2;google_apis;arm64-v8a" \
  "system-images;android-36;android-wear-signed;arm64-v8a"
```

## Команди

| Команда | Какво прави |
|---|---|
| `pnpm verify` | TypeScript (strict), ESLint, всички тестове (Vitest + Jest) |
| `pnpm test` | Само тестовете |
| `pnpm test:watch` | Vitest в режим наблюдение |
| `pnpm --filter @fc/web-family build && pnpm --filter @fc/web-family preview` | PWA локално на http://localhost:4173 |
| `cd apps/mobile/android && ./gradlew :wear:testDebugUnitTest :wear:assembleDebug` | Тестове и APK за часовника |
| `pnpm media:*` | Видео – виж [docs/MEDIA.md](docs/MEDIA.md) |

### Стартиране на Android емулатор (debug)

```bash
source scripts/env.sh
avdmanager create avd -n FC_Phone_API37 -k "system-images;android-37.2;google_apis;arm64-v8a" -d pixel_7
emulator -avd FC_Phone_API37 &                      # отделен терминал
cd apps/mobile/android && ./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a
adb install -r app/build/outputs/apk/debug/app-debug.apk && adb reverse tcp:8081 tcp:8081
cd .. && npx react-native start                     # Metro; приложението се отваря от емулатора
```

Първото сглобяване изтегля NDK и зависимости (~40 мин зад прокси), следващите са ~2 мин.
На Android 17 debug версията иска „устройства наблизо“ – нужно е само за Metro.

## Структура

```
apps/mobile        React Native 0.89 (Android + Wear OS модул; iOS проект за Simulator)
apps/web-family    PWA за iPhone (Vite + react-native-web, IndexedDB + WebCrypto)
packages/app       общи екрани, състояние, хранилище (Android + PWA)
packages/contracts схеми и типове (zod), JSON фикстури
packages/planner   план за 56 дни, адаптация, таймери
packages/content   каталог упражнения (одобрен) + видео (media/)
packages/figure    параметрични анимирани илюстрации
packages/i18n      български / английски
packages/pdf       HTML шаблон за PDF
```

## Съдържание и безопасност

Текстовете и илюстрациите на 61-те упражнения са одобрени от треньора. Илюстрациите са собствена
параметрична графика. Видеоклиповете са откъси с реални хора от Wikimedia Commons със свободен лиценз, с автор и
лиценз под видеото, и са чернова, докато треньорът не ги одобри – виж [docs/MEDIA.md](docs/MEDIA.md). Изборът видео/илюстрация
е в „Профил“.
Приложението не поставя диагнози и спира автоматичния план при рискови отговори.

## Гласови команди

Гласът работи само с офлайн български глас на телефона, за да не зависи от интернет по време на
тренировка. На Samsung: Настройки → Общо управление → Изговаряне на текст → предпочитан модул
„Синтезиране на реч от Google“ → настройки → „Инсталиране на гласови данни“ → Български. Без такъв
глас приложението показва съобщение и продължава с надписи, сигнали и вибрация.

## Инсталиране при роднините

Инструкции: телефон и часовник – [docs/RELEASE_ANDROID.md](docs/RELEASE_ANDROID.md); iPhone – [docs/PWA_IPHONE.md](docs/PWA_IPHONE.md).
Android инсталацията е чрез ADB от Mac; ключовете за подписване се създават локално и никога не влизат в Git.
