// ---------------------------------------------------------------- saving
async function act(op, args, { undo, quiet } = {}) {
  if (busy) return null;
  busy = true; setStatus();
  try {
    const r = await api("/api/op", { op, args });
    const y = scrollY; D.S = CORE.normalizeState(r.state); rebuild(); render(); if (TAB === "settings") scrollTo(0, y);
    if (!quiet) toast(r.summary, undo ? { undo: () => undo(r) } : {});
    pollSoon(); return r;
  } catch (e) { toast(e.message, { bad: true }); return null; }
  finally { busy = false; setStatus(); }
}
const snapshots = ids => Object.fromEntries(ids.map(id => [id, D.rows.get(id)?.item]).filter(([, v]) => v));
const doApprove = (ids, undoing) => act("approve", { ids }, undoing ? {} : { undo: () => doHold(ids, true) });
const doHold = (ids, undoing) => act("unpublish", { ids }, undoing ? {} : { undo: () => doApprove(ids, true) });
const doPin = (ids, undoing) => act("pin", { ids }, undoing ? {} : { undo: () => doUnpin(ids, true) });
const doUnpin = (ids, undoing) => act("unpin", { ids }, undoing ? {} : { undo: () => doPin(ids, true) });
const doFeature = (ids, undoing) => act("feature", { ids }, undoing ? {} : { undo: () => doUnfeature(ids, true) });
const doUnfeature = (ids, undoing) => act("unfeature", { ids }, undoing ? {} : { undo: () => doFeature(ids, true) });
const doEndBreaking = ids => { const was = ids.map(id => [id, brkOf(id)]).filter(([, b]) => b); return act("unbreaking", { ids }, { undo: () => was.length ? Promise.all(was.map(([id, b]) => act("breaking", { ids: [id], hours: b.hours, label: b.label }, { quiet: true }))) : null }); };
// asks which label and how long, then marks the items; ids may include items that are already marked (the time then starts again)
function openBreaking(ids, then) {
  const labels = CORE.BREAKING_LABELS, lab = h("select", { id: "bk-label" }, Object.entries(labels).map(([k, l]) => h("option", { value: k }, l)));
  const hrs = h("select", { id: "bk-hours" }, CORE.BREAKING_HOURS.map(n => h("option", { value: String(n) }, hoursText(n))));
  const note = h("p", { class: "hint", "aria-live": "polite" });
  const upd = () => { note.textContent = `After the next site update (a few minutes), ${ids.length === 1 ? "this item is" : "these items are"} shown first on ${ids.length === 1 ? "its page" : "their pages"} in red with a flashing “${labels[lab.value]}” label, counted from now until about ${fmt(new Date(Date.now() + Number(hrs.value) * 36e5).toISOString())}. Then ${ids.length === 1 ? "it goes" : "they go"} back to looking like any other item.`; };
  lab.addEventListener("change", upd); hrs.addEventListener("change", upd); upd();
  const go = h("button", { class: "btn pri", type: "button", on: { click: async () => { const r = await act("breaking", { ids, hours: Number(hrs.value), label: lab.value }, { undo: () => act("unbreaking", { ids }) }); if (r) { dlg.close(); then && then(); } } } }, "Mark it");
  openDialog(`Mark ${plural(ids.length, "item")} as breaking news`, [h("div", { class: "two" }, h("div", { class: "fl" }, h("label", { for: "bk-label" }, "Label"), lab), h("div", { class: "fl" }, h("label", { for: "bk-hours" }, "Stays red for"), hrs)), note,
    h("p", { class: "hint" }, "The shortest time is 2 hours, so a story is on the page for at least an hour even after the few minutes the site needs to update. You can end it earlier from Settings, Breaking news.")],
    [h("button", { class: "btn", type: "button", on: { click: () => dlg.close() } }, "Cancel"), go]);
  lab.focus();
}
// closes the open dialog first, so a second dialog opened right after does not receive the first one's "close" event
const closeThen = fn => { if (!dlg.open) return fn(); dlg.addEventListener("close", () => setTimeout(fn, 0), { once: true }); dlg.close(); };
async function doDelete(ids) {
  const ok = await confirmBox(`Delete ${plural(ids.length, "item")}?`, "They are taken off the site and will not be collected again. They stay in the Trash for 180 days, where you can restore them.", "Delete", true);
  if (!ok) return;
  await act("delete", { ids, items: snapshots(ids) }, { undo: () => act("restore", { ids }) });
  sel.clear(); render();
}
const doRestore = ids => act("restore", { ids }, { undo: () => act("delete", { ids, items: Object.fromEntries(ids.map(id => [id, D.S.added.find(x => x.id === id)]).filter(([, v]) => v)) }) });

