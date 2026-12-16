/**
 * The story of one file: the steps it rests on, read from a verified graph and the records next to it.
 *
 * Pure: (graph, records, names, focus) in, a plain object out; story.js only draws it. The shape
 * follows ui-design's story-viewer sketch (imvprototypes sketch/story-viewer-2026-12-15):
 *
 *   - one CARD per step, the step that made the focused file first, then the steps it rests on;
 *   - between cards only MADE FROM: the file by hash, its producer below ("made by ↓");
 *   - BASED ON never between cards: earlier versions of a step sit in the card's versions tray;
 *   - a step's first signature is its signer, on the card. Every other key that vouches for the same
 *     output bytes goes behind ↻N, which counts the distinct keys: one that signed the same foton
 *     (identity is over the content, outputs included: SPEC 5.4, so a second signature on it is a
 *     byte-identical rerun, as kton-examples' lens paper records Reviewer 2's), and one whose own
 *     foton wrote the identical output set (that foton folds into this card);
 *   - what others said about a step (verified claims) sits on its card; an objection in amber.
 *
 * Only verified records count: a step, a claim, a description or a version link from a record the
 * kernel did not verify is not shown as if it were true (annotate.js reads only verified claims).
 */
import { indexGraph } from "../../base/graph/nav.js";
import { annotations, relationEdges, fullHashes, verifiedRecords, vocabulary } from "../../base/graph/annotate.js";

const IMAGE = /\.(?:png|jpe?g|gif|svg|webp)$/i;
// what a preview of the bytes looks like: a picture, a few table rows, the first lines; nothing for the rest
const TABLE = /\.(?:csv|tsv)$/i;
const TEXT = /\.(?:txt|r|py|sh|jl|mod|ctl|lst|md|json|yaml|yml|toml|rq|sql|js|mjs|log|cfg|ini|xml|html|tex|do|sas)$/i;
const kindOf = (name) => IMAGE.test(name) ? "image" : TABLE.test(name) ? "table" : TEXT.test(name) ? "text" : "";
function wellFormedReproduces(f = {}) {
    const level = String(f.level || "");
    return level === "L0" || level === "L2" || (level === "L1" && !!f.normalizer);
}
const strip = (h) => String(h || "").replace(/^sha256:/, "").toLowerCase();
const short = (h) => strip(h).slice(0, 32);

function payloadOf(rec) {
    try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(rec.envelope.payload), (c) => c.charCodeAt(0)))); } catch { return null; }
}

/** Where a file's bytes can be fetched (its first locator), by full or short hash. */
function locators(records) {
    const m = new Map();
    for (const rec of records || []) {
        const p = payloadOf(rec);
        if (!p) continue;
        for (const r of [...(p.subject || []), ...((p.predicate && p.predicate.inputs) || [])]) {
            const h = strip(r && r.digest && r.digest.sha256), u = r && (Array.isArray(r.uri) ? r.uri[0] : r.uri);
            if (h && u && !m.has(short(h))) m.set(short(h), String(u));
        }
    }
    return m;
}

/**
 * build(graph, records, {names, focus}) -> {
 *   answer: {file, steps, from, signedBy, rerunBy, reruns (steps), objections},
 *   cards: [{id, command, description, rationale, keys:[{id,name,main}] (the signer), reran:[{id,name}], same, image,
 *            read:[file], wrote:[file], statements:[{by, key, label, text, objection, uncounted}],
 *            versions:[{id, command, description, image, here, siblings:[…]}], version:{n,of}, later:{n,lines},
 *            also:[{file, step}], madeFrom:[{file, producer}]}],
 *   sources: [{file, kind, key}], results: [{file, step}], focus
 * }
 * file = {hash (short), full, name, url, image, kind: image|table|text|"" (the preview), by: [names of the keys
 *         whose steps read or wrote it]}
 */
