#!/bin/sh
# metadata.version: "1.0.1"
# metadata.updated_at: "2026-12-16T13:16+00:00"
set -eu
kit=$(CDPATH= cd -P "$(dirname "$0")" && pwd)
root=$(pwd -P)
HOME=$(CDPATH= cd -P "${HOME:?未設定家目錄}" && pwd)
[ "$root" != "$HOME" ] && [ "$root" != / ] && [ "$root" != "$kit" ] || {
  echo '請在目標專案根目錄執行。' >&2
  exit 1
}
(
  cd "$kit"
  shasum -a 256 -c - <<'HASH'
61f866b787e42cc18fd00f81906d8203981a12cb4021933b4947503470fc5619  agents.zip
edcd870baa26fd224295d5275ae111fcfdae51c700af2df7d442e6789e3c4c5f  skills.zip
HASH
  unzip -tq agents.zip
  unzip -tq skills.zip
)
check_path() {
  path=$1
  while [ "$path" != . ] && [ "$path" != / ]; do
    if [ -L "$path" ] || { [ -e "$path" ] && [ ! -d "$path" ]; }; then
      echo "目錄衝突或符號連結，已停止 $path" >&2
      exit 1
    fi
    path=$(dirname "$path")
  done
}
process_zip() {
  archive=$kit/$1
  base=$2
  entries=$(unzip -Z1 "$archive")
  while IFS= read -r file; do
    case "$file" in */) continue ;; esac
    dest=$base/$file
    dir=$(dirname "$dest")
    check_path "$dir"
    if [ -L "$dest" ] || [ -e "$dest" ]; then
      if [ "$file" = AGENTS.md ] && [ ! -L "$dest" ] && [ -f "$dest" ]; then
        if [ "$phase" = install ]; then
          echo '保留專案既有的 AGENTS.md，未合併協作規則模板。'
        fi
        continue
      fi
      if [ -L "$dest" ] || [ ! -f "$dest" ] || ! unzip -p "$archive" "$file" | cmp -s - "$dest"; then
        echo "保留原檔，內容或類型衝突 $dest" >&2
        exit 1
      fi
    elif [ "$phase" = install ]; then
      mkdir -p "$dir"
      (set -C; unzip -p "$archive" "$file" > "$dest")
      unzip -p "$archive" "$file" | cmp -s - "$dest"
      added=$((added + 1))
    fi
  done <<EOF
$entries
EOF
}
added=0
for phase in check install; do
  process_zip agents.zip "$HOME/.codex/agents"
  process_zip skills.zip "$root"
done
echo "已核對代理、技能與專案協作檔，新增 $added 個檔案。"
