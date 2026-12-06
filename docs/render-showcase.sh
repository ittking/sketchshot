#!/usr/bin/env bash
# Re-render the README showcase images (docs/showcase-src/*.svg -> docs/*.png) at 2x.
# Requires Google Chrome on macOS. Usage: bash docs/render-showcase.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

render() {
  local name="$1" width="$2" height="$3"
  "$CHROME" --headless --disable-gpu --hide-scrollbars \
    --force-device-scale-factor=2 \
    --window-size="${width},${height}" \
    --screenshot="${ROOT}/docs/${name}.png" \
    "file://${ROOT}/docs/showcase-src/${name}.svg" >/dev/null 2>&1
  echo "rendered docs/${name}.png"
}

render showcase-capture 960 540
render showcase-laser   960 540
render showcase-colors  960 640
