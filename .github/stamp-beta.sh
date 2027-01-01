#!/usr/bin/env sh
set -e

BASE="$(jq -r .version package.json)"
RELEASED="$(git tag --list | sed -n 's/^v\{0,1\}\([0-9]*\.[0-9]*\.[0-9]*\)$/\1/p' | sort -V | tail -n 1)"

if [ -n "$RELEASED" ] && [ "$(printf '%s\n%s\n' "$BASE" "$RELEASED" | sort -V | tail -n 1)" = "$RELEASED" ]; then
  BASE="$(echo "$RELEASED" | awk -F. '{ printf "%d.%d.%d", $1, $2, $3 + 1 }')"
fi

VERSION="$BASE-beta.$(git rev-list --count HEAD)"
jq --arg v "$VERSION" '.version = $v' package.json > package.tmp.json
mv package.tmp.json package.json
echo "$VERSION"
