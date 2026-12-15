#!/usr/bin/env bash
# The nekton viewer (and the graph and compass it opens): kton-web bundle explore, from kton-web at a
# pinned commit, into kw/.
#   ./vendor-kton-web.sh [kton-web checkout] [commit]        (KTON_WASM: see ../kton-web-bundle.sh)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
"$HERE/../kton-web-bundle.sh" explore "$HERE/kw" "${1:-/mnt/c/dev/git-repos/kton-web}" "${2:-HEAD}"
node -e 'const b=require(process.argv[1]);console.log(`kton-web ${b.commit}${b.tag?" ("+b.tag+")":""}\nbundles ${b.bundles.join(", ")}\nkernel pin ${b.kernelPin}\nwasm ${b.wasm.join(", ")} by ${b.wasmRecipe}, ${b.go}\nfiles and their sha256: kw/BUNDLE.json`)' "$HERE/kw/BUNDLE.json" > "$HERE/KTON-WEB.txt"
cat "$HERE/KTON-WEB.txt"
