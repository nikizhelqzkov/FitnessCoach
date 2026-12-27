# FitnessCoach

Семейно приложение за класически фитнес, калистеника (по избор с военен тон на командите), домашни и
смесени тренировки. Работи без интернет, без акаунт и без месечни разходи.

> **Състояние:** Етап 0 е готов – логиката, съдържанието и PDF шаблоните са реализирани и покрити с
> автоматични тестове. Мобилното приложение (Етап 1+) е в процес. Нищо не е проверявано на физическо
> устройство. Подробно: [TASKS.md](TASKS.md).

| Документ | Съдържание |
|---|---|
| [docs/AUDIT.md](docs/AUDIT.md) | Технически одит на изискванията, противоречия и решения |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Архитектура, адаптери, данни, сигурност |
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
| `pnpm verify` | TypeScript (strict), ESLint, всички тестове |
| `pnpm test` | Vitest веднъж |
| `pnpm test:watch` | Vitest в режим наблюдение |

## Структура

```
apps/mobile        React Native (Android, iOS) + Wear OS модул   – предстои
apps/web-family    PWA за iPhone                                  – предстои
packages/contracts схеми и типове (zod), JSON фикстури
packages/planner   план за 56 дни, адаптация, таймери
packages/content   каталог упражнения (draft)
packages/figure    параметрични анимирани илюстрации
packages/i18n      български / английски
packages/pdf       HTML шаблон за PDF
```

## Съдържание и безопасност

Всички упражнения са със статус `draft` и се показват като „Демонстрационно съдържание“, докато
треньорът не ги прегледа. Илюстрациите са собствена параметрична графика – без чужди клипове.
Приложението не поставя диагнози и спира автоматичния план при рискови отговори.

## Инсталиране при роднините

Инструкциите за APK, Galaxy Watch и iPhone (PWA) ще бъдат добавени в `docs/` с Етапи 5–7.
Android инсталацията е чрез ADB от Mac; ключовете за подписване се създават локално и никога не влизат в Git.
