#!/usr/bin/env bash
# Builds the macOS system-audio helper into build/sysaudio.
# This is deliberately a no-op outside macOS or when swiftc is absent,
# so ordinary JS checks and non-Mac packaging are not blocked.

set -eu

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE_FILE="$ROOT_DIR/tools/sysaudio/main.swift"
OUTPUT_FILE="$ROOT_DIR/build/sysaudio"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "warning: skipping sysaudio build on non-macOS host" >&2
  exit 0
fi

if ! command -v swiftc >/dev/null 2>&1; then
  echo "warning: swiftc not found; skipping sysaudio build" >&2
  exit 0
fi

mkdir -p "$(dirname "$OUTPUT_FILE")"
swiftc \
  -O \
  -parse-as-library \
  -o "$OUTPUT_FILE" \
  "$SOURCE_FILE" \
  -framework ScreenCaptureKit \
  -framework CoreMedia \
  -framework CoreAudio \
  -framework EventKit
chmod +x "$OUTPUT_FILE"
echo "Built $OUTPUT_FILE"
