#!/usr/bin/env bash
# girdi kapisi: bash/patch kullanicilari icin incelik
set -uo pipefail
exec node "$(cd "$(dirname "$0")" && pwd)/uygula.js" "$@"
