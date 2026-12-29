# Android: подписване, сглобяване и инсталиране без магазин

## 1. Ключ за семейството (еднократно)

Ключът определя „самоличността“ на приложението. Със загубен ключ обновяването е невъзможно –
ще трябва деинсталиране и загуба на локалните данни. Телефонът и Galaxy Watch трябва да ползват **същия** ключ.

```bash
source scripts/env.sh
bash scripts/create-family-keystore.sh   # пита за парола в терминала
```

- Ключът се записва в `~/.fitnesscoach/keys/fitnesscoach-family.p12` (извън Git).
- `apps/mobile/android/keystore.properties` съдържа само пътя и alias; файлът е в `.gitignore`.
- Паролата **не се пише** във файл. При сглобяване се подава чрез променлива в текущия терминал.
- Направи 2 резервни копия на ключа и паролата (напр. криптиран USB + мениджър на пароли).

## 2. Сглобяване на release APK

Една команда за телефона и часовника (пита за паролата; тя остава само в процеса на скрипта):

```bash
bash scripts/build-release.sh   # artifacts/FitnessCoach-{phone,wear}-v<версия>.apk + SHA256SUMS
```

Ръчно, само за телефона:

```bash
source scripts/env.sh
read -rs FC_KEYSTORE_PASSWORD && export FC_KEYSTORE_PASSWORD   # въведи паролата, не се показва
cd apps/mobile/android
./gradlew assembleRelease
unset FC_KEYSTORE_PASSWORD
```

Без ключ `assembleRelease` дава неподписан APK, който не може да се инсталира – никога не се ползва debug ключ.

Проверка на подписа и отпечатъка:

```bash
$ANDROID_HOME/build-tools/36.0.0/apksigner verify --print-certs app/build/outputs/apk/release/app-release.apk
shasum -a 256 app/build/outputs/apk/release/app-release.apk
```

Преименувай на `FitnessCoach-phone-v<версия>.apk` и запиши SHA-256 до файла.

## 3. Инсталиране на Samsung чрез ADB (избран начин)

ADB инсталациите не изискват регистрация на разработчик (официален FAQ за Android developer verification).

1. На телефона: Настройки → Информация за телефона → Информация за софтуера → 7 × „Номер на компилацията“.
2. Опции за разработчици → USB отстраняване на грешки (или Безжично отстраняване на грешки).
3. От Mac:

```bash
adb devices -l                                  # потвърди, че е правилният телефон
adb install -r FitnessCoach-phone-v0.1.0.apk     # -r = обновяване със запазени данни
```

4. След инсталацията изключи USB/безжичното отстраняване на грешки.

Обновяване: увеличи `versionCode`, същият ключ, `adb install -r`. Никога не деинсталирай при грешка в подписа –
това изтрива данните.

## 4. Galaxy Watch (Wear OS)

Часовникът има отделен APK със **същия** `applicationId` и **същия** ключ – иначе Wear Data Layer не свързва
телефона и часовника. Може да води кратка тренировка и сам, ако телефонът не е наблизо.

```bash
cd apps/mobile/android
./gradlew :wear:assembleRelease          # FitnessCoach-wear-v<версия>.apk след преименуване
```

1. Часовникът е сдвоен с телефона през Galaxy Wearable и е в същата Wi‑Fi мрежа като Mac-а.
2. На часовника: Настройки → Информация за часовника → Софтуер → 5 × „Версия на софтуера“;
   после Опции за разработчици → ADB отстраняване + Безжично отстраняване → „Сдвояване на ново устройство“.
3. От Mac (адресите и портовете се виждат на часовника; портът за сдвояване е различен от този за връзка):

```bash
adb pair WATCH_IP:PAIR_PORT          # въведи кода от часовника
adb connect WATCH_IP:DEBUG_PORT
adb -s WATCH_IP:DEBUG_PORT install -r FitnessCoach-wear-v0.1.0.apk
```

4. При първи старт приеми разрешенията за пулс и известия (по избор – без тях таймерът работи).
5. Изключи безжичното отстраняване на грешки.

## 5. Алтернатива: безплатен Limited Distribution акаунт

Ако в бъдеще роднините трябва да инсталират без Mac: Android Developer Console → Limited Distribution
(безплатно, до 50 устройства, Google акаунт с 2-стъпкова проверка и Google payments profile, без лична карта).
Регистрираш `bg.fitnesscoach.family` с отпечатъка на семейния ключ; всяко устройство дава съгласие чрез QR/линк.

## Състояние

| Стъпка | Статус |
|---|---|
| Конфигурация за подписване (`familyRelease`, без debug ключ) | готово |
| Скрипт за ключа | готово |
| Release APK | след създаване на ключа от собственика |
| Инсталиране на S23 Ultra | 📱 не е изпълнено |
| Wear APK (debug) на Wear OS емулатор | готово |
| Инсталиране на Galaxy Watch6 | 📱 не е изпълнено |
