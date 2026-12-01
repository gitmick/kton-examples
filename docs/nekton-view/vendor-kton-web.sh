#!/usr/bin/env bash
# The nekton viewer (and the graph and compass it opens) from kton-web at a pinned commit, into kw/.
#   ./vendor-kton-web.sh [kton-web checkout] [commit]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
KW="${1:-/mnt/c/dev/git-repos/kton-web}"; REV=$(git -C "$KW" rev-parse "${2:-HEAD}")
# the wasm is BUILT here, from the kernel kton-web pins and with the Go on PATH, not copied from a checkout's
# local build: so KTON-WEB.txt can say exactly what made it, and anyone can rebuild it byte for byte
PIN=$(git -C "$KW" show "$REV:wasm/fetch-kernel.sh" | grep -o 'KTON_COMMIT:-[0-9a-f]*' | cut -d- -f2)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
git clone -q https://github.com/kton-protocol/kton "$T/kton" && git -C "$T/kton" checkout -q "$PIN"
git -C "$KW" archive "$REV" wasm | tar -x -C "$T"
KTON_SRC="$T/kton" OUT="$T/out" sh "$T/wasm/build.sh" >/dev/null
rm -rf "$HERE/kw"; mkdir -p "$HERE/kw"
git -C "$KW" archive "$REV" core runtime viewers/nekton viewers/graph viewers/compass sketches | tar -x -C "$HERE/kw"
mkdir -p "$HERE/kw/runtime/wasm"; cp "$T/out/kton-full.wasm" "$T/out/manifest.json" "$HERE/kw/runtime/wasm/"
{ echo "kton-web $REV"; echo "kernel pin $PIN"; echo "wasm built with $(go version | cut -d' ' -f3-) by wasm/build.sh"
  echo "kton-full.wasm sha256:$(sha256sum "$HERE/kw/runtime/wasm/kton-full.wasm" | cut -d' ' -f1)"; } > "$HERE/KTON-WEB.txt"
cat "$HERE/KTON-WEB.txt"
