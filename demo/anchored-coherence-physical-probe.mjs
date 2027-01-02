// Copy alongside the installed native consumer after its native-batches.json
// exists. Existing Playwright and physical WebGPU only, no external requests.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {relative,resolve,sep} from "node:path";
import {createRequire} from "node:module";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??"playwright");
const root=fileURLToPath(new URL(".",import.meta.url));
const renderer=fileURLToPath(import.meta.resolve("@plasius/gpu-renderer"));
const rendererRequire=createRequire(renderer);
const camera=rendererRequire.resolve("@plasius/gpu-camera").replace(/\.cjs$/,".js");
const shared=rendererRequire.resolve("@plasius/gpu-shared/feedback-diagnostics").replace(/\.cjs$/,".js");
const schema=createRequire(shared).resolve("@plasius/schema/feedback-diagnostics-vocabulary").replace(/\.cjs$/,".js");
const asset=p=>{
 const absolute=resolve(p);assert.ok(absolute.startsWith(resolve(root)+sep));
 return "./"+relative(root,absolute).split(sep).join("/");
};
const imports={"@plasius/gpu-renderer":asset(renderer),"@plasius/gpu-camera":asset(camera),
 "@plasius/gpu-shared/feedback-diagnostics":asset(shared),"@plasius/schema/feedback-diagnostics-vocabulary":asset(schema)};
const html=`<!doctype html><html><meta charset="utf-8"><title>Anchored local field diagnostic</title>
<script type="importmap">${JSON.stringify({imports})}</script>
<style>body{margin:0}canvas{display:block;width:480px;height:360px}</style><canvas width="480" height="360"></canvas>
<script type="module">
import {createNativeSceneRenderer} from "@plasius/gpu-renderer";
const batches=await fetch("./native-batches.json").then(r=>r.json()),canvas=document.querySelector("canvas");
const adapter=await navigator.gpu?.requestAdapter();if(!adapter||adapter.info.isFallbackAdapter)throw Error("physical GPU required");
const errors=[];let renderer;
const gpu={getPreferredCanvasFormat:()=>navigator.gpu.getPreferredCanvasFormat(),requestAdapter:async()=>({requestDevice:async opts=>{
  const fresh=await navigator.gpu.requestAdapter();if(!fresh||fresh.info.isFallbackAdapter)throw Error("physical GPU required");
  const device=await fresh.requestDevice(opts);device.addEventListener("uncapturederror",e=>errors.push(e.error.message));return device;
}})};
window.probe={adapter:{vendor:adapter.info.vendor,architecture:adapter.info.architecture},
 async render(key){renderer?.destroy();renderer=await createNativeSceneRenderer({canvas,navigator:{gpu},maxVertices:10000});
 const snapshot=await renderer.renderAsync({vertices:new Float32Array(batches[key]),camera:{eye:[8,7,9],target:[2.8,1,1.5],fov:35},water:false,time:0});
 await new Promise(requestAnimationFrame);return snapshot;},
 finish(){renderer?.destroy();return errors;}};
</script></html>`;
const browser=await chromium.launch({headless:true,channel:"chrome",ignoreDefaultArgs:["--enable-unsafe-swiftshader"],args:["--enable-unsafe-webgpu","--enable-features=Metal"]});
try{
 const page=await browser.newPage({viewport:{width:480,height:360}});
 page.on("pageerror",e=>console.error(e.message));
 await page.route("**/*",async route=>{
  const url=new URL(route.request().url()),file=resolve(root,"."+url.pathname);
  if(url.origin!=="http://localhost"||!file.startsWith(resolve(root)+sep))return route.abort();
  if(url.pathname==="/native.html")return route.fulfill({body:html,contentType:"text/html"});
  return route.fulfill({body:await readFile(file),contentType:file.endsWith(".json")?"application/json":"text/javascript"});
 });
 await page.goto("http://localhost/native.html");await page.waitForFunction(()=>Boolean(globalThis.probe));
 const capture=async key=>{
  const snapshot=await page.evaluate(key=>globalThis.probe.render(key),key);
  const bytes=await page.locator("canvas").screenshot({path:key+".png"});
  return {snapshot,digest:createHash("sha256").update(bytes).digest("hex")};
 };
 const initial=await capture("initial"),damped=await capture("damped"),expired=await capture("expired");
 assert.ok(initial.snapshot.vertexCount>0);
 assert.equal(initial.snapshot.vertexCount,damped.snapshot.vertexCount);
 assert.equal(initial.snapshot.vertexCount,expired.snapshot.vertexCount);
 assert.notEqual(initial.digest,damped.digest);assert.equal(initial.digest,expired.digest);
 const errors=await page.evaluate(()=>globalThis.probe.finish());assert.deepEqual(errors,[]);
 console.log(JSON.stringify({adapter:await page.evaluate(()=>globalThis.probe.adapter),initial,damped,expired,errors},null,2));
}finally{await browser.close();}
