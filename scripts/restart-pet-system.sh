#!/bin/zsh

set -u
if (( $# )); then
  case "$1" in
    --app-config=/*) (( $# == 1 )) || exit 2; export VRM_PET_APP_CONFIG="${1#*=}" ;;
    --app-config) (( $# == 2 )) || exit 2; [[ "${2:-}" == /* ]] || exit 2; export VRM_PET_APP_CONFIG="$2" ;;
    *) exit 2 ;;
  esac
fi
unsetopt BG_NICE

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PID_FILE="$(node "$PROJECT_DIR/scripts/data-dir.mjs" pid)" || exit 1
LOG_DIR="$(node "$PROJECT_DIR/scripts/data-dir.mjs" logs)" || exit 1
mkdir -p "$LOG_DIR"

log() {
  print -r -- "$(date '+%Y-%m-%dT%H:%M:%S%z') $1" >> "$LOG_DIR/restart-$(date -u +%F).log"
}

cd "$PROJECT_DIR" || exit 1
node scripts/cleanup-dev.mjs || { log "重啟失敗，請確認實例身分"; exit 1; }
log "正在重啟本實例"
nohup node scripts/run-logged.mjs >/dev/null 2>&1 &
log "重啟指令已送出，launcher PID $!"
