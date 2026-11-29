// Deploy dist/ as Workers Static Assets + the router Worker from scripts/mk_worker.mjs (2026-11-29, replaces the in-Worker brotli blob).
// Flow (https://developers.cloudflare.com/workers/static-assets/direct-upload/):
//   1 POST assets-upload-session with the full manifest -> upload JWT + buckets (only files Cloudflare does not have yet)
//   2 POST /workers/assets/upload?base64=true per bucket (split to <= 40 MB / 500 files per request) -> completion JWT
//   3 PUT the script (creates + deploys a version) with assets.jwt, assets.config and the ASSETS binding
// Then smoke-checks the live host; if any core URL is not 200 it rolls back to the version that was live before and throws.
import fs from "fs";import path from "path";
const API="https://api.cloudflare.com/client/v4";
const log=(...a)=>console.log("[deploy]",...a);
async function cf(tok,method,p,body,headers={}){
  const r=await fetch(API+p,{method,headers:{authorization:"Bearer "+tok,...headers},body});
  const t=await r.text();let j;try{j=JSON.parse(t)}catch{throw new Error(`${method} ${p} -> ${r.status} non-JSON: ${t.slice(0,300)}`)}
  if(!r.ok||j.success===false)throw new Error(`${method} ${p} -> ${r.status} ${JSON.stringify(j.errors||j).slice(0,500)}`);return j}
export async function activeVersion(tok,acc,script){
  const d=await cf(tok,"GET",`/accounts/${acc}/workers/scripts/${script}/deployments`);
  const dep=(d.result.deployments||[])[0];return dep&&dep.versions&&dep.versions.length===1?dep.versions[0].version_id:null}
export async function rollback(tok,acc,script,versionId,msg){
  return cf(tok,"POST",`/accounts/${acc}/workers/scripts/${script}/deployments`,JSON.stringify({strategy:"percentage",versions:[{version_id:versionId,percentage:100}],annotations:{"workers/message":msg.slice(0,100)}}),{"content-type":"application/json"})}
export async function smoke(host,paths){const bad=[];
  for(const p of paths){let s=0;for(let i=0;i<4;i++){try{const r=await fetch(`https://${host}${p}${p.includes("?")?"&":"?"}smoke=${Date.now()}`,{redirect:"manual",signal:AbortSignal.timeout(20000)});s=r.status;await r.arrayBuffer()}catch(e){s=String(e.message||e)}if(s===200)break;await new Promise(r=>setTimeout(r,5000))}
    log("smoke",p,s);if(s!==200)bad.push(p+" "+s)}return bad}
export async function deployAssets({tok,acc,script,host,worker,meta,assetConfig,manifest,dir="dist",smokePaths}){
  const prev=await activeVersion(tok,acc,script).catch(e=>{log("could not read active version:",e.message);return null});
  log("live version before deploy:",prev);
  const s=await cf(tok,"POST",`/accounts/${acc}/workers/scripts/${script}/assets-upload-session`,JSON.stringify({manifest}),{"content-type":"application/json"});
  let jwt=s.result.jwt;const buckets=s.result.buckets||[];
  const byHash={};for(const [p,m] of Object.entries(manifest))byHash[m.hash]||=p;
  const T={html:"text/html; charset=utf-8",css:"text/css",js:"application/javascript",json:"application/json",txt:"text/plain; charset=utf-8",png:"image/png",xml:"application/xml; charset=utf-8",svg:"image/svg+xml",webp:"image/webp",jpg:"image/jpeg"};
  const need=buckets.reduce((n,b)=>n+b.length,0);log(`manifest ${Object.keys(manifest).length} files; ${need} new/changed to upload in ${buckets.length} bucket(s)`);
  let done=0,completion=need?null:jwt;
  for(const b of buckets){let i=0;while(i<b.length){const fd=new FormData();let bytes=0,n=0;
    while(i<b.length&&n<500&&(n===0||bytes<40e6)){const h=b[i++],p=byHash[h];const buf=fs.readFileSync(path.join(dir,p));const b64=buf.toString("base64");
      fd.append(h,new File([b64],h,{type:T[p.split(".").pop()]||"application/octet-stream"}));bytes+=b64.length;n++}
    const r=await fetch(`${API}/accounts/${acc}/workers/assets/upload?base64=true`,{method:"POST",headers:{authorization:"Bearer "+jwt},body:fd});
    const j=await r.json().catch(()=>({}));if(!r.ok||j.success===false)throw new Error("asset upload failed: "+r.status+" "+JSON.stringify(j.errors||j).slice(0,400));
    done+=n;log(`uploaded ${done}/${need} (${(bytes/1e6).toFixed(1)} MB b64 in last request, HTTP ${r.status})`);if(j.result&&j.result.jwt)completion=j.result.jwt}}
  if(!completion)throw new Error("asset upload finished without a completion JWT");
  const md={...meta,assets:{jwt:completion,config:assetConfig}};
  const fd=new FormData();fd.append("metadata",new Blob([JSON.stringify(md)],{type:"application/json"}));
  fd.append(meta.main_module,new Blob([worker],{type:"application/javascript+module"}),meta.main_module);
  const up=await cf(tok,"PUT",`/accounts/${acc}/workers/scripts/${script}`,fd);
  log("script uploaded; startup_time_ms:",up.result&&up.result.startup_time_ms,"etag:",up.result&&up.result.etag);
  await new Promise(r=>setTimeout(r,15000));
  const bad=await smoke(host,smokePaths);
  if(bad.length){let rb="no previous version known";if(prev){try{await rollback(tok,acc,script,prev,"auto-rollback: smoke failed "+bad.join(","));rb="rolled back to "+prev}catch(e){rb="ROLLBACK FAILED: "+e.message}}
    throw new Error(`smoke check failed after deploy (${bad.join("; ")}); ${rb}`)}
  return true}
