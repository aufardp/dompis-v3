#!/usr/bin/env bash
# Scheduler or monitoring service handles consecutive failures and notification.
set -euo pipefail

origin=${1:-}
origin=${origin%/}
if [[ $# != 1 || ! $origin =~ ^https://[a-zA-Z0-9.-]+(:[0-9]+)?$ ]]; then
  printf 'Penggunaan: bash ops/check-public-health.sh https://domain-dompis\n' >&2
  exit 2
fi

check() {
  local label=$1 path=$2 expected=$3 body
  if ! body=$(curl --fail --silent --show-error --connect-timeout 5 --max-time 10 \
    --max-filesize 2097152 --proto '=https' "$origin$path") || [[ ! $body =~ $expected ]]; then
    printf 'GAGAL: %s\n' "$label" >&2
    return 1
  fi
  printf 'OK: %s\n' "$label"
}

failed=0
check 'Frontend' / 'data-sveltekit-preload-data="hover"' || failed=1
check 'API hidup' /health/live '"status"[[:space:]]*:[[:space:]]*"alive"' || failed=1
check 'API siap' /health/ready '"status"[[:space:]]*:[[:space:]]*"ready"' || failed=1
exit "$failed"
