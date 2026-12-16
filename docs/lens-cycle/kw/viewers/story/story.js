// The story viewer: loads the records named in the URL, has the kernel wasm verify them and build
// the graph, and draws the story of one file (story-model.js) as ui-design's cards.
//   index.html?union=<url>[,<url>…]&keys=<url>&names=<url>&focus=<sha256 of a file | foton id>
// union, keys and names may repeat (one per registry); the lens passes them exactly so.
import { loadKton } from "../../runtime/kton.js";
import { recordsFromText } from "../../base/source/registry.js";
import { build } from "./story-model.js";
import { sketchUrl } from "../../base/graph/viewconfig.js";
import { esc, typeOf, render } from "./preview.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const list = (k) => params.getAll(k).flatMap((v) => v.split(",")).map((s) => s.trim()).filter(Boolean);

const initial = (name) => esc((String(name).match(/[A-Za-z0-9]/) || ["?"])[0].toUpperCase());
const base = (name) => String(name).split("/").pop();
// a locator is fetched only over https, or from this page's own origin (a relative one); data:,
// javascript: and the rest are refused by what they parse to, not by how they are spelt
const safeUrl = (u) => {
  try {
    const x = new URL(String(u), location.href);
    return x.protocol === "https:" || x.origin === location.origin ? x.href : "";
  } catch { return ""; }
};

async function fetchText(u) {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${u}: ${r.status}`);
  return r.text();
}
async function fetchJson(u) { return JSON.parse(await fetchText(u)); }

async function load() {
  const unions = list("union");
  if (!unions.length) throw new Error("no records named: add ?union=<url of a union.json>");
  const texts = await Promise.all(unions.map(fetchText));
  const records = texts.flatMap((t) => recordsFromText(t).records);
  const keys = Object.assign({}, ...(await Promise.all(list("keys").map((u) => fetchJson(u).catch(() => ({}))))));
  const names = Object.assign({}, ...(await Promise.all(list("names").map((u) => fetchJson(u).catch(() => ({}))))));
  const kton = await loadKton({ profile: "full" });
  const graph = kton.buildGraph(JSON.stringify(records), JSON.stringify(keys), JSON.stringify(names));
  if (graph.error) throw new Error(graph.error);
  // the view configuration (?sketch=): its words for marks, versions and objections. One that does
  // not load is said, not silently replaced by nothing
  let sketch = null, sketchFrom = "";
  const at = sketchUrl(params.get("sketch"), location.href);
  if (params.get("sketch") && !at) throw new Error(`?sketch=${params.get("sketch")}: not a name in sketches/, an https URL or this site`);
  if (at) { sketch = await fetchJson(at.url); sketchFrom = at.from; }
  return { graph, records, names, regs: unions.length, sketch, sketchFrom };
}

// ---- drawing ------------------------------------------------------------------------------------------
const keyChip = (k) => `<span class="key ${k.main ? "main" : "co"}" title="${esc(k.id)}"><i>${initial(k.name)}</i>${esc(k.name)}'s key</span>`;
const focusHref = (hash) => { const q = new URLSearchParams(params); q.set("focus", hash); return "?" + q.toString(); };
const fileChip = (f, out, focus) =>
  `<span class="fchip${out ? " out" : ""}${f.hash === focus ? " focus" : ""}" title="sha256 ${esc(f.full)}">${esc(base(f.name))}</span>`;
// a preview is drawn only from bytes whose sha256 is the file's: the locator says where to look,
// the hash says whether what came back is the file (see checkPreviews)
const img = (f, alt) => f && f.url && safeUrl(f.url)
  ? `<img data-src="${esc(safeUrl(f.url))}" data-hash="${esc(f.full)}" alt="${esc(alt)}">` : "";
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const MAX = 20 << 20;   // a preview fetches the whole file to check its hash; past this it is not tried
// the bytes at a locator, once per address, and whether they are the file: the hash decides, not the address
const got = new Map();
function bytesOf(url, want) {
  const k = url + " " + want;
  if (!got.has(k)) got.set(k, (async () => {
    const r = await fetch(url);
    if (!r.ok) return { err: "its address did not answer" };
    if (+r.headers.get("content-length") > MAX) return { err: "too large to preview here" };
    // read as a stream, so a file whose size the server does not say is not read past the cap
    const parts = []; let n = 0;
    const rd = r.body ? r.body.getReader() : null;
    if (rd) for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      n += value.byteLength;
      if (n > MAX) { rd.cancel(); return { err: "too large to preview here" }; }
      parts.push(value);
    }
    const buf = rd ? await new Blob(parts).arrayBuffer() : await r.arrayBuffer();
    if (buf.byteLength > MAX) return { err: "too large to preview here" };
    const h = hex(await crypto.subtle.digest("SHA-256", buf));
    if (!want || !h.startsWith(want.toLowerCase())) return { err: "the bytes at its address are not this file (another sha256), so they are not shown" };
    return { buf };   // a short hash is the full one's prefix
  })().catch(() => ({ err: "its address did not answer" })));
  return got.get(k);
}

