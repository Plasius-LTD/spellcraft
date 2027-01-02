import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,sep} from "node:path";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??"playwright");
const root=fileURLToPath(new URL(".",import.meta.url));
const browser=await chromium.launch({headless:true,channel:"chrome",ignoreDefaultArgs:["--enable-unsafe-swiftshader"],args:["--enable-unsafe-webgpu","--enable-features=Metal"]});
try{
 const page=await browser.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",async route=>{
  const url=new URL(route.request().url()),file=resolve(root,"."+url.pathname);
  if(url.origin!=="http://localhost"||!file.startsWith(resolve(root)+sep))return route.abort();
  return route.fulfill({body:await readFile(file),contentType:file.endsWith(".html")?"text/html":"text/javascript"});
 });
 await page.goto("http://localhost/material-fluid-gpu.html");await page.waitForFunction(()=>!!globalThis.probe);
 const grid=JSON.parse(await readFile(resolve(root,"gpu-grid.json"),"utf8"));
 const result=await page.evaluate(grid=>globalThis.probe(grid),grid);
 const ix=x=>x+5*(1+3);
 assert.deepEqual([1,2,3].map(x=>result.receipt.blocked[ix(x)]),[1024,0,0]);
 assert.deepEqual([1,2,3].map(x=>result.receipt.open[ix(x)]),[512,256,256]);
 assert.deepEqual(result.errors,[]);assert.deepEqual(errors,[]);
 assert.ok(result.adapter.vendor&&result.adapter.architecture);
 console.log(JSON.stringify({adapter:result.adapter,cpuGpuExact:true,blocked:[1024,0,0],open:[512,256,256],errors},null,2));
}finally{await browser.close();}
