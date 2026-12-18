import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
const boot = fs.readFileSync("app/js/boot.js","utf8");
const manifest = JSON.parse(fs.readFileSync("dist/feed/latest.json"));
const bytes = fs.readFileSync("dist/feed/"+manifest.sha256+".json");
for (const mode of ["success","offline","corrupt","current","failed-init","timeout"]) {
  const sources = [];
  let expired, reload = false;
  const context = {
    crypto:webcrypto, URL, Blob, TextDecoder, location:{hash:"",href:"file:///app/index.html",
      replace(value) { assert.ok(value.endsWith("#local")); }, reload() { reload=true; }},
    setTimeout(fn,delay) { if(delay===4500) expired=fn; }, clearTimeout() {},
    document:{readyState:"complete",body:{},createElement:()=>({}),querySelector:()=>({}),
      head:{appendChild(node) {
        if (!node.src) return;
        sources.push(node.src);
        if (node.src.startsWith("blob:")) context.tvStarted=mode!=="failed-init";
        if (node.onload) node.onload();
      }}},
    fetch:async url=>{
      if(mode==="offline") throw Error("offline");
      if(mode==="timeout") expired();
      return {ok:true,json:async()=>manifest,arrayBuffer:async()=>mode==="corrupt"?new Uint8Array([0]):bytes};
    }
  };
  context.window=context;
  vm.runInNewContext(boot.replace("BUILD_NUMBER",mode==="current"?String(manifest.build):"0"),context);
  await new Promise(resolve=>setTimeout(resolve,80));
  assert.equal(reload,mode==="failed-init");
  if(mode==="success" || mode==="failed-init") assert.match(sources[0],/^blob:/);
  else assert.deepEqual(sources,["js/epg.js","js/app.js"]);
}
console.log("Update integrity, versions, timeout and rollback passed");
