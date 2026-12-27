// The pages' styles follow DESIGN.md: spacing on one scale, type from the text-style tokens, one radius and only the agreed breakpoints.
// usage: node tests/design_test.mjs <repo>
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
const R = process.argv[2] ?? ".";
const FILES = ["index.html", "tools/admin/src/app (joined)", "tools/admin/src/login.html"];
// the dashboard is kept in parts (tools/admin/src/app/); it is checked as the page the build makes of them
const { appPage } = await import(pathToFileURL(resolve(R, "tools/admin/app-page.mjs")).href);
const SPACING = new Set([0, 2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80]);
const WIDTHS = new Set([599, 600, 839, 840, 1199, 1200, 1599, 1600]);
let bad = 0; const fail = (f, m) => { bad++; console.log(`FAIL ${f}: ${m}`); };
for (const f of FILES) {
  const src = f.endsWith("(joined)") ? appPage() : readFileSync(join(R, f), "utf8");
  const css = [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join("\n") + "\n" + [...src.matchAll(/style="([^"]*)"/g)].map(m => "x{" + m[1] + "}").join("\n");
  for (const m of css.matchAll(/(?<![\w-])(padding|margin|gap|row-gap|column-gap)(-[a-z-]+)?\s*:\s*([^;}]+)/g)) {
    const val = m[3].replace(/env\([^)]*\)/g, "");
    for (const n of val.matchAll(/(-?\d*\.?\d+)px/g)) if (!SPACING.has(Math.abs(+n[1]))) fail(f, `${m[1]}${m[2] ?? ""} uses ${n[0]} (not on the spacing scale)`);
  }
  for (const m of css.matchAll(/font-size\s*:\s*(\d*\.?\d+)px/g)) fail(f, `font-size ${m[1]}px: use a --t-* token`);
  for (const m of css.matchAll(/font-weight\s*:\s*(\d+)/g)) if (!["400", "600", "700"].includes(m[1])) fail(f, `font-weight ${m[1]} (use 400, 600 or 700)`);
  for (const m of css.matchAll(/([^{}]*)\{[^{}]*border-radius\s*:\s*(\d+)px/g)) if (!/\.tgl/.test(m[1])) fail(f, `border-radius ${m[2]}px on "${m[1].trim().slice(-40)}" (use var(--r))`);
  for (const m of css.matchAll(/@media[^{]*?(min|max)-width\s*:\s*(\d+)px/g)) if (!WIDTHS.has(+m[2])) fail(f, `breakpoint ${m[1]}-width:${m[2]}px (use 599/600, 839/840, 1199/1200 or 1599/1600)`);
  if (!/--s4:16px/.test(css) || !/--t-b:/.test(css)) fail(f, "the DESIGN.md tokens are missing from :root");
}
if (bad) process.exit(1);
console.log(`ALL PASS ${FILES.length} pages follow DESIGN.md`);
