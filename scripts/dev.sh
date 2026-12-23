#!/bin/sh
# Launch the existing Electron dev app. Main discovers and starts Python Core.
set -eu
root="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$root/galaxy-code"
if [ ! -x node_modules/.bin/electron-vite ]; then
  npm ci
fi
exec npm run dev