export function build(graph, records, { names = {}, focus = "", sketch = null } = {}) {
    const G = indexGraph(graph);
    // what counts as a mark, a version relation or an objection is the view configuration's (ADR-001
    // step 5b): without one, statements are shown as they are and no step has versions
    const vocab = vocabulary(sketch || {});
    const ann = annotations(G, records, vocab);
    const rels = relationEdges(G, records, vocab);
    // addresses and full hashes only from records the kernel verified: a refused record that names a
    // file must not decide where its preview comes from (kton-review on #32)
    const full = fullHashes(records, G);
    const loc = locators(verifiedRecords(G, records));
    const keyName = (k) => names[k] || k;
    const file = (f) => {
        const h = short(f.hash);
        return { hash: h, full: full.get(h) || h, name: f.name || h.slice(0, 12), url: loc.get(h) || "", image: IMAGE.test(f.name || ""),
            kind: kindOf(f.name || ""), by: [...(namedBy.get(h) || [])] };
    };
    // whose verified steps name a file (read or wrote it): what a reader learns about a file these
    // records give no address for - who has seen the bytes, not where they are
    const namedBy = new Map();

    // steps: verified foton nodes, one per id (the same run signed again joins it)
    const steps = new Map();
    for (const n of G.nodes) {
        if (n.type !== "foton" || !n.verified) continue;
        const s = steps.get(n.id) || steps.set(n.id, { id: n.id, nodes: [], keys: [], reran: [], inputs: n.inputs || [], outputs: n.outputs || [] }).get(n.id);
        s.nodes.push(n);
        for (const k of [n.signer, ...(n.signers || [])]) if (k && !s.keys.includes(k)) s.keys.push(k);
    }
    // a rerun folds into the first step only when it read the same bytes and wrote the same bytes.
    // Outputs alone are not enough: a step with other inputs (another command, another key) that
    // happened to write the same file would vanish into this one (kton-review on #32). Not the
    // command either: the Ethics Committee's rerun writes under another name, and a node's label is
    // not always its command.
    const outKey = (s) => s.outputs.length ? [s.inputs.map((i) => short(i.hash)).sort().join(","), s.outputs.map((o) => short(o.hash)).sort().join(",")].join(" -> ") : "";
    const byOutputs = new Map(), alias = new Map();
    for (const s of steps.values()) {
        const k = outKey(s);
        if (!k) continue;
        const first = byOutputs.get(k);
        if (!first) { byOutputs.set(k, s); continue; }
        for (const key of s.keys) if (!first.keys.includes(key) && !first.reran.includes(key)) first.reran.push(key);
        alias.set(s.id, first.id);
        steps.delete(s.id);
    }
    const canon = (id) => alias.get(id) || id;
    for (const s of steps.values()) for (const f of [...s.inputs, ...s.outputs]) {
        const h = short(f.hash), m = namedBy.get(h) || namedBy.set(h, new Set()).get(h);
        for (const k of [...s.keys, ...s.reran]) m.add(keyName(k));
    }

    // producer of each file: the step whose outputs carry its hash
    const producer = new Map();
    for (const s of steps.values()) for (const o of s.outputs) if (!producer.has(short(o.hash))) producer.set(short(o.hash), s.id);
    const consumers = new Map();
    for (const s of steps.values()) for (const i of s.inputs) (consumers.get(short(i.hash)) || consumers.set(short(i.hash), []).get(short(i.hash))).push(s.id);

    // versions: verified relations the configuration draws as a development (tree) or an adaptation
    const parentOf = new Map(), childOf = new Map();
    for (const r of rels) if (r.as === "tree" || r.as === "adapted") {
        const a = canon(r.from), b = canon(r.to);
        if (steps.has(a) && steps.has(b)) { parentOf.set(a, b); (childOf.get(b) || childOf.set(b, []).get(b)).push(a); }
    }
    const chainOf = (id) => {                      // oldest first, through parents and the newest children
        const up = [];
        for (let x = id, seen = new Set(); x && !seen.has(x); x = parentOf.get(x)) { seen.add(x); up.unshift(x); }
        const down = [];
        for (let x = id, seen = new Set([id]); (childOf.get(x) || []).length;) {
            x = childOf.get(x)[childOf.get(x).length - 1];
            if (seen.has(x)) break; seen.add(x); down.push(x);
        }
        return [...up, ...down];
    };

    // statements: verified claims about a step or about a file a step wrote
    const statements = new Map();
    for (const e of G.edges) {
        if (e.kind !== "about") continue;
        const c = G.byId.get(e.from);
        if (!c || c.type !== "claim" || !c.verified) continue;
        const target = steps.has(canon(e.to)) ? canon(e.to) : producer.get(short(e.to));
        if (!target) continue;
        const role = String(c.role || c.label || "");
        if (/(^|[/#-])(description|hasrationale|parent-step|based-on)$/i.test(role)) continue;   // on the card already
        const about = steps.has(canon(e.to)) ? "" : ((steps.get(target).outputs.find((o) => short(o.hash) === short(e.to)) || {}).name || "");
        (statements.get(target) || statements.set(target, []).get(target)).push({
            key: c.signer, by: keyName(c.signer), label: role.replace(/-/g, " "), text: c.text || c.headline || "",
            headline: c.headline || "", objection: vocab.objects(role), about,
            // kton SPEC §9: a reproduction without its level (or at L1 without its normalizer) is shown, not counted
            uncounted: role === "reproduces" && !wellFormedReproduces(c.fields) ? "it doesn't say how closely it was compared" : "",
            uncountedWhy: "kton SPEC §9: a reproduces claim counts only with its level (L0, L2, or L1 with its normalizer)",
        });
    }

    const stepCard = (id) => {
        const s = steps.get(id), a = ann.get(id) || {};
        const wrote = s.outputs.map(file), read = s.inputs.map(file);
        const same = new Set([...s.keys, ...s.reran]);   // distinct keys that produced these exact bytes
        const chain = chainOf(id);
        const vInfo = (v) => {
            const va = ann.get(v) || {}, vs = steps.get(v);
            return { id: v, command: va.command || vs.nodes[0].label, description: va.description || "", key: keyName(vs.keys[0]),
                image: vs.outputs.map(file).find((f) => f.image && f.url) || null, here: v === id };
        };
        const onLine = new Set(chain);
        const desc = (v, seen = new Set()) => (childOf.get(v) || []).filter((c) => !seen.has(c) && seen.add(c)).flatMap((c) => [c, ...desc(c, seen)]);
        const leaves = (v) => { const d = desc(v); return d.filter((x) => !(childOf.get(x) || []).length).length || (d.length ? 1 : 0); };
        return {
            id, command: a.command || s.nodes[0].label || id.slice(0, 12), description: a.description || "", rationale: a.rationale || "",
            keys: s.keys.slice(0, 1).map((k) => ({ id: k, name: keyName(k), main: true })),
            reran: [...s.keys.slice(1), ...s.reran].map((k) => ({ id: k, name: keyName(k) })),
            same: same.size, image: wrote.find((f) => f.image && f.url) || null, read, wrote,
            statements: statements.get(id) || [],
            // the line through this step, newest first; at each version, its siblings (other versions
            // based on the same parent) off the line, and how much was built on it off the line
            versions: chain.length > 1 ? chain.slice().reverse().map((v) => ({
                ...vInfo(v),
                siblings: parentOf.has(v) ? (childOf.get(parentOf.get(v)) || []).filter((x) => x !== v && !onLine.has(x)).map(vInfo) : [],
            })) : [],
            version: chain.length > 1 ? { n: chain.indexOf(id) + 1, of: chain.length } : null,
            later: chain.length > 1 ? { n: desc(id).length, lines: leaves(id) } : null,
        };
    };

    // where the story starts: the focused file's producer, a focused step, or the first result
    const results = [];
    for (const s of steps.values()) for (const o of s.outputs) {
        const h = short(o.hash);
        if (!(consumers.get(h) || []).length) results.push({ file: file(o), step: s.id });
    }
    let start = null, focusFile = null;
    const f = short(focus);
    if (f && steps.has(canon(f))) start = canon(f);
    else if (f && producer.has(f)) { start = producer.get(f); focusFile = f; }
    else if (results.length) { start = results.find((r) => r.file.image)?.step || results[0].step; }

    const cards = [], placed = new Set(), sources = new Map();
    const queue = start ? [start] : [];
    while (queue.length) {
        const id = queue.shift();
        if (placed.has(id)) continue;
        placed.add(id);
        const card = stepCard(id);
        card.madeFrom = [];
        for (const i of card.read) {
            const p = producer.get(i.hash);
            if (p && p !== id) { card.madeFrom.push({ file: i, producer: p }); queue.push(p); }
            else if (!p) {
                const src = G.byId.get(i.hash);
                if (!src || src.kind !== "code") sources.set(i.hash, { file: i, kind: (src && src.kind) || "file", key: src && src.participant || "" });
            }
        }
        cards.push(card);
    }
    // also made from a file in the story: steps off the path that read one of its files
    for (const card of cards) {
        card.also = [];
        for (const w of card.wrote) for (const c of consumers.get(w.hash) || []) {
            if (placed.has(c)) continue;
            const other = steps.get(c);
            if (!other) continue;
            const oc = ann.get(c) || {};
            const ow = other.outputs.map(file);
            card.also.push({ via: w, step: c, command: oc.command || other.nodes[0].label, wrote: ow, image: ow.find((x) => x.image && x.url) || null });
        }
    }

    const first = cards[0];
    const rerunBy = new Set(cards.flatMap((c) => c.reran.map((k) => k.id)));
    const mainKey = first && first.keys[0];
    const answerFile = (focusFile && first && first.wrote.find((w) => w.hash === focusFile)) || (first && (first.image || first.wrote[0]));
    const srcKeys = [...sources.values()].map((s) => s.key).filter(Boolean);
    return {
        focus: start, focusFile: answerFile ? answerFile.hash : "",
        answer: first ? {
            file: answerFile ? answerFile.name : "",
            steps: cards.length,
            from: srcKeys[0] || (mainKey && mainKey.name) || "",
            signedBy: mainKey ? mainKey.name : "",
            rerunBy: [...rerunBy].map(keyName),
            reruns: cards.filter((c) => c.reran.length).length,
            objections: cards.reduce((n, c) => n + c.statements.filter((s) => s.objection).length, 0),
        } : null,
        cards, sources: [...sources.values()], results,
    };
}