// one file of a step: its name and hash, and below them what is in it - a few rows, the first lines,
// the picture - or, when no record here gives an address, that its bytes are not available to you
function fileRow(f, out, focus, shown = false) {   // shown: the card already draws this picture large
  const at = f.url && safeUrl(f.url);
  const hash = `<span class="hash" title="sha256 ${esc(f.full)}"><span class="alg">sha256 </span>${esc(f.full.slice(0, 8))}…</span>`;
  const by = f.by && f.by.length ? ` It is named by ${f.by.map((n) => esc(n) + "'s key").join(" and ")}.` : "";
  const body = !at ? `<div class="fprev none">Not available to you: these records name it by its hash only, with no address.${by}</div>`
    : f.kind && !shown ? `<div class="fprev" data-src="${esc(at)}" data-hash="${esc(f.full)}" data-kind="${esc(f.kind)}" data-name="${esc(base(f.name))}"><span class="wait">checking its bytes…</span></div>`
    : "";
  return `<div class="frow${out ? " out" : ""}${f.hash === focus ? " focus" : ""}"><div class="fhead"><span class="fname">${esc(base(f.name))}</span>${hash}</div>${body}</div>`;
}


async function checkPreviews(root) {
  const drop = (im) => { const p = im.closest(".prev, .thumb"); (p || im).remove(); };
  const imgs = [...root.querySelectorAll("img[data-src]")].map(async (im) => {
    const { buf } = await bytesOf(im.dataset.src, im.dataset.hash);
    const type = typeOf(im.dataset.src);
    if (!buf || !type) return drop(im);
    im.src = URL.createObjectURL(new Blob([buf], { type }));
    im.removeAttribute("data-src"); im.dataset.checked = "sha256";
  });
  // a file's preview fetches the whole file (its hash needs every byte): only once its row comes near
  // the screen, so a long story on a phone does not download every dataset it names
  const fill = async (el) => {
    const { buf, err } = await bytesOf(el.dataset.src, el.dataset.hash);
    const html = buf ? render(el, buf) : "";
    if (html) { el.innerHTML = html; el.dataset.checked = "sha256"; }
    else if (err) { el.innerHTML = `<span class="wait">Not shown: ${esc(err)}.</span>`; el.classList.add("none"); }
    else el.remove();   // bytes that are the file, of a kind with no preview (not text, not a picture we draw)
    el.removeAttribute("data-src");
  };
  const boxes = [...root.querySelectorAll(".fprev[data-src]")];
  if (typeof IntersectionObserver !== "function") return Promise.all([...imgs, ...boxes.map(fill)]);
  const io = new IntersectionObserver((seen) => {
    for (const e of seen) if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); }
  }, { rootMargin: "400px 0px" });
  for (const el of boxes) io.observe(el);
  await Promise.all(imgs);
}

