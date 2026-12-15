/**
 * A view configuration: everything a viewer shows that is vocabulary rather than mechanism
 * (ADR-001 D and E). The base knows the kton protocol's shape; what a corpus's terms are called,
 * how they group, which questions a domain asks and how a graph is laid out arrive as THIS, as data
 * a kton package carries (role "view"), or as a file next to a static page.
 *
 * The format is the sketch format (sketches/*.json) made explicit, plus the sections that are still
 * built into the code until ADR-001 step 5 moves them here: layouts and per-viewer sections. A
 * sketch is a view configuration once it says `"view": "kton-web/view@1"`. See docs/VIEW-CONFIG.md.
 *
 * This module only checks. It changes nothing and draws nothing: makeConfig (config.js), the
 * question and layout catalogues read the same object as before.
 *
 *   validate(cfg, {viewers}) -> [] or ["<path>: <what is wrong>", …]
 *
 * `viewers`, when given, is {name: viewer.json}: the viewers present (in a bundle, a page, a host).
 * A section `viewers.<name>` for a viewer that is not present is refused, and so is a key in it that
 * the viewer's viewer.json does not declare under `config` (CLEANUP decision 6: a configuration
 * never silently means nothing).
 */

import { parsePath } from "./path.js";
import { catalogue as layoutCatalogue } from "./layout.js";

export const VIEW_FORMAT = "kton-web/view@1";

const TOP = ["view", "name", "label", "note", "groups", "unassignedLabel", "terms", "match", "groupings",
    "facets", "questions", "perspectives", "layouts", "defaultLayout", "viewers"];
const AXES = ["l", "c"];
const GROUP_BY = ["type", "attr", "term", "root", "none"];   // none: one group, the honest "do not group"
const Q_AT = ["node", "graph"];
const Q_FROM = ["node", "fotons", "claims", "nodes"];
const Q_AS = ["cone", "list", "count", "card"];
const LAYOUT_BY = ["layers", "mixed"];
const UNASSIGNED = "unassigned";

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isStr = (x) => typeof x === "string" && x.length > 0;
const comment = (k) => k.startsWith("_");

