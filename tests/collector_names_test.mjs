// New names (sources) in the collector: what the owner sets in the dashboard is applied to stories already stored and to new ones.  usage: node collector_names_test.mjs <repo> <tmp dir>
import http from "node:http"; import { writeFileSync, readFileSync, mkdirSync, rmSync, existsSync } from "node:fs"; import { execFile } from "node:child_process"; import { promisify } from "node:util";
import { rss } from "./fixtures.mjs";
const run = promisify(execFile), REPO = process.argv[2], TMP = process.argv[3]; rmSync(TMP, { recursive: true, force: true }); mkdirSync(TMP + "/data/articles", { recursive: true }); mkdirSync(TMP + "/private", { recursive: true });
const REAL = JSON.parse(readFileSync(REPO + "/sources.json", "utf8"));
const N = n => `https://names.example/n${n}`, T = {
  1: "Fixture names: Korean American voters in Georgia turn out", 2: "Fixture names: Vietnamese American nail salon workers push for safer rules", 3: "Fixture names: Filipino nurses in Texas back new staffing bill",
  4: "Fixture names: Hmong farmers in Minnesota fear ICE detention", 5: "Fixture names: Statement on Asian American census data",
};
let NEWS = rss([1, 2, 3].map(n => [T[n], N(n), "", n + 1])), ORG = rss([[T[5], N(5), "", 1]]);
const srv = http.createServer((q, r) => { const u = new URL(q.url, "http://x"), send = b => { r.writeHead(200, { "content-type": "application/rss+xml" }); r.end(b); }; if (u.pathname === "/rn-news.xml") send(NEWS); else if (u.pathname === "/rn-org.xml") send(ORG); else { r.writeHead(404); r.end(); } }).listen(0, "127.0.0.1", async () => {
  const base = "http://127.0.0.1:" + srv.address().port, ok = [], chk = (n, c, x = "") => { console.log(c ? "PASS" : "FAIL", n, c ? "" : String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 600)); ok.push(!!c); };
  process.env.TEST_BASE = base; process.env.NODE_OPTIONS = "--import " + new URL("./shim_fetch.mjs", import.meta.url).href;
  const cfg = { keepDays: 30, maxItems: 400, kinds: { ...REAL.kinds }, renames: {}, excludeHosts: [], excludeNames: [], blockForeignDomains: false, allowHosts: [], gatedHosts: [], routes: [], trustedOutlets: [], communityPattern: REAL.communityPattern, researchMax: 150, siteUrl: "", sources: [
    { name: "Rename News", home: base, feed: base + "/rn-news.xml", kind: "news" }, { name: "Rename Org", home: base, feed: base + "/rn-org.xml", kind: "statement" }] };
  writeFileSync(TMP + "/sources.json", JSON.stringify(cfg));
  const D = f => TMP + "/data/" + f, AF = f => TMP + "/private/" + f, readJ = f => JSON.parse(readFileSync(D(f), "utf8")), state = s => writeFileSync(AF("admin.json"), JSON.stringify({ v: 1, updated: "", settings: { approval: { mode: "off", sources: [], kinds: [] }, ...s } }));
  const go = async (env = {}) => { try { return { code: 0, log: await run("node", [REPO + "/scripts/fetch.mjs"], { env: { ...process.env, SOURCES: TMP + "/sources.json", OUT: D("feed.json"), ADMIN_DIR: TMP + "/private", ...env } }).then(x => x.stdout + x.stderr) }; } catch (e) { return { code: e.code, log: (e.stdout || "") + (e.stderr || "") }; } };
  const by = n => readJ("feed.json").items.find(i => i.u === N(n)), names = () => [...new Set(readJ("feed.json").items.map(i => i.s))].sort(), srcNames = () => readJ("feed.json").sources.map(s => s.name).sort();

  // run 1: no decisions
  state({});
  let r = await go(), F = readJ("feed.json");
  chk("run 1 ends well and the stories have their sources' names", r.code === 0 && [1, 2, 3, 5].every(n => by(n)) && by(1).s === "Rename News" && by(5).s === "Rename Org", r.log.slice(-300));
  chk("no new names: feed.json has no source-name table", !F.taxo?.sn, F.taxo);

  // run 2: a source is renamed
  state({ names: { sources: [{ f: "Rename News", t: "Renamed Daily" }], events: [], hubs: {} }, });
  r = await go(); F = readJ("feed.json");
  chk("a renamed source: the stories already stored show the new name", r.code === 0 && [1, 2, 3].every(n => by(n).s === "Renamed Daily") && by(5).s === "Rename Org", [names(), r.log.slice(-200)]);
  chk("the list of sources on the page shows the new name too", srcNames().join() === "Rename Org,Renamed Daily", srcNames());
  chk("the page is told the new names (original -> shown)", JSON.stringify(F.taxo?.sn) === '{"Rename News":"Renamed Daily"}', F.taxo);
  const stamp = readFileSync(D("feed.json"), "utf8");
  r = await go(); chk("a run with nothing new changes nothing", /No changes/.test(r.log) && readFileSync(D("feed.json"), "utf8") === stamp, r.log.slice(-200));

  // run 3: a new story from the renamed source; it is renamed again, and a News category set under the original name still applies
  NEWS = rss([1, 2, 3, 4].map(n => [T[n], N(n), "", n + 1]));
  state({ names: { sources: [{ f: "Rename News", t: "Third Name" }, { f: "Renamed Daily", t: "Third Name" }], events: [], hubs: {} }, sourceKinds: { "Rename News": "community" } });
  r = await go(); F = readJ("feed.json");
  chk("renamed again: every earlier name leads to the newest, new stories get it too", [1, 2, 3, 4].every(n => by(n)?.s === "Third Name") && srcNames().join() === "Rename Org,Third Name", [names(), srcNames()]);
  chk("a category the owner set under the original name still applies to the renamed source", [1, 2, 3, 4].every(n => by(n).k === "community"), [1, 2, 3, 4].map(n => by(n).k));
  chk("the page is told every old name leads to the newest", JSON.stringify(F.taxo?.sn) === '{"Rename News":"Third Name","Renamed Daily":"Third Name"}', F.taxo);

  // run 4: blocking the source by its new name takes the stories off the site; blocking it by the original name does the same
  state({ names: { sources: [{ f: "Rename News", t: "Third Name" }, { f: "Renamed Daily", t: "Third Name" }], events: [], hubs: {} }, blocked: { "Third Name": "2026-01-01T00:00:00.000Z" } });
  r = await go(); chk("blocked by the new name: its stories are off the site, the other source stays", !names().includes("Third Name") && names().includes("Rename Org") && r.code === 0, names());
  state({ names: { sources: [{ f: "Rename News", t: "Third Name" }], events: [], hubs: {} }, blocked: { "Rename News": "2026-01-01T00:00:00.000Z" } });
  r = await go(); chk("blocked by the original name: the same", !names().includes("Third Name") && !names().includes("Rename News") && names().includes("Rename Org"), names());

  // run 5: no decisions again; the original name is back everywhere
  state({});
  r = await go(); F = readJ("feed.json");
  chk("without the new names the stories show the source's own name again", [1, 2, 3, 4].every(n => by(n)?.s === "Rename News") && srcNames().join() === "Rename News,Rename Org" && !F.taxo?.sn, [names(), srcNames(), F.taxo]);

  srv.close(); console.log(ok.every(Boolean) ? "ALL PASS" : "SOME FAILED");
});
