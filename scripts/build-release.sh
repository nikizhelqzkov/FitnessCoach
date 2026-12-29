#!/usr/bin/env bash
# Signed phone + watch APKs with the family key; the password lives only in this process.
set -eo pipefail
cd "$(dirname "$0")/.."
source scripts/env.sh >/dev/null
read -rsp "Парола на семейния ключ: " FC_KEYSTORE_PASSWORD
echo
export FC_KEYSTORE_PASSWORD
(cd apps/mobile/android && ./gradlew :app:assembleRelease :wear:assembleRelease)
unset FC_KEYSTORE_PASSWORD
version=$(sed -n 's/.*versionName "\(.*\)".*/\1/p' apps/mobile/android/app/build.gradle | head -1)
mkdir -p artifacts
cp apps/mobile/android/app/build/outputs/apk/release/app-release.apk "artifacts/FitnessCoach-phone-v$version.apk"
cp apps/mobile/android/wear/build/outputs/apk/release/wear-release.apk "artifacts/FitnessCoach-wear-v$version.apk"
(cd artifacts && shasum -a 256 "FitnessCoach-phone-v$version.apk" "FitnessCoach-wear-v$version.apk" | tee SHA256SUMS)
