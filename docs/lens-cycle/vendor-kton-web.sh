#!/usr/bin/env bash
# The lens and the graph viewer this page uses (kton-web bundles lens and explore: the graph viewer,
# the compass and the sketches it loads), from kton-web at a pinned commit, into kw/ (+ lens.js,
# viewer.html). The other pages in docs/ keep docs/lens.js and docs/viewer.html; this one reads the
# current viewer: ↻N over every signature on a foton, people and keys named without a red mark.
#   ./vendor-kton-web.sh [kton-web checkout] [commit]        (KTON_WASM: see ../kton-web-bundle.sh)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
"$HERE/../kton-web-bundle.sh" lens,explore "$HERE/kw" "${1:-/mnt/c/dev/git-repos/kton-web}" "${2:-HEAD}"
cp "$HERE/kw/viewers/lens/lens.js" "$HERE/lens.js"
cat > "$HERE/viewer.html" <<'HTML'
<!doctype html><meta charset="utf-8"><title>kton · graph viewer</title>
<script>
// hand the lens's parameters on into kw/: every ?union= (one per registry), made absolute; the
// talk view (descriptions as labels, statements folded into their steps) unless one is named, with
// the pmx configuration it is a preset of (sketches/pmx.json)
var q = new URLSearchParams(location.search), out = new URLSearchParams();
q.forEach(function (v, k) {
  out.append(k, ["union", "keys", "names", "graph", "select"].indexOf(k) >= 0 ? new URL(v, location.href).href : v); });
if (!out.has("panel") && !out.has("preview")) out.set("panel", "closed");
if (!out.has("view")) out.set("view", JSON.stringify({ preset: "pmx", node: { font: 14, wrap: 22 }, graph: { hide: ["claim", "ref", "entity", "source:code", "source:single-use"] } }));
if (!out.has("sketch")) out.set("sketch", "pmx");
location.replace("kw/viewers/graph/index.html?" + out.toString() + location.hash);
</script>
HTML
node -e 'const b=require(process.argv[1]);console.log(`kton-web ${b.commit}${b.tag?" ("+b.tag+")":""}\nbundles ${b.bundles.join(", ")}\nkernel pin ${b.kernelPin}\nwasm ${b.wasm.join(", ")} by ${b.wasmRecipe}, ${b.go}\nfiles and their sha256: kw/BUNDLE.json`)' "$HERE/kw/BUNDLE.json" > "$HERE/KTON-WEB.txt"
cat "$HERE/KTON-WEB.txt"
