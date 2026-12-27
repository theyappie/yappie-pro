// ---------------------------------------------------------------- topics, communities and News categories (the built-in ones can be renamed or removed; the owner's own can be added)
const CUSTOM = {
  topic: { op: "topics", noun: "topic", nouns: "topics", title: "Topics", words: true, ph: "For example: Housing vouchers",
    intro: "The subjects stories are filed under (the Topic filter on the site). Rename or remove the built-in ones, or add your own with keywords: a new story that mentions one of them is filed under your topic instead of a built-in one, and stories already on the site are checked too. A topic without keywords is given by hand. A story has one main topic and can also be filed under extra ones (Edit, or Retag for many at once).",
    gone: "Stories filed under it are sorted into another topic again at the next update, and your edits that used it are dropped.",
    goneBuilt: "Stories filed under it move to their next best topic at the next update, and your edits that used it are dropped. You can restore it later, and the stories that fit it come back to it." },
  community: { op: "communities", noun: "community", nouns: "communities", title: "Communities", words: true, ph: "For example: Bhutanese",
    intro: "The communities stories can be tagged with (the Community filter). Rename or remove the built-in ones, or add your own with keywords: a story that mentions one is tagged with your community, as well as any built-in ones. Without keywords you tag by hand.",
    gone: "It is taken off every story that carries it at the next update.",
    goneBuilt: "It is taken off every story at the next update and no longer shows as a filter. You can restore it later, and it comes back to the stories that fit it." },
  kind: { op: "newsKinds", noun: "category", nouns: "categories", title: "News categories", words: false, ph: "For example: Faith media",
    intro: "The News page sorts stories into categories (the News type filter). Rename or remove AAPI Media and Mainstream, or add categories of your own, then put sources in them below. A category shows as a filter on the News page once it has stories.",
    gone: "Sources you put in it go back to their usual category, and so do stories you moved into it by hand.",
    goneBuilt: "Its sources move to the category you choose under “Removed”, and stories you moved into it by hand go back to their source's category. You can restore it later." },
};
function customCard(type) {
  const T = CUSTOM[type], cur = D.S.settings[T.op], curB = D.S.settings.builtin[BF[type]], max = CORE.LIMITS[T.op];
  const baseList = type === "topic" ? D.taxBase.topics.map(x => [x.k, x.label]) : type === "community" ? D.taxBase.communities.map(x => [x.k, x.label]) : ["community", "news"].map(k => [k, D.taxBase.kinds[k]]);
  const catchAll = type === "topic" ? D.taxBase.default : "";
  const bl = baseList.map(([k, orig]) => ({ k, orig, label: curB[k]?.label || orig, off: !!curB[k]?.off, to: curB[k]?.to || "" }));
  const rows = cur.map(e => ({ k: e.k, label: e.label, words: (e.words || []).join("\n") }));
  const nameOf = b => b.label.trim() || b.orig;
  const targetsFor = k => [...bl.filter(b => b.k !== k && !b.off).map(b => [b.k, nameOf(b)]), ...rows.filter(r => r.k).map(r => [r.k, r.label.trim() || r.label])]; // where the sources of a removed category can go
  const list = h("div", { class: "cl" }), err = h("div", { class: "err", role: "alert" });
  const add = h("button", { class: "btn", type: "button", on: { click: () => { rows.push({ label: "", words: "" }); paint(); [...list.querySelectorAll(".cr.mine")].pop().querySelector("input").focus(); } } }, "+ Add a " + T.noun);
  const paint = () => {
    clearNode(list);
    for (const b of bl) if (type === "kind" && b.off && !targetsFor(b.k).some(([k]) => k === b.to)) b.to = (targetsFor(b.k)[0] || [])[0] || "";
    list.append(h("div", { class: "sub" }, "Built in"));
    for (const b of bl.filter(x => !x.off)) {
      const hn = h("div", { class: "hint" }), setHn = () => { hn.textContent = b.k === catchAll ? "Built in. Stories that fit no other topic are filed here, so it can be renamed but not removed." : "Built in" + (nameOf(b) !== b.orig ? ` · originally “${b.orig}”` : ""); }; setHn();
      list.append(h("div", { class: "cr one bi" },
        h("div", { class: "fl" }, h("div", { class: "lb" }, "Name"), h("input", { type: "text", value: b.label, maxlength: "40", placeholder: b.orig, "aria-label": `Name of the built-in ${T.noun} ${b.orig}`, on: { input: e => { b.label = e.target.value; setHn(); } } }), hn),
        b.k === catchAll ? h("span") : h("button", { class: "btn sm dng", type: "button", disabled: type === "kind" && !targetsFor(b.k).length, title: type === "kind" && !targetsFor(b.k).length ? "The News page needs at least one category. Add another first and save." : "", "aria-label": `Remove ${nameOf(b)}`, on: { click: () => { b.off = true; paint(); } } }, "Remove")));
    }
    list.append(h("div", { class: "sub" }, "Your own"));
    if (!rows.length) list.append(h("p", { class: "hint" }, `You have not added any ${T.nouns} yet.`));
    rows.forEach((r, i) => list.append(h("div", { class: "cr mine" + (T.words ? "" : " one") },
      h("div", { class: "fl" }, h("div", { class: "lb" }, "Name"), h("input", { type: "text", value: r.label, maxlength: "40", placeholder: T.ph, "aria-label": `Name of ${T.noun} ${i + 1}`, on: { input: e => { r.label = e.target.value; } } })),
      T.words && h("div", { class: "fl" }, h("div", { class: "lb" }, "Keywords"), h("textarea", { rows: "3", value: r.words, placeholder: "One word or phrase per line, or separated by commas", "aria-label": `Keywords of ${T.noun} ${i + 1}`, on: { input: e => { r.words = e.target.value; } } })),
      h("button", { class: "btn sm dng", type: "button", on: { click: () => { rows.splice(i, 1); paint(); } } }, "Remove"))));
    const off = bl.filter(x => x.off);
    if (off.length) {
      list.append(h("div", { class: "sub" }, "Removed"), h("p", { class: "hint" }, "Not shown on the site while removed. Restore one to bring it back."));
      for (const b of off) {
        const sel = type === "kind" && h("div", { class: "fl" }, h("div", { class: "lb" }, "Its sources go to"), h("select", { "aria-label": `Where the sources of ${nameOf(b)} go`, on: { change: e => { b.to = e.target.value; } } }, targetsFor(b.k).map(([k, l]) => h("option", { value: k, selected: b.to === k }, l))));
        list.append(h("div", { class: "cr off" + (type === "kind" ? "" : " one") },
          h("div", { class: "fl" }, h("div", { class: "lb" }, "Name"), h("div", { class: "nm" }, nameOf(b)), nameOf(b) !== b.orig && h("div", { class: "hint" }, `originally “${b.orig}”`)), sel,
          h("button", { class: "btn sm", type: "button", "aria-label": `Restore ${nameOf(b)}`, on: { click: () => { b.off = false; paint(); } } }, "Restore")));
      }
    }
    add.disabled = rows.length >= max;
  };
  const save = h("button", { class: "btn pri", type: "button", on: { click: async () => {
    err.textContent = "";
    if (rows.some(r => !r.label.trim())) { err.textContent = `Every ${T.noun} needs a name. Fill it in or remove it.`; return; }
    const gone = cur.filter(c => !rows.some(r => r.k === c.k)), cut = bl.filter(b => b.off && !curB[b.k]?.off);
    if (gone.length || cut.length) {
      const names = [...gone.map(g => g.label), ...cut.map(nameOf)];
      if (!(await confirmBox(`Remove ${names.length === 1 ? "“" + names[0] + "”" : names.length + " " + T.nouns}?`, [gone.length && T.gone, cut.length && T.goneBuilt].filter(Boolean).join(" "), "Remove", true))) return;
    }
    const builtin = Object.fromEntries(bl.filter(b => b.off || nameOf(b) !== b.orig).map(b => [b.k, { ...(nameOf(b) !== b.orig ? { label: nameOf(b) } : {}), ...(b.off ? { off: true, ...(type === "kind" ? { to: b.to } : {}) } : {}) }]));
    if (type === "kind") for (const [k, v] of Object.entries(curB)) if (!bl.some(b => b.k === k)) builtin[k] = v; // new names given to Statements, Research and the Policy types (Names) stay as they are
    const res = await act(T.op, { list: rows.map(r => ({ ...(r.k ? { k: r.k } : {}), label: r.label.trim(), ...(T.words ? { words: r.words } : {}) })), builtin });
    if (!res) err.textContent = "Not saved. See the message at the bottom of the page.";
  } } }, "Save " + T.nouns);
  paint();
  return h("div", { class: "card", id: "card-" + type }, h("h2", null, T.title), h("p", null, T.intro), list, err, h("div", { class: "bar" }, add, save),
    T.words && h("p", { class: "hint" }, "Keywords match whole words in any capitals, and a plural also matches (“voucher” finds “vouchers”). Up to " + CORE.LIMITS.words + " keywords each; at most " + max + " " + T.nouns + " of your own."));
}

