// The Yappie Pro — feed collector (Node 20+). Usage: node scripts/fetch.mjs
import { readFile, writeFile, mkdir, readdir, unlink, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { XMLParser } from "fast-xml-parser";
import { publicFetch } from "./netguard.mjs"; // fetch that refuses private and internal addresses, also after a redirect
import { makeTagger, TAXO_PATH } from "./tag.mjs";
import { makeEnglishCheck } from "./lang.mjs";
import { expandYears } from "./years.mjs";
import { normalizeState, applyEdits, breakingOn, placeOf, withCustom, newsKindKeys, kindState, feedTaxo, hubList, hubTagger, feedHubs, renameMap, renamedTo, mergeOrgs, orgsChanged, sanitizeHtml } from "./admin.mjs";

const CFG = process.env.SOURCES ?? fileURLToPath(new URL("../sources.json", import.meta.url));
const OUT = process.env.OUT ?? fileURLToPath(new URL("../data/feed.json", import.meta.url));
const cfg = JSON.parse(await readFile(CFG, "utf8"));
cfg.sources = expandYears(cfg.sources); // an address with {year} in it (scripts/years.mjs)
const BLOCK = new Set((cfg.excludeHosts ?? []).map(h => h.toLowerCase())); // sites that are never shown, with their subdomains, e.g. "medium.com"
const hostOf = v => { try { return new URL(String(v)).hostname.toLowerCase(); } catch { return ""; } };
// A site on a country domain outside the U.S. (.ca, .ch, .uz, .co.uk, .com.au, ...) is never shown. The U.S. and its territories (.us .gu .as .mp .vi .pr .um) count as U.S.; "allowHosts" lists exceptions.
const US_TLDS = new Set(["us", "gu", "as", "mp", "vi", "pr", "um"]), ALLOW = (cfg.allowHosts ?? []).map(h => h.toLowerCase());
const hostForeign = h => {
  h = String(h ?? "").toLowerCase().replace(/\.$/, "");
  if (!h || cfg.blockForeignDomains === false || ALLOW.some(d => h === d || h.endsWith("." + d))) return false;
  const tld = h.split(".").pop();
  return /^[a-z]{2}$/.test(tld) ? !US_TLDS.has(tld) : tld.startsWith("xn--");
};
const hostBlocked = h => !!h && ([...BLOCK].some(d => h === d || h.endsWith("." + d)) || hostForeign(h));
// Google News gives a publisher's name, not its address, so names are matched too: the ones in "excludeNames" and each blocked site's own name ("hoodline.com" also blocks a publisher called "Hoodline").
const normName = v => String(v ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""); // letters and digits in any script, so a publisher named in Arabic or Korean can be blocked too
const noTld = v => String(v ?? "").trim().replace(/\.(com|org|net|co|ca|vn|in|io|info|tv|us)$/i, "");
const BLOCK_NAMES = new Set([...(cfg.excludeNames ?? []), ...BLOCK].flatMap(n => [normName(n), normName(noTld(n))]).filter(Boolean));
// A publisher shown by name only (Google News) is matched to its web address too: each Google story carries it ("ph"), and stored stories learn it from the same publisher's other stories.
const PUB_HOSTS = new Map();
// Learned addresses are used only for a story whose own link is a Google News link (its real address is not known otherwise). A story read from its source carries its own address;
// judging it by an address learned under the same name let one look-alike publisher on a blocked domain ("Rafu Shimpo" at rafu-shimpo.co, found once by a search) remove every stored story of the real source.
const viaGoogle = o => hostOf(o.u) === "news.google.com";
const pubHosts = o => o.ph ? [o.ph] : viaGoogle(o) ? PUB_HOSTS.get(normName(o.s)) ?? [] : [];
const learnHost = (name, host) => { const k = normName(name), a = PUB_HOSTS.get(k) ?? []; if (k && host && !a.includes(host)) PUB_HOSTS.set(k, [...a, host]); };
const learnHosts = list => { for (const o of list) if (o.ph && o.s) learnHost(o.s, o.ph); };
const nameForeign = n => { const t = String(n ?? "").trim().toLowerCase(); return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(t) && hostForeign(t); }; // a publisher named by its web address, e.g. "UzDaily.uz"
const nameBlocked = n => [normName(n), normName(noTld(n))].some(k => k && BLOCK_NAMES.has(k)) || nameForeign(n);
const pubBlocked = o => { const a = pubHosts(o); return a.length > 0 && a.every(h => hostBlocked(h)); };
const blocked = o => hostBlocked(hostOf(o.u)) || pubBlocked(o) || nameBlocked(o.s) || ownerBlocked(o.s);
const KEEP_MS = (cfg.keepDays ?? 30) * 864e5, MAX = cfg.maxItems ?? 400;
// A source can keep its stories longer than everyone else with its own "keepDays" (a research center publishes a few reports a year). Research stories are counted apart from the news cap ("researchMax"), so a busy news week never pushes a report out.
const KEEP_BY = new Map(cfg.sources.filter(x => x.keepDays).map(x => [normName(x.asName ?? x.name), x.keepDays * 864e5]));
// "keepSince": "YYYY-MM-DD" keeps every story a source published on or after that day (UTC) however old it gets, and those stories do not count against the news cap ("maxItems"). Stories before that day follow the usual rule.
const SINCE = new Map(cfg.sources.filter(x => x.keepSince).map(x => [normName(x.asName ?? x.name), Date.parse(x.keepSince + "T00:00:00Z")]).filter(([, t]) => !isNaN(t)));
const keepOf = o => { const base = lk(KEEP_BY, o.s) ?? KEEP_MS, since = lk(SINCE, o.s); return since ? Math.max(base, Date.now() - since) : base; };
// "keepFrom": "YYYY-MM-DD" keeps everything published on or after that day (UTC), from every source and on every page, however old it gets. Those stories are never aged out and never count against a cap ("maxItems", "researchMax", "policyMax").
// Only the stories before that day follow the usual rules ("keepDays", "policyKeepDays" and the caps). Remove the setting to go back to a rolling window.
const FROM = cfg.keepFrom ? Date.parse(cfg.keepFrom + "T00:00:00Z") : NaN;
if (cfg.keepFrom && Number.isNaN(FROM)) { console.error(`"keepFrom" (${cfg.keepFrom}) is not a date like 2026-01-01.`); process.exit(1); }
const inRange = o => !Number.isNaN(FROM) && Date.parse(o.d) >= FROM;
const held = o => inRange(o) || !!A.featured[o.id] || breakingOn(A, o.id) || (t => t !== undefined && Date.parse(o.d) >= t)(lk(SINCE, o.s));
const sinceFrom = ms => Number.isNaN(FROM) ? ms : Math.max(ms, Date.now() - FROM); // a window in days, stretched back to "keepFrom" if that is further
const BACKFILL = /^(1|true|yes)$/i.test(process.env.BACKFILL ?? ""); // set by the update workflow's "backfill" input: read every source as far back as "keepFrom" and relax the government windows (scripts/backfill.mjs)
if (BACKFILL && Number.isNaN(FROM)) { console.error('BACKFILL needs "keepFrom" in sources.json.'); process.exit(1); }
const RES_MAX = cfg.researchMax ?? 150;
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text" });

// Relevance filter for general-interest outlets (sources with "filter": true)
// "aanhpi" stays in this pattern only so that official documents and outlets that use that spelling are still recognised; nothing shows or searches for it.
const AAPI = /\b(asian[- ]americans?|asian[- ]pacific(?: american| islander)s?|asian (?:and|&) pacific islanders?|aapi|aanhpi|nhpi|pacific islanders?|native hawaiians?|hawai\S*|guam|chamorro|samoa\w*|micronesia\w*|marshallese|cofa|palau|tongan|fijian|filipino|chinese americans?|korean americans?|japanese americans?|hmong|cambodian|laotian|south asian|indian americans?|sikh|stop aapi hate|anti-asian|chinatown|little tokyo|koreatown|japantown|little saigon|manilatown|nisei|sansei|yonsei|issei|nikkei|jacl|manzanar|tule lake|heart mountain)\b/i;

// Tags (topic, communities, states, bills) come from taxonomy.json, which the page and the PHP collector read too.
// The owner's decisions from the admin dashboard (admin.json: edits, deleted and approved items, items added by hand, topics, communities and News categories of their own; see scripts/admin.mjs) and the items waiting for approval (pending.json).
// They are private, so on the real site they live in a separate private repository that the update job checks out; ADMIN_DIR is that folder. Without ADMIN_DIR they sit next to feed.json (for a local run).
// They are read first because the owner's own topics and communities are part of the tagger.
const ADMIN_DIR = process.env.ADMIN_DIR || dirname(OUT);
if (process.env.ADMIN_DIR && !(await stat(ADMIN_DIR).then(x => x.isDirectory(), () => false))) { console.error(`ADMIN_DIR (${ADMIN_DIR}) is not a folder; stopping so the owner's decisions are not skipped.`); process.exit(1); }
let A = normalizeState(null), oldPending = [];
// The run log of a public repository is public, and these two files are private. An error from the JSON reader quotes the text around the mistake, so the log says what kind of problem it was and no more;
// for the same reason the log gives the number of sources the owner blocked in the dashboard, not their names.
const whyUnread = e => e instanceof SyntaxError ? "it is not valid JSON" : String(e?.code || e?.name || "error");
try { A = normalizeState(JSON.parse(await readFile(join(ADMIN_DIR, "admin.json"), "utf8"))); }
catch (e) { if (e.code !== "ENOENT") { console.error("admin.json cannot be read (" + whyUnread(e) + "); keeping the previous data so the owner's decisions are not lost."); process.exit(1); } } // no file: no decisions yet
try { oldPending = JSON.parse(await readFile(join(ADMIN_DIR, "pending.json"), "utf8")).items ?? []; }
catch (e) { if (e.code !== "ENOENT") { console.error("pending.json cannot be read (" + whyUnread(e) + "); stopping so the stories waiting for approval are not lost."); process.exit(1); } } // no file: nothing waiting
// Sources the owner blocked in the dashboard: nothing from them is collected, and what is stored is dropped (by name, so a publisher shown by Google News is caught too; "Hoodline.com" and "Hoodline" are one name).
// New names the owner gave to sources in the dashboard (admin.json, names.sources). They are applied to stories already stored and to new ones, right when a story is read (after sources.json "renames"), so everything after that - blocking, approval, News categories, the page - sees the new name.
// Settings that sources.json keeps by a source's own name (how long it keeps stories, its type, gates, routes, trusted outlets) still find it under the name it was collected with: ORIGS lists those names.
const SRC_RN = renameMap(A.settings.names.sources);
const own = (o, k) => o != null && typeof k === "string" && Object.hasOwn(o, k) ? o[k] : undefined; // a list in sources.json looked up by a publisher's name: a publisher called "constructor" or "toString" must not find the object's own machinery
const rnS = s => { const a = own(cfg.renames, s) ?? s; return SRC_RN.size ? renamedTo(SRC_RN, a) : a; };
const ORIGS = s => { const k = normName(s); return k && SRC_RN.size ? A.settings.names.sources.filter(e => normName(e.t) === k && normName(e.f) !== k).map(e => e.f) : []; };
const keys1 = s => [normName(s), ...ORIGS(s).map(normName)];
const keys2 = s => [s, ...ORIGS(s)].flatMap(n => [normName(n), normName(noTld(n))]);
const lk = (map, s) => { for (const k of keys1(s)) if (map.has(k)) return map.get(k); };
const OWNER_BLOCK = new Set(Object.keys(A.settings.blocked).flatMap(n => [normName(n), normName(noTld(n))]).filter(Boolean));
function ownerBlocked(n) { return OWNER_BLOCK.size > 0 && [n, rnS(n)].some(x => [normName(x), normName(noTld(x))].some(k => k && OWNER_BLOCK.has(k))); }
const TAXO_BASE = JSON.parse(await readFile(TAXO_PATH, "utf8")), TAXO = withCustom(TAXO_BASE, A.settings); // TAXO: taxonomy.json plus the owner's own topics (with their keywords), communities and categories
const TG = makeTagger(TAXO);
// Topic hubs: the starter hubs in hubs.json (minus any the owner hid) and the owner's own. Every item on the site is matched to them on every run (headline and summary), so a new or changed hub applies to everything already stored.
const HUBS_PATH = process.env.HUBS ?? fileURLToPath(new URL("../hubs.json", import.meta.url));
let HUB_STARTER = []; try { HUB_STARTER = JSON.parse(await readFile(HUBS_PATH, "utf8")).hubs ?? []; } catch { /* no starter hubs */ }
const HUBS = hubList(HUB_STARTER, A.settings), hubsOf = hubTagger(HUBS);
const isEnglish = makeEnglishCheck(TAXO_BASE); // English-language stories only
const CUSTOM_TOPICS = new Set(A.settings.topics.map(t => t.k)), CUSTOM_CM = new Set(A.settings.communities.map(c => c.k)), VALID_CM = new Set(TAXO.communities.map(c => c.k));
// Policy tracker: only .gov sources. An item either names AAPI communities ("n") or touches a related issue ("i").
const POLICY = TG.policyKinds, ISSUE = TG.issue, isPolicy = k => POLICY.has(k);
const isGov = u => /(^|\.)gov$/.test(hostOf(u));
const relOf = s => AAPI.test(s) ? "n" : ISSUE.test(s) ? "i" : "";
const GOV_UA = { "user-agent": "TheYappiePro/1.0 (open-source policy index)", accept: "application/json" };

// One free api.data.gov key serves Congress.gov, GovInfo and Regulations.gov. Each allows about 1,000 or more requests an hour per key, the response headers say how many are left,
// and this job runs about every 10 minutes (up to 6 runs an hour). A run therefore makes at most apiBudget.perRun key requests and stops early when a host reports that less than apiBudget.keepFraction of its hourly allowance is left.
const API_KEY = process.env.API_DATA_GOV_KEY || process.env.CONGRESS_API_KEY || "";
const NO_KEY = "skipped: no API key set (API_DATA_GOV_KEY)";
const LIM = { left: cfg.apiBudget?.perRun ?? 150, keep: cfg.apiBudget?.keepFraction ?? 0.25, hosts: new Map(), stopped: "" };
// The government APIs are asked one request after another, each allowed up to 30 seconds. When they are slow the run would pass the job's time limit and nothing at all would be published,
// so once a run has taken RUN_BUDGET_MS no further API request is started: what was read so far is published and the rest is read on the next run. (A backfill has its own, longer limit.)
const T0 = Date.now(), RUN_BUDGET_MS = Number(process.env.RUN_BUDGET_MS) || (cfg.runBudgetMinutes ?? 5) * 60e3;
const tooLong = () => !BACKFILL && Date.now() - T0 > RUN_BUDGET_MS, TOO_LONG = "stopped early: this run was taking too long";
const canAsk = url => {
  const h = LIM.hosts.get(hostOf(url));
  if (LIM.left <= 0) LIM.stopped ||= "stopped early: this run's request budget is used up";
  else if (tooLong()) LIM.stopped ||= TOO_LONG;
  else if (h && h.remaining < h.limit * LIM.keep) LIM.stopped ||= `stopped early: ${hostOf(url)} reports ${h.remaining} of ${h.limit} requests left this hour`;
  return !LIM.stopped;
};
// A request that carries an API key follows a redirect only to the same site. fetch on its own would send the key header on to whatever address the answer names.
async function keyFetch(url, init) {
  for (let hop = 0; ; hop++) {
    const res = await fetch(url, { ...init, redirect: "manual" }), to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!to) return res;
    try { await res.body?.cancel(); } catch { /* nothing to release */ }
    let next; try { next = new URL(to, url); } catch { next = null; }
    if (hop >= 3 || !next || next.origin !== new URL(url).origin) throw new Error("the API answered with a redirect to another address");
    url = next.href;
  }
}
async function keyed(url, init = {}) { // the key travels in a header, and neither the URL nor the key is ever printed
  LIM.left--;
  const res = await keyFetch(url, { ...init, headers: { ...GOV_UA, ...(init.headers ?? {}), "x-api-key": API_KEY }, signal: AbortSignal.timeout(30000) });
  const limit = Number(res.headers.get("x-ratelimit-limit")), remaining = Number(res.headers.get("x-ratelimit-remaining"));
  if (limit > 0 && Number.isFinite(remaining)) LIM.hosts.set(hostOf(url), { limit, remaining });
  if (res.status === 429) { LIM.left = 0; LIM.stopped ||= "stopped early: rate limited (HTTP 429)"; throw new Error("rate limited (HTTP 429)"); }
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}
const FR_DOCS = new Set(); // Federal Register document numbers already listed, so Regulations.gov does not list them twice
const skippedLang = [];
const classify = s => TG.topic(s);
const VALID = TG.valid;
const kindOf = name => own(cfg.kinds, name) ?? "news";
// Stories must affect Asian American, Native Hawaiian and/or Pacific Islander communities in the U.S.
// Items about events abroad (places below) with no U.S.-community term are skipped; skipped headlines are logged.
const ABROAD = /\b(japan\w*|korea\w*|china|taiwan\w*|india|philippines|vietnam\w*|okinawa|beijing|tokyo|seoul|asean|thailand|indonesia|malaysia|myanmar|pakistan|bangladesh|nepal|sri lanka|hong kong|singapore|cambodia)\b/i;
const abroadOnly = s => ABROAD.test(s) && !AAPI.test(s) && !COMMUNITY.test(s); // COMMUNITY (below) also knows "Vietnamese Americans", "Taiwanese Americans" and the other community names that contain a place name
// Statements come from U.S. AAPI advocacy organizations, so a statement about a place abroad (for example deportations to Cambodia) is still about U.S. communities and is kept.
const isOrg = k => k === "statement";
const skipped = [];
// Where a story belongs. A story that links to a .gov address moves from News to the Policy page. "routes" in sources.json send a named site or publisher to another page (Asian Law Caucus to Advocacy).
const govHost = h => /(^|\.)gov$/.test(h ?? "");
const govItem = o => govHost(hostOf(o.u)) || pubHosts(o).some(govHost);
const NEWS_KINDS = newsKindKeys(A.settings), KIND_OFF = kindState(A.settings).redirect; // the News page's categories in use: AAPI Media ("community"), Mainstream ("news") unless the owner removed them, and the owner's own. KIND_OFF: a removed one -> the category its sources go to
const BASE_KINDS = new Set(Object.keys(TAXO_BASE.kinds ?? {}));
const SRC_KIND = new Map(Object.entries(A.settings.sourceKinds).filter(([, k]) => NEWS_KINDS.has(k)).map(([n, k]) => [normName(n), k])); // the owner's choice of category for a source (dashboard)
// The category of a News story follows its source: the owner's choice if there is one, otherwise sources.json ("kinds"). Statements, Research and the Policy kinds are not News categories and stay as they are.
const EXPLICIT = new Map(cfg.sources.filter(x => x.kind).flatMap(x => [x.name, x.asName].filter(Boolean).map(n => [normName(n), x.kind]))); // a source typed in sources.json ("kind") keeps that type
const withSourceKind = o => {
  const inNews = NEWS_KINDS.has(o.k) || KIND_OFF.has(o.k), isNews = k => NEWS_KINDS.has(k) || KIND_OFF.has(k);
  if (!inNews && BASE_KINDS.has(o.k)) return o;
  const base = lk(EXPLICIT, o.s) ?? kindOf(ORIGS(o.s)[0] ?? o.s), pick = lk(SRC_KIND, o.s) ?? (isNews(base) ? base : inNews ? o.k : "news"); // a category the owner has since removed falls back to the source's usual one
  const want = KIND_OFF.get(pick) ?? pick; // a built-in category the owner removed: its sources go to the category they chose
  return want === o.k ? o : { ...o, k: want };
};
const inList = (h, list) => !!h && list.some(d => h === d || h.endsWith("." + d));
const ROUTES = (cfg.routes ?? []).map(r => { const hosts = (r.hosts ?? []).map(h => h.toLowerCase()); return { kind: r.kind, hosts, names: new Set([...(r.names ?? []), ...hosts].flatMap(n => [normName(n), normName(noTld(n))]).filter(Boolean)) }; });
const routeOf = o => ROUTES.find(r => inList(hostOf(o.u), r.hosts) || pubHosts(o).some(h => inList(h, r.hosts)) || keys2(o.s).some(k => r.names.has(k)))?.kind;
const reroute = o => {
  const rk = routeOf(o);
  if (rk) return rk === o.k ? o : { ...o, k: rk };
  // A news result on a .gov site becomes a government statement only when its own words name the communities or a related issue: a broad search also turns up pages like a library blog post about an old map, which are not policy.
  if (!NEWS_KINDS.has(o.k) || !govItem(o)) return o;
  const rl = o.rl || relOf(o.h + " " + (o.m ?? ""));
  return rl ? { ...o, k: "govstmt", rl } : o;
};
// A story that Google News found with a broad search can share only a word with the communities (a Guam soccer score, a stock ticker), so it is shown only when its headline names the communities (communityPattern) or its publisher is trusted: every source above plus "trustedOutlets".
const COMMUNITY = new RegExp(cfg.communityPattern ?? AAPI.source, "i");
const TRUSTED = new Set([...cfg.sources.filter(x => !(x.google && !/site(:|%3A)/i.test(x.feed ?? ""))).flatMap(x => [x.name, x.asName]), ...(cfg.trustedOutlets ?? [])].map(normName).filter(Boolean));
// A Google News result is shown under its publisher's name, and a name that is also a source here (an organization on the Advocacy page, a research center, an outlet read directly) brings that source's page and trust with it.
// So the name alone is not enough: the address Google reports for the publisher must be that source's own site. A publisher with a source's name on some other site is shown by its web address instead, like any unknown publisher.
const bareHost = h => String(h ?? "").toLowerCase().replace(/^www\./, "");
const OWN_HOSTS = new Map();
const ownHost = (name, hosts) => { const k = normName(name), h = hosts.map(bareHost).filter(x => x && x !== "news.google.com"); if (k && h.length) OWN_HOSTS.set(k, [...new Set([...(OWN_HOSTS.get(k) ?? []), ...h])]); };
for (const x of cfg.sources) {
  const hosts = [x.home, x.feed, x.page, x.wp].map(v => hostOf(v ?? ""));
  if (x.google) { let q = ""; try { q = new URL(x.feed).searchParams.get("q") ?? ""; } catch { /* not an address */ } for (const m of q.matchAll(/\bsite:([a-z0-9.-]+)/gi)) hosts.push(m[1]); }
  for (const n of [x.name, x.asName]) ownHost(n, hosts);
}
for (const r of cfg.routes ?? []) for (const n of r.names ?? []) ownHost(n, r.hosts ?? []);
const sameSite = (a, b) => a === b || a.endsWith("." + b) || b.endsWith("." + a);
const lookAlike = (name, ph) => { if (!ph) return false; const mine = [name, own(cfg.renames, name)].map(n => OWN_HOSTS.get(normName(n))).find(Boolean); return !!mine && !mine.some(d => sameSite(ph, d)); };
const lookLog = [];
// A site that is allowed back through allowHosts but only for some of its stories ("gatedHosts"): its story is kept when it matches "require" (or names the communities, with "community": true) and does not match "deny" (rnz.co.nz: Pacific Islander stories, no sports; independent.co.uk: stories about the communities).
// The site is matched by its address, by the address Google News reports for its publisher, or by its name. A story that passes its gate skips the headline test below, because the gate is stricter.
const GATES = (cfg.gatedHosts ?? []).map(g => { const hosts = (g.hosts ?? []).map(h => h.toLowerCase()); return { hosts, names: new Set([...(g.names ?? []), ...hosts].flatMap(n => [normName(n), normName(noTld(n))]).filter(Boolean)), require: g.require ? new RegExp(g.require, "i") : null, community: !!g.community, tie: !!g.tie, deny: g.deny ? new RegExp(g.deny, "i") : null }; });
const gateOf = o => GATES.find(g => inList(hostOf(o.u), g.hosts) || pubHosts(o).some(h => inList(h, g.hosts)) || keys2(o.s).some(k => g.names.has(k)));
// A gate lets a story through when it matches "require" or, if the gate sets "community": true, when it names the communities (communityPattern); a gate with neither lets every story through. "deny" always drops.
// A story about a Pacific island nation (Fiji’s constitution, a Samoan prime minister, a Tongan drug-dog unit) is not about Pacific Islander communities in the United States, so it needs a tie to the U.S.: "usTie" (matched ignoring case) or "usTieCase" (matched exactly, for "US" and "U.S.", which would otherwise match the word "us") in the headline or summary.
// The tie words cover the U.S. and its government and military, the Compact of Free Association, nuclear testing, climate change, and the U.S. territories and states. A gate with "tie": true (rnz.co.nz) requires one of them for every story; "pacificNations" names the countries and regional bodies, and a news story that names one without any tie is dropped from every source ("pacificOnly" below).
const TIE = cfg.usTie ? new RegExp(cfg.usTie, "i") : null, TIE_CASE = cfg.usTieCase ? new RegExp(cfg.usTieCase) : null, NATIONS = cfg.pacificNations ? new RegExp(cfg.pacificNations, "i") : null;
const hasTie = t => !!((TIE && TIE.test(t)) || (TIE_CASE && TIE_CASE.test(t)));
const gateFails = o => { const g = gateOf(o); if (!g) return false; const t = o.h + " " + (o.m ?? ""); const pass = (!g.require && !g.community) || (g.require && g.require.test(t)) || (g.community && COMMUNITY.test(t)); return !pass || !!(g.deny && g.deny.test(t)) || (!!g.tie && !hasTie(t)); };
// News stories only (statements, policy items, research and the community outlets are chosen one by one already); a story the owner pinned or featured stays.
// A story from a newspaper or station on U.S. soil (Guam, the Marianas, American Samoa, Hawaii; "usOutlets", matched on the publisher address) is local news for the communities, so it is never dropped as foreign.
const US_OUTLETS = cfg.usOutlets ? new RegExp(cfg.usOutlets, "i") : null;
const onUsSoil = o => !!US_OUTLETS && [hostOf(o.u), ...pubHosts(o)].some(h => h && US_OUTLETS.test(h));
const pacificOnly = o => !!NATIONS && (o.k ?? "news") === "news" && !A.pinned[o.id] && !A.featured[o.id] && !onUsSoil(o) && (t => NATIONS.test(t) && !hasTie(t))(o.h + " " + (o.m ?? ""));
// A trip story (a TV star's trip to Guam, a K-pop idol's Hawaii honeymoon) that uses a Pacific place only as a destination and never names the communities: "travelPlaces" with "travelWords" in sources.json.
const TRAVEL_PLACES = cfg.travelPlaces ? new RegExp(cfg.travelPlaces, "i") : null, TRAVEL_WORDS = cfg.travelWords ? new RegExp(cfg.travelWords, "i") : null;
const travelFluff = o => !!TRAVEL_PLACES && !!TRAVEL_WORDS && (o.k ?? "news") === "news" && !A.pinned[o.id] && !A.featured[o.id] && (t => TRAVEL_PLACES.test(t) && TRAVEL_WORDS.test(t) && !COMMUNITY.test(t))(o.h + " " + (o.m ?? ""));
// A Google News search also returns pages that are not stories: a photo's own page (its "headline" is the file's name: "20261119 lease signing 01.JPG", "IMG_9745.JPG", "DC210139"), an outlet's
// front page (the headline is the outlet's name), an archive page ("Measles Outbreaks Archives"), a section ("Immigration"). On 21 Nov 2026 the feed held 70 photo pages of one Guam newspaper.
// Only what Google News found is tested; an outlet's own feed lists its stories. A story the owner pinned or featured, or whose headline the owner wrote, stays.
const FILE_TITLE = /\.(?:jpe?g|png|gif|webp|tiff?|bmp|heic|pdf|mp4|mov)$|^(?:IMG|DSC[NF]?|PXL|MVIMG|GOPR|DJI|SAM|DC|P)[-_ ]?\d{3,}\w*$|^20\d{6}(?:[ _-]|$)|^\d{6}-[A-Z]-[A-Z0-9]{5}-\d{3,4}$/i;
const notAStory = o => {
  if (!viaGoogle(o) || A.pinned[o.id] || A.featured[o.id] || typeof A.edits?.[o.id]?.h === "string") return false;
  const h = String(o.h ?? "").trim(), words = h.split(/\s+/).filter(Boolean);
  return FILE_TITLE.test(h) || words.length < 2 || normName(h) === normName(o.s) || (words.length <= 5 && / Archives$/i.test(h) && !/National Archives$/i.test(h));
};
const offTopic = o => !isPolicy(o.k) && !isOrg(o.k) && hostOf(o.u) === "news.google.com" && !keys1(o.s).some(k => TRUSTED.has(k)) && !gateOf(o) && !COMMUNITY.test(o.h + " " + (o.m ?? ""));

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };
const tx = n => (typeof n === "string" || typeof n === "number") ? String(n) : String(n?.["#text"] ?? ""); // an Atom <title type="html">1984</title> arrives as a number inside an object
// A numbered character reference outside the Unicode range (&#x110000;, &#99999999999;) would make String.fromCodePoint throw and lose the whole source for the run; it becomes a space.
const codePoint = n => Number.isInteger(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : " ";
// Text from a feed is cut to CLEAN_MAX characters before anything else looks at it (a headline or summary is a few hundred), and a tag is "<" up to the next ">" with no "<" in between:
// the pattern used before ("<" then anything up to ">") went back over the rest of the text from every "<", so 200,000 of them in one description held a run up for 16 seconds, and a megabyte past the job's time limit.
// Characters that XML does not allow (they made the RSS files unreadable) are dropped.
const CLEAN_MAX = 20000;
const clean = (s, max = CLEAN_MAX) => tx(s).slice(0, max).replace(/<[^<>]*>/g, " ")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => codePoint(+d))
  .replace(/&(amp|lt|gt|quot|apos|nbsp|rsquo|lsquo|rdquo|ldquo|ndash|mdash|hellip);/g, (_, n) => ENT[n])
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffe\uffff]/g, " ").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "").replace(/\s+/g, " ").trim();
// Show only a publisher-written dek/excerpt from the feed. Never generated or rewritten.
// Auto-trimmed body excerpts ("… [...]", "appeared first on") and long text are dropped.
const CUT_LINK = /(?<=(?:…|\.\.\.|[.!?\]])\s*)(?:Read more|Read the rest|Keep reading|Continue reading\b.{0,200})\s*(?:[»›→>]|&raquo;)*\s*$/i; // only after the end of a sentence or an ellipsis: "students continue reading at home" is a sentence, not a link
const dek = (s, title) => {
  let c = clean(s);
  // WordPress feeds add "The post <title> appeared first on <site>." after the excerpt; that footer is removed and the excerpt in front of it is kept.
  const f = c.search(/appeared first on/i);
  if (f > 0) { const j = c.lastIndexOf("The post ", f); if (j >= 0) c = c.slice(0, j).trim(); }
  c = c.replace(CUT_LINK, "").trim(); // "... Read more", "… Continue reading <title>": the link a site puts after an excerpt it cut off, so the cut-off excerpt in front of it is recognised below
  if (c.length < 25 || c.length > 280) return "";
  if (/(…|\.\.\.|&hellip;|&#8230;)\s*\]?\s*$/.test(c) || /appeared first on/i.test(c)) return ""; // "&hellip;" is what is left of an ellipsis that the feed escaped twice
  if (c.toLowerCase().startsWith(title.toLowerCase().slice(0, 40))) return "";
  return c;
};
const safeUrl = u => { try { const x = new URL(String(u).trim()); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch { return ""; } };
// Some feeds add tracking labels to every link (?utm_source=rss&utm_medium=rss&utm_campaign=...). They tell the outlet where a reader came from and are not part of the address, so they are left out of the link a reader gets.
// A story's id is still made from the address as the feed gave it, so stories stored before this rule keep their ids (saved stories, the owner's pins and edits go by id).
const TRACKING = /^(?:utm_[a-z0-9_]+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|yclid|mc_cid|mc_eid|igshid|_hsenc|_hsmi|mkt_tok)$/i;
const untrack = u => {
  if (typeof u !== "string" || !/[?&](?:utm_|fbclid=|gclid=|dclid=|gbraid=|wbraid=|msclkid=|yclid=|mc_[ce]id=|igshid=|_hsenc=|_hsmi=|mkt_tok=)/i.test(u)) return u;
  try { const x = new URL(u); for (const k of [...new Set(x.searchParams.keys())]) if (TRACKING.test(k)) x.searchParams.delete(k); return x.href; } catch { return u; }
};
const linkOf = it => {
  const l = it.link;
  if (Array.isArray(l)) { const a = l.find(x => x["@_rel"] === "alternate") ?? l[0]; return a?.["@_href"] ?? tx(a); }
  return typeof l === "string" ? l : (l?.["@_href"] ?? tx(l));
};

// Full text is kept only for sources marked "fullText": true in sources.json (use it for content you own or have rights to).
// It is stored through the same allow-list cleaner the dashboard uses for the owner's own articles (known tags, safe links and pictures, no scripts, styles or event handlers), so an article file is safe on its own
// and not only because the page cleans it again before showing it. The cleaner reads the text once from start to end; the patterns used here before could take minutes on a body made of unclosed tags.
const cleanBody = html => sanitizeHtml(String(html ?? "").slice(0, 400000)).trim();
const heroOf = (it, body) => {
  const pick = n => Array.isArray(n) ? n[0] : n;
  const u = pick(it["media:content"])?.["@_url"] ?? pick(it["media:thumbnail"])?.["@_url"] ?? pick(it.enclosure)?.["@_url"] ?? /<img[^>]+src=["']([^"']+)["']/i.exec(body)?.[1];
  const s = safeUrl(u ?? "");
  return s.startsWith("https://") ? s : "";
};

// A WordPress feed repeats the featured image at the top of the body, often as another size of the same file (photo-1024x683.jpg and photo-scaled.jpg).
// The reader already shows the lead photo above the story, so a copy at the top of the body is removed. A different photo is a real figure and stays.
const photoKey = u => { try { return new URL(u).pathname.toLowerCase().replace(/-(?:\d+x\d+|scaled|rotated)(?=\.\w+$)/, ""); } catch { return ""; } };
const LEAD = /^\s*(<figure\b[^>]*>[\s\S]*?<\/figure>|<p\b[^>]*>\s*(?:<a\b[^>]*>\s*)?<img\b[^>]*>\s*(?:<\/a>\s*)?<\/p>|<img\b[^>]*>)\s*(?:<br\s*\/?>\s*)*/i;
const dropLeadPhoto = (body, hero) => {
  const m = LEAD.exec(body ?? "");
  const img = m && /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/i.exec(m[1]);
  if (!img) return body;
  if (hero && photoKey(safeUrl(img[1])) !== photoKey(hero)) return body;
  const cap = /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i.exec(m[1]);
  return (cap && clean(cap[1]) ? m[1].replace(img[0], "") : "") + body.slice(m[0].length);
};

// WordPress adds "The post <title> appeared first on <site>." as the last paragraph of a feed's full text. It is not part of the story, so it is removed.
// Only the final paragraph is touched; a sentence that happens to start with "The post" earlier in the story stays.
// It looks only at the text after the last "<p": one pass over the end of the story. (The single pattern used before tried every paragraph and every position, and slowed down with the cube of the text's length: 32 KB took 17 seconds.)
const FOOTER = /^<p\b[^>]*>\s*(?:<(?:em|i|strong|b|span)\b[^>]*>\s*)*The post\b[\s\S]*?\bappeared first on\b[\s\S]*?<\/p>\s*$/i;
const dropFooter = body => {
  const s = String(body ?? ""), low = s.toLowerCase();
  let i = low.length;
  while ((i = low.lastIndexOf("<p", i - 1)) >= 0 && !/[\s>/]/.test(low[i + 2] ?? "")) { /* "<pre" or "<path" is not a paragraph; keep looking */ }
  if (i < 0) return s;
  const tail = s.slice(i), close = tail.toLowerCase().indexOf("</p>");
  return close === tail.toLowerCase().lastIndexOf("</p>") && FOOTER.test(tail) ? s.slice(0, i).replace(/\s+$/, "") : s;
};
// The site writes "AAPI", not "AANHPI", in the summaries and article text it shows (headlines stay exactly as the outlet wrote them; web addresses are left alone).
const plainTerms = t => typeof t === "string" ? t.replace(/(?<![\/=.])\bAANHPI(s?)\b/g, "AAPI$1") : t;
const tidyBody = (body, hero) => plainTerms(dropFooter(dropLeadPhoto(body, hero)));

// At most HOST_MAX requests go to one site at a time, and they start at least HOST_GAP_MS apart (one a second), so twenty Google News searches (or six lists from one research center) do not
// reach a site in the same instant. A backfill paces its own requests (scripts/backfill.mjs).
// Google News began to refuse searches (429) on 16 Nov 2026 at 19:41 UTC, 38 hours after the last change to this file: in 74 of the 75 runs until 08:15 UTC the next day, and in 108 of the 240
// runs after that, up to 19 Nov (45%). In such a run four or five of the twenty searches (the median) had been answered before the first refusal. Another small reader of Google News saw its first
// refusals in the same hours (github.com/pooza/google-news-rss-cleaner/pull/23).
// What the collector does about it: it asks less ("every" in sources.json: about ten searches a run), it stops asking a site for the rest of the run once the site answers 429 or 503 (below),
// and it asks first for what matters most (the order of asking, further down).
const HOST_MAX = 2, HOST_GAP_MS = BACKFILL ? 0 : process.env.HOST_GAP_MS === undefined ? 1000 : Math.max(0, Number(process.env.HOST_GAP_MS) || 0), hostBusy = new Map();
async function oneSiteAtATime(url, fn) {
  const h = hostOf(url), q = hostBusy.get(h) ?? { n: 0, waiting: [], next: 0 };
  hostBusy.set(h, q);
  if (q.n >= HOST_MAX) await new Promise(r => q.waiting.push(r)); else q.n++;
  try {
    const now = Date.now(), wait = q.next - now; q.next = Math.max(now, q.next) + HOST_GAP_MS; // the next start time is taken before waiting, so two requests that arrive together are spaced as well
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    return await fn();
  } finally { const next = q.waiting.shift(); if (next) next(); else q.n--; } // the next one in line takes this place
}
// A site that answers "too many requests" (429) or "busy" (503) is not asked again in this run: twenty Google News searches kept knocking while it was refusing all of them.
const cooling = new Map();
const getText = (url, accept) => oneSiteAtATime(url, async () => {
  const host = hostOf(url);
  if (cooling.has(host)) throw new Error(`HTTP ${cooling.get(host)} (the site asked for a pause; not asked again in this run)`);
  let res;
  for (let k = 0; ; k++) { // a connection that fails or times out is tried once more; the error then says why (ETIMEDOUT, ECONNRESET, ...)
    try { res = await publicFetch(url, { headers: { "user-agent": "TheYappiePro/1.0 (open-source news index)", ...(accept ? { accept } : {}) }, signal: AbortSignal.timeout(20000) }); break; }
    catch (e) { if (k >= 1 || e?.name === "AbortError" || e?.name === "TimeoutError") throw new Error("fetch failed" + (e?.cause?.code ? " (" + e.cause.code + ")" : e?.name === "TimeoutError" ? " (timeout)" : "")); await new Promise(r => setTimeout(r, 1000 + Math.random() * 1000)); }
  }
  if (res.status === 429 || res.status === 503) cooling.set(host, res.status);
  if (!res.ok) { try { await res.body?.cancel(); } catch { /* nothing to release */ } throw new Error("HTTP " + res.status); }
  return bodyText(res);
});
// A page or feed is read up to BODY_MAX bytes (the largest listing page in use is under 3 MB). A site that sends more, or a compressed stream that unpacks without end, is cut off there: before, the whole of it was read into memory, and one such answer could stop every run.
const BODY_MAX = 10e6;
async function bodyText(res) {
  if (Number(res.headers.get("content-length")) > BODY_MAX) { try { await res.body?.cancel(); } catch {} throw new Error("the page is too large"); }
  if (!res.body) return (await res.text()).slice(0, BODY_MAX);
  const reader = res.body.getReader(), parts = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > BODY_MAX) { try { await reader.cancel(); } catch {} throw new Error("the page is too large"); }
    parts.push(value);
  }
  // the page says how its text is encoded (a few older sites still send windows-1252); without that, or with a name this runtime does not know, UTF-8
  const named = /charset\s*=\s*["']?([\w.:-]+)/i.exec(res.headers.get("content-type") ?? "")?.[1];
  let dec; try { dec = new TextDecoder(named || "utf-8"); } catch { dec = new TextDecoder("utf-8"); }
  return dec.decode(Buffer.concat(parts));
}
// The author of a full-text story (The Yappie) links to the author's page on the publisher's own site, e.g. theyappie.com/author/shawnachen/. The address cannot be worked out from the name, so it is read from the story's own page:
// the link to /author/<name>/ on the story's site whose text is the author's name (or the only author link on the page). Returns the address, "" when the page names no author page, undefined when the page could not be read (tried again next run).
async function authorPage(storyUrl, name) {
  let html, origin; try { origin = new URL(storyUrl).origin; html = await getText(storyUrl, "text/html"); } catch { return undefined; }
  const links = [];
  for (const m of html.matchAll(/<a\b([^<>]*)>((?:(?!<a\b)[\s\S])*?)<\/a>/gi)) {
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(m[1])?.[1];
    let u; try { u = new URL(String(href).replace(/&amp;/g, "&"), origin); } catch { continue; }
    if (!href || u.origin !== origin || !/^\/author\/[^/]+\/?$/.test(u.pathname)) continue;
    links.push({ href: u.origin + u.pathname.replace(/\/?$/, "/"), text: clean(m[2]).replace(/^by\s+/i, "").toLowerCase() });
  }
  const want = String(name).trim().toLowerCase(), named = links.find(l => l.text === want), pages = [...new Set(links.map(l => l.href))];
  return (named ?? (pages.length === 1 ? { href: pages[0] } : null))?.href ?? "";
}
// A source is read one of four ways: an RSS/Atom "feed", a WordPress REST list ("wp"), the organization's own listing page ("page" plus a "link" pattern for its story links), or a listing page whose stories are JSON in a <script> tag ("page" plus "embedded").
// All three produce the same kind of record, so the filtering and tagging below is shared.
const MONTHS = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
const DATE_RE = new RegExp(`\\b(${MONTHS})\\.?\\s+(\\d{1,2}),?\\s+(20\\d\\d)\\b`, "i");
const PAGE_MAX = BACKFILL ? 5000 : 60; // a listing page shows a few dozen stories; its numbered pages, read by the backfill, add many more
function pageRecords(html, src) {
  if (src.skipComments) html = html.replace(/<!--[\s\S]*?-->/g, ""); // "skipComments": a listing that keeps a second, commented-out copy of each story link (New Jersey)
  const want = new RegExp(src.link), hits = [];
  // a link is "<a ...>" up to the next "</a>" with no other "<a" in between; without that last condition a page of unclosed "<a" was searched again from each one
  for (const m of html.matchAll(/<a\b([^<>]*)>((?:(?!<a\b)[\s\S])*?)<\/a>/gi)) {
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(m[1])?.[1];
    let u; try { u = new URL(String(href).replace(/&amp;/g, "&"), src.page); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || !want.test(u.pathname)) continue;
    if (src.attr && !new RegExp(src.attr).test(m[1])) continue; // "attr": only links whose own attributes match, to read one block of a busy page (HuffPost: the section's own list, not its "More from HuffPost" ad module)
    u.search = ""; u.hash = "";
    hits.push({ href: u.href, inner: m[2], at: m.index, end: m.index + m[0].length });
  }
  const keepMs = sinceFrom((isPolicy(src.kind) ? (cfg.policyKeepDays ?? 120) : (cfg.keepDays ?? 30)) * 864e5), found = new Map();
  hits.forEach((h, i) => {
    // The title is inside the link. The date is inside it too, or just after it and before the next story link.
    const after = html.slice(h.end, Math.min(h.end + 800, hits[i + 1]?.at ?? Infinity));
    // "before": card listings (Wix) put the date and the headline above a "Read more" button, so both are read from the page between the previous story link and this one
    const above = src.before ? html.slice(Math.max(hits[i - 1]?.end ?? 0, h.at - 3000), h.at) : "";
    const lastOf = (re, s) => [...s.matchAll(re)].at(-1);
    const title = src.before ? clean(lastOf(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi, above)?.[1] ?? "") : clean(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(h.inner)?.[1] ?? /<(div|span|p|strong)\b[^>]*class=["'][^"']*(?:title|heading)[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i.exec(h.inner)?.[2] ?? h.inner).replace(/\s*[↗→»›]+\s*$/, "");
    const near = src.before ? [h.inner] : [h.inner, after]; // with "before", what follows the link belongs to the next card
    let d = new Date(/<time\b[^>]*\bdatetime=["']([^"']+)["']/i.exec(near.join(" "))?.[1] ?? "");
    if (isNaN(d) && src.before) { const x = lastOf(new RegExp(DATE_RE.source, "gi"), clean(above)); if (x) d = new Date(`${x[1].slice(0, 3)} ${x[2]}, ${x[3]} 12:00:00 UTC`); }
    // a date that lies ahead is part of a headline ("Museum sets reopening date of January 23, 2027"), not the day the story was published, so the next date is tried; it is used only when there is no other
    if (isNaN(d)) { let ahead; for (const where of near) { const x = DATE_RE.exec(clean(where)); if (!x) continue; const t = new Date(`${x[1].slice(0, 3)} ${x[2]}, ${x[3]} 12:00:00 UTC`); if (t - Date.now() < 864e5) { d = t; break; } ahead ??= t; } if (isNaN(d) && ahead) d = ahead; }
    if (isNaN(d) && src.numericDates) for (const where of near) { const x = /\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/.exec(clean(where)); if (x) { d = new Date(Date.UTC(+x[3], +x[1] - 1, +x[2], 12)); break; } } // "numericDates": the listing writes dates as 09/23/2026
    // some listings show no dates at all; "idDate" names the part of the link that is a Mongo-style id (HuffPost: ..._n_<24 hex>), whose first 8 hex digits are the creation time in epoch seconds
    if (isNaN(d) && src.idDate) { const x = new RegExp(src.idDate).exec(h.href); if (x) d = new Date(parseInt(x[1].slice(0, 8), 16) * 1e3); }
    // the publisher's own summary: inside the link, or with "descAfter" the first paragraph after it (Interior's press-release list puts it under the headline), so a story that names the communities only in its summary is still found
    const dk = [...(src.descAfter ? h.inner + " " + after : h.inner).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(x => clean(x[1])).find(x => x.length >= 25) ?? "";
    // menus link to the same pages without a date, so a link counts once it has a title and a date
    if (title && !isNaN(d) && !found.has(h.href)) found.set(h.href, { title, d, dek: dk });
  });
  return [...found].filter(([, r]) => Date.now() - r.d < keepMs).sort((a, b) => b[1].d - a[1].d).slice(0, PAGE_MAX)
    .map(([link, r]) => ({ title: r.title, link, description: r.dek, pubDate: r.d.toISOString() }));
}
// Some listing pages (Next.js sites such as scmp.com) ship their stories as JSON inside a <script> tag instead of as links in the HTML.
// "embedded" names the three fields to read ({ "title": ..., "link": ..., "date": ... }); any object that has all three is a story. Dates may be ISO text or epoch seconds/milliseconds.
function embeddedRecords(html, src) {
  const e = src.embedded, found = new Map(), keepMs = sinceFrom((cfg.keepDays ?? 30) * 864e5);
  const walk = o => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== "object") return;
    if (typeof o[e.title] === "string" && typeof o[e.link] === "string" && o[e.date] != null && o[e.date] !== "") {
      let u; try { u = new URL(o[e.link], src.page); } catch { u = null; }
      const n = Number(o[e.date]), d = Number.isNaN(n) ? new Date(o[e.date]) : new Date(n > 1e11 ? n : n * 1e3), title = clean(o[e.title]);
      if (u && /^https?:$/.test(u.protocol) && title && !isNaN(d)) { u.search = ""; u.hash = ""; if (!found.has(u.href)) found.set(u.href, { title, d }); }
    }
    Object.values(o).forEach(walk);
  };
  // each <script ...> up to its own </script>, moving forward only (a page of script tags that are never closed is not searched again from each one)
  const open = /<script\b([^<>]*)>/gi, close = /<\/script\s*>/gi;
  for (let m; (m = open.exec(html));) {
    close.lastIndex = open.lastIndex; const c = close.exec(html); if (!c) break;
    const body = html.slice(open.lastIndex, c.index); open.lastIndex = close.lastIndex;
    if (!/application\/json/i.test(m[1]) && !/__NEXT_DATA__/.test(m[1])) continue;
    try { walk(JSON.parse(body)); } catch { /* not the data we want */ }
  }
  return [...found].filter(([, r]) => Date.now() - r.d < keepMs && r.d - Date.now() < 864e5).sort((a, b) => b[1].d - a[1].d).slice(0, PAGE_MAX)
    .map(([link, r]) => ({ title: r.title, link, description: "", pubDate: r.d.toISOString() }));
}
const pageText = new Map(); // two sources can read the same listing (CAPAC is in News and in Policy), so it is fetched once per run
// With BACKFILL=1 a source is read as far back as "keepFrom" (scripts/backfill.mjs): what its feed or page shows now, then older stories by whichever way the site allows.
let BF = null;
if (BACKFILL) {
  const { makeBackfill } = await import("./backfill.mjs");
  BF = makeBackfill({ from: new Date(FROM), get: getText, parseFeed: parseItems, itemDate: it => dateOf(it), itemLink: linkOf, pageRecords, cfg, only: process.env.BACKFILL_ONLY ? new RegExp(process.env.BACKFILL_ONLY, "i") : null });
}
async function records(src) {
  const base = await baseRecords(src);
  return BF && BF.applies(src) ? BF.deep(src, base) : base;
}
async function baseRecords(src) {
  if (src.wp) {
    let j; try { j = JSON.parse(await getText(src.wp, "application/json")); } catch (e) { throw e instanceof SyntaxError ? new Error("Not valid JSON") : e; }
    if (!Array.isArray(j)) throw new Error("Unexpected WordPress response");
    return j.map(p => ({ title: p.title?.rendered ?? "", link: p.link, description: p.excerpt?.rendered ?? "", pubDate: p.date_gmt ? p.date_gmt + "Z" : p.date }));
  }
  if (src.page) {
    if (!pageText.has(src.page)) pageText.set(src.page, getText(src.page, "text/html"));
    return src.embedded ? embeddedRecords(await pageText.get(src.page), src) : pageRecords(await pageText.get(src.page), src);
  }
  let list = await feedItems(src.feed), last = list;
  // "pages": a WordPress feed lists 10 stories a page (feed/?paged=2). The next pages are read, up to this many in all, until a page reaches back past the days the source's stories are kept (a story that is new always sits on page 1).
  const floor = Date.now() - keepOf({ s: src.asName ?? src.name });
  for (let p = 2; p <= (src.pages ?? 1) && last.length; p++) {
    if (Math.min(...last.map(it => dateOf(it).getTime()).filter(t => !isNaN(t))) < floor) break;
    const u = new URL(src.feed); u.searchParams.set("paged", p);
    const known = new Set(list.map(linkOf));
    try { last = await feedItems(u.href); } catch { break; } // past the last page, or a page that cannot be read: the pages read so far are used
    if (!last.some(it => !known.has(linkOf(it)))) break; // a site that ignores ?paged= sends the first page again: nothing new, so stop
    list = list.concat(last);
  }
  const seenLink = new Set();
  return list.filter(it => { const l = linkOf(it); if (seenLink.has(l)) return false; seenLink.add(l); return true; }); // a story published while the pages were read can appear on two of them
}
async function feedItems(url) { return parseItems(await getText(url)); }
function parseItems(text) {
  // A site that sends a web page where its feed should be (an error page, a "checking your browser" page, the page a removed feed redirects to) is "Not a feed" also when the page is one the XML reader
  // gives up on: its own message ("Maximum nested tags exceeded") said nothing about the cause and was not retried like the passing fault it usually is.
  let x; try { x = parser.parse(text); } catch (e) { throw new Error(/<(?:rss|feed|rdf:RDF)[\s>]/i.test(String(text).slice(0, 5000)) ? `The feed could not be read (${String(e?.message ?? e).slice(0, 80)})` : "Not a feed"); }
  if (!x.rss && !x.feed && !x["rdf:RDF"]) throw new Error("Not a feed");
  const raw = x.rss?.channel?.item ?? x.feed?.entry ?? x["rdf:RDF"]?.item ?? [];
  return Array.isArray(raw) ? raw : [raw];
}
// Feeds from Hawaii, Alaska, Guam and American Samoa write their time zone as letters (HST, AKST, ChST, SST), which the runtime does not read as a date; the letters become the offset they stand for.
const ZONES = { HST: "-1000", HDT: "-0900", AKST: "-0900", AKDT: "-0800", CHST: "+1000", SST: "-1100" };
const dateOf = it => new Date(tx(it.pubDate ?? it.published ?? it.updated ?? it["dc:date"]).trim().slice(0, 80).replace(/\s\(?(HST|HDT|AKST|AKDT|ChST|SST)\)?$/i, (_, z) => " " + ZONES[z.toUpperCase()]));
// "excludeCategories" on a source drops its stories that carry one of those categories (an RSS <category>, matched without regard to case). The stored copy of such a story, if an earlier run kept it, is dropped too.
const catsOf = it => [it.category].flat().filter(c => c != null).map(c => normName(tx(c) || c?.["@_term"] || c?.["@_label"])).filter(Boolean);
const skippedCat = [], catDropIds = new Set();
const idOf = (kind, u) => createHash("sha1").update(isOrg(kind) && isGov(u) ? "statement:" + u : u).digest("hex").slice(0, 12);

// A headline set entirely in capitals (APIAHF writes its press releases that way) reads as shouting in a list, so it gets ordinary capitalisation; acronyms, initialisms and anything with a number stay as written.
const KEEP_CAPS = /^(?:AAPI|AANHPI|NHPI|APIAHF|ACA|HHS|CMS|OMB|DOJ|DHS|ICE|USCIS|LEP|MMR|FY\d*|U\.?S\.?A?|SCSEP|NAPCA|IDIC|LGBTQ\+?|DACA|TPS|SNAP|WIC|HIV|AIDS|COVID(?:-19)?|DEI|FDA|CDC|NIH|EPA|FCC|FEMA|NAACP|UN|EU|AFL-CIO|HBCU|AAPCHO|SEARAC|NAKASEC|NQAPIA|NCAPA|APALA|CAAM|AAJC|AAFE|AAPIP|OHA|API|IRS|SSA|DC|NYC|NCAPIP|NAPAWF|JACL|OCA|NAPABA|CAPAC|TAAF|AANHPIS?|NHPIS?|AAPIS?)$/;
const LOWER_WORD = /^(?:of|the|for|to|in|on|and|a|an|or|at|by|under|with|as|from|into)$/i;
const calmCaps = t => {
  if (t !== t.toUpperCase() || t.replace(/[^A-Za-z]/g, "").length < 12) return t;
  const parts = t.split(/(\s+)/), last = parts.length - 1;
  return parts.map((w, i) => {
    const core = w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
    if (!core || /\d/.test(core) || KEEP_CAPS.test(core)) return w;
    const low = w.toLowerCase();
    return i > 0 && i < last - 1 && LOWER_WORD.test(core) ? low : low.replace(/(^|[-(“"‘])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  }).join("").replace(/^[^A-Za-z]*[a-z]/, c => c.toUpperCase());
};
const SRC_ITEMS_MAX = 300, HEAD_MAX = 300, LINK_MAX = 2000, NAME_MAX = 120;
async function pull(src) {
  const caseRe = src.skipTitle ? new RegExp(src.skipTitle, "i") : null;
  const onTopic = src.match === "communityPattern" ? COMMUNITY : src.match ? new RegExp(src.match, "i") : AAPI; // "match": the source's own relevance pattern, used with "filter" in place of the general one (Pew writes "Asians", not "AAPI"); "communityPattern" uses the pattern in sources.json that names the communities themselves, without bare place names (Hawaii, Guam), for governors and attorneys general whose coalitions list states
  const out = [], exCat = new Set((src.excludeCategories ?? []).map(normName));
  // "dropTitle" / "dropLink": items of this source whose headline / address match are not wanted (a commission's meeting notices, a caucus's photo albums)
  const dropT = src.dropTitle ? new RegExp(src.dropTitle, "i") : null, dropL = src.dropLink ? new RegExp(src.dropLink, "i") : null;
  // A source lists a few dozen stories; one that suddenly lists thousands (a broken or taken-over feed) is read up to SRC_ITEMS_MAX, newest first as feeds are written. A backfill reads everything it finds.
  const all = await records(src), list = BACKFILL || all.length <= SRC_ITEMS_MAX ? all : all.slice(0, SRC_ITEMS_MAX);
  if (list.length < all.length) console.warn(`${src.name}: lists ${all.length} items; only the first ${SRC_ITEMS_MAX} were read.`);
  let bad = 0, why = "";
  for (const it of list) try { // one item that cannot be read (a title that is not text, say) is left out; before, it lost the whole source for as long as it was listed
    const G = !!(src.google || it._g); // a Google News result: the source is a Google search, or the backfill found this story of an ordinary source through Google News ("_g")
    let h = clean(it.title), s = src.name, pubName = "";
    if (G) {
      const pub = clean(it.source).slice(0, NAME_MAX);
      if (pub) { pubName = pub; if (src.google) s = pub; if (h.endsWith(" - " + pub)) h = h.slice(0, -(pub.length + 3)); } // a story of an ordinary source keeps the source's own name
      if (src.asName) s = src.asName; // e.g. show Google News results from nbcnews.com as "NBC Asian America"
    }
    if (src.titleStrip) h = h.replace(new RegExp(src.titleStrip, "gi"), "").replace(/\s+/g, " ").trim(); // "titleStrip": a pattern removed from every headline of this source (a date or a release number the listing puts in the link text)
    const ph = G ? bareHost(hostOf(it.source?.["@_url"] ?? "")) : "";
    if (G) { // some outlets end their own headlines with their name ("... | News18", "... - guampdn.com"), which Google News then repeats: one such ending is removed when it is this outlet's name or site
      const tail = /^(.+\S)\s+[|\u2013\u2014-]\s+([^|\u2013\u2014]{2,60})$/.exec(h), names = new Set([pubName, s, src.asName, ph, noTld(ph)].flatMap(n => n ? [normName(n), normName(rnS(n))] : []).filter(Boolean));
      if (tail && (names.has(normName(tail[2])) || names.has(normName(rnS(tail[2].trim()))))) h = tail[1];
    }
    h = calmCaps(h);
    if (h.length > HEAD_MAX) h = h.slice(0, HEAD_MAX - 1).replace(/\s+\S*$/, "") + "…"; // no headline is this long; a broken feed's would fill the page
    const u0 = safeUrl(linkOf(it)), uGiven = src.noQuery ? u0.replace(/[?#].*$/, "") : u0, u = untrack(uGiven);
    if (u.length > LINK_MAX) continue;
    if (src.google && lookAlike(s, ph)) { lookLog.push(`${s}: ${ph}`); s = ph; pubName = ph; }
    if (ph) learnHost(s, ph); // learned before the block check, so a stored story from a blocked publisher can be recognised later
    if (hostBlocked(hostOf(u)) || hostBlocked(ph) || nameBlocked(pubName) || ownerBlocked(pubName)) continue;
    if ((dropT && dropT.test(h)) || (dropL && dropL.test(u))) continue;
    if (exCat.size && catsOf(it).some(c => exCat.has(c))) { if (u) catDropIds.add(idOf(src.kind, uGiven)); skippedCat.push(s + ": " + h); continue; }
    const raw = G || src.titleOnly ? "" : clean(src.bodyText ? (it.description || it.summary || it["content:encoded"]) : (it.description ?? it.summary ?? it["content:encoded"])).slice(0, 300); // used only for filtering/tagging; "bodyText" falls back to the post text when the feed's description is empty (SCOTUSblog); "titleOnly": the feed's excerpt is only a letterhead (the Hawaii governor's releases begin with the names of the governor and of the department's head, which matched "kanaka" and filed a hunting notice under Elections), so a release is judged by its headline alone
    const m = G ? "" : dek(it.description ?? it.summary, h);
    const gov = isPolicy(src.kind), rl = gov ? (relOf(h + " " + raw) || (src.filter ? "" : "n")) : "";
    if (!gov && caseRe && caseRe.test(h)) continue; // on a news source skipTitle drops pages that are not stories (an author page or an archive index that a search returns)
    // a government source must be on a .gov address unless it is marked "official" (a state commission whose own site is a .org); "communityOnly" keeps only the items that name the communities, not those found through a related issue; "match" (a pattern) keeps only the items whose headline or text also match it, for an office whose every release mentions its own state (Hawaii)
    if (!h || !u || (gov && ((!isGov(u) && !src.official) || !rl || (src.communityOnly && rl !== "n") || (src.match && !onTopic.test(h + " " + raw)))) || (!gov && src.filter && !it._g && !onTopic.test(h + " " + raw))) continue; // a story found through Google News by the AAPI words was matched on its whole text, so the headline alone is not tested again
    if (gov && rl === "i" && caseRe && caseRe.test(h)) continue; // individual court cases are not policy; releases that name the communities stay
    if (!isEnglish(h + " " + raw)) { skippedLang.push(s + ": " + h); continue; }
    if (!isOrg(src.kind) && abroadOnly(h + " " + raw)) { skipped.push(s + ": " + h); continue; }
    let d = dateOf(it);
    if (isNaN(d) || d > Date.now() + 864e5) d = new Date();
    const full = src.fullText ? cleanBody(tx(it["content:encoded"] ?? it.content)) : "";
    // a .gov statement can also be in the Policy tracker, so it gets an id of its own here
    const item = { id: idOf(src.kind, uGiven), d: d.toISOString(), s, h, m, u, g: G ? 1 : 0, ...(ph ? { ph } : {}), ...(gov && src.official ? { of: 1 } : {}), k: src.kind ?? kindOf(s), ...(rl ? { rl } : {}), ...TG.all(h, raw + " " + clean(full, 80000).slice(0, 4000), d, gov ? "GOVERNMENT" : undefined) };
    if (full) { const img = heroOf(it, full); item.v = 1; item.art = { by: clean(it["dc:creator"] ?? it.author?.name).slice(0, NAME_MAX), img, body: tidyBody(full, img) }; }
    out.push(item);
  } catch (e) { bad++; why ||= String(e?.message ?? e); }
  if (bad) console.warn(`${src.name}: ${bad} item${bad > 1 ? "s" : ""} could not be read and ${bad > 1 ? "were" : "was"} left out (${why}).`);
  return out;
}

const sentences = (abs, max = 280) => { const sents = abs.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [abs]; let m = ""; for (const t of sents) { if ((m + t).trim().length > max) break; m = (m + t).trim() + " "; } return plainTerms(m.trim()); };
// A backfill reads the government sources back to "keepFrom" in one go: the whole period, bigger pages, and a bigger share of the API allowance (sources.json "backfill.gov"). Closed comment periods count too, because the aim is the year's record, not what is open now.
const GOVB = BACKFILL ? (cfg.backfill?.gov ?? {}) : {}, FROM_DAY = Number.isNaN(FROM) ? "" : new Date(FROM).toISOString().slice(0, 10);
if (BACKFILL) LIM.left = GOVB.apiRequests ?? 600;
const FRFIELDS = ["title", "abstract", "type", "subtype", "html_url", "publication_date", "signing_date", "executive_order_number", "comments_close_on", "agency_names", "document_number"];
const isDay = s => /^\d{4}-\d\d-\d\d$/.test(s ?? "") && !Number.isNaN(Date.parse(s + "T00:00:00Z")); // "2026-13-45" looks like a day and is not one
// Comment periods close at 11:59 p.m. Eastern time. Regulations.gov gives that moment in UTC ("2026-12-15T04:59:59Z" is the end of December 14), so the day is read in Eastern time; taking the first ten characters showed every deadline a day late.
// "Today" is the Eastern day as well: by the UTC calendar a deadline counted as passed from 7 or 8 in the evening of its last day.
const ET_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const dayET = v => { if (typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v)) return isDay(v) ? v : ""; const d = new Date(v); return isNaN(d) ? "" : ET_DAY.format(d); };
const todayET = () => dayET(new Date());
async function frGet(api, params) {
  if (tooLong()) throw new Error("not asked: this run was taking too long");
  const q = new URLSearchParams(params);
  for (const t of params._types ?? []) q.append("conditions[type][]", t);
  q.delete("_types");
  for (const f of FRFIELDS) q.append("fields[]", f);
  const res = await fetch((api ?? "https://www.federalregister.gov/api/v1/documents.json") + "?" + q, { headers: GOV_UA, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return (await res.json()).results ?? [];
}
// Federal Register (free API, no key). Rules and notices: documents that name AAPI communities, plus rules that touch a related issue and are still open for comment.
// The API has no filter on the comment deadline, so that check is made here.
async function pullFR(fr) {
  const since = BACKFILL ? FROM_DAY : new Date(Date.now() - (fr.days ?? 45) * 864e5).toISOString().slice(0, 10), today = todayET();
  const perTerm = BACKFILL ? (GOVB.frPerTerm ?? 500) : (fr.perTerm ?? 40), maxPages = BACKFILL ? (GOVB.frPages ?? 8) : (fr.pages ?? 4);
  const skip = fr.skipTitle ? new RegExp(fr.skipTitle, "i") : null, out = new Map();
  const passes = [...(fr.terms ?? []).map(t => [t, "n"]), ...(fr.issueTerms ?? []).map(t => [t, "i"])];
  for (const [term, via] of passes) {
    const params = { per_page: String(perTerm), order: "newest", "conditions[term]": term, "conditions[publication_date][gte]": since };
    if (via === "i") params._types = ["RULE", "PRORULE"];
    const rows = [];
    for (let page = 1, kept = 0; page <= maxPages; page++) { // boilerplate notices (skipTitle) must not use up the per-term allowance
      const got = await frGet(fr.api, { ...params, page: String(page) });
      rows.push(...got); kept += got.filter(r => !(skip && skip.test(clean(r.title)))).length;
      if (got.length < perTerm || (!BACKFILL && kept >= perTerm)) break; // a backfill reads every page of the period
    }
    for (const r of rows) {
      const h = clean(r.title), u = safeUrl(r.html_url), abs = clean(r.abstract), ag = (r.agency_names ?? []).slice(0, 2).join(" / ");
      const dl = isDay(r.comments_close_on) ? r.comments_close_on : "";
      const rl = AAPI.test(h + " " + abs) ? "n" : (via === "i" && (BACKFILL || dl >= today) && ISSUE.test(h + " " + abs + " " + ag)) ? "i" : ""; // normally a related-issue rule is listed only while it is open for comment
      if (!h || !u || !isGov(u) || out.has(u) || (skip && skip.test(h)) || !rl) continue;
      const d = new Date((r.publication_date ?? "") + "T12:00:00Z");
      if (r.document_number) FR_DOCS.add(r.document_number);
      out.set(u, { id: createHash("sha1").update(u).digest("hex").slice(0, 12), d: isNaN(d) ? new Date().toISOString() : d.toISOString(), s: "Federal Register", h, m: sentences(abs), u, g: 0, k: "official", ty: r.type ?? "", ag, rl, ...(dl ? { dl } : {}), ...TG.all(h, abs, d, "GOVERNMENT") });
    }
  }
  return [...out.values()];
}

// Executive actions: executive orders, proclamations and memoranda from the Federal Register's presidential documents.
// A document found through an AAPI term is marked "n" (names communities); one found only through an issue term is "i" (related issue).
async function pullExec(ex) {
  const since = BACKFILL ? FROM_DAY : new Date(Date.now() - (ex.days ?? 120) * 864e5).toISOString().slice(0, 10), out = new Map(), skipI = ex.skipTitle ? new RegExp(ex.skipTitle, "i") : null;
  for (const [via, terms] of [["n", ex.terms ?? []], ["i", ex.issueTerms ?? []]]) for (const term of terms) {
    const params = { per_page: String(BACKFILL ? (GOVB.execPerTerm ?? 500) : (ex.perTerm ?? 40)), order: "newest", "conditions[term]": term, "conditions[publication_date][gte]": since, _types: ["PRESDOCU"] };
    for (const r of await frGet(ex.api, params)) {
      const h = clean(r.title), u = safeUrl(r.html_url);
      if (!h || !u || !isGov(u)) continue;
      if (via === "i" && skipI && skipI.test(h)) continue; // observances such as "Citizenship Day" are not policy; skipTitle applies to related-issue matches only
      if (via === "i" && !(AAPI.test(h + " " + clean(r.abstract)) || ISSUE.test(h + " " + clean(r.abstract)))) continue; // a full-text hit deep in a ceremonial proclamation is not a policy on the issue
      const prev = out.get(u); if (prev) { if (via === "n") prev.rl = "n"; continue; }
      const ty = r.executive_order_number ? "Executive Order " + r.executive_order_number : (clean(r.subtype) || "Presidential document");
      const d = new Date((r.signing_date || r.publication_date || "") + "T12:00:00Z"), abs = clean(r.abstract);
      out.set(u, { id: createHash("sha1").update(u).digest("hex").slice(0, 12), d: isNaN(d) ? new Date().toISOString() : d.toISOString(), s: "Federal Register", h, m: sentences(abs), u, g: 0, k: "order", ty, ag: "Executive Office of the President", rl: via, ...TG.all(h, abs, d, "GOVERNMENT") });
    }
  }
  return [...out.values()];
}

// Congress.gov API (free api.data.gov key from https://api.congress.gov/sign-up/, read from API_DATA_GOV_KEY or CONGRESS_API_KEY). Bills whose title or CRS summary names AAPI communities, or whose title touches a related issue.
const BILLS = { HR: ["house-bill", "H.R."], S: ["senate-bill", "S."], HJRES: ["house-joint-resolution", "H.J.Res."], SJRES: ["senate-joint-resolution", "S.J.Res."], HCONRES: ["house-concurrent-resolution", "H.Con.Res."], SCONRES: ["senate-concurrent-resolution", "S.Con.Res."], HRES: ["house-resolution", "H.Res."], SRES: ["senate-resolution", "S.Res."] };
const ordinal = n => n + (["th", "st", "nd", "rd"][(n % 100 >> 3) ^ 1 && n % 10 < 4 ? n % 10 : 0]);
async function pullBills(cg) {
  if (!API_KEY) return null;
  const api = (process.env.CONGRESS_API ?? cg.api ?? "https://api.congress.gov/v3").replace(/\/$/, "");
  const cong = cg.congress ?? Math.floor((new Date().getUTCFullYear() - 1789) / 2) + 1;
  const from = new Date(BACKFILL ? FROM : Date.now() - (cg.days ?? 10) * 864e5).toISOString().replace(/\.\d+Z$/, "Z");
  const pages = async (path, field) => {
    const rows = [];
    for (let p = 0; p < (BACKFILL ? (GOVB.congressPages ?? 60) : (cg.maxPages ?? 6)); p++) {
      const q = new URLSearchParams({ format: "json", limit: "250", offset: String(p * 250), fromDateTime: from, sort: "updateDate desc" }), url = `${api}/${path}/${cong}?${q}`;
      if (!canAsk(url)) break;
      let got; try { got = (await keyed(url))[field] ?? []; } catch (e) { throw new Error(`${path}: ${e.message}`); }
      rows.push(...got);
      if (got.length < 250) break;
    }
    return rows;
  };
  const found = new Map();
  const note = (b, text, act, actDate, upd) => {
    const type = String(b.type ?? "").toUpperCase(), kind = BILLS[type], number = String(b.number ?? "").replace(/\D/g, ""), h = clean(b.title);
    if (!kind || !number || !h) return;
    const rl = AAPI.test(h + " " + text) ? "n" : ISSUE.test(h) ? "i" : "";
    if (!rl) return;
    const id = type + number, e = found.get(id) ?? { id, type, number, kind, h, rl: "", m: "", la: "", d: "", chamber: /^s/i.test(b.originChamber ?? type) ? "Senate" : "House" };
    if (rl === "n" || !e.rl) e.rl = rl;
    if (text && !e.m) { e.m = sentences(text); e.text = text.slice(0, 4000); }
    const when = actDate || upd || "";
    if (when > e.d) { e.d = when; if (act) e.la = clean(act).slice(0, 200); }
    found.set(id, e);
  };
  for (const b of await pages("bill", "bills")) note(b, "", b.latestAction?.text, b.latestAction?.actionDate, b.updateDate);
  for (const sm of await pages("summaries", "summaries")) note(sm.bill ?? {}, clean(sm.text, 400000), sm.actionDesc, sm.actionDate, sm.updateDate);
  return [...found.values()].map(e => {
    const u = `https://www.congress.gov/bill/${ordinal(cong)}-congress/${e.kind[0]}/${e.number}`, d = new Date(e.d.length > 10 ? e.d : (e.d || new Date().toISOString().slice(0, 10)) + "T12:00:00Z");
    return { id: createHash("sha1").update(u).digest("hex").slice(0, 12), d: isNaN(d) ? new Date().toISOString() : d.toISOString(), s: "Congress.gov", h: e.h, m: e.m, u, g: 0, k: "bill", ty: `${e.kind[1]} ${e.number}`, ag: e.chamber, rl: e.rl, ...(e.la ? { la: e.la } : {}), ...TG.all(e.h, e.text ?? "", d, "GOVERNMENT") };
  });
}

// Open States API v3 (free key from https://open.pluralpolicy.com/accounts/profile/, read from OPENSTATES_API_KEY): state bills whose title or summary names AAPI communities. A free key allows only a modest number of
// requests, so a run asks about each term for at most maxPages pages, spaces its requests out, and the whole check happens only every everyMinutes (the time of the last check is kept in data/openstates-state.json).
const OS_KEY = process.env.OPENSTATES_API_KEY || "";
const NO_OS_KEY = "skipped: no API key set (OPENSTATES_API_KEY)";
const STATE_CODE = new Map(TAXO.states.map(([k, n]) => [n.toLowerCase(), k]));
if (STATE_CODE.has("washington, d.c.")) STATE_CODE.set("district of columbia", STATE_CODE.get("washington, d.c.")); // Open States calls it the District of Columbia
async function pullStateBills(os) {
  if (!OS_KEY) return null;
  const stFile = join(dirname(OUT), "openstates-state.json"), every = (os.everyMinutes ?? 180) * 60000, now0 = Date.now();
  let last = 0; if (!BACKFILL) { try { last = Date.parse(JSON.parse(await readFile(stFile, "utf8")).at) || 0; } catch {} }
  // between checks nothing is asked and the source's line stays as the last check left it (it used to carry "checked N minutes ago", which made every run rewrite the feed file)
  if (last && now0 >= last && now0 - last < every) { const r = []; r.idle = Math.round(every / 60000); console.log(`Open States: checked ${Math.max(1, Math.round((now0 - last) / 60000))} minutes ago; the next check is in about ${Math.max(1, Math.round((every - (now0 - last)) / 60000))} minutes.`); return r; }
  const api = (process.env.OPENSTATES_API ?? os.api ?? "https://v3.openstates.org").replace(/\/$/, "");
  const since = new Date(BACKFILL ? FROM : now0 - (os.days ?? 14) * 864e5).toISOString().slice(0, 10);
  const delay = Number(process.env.OPENSTATES_DELAY_MS ?? os.delayMs ?? 7000), sleep = ms => ms > 0 ? new Promise(r => setTimeout(r, ms)) : null;
  let left = BACKFILL ? (os.backfillRequests ?? 120) : (os.maxRequests ?? 12), stopped = "", perPage = os.perPage ?? 20, asked = 0;
  const found = new Map();
  const keep = b => {
    const h = calmCaps(clean(b.title)), ab = clean((Array.isArray(b.abstracts) ? b.abstracts : []).map(a => a?.abstract).find(Boolean) ?? ""), u = String(b.openstates_url ?? ""), ident = clean(b.identifier);
    if (!h || !ident || !/^https:\/\/openstates\.org\//i.test(u) || found.has(u)) return;
    if (!AAPI.test(h + " " + ab)) return; // the search matches the whole text of a bill; only a bill whose title or summary names the communities is listed
    const name = clean(b.jurisdiction?.name), code = STATE_CODE.get(name.toLowerCase()) ?? "", when = String(b.latest_action_date || b.updated_at || "").slice(0, 10);
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(when) ? when + "T12:00:00Z" : Date.now());
    found.set(u, { id: createHash("sha1").update(u).digest("hex").slice(0, 12), d: isNaN(d) ? new Date().toISOString() : d.toISOString(), s: "Open States", h, m: sentences(ab), u, g: 0, k: "statebill", ty: ident.slice(0, 40), ag: name, rl: "n",
      ...(b.latest_action_description ? { la: clean(b.latest_action_description).slice(0, 200) } : {}), ...TG.all(h, ab, d, "GOVERNMENT"), ...(code ? { st: [code] } : {}) });
  };
  terms: for (const term of os.terms ?? ["Asian American", "Pacific Islander", "Native Hawaiian", "AAPI", "Hmong"]) {
    for (let page = 1; page <= (os.maxPages ?? 2); page++) {
      if (left <= 0) { stopped ||= "stopped early: this run's request budget is used up"; break terms; }
      if (tooLong()) { stopped ||= TOO_LONG; break terms; }
      left--; if (asked++) await sleep(delay);
      const q = new URLSearchParams({ q: term, updated_since: since, per_page: String(perPage), page: String(page) }); q.append("include", "abstracts");
      let res = await keyFetch(`${api}/bills?${q}`, { headers: { ...GOV_UA, "x-api-key": OS_KEY }, signal: AbortSignal.timeout(30000) });
      if (res.status === 422 && perPage > 10) { perPage = 10; q.set("per_page", "10"); await sleep(delay); res = await keyFetch(`${api}/bills?${q}`, { headers: { ...GOV_UA, "x-api-key": OS_KEY }, signal: AbortSignal.timeout(30000) }); }
      if (res.status === 429) { stopped = "stopped early: rate limited (HTTP 429)"; break terms; }
      if (res.status === 401 || res.status === 403) throw new Error(`the API key was refused (HTTP ${res.status})`);
      if (!res.ok) throw new Error("bills: HTTP " + res.status);
      const j = await res.json(), rows = Array.isArray(j.results) ? j.results : [];
      rows.forEach(keep);
      if (page >= (Number(j.pagination?.max_page) || 1) || !rows.length) break;
    }
  }
  try { await mkdir(dirname(stFile), { recursive: true }); await writeFile(stFile, JSON.stringify({ at: new Date().toISOString(), requests: asked }) + "\n"); } catch {}
  const out = [...found.values()]; if (stopped) out.note = stopped; return out;
}

// Regulations.gov (API v4): documents that are open for comment right now. The list view carries no summary, so relevance is judged on the title.
// Federal Register documents already listed by pullFR (same document number) are not repeated.
async function pullRegs(rg) {
  if (!API_KEY) return null;
  const api = (rg.api ?? "https://api.regulations.gov/v4").replace(/\/$/, ""), today = todayET(), fr = cfg.federalRegister ?? {};
  const skipRe = rg.skipTitle ?? fr.skipTitle, skip = skipRe ? new RegExp(skipRe, "i") : null, out = new Map();
  const passes = [...(rg.terms ?? fr.terms ?? []).map(t => [t, "n"]), ...(rg.issueTerms ?? fr.issueTerms ?? []).map(t => [t, "i"])];
  // normally only documents open for comment right now; a backfill takes every document posted since "keepFrom" (a notice found only through a related-issue word is left out, there are too many)
  const size = BACKFILL ? 250 : (rg.pageSize ?? 25);
  for (const [term, via] of passes) for (let pg = 1; pg <= (BACKFILL ? (GOVB.regsPages ?? 4) : 1); pg++) {
    const q = BACKFILL ? { "filter[searchTerm]": term, "filter[postedDate][ge]": FROM_DAY, sort: "-postedDate", "page[size]": String(size), "page[number]": String(pg) } : { "filter[searchTerm]": term, "filter[commentEndDate][ge]": today, sort: "-postedDate", "page[size]": String(size) };
    const url = api + "/documents?" + new URLSearchParams(q);
    if (!canAsk(url)) break;
    const rows = (await keyed(url)).data ?? [];
    for (const r of rows) {
      const a = r.attributes ?? {}, h = clean(a.title), u = safeUrl(`https://www.regulations.gov/document/${r.id}`), dl = a.commentEndDate ? dayET(a.commentEndDate) : "";
      const rl = AAPI.test(h) ? "n" : (via === "i" && ISSUE.test(h) && !(BACKFILL && a.documentType === "Notice")) ? "i" : "";
      if (!h || !u || out.has(u) || a.withdrawn || !rl || (!BACKFILL && dl < today) || !["Proposed Rule", "Rule", "Notice"].includes(a.documentType) || (a.frDocNum && FR_DOCS.has(a.frDocNum)) || (skip && skip.test(h))) continue;
      const d = new Date(a.postedDate ?? Date.now());
      out.set(u, { id: createHash("sha1").update(u).digest("hex").slice(0, 12), d: isNaN(d) ? new Date().toISOString() : d.toISOString(), s: "Regulations.gov", h, m: "", u, g: 0, k: "official", ty: a.documentType, ag: clean(a.agencyId), rl, ...(dl ? { dl } : {}), ...TG.all(h, "", d, "GOVERNMENT") });
    }
    if (rows.length < size) break;
  }
  return [...out.values()];
}

// GovInfo search API: public laws, congressional hearings, committee reports and GAO reports whose TITLE names the communities or a related issue.
const GI = { PLAW: ["bill", "Public Law"], CHRG: ["hearing", "Hearing"], CRPT: ["hearing", "Committee report"], GAOREPORTS: ["hearing", "GAO report"] };
const SMALL = /\b(Of|The|For|To|In|On|And|A|An|Or|At|By|Under|With)\b(?!$)/g;
const titleCase = t => t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s(\-:"])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(SMALL, w => w.toLowerCase()).replace(/^./, c => c.toUpperCase()) : t;
async function pullGovInfo(gi) {
  if (!API_KEY) return null;
  const api = (gi.api ?? "https://api.govinfo.gov").replace(/\/$/, ""), fr = cfg.federalRegister ?? {}, cols = (gi.collections ?? Object.keys(GI)).filter(c => GI[c]);
  const since = BACKFILL ? FROM_DAY : new Date(Date.now() - (gi.days ?? 120) * 864e5).toISOString().slice(0, 10), out = new Map();
  for (const [via, terms] of [["n", gi.terms ?? fr.terms ?? []], ["i", gi.issueTerms ?? fr.issueTerms ?? []]]) {
    if (!terms.length || !cols.length) continue;
    const query = `collection:(${cols.join(" OR ")}) AND publishdate:range(${since},) AND title:(${terms.join(" OR ")})`;
    for (let page = 0, mark = "*"; page < (BACKFILL ? (GOVB.govinfoPages ?? 20) : (gi.maxPages ?? 2)); page++) {
      if (!canAsk(api)) break;
      const j = await keyed(api + "/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, pageSize: 100, offsetMark: mark, sorts: [{ field: "publishdate", sortOrder: "DESC" }], historical: false, resultLevel: "default" }) });
      for (const r of j.results ?? []) {
        const meta = GI[r.collectionCode], h = titleCase(clean(r.title)), pid = String(r.packageId ?? ""), u = safeUrl(`https://www.govinfo.gov/app/details/${pid}`);
        const rl = AAPI.test(h) ? "n" : (via === "i" && ISSUE.test(h)) ? "i" : "";
        if (!meta || !h || !u || !pid || out.has(u) || !rl) continue;
        const auth = [].concat(r.governmentAuthor ?? []).join(" "), ag = /senate/i.test(auth) ? "Senate" : /house/i.test(auth) ? "House" : r.collectionCode === "GAOREPORTS" ? "GAO" : "";
        let ty = meta[1], m;
        if (r.collectionCode === "PLAW" && (m = pid.match(/^PLAW-(\d+)publ(\d+)$/))) ty = `Public Law ${m[1]}-${m[2]}`;
        if (r.collectionCode === "CRPT" && (m = pid.match(/^CRPT-(\d+)([hse])rpt(\d+)$/))) ty = `${m[2].toUpperCase()}. Rept. ${m[1]}-${m[3]}`;
        const d = new Date((r.dateIssued ?? "") + "T12:00:00Z");
        out.set(u, { id: createHash("sha1").update(u).digest("hex").slice(0, 12), d: isNaN(d) ? new Date().toISOString() : d.toISOString(), s: "GovInfo", h, m: "", u, g: 0, k: meta[0], ty, ag, rl, ...(r.collectionCode === "PLAW" ? { la: "Became law" } : {}), ...TG.all(h, "", d, "GOVERNMENT") });
      }
      if ((j.results ?? []).length < 100 || !j.offsetMark) break;
      mark = j.offsetMark;
    }
  }
  return [...out.values()];
}

let old = [], oldSources = [], oldTaxo = null, oldHubs = null, oldGenerated = NaN;
// Only a missing file means "no stories yet". A feed file that cannot be read (cut short by a bad merge or a hand edit) must stop the run: carrying on would write a nearly empty feed over a year of stories and delete their article files.
try { const prev = JSON.parse(await readFile(OUT, "utf8")); if (!prev || typeof prev !== "object" || !Array.isArray(prev.items)) throw new Error("it has no list of items"); old = prev.items; oldSources = Array.isArray(prev.sources) ? prev.sources : []; oldTaxo = prev.taxo ?? null; oldHubs = prev.hubs ?? null; oldGenerated = Date.parse(prev.generated); }
catch (e) { if (e.code !== "ENOENT") { console.error(`${OUT} cannot be read (${e.message}); stopping so the stored stories are not replaced by an empty feed. Restore the file from the repository's history.`); process.exit(1); } }
// Built-in topics and communities the owner removed at the last update and has restored since: stories that fit them go back to them (the page's feed.json records what was removed).
const offNow = A.settings.builtin, nowOff = (f, key) => new Set(Object.keys(offNow[f] ?? {}).filter(k => offNow[f][k].off)), wasOff = (key) => new Set(Array.isArray(oldTaxo?.off?.[key]) ? oldTaxo.off[key] : []);
const BACK_T = new Set([...wasOff("t")].filter(k => !nowOff("topics").has(k) && TG.valid.has(k))), BACK_CM = new Set([...wasOff("c")].filter(k => !nowOff("communities").has(k) && VALID_CM.has(k)));
const PEND_MAX = cfg.pendingMax ?? 500;
const status = [], fresh = [];
const foreignSources = cfg.sources.filter(s => s.enabled !== false && !s.google && hostForeign(hostOf(s.feed ?? s.page ?? s.wp)));
if (foreignSources.length) console.log("Skipped (source is on a non-U.S. domain): " + [...new Set(foreignSources.map(s => s.name))].join(", "));
const blockedSources = cfg.sources.filter(s => s.enabled !== false && ownerBlocked(s.asName ?? s.name));
if (blockedSources.length) { const n = new Set(blockedSources.map(s => s.asName ?? s.name)).size; console.log(`Skipped (blocked in the admin dashboard): ${n} source${n > 1 ? "s" : ""}.`); }
// At most SRC_POOL sources are read at once: with some 200 at a time, connections time out on a small runner and sources fail at random.
const SRC_POOL = 40, todo = cfg.sources.filter(s => s.enabled !== false && !foreignSources.includes(s) && !blockedSources.includes(s));
// "every": a source that posts a few times a month (an organization's press page) is read once in that many minutes, not on every run, so a small site is not fetched 140 times a day.
// The turn is worked out from the time of the last run, so no turn is skipped or doubled (after a break of some hours every source that is due is read at once), and it is spread by the source's address so they do not all fall on one run. Between turns the source's stories stay in the feed
// and its line in "sources" is carried over (also when its last read failed: a site that refuses the collector is asked again at its next turn, not every ten minutes). A source that is new is read now; a backfill reads everything.
// A failure that looks like a passing fault of the network or the server (a timeout, a dropped connection, a 500, 502 or 504, or an error page sent where the feed should be, which sites do now and then)
// is not a refusal: such a source is asked again on the next run, up to three runs in a row, and only then waits for its turn. "r" in its line counts those failures in a row. A 403, 404, 429 or 503 waits for the turn.
const PASSING = /timeout|timed out|fetch failed|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|EPIPE|UND_ERR|socket hang up|terminated|other side closed|HTTP 50[024]\b|HTTP 52\d\b|^Not a feed$|^Not valid JSON$/i, RETRIES = 3;
const failsOf = row => Number.isInteger(row?.r) && row.r > 0 ? Math.min(row.r, RETRIES) : 0;
const rowKey = (name, home, kind) => JSON.stringify([rnS(name), home ?? "", kind ?? ""]), prevRows = new Map(), rowSeen = new Map();
for (const r of oldSources) { const k = rowKey(r.name, r.home, r.kind); prevRows.set(k, [...(prevRows.get(k) ?? []), r]); }
const turnOf = (t, s) => { const P = s.every * 60e3, shift = parseInt(createHash("sha1").update(String(s.feed ?? s.page ?? s.wp ?? s.name)).digest("hex").slice(0, 8), 16) % P; return Math.floor((t + shift) / P); };
// The turns are counted from the last run. A run that changes nothing leaves the feed file, and the time in it, as they were, so every run notes its own times in data/run.json: "at", when it
// finished (the page reads it, to say when the site last checked its sources), and "planned", when it decided whose turn it was. The turns are counted from "planned". Counted from the end of
// the last run, a turn that began while that run was at work was seen by neither run: the one at work had already decided, and the next one found the turn already begun when the last run ended.
// The runs start ten minutes apart to the second, so the same sources fell into that gap every time: from 15 to 21 Nov 2026, 24 of the 196 sources that wait their turn were read as little as
// a tenth as often as their "every" says.
const RUN_FILE = join(dirname(OUT), "run.json"), planAt = Date.now();
let lastNote = null; try { lastNote = JSON.parse(await readFile(RUN_FILE, "utf8")); } catch { /* the first run, or an unreadable note: the feed's own time is used */ }
const lastRunAt = Date.parse(lastNote?.at), lastPlanAt = Date.parse(lastNote?.planned);
const lastEnd = Number.isNaN(lastRunAt) ? oldGenerated : Number.isNaN(oldGenerated) ? lastRunAt : Math.max(lastRunAt, oldGenerated);
// "planned" is believed when the note is the last run's own: not later than its "at", and the feed not written after it (a note left behind by an older run says nothing about the last one).
const lastRun = !Number.isNaN(lastPlanAt) && lastPlanAt <= lastRunAt && !(oldGenerated > lastRunAt) ? lastPlanAt : lastEnd;
const noteRun = () => writeFile(RUN_FILE, JSON.stringify({ at: new Date().toISOString(), planned: new Date(planAt).toISOString() }) + "\n");
const plan = todo.map(s => {
  const base = { name: s.name, home: s.home, kind: s.kind ?? kindOf(s.asName ?? s.name) }, k = rowKey(base.name, base.home, base.kind), n = rowSeen.get(k) ?? 0, prev = prevRows.get(k)?.[n];
  rowSeen.set(k, n + 1);
  const slow = !BACKFILL && Number.isFinite(s.every) && s.every >= 20, again = prev?.ok === false && failsOf(prev) > 0 && failsOf(prev) < RETRIES; // "again": its last read failed with a passing fault
  const wait = slow && !again && !Number.isNaN(lastRun) && lastRun <= planAt && typeof prev?.ok === "boolean" && turnOf(planAt, s) === turnOf(lastRun, s);
  return { s, base, wait, prev, slow };
});
const results = new Array(plan.length);
// The order of asking: first the sources that are read on every run, then the ones whose turn it is, and among those a source whose last read failed before the others. A site that answers only
// the first few requests of a run (Google News, see above) then answers the two broad searches, and a search it refused last time is not at the back of the line again. The feed does not depend on it.
const rank = p => !p.slow ? 0 : p.prev?.ok === false ? 1 : 2, order = plan.map((_, i) => i).sort((a, b) => rank(plan[a]) - rank(plan[b]) || a - b);
let nextSrc = 0;
await Promise.all(Array.from({ length: Math.min(SRC_POOL, plan.length) }, async () => {
  while (nextSrc < plan.length) {
    const i = order[nextSrc++], { s, base, wait, prev, slow } = plan[i];
    if (wait) { results[i] = { items: [], status: { ...base, ok: prev.ok, ...(prev.ok ? {} : { error: "the last read failed", ...(failsOf(prev) ? { r: failsOf(prev) } : {}) }), ...(prev.note ? { note: prev.note } : {}), wait: s.every } }; continue; }
    try { const r = await pull(s); results[i] = { items: r, status: { ...base, ok: true, count: r.length } }; }
    catch (e) { const error = String(e.message ?? e); results[i] = { items: [], status: { ...base, ok: false, error, ...(slow && PASSING.test(error) ? { r: Math.min(RETRIES, failsOf(prev) + 1) } : {}) } }; }
  }
}));
// The answers come back in whatever order the sites reply; they are used in the order of sources.json, so the feed file does not change from one run to the next for no reason.
for (const r of results) { fresh.push(...r.items); status.push(r.status); }
const FR_HOME = "https://www.federalregister.gov";
const runPolicy = async (name, home, kind, on, fn, noKey = NO_KEY) => {
  if (!on) return;
  const stopNote = () => { const n = LIM.stopped; LIM.stopped = ""; return n ? { note: n } : {}; };
  try {
    const r = await fn();
    if (r === null) status.push({ name, home, kind, ok: true, count: 0, note: noKey, skip: true }); // no key: not asked
    else if (r.idle) { const prev = prevRows.get(rowKey(name, home, kind))?.[0]; status.push({ name, home, kind, ok: prev?.ok ?? true, ...(prev?.note && !/^checked \d/.test(prev.note) ? { note: prev.note } : {}), wait: r.idle }); } // between two checks: the line stays as the last check left it
    else { fresh.push(...r); status.push({ name, home, kind, ok: true, count: r.length, ...(r.note ? { note: r.note } : stopNote()) }); }
  }
  catch (e) { status.push({ name, home, kind, ok: false, error: String(e.message ?? e), ...stopNote() }); }
};
await runPolicy("Federal Register", FR_HOME, "official", cfg.federalRegister?.enabled, () => pullFR(cfg.federalRegister));
await runPolicy("Federal Register (executive actions)", FR_HOME, "order", cfg.executiveActions?.enabled, () => pullExec(cfg.executiveActions));
await runPolicy("Congress.gov", "https://www.congress.gov", "bill", cfg.congress?.enabled, () => pullBills(cfg.congress));
await runPolicy("Regulations.gov", "https://www.regulations.gov", "official", cfg.regulations?.enabled, () => pullRegs(cfg.regulations));
await runPolicy("GovInfo", "https://www.govinfo.gov", "hearing", cfg.govinfo?.enabled, () => pullGovInfo(cfg.govinfo));
await runPolicy("Open States", "https://openstates.org", "statebill", cfg.openStates?.enabled, () => pullStateBills(cfg.openStates), NO_OS_KEY);
if (cfg.apiBudget || API_KEY) { const allowed = BACKFILL ? (GOVB.apiRequests ?? 600) : (cfg.apiBudget?.perRun ?? 150); console.log(`API key requests this run: ${allowed - LIM.left} of ${allowed} allowed`); }
if (BF) BF.print();
console.log(status.map(s => s.wait ? `WAIT ${s.name}: read every ${s.wait} minutes${s.ok ? "" : " (the last read failed)"}` : `${s.ok ? "OK  " : "FAIL"} ${s.name}: ${s.ok ? s.count + " items" + (s.note ? " (" + s.note + ")" : "") : s.error + (s.r && s.r < RETRIES ? " (asked again on the next run)" : "")}`).join("\n"));
const lines = (title, list) => { if (list.length) console.log(`${title}${list.length > 60 ? ` (${list.length}; the first 60)` : ""}:\n  ` + list.slice(0, 60).join("\n  ")); }; // a backfill skips thousands, so the log shows a sample
lines("Skipped (not in English)", skippedLang);
lines("Skipped (excluded category)", skippedCat);
lines("Skipped (not about U.S. AAPI communities)", skipped);
lines("Shown by web address (the name is a source's name, the site is not that source's)", lookLog);
// Sources that were not asked in this run (waiting for their turn, between two checks, no API key) count neither way. When nearly every source that was asked failed, the runner has lost its connection:
// the stored data is kept as it is, and the failed run shows in the Actions tab instead of a feed in which every source is marked as failing.
const tried = status.filter(s => !s.wait && !s.skip), failed = tried.filter(s => !s.ok).length;
if (tried.length && (failed === tried.length || (tried.length >= 20 && failed >= tried.length * 0.9))) { console.error(`${failed} of the ${tried.length} sources asked in this run failed; keeping the previous data.`); process.exit(1); }

// Of two stories with the same headline the first one is kept, so the order must not depend on which site answered first: direct outlets before Google News results,
// a story already in the feed before a new one, then the earlier one. Without this a joint press release (two groups, one headline) swapped back and forth between its two sources from run to run.
const oldDate = new Map(old.map(i => [i.id, i.d]));
fresh.sort((a, b) => a.g - b.g || oldDate.has(b.id) - oldDate.has(a.id) || a.d.localeCompare(b.d) || a.id.localeCompare(b.id));
const seen = new Set(), seenAt = new Map(), seenId = new Set(), items = [], now = Date.now();
const headKey = h => String(h ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 70);
// Stories already in the feed, by headline: a new story with the same headline from another source does not take the place of the one readers already saw (unless the new one is the outlet's own page and the stored one a Google News link).
const storedHead = new Map();
for (const o of old) if (!isPolicy(o.k)) { const k = headKey(o.h), at = Date.parse(o.d); if (k && !Number.isNaN(at)) storedHead.set(k, [...(storedHead.get(k) ?? []), { id: o.id, at, g: viaGoogle(o) ? 1 : 0 }]); }
// The same story turns up under two addresses (the outlet's own and Google News'), so a headline already taken within these days is a repeat. A year of stories holds headlines that repeat for real ("Weekly roundup"), months apart.
const SAME_STORY_MS = 12 * 864e5;
const keepFR = (cfg.federalRegister?.keepCommentsDays ?? 120) * 864e5, today = todayET();
const POL_KEEP = (cfg.policyKeepDays ?? 120) * 864e5, POL_MAX = cfg.policyMax ?? 300;
// Stored items from before a rules change are re-tagged so every item has the current topic, communities, states and bills.
// Set RETAG=1 to re-run the rules over everything already stored (after editing taxonomy.json).
// "renames" in sources.json maps an old source name to its new one (for example "The Takeaway" is now part of "The Asian American Foundation", and the publisher Google News calls "Bloomberg.com" is shown as "Bloomberg News"), for stored and for new stories alike.
const renamed = o => { const s = rnS(o.s); return s !== o.s ? { ...o, s } : o; };
const retag = o => {
  const tg = TG.all(o.h, o.m ?? "", o.d, isPolicy(o.k) ? "GOVERNMENT" : undefined), force = !!process.env.RETAG, s = rnS(o.s);
  // The owner's own topics and communities also apply to stories already stored (a new keyword finds old stories too); a story keeps its other tags. A removed topic or community of the owner's is dropped.
  const keptCm = force || !Array.isArray(o.cm) ? [] : o.cm.filter(c => VALID_CM.has(c)), cm = [...new Set([...(keptCm.length ? keptCm : tg.cm), ...tg.cm.filter(c => CUSTOM_CM.has(c) || BACK_CM.has(c))])]; // a built-in community the owner has just restored is found on old stories again
  const t = CUSTOM_TOPICS.has(tg.t) || BACK_T.has(tg.t) ? tg.t : !force && VALID.has(o.t) ? o.t : tg.t;
  const cutOff = typeof o.m === "string" && (/(?:&hellip;|&#8230;)\s*\]?\s*$/.test(o.m) || (CUT_LINK.test(o.m) && /(?:…|\.\.\.)\s*\]?\s*$/.test(o.m.replace(CUT_LINK, "")))); // an excerpt the feed cut off, stored before the collector recognised an ellipsis that was escaped twice, or one followed by "Read more"
  const u = untrack(o.u), h = typeof o.h === "string" ? calmCaps(o.h) : o.h; // stored before tracking labels were left out of links, or before a headline in capitals was calmed (state bills never were)
  return { ...o, ...(u !== o.u ? { u } : {}), ...(h !== o.h ? { h } : {}), ...(cutOff ? { m: "" } : {}), s, g: 1, k: o.k ?? kindOf(s), t, ...(Array.isArray(o.tx) ? { tx: o.tx.filter(k => VALID.has(k) && k !== t) } : {}), cm, st: !force && o.st ? o.st : tg.st, bl: !force && o.bl ? o.bl : tg.bl, ...(o.dl && !isDay(o.dl) ? { dl: "" } : {}) };
};
// A story that is new in this run is tagged with the topics and communities in use now; one that names a topic or community the owner has since removed (a government item filed under "Government & policy", say) gets the usual replacement.
const settle = o => ({ ...o, ...(VALID.has(o.t) ? {} : { t: TAXO.default }), ...(Array.isArray(o.cm) && o.cm.some(c => !VALID_CM.has(c)) ? { cm: o.cm.filter(c => VALID_CM.has(c)) } : {}) });
learnHosts([...old, ...fresh, ...old.map(renamed), ...fresh.map(renamed)]); // a publisher shown under its new name keeps its web address
const offTopicLog = [], gateLog = [], pacLog = [], travelLog = [], junkLog = [];
// A rule that is open for comment is listed by the Federal Register and by Regulations.gov. The Federal Register's entry is the one kept (it has the summary); Regulations.gov's is left out when its title and day match one,
// also among the stored items: the two lists are only compared within one run otherwise, and a rule first read from Regulations.gov stayed in the list twice.
const titleKey = h => String(h ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), frSeen = new Map();
for (const o of [...fresh, ...old]) if (hostOf(o.u) === "www.federalregister.gov" && o.k === "official") { const k = titleKey(o.h), at = Date.parse(o.d); if (k && !Number.isNaN(at)) frSeen.set(k, [...(frSeen.get(k) ?? []), at]); }
const alsoInFR = o => hostOf(o.u) === "www.regulations.gov" && (frSeen.get(titleKey(o.h)) ?? []).some(at => Math.abs(at - Date.parse(o.d)) < 4 * 864e5);
// A source marked "titleOnly" is judged by its headlines, so a release of it whose headline does not meet the source's own "match" rule is not wanted, also when it was stored before that (the owner's pins and edits keep it).
const TITLE_ONLY = new Map(cfg.sources.filter(x => x.titleOnly && x.match).map(x => [normName(x.name), x.match === "communityPattern" ? COMMUNITY : new RegExp(x.match, "i")]));
const notOnTitle = o => { const r = TITLE_ONLY.size ? lk(TITLE_ONLY, o.s) : null; return !!r && !r.test(String(o.h ?? "")) && !A.pinned[o.id] && !A.featured[o.id] && typeof A.edits?.[o.id]?.h !== "string"; };
// A government release that Google News found is the release already listed from the agency's own site when the headline is the same, the days are close and Google reports that site as the publisher
// (the Hawaiian Home Lands' notices, a House member's or a governor's releases are read both ways). Policy records are otherwise told apart by link, so it was listed twice. Of two Google copies of one release the one with the lower id stays.
const incoming = [...fresh.map(renamed).map(settle), ...old.map(retag), ...oldPending.map(retag)], govAt = new Map();
for (const o0 of incoming.slice(0, fresh.length + old.length)) { const o = reroute(withSourceKind(o0)), k = headKey(o.h), at = Date.parse(o.d), site = bareHost(viaGoogle(o) ? o.ph : hostOf(o.u)); if (o.k === "govstmt" && k && site && !Number.isNaN(at)) govAt.set(k, [...(govAt.get(k) ?? []), { id: o.id, at, site, g: viaGoogle(o) }]); }
const ownSiteTwin = o => { if (o.k !== "govstmt" || !viaGoogle(o) || !o.ph || A.pinned[o.id] || A.featured[o.id]) return false; const at = Date.parse(o.d), site = bareHost(o.ph); return (govAt.get(headKey(o.h)) ?? []).some(x => x.id !== o.id && x.site === site && Math.abs(x.at - at) < SAME_STORY_MS && (!x.g || x.id < o.id)); };
const ruledOut = new Set(), out0 = it => { if (oldDate.has(it.id)) ruledOut.add(it.id); }; // stored stories that the rules below remove in this run (not the ones that are simply old, or that the owner deleted)
const titleLog = [], twinLog = [];
for (const it0 of incoming) {
  if (catDropIds.has(it0.id)) continue; // a story in an excluded category, stored by an earlier run
  if (A.deleted[it0.id]) continue; // deleted in the admin dashboard: never collected again
  if (blocked(it0)) { out0(it0); continue; } // a blocked site, or a site on a non-U.S. domain, is dropped from stored stories too
  const it = reroute(withSourceKind(it0));
  if (gateFails(it)) { out0(it0); gateLog.push(it.s + ": " + it.h); continue; }
  if (pacificOnly(it)) { out0(it0); pacLog.push(it.s + ": " + it.h); continue; }
  if (travelFluff(it)) { out0(it0); travelLog.push(it.s + ": " + it.h); continue; }
  if (notAStory(it)) { out0(it0); junkLog.push(it.s + ": " + it.h); continue; }
  if (offTopic(it)) { out0(it0); offTopicLog.push(it.s + ": " + it.h); continue; }
  const pol = isPolicy(it.k);
  if (pol && it.k !== "statebill" && !govItem(it) && !it.of) { out0(it0); continue; }
  if (pol && notOnTitle(it)) { out0(it0); titleLog.push(it.s + ": " + it.h); continue; }
  if (pol && ownSiteTwin(it)) { out0(it0); twinLog.push(it.s + ": " + it.h); continue; }
  if (pol && alsoInFR(it) && !A.pinned[it.id] && !A.featured[it.id]) continue; // "of": an official body on a non-.gov address (a state commission); the Policy tracker takes .gov sources only (state bills come through Open States, whose pages link to each legislature)
  // A story keeps the first date it was given. Google News and a few listings report a different time on a later run (or none, which reads as "now"), and the story would otherwise move in the list each time. Policy items are different: their date is the latest action.
  if (!pol && oldDate.has(it.id) && oldDate.get(it.id) < it.d) it.d = oldDate.get(it.id);
  const k = pol ? it.u : headKey(it.h); // companion bills can share a title, so policy items are told apart by link
  const open = it.dl && it.dl >= today && now - new Date(it.d) < keepFR, at = Date.parse(it.d);
  if (!pol && !oldDate.has(it.id) && (storedHead.get(k) ?? []).some(o => o.id !== it.id && !A.deleted[o.id] && Math.abs(o.at - at) < SAME_STORY_MS && o.g <= (viaGoogle(it) ? 1 : 0))) continue;
  const repeat = pol ? seen.has(k) : (seenAt.get(k) ?? []).some(t => Math.abs(t - at) < SAME_STORY_MS);
  if (!k || repeat || seenId.has(it.id) || (now - new Date(it.d) > (pol ? POL_KEEP : keepOf(it)) && !open && !A.pinned[it.id] && !A.featured[it.id] && !breakingOn(A, it.id, now) && !inRange(it))) continue;
  if (!pol && ((!isOrg(it.k) && abroadOnly(it.h + " " + (it.m ?? ""))) || !isEnglish(it.h + " " + (it.m ?? "")))) { out0(it0); continue; }
  if (pol) seen.add(k); else seenAt.set(k, [...(seenAt.get(k) ?? []), at]);
  seenId.add(it.id); items.push(it);
}
if (titleLog.length) console.log(`Dropped (a release whose headline does not meet its source's own rule; only its letterhead did): ${titleLog.length}\n  ` + titleLog.slice(0, 40).join("\n  "));
if (twinLog.length) console.log(`Dropped (a Google News copy of a release that is also listed from the agency's own site): ${twinLog.length}\n  ` + twinLog.slice(0, 40).join("\n  "));
if (junkLog.length) console.log(`Dropped (not a story: a photo's file name, an outlet's own name, a section or an archive page): ${junkLog.length}\n  ` + junkLog.slice(0, 40).join("\n  "));
if (travelLog.length) console.log(`Dropped (a trip or celebrity story that names no community): ${travelLog.length}\n  ` + travelLog.slice(0, 40).join("\n  "));
if (pacLog.length) console.log(`Dropped (only about Pacific island nations, no U.S. link): ${pacLog.length}\n  ` + pacLog.slice(0, 40).join("\n  "));
if (gateLog.length) console.log(`Dropped (a gated site: only the stories its gate allows are kept): ${gateLog.length}\n  ` + gateLog.slice(0, 40).join("\n  "));
if (offTopicLog.length) console.log(`Dropped (headline does not name AAPI communities): ${offTopicLog.length}\n  ` + offTopicLog.slice(0, 40).join("\n  "));
// The owner's decisions: items added by hand or restored from the trash join the others (kept, or aged out like any other unless "kept permanently"); edits go on top of what was collected; an item that needs approval goes to the waiting list.
const oldIds = new Set(old.map(i => i.id)), oldPendIds = new Set(oldPending.map(i => i.id));
for (const m of A.added) if (!A.deleted[m.id] && !seenId.has(m.id) && (A.pinned[m.id] || A.featured[m.id] || breakingOn(A, m.id, now) || inRange(m) || now - Date.parse(m.d) <= keepOf(m))) { seenId.add(m.id); items.push({ ...m, g: 1 }); }
const live = [], waiting = [];
// A story the backfill found is the owner's own request for the year's record, so it goes live even when new stories wait for approval; one the owner already holds back, or that already waits, stays as it is.
for (const it0 of items) { const it = applyEdits(it0, A); if (ownerBlocked(it.s)) continue; /* also when the owner renamed the story's source to a blocked one, or added the story by hand */ (placeOf(A, it, { live: oldIds.has(it.id) || (BACKFILL && !oldPendIds.has(it.id)), pending: oldPendIds.has(it.id) }) === "pending" ? waiting : live).push(it); }
const newestFirst = (a, b) => b.d.localeCompare(a.d) || a.id.localeCompare(b.id); // two stories with the same time keep the same order on every run
live.sort(newestFirst); waiting.sort(newestFirst);
// News, Research and Policy are each capped, except the stories that are held (published on or after "keepFrom", or from a source with "keepSince"): those are all kept.
const capped = (list, max) => [...list.filter(i => !held(i)).slice(0, max), ...list.filter(held)];
const kept = [...capped(live.filter(i => !isPolicy(i.k) && i.k !== "research"), MAX), ...capped(live.filter(i => i.k === "research"), RES_MAX), ...capped(live.filter(i => isPolicy(i.k)), POL_MAX)].sort(newestFirst);
const arts = new Map(kept.filter(i => i.art).map(i => [i.id, i.art]));
const slim = o => Object.fromEntries(Object.entries(o).filter(([, v]) => !(Array.isArray(v) && !v.length) && v !== "" && v !== undefined));
const out = kept.map(({ g, art, hb, ...rest }) => slim({ ...rest, m: plainTerms(rest.m), hb: hubsOf(rest.h, rest.m) }));
// A last check before anything is written or deleted. The rules above (blocked and foreign sites, gates, relevance) remove a handful of stored stories in a normal run. A run in which they would remove a large share of everything stored
// is far more likely a mistake in the rules, or a site imitating a source, than something meant; it stops here with the stored data untouched. If it is meant, start the update by hand with "Allow a large removal" ticked.
const outIds = new Set(out.map(i => i.id)), removed = [...ruledOut].filter(id => !outIds.has(id)).length;
if (removed) console.log(`Stored items removed by the filters in this run: ${removed} of ${old.length}.`);
if (removed > Math.max(300, old.length * 0.2) && !/^(1|true|yes)$/i.test(process.env.ALLOW_LARGE_REMOVAL ?? "")) {
  console.error(`Stopped: the filters would remove ${removed} of the ${old.length} stored items in this one run (blocked or foreign sites, gates, relevance rules). Nothing was changed. If this is intended, run the update workflow by hand with "Allow a large removal" ticked.`);
  process.exit(1);
}
const adir = join(dirname(OUT), "articles");
await mkdir(adir, { recursive: true });
// Author pages ("byu"): an author seen before is not looked up again (sources.json "authors" lists bylines whose stories live on another site, e.g. The Yappie Staff on the newsletter), and at most 6 pages are read per run.
const stored = new Map();
for (const f of await readdir(adir)) if (f.endsWith(".json")) { try { stored.set(f.slice(0, -5), JSON.parse(await readFile(join(adir, f), "utf8"))); } catch { /* unreadable file: replaced or removed below */ } }
// An article the owner wrote or changed in the dashboard (state.article) goes on top of the collected one; its author link is kept as given.
for (const i of kept) { const ov = A.article[i.id]; if (ov && Object.keys(ov).length) arts.set(i.id, { by: "", img: "", body: "", ...(stored.get(i.id) ?? {}), ...(arts.get(i.id) ?? {}), ...ov }); }
const knownAuthor = new Map(Object.entries(Object.assign({}, ...cfg.sources.map(x => x.authors ?? {}))));
for (const a of stored.values()) if (a.by && a.byu && !knownAuthor.has(a.by)) knownAuthor.set(a.by, a.byu);
const storyUrl = new Map(kept.map(i => [i.id, i.u]));
let authorReads = 0;
const authorFor = async (id, a) => {
  if (!a.by) return undefined;
  if (knownAuthor.has(a.by)) return knownAuthor.get(a.by);
  const before = stored.get(id)?.byu;
  if (before !== undefined) return before; // looked up on an earlier run (found, or the page has no author page)
  if (authorReads >= 6 || !storyUrl.get(id)) return undefined;
  authorReads++;
  const r = await authorPage(storyUrl.get(id), a.by);
  if (r) knownAuthor.set(a.by, r);
  return r;
};
for (const [id, a] of arts) { const byu = a.byu !== undefined ? a.byu : await authorFor(id, a); await writeFile(join(adir, id + ".json"), JSON.stringify(byu === undefined ? a : { ...a, byu })); }
const keepIds = new Set(out.filter(i => i.v).map(i => i.id));
for (const [id, a] of stored) { // articles stored before this rule existed
  if (arts.has(id) || !keepIds.has(id)) continue;
  const b = tidyBody(a.body, a.img), byu = await authorFor(id, a);
  if (b !== a.body || (byu !== undefined && byu !== a.byu)) await writeFile(join(adir, id + ".json"), JSON.stringify({ ...a, body: b, ...(byu === undefined ? {} : { byu }) }));
}
for (const f of await readdir(adir)) if (f.endsWith(".json") && !keepIds.has(f.slice(0, -5))) await unlink(join(adir, f));
// Items waiting for approval, with their article text inside (the article file of an item that is not live is removed).
const pendOut = waiting.slice(0, PEND_MAX).map(({ g, art, ...rest }) => {
  const base = art ?? (rest.v ? stored.get(rest.id) : undefined), ov = A.article[rest.id]; // the owner's own article text goes on top here too
  const a = ov && Object.keys(ov).length ? { by: "", img: "", body: "", ...(base ?? {}), ...ov } : base;
  return slim(a ? { ...rest, art: a } : rest);
});
if (JSON.stringify(pendOut) !== JSON.stringify(oldPending) && (pendOut.length || oldPending.length)) await writeFile(join(ADMIN_DIR, "pending.json"), JSON.stringify({ generated: new Date().toISOString(), items: pendOut }));
// The Organizations tab: orgs.json in the repository is the starter list. When the owner has added, changed or removed anything in the dashboard, the merged list is published as data/orgs.json (the page reads that first); with no changes the file is removed and the page reads the starter list.
await mkdir(dirname(OUT), { recursive: true });
const ownedFile = async (name, starterPath, st, changed, merge) => {
  const target = join(dirname(OUT), name);
  if (!changed(st)) { await unlink(target).catch(() => {}); return; }
  let doc; try { doc = JSON.parse(await readFile(starterPath, "utf8")); } catch (e) { console.error(`${name}: the starter list cannot be read (${e.message}); the owner's changes are left as they were this time.`); return; }
  const text = JSON.stringify(merge(doc, st)); let cur = ""; try { cur = await readFile(target, "utf8"); } catch { /* not written yet */ }
  if (cur !== text) { await writeFile(target, text); console.log(`Wrote ${name} with the owner's changes.`); }
};
await ownedFile("orgs.json", process.env.ORGS ?? fileURLToPath(new URL("../orgs.json", import.meta.url)), A.settings.orgs, orgsChanged, mergeOrgs);
// What the page needs to know about each source: its name, home page, kind and whether its last read worked. The number of items a run read is in the run's log, not here:
// it changes from run to run on its own (a search returns 98 results, then 100), and with it the whole feed file was rewritten, published and downloaded again by every open page although no story had changed.
const pubSources = status.map(({ name, home, kind, ok, note, r }) => ({ name: rnS(name), home, kind, ok, note, ...(r ? { r } : {}) }));
const taxo = feedTaxo(A.settings, TAXO_BASE); // names (never keywords) of the owner's own topics, communities and categories, new names for built-in ones and the built-in ones removed, so the page can show them
const hubsPub = feedHubs(HUBS).filter(h => out.some(i => i.hb?.includes(h.k))); // the page lists the hubs that have something in them
// Story threads: stories that two or more outlets reported get the same short thread id "th" (scripts/threads.mjs). A thread id kept from the last run is never trusted, and a failure here only means the feed is written without threads.
for (const i of out) delete i.th;
try { const { assignThreads } = await import("./threads.mjs"), th = assignThreads(out); for (const i of out) if (th.has(i.id)) i.th = th.get(i.id); }
catch (e) { for (const i of out) delete i.th; console.warn(`Story threads skipped: ${e?.message ?? e}`); }
if (JSON.stringify(out) === JSON.stringify(old) && JSON.stringify(pubSources) === JSON.stringify(oldSources) && JSON.stringify(taxo) === JSON.stringify(oldTaxo) && JSON.stringify(hubsPub.length ? hubsPub : null) === JSON.stringify(oldHubs)) { await noteRun(); console.log("No changes."); process.exit(0); }
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify({ generated: new Date().toISOString(), sources: pubSources, ...(taxo ? { taxo } : {}), ...(hubsPub.length ? { hubs: hubsPub } : {}), items: out }));
await noteRun();
console.log(`Wrote ${out.length} items.`);
