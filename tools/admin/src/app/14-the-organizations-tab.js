// ---------------------------------------------------------------- the Organizations tab
const ORGUI = { q: "", only: "", lim: 30 };
const SCOPE_LABEL = { national: "National", regional: "Regional", state: "State", local: "Local", government: "Government" };
function orgEntries() {
  const O = D.S.settings.orgs, base = D.orgsBase && Array.isArray(D.orgsBase.orgs) ? D.orgsBase.orgs : [], out = [];
  for (const o of base) if (o && typeof o.id === "string") out.push({ id: o.id, org: CORE.orgNow(o, O.edit[o.id]), starter: o, edited: !!O.edit[o.id], off: O.off.includes(o.id) });
  for (const o of O.own) out.push({ id: o.id, org: o, own: true });
  return out;
}
function openOrgEditor(entry) {
  const O = D.S.settings.orgs, cur = entry ? entry.org : { n: "", u: "", sc: "national", hq: "", ty: "", fd: "", st: [], c: [], is: [], src: [], ab: "" };
  const types = [...new Set(orgEntries().map(e => e.org.ty).filter(Boolean))].sort();
  const n = txt(cur.n, { max: 120, aria: "Name", ph: "For example: Hmong American Partnership" }), u = txt(cur.u, { type: "url", max: 500, aria: "Website", ph: "https://…" });
  const ty = txt(cur.ty, { max: 40, aria: "Type", list: "orgtypes", ph: "For example: advocacy" }), tl = h("datalist", { id: "orgtypes" }, types.map(t => h("option", { value: t })));
  const sc = h("select", { "aria-label": "Where it works" }, CORE.ORG_SCOPES.map(k => h("option", { value: k, selected: cur.sc === k }, SCOPE_LABEL[k] || k)));
  const hq = txt(cur.hq, { max: 80, aria: "Headquarters", ph: "City, ST" }), fd = txt(cur.fd, { max: 4, aria: "Founded", ph: "1991" });
  const st = checkList(D.tax.states.map(s => [s[0], s[1]]), cur.st || [], "States it works in"), cm = checkList(D.tax.communities.map(c => [c.k, c.label]), cur.c || [], "Communities it serves"), is = checkList(D.tax.topics.map(t => [t.k, t.label]), cur.is || [], "Issues it works on");
  const src = txt((cur.src || []).join("\n"), { area: true, rows: 2, max: 400, aria: "Names it is listed under" });
  const err = h("div", { class: "err", role: "alert" });
  const save = h("button", { class: "btn pri", type: "button" }, entry ? "Save changes" : "Add organization");
  save.addEventListener("click", async () => {
    err.textContent = "";
    const o = { id: entry ? entry.id : "", n: n.value, u: u.value, ab: cur.ab || "", sc: sc.value, hq: hq.value, ty: ty.value, fd: fd.value, st: st.get(), c: cm.get(), is: is.get(), src: src.value.split(/\n+/), ...(cur.o ? { o: cur.o } : {}) };
    let c; try { c = CORE.cleanOrg(o, clientX(), true); } catch (e) { err.textContent = e.message; return; }
    const args = !entry ? { own: [...O.own, c] } : entry.own ? { own: O.own.map(x => x.id === entry.id ? { ...c, id: entry.id } : x) } : { edit: { ...O.edit, [entry.id]: { ...c, id: entry.id } } };
    if (await act("orgs", args)) dlg.close(); else err.textContent = "Not saved. See the message at the bottom of the page.";
  });
  const foot = [h("button", { class: "btn", type: "button", on: { click: () => dlg.close() } }, "Cancel")];
  if (entry && entry.edited) foot.push(h("button", { class: "btn", type: "button", on: { click: async () => { const e = { ...O.edit }; delete e[entry.id]; if (await act("orgs", { edit: e })) dlg.close(); } } }, "Back to the starter version"));
  foot.push(save);
  openDialog(entry ? `Edit ${entry.org.n}` : "Add an organization", h("div", { class: "dform" }, field("Name", n), field("Website", u, "The organization’s own site. It must start with https://."), tl,
    h("div", { class: "efs" }, field("Type", ty, "Pick one already in use or type a new one."), field("Where it works", sc), field("Headquarters (optional)", hq), field("Founded (optional)", fd)),
    field("States it works in (optional)", st.el), field("Communities it serves (optional)", cm.el), field("Issues it works on (optional)", is.el),
    field("News and statements are listed under (optional)", src, "If the site follows this organization’s feed, the name its items carry, one per line. The organization’s page then shows what it has said."), err), foot);
  n.focus();
}
function orgsCard() {
  const O = D.S.settings.orgs, all = orgEntries(), max = CORE.LIMITS.orgs;
  const list = h("div", { class: "rlist" }), head = h("div", { class: "hint" });
  const shown = () => all.filter(e => (!ORGUI.q || (e.org.n + " " + (e.org.hq || "") + " " + (e.org.ty || "")).toLowerCase().includes(ORGUI.q.toLowerCase())) && (!ORGUI.only || (ORGUI.only === "mine" ? e.own || e.edited : ORGUI.only === "hidden" ? e.off : !e.off)));
  const paint = () => {
    clearNode(list); const rows = shown(); head.textContent = `${rows.length} of ${all.length} organizations${rows.length < all.length ? " match" : ""}.`;
    for (const e of rows.slice(0, ORGUI.lim)) {
      const o = e.org, tags = [e.own && "added by you", e.edited && "changed by you", e.off && "hidden"].filter(Boolean);
      const acts = [h("button", { class: "btn sm", type: "button", "aria-label": "Edit " + o.n, on: { click: () => openOrgEditor(e) } }, "Edit")];
      if (e.off) acts.push(h("button", { class: "btn sm", type: "button", "aria-label": "Show " + o.n, on: { click: () => act("orgs", { off: O.off.filter(x => x !== e.id) }) } }, "Show"));
      else if (e.own) acts.push(h("button", { class: "btn sm dng", type: "button", "aria-label": "Remove " + o.n, on: { click: async () => { if (await confirmBox(`Remove “${o.n}”?`, "It is taken off the Organizations tab at the next update.", "Remove", true)) act("orgs", { own: O.own.filter(x => x.id !== e.id) }); } } }, "Remove"));
      else acts.push(h("button", { class: "btn sm dng", type: "button", "aria-label": "Hide " + o.n, on: { click: () => act("orgs", { off: [...O.off, e.id] }, { undo: () => act("orgs", { off: O.off }, { quiet: true }) }) } }, "Hide"));
      list.append(h("div", { class: "lrow" + (e.off ? " off" : "") }, h("div", null, h("div", { class: "nm" }, o.n), h("div", { class: "meta" }, [o.ty, SCOPE_LABEL[o.sc], o.hq, ...tags].filter(Boolean).join(" · "))), h("div", { class: "acts" }, acts)));
    }
    if (!rows.length) list.append(h("div", { class: "empty" }, "No organization matches."));
    if (rows.length > ORGUI.lim) list.append(h("div", { class: "more" }, h("button", { class: "btn", type: "button", on: { click: () => { ORGUI.lim += 40; paint(); } } }, `Show ${Math.min(40, rows.length - ORGUI.lim)} more`)));
  };
  const filt = h("select", { "aria-label": "Show organizations", on: { change: e => { ORGUI.only = e.target.value; ORGUI.lim = 30; paint(); } } }, h("option", { value: "" }, "All shown on the site"), h("option", { value: "mine" }, "Added or changed by me"), h("option", { value: "hidden" }, "Hidden"));
  filt.value = ORGUI.only;
  const add = h("button", { class: "btn pri", type: "button", disabled: O.own.length >= max, on: { click: () => openOrgEditor(null) } }, "+ Add an organization");
  paint();
  return h("div", { class: "card", id: "card-orgs" }, h("h2", null, "Organizations"),
    h("p", null, "The Organizations tab lists AAPI organizations with where they work, whom they serve and which issues they work on. Add one, change any detail of a listed one (its name, website, type, where it works, issues), or hide one you do not want to show. Changes appear at the next update."),
    !D.orgsBase ? h("p", { class: "hint" }, "The starter list (orgs.json) could not be read, so only organizations you add are shown.") : null,
    h("div", { class: "srcbar" }, h("input", { type: "search", placeholder: "Find an organization", "aria-label": "Find an organization", value: ORGUI.q, on: { input: e => { ORGUI.q = e.target.value; ORGUI.lim = 30; paint(); } } }), filt, add), head, list,
    h("p", { class: "hint" }, `Up to ${max} organizations of your own. A hidden or removed organization’s name is not deleted from stories that mention it.`));
}

