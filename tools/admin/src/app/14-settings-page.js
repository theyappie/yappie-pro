// ---------------------------------------------------------------- the Settings page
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
    namesCard(), customCard("topic"), customCard("community"), customCard("kind"), hubsCard(), sourcesCard(), blockedCard(), breakingCard(), featuredCard(),
    h("div", { class: "card" }, h("h2", null, "How changes reach the site"), h("p", null, `Every change is saved to the private repository ${CFG.dataRepo} (the file admin.json), which is not published. It shows up on the site after the next update, usually two to three minutes after you save. “Update the site now” starts one straight away. Items you delete stay in the Trash for 180 days.`),
      h("p", null, `Sign-ins last ${CFG.hours} hours. ${CFG.kv ? "Wrong-password lockouts and sign-outs are remembered across servers." : "No KV store is attached, so lockouts and sign-outs are only remembered by one server at a time. See the setup guide to add one."}`)));
  paint();
}

