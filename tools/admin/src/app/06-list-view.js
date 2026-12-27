// ---------------------------------------------------------------- list view
function matches(r) {
  const it = r.item, q = F.q.trim().toLowerCase();
  if (q && !`${it.h} ${it.s} ${it.m || ""} ${it.id}`.toLowerCase().includes(q)) return false;
  if (F.src && it.s !== F.src) return false;
  if (F.kind && it.k !== F.kind) return false;
  if (F.topic && it.t !== F.topic && !(it.tx || []).includes(F.topic)) return false;
  if (F.cm && !(it.cm || []).includes(F.cm)) return false;
  if (F.st && !(it.st || []).includes(F.st)) return false;
  if (F.only === "edited" && !r.edited) return false;
  if (F.only === "kept" && !r.kept) return false;
  if (F.only === "mine" && !r.mine) return false;
  if (F.only === "article" && it.v !== 1) return false;
  if (F.only === "dirty" && !r.dirty) return false;
  if (F.only === "featured" && !D.S.featured[r.id]) return false;
  if (F.only === "breaking" && !brkOf(r.id)) return false;
  return true;
}
const sorters = { new: (a, b) => b.item.d.localeCompare(a.item.d), old: (a, b) => a.item.d.localeCompare(b.item.d), az: (a, b) => a.item.h.localeCompare(b.item.h), src: (a, b) => (a.item.s || "").localeCompare(b.item.s || "") || b.item.d.localeCompare(a.item.d) };
const tabRows = () => TAB === "live" ? D.live : TAB === "waiting" ? D.wait : D.trash.map(t => ({ id: t.id, item: t.item, trash: t, noCopy: t.noCopy }));

