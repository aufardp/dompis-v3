#!/usr/bin/env bash
# Run on the DOMPIS application host after starting the systemd units.
set -euo pipefail

api_port=${DOMPIS_API_PORT:-3000}
root=${DOMPIS_APP_ROOT:-/www/wwwroot/dompis-v3}
if [[ ! $api_port =~ ^[0-9]{1,5}$ ]] || (( 10#$api_port < 1 || 10#$api_port > 65535 )); then
  printf 'Port API tidak valid.\n' >&2
  exit 2
fi

check_unit() {
  local unit=$1 entrypoint=$2 pid directory process_pid executable arguments
  local -a matching_pids=()
  systemctl is-active --quiet "$unit" || { printf '%s tidak aktif.\n' "$unit" >&2; return 1; }
  pid=$(systemctl show "$unit" --property=MainPID --value)
  [[ $pid =~ ^[1-9][0-9]*$ ]] || return 1
  while read -r process_pid executable arguments; do
    [[ ${executable##*/} == bun ]] || continue
    [[ " $arguments " == *" $entrypoint "* || " $arguments " == *" $root/$entrypoint "* ]] || continue
    if [[ " $arguments " != *" $root/$entrypoint "* ]]; then
      directory=$(readlink "/proc/$process_pid/cwd" 2>/dev/null) || continue
      [[ $directory == "$root" ]] || continue
    fi
    matching_pids+=("$process_pid")
  done < <(ps -eo pid=,args=)
  if [[ ${#matching_pids[@]} != 1 || ${matching_pids[0]:-} != "$pid" ]]; then
    printf '%s harus memiliki satu proses yang cocok dengan MainPID. Proses ditemukan: %s.\n' "$unit" "${#matching_pids[@]}" >&2
    return 1
  fi
}

check_unit dompis-api.service apps/api/dist/index.js
check_unit dompis-worker.service apps/worker/src/index.ts
api_pid=$(systemctl show dompis-api.service --property=MainPID --value)
listeners=$(ss -H -ltnp "sport = :$api_port")
if [[ -z $listeners || $listeners == *$'\n'* || $listeners != *"pid=$api_pid,"* ]]; then
  printf 'Port API harus memiliki satu listener milik MainPID dompis-api. Jalankan pemeriksaan sebagai operator host.\n' >&2
  exit 1
fi
owners=${listeners#*pid=$api_pid,}
if [[ $owners == *pid=* || ${listeners%%pid=*} != "${listeners%%pid=$api_pid,*}" ]]; then
  printf 'Listener API dimiliki lebih dari satu proses.\n' >&2
  exit 1
fi
printf 'OK: API dan worker masing-masing berjalan di satu proses milik systemd.\n'