// the script a command ran: the interpreter and its first argument (Rscript eda.R, nmfe run1.mod), the last
// part of a `cd … &&` chain; the rest are arguments, which the file chips show anyway
const RUNNERS = /^(Rscript|R|python3?|node|bash|sh|julia|nmfe\w*|java|perl|ruby|Rscript\.exe)$/i;
function cmdParts(command) {
  const last = String(command).split(/\s*&&\s*/).pop();
  const t = last.split(/\s+/).filter(Boolean);
  const n = t.length > 1 && RUNNERS.test(t[0]) ? 2 : 1;
  return { script: t.slice(0, n).join(" "), args: t.slice(n).join(" ") };
}
const cmd = (command, cls = "cmd") => {
  const { script, args } = cmdParts(command);
  return `<details class="${cls}"><summary title="${esc(command)}"><b>${esc(script)}</b>${args ? ` <span class="args">${esc(args)}</span>` : ""}</summary>
    <code class="full">${esc(command)}</code></details>`;
};

// the same, as a plain line (inside a link, where a tap must follow the link)
const cmdLine = (command) => {
  const { script, args } = cmdParts(command);
  return `<span class="cline"><b>${esc(script)}</b>${args ? ` <span class="args">${esc(args)}</span>` : ""}</span>`;
};

