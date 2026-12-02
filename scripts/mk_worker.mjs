// Pack dist/ for Cloudflare Workers Static Assets + a small router Worker.
// Output: /tmp/w.mjs (router Worker, ~0.3 MB: index only, no file bodies) and /tmp/assets-manifest.json ({"/path":{hash,size}}).
// scripts/deploy_assets.mjs uploads changed files (upload session -> buckets) and the Worker with an ASSETS binding.
//
// 2026-11-29 (incident 13:42Z-13:55Z, every URL 500 / CF 1101): until v13 the whole site was one brotli blob inside the Worker
// that every isolate inflated with node:zlib (~135 MB raw on 11-29 + the 10.7 MB base64 source string), past the 128 MB
// isolate memory limit, so each request threw (scriptThrewException). Now file bodies live in Static Assets (free, per file
// <= 25 MiB, <= 20,000 files on Free / 100,000 on Paid) and the Worker only holds the path index. Worker memory no longer grows
// with content. URLs, status codes, redirects, headers (content-type, cache-control, x-uh-cache), ?lang= rewrite and the
// content-hash edge cache key are unchanged.
import fs from "fs";import path from "path";import crypto from "crypto";
const T={html:"text/html; charset=utf-8",css:"text/css",js:"application/javascript",json:"application/json",txt:"text/plain; charset=utf-8",png:"image/png",xml:"application/xml; charset=utf-8",svg:"image/svg+xml",webp:"image/webp",jpg:"image/jpeg",ico:"image/x-icon"};
const IDX={},MAN={};let total=0,count=0,maxFile=0;
const walk=d=>{for(const f of fs.readdirSync(d).sort()){const p=path.join(d,f);if(fs.statSync(p).isDirectory())walk(p);else{
  const rel="/"+path.relative("dist",p).split(path.sep).join("/"),ext=f.split(".").pop(),ty=T[ext]||"application/octet-stream",b=fs.readFileSync(p);
  const h=crypto.createHash("sha256").update(b).digest("hex");
  IDX[rel]=[ty,h.slice(0,12)];
  // Asset hash: 32 hex. Content-addressed, so unchanged files are skipped by the upload session on the next deploy.
  MAN[rel]={hash:crypto.createHash("sha256").update(b).update("\0"+ext).digest("hex").slice(0,32),size:b.length};
  total+=b.length;count++;maxFile=Math.max(maxFile,b.length)}}};walk("dist");
