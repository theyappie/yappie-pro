// ---------------------------------------------------------------- bulk actions
function renderBulk() {
  const w = $("#bulkwrap"); clearNode(w);
  const ids = [...sel]; if (!ids.length || TAB === "settings" || TAB === "activity") return;
  const b = (label, fn, cls = "") => h("button", { class: "btn " + cls, type: "button", on: { click: fn } }, label);
  const rowsSel = ids.map(id => D.rows.get(id)).filter(Boolean), allKept = rowsSel.length && rowsSel.every(r => r.kept);
  const allFeat = ids.length > 0 && ids.every(id => D.S.featured[id]), allBrk = ids.length > 0 && ids.every(id => brkOf(id));
  w.append(h("div", { class: "bulk", role: "region", "aria-label": "Actions for selected items" }, h("b", null, `${plural(ids.length, "item")} selected`),
    TAB === "trash" ? [b("Restore", async () => { await doRestore(ids); sel.clear(); render(); }, "pri")] : [
      TAB === "waiting" ? b("Approve", async () => { await doApprove(ids); sel.clear(); render(); }, "pri") : b("Move to waiting", async () => { await doHold(ids); sel.clear(); render(); }),
      b("Retag…", () => openRetag(ids)),
      allKept ? b("Stop keeping", () => doUnpin(ids)) : b("Keep permanently", () => doPin(ids)),
      allFeat ? b("Unfeature", () => doUnfeature(ids)) : b("Feature", () => doFeature(ids)),
      allBrk ? b("End breaking", () => doEndBreaking(ids)) : b("Breaking…", () => openBreaking(ids)),
      b("Delete", () => doDelete(ids), "dng")],
    b("Clear", () => { sel.clear(); render(); })));
}
function openRetag(ids) {
  const rows = ids.map(id => D.rows.get(id)).filter(Boolean), cmBox = new Set(), stBox = new Set();
  const kindSel = h("select", null, h("option", { value: "" }, "Leave as is"), Object.entries(D.tax.kinds).map(([k, l]) => h("option", { value: k }, l)));
  const topicSel = h("select", null, h("option", { value: "" }, "Leave as is"), D.tax.topics.map(t => h("option", { value: t.k }, t.label)));
  const txSel = h("select", { "aria-label": "Also file under" }, h("option", { value: "" }, "Leave as is"), D.tax.topics.map(t => h("option", { value: t.k }, "Add " + t.label)), h("option", { value: "__clear" }, "Remove all extra topics"));
  const rlSel = h("select", { "aria-label": "Policy relevancy" }, h("option", { value: "" }, "Leave as is"), Object.entries(RLAB).map(([v, l]) => h("option", { value: v }, l)));
  const rtSel = h("select", { "aria-label": "Research type" }, [["", "Leave as is"], ["auto", "Automatic"], ["report", rtLabels().report], ["poll", rtLabels().poll], ["data", rtLabels().data], ["none", "Not on the Research page"]].map(([v, l]) => h("option", { value: v }, l)));
  const mode = name => h("select", { "aria-label": name }, [["", "Leave as is"], ["add", "Add these"], ["set", "Replace with these"], ["clear", "Remove all"]].map(([v, l]) => h("option", { value: v }, l)));
  const cmMode = mode("Communities"), stMode = mode("States");
  const checks = (list, set) => list.map(([v, l]) => h("label", { class: "chk" }, h("input", { type: "checkbox", on: { change: e => e.target.checked ? set.add(v) : set.delete(v) } }), l));
  const err = h("div", { class: "err", role: "alert" });
  const body = [h("p", null, `Change the tags on ${plural(rows.length, "item")}. Only the fields you change are touched.`),
    h("div", { class: "two" }, h("div", { class: "fl" }, h("label", null, "Section"), kindSel), h("div", { class: "fl" }, h("label", null, "Main topic"), topicSel)),
    h("div", { class: "fl" }, h("label", null, "Also file under (extra topics)"), txSel, h("div", { class: "hint" }, "A story can have one main topic and up to " + CORE.MAX_EXTRA_TOPICS + " more. It shows under each of them on the site.")),
    h("div", { class: "two" }, h("div", { class: "fl" }, h("label", null, "Policy relevancy"), rlSel, h("div", { class: "hint" }, "Policy items only.")), h("div", { class: "fl" }, h("label", null, "Research page type"), rtSel, h("div", { class: "hint" }, "Everything except Policy items."))),
    h("fieldset", null, h("legend", null, "Communities"), cmMode, h("div", { class: "checks" }, checks(D.tax.communities.map(c => [c.k, c.label]), cmBox))),
    h("fieldset", null, h("legend", null, "States"), stMode, h("div", { class: "stlist" }, checks(D.tax.states.map(s => [s[0], s[1]]), stBox))), err];
  const go = h("button", { class: "btn pri", type: "button", on: { click: async () => {
    const edits = [];
    for (const r of rows) {
      const it = r.item, patch = {}, orig = {};
      const setF = (f, v, same) => { if (!same) { patch[f] = v; orig[f] = it[f] ?? null; } };
      if (kindSel.value) setF("k", kindSel.value, it.k === kindSel.value);
      if (topicSel.value) setF("t", topicSel.value, it.t === topicSel.value);
      { // extra topics: add one, or clear them; the main topic is never repeated among them
        const main = topicSel.value || it.t, cur = (it.tx || []).filter(k => k !== main);
        let nv = null;
        if (txSel.value === "__clear") nv = []; else if (txSel.value) nv = txSel.value === main ? cur : [...new Set([...cur, txSel.value])]; else if (topicSel.value && (it.tx || []).includes(topicSel.value)) nv = cur;
        if (nv) { if (nv.length > CORE.MAX_EXTRA_TOPICS) { err.textContent = `“${it.h.slice(0, 60)}” would have more than ${CORE.MAX_EXTRA_TOPICS} extra topics. Remove some first.`; return; } setF("tx", nv, sameSet(it.tx || [], nv)); }
      }
      const kNew = kindSel.value || it.k;
      if (rlSel.value && isPol(kNew)) setF("rl", rlSel.value, it.rl === rlSel.value);
      if (rtSel.value && !isPol(kNew) && !(rtSel.value === "none" && kNew === "research")) { const v = rtSel.value === "auto" ? null : rtSel.value; setF("rt", v, (it.rt || null) === v); }
      for (const [m, set, f] of [[cmMode, cmBox, "cm"], [stMode, stBox, "st"]]) {
        const cur = it[f] || [], pick = [...set]; let nv = null;
        if (m.value === "add") nv = [...new Set([...cur, ...pick])]; else if (m.value === "set") nv = pick; else if (m.value === "clear") nv = []; else continue;
        setF(f, nv, sameSet(cur, nv));
      }
      if (Object.keys(patch).length) edits.push({ id: r.id, patch, orig });
    }
    if (!edits.length) { err.textContent = "Nothing would change. Pick a new section, topic, extra topic, policy relevancy, research type, community or state."; return; }
    go.disabled = true; const res = await act("editMany", { edits }); go.disabled = false; if (res) { dlg.close(); sel.clear(); render(); }
  } } }, "Apply to " + plural(rows.length, "item"));
  openDialog("Retag items", body, [h("button", { class: "btn", type: "button", on: { click: () => dlg.close() } }, "Cancel"), go]);
}

