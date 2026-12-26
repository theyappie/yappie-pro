// The collector's address guard (scripts/netguard.mjs) refuses private and internal addresses, also when a public-looking request is redirected to one.
// usage: node netguard_test.mjs <repo>     (needs no internet: the redirecting server runs on this computer)
import { createServer } from "node:http"; import { resolve } from "node:path"; import { pathToFileURL } from "node:url";
const R = resolve(process.argv[2] ?? "."), { publicFetch, privateAddress, sameOriginFetch } = await import(pathToFileURL(R + "/scripts/netguard.mjs").href);
const ok = []; const chk = (name, c) => { ok.push(!!c); console.log((c ? "ok   " : "FAIL ") + name); };
delete process.env.ALLOW_PRIVATE_FETCH;
for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "172.16.5.4", "192.168.0.10", "100.64.0.1", "0.0.0.0", "::1", "fd12::1", "fe80::1", "::ffff:10.0.0.1"]) chk(`${ip} is private`, privateAddress(ip));
for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "192.0.78.9", "2606:4700::1111"]) chk(`${ip} is public`, !privateAddress(ip));
const refused = async u => { try { await publicFetch(u); return ""; } catch (e) { return e.message; } };
chk("a private address is not asked", /refused: a private address/.test(await refused("http://127.0.0.1:1/")));
chk("localhost and .internal names are not asked", /private/.test(await refused("http://localhost/")) && /private/.test(await refused("http://metadata.google.internal/")));
chk("an IPv4 address written inside IPv6 is caught too", /private/.test(await refused("http://[::ffff:127.0.0.1]/")) && /private/.test(await refused("http://[::ffff:a9fe:a9fe]/")));
chk("only web addresses", /not a web address/.test(await refused("file:///etc/passwd")));
// a redirect to the cloud metadata address is not followed: this one test server (127.0.0.1) is allowed, the address it redirects to is not
const s = createServer((q, r) => { r.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" }); r.end(); }).listen(0);
await new Promise(r => s.once("listening", r));
process.env.ALLOW_PRIVATE_FETCH = "127.0.0.1";
const why = await publicFetch(`http://127.0.0.1:${s.address().port}/feed`).then(() => "", e => e.message);
delete process.env.ALLOW_PRIVATE_FETCH;
chk("a redirect to 169.254.169.254 is not followed (" + why + ")", /redirected to a private address/.test(why));
s.close();
// a request that carries an API key follows a redirect on the same site, and never one to another site (which would get the key)
const seenKey = [];
const k = createServer((q, r) => { seenKey.push(q.url + " " + (q.headers["x-api-key"] ?? "")); if (q.url == "/same") { r.writeHead(302, { location: "/ok" }); r.end(); } else if (q.url == "/away") { r.writeHead(302, { location: "http://localhost:" + k.address().port + "/stolen" }); r.end(); } else { r.end("fine"); } }).listen(0, "127.0.0.1");
await new Promise(r => k.once("listening", r));
const kb = `http://127.0.0.1:${k.address().port}`;
const same = await sameOriginFetch(kb + "/same", { headers: { "x-api-key": "test-key" } }).then(r => r.text(), e => "error: " + e.message);
chk("a keyed request follows a redirect on the same site", same === "fine" && seenKey.includes("/ok test-key"));
const away = await sameOriginFetch(kb + "/away", { headers: { "x-api-key": "test-key" } }).then(() => "", e => e.message);
chk("a keyed request does not follow a redirect to another site (" + away + ")", /redirect to another address/.test(away) && !seenKey.some(x => x.startsWith("/stolen")));
k.close();
console.log(ok.every(Boolean) ? "ALL PASS " + ok.length : "SOME FAILED");
process.exit(ok.every(Boolean) ? 0 : 1);
