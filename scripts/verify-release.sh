#!/bin/bash
set -euo pipefail

[[ "${APPLE_TEAM_ID:-}" =~ ^[A-Z0-9]{10}$ ]] || { echo '請設定預期的 APPLE_TEAM_ID' >&2; exit 1; }
[[ "$GITHUB_REF_NAME" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
test "v$(node -p 'require("./package.json").version')" = "$GITHUB_REF_NAME"
cd "release/${GITHUB_REF_NAME#v}/mac"
shopt -s nullglob
zips=(./*.zip)
dmgs=(./*.dmg)
test "${#zips[@]}" = 1
test "${#dmgs[@]}" = 1
if [[ "$1" == prepare ]]; then
  printf '%s\n' "$GITHUB_SHA" > COMMIT
  shasum -a 256 COMMIT "${zips[0]}" "${dmgs[0]}" > SHA256SUMS
elif [[ "$1" == verify ]]; then
  test "$(shasum -a 256 SHA256SUMS | cut -d ' ' -f 1)" = "$EXPECTED_MANIFEST"
else
  exit 1
fi
test "$(cat COMMIT)" = "$GITHUB_SHA"
shasum -a 256 COMMIT "${zips[0]}" "${dmgs[0]}" | cmp - SHA256SUMS
work=$(mktemp -d)
trap 'if mount | grep -Fq " on $work/disk "; then hdiutil detach "$work/disk"; fi; rm -rf "$work"' EXIT
ditto -x -k "${zips[0]}" "$work/zip"
hdiutil attach -readonly -nobrowse -mountpoint "$work/disk" "${dmgs[0]}"
for folder in zip disk; do
  app="$work/$folder/VRM Pet.app"
  codesign --verify --deep --strict --verbose=2 "$app"
  identity=$(codesign -dv --verbose=4 "$app" 2>&1)
  grep '^Authority=Developer ID Application:' <<< "$identity"
  grep -Fx "TeamIdentifier=$APPLE_TEAM_ID" <<< "$identity"
  test "$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Contents/Info.plist")" = "${GITHUB_REF_NAME#v}"
done
