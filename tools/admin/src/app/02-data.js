// ---------------------------------------------------------------- data
const D = { S: CORE.normalizeState(null), feed: [], pending: [], tax: { topics: [], communities: [], states: [], kinds: {}, default: "CULTURE" }, taxBase: null, srcKinds: {}, srcCfg: [], live: [], wait: [], trash: [], rows: new Map(), ready: false };
const F = { q: "", src: "", kind: "", topic: "", cm: "", st: "", only: "", sort: "new", limit: 100 };
let TAB = "live", sel = new Set(), busy = false;
const kindLabel = k => D.tax.kinds[k] || ((D.taxBase || {}).kinds || {})[k] || k || "";
const topicLabel = k => (D.tax.topics.find(t => t.k === k) || ((D.taxBase || {}).topics || []).find(t => t.k === k) || {}).label || k || "";
const cmLabel = k => (D.tax.communities.find(c => c.k === k) || ((D.taxBase || {}).communities || []).find(c => c.k === k) || {}).label || k;
const BF = { topic: "topics", community: "communities", kind: "kinds" }; // where the changes to the built-in ones are kept (settings.builtin)

async function loadAll() {
  const names = ["feed", "pending", "state", "taxonomy", "sources"];
  const [feed, pend, state, tax, src, hubs, evs, orgs] = await Promise.all(names.map(n => api("/api/raw/" + n)).concat(api("/api/raw/hubs").catch(() => null), api("/api/raw/events").catch(() => null), api("/api/raw/orgs").catch(() => null)));
  D.feed = feed.items || []; D.pending = pend.items || []; D.S = CORE.normalizeState(state); D.taxBase = tax; D.srcKinds = src.kinds || {}; D.srcCfg = src.sources || []; D.hubsBase = hubs; D.orgsBase = orgs && Array.isArray(orgs.orgs) ? orgs : null; D.events = evs && Array.isArray(evs.events) ? evs : { events: [], status: {} }; D.srcEvents = src.events || {}; RSC = null; D.ready = true;
  rebuild();
}
// a blocked source: its stories are not listed, and the site still holding some is a change not on the site yet (names are compared the way the collector does, so "Hoodline.com" and "Hoodline" are one)
const stripTld = v => String(v ?? "").trim().replace(/\.(com|org|net|co|ca|vn|in|io|info|tv|us)$/i, "");
const nameKeys = n => [CORE.nameKey(n), CORE.nameKey(stripTld(n))];
let BK = new Set();
const blockedName = n => BK.size > 0 && nameKeys(n).some(k => k && BK.has(k));
const stories = n => n === 1 ? "1 story" : n.toLocaleString() + " stories";
function rebuild() {
  const S = D.S, rows = new Map();
  BK = new Set(Object.keys(S.settings.blocked).flatMap(nameKeys).filter(Boolean)); D.gone = BK.size ? D.feed.concat(D.pending).filter(it => blockedName(it.s)).length : 0;
  if (D.taxBase) D.tax = CORE.withCustom(D.taxBase, S.settings); // the built-in topics, communities and sections plus the owner's own
  const put = (it, where) => { if (!rows.has(it.id)) rows.set(it.id, { id: it.id, raw: it, where }); };
  for (const it of D.feed) put(it, "live");
  for (const it of D.pending) put(it, "pending");
  for (const it of S.added) put(it, "new");
  D.live = []; D.wait = []; D.trash = []; D.rows = rows;
  for (const r of rows.values()) {
    if (S.deleted[r.id]) continue;
    const item = CORE.applyEdits(r.raw, S);
    if (BK.size && (blockedName(r.raw.s) || blockedName(item.s))) continue; // a blocked source: none of its stories are shown
    const target = CORE.placeOf(S, item, { live: r.where === "live", pending: r.where === "pending" });
    Object.assign(r, { item, target, dirty: r.where === "new" || target !== r.where || JSON.stringify(item) !== JSON.stringify(r.raw), edited: !!S.edits[r.id], kept: !!S.pinned[r.id], mine: S.added.some(x => x.id === r.id) });
    (target === "pending" ? D.wait : D.live).push(r);
  }
  for (const [id, d] of Object.entries(S.deleted)) { const item = d.item || rows.get(id)?.raw; D.trash.push({ id, at: d.at, item: item || { id, h: "(no copy saved) " + id, s: "", d: d.at, k: "", t: "" }, noCopy: !item }); }
  D.trash.sort((a, b) => b.at.localeCompare(a.at));
  for (const id of [...sel]) if (!rows.has(id) && !S.deleted[id]) sel.delete(id);
}
const brkOf = id => CORE.breakingOn(D.S, id) ? D.S.breaking[id] : null; // the mark an item carries right now (an ended one does not count)
const hoursText = n => n < 24 ? plural(n, "hour") : n % 24 ? plural(n, "hour") : plural(n / 24, "day");
const dirtyCount = () => D.live.concat(D.wait).filter(r => r.dirty).length + (D.gone || 0);

