#!/usr/bin/env bash
# Source from the repo root:  source scripts/env.sh
export JAVA_HOME="/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"

# Corporate TLS proxy: trust the macOS system certificates instead of disabling TLS checks.
export NODE_OPTIONS="--use-system-ca${NODE_OPTIONS:+ $NODE_OPTIONS}"
FC_TRUSTSTORE="$HOME/.fitnesscoach/truststore.p12"
if [ -f "$FC_TRUSTSTORE" ]; then
  FC_TLS="-Djavax.net.ssl.trustStore=$FC_TRUSTSTORE -Djavax.net.ssl.trustStoreType=PKCS12 -Djavax.net.ssl.trustStorePassword=changeit"
  export JAVA_TOOL_OPTIONS="$FC_TLS"
fi
