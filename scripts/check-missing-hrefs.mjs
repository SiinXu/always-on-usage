// Fail the build if any internal href/action/canonical/sitemap loc
// points at a path whose target file is missing from the build output.
// Pretty URLs map to .html or index.html. A link to a new case or story page
// may only ship if that page itself is in this output (or already live).
// <img src> is not checked: ingested GitHub/README images keep repo-relative paths.
import fs from "fs";
import path from "path";

const roots = process.argv.slice(2);
const scanRoots = roots.length ? roots : ["dist"].filter(d => fs.existsSync(d));
const SKIP = new Set(["node_modules", ".git", ".tmp", ".mirror-wt", "dist-mirror"]);
const EXT = new Set([".html", ".xml"]);
const ATTR = /(?<![\w-])(?:href|action)=["']([^"']+)["']/gi;
const LOC = /<loc>([^<]+)<\/loc>/gi;
const CANON = /(?:rel="canonical"[^>]*href=["']([^"']+)["']|property="og:url" content="([^"]+)")/gi;
const OWN = /^(usage\.incidental\.site|localhost|127\.0\.0\.1)$/i;

const hits = [];

function isInternal(url) {
  if (!url || /^(mailto:|tel:|javascript:|data:|blob:)/i.test(url)) return false;
  if (url.startsWith("//")) return false;
  if (/^https?:\/\//i.test(url)) {
    try { return OWN.test(new URL(url).hostname); }
    catch { return false; }
  }
  return true;
}

function pathnameOf(url) {
  try {
    if (/^https?:\/\//i.test(url)) return new URL(url).pathname;
    return url.split("?")[0].split("#")[0];
  } catch {
    return url.split("?")[0].split("#")[0];
  }
}

function fileExists(p) {
  try { return fs.existsSync(p) && fs.statSync(p).isFile(); }
  catch { return false; }
}

function resolveRoot(fromFile) {
  for (const r of scanRoots) {
    const abs = path.resolve(r);
    try {
      if (path.resolve(fromFile).startsWith(abs + path.sep) || path.resolve(fromFile) === abs) return abs;
    } catch { /* continue */ }
  }
  // If the argument itself is a file, resolve against cwd / its directory's output root
  return path.resolve(scanRoots[0] || ".");
}

function candidates(fromFile, urlPath, root) {
  let p = urlPath || "";
  if (!p || p === "#") return [];
  if (!p.startsWith("/")) {
    const dir = path.dirname(path.relative(root, fromFile)).split(path.sep).join("/");
    p = path.posix.normalize(path.posix.join("/", dir, p));
  }
  p = p.replace(/\/{2,}/g, "/");
  const rel = p === "/" ? "" : p.replace(/^\//, "");
  const out = [];
  const add = x => { if (x != null && x !== "") out.push(path.join(root, x)); else out.push(path.join(root, "index.html")); };
  if (!rel || rel === ".") { add("index.html"); return out; }
  add(rel);
  const base = rel.replace(/\/$/, "");
  const last = base.split("/").pop() || "";
  if (!path.posix.extname(last)) {
    add(base + ".html");
    add(path.posix.join(base, "index.html"));
  }
  return out;
}

function checkUrl(file, url, kind, root) {
  if (!isInternal(url)) return;
  const p = pathnameOf(url);
  if (!p) return;
  const cands = candidates(file, p, root);
  if (!cands.length) return;
  if (!cands.some(fileExists)) hits.push({ file, kind, url, path: p });
}

function scanFile(p, root) {
  let st;
  try { st = fs.statSync(p); } catch { return; }
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(p)) {
      if (SKIP.has(name)) continue;
      scanFile(path.join(p, name), root);
    }
    return;
  }
  if (EXT.has(path.extname(p)) && st.size < 20_000_000) {
    const t = fs.readFileSync(p, "utf8");
    let m;
    ATTR.lastIndex = 0;
    while ((m = ATTR.exec(t))) checkUrl(p, m[1], "attr", root);
    LOC.lastIndex = 0;
    while ((m = LOC.exec(t))) checkUrl(p, m[1], "loc", root);
    CANON.lastIndex = 0;
    while ((m = CANON.exec(t))) checkUrl(p, m[1] || m[2], "canon", root);
  }
}

for (const r of scanRoots) {
  const abs = path.resolve(r);
  if (!fs.existsSync(abs)) {
    console.error("check-missing-hrefs: missing scan root " + r);
    process.exit(1);
  }
  const root = fs.statSync(abs).isDirectory() ? abs : path.dirname(abs);
  scanFile(abs, fs.statSync(abs).isDirectory() ? abs : path.resolve(scanRoots.length === 1 ? path.dirname(abs) : "dist"));
}

if (hits.length) {
  console.error("check-missing-hrefs: found " + hits.length + " internal href(s) whose target is missing from the build output:");
  for (const h of hits.slice(0, 60)) console.error("  " + h.file + "  " + h.kind + "  " + h.url);
  if (hits.length > 60) console.error("  ... +" + (hits.length - 60) + " more");
  process.exit(1);
}
console.log("check-missing-hrefs: ok (all internal hrefs resolve in " + scanRoots.join(", ") + ")");
