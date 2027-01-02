#!/bin/sh
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)

if [ "${1:-}" = '--help' ] || [ "$#" -gt 1 ]; then
  printf 'Usage: %s [checkout-or-app-directory]\n' "${0##*/}"
  [ "$#" -eq 1 ] && exit 0
  exit 2
fi

target=${1:-.}
case "$target" in
  /*) ;;
  *) target="$root/$target" ;;
esac

# Prefer omni, but keep archived checkouts and local previews launchable.
if [ "$#" -eq 0 ] && [ ! -f "$target/omni/package.json" ] && [ ! -f "$target/galaxy-code/package.json" ]; then
  for fallback in candidates/custom-api-setup candidates/host-runtime-project-memory candidates/claude-agent-sdk-build candidates/codex-app-server-build candidates/codex-app-server-read-only candidates/ui-02-polish; do
    if [ -d "$root/$fallback" ]; then
      target="$root/$fallback"
      break
    fi
  done
fi
if [ -f "$target/omni/package.json" ]; then
  target="$target/omni"
elif [ -d "$target/galaxy-code" ]; then
  target="$target/galaxy-code"
fi

if [ ! -f "$target/package.json" ] || [ ! -f "$target/electron.vite.config.ts" ]; then
  printf '未找到 OmniHarness 应用目录：%s\n' "$target" >&2
  exit 1
fi

# Finder can launch Terminal with a PATH that lacks Homebrew's bin directory.
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PATH
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  printf '启动需要 Node.js 22.12+ 和 npm。\n' >&2
  exit 1
fi

cd -- "$target"
if [ ! -x node_modules/.bin/electron-vite ]; then
  printf '请先在此目录运行 npm ci 安装依赖：%s\n' "$PWD" >&2
  exit 1
fi

printf '正在启动 OmniHarness：%s\n' "$PWD"
printf '在应用侧栏「添加项目」可选择任意项目目录。\n'
exec npm run dev
