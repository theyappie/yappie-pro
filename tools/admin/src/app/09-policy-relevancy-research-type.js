// ---------------------------------------------------------------- policy relevancy, research type
const RLAB = { n: "Impacts AAPIs", i: "Related issue" };
const isPol = k => (D.tax.policyKinds || []).includes(k);
const rtLabels = () => (D.tax.research && D.tax.research.labels) || { poll: "Survey", report: "Report", data: "Data" };
let RSC = null;
// which kind of research an item is when nobody has chosen: the same rule as the public site (taxonomy.json "research")
function autoRes(it) {
  if (isPol(it.k)) return "";
  if (!RSC) { const R = D.tax.research || {}; try { RSC = { ign: new RegExp(R.ignore || "$^", "gi"), r: ["poll", "report", "data"].map(k => [k, new RegExp(R[k] || "$^", "i")]) }; } catch { RSC = { ign: /$^/g, r: [] }; } }
  const t = ((it.h || "") + " " + (it.m || "")).replace(RSC.ign, " ");
  for (const [k, re] of RSC.r) if (re.test(t)) return k;
  return it.k === "research" ? (/norc|poll|survey/i.test(it.s || "") ? "poll" : "report") : "";
}

