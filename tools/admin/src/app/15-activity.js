// ---------------------------------------------------------------- activity
async function renderActivity(main) {
  const card = h("div", { class: "card" }, h("h2", null, "Recent changes"), h("p", null, "Everything saved from this dashboard, newest first. The full history is in the repository on GitHub."));
  const list = h("ul", { class: "log" }, h("li", null, "Loading…")); card.append(list); main.append(card);
  try {
    const j = await api("/api/raw/commits"), items = (Array.isArray(j) ? j : []).filter(c => /^admin:/.test(c.commit?.message || ""));
    clearNode(list);
    if (!items.length) list.append(h("li", null, "Nothing has been changed from the dashboard yet."));
    for (const c of items) { const msg = c.commit.message.split("\n"); list.append(h("li", null, h("time", { datetime: c.commit.author.date }, fmt(c.commit.author.date)), h("span", null, msg[0].replace(/^admin:\s*/, ""), msg[2] ? h("span", { class: "coll" }, " · " + msg[2].slice(0, 90)) : null), c.html_url && h("a", { href: c.html_url, target: "_blank", rel: "noopener noreferrer" }, "View on GitHub"))); }
  } catch (e) { clearNode(list); list.append(h("li", { class: "err" }, e.message)); }
}

