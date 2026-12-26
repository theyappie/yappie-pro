// The collector reads addresses it was given (sources.json and the calendar feeds saved in the admin) and the addresses those sites redirect to.
// publicFetch() is fetch() that refuses, at the first address and at every redirect, anything that is not a public web address:
// a name that resolves to this computer, the private network or the cloud machine's own metadata service (169.254.169.254) is never asked.
// So a source that is taken over, or a mistyped feed, cannot point the update job at the runner itself.
// Tests serve their made-up sources from 127.0.0.1 and set ALLOW_PRIVATE_FETCH=1 (tests/run.sh), or a comma-separated list of the hosts they may reach; nothing else does.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const MAX_HOPS = 5;
// How the collector names itself to the sites it reads. One plain, honest name, kept here in one place.
export const USER_AGENT = {
  news: "TheYappiePro/1.0 (open-source news index)", // feeds and web pages (fetch.mjs)
  policy: "TheYappiePro/1.0 (open-source policy index)", // government APIs (fetch.mjs)
  events: "TheYappiePro/1.0 (open-source policy index; events)", // calendars and event APIs (events.mjs)
};
const allowPrivate = host => { const v = process.env.ALLOW_PRIVATE_FETCH ?? ""; return v === "1" || (!!v && v.split(",").includes(host)); };

/** True for an address that is not on the public internet (loopback, private, link-local, shared, reserved, multicast; IPv4 inside IPv6 too). */
export function privateAddress(ip) {
  if (isIP(ip) === 4) {
    const [a, b, c] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19)); // 192.0.0.x and 192.0.2.x only: the rest of 192.0.x.x is public (WordPress.com serves from 192.0.78.x)
  }
  if (isIP(ip) === 6) {
    const s = ip.toLowerCase();
    const v4 = /^(?:0*:)*:?ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s) || /^::(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (v4) return privateAddress(v4[1]);
    const hex = /^(?:0*:)*:?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(s); // the same, as a web address writes it: [::ffff:7f00:1] is 127.0.0.1
    if (hex) { const x = parseInt(hex[1], 16), y = parseInt(hex[2], 16); return privateAddress(`${x >> 8}.${x & 255}.${y >> 8}.${y & 255}`); }
    return s === "::" || s === "::1" || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || /^ff/.test(s);
  }
  return true; // not an address at all
}

const seen = new Map(); // host -> Promise<string|null>: why it is refused, or null; one lookup per host per run
async function refusal(u) {
  if (u.protocol !== "https:" && u.protocol !== "http:") return "not a web address";
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (allowPrivate(host)) return null;
  if (isIP(host)) return privateAddress(host) ? "a private address" : null;
  if (/(^|\.)(localhost|local|internal|localdomain|home\.arpa)$/i.test(host)) return "a private address";
  if (!seen.has(host)) seen.set(host, lookup(host, { all: true }).then(a => a.some(x => privateAddress(x.address)) ? "a name that points to a private address" : null, () => null)); // a name that does not resolve fails in fetch itself, with its usual message
  return seen.get(host);
}

/** fetch() for outside addresses: follows up to five redirects itself, checking each address first. Same arguments and answer as fetch(). */
export async function publicFetch(url, init = {}) {
  let u = new URL(url);
  for (let hop = 0; ; hop++) {
    const why = await refusal(u);
    if (why) throw new Error(hop ? `redirected to ${why}; not followed` : `refused: ${why}`);
    const res = await fetch(u.href, { ...init, redirect: "manual" });
    const to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!to) return res;
    try { await res.body?.cancel(); } catch { /* nothing to release */ }
    if (hop >= MAX_HOPS) throw new Error("too many redirects");
    try { u = new URL(to, u); } catch { throw new Error("redirected to an address that cannot be read"); }
  }
}

/** fetch() for a request that carries an API key: follows up to three redirects, and only within the same site, because fetch on its own would send the key header on to whatever address the answer names. Same arguments and answer as fetch(). */
export async function sameOriginFetch(url, init) {
  for (let hop = 0; ; hop++) {
    const res = await fetch(url, { ...init, redirect: "manual" }), to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!to) return res;
    try { await res.body?.cancel(); } catch { /* nothing to release */ }
    let next; try { next = new URL(to, url); } catch { next = null; }
    if (hop >= 3 || !next || next.origin !== new URL(url).origin) throw new Error("the API answered with a redirect to another address");
    url = next.href;
  }
}
