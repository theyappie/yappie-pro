// ---------------------------------------------------------------- status
let runs = null, lastRunKey = "", pollTimer = 0;
async function pollRuns() {
  clearTimeout(pollTimer);
  try {
    const j = await api("/api/raw/runs"), r = (j.workflow_runs || [])[0];
    runs = r ? { id: r.id, status: r.status, conclusion: r.conclusion, at: r.updated_at || r.created_at, url: r.html_url } : null;
    const key = runs ? `${runs.id}:${runs.status}` : "";
    if (lastRunKey && key !== lastRunKey && runs && runs.status === "completed") { try { await loadAll(); render(); } catch { /* shown on next poll */ } }
    lastRunKey = key;
  } catch (e) { runs = { error: e.message }; }
  setStatus();
  const active = runs && (runs.status === "in_progress" || runs.status === "queued" || runs.status === "waiting" || runs.status === "pending");
  pollTimer = setTimeout(pollRuns, active || dirtyCount() ? 12000 : 60000);
}
const pollSoon = () => { clearTimeout(pollTimer); pollTimer = setTimeout(pollRuns, 9000); };
function setStatus() {
  const el = $("#status"), n = dirtyCount();
  let cls = "", text = "Checking…";
  if (busy) { cls = "run"; text = "Saving…"; }
  else if (runs?.error) { cls = "bad"; text = "Cannot check updates"; }
  else if (runs && runs.status !== "completed") { cls = "run"; text = "Updating the site…"; }
  else if (runs && runs.conclusion && runs.conclusion !== "success") { cls = "bad"; text = "The last update failed"; }
  else if (n) { cls = "wait"; text = `${plural(n, "change")} not on the site yet`; }
  else if (runs) { cls = "ok"; text = "Site is up to date · " + fmt(runs.at); }
  el.className = "status " + cls; el.lastChild.textContent = text;
  const lnk = runs?.url && (cls === "bad" || cls === "run") ? runs.url : null;
  el.title = lnk ? "Open the update log on GitHub: " + lnk : "";
}

