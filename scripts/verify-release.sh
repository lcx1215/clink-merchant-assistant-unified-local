#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

bash scripts/check-portable.sh
npm run verify:full-local
npm run verify:internal

echo "Release verification passed."
