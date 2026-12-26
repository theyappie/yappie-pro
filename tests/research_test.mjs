// The Research tab's rules: the page's copy (TAXO.rs in index.html) must equal "research" in taxonomy.json (scripts/pages.sh writes it),
// and a few headlines must land where a reader expects them. usage: node tests/research_test.mjs <repo>
import { readFileSync } from "node:fs";
import { join } from "node:path";

const R = process.argv[2] ?? ".";
const { note, ...rs } = JSON.parse(readFileSync(join(R, "taxonomy.json"), "utf8")).research;
const m = readFileSync(join(R, "index.html"), "utf8").match(/\nconst TAXO=(\{.*?\});\n/);
let fail = 0, n = 0;
const chk = (name, ok) => { n++; if (!ok) { fail++; console.log("FAIL " + name); } };
chk("index.html has its TAXO line", !!m);
const page = m ? JSON.parse(m[1]).rs : {};
chk("the page's research rules equal taxonomy.json (run bash scripts/pages.sh .)", JSON.stringify(page) === JSON.stringify(rs));
// the same matching as the page's resOf() for a story with no owner choice
const X = new RegExp(rs.ignore, "gi"), M = ["poll", "report", "data"].map(k => [k, new RegExp(rs[k], "i")]);
const kind = h => { const t = h.replace(X, " "); for (const [k, r] of M) if (r.test(t)) return k; return ""; };
for (const [h, want] of [
  ["Maui Weather Forecast for December 23, 2026", ""],
  ["Typhoon In-fa forecast to become super typhoon near Pagan Friday", ""],
  ["Lowell continues on westward path; public advised to monitor future forecasts", ""],
  ["UHERO Q4 Forecast: Storms and tourism setbacks weaken 2026 growth", "data"],
  ["DBEDT forecasts Hawaiʻi economic recovery following weather disruptions", "data"],
  ["Projections: Guam population to shrink by 60,000 people by 2100", "data"],
  ["Hate incidents rose 12 percent last year", "data"],
  ["New AP-NORC poll finds most Asian Americans worry about costs", "poll"],
  ["Report finds gaps in language access at hospitals", "report"],
  ["Polls close at 8 p.m. in Hawaii", ""],
]) chk(`"${h}" is ${want || "not research"} (got ${kind(h) || "not research"})`, kind(h) === want);
console.log(fail ? `${fail} of ${n} checks failed` : `research: ${n} checks passed`);
process.exit(fail ? 1 : 0);
