#!/usr/bin/env bash
# Creates the permanent family release key OUTSIDE the repository. Run it yourself in a terminal:
# keytool asks for the password interactively – never put it in chat, Git or scripts.
set -euo pipefail
source "$(dirname "$0")/env.sh"

KEY_DIR="${FC_KEY_DIR:-$HOME/.fitnesscoach/keys}"
KEYSTORE="$KEY_DIR/fitnesscoach-family.p12"
ALIAS="fitnesscoach-family"
PROPS="$(cd "$(dirname "$0")/.." && pwd)/apps/mobile/android/keystore.properties"

if [ -f "$KEYSTORE" ]; then
  echo "Ключът вече съществува: $KEYSTORE (не се презаписва)." >&2
  exit 1
fi
mkdir -p "$KEY_DIR" && chmod 700 "$KEY_DIR"
unset JAVA_TOOL_OPTIONS
keytool -genkeypair -v -storetype PKCS12 -keystore "$KEYSTORE" -alias "$ALIAS" \
  -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=FitnessCoach Family, O=Family, C=BG"
chmod 600 "$KEYSTORE"
printf 'storeFile=%s\nkeyAlias=%s\n' "$KEYSTORE" "$ALIAS" > "$PROPS"
echo "Готово. Направи резервно копие на $KEYSTORE и паролата на две отделни места извън Git."
keytool -list -v -keystore "$KEYSTORE" -alias "$ALIAS" -storetype PKCS12 2>/dev/null | grep -E "SHA256:" || true
