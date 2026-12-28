#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> Type checking (tsc -b)"
./node_modules/.bin/tsc -b

echo "==> Unit tests (vitest run)"
./node_modules/.bin/vitest run

echo "==> Lint (eslint)"
./node_modules/.bin/eslint .

echo "==> Production build (vite build)"
./node_modules/.bin/vite build

echo "==> Public build: no accounts, no database code, nothing sent"
./node_modules/.bin/vite build --mode public
if grep -rlEi "pocketbase|/api/|XMLHttpRequest|sendBeacon|WebSocket|EventSource|[^a-z.]fetch\(" dist-public/assets; then
  echo "The files above can reach a server" >&2
  exit 1
fi
earlier="$(sed -n 's/^export const EARLIER_PREFIX = "\(.*\)_";$/\1/p' src/storage/earlierNames.ts)"
if [ -z "$earlier" ] || grep -rli "$earlier" dist-public; then
  echo "The public files must not hold the app's earlier name" >&2
  exit 1
fi
grep -q "connect-src 'none'" dist-public/index.html dist-public/_headers
for file in 404.html robots.txt sitemap.xml og.png; do test -s "dist-public/$file"; done
test ! -e dist-public/sw.js
