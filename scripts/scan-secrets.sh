#!/usr/bin/env bash
set -euo pipefail

target="${1:-.}"
if ! command -v rg >/dev/null 2>&1; then
  echo "Secret scan unavailable: ripgrep (rg) is required" >&2
  exit 2
fi

cd "$target"
secret_hits=""
for pattern in \
  'gh[opsu]_[A-Za-z0-9_]{30,}' \
  'github_pat_[A-Za-z0-9_]{20,}' \
  'sk-[A-Za-z0-9_-]{20,}' \
  'AKIA[0-9A-Z]{16}' \
  '-----BEGIN (RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----'
do
  if hits="$(rg -I -n --with-filename --no-heading --hidden --no-ignore \
    --glob '!**/.git/**' \
    --glob '!**/node_modules/**' \
    --glob '!**/.tmp/**' \
    --glob '!**/.run/**' \
    -e "$pattern" . | awk -F: '{ print $1 ":" $2 }' | sort -u)"; then
    :
  else
    scan_status=$?
    if [[ "$scan_status" -ne 1 ]]; then
      echo "Secret scan failed with status $scan_status; refusing upload readiness" >&2
      exit 2
    fi
    hits=""
  fi
  if [[ -n "$hits" ]]; then
    secret_hits="${secret_hits}${hits}"$'\n'
  fi
done

if [[ -n "$secret_hits" ]]; then
  echo "Potential secret-like values found; paths only:" >&2
  printf '%s' "$secret_hits" | sort -u >&2
  exit 1
fi
