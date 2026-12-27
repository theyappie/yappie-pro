// ---------------------------------------------------------------- the editor (edit and add)
async function openEditor(row) {
  const isNew = !row, S = D.S, id = row?.id;
  const newsKinds = [...CORE.newsKindKeys(S.settings)], defKind = newsKinds.includes("community") ? "community" : newsKinds[0] || "news";
  const it = row ? row.item : { d: new Date().toISOString(), s: "", h: "", m: "", u: "", k: defKind, t: D.tax.default, cm: [], st: [] };
  const col = row ? S.orig[id] || {} : {};
  let art0 = { by: "", img: "", byu: "", body: "" };
  if (!isNew && it.v === 1) {
    try { const base = row.raw.art || (row.where === "live" ? await api("/api/article/" + id) : {}); art0 = { ...art0, ...base, ...(S.article[id] || {}) }; }
    catch (e) { toast("The story text could not be loaded: " + e.message, { bad: true }); return; }
  }
  const hint = f => f in col && col[f] != null && col[f] !== "" ? h("div", { class: "coll" }, "Collected: " + (Array.isArray(col[f]) && f !== "tx" ? col[f].join(", ") : f === "d" ? fmt(col[f]) : f === "k" ? kindLabel(col[f]) : f === "tx" ? col[f].map(topicLabel).join(", ") : f === "t" ? topicLabel(col[f]) : f === "rl" ? RLAB[col[f]] || col[f] : f === "rt" ? (col[f] === "none" ? "Not on the Research page" : rtLabels()[col[f]] || col[f]) : col[f])) : null;
  const inp = (f, label, o = {}, extra) => { const el = h(o.area ? "textarea" : "input", { type: o.area ? undefined : o.type || "text", id: "f-" + f, value: o.value ?? it[f] ?? "", rows: o.area ? 3 : undefined, maxlength: o.max, required: o.req, placeholder: o.ph, list: undefined }); if (o.list) el.setAttribute("list", o.list); return [el, h("div", { class: "fl" }, h("label", { for: "f-" + f }, label), el, o.hint && h("div", { class: "hint" }, o.hint), hint(f), extra)]; };
  const [hEl, hRow] = inp("h", "Headline", { req: true, max: 300 });
  const [mEl, mRow] = inp("m", "Summary (optional)", { area: true, max: 700, hint: "Shown under the headline in lists." });
  const [sEl, sRow] = inp("s", "Source name", { req: true, max: 80, list: "srcnames" });
  const [uEl, uRow] = inp("u", "Link", { req: true, type: "url", max: 1000, ph: "https://", hint: "Where “Read at source” goes." });
  const [dEl, dRow] = inp("d", "Date", { type: "datetime-local", value: toLocal(it.d) });
  const kEl = h("select", { id: "f-k" }, Object.entries(D.tax.kinds).map(([k, l]) => h("option", { value: k }, l))); kEl.value = it.k || defKind; if (kEl.value !== (it.k || defKind)) kEl.value = defKind; // a section the owner has since removed: the usual one instead
  const tEl = h("select", { id: "f-t" }, D.tax.topics.map(t => h("option", { value: t.k }, t.label))); tEl.value = it.t || D.tax.default; if (tEl.value !== (it.t || D.tax.default)) tEl.value = D.tax.default; // a topic the owner has since removed: the catch-all instead
  // Policy items: how closely the item concerns AAPIs. Everything else: what kind of research it is on the Research page (automatic = decided from the headline and summary, as on the public site).
  const rlEl = h("select", { id: "f-rl" }, !RLAB[it.rl] && h("option", { value: "" }, "Not set"), Object.entries(RLAB).map(([v, l]) => h("option", { value: v }, l))); rlEl.value = RLAB[it.rl] ? it.rl : "";
  const rtEl = h("select", { id: "f-rt" });
  const fillRt = () => {
    const keep = rtEl.value, auto = autoRes({ ...it, k: kEl.value, rt: undefined }), RT = rtLabels();
    clearNode(rtEl); rtEl.append(h("option", { value: "" }, "Automatic (" + (auto ? RT[auto] : "not on the Research page") + ")"), h("option", { value: "report" }, RT.report), h("option", { value: "poll" }, RT.poll), h("option", { value: "data" }, RT.data), kEl.value !== "research" && h("option", { value: "none" }, "Not on the Research page"));
    rtEl.value = [...rtEl.options].some(o => o.value === keep) ? keep : "";
  };
  rtEl.value = it.rt || ""; { const keepRt = it.rt || ""; fillRt(); rtEl.value = [...rtEl.options].some(o => o.value === keepRt) ? keepRt : ""; }
  const rlRow = h("div", { class: "fl" }, h("label", { for: "f-rl" }, "Policy relevancy"), rlEl, h("div", { class: "hint" }, "Whether this item “Impacts AAPIs” or is a “Related issue” on the Policy page."), hint("rl"));
  const rtRow = h("div", { class: "fl" }, h("label", { for: "f-rt" }, "Research page type"), rtEl, h("div", { class: "hint" }, "Report, Survey or Data on the Research page. Automatic reads the headline and summary."), hint("rt"));
  const showKindFields = () => { const pol = isPol(kEl.value); rlRow.hidden = !pol; rtRow.hidden = pol; if (!pol) fillRt(); };
  kEl.addEventListener("change", showKindFields); showKindFields();
  const cmSet = new Set((it.cm || []).filter(c => D.tax.communities.some(x => x.k === c))), stSet = new Set(it.st || []);
  // extra topics: a story has one main topic and may be filed under more (it then shows under each on the site)
  const txSet = new Set((it.tx || []).filter(k => k !== tEl.value && D.tax.topics.some(x => x.k === k))), txBox = h("div", { class: "checks" }), txErr = h("div", { class: "hint" });
  const paintTx = () => {
    clearNode(txBox); txSet.delete(tEl.value);
    for (const t of D.tax.topics) if (t.k !== tEl.value) txBox.append(h("label", { class: "chk" }, h("input", { type: "checkbox", checked: txSet.has(t.k), on: { change: e => { if (e.target.checked && txSet.size >= CORE.MAX_EXTRA_TOPICS) { e.target.checked = false; txErr.textContent = `At most ${CORE.MAX_EXTRA_TOPICS} extra topics.`; return; } txErr.textContent = ""; e.target.checked ? txSet.add(t.k) : txSet.delete(t.k); } } }), t.label));
  };
  tEl.addEventListener("change", paintTx); paintTx();
  const cmChecks = D.tax.communities.map(c => h("label", { class: "chk" }, h("input", { type: "checkbox", checked: cmSet.has(c.k), on: { change: e => e.target.checked ? cmSet.add(c.k) : cmSet.delete(c.k) } }), c.label));
  const stFilter = h("input", { type: "search", placeholder: "Find a state", "aria-label": "Find a state", on: { input: e => { const q = e.target.value.trim().toLowerCase(); for (const l of stList.children) l.hidden = !!q && !l.textContent.toLowerCase().includes(q); } } });
  const stList = h("div", { class: "stlist" }, D.tax.states.map(s => h("label", { class: "chk" }, h("input", { type: "checkbox", checked: stSet.has(s[0]), on: { change: e => e.target.checked ? stSet.add(s[0]) : stSet.delete(s[0]) } }), s[1])));
  const names = [...new Set([...D.srcCfg.map(s => s.name), ...D.feed.map(i => i.s), ...D.pending.map(i => i.s)].filter(Boolean))].sort();
  const dl = h("datalist", { id: "srcnames" }, names.map(n => h("option", { value: n })));

  // story text
  const withArt = h("input", { type: "checkbox", id: "f-art", checked: it.v === 1 });
  const byEl = h("input", { id: "f-by", value: art0.by, maxlength: "120" }), byuEl = h("input", { id: "f-byu", type: "url", value: art0.byu || "", placeholder: "https://" }), imgEl = h("input", { id: "f-img", type: "url", value: art0.img || "", placeholder: "https://" });
  const bodyEl = h("textarea", { class: "body", id: "f-body", value: art0.body || "", spellcheck: "true" });
  const pv = h("iframe", { class: "pv", title: "Preview of the story text", sandbox: "", hidden: true });
  const wrap = (a, z) => () => { const s = bodyEl.selectionStart, e = bodyEl.selectionEnd, v = bodyEl.value; bodyEl.value = v.slice(0, s) + a + v.slice(s, e) + z + v.slice(e); bodyEl.focus(); bodyEl.setSelectionRange(s + a.length, e + a.length); };
  const tool = (l, a, z) => h("button", { type: "button", on: { click: wrap(a, z) } }, l);
  const artBox = h("fieldset", { hidden: !withArt.checked }, h("legend", null, "Story text"),
    h("div", { class: "two" }, h("div", { class: "fl" }, h("label", { for: "f-by" }, "Author"), byEl), h("div", { class: "fl" }, h("label", { for: "f-byu" }, "Author page link (optional)"), byuEl)),
    h("div", { class: "fl" }, h("label", { for: "f-img" }, "Main picture link (optional)"), imgEl),
    h("div", { class: "fl" }, h("div", { class: "lb" }, "Text"),
      h("div", { class: "tb" }, tool("Bold", "<strong>", "</strong>"), tool("Italic", "<em>", "</em>"), tool("Link", '<a href="https://">', "</a>"), tool("Heading", "<h2>", "</h2>"), tool("Quote", "<blockquote>", "</blockquote>"), tool("List", "<ul>\n<li>", "</li>\n</ul>"), tool("Paragraph", "<p>", "</p>"),
        h("button", { type: "button", on: { click: () => { const on = pv.hidden; pv.hidden = !on; bodyEl.hidden = on; if (on) pv.srcdoc = `<!doctype html><meta charset="utf-8"><style nonce="${NONCE}">body{font:var(--t-c)/1.6 Georgia,serif;margin:var(--s4);color:#111}img{max-width:100%;height:auto}a{color:#0a67f1}</style>${CORE.sanitizeHtml(bodyEl.value)}`; } } }, "Preview on / off")),
      bodyEl, pv, h("div", { class: "hint" }, "Plain HTML. Scripts, styles and unknown tags are removed (the preview shows the cleaned text).")));
  withArt.addEventListener("change", () => { artBox.hidden = !withArt.checked; });
  const keepEl = h("input", { type: "checkbox", id: "f-keep", checked: isNew });
  const featEl = h("input", { type: "checkbox", id: "f-feat" }), brkEl = h("input", { type: "checkbox", id: "f-brk" });
  const bLab = h("select", { id: "f-blabel", "aria-label": "Label" }, Object.entries(CORE.BREAKING_LABELS).map(([k, l]) => h("option", { value: k }, l))), bHrs = h("select", { id: "f-bhours", "aria-label": "Stays red for" }, CORE.BREAKING_HOURS.map(n => h("option", { value: String(n) }, hoursText(n))));
  const bBox = h("div", { class: "bkbox", hidden: true }, h("div", { class: "fl" }, h("label", { for: "f-blabel" }, "Label"), bLab), h("div", { class: "fl" }, h("label", { for: "f-bhours" }, "Stays red for"), bHrs));
  brkEl.addEventListener("change", () => { bBox.hidden = !brkEl.checked; });
  const err = h("div", { class: "err", role: "alert" });

  const body = [hRow, mRow, h("div", { class: "two" }, sRow, uRow), h("div", { class: "two" }, dRow, h("div", { class: "fl" }, h("label", { for: "f-k" }, "Section"), kEl, hint("k"))), h("div", { class: "fl" }, h("label", { for: "f-t" }, "Main topic"), tEl, hint("t")),
    h("fieldset", null, h("legend", null, "Also filed under (optional)"), h("div", { class: "hint" }, `Extra topics, up to ${CORE.MAX_EXTRA_TOPICS}. The story shows under its main topic and each of these. For example Immigration and Education.`), txBox, txErr, hint("tx")), rlRow, rtRow,
    h("fieldset", null, h("legend", null, "Communities"), h("div", { class: "checks" }, cmChecks)), h("fieldset", null, h("legend", null, "States"), stFilter, stList),
    (isNew || it.v === 1) && h("label", { class: "chk" }, withArt, isNew ? "I am writing the story text here (it opens inside The Yappie Pro)" : "Story text is kept on this site"),
    (isNew || it.v === 1) && artBox,
    isNew && h("label", { class: "chk" }, keepEl, "Keep this item permanently (otherwise it ages out like other items)"),
    isNew && h("label", { class: "chk" }, featEl, "Feature it: show it first on its page with a “Featured” label"),
    isNew && h("label", { class: "chk" }, brkEl, "Mark it as breaking news: red, with a flashing label, first on its page for a while"), isNew && bBox, dl, err];

  const collect = () => {
    const out = { h: hEl.value.trim(), m: mEl.value.trim(), s: sEl.value.trim(), u: uEl.value.trim(), k: kEl.value, t: tEl.value, tx: [...txSet], cm: [...cmSet], st: [...stSet] };
    if (isPol(out.k)) { if (rlEl.value) out.rl = rlEl.value; } else if (rtEl.value) out.rt = rtEl.value;
    const dv = dEl.value; out.d = dv && dv !== toLocal(it.d) ? new Date(dv).toISOString() : it.d;
    return out;
  };
  const artNow = () => ({ by: byEl.value.trim(), byu: byuEl.value.trim(), img: imgEl.value.trim(), body: bodyEl.value });
  const save = async approve => {
    err.textContent = "";
    const v = collect();
    for (const [el, msg] of [[hEl, "Enter a headline."], [sEl, "Enter the source name."], [uEl, "Enter the link (starting with https://)."]]) if (!el.value.trim()) { err.textContent = msg; el.focus(); return; }
    let res;
    if (isNew) {
      const args = { item: v, pin: keepEl.checked }; if (withArt.checked) args.article = artNow();
      if (featEl.checked) args.feature = true;
      if (brkEl.checked) args.breaking = { hours: Number(bHrs.value), label: bLab.value };
      res = await act("add", args, { quiet: false });
    } else {
      const patch = {}, orig = {};
      for (const f of ["h", "m", "s", "u", "k", "t", "d"]) { const a = v[f] ?? "", b = it[f] ?? ""; if (a !== b) { patch[f] = v[f]; orig[f] = it[f] ?? null; } }
      for (const f of ["tx", "cm", "st"]) if (!sameSet(v[f], f === "tx" ? (it.tx || []).filter(k => k !== it.t) : it[f])) { patch[f] = v[f]; orig[f] = it[f] ?? null; }
      if (isPol(v.k)) { if (v.rl && v.rl !== (it.rl || "")) { patch.rl = v.rl; orig.rl = it.rl ?? null; } }
      else if ((v.rt || "") !== (it.rt || "")) { patch.rt = v.rt || null; orig.rt = it.rt ?? null; }
      const a1 = artNow(), article = {}; if (it.v === 1) for (const f of ["by", "byu", "img", "body"]) if (a1[f] !== (art0[f] || "")) article[f] = a1[f];
      if (!Object.keys(patch).length && !Object.keys(article).length) { dlg.close(); if (approve) doApprove([id]); else toast("No changes to save."); return; }
      const args = { id, orig }; if (Object.keys(patch).length) args.patch = patch; if (Object.keys(article).length) args.article = article;
      res = await act("edit", args);
      if (res && approve) await doApprove([id]);
    }
    if (res) dlg.close(); else err.textContent = "The change was not saved. See the message at the bottom of the page.";
  };
  const foot = [];
  if (!isNew) {
    foot.push(h("button", { class: "btn dng sp", type: "button", on: { click: () => closeThen(() => doDelete([id])) } }, "Delete…"));
    if (S.orig[id] && Object.keys(S.orig[id]).length) foot.push(h("button", { class: "btn", type: "button", on: { click: async () => { if (await act("revert", { id })) dlg.close(); } } }, "Revert to collected"));
  }
  foot.push(h("button", { class: "btn", type: "button", on: { click: () => dlg.close() } }, "Cancel"));
  if (row && row.target === "pending") foot.push(h("button", { class: "btn", type: "button", on: { click: () => save(true) } }, "Save and approve"));
  foot.push(h("button", { class: "btn pri", type: "button", on: { click: () => save(false) } }, isNew ? "Add item" : "Save"));
  openDialog(isNew ? "Add an item" : "Edit item", body, foot);
  hEl.focus();
}

