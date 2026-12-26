// The government readers of the collector (scripts/fetch.mjs): the Federal Register (rules, notices and executive actions), Congress.gov, Open States, Regulations.gov and GovInfo.
// Each returns the items it found, in the collector's item format; fetch.mjs runs them (runPolicy) and keeps what they return. They share the collector's settings, request budget and tagger, which it passes to policyReaders().
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { sameOriginFetch } from "./netguard.mjs";
import { ordinal, isDay } from "./util.mjs";

const FRFIELDS = ["title", "abstract", "type", "subtype", "html_url", "publication_date", "signing_date", "executive_order_number", "comments_close_on", "agency_names", "document_number"];
// Comment periods close at 11:59 p.m. Eastern time. Regulations.gov gives that moment in UTC ("2026-12-15T04:59:59Z" is the end of December 14), so the day is read in Eastern time; taking the first ten characters showed every deadline a day late.
// "Today" is the Eastern day as well: by the UTC calendar a deadline counted as passed from 7 or 8 in the evening of its last day.
const ET_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const dayET = v => { if (typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v)) return isDay(v) ? v : ""; const d = new Date(v); return isNaN(d) ? "" : ET_DAY.format(d); };
export const todayET = () => dayET(new Date());

export const NO_OS_KEY = "skipped: no API key set (OPENSTATES_API_KEY)"; // the line Open States gets in the source list when no key is set

/** The readers, made with what they need from the collector (see the call in fetch.mjs). */
export function policyReaders({ A, AAPI, API_KEY, BACKFILL, FROM, FROM_DAY, FR_DOCS, GOVB, GOV_UA, ISSUE, OUT, TAXO, TG, TOO_LONG, VALID_CM, calmCaps, canAsk, cfg, clean, isGov, keyed, plainTerms, safeUrl, tooLong }) {
  const sentences = (abs, max = 280) => { const sents = abs.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [abs]; let m = ""; for (const t of sents) { if ((m + t).trim().length > max) break; m = (m + t).trim() + " "; } return plainTerms(m.trim()); };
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
        let res = await sameOriginFetch(`${api}/bills?${q}`, { headers: { ...GOV_UA, "x-api-key": OS_KEY }, signal: AbortSignal.timeout(30000) });
        if (res.status === 422 && perPage > 10) { perPage = 10; q.set("per_page", "10"); await sleep(delay); res = await sameOriginFetch(`${api}/bills?${q}`, { headers: { ...GOV_UA, "x-api-key": OS_KEY }, signal: AbortSignal.timeout(30000) }); }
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
  return { pullFR, pullExec, pullBills, pullStateBills, pullRegs, pullGovInfo };
}