function card(c, i, S, byId) {
  const v = c.version;
  const head = `<header>
      <div class="ttl">${v ? `<button class="vtab" aria-expanded="false" aria-controls="v-${c.id}">v${v.n} · based on v${v.n - 1 || 1} ⌄</button>` : ""}
        ${cmd(c.command)}</div>
      <div class="sig">${c.keys.map(keyChip).join("")}${c.reran.length ? `<details class="repro"><summary title="${c.same} keys produced these exact files">↻${c.same} same result</summary>
        <div class="rlist">Rerun with identical output files by ${c.reran.map((k) => keyChip({ ...k, main: false })).join("")}</div></details>` : ""}</div>
    </header>`;
  const desc = c.description ? `<p class="desc">${esc(c.description)}</p>` : "";
  const why = c.rationale ? `<details class="why"><summary>Why this way?</summary><p>${esc(c.rationale)}</p></details>` : "";
  const prev = c.image && safeUrl(c.image.url) ? `<a class="prev" href="${esc(safeUrl(c.image.url))}" target="_blank" rel="noopener">${img(c.image, base(c.image.name))}</a>` : "";
  const files = `<div class="flist"><div class="fgrp"><span class="lbl">read</span>${c.read.map((f) => fileRow(f, false, S.focusFile)).join("")}</div>
      <div class="fgrp"><span class="lbl">wrote</span>${c.wrote.map((f) => fileRow(f, true, S.focusFile, !!prev && c.image.hash === f.hash)).join("")}</div></div>`;
  const sts = c.statements.map((s) => `<div class="st${s.objection ? " obj" : ""}">
      <span class="stc">${s.objection ? "objection" : esc(s.label)}</span>${keyChip({ id: s.key, name: s.by, main: false })}
      ${s.uncounted ? `<span class="about uncounted" title="${esc(s.uncountedWhy)}">this claim is not counted: ${esc(s.uncounted)}${c.reran.some((k) => k.id === s.key) ? `. Their rerun's files are identical, which ↻ counts` : ""}</span>` : ""}
      ${s.about ? `<span class="about">about ${esc(base(s.about))}</span>` : ""}
      ${s.text ? `<q>${esc(s.text)}</q>` : ""}</div>`).join("");
  // also made from a file of this step: the first three, the rest folded (a pmx dataset feeds hundreds)
  const alsoRow = (a) => `<div class="arow">${a.image ? `<span class="thumb">${img(a.image, base(a.image.name))}</span>` : ""}
        <div class="abody"><div class="achips">${a.wrote.map((f) => fileChip(f, true)).join("")}</div>
        <div class="aline">${cmd(a.command, "acmd")}<a class="ashow" href="${esc(focusHref(a.wrote[0].hash))}">Show</a></div></div></div>`;
  const also = c.also.length ? `<div class="also"><div>Also made from <span class="mono">${esc(base(c.also[0].via.name))}</span>:</div>
      ${c.also.slice(0, 3).map(alsoRow).join("")}
      ${c.also.length > 3 ? `<details class="more"><summary>${c.also.length - 3} more steps read it</summary>${c.also.slice(3).map(alsoRow).join("")}</details>` : ""}</div>` : "";
  // versions newest on top, the ones next to this step; the rest of the line folded behind a count.
  // A version with siblings (other versions based on the same parent) gets one muted line that opens
  // them, indented, inside the same tray.
  const vi = c.versions.findIndex((x) => x.here), lo = Math.max(0, vi - 2), hi = Math.min(c.versions.length, vi + 3);
  const vnum = (j) => c.versions.length - j;
  const vrow = (x, j, link = true) => `${link ? `<div class="vlink">based on ↓</div>` : ""}<a class="vrow${x.here ? " here" : ""}" href="${esc(focusHref(x.id))}">
        ${x.image ? img(x.image, "") : ""}<span><b>v${vnum(j)}</b> · ${esc(x.key)}'s key ${x.here ? `<span class="herec">shown</span>` : ""}<br>
        ${x.description ? esc(x.description) : cmdLine(x.command)}</span></a>
      ${x.siblings.length ? `<details class="vsib"><summary>+${x.siblings.length} other version${x.siblings.length > 1 ? "s" : ""} based on v${vnum(j) - 1}</summary>
        ${x.siblings.map((y) => `<a class="vrow" href="${esc(focusHref(y.id))}"><span>${esc(y.key)}'s key<br>${y.description ? esc(y.description) : cmdLine(y.command)}</span></a>`).join("")}</details>` : ""}`;
  const rows = (from, to) => c.versions.slice(from, to).map((x, k) => vrow(x, from + k, from + k > 0)).join("");
  const later = c.later && c.later.n > vi - lo ? c.later : null;
  const versions = c.versions.length ? `<div class="versions" id="v-${c.id}" hidden>
      <div class="vhead">${c.versions.length} versions on this line</div>
      ${lo > 0 ? `<details class="vfold"><summary>${lo} later on this line${later && later.lines > 1 ? ` <span class="vall">(${later.n} built on this one in all, in ${later.lines} lines)</span>` : ""} · Show</summary>${rows(0, lo)}</details>` : ""}
      ${rows(lo, hi)}
      ${hi < c.versions.length ? `<details class="vfold"><summary>${c.versions.length - hi} earlier, back to v1 · Show</summary>${rows(hi, c.versions.length)}</details>` : ""}</div>` : "";
  const wrap = `<section class="cardwrap${c.versions.length ? " stacked" : ""}" id="s-${c.id}">
      <article class="card">${head}${versions}${desc}${why}${prev}${files}${sts}${also}</article></section>`;
  // made from: the files this step read that a step in the story wrote, on the line below it
  const lines = c.madeFrom.map((m) => {
    const next = S.cards[i + 1] && S.cards[i + 1].id === m.producer;
    const by = next ? "made by ↓" : `made by ${esc(byId.get(m.producer)?.command || "")} ↓`;
    return `<div class="ln"></div><a class="lchip" href="#s-${m.producer}"><span class="mono">${esc(base(m.file.name))}</span>
      <span class="hash" title="sha256 ${esc(m.file.full)}"><span class="alg">sha256 </span>${esc(m.file.full.slice(0, 4))}… ✓</span><span class="lw">${by}</span></a>`;
  }).join("");
  const srcLines = i === S.cards.length - 1 ? S.sources.map((s) => `<div class="ln"></div><span class="lchip"><span class="mono">${esc(base(s.file.name))}</span>
      <span class="hash" title="sha256 ${esc(s.file.full)}"><span class="alg">sha256 </span>${esc(s.file.full.slice(0, 4))}… ✓</span><span class="lw">↓</span></span>`).join("") : "";
  return wrap + (lines || srcLines ? `<div class="lineage">${lines}${srcLines}<div class="ln"></div></div>` : "");
}

