// ---------------------------------------------------------------- shared pieces for the Names and Organizations cards
const clientX = () => ({ states: new Set(D.tax.states.map(s => s[0])), communities: new Set(D.tax.communities.map(c => c.k)), topics: new Set(D.tax.topics.map(t => t.k)) });
// a short list of choices with a filter box, for a form: states, communities, issues
function checkList(options, selected, aria) {
  const sel = new Set(selected), box = h("div", { class: "chkbox", role: "group", "aria-label": aria }), q = h("input", { type: "search", placeholder: "Filter the list", "aria-label": "Filter: " + aria, maxlength: "40" });
  const paint = () => {
    clearNode(box); const needle = q.value.trim().toLowerCase();
    for (const [k, l] of options) if (!needle || l.toLowerCase().includes(needle) || sel.has(k)) box.append(h("label", { class: "chk" }, h("input", { type: "checkbox", checked: sel.has(k), "aria-label": l, on: { change: e => { e.target.checked ? sel.add(k) : sel.delete(k); } } }), l));
  };
  q.addEventListener("input", paint); paint();
  return { el: h("div", { class: "cklist" }, q, box), get: () => options.map(o => o[0]).filter(k => sel.has(k)) };
}
const field = (label, el, hint) => h("div", { class: "fl" }, h("div", { class: "lb" }, label), el, hint && h("div", { class: "hint" }, hint));
const txt = (value, o = {}) => h(o.area ? "textarea" : "input", { type: o.area ? undefined : o.type || "text", value: value ?? "", rows: o.area ? o.rows || 3 : undefined, maxlength: o.max ? String(o.max) : undefined, placeholder: o.ph, list: o.list, "aria-label": o.aria, autocomplete: "off" });

