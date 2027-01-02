#!/bin/sh
# Launch the OmniHarness desktop app.
set -eu
root="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$root/omni"
if [ ! -x node_modules/.bin/electron-vite ]; then
  npm ci
fi
exec npm run dev
