#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NON_MARKDOWN_SCAN_GLOBS=(
  --glob '!**/.git'
  --glob '!**/.git/**'
  --glob '!**/.run/**'
  --glob '!**/.tmp/**'
  --glob '!**/node_modules/**'
  --glob '!**/*.[mM][dD]'
  --glob '!**/*.[mM][dD][xX]'
  --glob '!**/*.[mM][aA][rR][kK][dD][oO][wW][nN]'
)

echo "Checking forbidden secret-bearing files..."
if find "$ROOT" \
  \( -path "$ROOT/.git" -o -path "$ROOT/node_modules" -o -path "*/node_modules" \) -prune -o \
  \( -name ".agent.env" -o -name ".agent.env.*" -o -path "*/.run/agent.env" -o -path "*/.run/agent.env.*" \) \
  -type f -print | awk 'END { exit (NR == 0) }'; then
  find "$ROOT" \
    \( -path "$ROOT/.git" -o -path "$ROOT/node_modules" -o -path "*/node_modules" \) -prune -o \
    \( -name ".agent.env" -o -name ".agent.env.*" -o -path "*/.run/agent.env" -o -path "*/.run/agent.env.*" \) \
    -type f -print >&2
  exit 1
fi

if find "$ROOT" \
  \( -path "$ROOT/.git" -o -path "$ROOT/.run" -o -path "$ROOT/.tmp" -o -path "$ROOT/node_modules" -o -path "*/node_modules" \) -prune -o \
  \( -name ".env" -o \( -name ".env.*" ! -name ".env.example" \) -o -name "auth.json" -o -name "*.pem" -o -name "*.key" -o -name "*.token" -o -name "*.secret" \) \
  -type f -print | awk 'END { exit (NR == 0) }'; then
  find "$ROOT" \
    \( -path "$ROOT/.git" -o -path "$ROOT/.run" -o -path "$ROOT/.tmp" -o -path "$ROOT/node_modules" -o -path "*/node_modules" \) -prune -o \
    \( -name ".env" -o \( -name ".env.*" ! -name ".env.example" \) -o -name "auth.json" -o -name "*.pem" -o -name "*.key" -o -name "*.token" -o -name "*.secret" \) \
    -type f -print >&2
  exit 1
fi

echo "Checking archive/build/runtime artifacts..."
if find "$ROOT" \
  \( -path "$ROOT/.git" -o -path "$ROOT/.run" -o -path "$ROOT/.tmp" -o -path "$ROOT/node_modules" -o -path "*/node_modules" \) -prune -o \
  \( -name "*.tar.gz" -o -name "*.tgz" -o -name "*.zip" -o -name "*.log" -o -name "*.pid" \) \
  -type f -print | awk 'END { exit (NR == 0) }'; then
  find "$ROOT" \
    \( -path "$ROOT/.git" -o -path "$ROOT/.run" -o -path "$ROOT/.tmp" -o -path "$ROOT/node_modules" -o -path "*/node_modules" \) -prune -o \
    \( -name "*.tar.gz" -o -name "*.tgz" -o -name "*.zip" -o -name "*.log" -o -name "*.pid" \) \
    -type f -print >&2
  exit 1
fi

echo "Checking stale local absolute paths..."
if rg -n --hidden \
  "${NON_MARKDOWN_SCAN_GLOBS[@]}" \
  -e '(^|[^[:alnum:]_])/(Users|var/folders)/' \
  "$ROOT"; then
  echo "Found local absolute paths in repository files." >&2
  exit 1
fi

if rg -n --hidden \
  "${NON_MARKDOWN_SCAN_GLOBS[@]}" \
  --glob '!scripts/check-portable.sh' \
  --glob '!deploy/start.sh' \
  -e '(^|[^[:alnum:]_])/home/[^/[:space:]]+/[^/[:space:]]+' \
  "$ROOT"; then
  echo "Found local home-directory paths in repository files." >&2
  exit 1
fi

echo "Checking standalone path contract..."
if rg -n --hidden \
  "${NON_MARKDOWN_SCAN_GLOBS[@]}" \
  --glob '!scripts/check-portable.sh' \
  -e 'customer-support repository root' \
  -e 'workspaces/agent-dev-workspace' \
  -e 'external/account-portal-refactor-main-agent' \
  -e '/workspace/agents/customer-support' \
  "$ROOT"; then
  echo "Found stale sandbox/product-bound package paths." >&2
  exit 1
fi

echo "Portable check passed."
