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
  -type f \( \
    -name '.env' -o \( -name '.env.*' ! -name '.env.example' \) -o \
    -name '.agent.env' -o -name '.agent.env.*' -o \
    -path '*/.run/agent.env' -o -path '*/.run/agent.env.*' \
  \) \
  -print)"
if [[ -n "$credential_env_hits" ]]; then
  echo "Local credential environment files block upload:" >&2
  printf '%s\n' "$credential_env_hits" >&2
  exit 1
fi

echo "==> redacted secret scan"
bash scripts/scan-secrets.sh "$ROOT"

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
