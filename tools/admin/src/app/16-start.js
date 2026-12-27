// ---------------------------------------------------------------- start
$("#site").href = CFG.site;
$("#publish").addEventListener("click", async e => { e.target.disabled = true; try { await api("/api/publish", {}); toast("The site update has started."); pollSoon(); } catch (er) { toast(er.message, { bad: true }); } e.target.disabled = false; });
$("#logout").addEventListener("click", async () => { try { await api("/api/logout", {}); } catch { /* leaving anyway */ } sessionEnded(); });
$("#logoutAll").addEventListener("click", async () => { if (!(await confirmBox("Log out on every device?", "Every browser signed in to this admin, including this one, will have to log in again.", "Log out everywhere", true))) return; try { await api("/api/logout-all", {}); } catch { /* leaving anyway */ } sessionEnded(); });
addEventListener("hashchange", () => { const t = location.hash.slice(1); if (["live", "waiting", "trash", "activity", "settings"].includes(t) && t !== TAB) { TAB = t; sel.clear(); render(); } });
{ const t = location.hash.slice(1); if (["live", "waiting", "trash", "activity", "settings"].includes(t)) TAB = t; }
document.addEventListener("click", e => { const m = $("#acct"); if (m.open && !m.contains(e.target)) m.open = false; });
(async () => {
  try { await loadAll(); render(); }
  catch (e) { const b = $("#banner"); b.hidden = false; b.textContent = e.message; clearNode($("#main")); $("#main").append(h("div", { class: "empty" }, "The data could not be loaded. ", h("button", { class: "btn", type: "button", on: { click: () => location.reload() } }, "Try again"))); }
  pollRuns();
})();
})();