function render() {
  if (!D.ready) return;
  renderTabs();
  const main = $("#main"); clearNode(main);
  if (TAB === "settings") renderSettings(main);
  else if (TAB === "activity") renderActivity(main);
  else renderList(main);
  renderBulk(); setStatus();
}
function renderTabs() {
  const tabs = [["live", "Live", D.live.length], ["waiting", "Waiting for approval", D.wait.length, D.wait.length > 0], ["trash", "Trash", D.trash.length], ["activity", "Activity"], ["settings", "Settings"]];
  const nav = $("#tabs"); clearNode(nav);
  for (const [k, label, n, hot] of tabs) nav.append(h("button", { type: "button", role: "tab", id: "tab-" + k, "aria-selected": String(k === TAB), on: { click: () => { TAB = k; sel.clear(); Object.assign(F, { q: "", src: "", kind: "", topic: "", cm: "", st: "", only: "", limit: 100 }); location.hash = k; render(); } } }, label, n != null && h("span", { class: "n" + (hot ? " hot" : "") }, n)));
}
function select(label, value, options, onChange) {
  const s = h("select", { "aria-label": label, on: { change: e => onChange(e.target.value) } }, h("option", { value: "" }, label), options.map(([v, l]) => h("option", { value: v }, l)));
  s.value = value; return s;
}
function renderList(main) {
  const base = tabRows(), isTrash = TAB === "trash";
  const srcs = [...new Set(base.map(r => r.item.s).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const bar = h("div", { class: "bar" },
    h("input", { type: "search", placeholder: "Search headlines, sources and summaries", "aria-label": "Search", value: F.q, on: { input: e => { F.q = e.target.value; F.limit = 100; refreshList(); } } }),
    select("All sources", F.src, srcs.map(s => [s, s]), v => { F.src = v; refreshList(true); }),
    select("All sections", F.kind, Object.entries(D.tax.kinds), v => { F.kind = v; refreshList(true); }),
    select("All topics", F.topic, D.tax.topics.map(t => [t.k, t.label]), v => { F.topic = v; refreshList(true); }),
    select("All communities", F.cm, D.tax.communities.map(c => [c.k, c.label]), v => { F.cm = v; refreshList(true); }),
    select("All states", F.st, D.tax.states.map(s => [s[0], s[1]]), v => { F.st = v; refreshList(true); }),
    !isTrash && select("Show everything", F.only, [["edited", "Edited by me"], ["kept", "Kept permanently"], ["mine", "Added by me"], ["article", "Stories written here"], ["featured", "Featured"], ["breaking", "Breaking now"], ["dirty", "Not on the site yet"]], v => { F.only = v; refreshList(true); }),
    h("select", { "aria-label": "Sort", on: { change: e => { F.sort = e.target.value; refreshList(true); } } }, [["new", "Newest first"], ["old", "Oldest first"], ["az", "Headline A–Z"], ["src", "Source"]].map(([v, l]) => h("option", { value: v, selected: F.sort === v }, l))),
    !isTrash && h("button", { class: "btn pri", type: "button", on: { click: () => openEditor(null) } }, "+ Add an item"));
  main.append(bar, h("div", { id: "listbox" }));
  refreshList();
}
function refreshList(rerenderBar) {
  if (rerenderBar) { const main = $("#main"); clearNode(main); renderList(main); return; }
  const box = $("#listbox"); if (!box) return; clearNode(box);
  const isTrash = TAB === "trash", all = tabRows().filter(matches).sort(isTrash ? (a, b) => b.trash.at.localeCompare(a.trash.at) : sorters[F.sort]);
  const shown = all.slice(0, F.limit), allSel = all.length > 0 && all.every(r => sel.has(r.id));
  const master = h("input", { type: "checkbox", "aria-label": "Select all " + all.length + " matching", checked: allSel, on: { change: e => { for (const r of all) e.target.checked ? sel.add(r.id) : sel.delete(r.id); refreshList(); renderBulk(); } } });
  box.append(h("div", { class: "listhead" }, master, h("span", null, `${plural(all.length, "item")}${all.length < tabRows().length ? " match" : ""}`), all.length > shown.length && h("span", { class: "sp" }, `Showing the first ${shown.length}`)));
  const ul = h("ul", { class: "rows" });
  if (!all.length) ul.append(h("li", { class: "empty" }, emptyText()));
  for (const r of shown) ul.append(rowEl(r));
  box.append(ul);
  if (all.length > shown.length) box.append(h("div", { class: "more" }, h("button", { class: "btn", type: "button", on: { click: () => { F.limit += 200; refreshList(); } } }, `Show ${Math.min(200, all.length - shown.length)} more`)));
}
function emptyText() {
  if (F.q || F.src || F.kind || F.topic || F.cm || F.st || F.only) return "Nothing matches these filters.";
  return TAB === "waiting" ? "Nothing is waiting for approval. To review new stories before they go live, turn on approval in Settings." : TAB === "trash" ? "The Trash is empty." : "Nothing here yet.";
}
function rowEl(r) {
  const it = r.item, isTrash = !!r.trash, ids = [r.id];
  const badges = [];
  if (r.edited) badges.push(h("span", { class: "b ed" }, "Edited"));
  if (r.mine) badges.push(h("span", { class: "b ed" }, "Added by me"));
  if (r.kept) badges.push(h("span", { class: "b" }, "Kept permanently"));
  if (!isTrash && D.S.featured[r.id]) badges.push(h("span", { class: "b ft" }, "Featured"));
  { const b = !isTrash && brkOf(r.id); if (b) badges.push(h("span", { class: "b brk" }, `${CORE.BREAKING_LABELS[b.label]} until ${new Date(CORE.breakingEnd(b)).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`)); }
  if (it.v === 1) badges.push(h("span", { class: "b" }, "Story"));
  if (r.dirty && !isTrash) badges.push(h("span", { class: "b wait" }, r.target !== r.where && r.where !== "new" ? (r.target === "live" ? "Going live…" : "Moving to waiting…") : "Updating…"));
  if (isTrash) badges.push(h("span", { class: "b" }, "Deleted " + fmtDay(r.trash.at)));
  if (r.noCopy) badges.push(h("span", { class: "b wait" }, "No saved copy"));
  const tags = [it.k && h("span", { class: "chip k" }, kindLabel(it.k)), isPol(it.k) && RLAB[it.rl] && h("span", { class: "chip" }, RLAB[it.rl]), !isPol(it.k) && it.rt && h("span", { class: "chip" }, it.rt === "none" ? "Not research" : rtLabels()[it.rt] || it.rt), it.t && h("span", { class: "chip" }, topicLabel(it.t)), (it.tx || []).map(t => h("span", { class: "chip" }, topicLabel(t))), (it.cm || []).map(c => h("span", { class: "chip" }, cmLabel(c))), (it.st || []).map(s => h("span", { class: "chip" }, s))];
  const acts = isTrash ? [!r.noCopy && h("button", { class: "btn sm pri", type: "button", on: { click: () => doRestore(ids) } }, "Restore")] : [
    TAB === "waiting" ? h("button", { class: "btn sm pri", type: "button", on: { click: () => doApprove(ids) } }, "Approve") : h("button", { class: "btn sm", type: "button", on: { click: () => doHold(ids) } }, "Move to waiting"),
    h("button", { class: "btn sm", type: "button", on: { click: () => openEditor(r) } }, "Edit"),
    D.S.featured[r.id] ? h("button", { class: "btn sm", type: "button", "aria-label": "Stop featuring: " + it.h, on: { click: () => doUnfeature(ids) } }, "Unfeature") : h("button", { class: "btn sm", type: "button", "aria-label": "Feature: " + it.h, on: { click: () => doFeature(ids) } }, "Feature"),
    brkOf(r.id) ? h("button", { class: "btn sm", type: "button", "aria-label": "End breaking: " + it.h, on: { click: () => doEndBreaking(ids) } }, "End breaking") : h("button", { class: "btn sm", type: "button", "aria-label": "Mark as breaking: " + it.h, on: { click: () => openBreaking(ids) } }, "Breaking…"),
    h("button", { class: "btn sm dng", type: "button", on: { click: () => doDelete(ids) } }, "Delete")];
  return h("li", { class: "row" + (sel.has(r.id) ? " on" : ""), "data-id": r.id },
    h("label", { class: "cb" }, h("input", { type: "checkbox", checked: sel.has(r.id), "aria-label": "Select: " + it.h, on: { change: e => { e.target.checked ? sel.add(r.id) : sel.delete(r.id); e.target.closest(".row").classList.toggle("on", e.target.checked); renderBulk(); } } })),
    h("div", null,
      isTrash ? h("span", { class: "title" }, it.h) : h("button", { class: "title", type: "button", on: { click: () => openEditor(r) } }, it.h),
      h("div", { class: "meta" }, [it.s, fmtDay(it.d)].filter(Boolean).join(" · "), /^https?:\/\//i.test(it.u || "") && [" · ", h("a", { href: it.u, target: "_blank", rel: "noopener noreferrer" }, "Open ↗")]),
      it.m && h("div", { class: "sum" }, it.m),
      badges.length > 0 && h("div", { class: "badges" }, badges)),
    h("div", { class: "tags" }, tags), h("div", { class: "acts" }, acts));
}

