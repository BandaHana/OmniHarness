#!/bin/sh
# Launch the Electron dev app. TypeScript Main owns governance; Python P0 is opt-in only.
set -eu
root="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$root/galaxy-code"
if [ ! -x node_modules/.bin/electron-vite ]; then
  npm ci
fi
exec npm run dev
