#!/usr/bin/env bash
# Builds ~/.fitnesscoach/truststore.p12 = JDK default CAs + certificates trusted by macOS keychains.
# Needed only behind a TLS-intercepting proxy (Gradle, sdkmanager). Contains public certificates only.
set -euo pipefail
source "$(dirname "$0")/env.sh"

OUT_DIR="$HOME/.fitnesscoach"
OUT="$OUT_DIR/truststore.p12"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT_DIR"

unset JAVA_TOOL_OPTIONS
rm -f "$OUT"
keytool -importkeystore -noprompt \
  -srckeystore "$JAVA_HOME/lib/security/cacerts" -srcstorepass changeit \
  -destkeystore "$OUT" -deststoretype PKCS12 -deststorepass changeit >/dev/null 2>&1

for kc in /Library/Keychains/System.keychain /System/Library/Keychains/SystemRootCertificates.keychain "$HOME/Library/Keychains/login.keychain-db"; do
  [ -f "$kc" ] && security find-certificate -a -p "$kc" >> "$WORK/all.pem" 2>/dev/null || true
done

awk -v dir="$WORK" '/BEGIN CERTIFICATE/{n++; f=sprintf("%s/c%04d.pem", dir, n)} f{print > f} /END CERTIFICATE/{close(f); f=""}' "$WORK/all.pem"

added=0
for pem in "$WORK"/c*.pem; do
  alias="macos-$(basename "$pem" .pem)"
  if keytool -importcert -noprompt -alias "$alias" -file "$pem" -keystore "$OUT" -storetype PKCS12 -storepass changeit >/dev/null 2>&1; then
    added=$((added + 1))
  fi
done
echo "Truststore: $OUT (+$added macOS certificates)"
