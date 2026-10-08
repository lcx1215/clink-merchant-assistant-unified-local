#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "==> release verification"
bash scripts/verify-release.sh

if [[ "${LIGHTWEIGHT_PUSH_CANDIDATE:-false}" == "true" ]]; then
  echo "==> lightweight staged candidate check"
  node scripts/check-lightweight-push-candidate.mjs

  echo "==> lightweight outgoing candidate check"
  candidate_range="${LIGHTWEIGHT_PUSH_RANGE:-}"
  if [[ -z "$candidate_range" ]] && git rev-parse --verify github/main >/dev/null 2>&1; then
    candidate_range="github/main..HEAD"
  fi
  if [[ -n "$candidate_range" ]]; then
    node scripts/check-lightweight-push-candidate.mjs --range "$candidate_range"
  else
    echo "No GitHub main ref or explicit lightweight range is available; skipped outgoing range check"
  fi
fi

echo "==> local credential environment file scan"
credential_env_hits="$(find . \
  -path './.git' -prune -o -path './node_modules' -prune -o \
  -type f \( -name '.agent.env' -o -name '.agent.env.*' -o -path '*/.run/agent.env' -o -path '*/.run/agent.env.*' \) \
  -print)"
if [[ -n "$credential_env_hits" ]]; then
  echo "Local credential environment files block upload:" >&2
  printf '%s\n' "$credential_env_hits" >&2
  exit 1
fi

echo "==> redacted secret scan"
secret_hits=""
for pattern in \
  'gh[opsu]_[A-Za-z0-9_]{30,}' \
  'github_pat_[A-Za-z0-9_]{20,}' \
  'sk-[A-Za-z0-9_-]{20,}' \
  'AKIA[0-9A-Z]{16}' \
  '-----BEGIN (RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----'
do
  hits="$(rg -I -n --with-filename --no-heading --hidden \
    --glob '!**/.git/**' \
    --glob '!**/node_modules/**' \
    --glob '!**/.tmp/**' \
    --glob '!**/.run/**' \
    -e "$pattern" . | awk -F: '{ print $1 ":" $2 }' | sort -u || true)"
  if [[ -n "$hits" ]]; then
    secret_hits="${secret_hits}${hits}"$'\n'
  fi
done

if [[ -n "$secret_hits" ]]; then
  echo "Potential secret-like values found; paths only:" >&2
  printf '%s' "$secret_hits" | sort -u >&2
  exit 1
fi

echo "==> transient artifact scan"
artifact_hits="$(find . -path './.git' -prune -o -path './node_modules' -prune -o \
  -type f \( \
    -name '*.sqlite' -o \
    -name '*.sqlite-*' -o \
    -name '*.db' -o \
    -name '*.tar.gz' -o \
    -name '*.tgz' -o \
    -name '*.zip' -o \
    -name '*.log' -o \
    -name '.env' -o \
    -name '*.pid' -o \
    -name 'auth.json' -o \
    -name '*.pem' -o \
    -name '*.key' -o \
    -name '*.token' -o \
    -name '*.secret' \
  \) -print | sort)"

if [[ -n "$artifact_hits" ]]; then
  echo "Upload-blocking transient files found:" >&2
  printf '%s\n' "$artifact_hits" >&2
  exit 1
fi

echo "Upload readiness verification passed."