// Issues (called hubs in the code): the issues the site has a page for (the Issues tab). The starter hubs come with the site (hubs.json); the owner can hide any of them and add their own.
function hubsCard() {
  const base = (D.hubsBase && Array.isArray(D.hubsBase.hubs) ? D.hubsBase.hubs : []).filter(x => x && typeof x.k === "string" && typeof x.label === "string");
  const cur = D.S.settings.hubs, off = new Set(D.S.settings.hubsOff), max = CORE.LIMITS.hubs;
  const rows = cur.map(e => ({ k: e.k, label: e.label, blurb: e.blurb || "", words: (e.words || []).join("\n") }));
  const count = k => D.feed.reduce((n, it) => n + (Array.isArray(it.hb) && it.hb.includes(k) ? 1 : 0), 0);
  const list = h("div", { class: "cl" }), err = h("div", { class: "err", role: "alert" });
  const add = h("button", { class: "btn", type: "button", on: { click: () => { rows.push({ label: "", blurb: "", words: "" }); paint(); [...list.querySelectorAll(".cr.mine")].pop().querySelector("input").focus(); } } }, "+ Add an issue");
  const paint = () => {
    clearNode(list);
    list.append(h("div", { class: "sub" }, "Starter issues"));
    if (!base.length) list.append(h("p", { class: "hint" }, "The starter list (hubs.json) could not be read, so only your own issues are shown."));
    for (const b of base.filter(x => !off.has(x.k))) {
      const n = count(b.k);
      list.append(h("div", { class: "cr one bi" },
        h("div", { class: "fl" }, h("div", { class: "nm" }, b.label), h("div", { class: "hint" }, (b.blurb || "") + " " + (n ? n.toLocaleString() + (n === 1 ? " item" : " items") + " on the site now." : "Nothing on the site yet, so it is not listed.")),
          h("details", { class: "hint" }, h("summary", null, "Keywords it matches"), h("p", { class: "hint" }, (b.words || []).join(", ")))),
        h("button", { class: "btn sm dng", type: "button", "aria-label": `Hide the issue ${b.label}`, on: { click: () => { off.add(b.k); paint(); } } }, "Hide")));
    }
    list.append(h("div", { class: "sub" }, "Your own"));
    if (!rows.length) list.append(h("p", { class: "hint" }, "You have not added any issues yet."));
    rows.forEach((r, i) => list.append(h("div", { class: "cr mine" },
      h("div", { class: "fl" }, h("div", { class: "lb" }, "Name"), h("input", { type: "text", value: r.label, maxlength: "40", placeholder: "For example: Guam sovereignty", "aria-label": `Name of issue ${i + 1}`, on: { input: e => { r.label = e.target.value; } } }),
        h("div", { class: "lb" }, "Description (optional)"), h("input", { type: "text", value: r.blurb, maxlength: "200", placeholder: "One sentence about the issue", "aria-label": `Description of issue ${i + 1}`, on: { input: e => { r.blurb = e.target.value; } } })),
      h("div", { class: "fl" }, h("div", { class: "lb" }, "Keywords"), h("textarea", { rows: "4", value: r.words, placeholder: "One word or phrase per line, or separated by commas", "aria-label": `Keywords of issue ${i + 1}`, on: { input: e => { r.words = e.target.value; } } })),
      h("button", { class: "btn sm dng", type: "button", on: { click: () => { rows.splice(i, 1); paint(); } } }, "Remove"))));
    const hid = base.filter(x => off.has(x.k));
    if (hid.length) {
      list.append(h("div", { class: "sub" }, "Hidden"), h("p", { class: "hint" }, "Not on the site while hidden. Show one to bring its page back."));
      for (const b of hid) list.append(h("div", { class: "cr off one" }, h("div", { class: "fl" }, h("div", { class: "nm" }, b.label), h("div", { class: "hint" }, b.blurb || "")),
        h("button", { class: "btn sm", type: "button", "aria-label": `Show the issue ${b.label}`, on: { click: () => { off.delete(b.k); paint(); } } }, "Show")));
    }
    add.disabled = rows.length >= max;
  };
  const save = h("button", { class: "btn pri", type: "button", on: { click: async () => {
    err.textContent = "";
    const bad = rows.find(r => !r.label.trim()); if (bad) { err.textContent = "Every issue needs a name. Fill it in or remove it."; return; }
    const none = rows.find(r => !CORE.cleanWords(r.words, Infinity).length); if (none) { err.textContent = `Add at least one keyword to “${none.label.trim()}”, so stories can be matched to it.`; return; }
    const gone = cur.filter(c => !rows.some(r => r.k === c.k));
    if (gone.length && !(await confirmBox(`Remove ${gone.length === 1 ? "“" + gone[0].label + "”" : gone.length + " issues"}?`, "Its page is taken off the site at the next update. The stories stay on the site.", "Remove", true))) return;
    const res = await act("hubs", { list: rows.map(r => ({ ...(r.k ? { k: r.k } : {}), label: r.label.trim(), blurb: r.blurb.trim(), words: r.words })), off: [...off] });
    if (!res) err.textContent = "Not saved. See the message at the bottom of the page.";
  } } }, "Save issues");
  paint();
  return h("div", { class: "card", id: "card-hubs" }, h("h2", null, "Issues"),
    h("p", null, "The Issues tab has one page per issue (for example birthright citizenship): the news, policy items, statements and research about it in one timeline, and who has said what. A story, policy item or statement is under an issue when its headline or summary contains one of the issue’s keywords, and everything already on the site is checked again at the next update. Hide the starter issues you do not want, or add your own."),
    list, err, h("div", { class: "bar" }, add, save),
    h("p", { class: "hint" }, "Keywords match whole words in any capitals, and a plural also matches (“refugee” finds “refugees”). Up to " + CORE.LIMITS.words + " keywords each; at most " + max + " issues of your own. An issue with nothing in it is not shown on the site."));
}

