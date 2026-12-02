// Fail the build if any generated href/src/canonical/og:url/sitemap loc
// contains a path segment that is the literal string "null" or "undefined".
// Covers /cases/, /topics/, /digest/, and /stories/ (and the same with .html or a trailing slash).
import fs from "fs";
import path from "path";

const roots = process.argv.slice(2);
const scanRoots = roots.length ? roots : [".", "dist", "public"].filter(d => fs.existsSync(d));
const SKIP = new Set(["node_modules", ".git", ".tmp", ".mirror-wt", "dist-mirror"]);
const EXT = new Set([".html", ".xml", ".txt", ".json", ".js", ".mjs", ".css"]);
// Match href="/cases/null", href="cases/null.html", loc>.../topics/null, etc.
// Do not flag the word "null" inside JSON values or prose (e.g. "broken --null MIME").
const ATTR = /(?:href|src|content|action)=["']([^"']+)["']/gi;
const LOC = /<loc>([^<]+)<\/loc>/gi;
const CANON = /(?:canonical|og:url)[^>]*href=["']([^"']+)["']|property="og:url" content="([^"]+)"/gi;
const BAD_SEG = /(?:^|\/)(null|undefined)(?:\/|\.html?|$|\?|#)/i;

const hits = [];
function checkUrl(file, url, kind) {
  if (!url || /^(mailto:|tel:|javascript:|data:|blob:)/i.test(url)) return;
  // Only inspect path-like values
  let pathPart = url;
  try {
    if (/^https?:\/\//i.test(url)) pathPart = new URL(url).pathname;
    else pathPart = url.split("?")[0].split("#")[0];
  } catch { /* keep raw */ }
  if (BAD_SEG.test(pathPart)) hits.push({ file, kind, url });
}

function scanFile(p) {
  let st;
  try { st = fs.statSync(p); } catch { return; }
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(p)) {
      if (SKIP.has(name)) continue;
      scanFile(path.join(p, name));
    }
    return;
  }
  if (EXT.has(path.extname(p)) && st.size < 20_000_000) {
    const t = fs.readFileSync(p, "utf8");
    let m;
    ATTR.lastIndex = 0;
    while ((m = ATTR.exec(t))) checkUrl(p, m[1], "attr");
    LOC.lastIndex = 0;
    while ((m = LOC.exec(t))) checkUrl(p, m[1], "loc");
  }
}

for (const r of scanRoots) scanFile(r);

if (hits.length) {
  console.error("check-null-hrefs: found " + hits.length + " null/undefined path(s):");
  for (const h of hits.slice(0, 40)) console.error("  " + h.file + "  " + h.kind + "  " + h.url);
  if (hits.length > 40) console.error("  ... +" + (hits.length - 40) + " more");
  process.exit(1);
}
console.log("check-null-hrefs: ok (no null/undefined hrefs in " + scanRoots.join(", ") + ")");
