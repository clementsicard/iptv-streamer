#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${ROOT_DIR}/dist"
mkdir -p "${OUT_DIR}"

echo "Building Android TV APK in Docker (first run downloads Android SDK 35 + Gradle deps)..."
DOCKER_BUILDKIT=1 docker build \
  --file "${ROOT_DIR}/android-tv/Dockerfile.build" \
  --target export \
  --output "type=local,dest=${OUT_DIR}" \
  "${ROOT_DIR}/android-tv"

echo "APK ready: ${OUT_DIR}/tuner-android-tv.apk"
