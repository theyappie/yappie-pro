// ---------------------------------------------------------------- new names: issues, news sources, events, topics, communities, sections
const NAMES = { tab: "issues", q: "", lim: 40 };
const CUSTOM_OP = { topic: "topics", community: "communities", kind: "newsKinds" };
async function renameTax(type, k, label) {
  const S = D.S.settings, op = CUSTOM_OP[type], own = S[op], b = S.builtin[BF[type]];
  const orig = (type === "topic" ? new Map(D.taxBase.topics.map(x => [x.k, x.label])) : type === "community" ? new Map(D.taxBase.communities.map(x => [x.k, x.label])) : new Map(Object.entries(D.taxBase.kinds))).get(k);
  if (own.some(e => e.k === k)) return act(op, { list: own.map(e => ({ k: e.k, label: e.k === k ? label : e.label, ...(type === "kind" ? {} : { words: e.words }) })) });
  const e = { ...(b[k] || {}) }; if (label === orig) delete e.label; else e.label = label;
  const builtin = { ...b }; if (Object.keys(e).length) builtin[k] = e; else delete builtin[k];
  return act(op, { builtin });
}
// the name a renamed source or event was first collected under; "" when it shows its own name (also after it was changed back: the list then keeps the name as its own)
const origOf = (map, n) => { const k = CORE.nameKey(n); if (map.some(e => CORE.nameKey(e.f) === k && CORE.nameKey(e.t) === k)) return ""; return (map.find(e => CORE.nameKey(e.t) === k) || {}).f || ""; };
function namesCard() {
  const S = D.S.settings, tabs = [["issues", "Issues"], ["sources", "News sources"], ["events", "Events"], ["topics", "Topics"], ["communities", "Communities"], ["sections", "Sections and types"]];
  const bar = h("div", { class: "tabs2", role: "group", "aria-label": "What to rename" }), body = h("div");
  // one row: the name now (and what it was), a box for the new name, and a Rename button
  const nameRow = ({ name, was, hint, max = 80, aria, rename, reset }) => {
    const inp = h("input", { type: "text", maxlength: String(max), placeholder: "New name", "aria-label": aria }), go = h("button", { class: "btn sm pri", type: "button", disabled: true, "aria-label": "Rename " + name }, "Rename");
    const check = () => { go.disabled = !inp.value.trim() || inp.value.trim() === name; };
    inp.addEventListener("input", check); inp.addEventListener("keydown", e => { if (e.key === "Enter" && !go.disabled) { e.preventDefault(); go.click(); } });
    go.addEventListener("click", () => rename(inp.value.trim()));
    return h("div", { class: "nrow" }, h("div", null, h("div", { class: "nm" }, name), (was || hint) && h("span", { class: "sub" }, [was && `originally “${was}”`, hint].filter(Boolean).join(" · "))), inp,
      h("div", { class: "acts" }, go, reset && h("button", { class: "btn sm", type: "button", "aria-label": `Use the original name of ${name}`, on: { click: reset } }, "Use original")));
  };
  const searchBox = (ph, onInput) => { const i = h("input", { type: "search", class: "nq", value: NAMES.q, placeholder: ph, "aria-label": ph, on: { input: e => { NAMES.q = e.target.value; NAMES.lim = 40; const pos = e.target.selectionStart; onInput(); const n = body.querySelector(".nq"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch {} } } } }); return h("div", { class: "srcbar" }, i); };
  const more = (n, shown, again) => n > shown ? h("div", { class: "more" }, h("button", { class: "btn", type: "button", on: { click: () => { NAMES.lim += 60; again(); } } }, `Show ${Math.min(60, n - shown)} more of ${n}`)) : null;
  const paint = () => {
    clearNode(body); clearNode(bar);
    for (const [k, l] of tabs) bar.append(h("button", { class: "btn sm", type: "button", "aria-pressed": String(NAMES.tab === k), on: { click: () => { NAMES.tab = k; NAMES.q = ""; NAMES.lim = 40; paint(); } } }, l));
    const list = h("div", { class: "rlist" }), needle = NAMES.q.trim().toLowerCase();
    if (NAMES.tab === "issues") {
      const base = (D.hubsBase && Array.isArray(D.hubsBase.hubs) ? D.hubsBase.hubs : []).filter(x => x && typeof x.k === "string" && typeof x.label === "string"), nm = S.names.hubs, off = new Set(S.hubsOff);
      body.append(h("p", { class: "hint" }, "The Issues tab and the Issues chips on the homepage. New issues you add under Issues are named when you add them; rename them here or there. A new name appears at the next update."));
      for (const b of base.filter(x => !off.has(x.k))) list.append(nameRow({ name: nm[b.k] || b.label, was: nm[b.k] ? b.label : "", aria: `New name for the issue ${nm[b.k] || b.label}`, max: 40,
        rename: v => { const m = { ...nm }; if (v === b.label) delete m[b.k]; else m[b.k] = v; return act("hubs", { names: m }); }, reset: nm[b.k] ? () => act("hubs", { names: Object.fromEntries(Object.entries(nm).filter(([k]) => k !== b.k)) }) : null }));
      for (const e of S.hubs) list.append(nameRow({ name: e.label, hint: "your own", aria: `New name for the issue ${e.label}`, max: 40, rename: v => act("hubs", { list: S.hubs.map(x => ({ k: x.k, label: x.k === e.k ? v : x.label, blurb: x.blurb, words: x.words })) }) }));
      if (!list.children.length) list.append(h("div", { class: "empty" }, "There are no issues yet."));
      body.append(list);
    } else if (NAMES.tab === "sources") {
      const map = S.names.sources, counts = new Map();
      for (const r of D.live.concat(D.wait)) { const n = CORE.renamedTo(map, r.item.s); if (n) counts.set(n, (counts.get(n) || 0) + 1); }
      for (const s of D.srcCfg) { const n = CORE.renamedTo(map, s.asName || s.name); if (n && !counts.has(n)) counts.set(n, 0); }
      for (const e of map) if (!counts.has(e.t)) counts.set(e.t, 0);
      const all = [...counts.entries()].map(([n, c]) => ({ n, c, was: origOf(map, n) })).filter(r => !blockedName(r.n)).sort((a, b) => a.n.localeCompare(b.n));
      const rows = all.filter(r => !needle || (r.n + " " + r.was).toLowerCase().includes(needle));
      body.append(h("p", { class: "hint" }, "Rename how a source is shown: on every story, in the Sources filter, and in lists. It applies to the stories already on the site and to everything the source publishes later. Two sources renamed to the same name are shown as one."), searchBox("Find a source", paint));
      const doRename = async (r, v) => {
        if (counts.has(v) && CORE.nameKey(v) !== CORE.nameKey(r.n) && !(await confirmBox(`Show these stories under “${v}”?`, `A source called “${v}” already exists. After the rename the two are one source on the site.`, "Rename", false))) return;
        await act("renames", { sources: CORE.renameShown(map, r.n, v) });
      };
      for (const r of rows.slice(0, NAMES.lim)) list.append(nameRow({ name: r.n, was: r.was, hint: r.c ? stories(r.c) : "no stories now", aria: `New name for the source ${r.n}`, rename: v => doRename(r, v), reset: r.was ? () => act("renames", { sources: CORE.renameShown(map, r.n, r.was) }) : null }));
      if (!rows.length) list.append(h("div", { class: "empty" }, "No source matches."));
      body.append(list, more(rows.length, NAMES.lim, paint));
    } else if (NAMES.tab === "events") {
      const map = S.names.events, now = Date.now(), seen = new Map();
      for (const e of (D.events.events || [])) { if (e.own || evEnd(e) < now) continue; const t = CORE.renamedTo(map, e.t); if (!seen.has(CORE.nameKey(t))) seen.set(CORE.nameKey(t), { t, d: e.d, e }); }
      for (const e of map) if (!seen.has(CORE.nameKey(e.t))) seen.set(CORE.nameKey(e.t), { t: e.t, d: "", e: null });
      const rows = [...seen.values()].filter(r => !needle || r.t.toLowerCase().includes(needle)).sort((a, b) => (a.d || "9").localeCompare(b.d || "9") || a.t.localeCompare(b.t));
      body.append(h("p", { class: "hint" }, "Rename an event the site collected (a hearing, a deadline, a calendar entry). The new title is used for that event and for any later event with the same title, such as a weekly webinar. Events you typed yourself are edited under Events and funding."), searchBox("Find an event", paint));
      for (const r of rows.slice(0, NAMES.lim)) { const was = origOf(map, r.t);
        list.append(nameRow({ name: r.t, was, hint: r.e ? evWhen(r.e) : "", max: 160, aria: `New title for the event ${r.t}`, rename: v => act("renames", { events: CORE.renameShown(map, r.t, v) }), reset: was ? () => act("renames", { events: CORE.renameShown(map, r.t, was) }) : null })); }
      if (!rows.length) list.append(h("div", { class: "empty" }, "No upcoming collected event matches."));
      body.append(list, more(rows.length, NAMES.lim, paint));
    } else {
      const type = NAMES.tab === "topics" ? "topic" : NAMES.tab === "communities" ? "community" : "kind";
      const entries = type === "topic" ? D.tax.topics.map(t => [t.k, t.label, !!t.custom]) : type === "community" ? D.tax.communities.map(c => [c.k, c.label, !!c.custom]) : Object.entries(D.tax.kinds).map(([k, l]) => [k, l, S.newsKinds.some(x => x.k === k)]);
      const orig = new Map(type === "topic" ? D.taxBase.topics.map(x => [x.k, x.label]) : type === "community" ? D.taxBase.communities.map(x => [x.k, x.label]) : Object.entries(D.taxBase.kinds));
      body.append(h("p", { class: "hint" }, { topic: "The topics in the left menu, on stories and in the Topic filter.", community: "The communities in the left menu and on stories.", kind: "The names of the News categories, Statements, Research and the Policy types (federal legislation, state legislation, rules and notices, executive actions, government statements, hearings and reports). To remove or add a News category, use the card with the same name below." }[type]));
      for (const [k, l, mine] of entries) { const o = orig.get(k) ?? ""; list.append(nameRow({ name: l, was: !mine && o && o !== l ? o : "", hint: mine ? "your own" : "", max: 40, aria: `New name for ${l}`, rename: v => renameTax(type, k, v), reset: !mine && o && o !== l ? () => renameTax(type, k, o) : null })); }
      body.append(list);
    }
  };
  paint();
  return h("div", { class: "card", id: "card-names" }, h("h2", null, "Names"),
    h("p", null, "Change the name of an issue, a news source, a collected event, a topic, a community, or a section such as Federal legislation. A new name applies to what is already on the site and to everything added later, and shows up after the next update. Organization names are changed under Organizations."),
    bar, body);
}

