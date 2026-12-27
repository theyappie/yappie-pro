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

// Events and funding: hearings, webinars, grant and fellowship deadlines (the Events tab). The site collects some by itself; the owner adds their own and hides collected ones.
const dayLabel = s => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }); };
const evEnd = e => e.ad || String(e.d).length === 10 ? Date.parse(String(e.e || e.d).slice(0, 10) + "T23:59:59Z") : e.e ? Date.parse(e.e) : Date.parse(e.d) + 36e5;
const evWhen = e => e.ad || String(e.d).length === 10 ? dayLabel(e.d) + (e.e ? " to " + dayLabel(e.e) : "") : fmt(e.d);
function eventsCard() {
  const cur = D.S.settings.events, max = CORE.LIMITS.events, KIND = CORE.EVENT_KINDS, pad = n => String(n).padStart(2, "0");
  const dOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, tOf = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const toRow = e => { const r = { id: e.id, k: e.k, t: e.t, ad: !!e.ad, o: e.o || "", u: e.u || "", loc: e.loc || "", m: e.m || "", date: "", time: "", endDate: "", endTime: "" };
    if (e.ad) { r.date = e.d; r.endDate = e.e || ""; } else { const s = new Date(e.d); r.date = dOf(s); r.time = tOf(s); if (e.e) { const x = new Date(e.e); r.endDate = dOf(x); r.endTime = tOf(x); } }
    return r; };
  const rows = cur.map(toRow), off = new Map(D.S.settings.eventsOff.map(x => [x.id, x.t]));
  const newId = () => "o" + [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, "0")).join("");
  const fromRow = r => {
    const t = r.t.trim(); if (!t) throw new Error("Every event needs a title. Fill it in or remove it.");
    if (!r.date) throw new Error(`“${t}” needs a date.`);
    const o = { id: r.id, k: r.k, t, o: r.o.trim(), u: r.u.trim(), loc: r.loc.trim(), m: r.m.trim() };
    try {
      if (r.ad) { o.ad = true; o.d = r.date; if (r.endDate) o.e = r.endDate; }
      else {
        if (!r.time) throw new Error(`“${t}” needs a time, or tick “All day”.`);
        o.d = new Date(`${r.date}T${r.time}`).toISOString();
        if (r.endTime || r.endDate) { if (!r.endTime) throw new Error(`Give “${t}” an end time, or clear the end date.`); o.e = new Date(`${r.endDate || r.date}T${r.endTime}`).toISOString(); }
      }
    } catch (e) { throw e instanceof RangeError ? new Error(`“${t}” has a date or time that cannot be read.`) : e; }
    return o;
  };
  const list = h("div", { class: "cl" }), coll = h("div", null), err = h("div", { class: "err", role: "alert" });
  const add = h("button", { class: "btn", type: "button", on: { click: () => { rows.push({ id: newId(), k: "event", t: "", ad: false, o: "", u: "", loc: "", m: "", date: "", time: "", endDate: "", endTime: "" }); paint(); [...list.querySelectorAll(".cr.mine")].pop().querySelector("input").focus(); } } }, "+ Add an event");
  const fld = (label, el, cls) => h("div", { class: "fl" + (cls ? " " + cls : "") }, h("div", { class: "lb" }, label), el);
  const inp = (r, f, type, aria, extra = {}) => h("input", { type, value: r[f], "aria-label": aria, on: { input: e => { r[f] = e.target.value; } }, ...extra });
  const paint = () => {
    clearNode(list);
    list.append(h("div", { class: "sub" }, "Your events and deadlines"));
    if (!rows.length) list.append(h("p", { class: "hint" }, "You have not added any yet. Add a webinar, a hearing, or a grant, fellowship or scholarship deadline, and it appears on the Events tab at the next update."));
    rows.forEach((r, i) => {
      const n = i + 1, kind = h("select", { "aria-label": `Kind of event ${n}`, on: { change: e => { r.k = e.target.value; if (r.k === "funding" && !r.date) r.ad = true; paint(); } } }, Object.entries(KIND).map(([k, l]) => h("option", { value: k, selected: r.k === k }, l)));
      list.append(h("div", { class: "cr ev mine" },
        h("div", { class: "fl" }, h("div", { class: "efs" }, fld("What is it?", kind), fld("Title", inp(r, "t", "text", `Title of event ${n}`, { maxlength: "160", placeholder: "For example: Fulbright-style fellowship application due" }), "wide")),
          h("div", { class: "efs" }, fld(r.ad ? "Date (or first day)" : "Date", inp(r, "date", "date", `Date of event ${n}`)),
            r.ad ? fld("Last day (optional)", inp(r, "endDate", "date", `Last day of event ${n}`)) : fld("Starts at", inp(r, "time", "time", `Start time of event ${n}`)),
            r.ad ? null : fld("Ends on (optional)", inp(r, "endDate", "date", `End date of event ${n}`)), r.ad ? null : fld("Ends at (optional)", inp(r, "endTime", "time", `End time of event ${n}`)),
            h("label", { class: "ev-ad" }, h("input", { type: "checkbox", checked: r.ad, "aria-label": `All day, event ${n}`, on: { change: e => { r.ad = e.target.checked; paint(); } } }), "All day (a deadline or a date with no time)")),
          h("div", { class: "efs" }, fld("Who is hosting it? (optional)", inp(r, "o", "text", `Host of event ${n}`, { maxlength: "80", placeholder: "For example: House Judiciary Committee" })), fld("Link (optional)", inp(r, "u", "url", `Link of event ${n}`, { maxlength: "500", placeholder: "https://…" })),
            fld("Place (optional)", inp(r, "loc", "text", `Place of event ${n}`, { maxlength: "120", placeholder: "Zoom, or an address" }))),
          fld("A line about it (optional)", h("textarea", { rows: "2", value: r.m, maxlength: "500", "aria-label": `Description of event ${n}`, on: { input: e => { r.m = e.target.value; } } }))),
        h("button", { class: "btn sm dng", type: "button", on: { click: () => { rows.splice(i, 1); paint(); } } }, "Remove")));
    });
    add.disabled = rows.length >= max; paintColl();
  };
  let q = "", lim = 12;
  const paintColl = () => {
    clearNode(coll);
    const now = Date.now(), all = (D.events.events || []).filter(e => !e.own && evEnd(e) >= now).sort((a, b) => Date.parse(a.d.length === 10 ? a.d + "T00:00:00Z" : a.d) - Date.parse(b.d.length === 10 ? b.d + "T00:00:00Z" : b.d));
    const shown = all.filter(e => !off.has(e.id)), needle = q.trim().toLowerCase(), match = needle ? shown.filter(e => (e.t + " " + (e.o || "")).toLowerCase().includes(needle)) : shown;
    coll.append(h("div", { class: "sub" }, "Collected by the site"), h("p", { class: "hint" }, all.length ? `${plural(shown.length, "upcoming event")} the site found by itself (hearings, grant deadlines and the calendars below). Hide one that does not belong on the site.` : "The site has not found any upcoming events yet. They appear after the next update."));
    if (all.length) coll.append(h("input", { type: "search", class: "evq", value: q, placeholder: "Search these events", "aria-label": "Search collected events", on: { input: e => { q = e.target.value; lim = 12; const pos = e.target.selectionStart; paintColl(); const n = coll.querySelector(".evq"); n.focus(); n.setSelectionRange(pos, pos); } } }));
    const box = h("div", { class: "evl" });
    for (const e of match.slice(0, lim)) box.append(h("div", { class: "evr" }, h("div", null, h("div", { class: "nm" }, e.t), h("div", { class: "hint" }, `${KIND[e.k] || e.k} · ${evWhen(e)}${e.o ? " · " + e.o : ""}`)),
      h("button", { class: "btn sm dng", type: "button", "aria-label": `Hide the event ${e.t}`, on: { click: () => { off.set(e.id, e.t); paintColl(); } } }, "Hide")));
    coll.append(box);
    if (match.length > lim) coll.append(h("button", { class: "btn sm", type: "button", on: { click: () => { lim += 20; paintColl(); } } }, `Show ${Math.min(20, match.length - lim)} more of ${match.length}`));
    if (needle && !match.length) coll.append(h("p", { class: "hint" }, "No upcoming event matches."));
    if (off.size) {
      coll.append(h("div", { class: "sub" }, "Hidden"), h("p", { class: "hint" }, "Not on the site while hidden. Show one to bring it back."));
      const hb = h("div", { class: "evl" });
      for (const [id, title] of off) hb.append(h("div", { class: "evr" }, h("div", { class: "nm" }, title || "An event"), h("button", { class: "btn sm", type: "button", "aria-label": `Show the event ${title || id}`, on: { click: () => { off.delete(id); paintColl(); } } }, "Show")));
      coll.append(hb);
    }
  };
  const save = h("button", { class: "btn pri", type: "button", on: { click: async () => {
    err.textContent = "";
    let out; try { out = rows.map(fromRow); for (const o of out) CORE.cleanEvent(o, true); } catch (e) { err.textContent = e.message; return; }
    const gone = cur.filter(c => !rows.some(r => r.id === c.id));
    if (gone.length && !(await confirmBox(`Remove ${gone.length === 1 ? "“" + gone[0].t + "”" : gone.length + " events"}?`, "It is taken off the Events tab at the next update.", "Remove", true))) return;
    const res = await act("events", { list: out, off: [...off].map(([id, t]) => ({ id, t })) });
    if (!res) err.textContent = "Not saved. See the message at the bottom of the page.";
  } } }, "Save events");
  paint();
  return h("div", { class: "card", id: "card-events" }, h("h2", null, "Events and funding"),
    h("p", null, "The Events tab lists congressional hearings, webinars and coalition events, and grant, fellowship and scholarship deadlines, with a calendar people can subscribe to. The site collects hearings, federal grant deadlines and the calendars listed under Event calendars. Here you add your own and hide anything collected that does not belong."),
    list, h("div", { class: "bar" }, add), coll, err, h("div", { class: "bar" }, save),
    h("p", { class: "hint" }, "Times you enter are in your own time zone; visitors see them in theirs. Up to " + max + " of your own."));
}
function calendarsCard() {
  const base = (D.srcEvents.feeds || []).filter(f => f && typeof f.url === "string" && typeof f.name === "string"), cur = D.S.settings.eventFeeds, max = CORE.LIMITS.feeds, st = D.events.status || {};
  const rows = cur.map(f => ({ name: f.name, url: f.url })), off = new Set(D.S.settings.eventFeedsOff);
  const stOf = url => { const k = CORE.feedKey(url); return (st.feeds || []).find(f => f.key === k || f.url === url); }; // the site's public status names a calendar by a key made from its address, not by the address (an older status file still has the address)
  const line = s => !s ? h("div", { class: "fdst" }, "Not read yet. The site reads it at its next update.") : s.ok ? h("div", { class: "fdst" }, `Working: ${plural(s.n, "event")}, checked ${fmt(s.at)}.`) : h("div", { class: "fdst bad" }, `Not working: ${s.note || "unknown problem"}.${s.n ? ` Showing the ${s.n} events from the last good read.` : ""}`);
  const list = h("div", { class: "cl" }), err = h("div", { class: "err", role: "alert" });
  const add = h("button", { class: "btn", type: "button", on: { click: () => { rows.push({ name: "", url: "" }); paint(); [...list.querySelectorAll(".cr.mine")].pop().querySelector("input").focus(); } } }, "+ Add a calendar");
  const src = (label, s, hint) => h("div", { class: "cr one" }, h("div", { class: "fl" }, h("div", { class: "nm" }, label), s ? (s.ok ? h("div", { class: "fdst" }, `Working: ${plural(s.n, "event")}, checked ${fmt(s.at)}.`) : h("div", { class: "fdst bad" }, `${/skipped/.test(s.note || "") ? "Off" : "Not working"}: ${s.note || "unknown problem"}.`)) : h("div", { class: "fdst" }, "Not read yet. The site reads it at its next update."), hint ? h("div", { class: "hint" }, hint) : null));
  const paint = () => {
    clearNode(list);
    list.append(h("div", { class: "sub" }, "Collected automatically"),
      src("Congressional hearings and markups (Congress.gov)", st.hearings, "Only meetings about the issues the site follows. Needs the free Congress.gov API key set on the site (see the setup guide)."),
      src("Federal grant deadlines (Grants.gov)", st.grants, "Open funding opportunities that name Asian American, Native Hawaiian or Pacific Islander communities."));
    list.append(h("div", { class: "sub" }, "Calendars the site follows"));
    if (!base.length) list.append(h("p", { class: "hint" }, "The starter list (sources.json) could not be read, so only your own calendars are shown."));
    for (const b of base.filter(x => !off.has(x.url))) list.append(h("div", { class: "cr fd" }, h("div", { class: "fl" }, h("div", { class: "nm" }, b.name), line(stOf(b.url))),
      h("button", { class: "btn sm dng", type: "button", "aria-label": `Stop following ${b.name}`, on: { click: () => { off.add(b.url); paint(); } } }, "Stop following")));
    list.append(h("div", { class: "sub" }, "Your own calendars"));
    if (!rows.length) list.append(h("p", { class: "hint" }, "You have not added any. Many organizations publish a public calendar address ending in .ics, or a link that says “Subscribe” or “Export”. Paste it here and its events appear on the Events tab."));
    rows.forEach((r, i) => list.append(h("div", { class: "cr mine" },
      h("div", { class: "fl" }, h("div", { class: "lb" }, "Name"), h("input", { type: "text", value: r.name, maxlength: "80", placeholder: "For example: SEARAC events", "aria-label": `Name of calendar ${i + 1}`, on: { input: e => { r.name = e.target.value; } } }), cur.some(c => c.url === r.url) ? line(stOf(r.url)) : null),
      h("div", { class: "fl" }, h("div", { class: "lb" }, "Calendar address (.ics)"), h("input", { type: "url", value: r.url, maxlength: "500", placeholder: "https://…/events/?ical=1", "aria-label": `Address of calendar ${i + 1}`, on: { input: e => { r.url = e.target.value; } } })),
      h("button", { class: "btn sm dng", type: "button", on: { click: () => { rows.splice(i, 1); paint(); } } }, "Remove"))));
    const hid = base.filter(x => off.has(x.url));
    if (hid.length) {
      list.append(h("div", { class: "sub" }, "Not followed"), h("p", { class: "hint" }, "Its events are not collected while it is here. Follow again to bring them back."));
      for (const b of hid) list.append(h("div", { class: "cr off one" }, h("div", { class: "fl" }, h("div", { class: "nm" }, b.name), h("div", { class: "hint" }, b.url)), h("button", { class: "btn sm", type: "button", "aria-label": `Follow ${b.name} again`, on: { click: () => { off.delete(b.url); paint(); } } }, "Follow again")));
    }
    add.disabled = rows.length >= max;
  };
  const save = h("button", { class: "btn pri", type: "button", on: { click: async () => {
    err.textContent = "";
    let out; try { out = rows.map(r => { if (!r.url.trim()) throw new Error("Every calendar needs an address. Fill it in or remove it."); return CORE.cleanFeed({ name: r.name, url: r.url }, true); }); } catch (e) { err.textContent = e.message; return; }
    const gone = cur.filter(c => !out.some(r => r.url === c.url));
    if (gone.length && !(await confirmBox(`Stop following ${gone.length === 1 ? "“" + gone[0].name + "”" : gone.length + " calendars"}?`, "Its events are taken off the Events tab at the next update.", "Stop following", true))) return;
    const res = await act("eventFeeds", { list: out, off: [...off] });
    if (!res) err.textContent = "Not saved. See the message at the bottom of the page.";
  } } }, "Save calendars");
  paint();
  return h("div", { class: "card", id: "card-calendars" }, h("h2", null, "Event calendars"),
    h("p", null, "Where the Events tab gets its events. Calendars are read about once an hour; a calendar that stops working keeps its last good events and is marked here."),
    list, err, h("div", { class: "bar" }, add, save),
    h("p", { class: "hint" }, "Repeating events are read once, as the calendar lists them. Up to " + max + " calendars of your own."));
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

