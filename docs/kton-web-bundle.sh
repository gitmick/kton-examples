#!/usr/bin/env bash
# Vendor kton-web bundles into a page: exactly the files the bundles name, from git at one commit, with
# the kernel wasm, and BUNDLE.json recording the commit, the wasm recipe and every file's sha256.
# kton-web's bundles/build.mjs does the work; this only gets it a clean checkout and a wasm.
#   ./kton-web-bundle.sh <bundle>[,<bundle>…] <out> [kton-web checkout] [commit]
# The checkout is the third argument, or $KTON_WEB.
# The wasm is built from the kernel commit kton-web pins, with wasm/build.sh (-trimpath, so no build
# paths). Its bytes depend on the Go release; CI builds with the one BUNDLE.json names. To use CI's
# build instead, set KTON_WASM to a directory holding its runtime-wasm artifact for that commit.
set -euo pipefail
BUNDLES="$1"; OUT="$2"
KW="${3:-${KTON_WEB:-}}"
[ -n "$KW" ] || { echo "which kton-web checkout? give it as the third argument or set KTON_WEB" >&2; exit 1; }
REV=$(git -C "$KW" rev-parse "${4:-HEAD}^{commit}")
# replace only an earlier bundle (or nothing): never a directory this script did not write
if [ -e "$OUT" ] && [ -n "$(ls -A "$OUT")" ] && [ ! -f "$OUT/BUNDLE.json" ]; then
  echo "$OUT exists and holds no BUNDLE.json - not replacing it" >&2; exit 1; fi
command -v node >/dev/null || { echo "missing: node" >&2; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT

# a clean tree at REV, so nothing from a working checkout (local edits, a local wasm) can slip in
git init -q "$T/kw" && git -C "$T/kw" fetch -q "$KW" "$REV" && git -C "$T/kw" checkout -q --detach "$REV"

if [ -n "${KTON_WASM:-}" ]; then
  mkdir -p "$T/kw/runtime/wasm"; cp "$KTON_WASM"/kton-full.wasm "$KTON_WASM"/manifest.json "$T/kw/runtime/wasm/"
else
  command -v go >/dev/null || { echo "missing: go (or set KTON_WASM to CI's runtime-wasm artifact)" >&2; exit 1; }
  PIN=$(grep -o 'KTON_COMMIT:-[0-9a-f]*' "$T/kw/wasm/fetch-kernel.sh" | cut -d- -f2)
  git clone -q https://github.com/kton-protocol/kton "$T/kton" && git -C "$T/kton" checkout -q "$PIN"
  ( cd "$T/kw" && KTON_SRC="$T/kton" GOFLAGS=-buildvcs=false sh wasm/build.sh full >/dev/null )
fi

rm -rf "$OUT"
node "$T/kw/bundles/build.mjs" "$BUNDLES" "$OUT" --rev "$REV"
node "$T/kw/bundles/build.mjs" --check "$OUT"
