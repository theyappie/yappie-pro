// ---------------------------------------------------------------- small helpers
function h(tag, a, ...kids) {
  const e = document.createElement(tag);
  if (a) for (const [k, v] of Object.entries(a)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "on") for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else if (k in e && k !== "list" && k !== "form") e[k] = v;
    else e.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids.flat(2)) { if (kid == null || kid === false) continue; e.append(kid.nodeType ? kid : document.createTextNode(String(kid))); }
  return e;
}
const fmt = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }); };
const fmtDay = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); };
const p2 = n => String(n).padStart(2, "0");
const toLocal = iso => { const d = new Date(iso); return isNaN(d) ? "" : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const sameSet = (a, b) => { a = a ?? []; b = b ?? []; return a.length === b.length && a.every(x => b.includes(x)); };
const clearNode = n => { while (n.firstChild) n.removeChild(n.firstChild); };

let ended = false;
function sessionEnded() { if (ended) return; ended = true; location.replace("/"); }
async function api(path, body) {
  const o = { credentials: "same-origin", headers: {} };
  if (body !== undefined) { o.method = "POST"; o.headers["content-type"] = "application/json"; o.headers["x-csrf"] = CSRF; o.body = JSON.stringify(body); }
  let r; try { r = await fetch(path, o); } catch { throw new Error("Could not reach the server. Check your connection."); }
  if (r.status === 401) { sessionEnded(); throw new Error("Please log in again."); }
  const j = await r.json().catch(() => ({ ok: false, error: "Unexpected answer from the server." }));
  if (!r.ok || j.ok === false) throw new Error(j.error || `Something went wrong (${r.status}).`);
  return j;
}