function renderSettings(main) {
  const cur = D.S.settings.approval, srcSet = new Set(cur.sources), kindSet = new Set(cur.kinds);
  const allNames = [...new Set([...D.srcCfg.map(s => s.name), ...D.feed.map(i => i.s), ...D.pending.map(i => i.s), ...cur.sources].filter(Boolean))].sort((a, b) => a.localeCompare(b));
  let mode = cur.mode;
  const custom = h("div", { id: "custom" });
  const paint = () => {
    clearNode(custom); custom.hidden = mode !== "custom"; if (mode !== "custom") return;
    const extra = h("input", { type: "text", placeholder: "Add a source name that is not listed", "aria-label": "Add a source name", maxlength: "80" });
    const list = h("div", { class: "srcs" });
    const addBox = n => list.append(h("label", { class: "chk" }, h("input", { type: "checkbox", checked: srcSet.has(n), on: { change: e => e.target.checked ? srcSet.add(n) : srcSet.delete(n) } }), n));
    allNames.forEach(addBox);
    custom.append(h("p", null, "Sources whose new stories wait:"), list, h("div", { class: "bar" }, extra, h("button", { class: "btn", type: "button", on: { click: () => { const n = extra.value.trim(); if (n && !allNames.includes(n)) { allNames.push(n); srcSet.add(n); addBox(n); } extra.value = ""; } } }, "Add")),
      h("p", null, "Sections whose new stories wait:"), h("div", { class: "checks" }, Object.entries(D.tax.kinds).map(([k, l]) => h("label", { class: "chk" }, h("input", { type: "checkbox", checked: kindSet.has(k), on: { change: e => e.target.checked ? kindSet.add(k) : kindSet.delete(k) } }), l))));
  };
  const opt = (v, t, d) => h("label", { class: "opt" }, h("input", { type: "radio", name: "mode", value: v, checked: mode === v, on: { change: () => { mode = v; paint(); } } }), h("span", null, h("b", null, t), d));
  const save = h("button", { class: "btn pri", type: "button", on: { click: async () => { if (mode === "custom" && !srcSet.size && !kindSet.size) { toast("Choose at least one source or section, or pick another option.", { bad: true }); return; } await act("settings", { approval: { mode, sources: [...srcSet], kinds: [...kindSet] } }); } } }, "Save settings");
  main.append(h("div", { class: "card" }, h("h2", null, "Approval"), h("p", null, "Choose which new stories wait in “Waiting for approval” until you approve them. Stories already on the site stay where they are."),
    opt("off", "Nothing waits", " New stories go live as soon as they are collected. You can still edit or remove anything."),
    opt("all", "Everything waits", " Every new story waits for you to approve it."),
    opt("custom", "Only some sources or sections wait", " New stories from the sources and sections you pick wait; the rest go live."),
    custom, h("div", null, save)),
    namesCard(), orgsCard(), customCard("topic"), customCard("community"), customCard("kind"), hubsCard(), eventsCard(), calendarsCard(), sourcesCard(), blockedCard(), breakingCard(), featuredCard(),
    h("div", { class: "card" }, h("h2", null, "How changes reach the site"), h("p", null, `Every change is saved to the private repository ${CFG.dataRepo} (the file admin.json), which is not published. It shows up on the site after the next update, usually two to three minutes after you save. “Update the site now” starts one straight away. Items you delete stay in the Trash for 180 days.`),
      h("p", null, `Sign-ins last ${CFG.hours} hours. ${CFG.kv ? "Wrong-password lockouts and sign-outs are remembered across servers." : "No KV store is attached, so lockouts and sign-outs are only remembered by one server at a time. See the setup guide to add one."}`)));
  paint();
}

