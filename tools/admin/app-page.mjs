// The dashboard page (the admin's app.html), joined from its parts in tools/admin/src/app/:
// page.html (the markup, with {{CSS}} and {{SCRIPT}} where the rest goes), app.css, and the script in numbered parts (00-setup.js, 01-small-helpers.js, ...),
// which are joined in the order of their numbers. Used by tools/admin/build.mjs and tests/design_test.mjs.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "src", "app");

export function appPage() {
  const page = readFileSync(join(dir, "page.html"), "utf8"), css = readFileSync(join(dir, "app.css"), "utf8");
  const parts = readdirSync(dir).filter(f => /^\d{2}-[a-z0-9-]+\.js$/.test(f)).sort();
  if (!parts.length || parts[0] !== "00-setup.js") throw new Error("tools/admin/src/app: the script parts are missing (00-setup.js first)");
  for (const [n, t] of [["page.html {{CSS}}", page.split("{{CSS}}").length], ["page.html {{SCRIPT}}", page.split("{{SCRIPT}}").length]]) if (t !== 2) throw new Error(n + " must appear exactly once");
  const script = parts.map(f => readFileSync(join(dir, f), "utf8")).join("");
  if (/<\/style/i.test(css)) throw new Error("app.css must not contain </style");
  if (/<\/script/i.test(script)) throw new Error("the script parts must not contain </script");
  return page.replace("{{CSS}}", () => css).replace("{{SCRIPT}}", () => script);
}
