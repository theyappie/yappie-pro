// The site's own address, from "siteUrl" in sources.json, so it is written down in one place.
// Used by the page copies and sitemap (pages.mjs), security.txt (securitytxt.mjs) and the calendar file's event ids (events.mjs).
import { readFileSync } from "node:fs";

let url = "";
try { url = String(JSON.parse(readFileSync(new URL("../sources.json", import.meta.url), "utf8")).siteUrl ?? ""); } catch { /* falls back below */ }
export const SITE_URL = (/^https:\/\/[^/\s]+$/.test(url.replace(/\/$/, "")) ? url.replace(/\/$/, "") : "https://pro.theyappie.com");
export const SITE_HOST = new URL(SITE_URL).host;
