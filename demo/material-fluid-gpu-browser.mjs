import {fluidTransportSweepWgsl,packFluidTransportSweep,stepFluidTransportSweep} from "@plasius/gpu-fluid";
globalThis.probe=async function(grid){
 const adapter=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});
 if(!adapter||adapter.info.isFallbackAdapter)throw Error("real WebGPU required");
 const device=await adapter.requestDevice();
 const errors=[];device.addEventListener("uncapturederror",e=>errors.push(e.error.message));
 const pipeline=device.createComputePipeline({layout:"auto",compute:{module:device.createShaderModule({code:fluidTransportSweepWgsl}),entryPoint:"sweep"}});
 async function sweep(fractions,solid,parity){
  const spec={sizeX:5,sizeY:3,sizeZ:3,axis:0,parity,rate:1};
  const make=(array,usage)=>{const b=device.createBuffer({size:array.byteLength,usage:usage|globalThis.GPUBufferUsage.COPY_DST});device.queue.writeBuffer(b,0,array);return b;};
  const f=make(Float32Array.from(fractions),globalThis.GPUBufferUsage.STORAGE|globalThis.GPUBufferUsage.COPY_SRC),s=make(Uint32Array.from(solid),globalThis.GPUBufferUsage.STORAGE),cfg=make(packFluidTransportSweep(spec),globalThis.GPUBufferUsage.UNIFORM);
  const out=device.createBuffer({size:f.size,usage:globalThis.GPUBufferUsage.MAP_READ|globalThis.GPUBufferUsage.COPY_DST});
  const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:f}},{binding:1,resource:{buffer:s}},{binding:2,resource:{buffer:cfg}}]});
  const cmd=device.createCommandEncoder(),pass=cmd.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(1);pass.end();cmd.copyBufferToBuffer(f,0,out,0,f.size);device.queue.submit([cmd.finish()]);
  await out.mapAsync(globalThis.GPUMapMode.READ);const read=Array.from(new Float32Array(out.getMappedRange()));out.unmap();[f,s,cfg,out].forEach(b=>b.destroy());
  const cpu=[...stepFluidTransportSweep(Float32Array.from(fractions),Uint8Array.from(solid),spec)];
  if(read.some((v,i)=>v!==cpu[i]))throw Error("CPU/GPU mismatch");
  return read;
 }
 const receipt={};
 for(const [key,value] of Object.entries(grid)){
  let f=value.water.map(n=>n/1024);f=await sweep(f,value.solid,1);f=await sweep(f,value.solid,0);
  receipt[key]=f.map(v=>v*1024);
 }
 await device.queue.onSubmittedWorkDone();const info={vendor:adapter.info.vendor,architecture:adapter.info.architecture};device.destroy();
 return {adapter:info,cpuGpuExact:true,errors,receipt};
};