export function validate(cfg, { viewers } = {}) {
    const errs = [];
    const bad = (path, what) => errs.push(`${path}: ${what}`);
    if (!isObj(cfg)) return ["(top): a view configuration is a JSON object"];

    for (const k of Object.keys(cfg)) if (!TOP.includes(k) && !comment(k)) bad(k, `unknown section (known: ${TOP.join(", ")}; "_…" for comments)`);
    if ("view" in cfg && cfg.view !== VIEW_FORMAT) bad("view", `"${cfg.view}" is not ${VIEW_FORMAT}`);
    if (!isStr(cfg.name) || !/^[a-z][a-z0-9-]*$/.test(cfg.name)) bad("name", "required: lower-case letters, digits and '-'");
    for (const k of ["label", "note", "unassignedLabel", "defaultLayout"]) if (k in cfg && typeof cfg[k] !== "string") bad(k, "a string");

    const ids = (list, path) => {
        const seen = new Set();
        list.forEach((x, i) => {
            if (!isObj(x)) return bad(`${path}[${i}]`, "an object");
            if (!isStr(x.id)) bad(`${path}[${i}].id`, "required");
            else if (seen.has(x.id)) bad(`${path}[${i}].id`, `"${x.id}" twice`);
            else seen.add(x.id);
        });
        return seen;
    };
    const list = (k) => {
        if (!(k in cfg)) return [];
        if (!Array.isArray(cfg[k])) { bad(k, "a list"); return []; }
        return cfg[k];
    };

    // groups, terms, match: what a term is called and where it goes (config.js)
    const groups = ids(list("groups"), "groups");
    groups.add(UNASSIGNED);
    list("groups").forEach((g, i) => {
        if (!isObj(g)) return;
        if (!isStr(g.label)) bad(`groups[${i}].label`, "required");
        if ("axis" in g && !AXES.includes(g.axis)) bad(`groups[${i}].axis`, `one of ${AXES.join(", ")} (lineage, claim)`);
    });
    const groupRef = (path, g) => { if (!groups.has(g)) bad(path, `group "${g}" is not declared in groups`); };
    if ("terms" in cfg) {
        if (!isObj(cfg.terms)) bad("terms", "an object {term: {group, label?, axis?}}");
        else for (const [t, v] of Object.entries(cfg.terms)) {
            if (comment(t)) continue;
            if (!isObj(v)) { bad(`terms["${t}"]`, "an object"); continue; }
            if (!isStr(v.group)) bad(`terms["${t}"].group`, "required"); else groupRef(`terms["${t}"].group`, v.group);
            if ("axis" in v && !AXES.includes(v.axis)) bad(`terms["${t}"].axis`, `one of ${AXES.join(", ")}`);
            if (!t.includes(":")) bad(`terms["${t}"]`, "key on the FULL term (an IRI, or kton:edge/<kind>), not its last segment");
        }
    }
    list("match").forEach((m, i) => {
        if (!isObj(m)) return bad(`match[${i}]`, "an object");
        const how = ["term", "prefix", "suffix"].filter((k) => k in m);
        if (how.length !== 1) bad(`match[${i}]`, "exactly one of term, prefix, suffix");
        else if (!isStr(m[how[0]])) bad(`match[${i}].${how[0]}`, "a non-empty string (config.js treats an empty one as no rule)");
        if (!isStr(m.group)) bad(`match[${i}].group`, "required"); else groupRef(`match[${i}].group`, m.group);
    });

    // groupings and facets (grouping.js)
    ids(list("groupings"), "groupings");
    list("groupings").forEach((g, i) => {
        if (!isObj(g)) return;
        if (!isStr(g.label)) bad(`groupings[${i}].label`, "required");
        if (!GROUP_BY.includes(g.by)) bad(`groupings[${i}].by`, `one of ${GROUP_BY.join(", ")}`);
        if (g.by === "root") {
            if (isStr(g.path)) { try { parsePath(g.path); } catch (e) { bad(`groupings[${i}].path`, e.message); } }
            else if (!Array.isArray(g.edges)) bad(`groupings[${i}]`, `by "root" needs a path (or the older edges/enter)`);
        }
    });
    list("facets").forEach((f, i) => { if (!isStr(f)) bad(`facets[${i}]`, "a facet name"); });

    // questions (questions.js, query.js): the same algebra the built-ins are written in
    ids(list("questions"), "questions");
    list("questions").forEach((q, i) => {
        if (!isObj(q)) return;
        const p = `questions[${i}]`;
        if (!isStr(q.label)) bad(`${p}.label`, "required");
        if ("at" in q && !Q_AT.includes(q.at)) bad(`${p}.at`, `one of ${Q_AT.join(", ")}`);
        if ("from" in q && !Q_FROM.includes(q.from)) bad(`${p}.from`, `one of ${Q_FROM.join(", ")}`);
        if ("as" in q && !Q_AS.includes(q.as)) bad(`${p}.as`, `one of ${Q_AS.join(", ")}`);
        if ("walk" in q) {
            if (!isObj(q.walk)) bad(`${p}.walk`, "{dir, edges?, depth?}");
            else {
                if (!["up", "down"].includes(q.walk.dir)) bad(`${p}.walk.dir`, "up or down");
                if ("edges" in q.walk && q.walk.edges !== null && !Array.isArray(q.walk.edges)) bad(`${p}.walk.edges`, "a list or null");
                if ("depth" in q.walk && q.walk.depth !== null && !(Number.isInteger(q.walk.depth) && q.walk.depth > 0)) bad(`${p}.walk.depth`, "a positive whole number or null");
            }
        }
        for (const k of ["where", "tally"]) if (k in q && !Array.isArray(q[k])) bad(`${p}.${k}`, "a list");
        (q.where || []).forEach((w, j) => {
            if (!isObj(w)) return bad(`${p}.where[${j}]`, "an object");
            const kind = ["has", "lacks", "attr"].filter((k) => k in w);
            if (kind.length !== 1) return bad(`${p}.where[${j}]`, "exactly one of has, lacks, attr");
            const c = w[kind[0]];
            if (kind[0] === "attr") { if (!isObj(c) || !isStr(c.name) || !Array.isArray(c.in)) bad(`${p}.where[${j}].attr`, "{name, in: [...]}"); }
            else if (!isObj(c) || !isStr(c.pred)) bad(`${p}.where[${j}].${kind[0]}`, "{pred, value?, fields?}");
            else if ("fields" in c && !Array.isArray(c.fields) && !isObj(c.fields)) bad(`${p}.where[${j}].${kind[0]}.fields`, "an object or a list of alternatives");
        });
        (q.tally || []).forEach((t, j) => {
            if (!isObj(t) || !isStr(t.id) || !isStr(t.pred)) bad(`${p}.tally[${j}]`, "{id, pred, value?, fields?, distinct?}");
        });
    });

    // perspectives: which groups a reader sees (config.js, compass.js)
    if ("perspectives" in cfg) {
        if (!isObj(cfg.perspectives)) bad("perspectives", "an object {id: {label, only?, hide?}}");
        else for (const [id, v] of Object.entries(cfg.perspectives)) {
            if (comment(id)) continue;
            const p = `perspectives.${id}`;
            if (!isObj(v)) { bad(p, "an object"); continue; }
            if (!isStr(v.label)) bad(`${p}.label`, "required");
            if (v.only && v.hide) bad(p, "only or hide, not both");
            for (const k of ["only", "hide"]) if (k in v) {
                if (!Array.isArray(v[k])) bad(`${p}.${k}`, "a list of group ids");
                else v[k].forEach((g, j) => groupRef(`${p}.${k}[${j}]`, g));
            }
        }
    }

    // layouts (layout.js): placements by declaration
    ids(list("layouts"), "layouts");
    list("layouts").forEach((l, i) => {
        if (!isObj(l)) return;
        if ("by" in l && !LAYOUT_BY.includes(l.by)) bad(`layouts[${i}].by`, `one of ${LAYOUT_BY.join(", ")}`);
        for (const k of ["dx", "dy", "wrap", "tdx", "tdy", "subdx", "aspect"]) if (k in l && typeof l[k] !== "number") bad(`layouts[${i}].${k}`, "a number");
        if ("orient" in l && !["lr", "tb"].includes(l.orient)) bad(`layouts[${i}].orient`, "lr or tb");
    });

    // defaultLayout names a layout that exists: layout.js would fall back to "breit" without a word
    if (typeof cfg.defaultLayout === "string" && !layoutCatalogue(cfg).some((l) => l.id === cfg.defaultLayout))
        bad("defaultLayout", `"${cfg.defaultLayout}" is no layout here (built-in or in layouts)`);

    // per-viewer sections
    if ("viewers" in cfg) {
        if (!isObj(cfg.viewers)) bad("viewers", "an object {viewer: {…}}");
        else for (const [name, sec] of Object.entries(cfg.viewers)) {
            if (comment(name)) continue;
            const p = `viewers.${name}`;
            if (!isObj(sec)) { bad(p, "an object"); continue; }
            if (!viewers) continue;
            const vj = viewers[name];
            if (!vj) { bad(p, `no viewer "${name}" here (present: ${Object.keys(viewers).sort().join(", ") || "none"}): refused, not ignored`); continue; }
            const declared = isObj(vj.config) ? vj.config : {};
            for (const k of Object.keys(sec)) if (!comment(k) && !(k in declared))
                bad(`${p}.${k}`, `viewers/${name}/viewer.json declares no config key "${k}"` +
                    (Object.keys(declared).length ? ` (it declares ${Object.keys(declared).join(", ")})` : " (it declares none)"));
        }
    }
    return errs;
}