function draw(S, regs, sketch = null, sketchFrom = "") {
  const byId = new Map(S.cards.map((c) => [c.id, c]));
  const a = S.answer;
  if (!a) { $("story").innerHTML = `<p class="state">Nothing verified to tell a story about.</p>`; return; }
  const parts = [`Signed by ${esc(a.signedBy)}'s key`];
  if (a.reruns) parts.push(`${a.reruns === 1 ? "one step" : a.reruns + " steps"} rerun with identical files, by ${a.rerunBy.map((n) => esc(n) + "'s key").join(" and ")}`);
  if (a.objections) parts.push(`${a.objections} objection${a.objections > 1 ? "s" : ""}`);
  const answer = `<div class="answer"><div class="big"><span class="mono">${esc(base(a.file))}</span> rests on ${a.steps} step${a.steps > 1 ? "s" : ""}${a.from ? `, from ${esc(a.from)}'s data` : ""}.</div>
    <div class="sum">${parts.join(" · ")}</div></div>`;
  // the other results: a row when there are few, a filterable fold when there are many (pmx: hundreds)
  const others = S.results;
  const link = (r) => `<a href="${esc(focusHref(r.file.hash))}"${r.file.hash === S.focusFile ? ' aria-current="true"' : ""} data-name="${esc(base(r.file.name).toLowerCase())}">${esc(base(r.file.name))}</a>`;
  const results = others.length < 2 ? "" : others.length <= 8
    ? `<nav class="results" aria-label="other results">Results here: ${others.map(link).join("")}</nav>`
    : `<details class="many"><summary>${others.length} results in these records: show another</summary>
        <input type="search" placeholder="filter by file name" aria-label="filter results">
        <nav class="results" aria-label="other results">${others.map(link).join("")}</nav></details>`;
  const sources = S.sources.map((s) => `<div class="source"><span class="mono">${esc(base(s.file.name))}</span>
      <span class="when">came in from outside: no step here made it${s.key ? ` · brought in by ${esc(s.key)}` : ""}</span></div>`).join("");
  $("story").innerHTML = answer + results + S.cards.map((c, i) => card(c, i, S, byId)).join("") + sources;
  const sigs = S.cards.reduce((n, c) => n + c.keys.length + c.reran.length, 0);
  // which configuration's words the story uses, and from where (as the graph viewer's header does)
  const view = sketch ? `View: ${esc(sketch.label || sketch.name || "unnamed")}${sketchFrom ? ` <span class="from">· ${esc(sketchFrom)}</span>` : ""}.`
    : `View: none (no versions or objections are named).`;
  $("foot").innerHTML = `<span>${sigs} signature${sigs === 1 ? "" : "s"} checked here, in your browser, from ${regs} ${regs > 1 ? "registries" : "registry"}.</span> <span class="view">${view}</span>`;
  const filter = document.querySelector(".many input");
  if (filter) filter.addEventListener("input", () => {
    const f = filter.value.trim().toLowerCase();
    for (const a of document.querySelectorAll(".many .results a")) a.hidden = !!f && !a.dataset.name.includes(f);
  });
  for (const b of document.querySelectorAll(".vtab")) b.addEventListener("click", () => {
    const t = document.getElementById(b.getAttribute("aria-controls"));
    const open = t.hidden; t.hidden = !open; b.setAttribute("aria-expanded", String(open));
    b.textContent = b.textContent.replace(open ? "⌄" : "⌃", open ? "⌃" : "⌄");
  });
  const q = new URLSearchParams(params); q.delete("focus"); if (S.focusFile) q.set("focus", S.focusFile);
  $("asgraph").href = "../graph/index.html?" + q.toString();
  if (S.focus) document.getElementById("s-" + S.focus)?.classList.add("hit");
  checkPreviews($("story"));
}

load().then(({ graph, records, names, regs, sketch, sketchFrom }) => draw(build(graph, records, { names, focus: params.get("focus") || "", sketch }), regs, sketch, sketchFrom))
  .catch((e) => { $("story").innerHTML = `<p class="state err">Could not tell this story: ${esc(e.message)}</p>`; });
