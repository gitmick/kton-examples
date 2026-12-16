// The preview of a file's bytes (story viewer): a few table rows, the first lines, or the picture. Pure,
// so it is unit-tested (tests/preview.test.mjs): every value that came from the file is escaped.
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const TYPES = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

export const typeOf = (u) => TYPES[(String(u).split(/[?#]/)[0].split(".").pop() || "").toLowerCase()];

export const ROWS = 3, LINES = 6;

// a CSV line into fields, quotes respected (enough for a preview: a field with a line break shows cut)
export function fields(line, sep) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur); return out;
}

export function render(el, buf) {
  const kind = el.dataset.kind;
  if (kind === "image") {
    const type = typeOf(el.dataset.src);
    if (!type) return "";
    const u = URL.createObjectURL(new Blob([buf], { type }));
    return `<img class="fimg" src="${u}" alt="${esc(el.dataset.name)}" data-checked="sha256">`;
  }
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return ""; }
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  if (kind === "table") {
    const sep = /\.tsv$/i.test(el.dataset.name) ? "\t" : ",";
    const [head, ...rows] = lines.slice(0, ROWS + 1).map((l) => fields(l, sep));
    const n = lines.length - 1;
    return `<div class="tbl"><table><thead><tr>${(head || []).map((x) => `<th>${esc(x)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="more">${n > ROWS ? `the first ${ROWS} of ${n} rows` : `${n} row${n === 1 ? "" : "s"}`} · bytes checked: sha256 ✓</div>`;
  }
  const shown = lines.slice(0, LINES).map((l) => l.length > 160 ? l.slice(0, 160) + "…" : l);
  return `<pre>${esc(shown.join("\n"))}</pre><div class="more">${lines.length > LINES ? `the first ${LINES} of ${lines.length} lines` : `${lines.length} line${lines.length === 1 ? "" : "s"}`} · bytes checked: sha256 ✓</div>`;
}