export const worker=`const I=${JSON.stringify(IDX)};const LC=["zh-CN","zh-TW","en","ja","ko","ms","vi","fr","es","de"];
function key(r){let u;try{u=decodeURIComponent(new URL(r.url).pathname)}catch{u="/"}for(const k of [u,u+".html",u.replace(/\\/?$/,"/")+"index.html"])if(I[k])return k;return null}
async function serve(r,env){const k=key(r);if(k){const e=I[k],o=new URL(r.url).origin;
  const a=await env.ASSETS.fetch(new Request(o+k.split("/").map(encodeURIComponent).join("/"),{method:"GET"}));
  if(a.status===200)return new Response(a.body,{headers:{"content-type":e[0],"cache-control":"public, max-age=300"}});
  return new Response("Asset unavailable",{status:503,headers:{"content-type":"text/plain; charset=utf-8","retry-after":"30"}})}
  return new Response("Not found",{status:404,headers:{"content-type":"text/plain; charset=utf-8"}})}
// Edge copy keyed by the served file's content hash (I[k][1], sha256/12): unchanged pages keep their copy across deploys.
// KV bumps only when the Worker's own transform logic changes.
const KV="k4";
// 2026-11-14: directory URLs without a trailing slash (e.g. /stories) 301 to the slashed form (query string kept).
function slashRedirect(r){const url=new URL(r.url);let u;try{u=decodeURIComponent(url.pathname)}catch{u="/"}if(u.length>1&&!u.endsWith("/")&&!/\\.[A-Za-z0-9]+$/.test(u)&&I[u.replace(/\\/?$/,"/")+"index.html"]&&!I[u]&&!I[u+".html"])return Response.redirect(url.origin+u+"/"+url.search,301);return null}
// 2026-11-30: stale crawlers still hit /cases/null /topics/null /digest/null from older templates; send them to the section index (301) so they stop 404-ing.
// 2026-12-01: same for /stories/null and /stories/undefined.
function nullSegRedirect(r){const url=new URL(r.url);let u;try{u=decodeURIComponent(url.pathname)}catch{u="/"}const m=u.match(/^\\/(cases|topics|digest|stories)\\/(null|undefined)(?:\\.html)?\\/?$/);if(m)return Response.redirect(url.origin+"/"+m[1]+"/"+url.search,301);return null}
function ck(r,e){const u=new URL(r.url);return new Request(u.origin+u.pathname+"?__c="+KV+"."+e[1],{method:"GET"})}
// 2026-11-24: ?lang= only rewrites canonical + og:url in <head>, on the way out, so all locales share one edge copy.
function rewriteLang(u8,L,ctype){if(!L||!LC.includes(L)||!String(ctype||"").startsWith("text/html"))return u8;const n=Math.min(u8.length,16384);const head=new TextDecoder().decode(u8.subarray(0,n));const cut=head.lastIndexOf(">");if(cut<0)return u8;const prefix=head.slice(0,cut+1);const next=prefix.replace(/(<link rel="canonical" href=")([^"]*)"/,(m,a,h)=>a+h+"?lang="+L+'"').replace(/(<meta property="og:url" content=")([^"]*)"/,(m,a,h)=>a+h+"?lang="+L+'"');if(next===prefix)return u8;const te=new TextEncoder(),preB=te.encode(prefix),nextB=te.encode(next);const outB=new Uint8Array(nextB.length+u8.length-preB.length);outB.set(nextB,0);outB.set(u8.subarray(preB.length),nextB.length);return outB}
// 2026-11-17: HTML max-age=3600 + stale-while-revalidate=86400; /assets/ immutable; the rest 300 s.
function out(res,tag,path){const h=new Headers(res.headers);if(res.status===200)h.set("cache-control",path.startsWith("/assets/")?"public, max-age=31536000, immutable":(h.get("content-type")||"").startsWith("text/html")?"public, max-age=3600, stale-while-revalidate=86400":"public, max-age=300");h.set("x-uh-cache",tag);return new Response(res.body,{status:res.status,headers:h})}
export default{async fetch(r,env,ctx){
const redir=slashRedirect(r)||nullSegRedirect(r);if(redir)return redir;
if(r.method!=="GET"&&r.method!=="HEAD")return serve(r,env);
const k=key(r);if(!k)return out(await serve(r,env),"MISS",new URL(r.url).pathname);
const e=I[k],path=new URL(r.url).pathname,c=caches.default,ckey=ck(r,e),hit=await c.match(ckey);
const L=new URL(r.url).searchParams.get("lang");
const apply=async (res,tag)=>{if(res.status!==200||!L||!LC.includes(L))return out(res,tag,path);const body=rewriteLang(new Uint8Array(await res.arrayBuffer()),L,res.headers.get("content-type"));return out(new Response(body,{status:200,headers:res.headers}),tag,path)};
if(hit)return apply(hit,"HIT");
const res=await serve(r,env);
if(res.status===200&&ctx){const sh=new Headers(res.headers);sh.set("cache-control","public, max-age=86400");ctx.waitUntil(c.put(ckey,new Response(res.clone().body,{status:200,headers:sh})))}
return apply(res,"MISS")}}
`;
export const SCRIPT="always-on-usage",HOST="usage.incidental.site";
export const META={main_module:"worker.js",compatibility_date:"2026-09-01",compatibility_flags:["nodejs_compat"],
  bindings:[{type:"assets",name:"ASSETS"}]};
// run_worker_first: every request goes through the router above (same redirects/headers as before); assets are only read via env.ASSETS.
export const ASSET_CONFIG={html_handling:"none",not_found_handling:"none",run_worker_first:true};
export const MANIFEST=MAN;
fs.writeFileSync("/tmp/w.mjs",worker);fs.writeFileSync("/tmp/assets-manifest.json",JSON.stringify(MAN));
if(process.argv[1]&&process.argv[1].endsWith("mk_worker.mjs"))console.log(`worker packed: router ${Buffer.byteLength(worker)} B -> /tmp/w.mjs; assets ${count} files, ${total} B, largest ${maxFile} B -> /tmp/assets-manifest.json`);
