#!/bin/sh
set -eu

if ! command -v node >/dev/null 2>&1 || ! node -e "if (Number(process.versions.node.split('.')[0]) < 22) process.exit(1)"; then
    echo "Install Node.js 22 or newer before running this installer." >&2
    exit 1
fi
cd "$(dirname "$0")"
npm ci --omit=dev --ignore-scripts
