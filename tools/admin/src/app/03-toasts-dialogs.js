// ---------------------------------------------------------------- toasts, dialogs
function toast(msg, o = {}) {
  const t = h("div", { class: "t" + (o.bad ? " bad" : "") }, h("span", null, msg));
  if (o.undo) t.append(h("button", { type: "button", on: { click: () => { t.remove(); o.undo(); } } }, "Undo"));
  clearNode($("#toast")); $("#toast").append(t); setTimeout(() => t.remove(), o.bad || o.undo ? 9000 : 4500); // one message at a time: an Undo always belongs to the last change
}
const dlg = $("#dlg");
function openDialog(title, body, foot, { onClose } = {}) {
  clearNode(dlg);
  dlg.append(h("div", { class: "dh" }, h("h2", { id: "dlgTitle" }, title), h("button", { class: "btn lnk", type: "button", "aria-label": "Close", on: { click: () => dlg.close() } }, "✕")), h("div", { class: "db" }, body), h("div", { class: "df" }, foot));
  dlg.onclose = () => { dlg.onclose = null; onClose && onClose(); };
  if (!dlg.open) dlg.showModal();
}
function confirmBox(title, text, ok, danger) {
  return new Promise(res => {
    let done = false;
    const fin = v => { if (!done) { done = true; res(v); } };
    openDialog(title, h("p", null, text), [h("button", { class: "btn", type: "button", on: { click: () => dlg.close() } }, "Cancel"), h("button", { class: "btn " + (danger ? "dng" : "pri"), type: "button", on: { click: () => { fin(true); dlg.close(); } } }, ok)], { onClose: () => fin(false) });
  });
}