// News sources: which category each one is in
const SRC = { q: "", only: "", limit: 100 }, srcSel = new Set();
function sourcesCard() {
  const S = D.S, over = S.settings.sourceKinds, KSt = CORE.kindState(S.settings), keys = KSt.active;
  const toActive = k => keys.has(k) ? k : KSt.redirect.get(k); // a category the owner removed: where its sources go
  const baseOf = n => toActive(D.srcKinds[n]) ?? toActive("news") ?? [...keys][0];
  const counts = new Map();
  for (const r of D.live.concat(D.wait)) { const it = r.raw; if (it.s && toActive(it.k || "news")) counts.set(it.s, (counts.get(it.s) || 0) + 1); }
  const all = [...new Set([...counts.keys(), ...Object.keys(over)])].map(n => ({ n, count: counts.get(n) || 0, eff: keys.has(over[n]) ? over[n] : baseOf(n), changed: n in over })).sort((a, b) => a.n.localeCompare(b.n));
  const opts = k => h("option", { value: k }, kindLabel(k));
  async function setSources(names, kind) {
    const prev = Object.fromEntries(names.map(n => [n, over[n] ?? null])), groups = [];
    const same = names.filter(n => kind === baseOf(n)), diff = names.filter(n => kind !== baseOf(n));
    if (diff.length) groups.push({ sources: diff, kind }); if (same.length) groups.push({ sources: same, kind: null });
    const undo = async () => { const by = new Map(); for (const [n, k] of Object.entries(prev)) by.set(k, [...(by.get(k) || []), n]); for (const [k, ns] of by) await act("sourceKinds", { sources: ns, kind: k }, { quiet: true }); };
    for (let i = 0; i < groups.length; i++) if (!(await act("sourceKinds", groups[i], i === groups.length - 1 ? { undo } : { quiet: true }))) return false;
    return true;
  }
  const box = h("div", { class: "srclist" }), bulk = h("div"), head = h("div", { class: "hint" });
  const shownRows = () => all.filter(r => (!SRC.q || r.n.toLowerCase().includes(SRC.q.toLowerCase())) && (!SRC.only || (SRC.only === "changed" ? r.changed : r.eff === SRC.only)));
  const paintBulk = () => {
    clearNode(bulk); if (!srcSel.size) return;
    const to = h("select", { "aria-label": "Move the selected sources to" }, [...keys].map(opts));
    bulk.append(h("div", { class: "srcbar sel" }, h("b", null, `${srcSel.size} ${srcSel.size === 1 ? "source" : "sources"} selected`), "Move to", to,
      h("button", { class: "btn pri", type: "button", on: { click: async () => { const names = [...srcSel]; if (await setSources(names, to.value)) srcSel.clear(); } } }, "Move"),
      h("button", { class: "btn", type: "button", on: { click: () => { srcSel.clear(); paintList(); paintBulk(); } } }, "Clear")));
  };
  const paintList = () => {
    clearNode(box); const rows = shownRows(), shown = rows.slice(0, SRC.limit);
    head.textContent = `${rows.length} of ${all.length} ${all.length === 1 ? "source" : "sources"}${rows.length < all.length ? " match" : ""}${all.length ? "" : ". Sources appear here once they have stories on the site."}`;
    if (!rows.length) box.append(h("div", { class: "empty" }, "No sources match."));
    for (const r of shown) {
      const sel = h("select", { "aria-label": "Category of " + r.n, on: { change: e => setSources([r.n], e.target.value) } }, [...keys].map(opts)); sel.value = r.eff;
      box.append(h("div", { class: "srow" + (r.changed ? " ch" : "") },
        h("label", { class: "chk" }, h("input", { type: "checkbox", checked: srcSel.has(r.n), "aria-label": "Select " + r.n, on: { change: e => { e.target.checked ? srcSel.add(r.n) : srcSel.delete(r.n); paintBulk(); } } }), h("span", { class: "nm" }, r.n)),
        h("span", { class: "ct" }, r.count ? `${r.count} ${r.count === 1 ? "story" : "stories"}` : "no stories now"), sel));
    }
    if (rows.length > shown.length) box.append(h("div", { class: "more" }, h("button", { class: "btn", type: "button", on: { click: () => { SRC.limit += 200; paintList(); } } }, `Show ${Math.min(200, rows.length - shown.length)} more`)));
  };
  const filt = h("select", { "aria-label": "Show sources", on: { change: e => { SRC.only = e.target.value; SRC.limit = 100; paintList(); } } }, h("option", { value: "" }, "All categories"), [...keys].map(opts), h("option", { value: "changed" }, "Changed by me"));
  filt.value = SRC.only;
  const pickAll = h("button", { class: "btn", type: "button", on: { click: () => { for (const r of shownRows()) srcSel.add(r.n); paintList(); paintBulk(); } } }, "Select all shown");
  paintList(); paintBulk();
  return h("div", { class: "card" }, h("h2", null, "News sources"),
    h("p", null, `Put each source in one of the News categories (${[...keys].map(kindLabel).join(", ")}). The choice applies to all of the source's stories, new and old, at the next update. A story you move by hand (Edit) keeps its own choice. To remove a source completely, use Blocked sources below.`),
    h("div", { class: "srcbar" }, h("input", { type: "search", placeholder: "Find a source", "aria-label": "Find a source", value: SRC.q, on: { input: e => { SRC.q = e.target.value; SRC.limit = 100; paintList(); } } }), filt, pickAll),
    bulk, head, box);
}

