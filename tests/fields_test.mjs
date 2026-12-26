// Every story field in the published data files must be listed in README.md ("Story fields"), so each short name is explained in one place.
// usage: node tests/fields_test.mjs <repo>
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const R = process.argv[2] ?? ".";
const readme = readFileSync(join(R, "README.md"), "utf8");
const sec = readme.split("\n## Story fields")[1]?.split("\n## ")[0];
if (!sec) { console.log("FAIL README.md has no \"## Story fields\" section"); process.exit(1); }
const known = new Set([...sec.matchAll(/^\| ([^|]+) \|/gm)].flatMap(m => [...m[1].matchAll(/`([^`]+)`/g)].map(x => x[1])));
if (known.size < 10) { console.log("FAIL the Story fields table lists only " + known.size + " fields"); process.exit(1); }

const files = ["data/feed.json", "data/latest.json", ...(existsSync(join(R, "data/archive")) ? readdirSync(join(R, "data/archive")).filter(f => f.endsWith(".json")).map(f => "data/archive/" + f) : [])];
let bad = 0, n = 0;
for (const f of files) {
  if (!existsSync(join(R, f))) continue;
  const items = JSON.parse(readFileSync(join(R, f), "utf8")).items ?? [];
  const unknown = new Set(); for (const x of items) for (const k of Object.keys(x)) if (!known.has(k)) unknown.add(k);
  n += items.length;
  if (unknown.size) { bad++; console.log(`FAIL ${f}: fields not in README.md "Story fields": ${[...unknown].join(", ")}`); }
}
if (bad) process.exit(1);
console.log(`ALL PASS ${known.size} fields, ${n} stories in ${files.length} files`);
