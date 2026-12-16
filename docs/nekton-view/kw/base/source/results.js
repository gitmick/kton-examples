// What a source answers with, made plain: SPARQL results as rows, and a record's UTC time as local
// time. Shared by the viewers that read query results (feed, render).

/** SPARQL results JSON -> plain rows; a bare array of rows passes through. */
export function rows(results) {
    if (!results) return [];
    if (Array.isArray(results)) return results;
    return (results.results?.bindings || []).map((b) =>
        Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
}

/** dct:created is UTC (...Z); the feed shows local time as YYYY-MM-DD HH:MM. */
export function localStamp(ts) {
    const d = new Date(ts);
    if (isNaN(d)) return (ts || "").slice(0, 16).replace("T", " ");
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
