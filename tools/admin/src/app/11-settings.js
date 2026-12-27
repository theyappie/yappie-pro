// ---------------------------------------------------------------- settings
// Blocked sources: take every story of a source off the site and stop collecting new ones
function blockedCard() {
  const entries = Object.entries(D.S.settings.blocked).sort((a, b) => a[0].localeCompare(b[0])), counts = new Map();
  for (const r of D.live.concat(D.wait)) { const n = r.item && r.item.s; if (n) counts.set(n, (counts.get(n) || 0) + 1); }
  const names = [...new Set([...counts.keys(), ...D.srcCfg.map(s => s.asName || s.name)])].filter(n => n && !blockedName(n)).sort((a, b) => a.localeCompare(b));
  const list = h("datalist", { id: "blockable" }, names.map(n => h("option", { value: n }, counts.get(n) ? stories(counts.get(n)) : "")));
  const input = h("input", { type: "text", list: "blockable", placeholder: "Type or choose a source", "aria-label": "Source to block", maxlength: "80", autocomplete: "off" });
  const countOf = name => { const ks = new Set(nameKeys(name).filter(Boolean)); return D.live.concat(D.wait).filter(r => nameKeys(r.item.s).some(k => ks.has(k))).length; };
  const block = async () => {
    const name = input.value.trim();
    if (!name || !CORE.nameKey(name)) { toast("Type or choose the source to block.", { bad: true }); input.focus(); return; }
    if (blockedName(name)) { toast("That source is already blocked.", { bad: true }); return; }
    const n = countOf(name);
    const ok = await confirmBox(`Block “${name}”?`, (n ? `All ${stories(n)} from ${name} are taken off the site` : `${name} has no stories on the site now`) + ", and nothing new is collected from it. Nothing goes to the Trash. You can unblock it later; new stories are then collected again, and its older ones come back after the next full scan.", n ? "Block and delete its stories" : "Block", true);
    if (ok) await act("blockSources", { sources: [name] }, { undo: () => act("unblockSources", { sources: [name] }) });
  };
  input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); block(); } });
  const rows = entries.length ? entries.map(([n, t]) => h("div", { class: "srow" }, h("span", { class: "nm" }, n), h("span", { class: "ct" }, t && !isNaN(new Date(t)) ? "since " + new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "blocked"),
    h("div", null, h("button", { class: "btn", type: "button", "aria-label": "Unblock " + n, on: { click: () => act("unblockSources", { sources: [n] }, { undo: () => act("blockSources", { sources: [n] }) }) } }, "Unblock")))) : [h("div", { class: "empty" }, "No sources are blocked.")];
  return h("div", { class: "card", id: "card-blocked" }, h("h2", null, "Blocked sources"),
    h("p", null, "Block a source to take all of its stories off the site and stop collecting new ones from it, for an outlet you never want to show. A blocked source disappears from the lists above, and nothing from it is added to the Trash."),
    h("div", { class: "bar" }, input, list, h("button", { class: "btn dng", type: "button", on: { click: block } }, "Block this source")),
    h("div", { class: "srclist", id: "blockedlist" }, rows),
    h("p", { class: "hint" }, "Unblocking brings the source back: new stories are collected again at the next update. Its older stories return after the next full scan of the year, which you start on GitHub (Actions, update-feed, Run workflow, tick “backfill”)."));
}
// finds items on the site by words in the headline or source and offers a button for each (used to feature or mark an item without scrolling the list)
function itemFinder(placeholder, label, btnText, onPick, skip) {
  const input = h("input", { type: "search", placeholder, "aria-label": label, maxlength: "120", autocomplete: "off" }), out = h("div", { class: "pick", "aria-live": "polite" });
  const run = () => {
    clearNode(out); const q = input.value.trim().toLowerCase(); if (q.length < 2) return;
    const words = q.split(/\s+/).filter(Boolean);
    const hits = D.live.concat(D.wait).filter(r => !skip(r.id) && (t => words.every(w => t.includes(w)))(`${r.item.h} ${r.item.s}`.toLowerCase())).sort((a, b) => b.item.d.localeCompare(a.item.d));
    if (!hits.length) { out.append(h("div", { class: "empty" }, "No item on the site matches.")); return; }
    for (const r of hits.slice(0, 6)) out.append(h("div", { class: "srow" }, h("span", { class: "nm" }, r.item.h, h("span", { class: "sub" }, [r.item.s, fmtDay(r.item.d)].filter(Boolean).join(" · "))), h("div", null, h("button", { class: "btn", type: "button", "aria-label": btnText + ": " + r.item.h, on: { click: () => onPick(r) } }, btnText))));
    if (hits.length > 6) out.append(h("div", { class: "empty" }, `${hits.length - 6} more match. Type more words to narrow it down.`));
  };
  input.addEventListener("input", run);
  return [input, out];
}
function featuredCard() {
  const ids = Object.keys(D.S.featured).sort((a, b) => D.S.featured[b].localeCompare(D.S.featured[a]));
  const [input, out] = itemFinder("Search for a story to feature", "Search for a story to feature", "Feature", r => doFeature([r.id]), id => !!D.S.featured[id]);
  const rows = ids.length ? ids.map(id => { const it = D.rows.get(id)?.item; return h("div", { class: "srow fsrow" }, h("span", { class: "nm" }, it ? it.h : "(an item that is no longer on the site)", it && h("span", { class: "sub" }, [it.s, fmtDay(it.d)].filter(Boolean).join(" · "))), h("span", { class: "ct" }, "since " + fmtDay(D.S.featured[id])),
    h("div", null, h("button", { class: "btn", type: "button", "aria-label": "Stop featuring: " + (it ? it.h : id), on: { click: () => doUnfeature([id]) } }, "Remove"))); }) : [h("div", { class: "empty" }, "Nothing is featured.")];
  return h("div", { class: "card", id: "card-featured" }, h("h2", null, "Featured items"),
    h("p", null, "Featured items are shown first on their page with a “Featured” label, the most recently featured first, ahead of the usual order. There is no limit. They are also kept past the usual number of days until you remove them here. You can also use the Feature button on any item in the Live list."),
    h("div", { class: "bar" }, input), out,
    h("div", { class: "srclist", id: "featuredlist" }, rows));
}
function breakingCard() {
  const on = Object.keys(D.S.breaking).filter(id => brkOf(id)).sort((a, b) => D.S.breaking[b].at.localeCompare(D.S.breaking[a].at));
  const [input, out] = itemFinder("Search for a story to mark as breaking", "Search for a story to mark as breaking", "Mark…", r => openBreaking([r.id]), id => !!brkOf(id));
  const rows = on.length ? on.map(id => { const it = D.rows.get(id)?.item, b = D.S.breaking[id]; return h("div", { class: "srow fsrow" }, h("span", { class: "nm" }, it ? it.h : "(an item that is no longer on the site)", h("span", { class: "sub" }, `${CORE.BREAKING_LABELS[b.label]} · ${it ? it.s : ""}`.replace(/ · $/, ""))), h("span", { class: "ct" }, "until " + new Date(CORE.breakingEnd(b)).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })),
    h("div", null, h("button", { class: "btn", type: "button", "aria-label": "End breaking: " + (it ? it.h : id), on: { click: () => doEndBreaking([id]) } }, "End now"))); }) : [h("div", { class: "empty" }, "Nothing is marked right now.")];
  return h("div", { class: "card", id: "card-breaking" }, h("h2", null, "Breaking news"),
    h("p", null, "Mark a story as Breaking, Urgent or Important. On the site it appears first on its page in red with a flashing label for the time you choose (at least 2 hours), then goes back to looking like any other item without you doing anything. You can also use the Breaking button on any item in the Live list, or tick it when you add an item."),
    h("div", { class: "bar" }, input), out,
    h("div", { class: "srclist", id: "breakinglist" }, rows),
    h("p", { class: "hint" }, "A mark appears on the site after the next update, usually two to three minutes after you save. Visitors who already have the page open see it within about ten minutes, or when they reload."));
}
