import assert from "node:assert/strict";
import fs from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {validatePvoxV1,createPvoxSurfaceMeshV1} from "@plasius/gpu-model-voxel";
import {createNativeQueryScene,prepareNativeGeometry} from "@plasius/gpu-model-renderer";
import * as w from "@plasius/gpu-world-generator";
import {extractFluidFreeSurface} from "@plasius/gpu-fluid";
import {DEFAULT_ACOUSTIC_MATERIALS} from "@plasius/game-audio-spatial";
import {sweepSphereAabb} from "@plasius/gpu-physics/collision";
import {createHost,boundary,volume,count,left,gate,right,index} from "./material-fluid-native-host.ts";
import {parseCheckpoint} from "@plasius/game-runtime";
import {createSaveSession} from "@plasius/game-runtime/saves";
const catalog=JSON.parse(fs.readFileSync("catalog.json","utf8"));
const sha=x=>createHash("sha256").update(x).digest("hex");
const model={};
for(const [name,entry] of Object.entries(catalog)){
 const packed=fs.readFileSync("assets/"+entry.packedHash+".pvox");assert.equal(sha(packed),entry.packedHash);assert.equal(packed.length,entry.packedBytes);
 const raw=gunzipSync(packed);assert.equal(raw.length,entry.bytes);assert.equal(sha(raw),entry.hash);
 const v=await validatePvoxV1(new Uint8Array(raw));assert.equal(v.artifactSha256,entry.hash);
 model[name]=prepareNativeGeometry(createPvoxSurfaceMeshV1(v,{faceMerging:"greedy"}));
}
const place=(name,id,x,z,height)=>{
 const item=catalog[name],scale=height/item.h;
 return {instanceId:id,geometry:model[name],world:[scale,0,0,0,0,scale,0,0,0,0,-scale,0,x-scale*item.centre[0],0,z-scale*item.centre[2],1],side:"both"};
};
const spec={sizeX:5,sizeY:3,sizeZ:3,voxelSize:1},matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],worldIndex=(x,y,z)=>x+5*(z+3*y);
function nativeChunk(s){
 const mats=new Uint16Array(count),density=new Float32Array(count).fill(-1);
 for(let y=0;y<3;y++)for(let z=0;z<3;z++)for(let x=0;x<5;x++){
  const f=index(x,y,z),i=worldIndex(x,y,z);
  if(s.solid[f]){mats[i]=w.VoxelMaterial.Rock;density[i]=1;}
  else if(s.water[f]){mats[i]=w.VoxelMaterial.Water;density[i]=1;}
 }
 return {schemaVersion:1,key:{seed:0,cx:0,cy:0,cz:0},spec,climate:"temperate",biome:w.getWorldBiomeProfile("temperate"),materials:mats,density,
  fields:new Float32Array(count*w.VOXEL_FIELD_STRIDE),fieldStride:w.VOXEL_FIELD_STRIDE,resources:[],bounds:{min:[0,0,0],max:[5,3,3]},coordinateConvention:w.WORLD_GENERATOR_COORDINATE_CONVENTION};
}
function nativeSolid(s){
 const input=w.createVoxelFluidSimulationInputs(nativeChunk(s));
 const solid=Array(count).fill(0);
 for(let y=0;y<3;y++)for(let z=0;z<3;z++)for(let x=0;x<5;x++)solid[index(x,y,z)]=input.boundary.solid[worldIndex(x,y,z)];
 assert.equal(input.sourceSinks.length,0);
 return solid;
}
function geom(mesh){
 const positions=[],normals=[];
 for(const i of mesh.indices){positions.push(...mesh.positions.slice(i*3,i*3+3));normals.push(...mesh.normals.slice(i*3,i*3+3));}
 return prepareNativeGeometry({positions:Float32Array.from(positions),normals:Float32Array.from(normals)});
}
function nativeSpatial(s,water=true,emitter=false){
 const mesh=w.buildVoxelCollisionMesh(nativeChunk(s));
 assert.equal(mesh.solidVoxelCount,s.solid.reduce((a,b)=>a+b,0));assert.deepEqual(nativeSolid(s),s.solid);
 const placements=[{instanceId:1,geometry:geom(mesh),world:matrix,side:"both"}];
 if(water){
  const surface=extractFluidFreeSurface(volume(s),{boundary:boundary(s),threshold:.0001});
  if(surface.indices.length)placements.push({instanceId:2,geometry:geom(surface),world:matrix,side:"both"});
 }
 if(emitter){const p=place("rocks-large",3,1.5,1.5,.4),world=p.world.slice();world[13]=1.2;placements.push({...p,world});}
 return {scene:createNativeQueryScene(placements,100000),solidCells:mesh.solidVoxelCount};
}
function downward(s,x,water=true,emitter=false){
 const scene=nativeSpatial(s,water,emitter).scene;
 const hit=scene.firstHit({origin:[x,3,1.5],direction:[0,-1,0],near:.01,far:4});
 return hit&&{who:hit.instanceId,height:3-hit.distance,distance:hit.distance};
}
let occupied=false;
const ports={
 nativeSolid,
 occupantAtGate:()=>occupied,
 contact(s,target){
  const x=target==="gate-floor"||target==="fixture-gate"?2.5:target==="release-right"?3.5:1.5;
  const hit=downward(s,x,target!=="sound-emitter",target==="sound-emitter");if(!hit)return null;
  const visible=target==="gate-floor"?hit.who===1&&Math.abs(hit.height-1)<1e-5:
   target==="fixture-gate"?hit.who===1&&Math.abs(hit.height-2)<1e-5&&!!s.placement:
   target==="water-left"?hit.who===2:
   target==="release-right"?hit.who===1&&Math.abs(hit.height-1)<1e-5:hit.who===3;
  return {id:visible?target:"blocked",distance:hit.distance,visible};
 },
 acoustics(s){return s.solid[gate]?[{obstacleId:"native-gate",min:[2,1,1],max:[3,2,2],material:DEFAULT_ACOUSTIC_MATERIALS.stone}]:[];}
};
assert.notEqual(index(1,0,1),worldIndex(1,0,1));
let h=createHost(ports);
function qualify(spell,target,mode="draw"){
 assert.equal(h.issue(spell,false),null);
 assert.equal(h.preview(spell,target,"unlearned",mode).reason,"not-learned");
 const r=h.issue(spell,true);assert.ok(r);assert.equal(h.adopt({...r,evidenceRef:"forged"},true),"denied");assert.equal(h.adopt(r,false),"denied");assert.equal(h.adopt(r,true),"committed");assert.equal(h.adopt(r,true),"duplicate");
 const before=h.snap(),ticket=h.preview(spell,target,"cancel",mode);assert.equal(ticket.status,"admitted",JSON.stringify(ticket));
 assert.equal(h.commit(ticket,spell,target,"cancel",{mode,cancel:true}),"cancelled");assert.deepEqual(h.snap(),before);
 const revoke=h.issue(spell,true,true);assert.ok(revoke);const branch=createHost(ports,h.authority(),h.snap());assert.equal(branch.adopt(revoke,true),"committed");assert.equal(branch.preview(spell,target,"revoked",mode).reason,"not-learned");
}
function cast(spell,target,id,expected="committed",opts={}){
 const p=h.preview(spell,target,id,opts.mode);assert.equal(p.status,"admitted",JSON.stringify(p));assert.equal(h.commit(p,spell,target,id,opts),expected);return p;
}
function restore(h){const record=h.snap(),archive=h.authority();assert.throws(()=>createHost(ports,[],record));return createHost(ports,archive,record);}
function support(s){
 const hit=downward(s,2.5,false);assert.equal(hit.who,1);
 const top=hit.height,sweep=sweepSphereAabb({center:[2.5,3,1.5],radius:.2},[0,-3,0],{min:[2,top-1,1],max:[3,top,2]});assert.ok(sweep);
 assert.ok(Math.abs(sweep.position[1]-top-.2)<1e-6);
 return top;
}
async function casReopen(h,label){
 const actor=h.snap(),archive=h.authority(),identity={gameId:"catalogue-"+label,rulesVersion:"1.0.0",contentVersion:"1.0.0"};
 const checkpoint=parseCheckpoint({...identity,type:"gameCheckpoint",version:"1.0.0",tick:actor.revision,randomState:123,stateJson:JSON.stringify(actor),players:[{playerId:"fixture",sequence:-1}],pending:[]});
 let local=null,cloud=null,operation=null,writes=0;
 const localPort={
  async read(_key,signal){signal.throwIfAborted();return structuredClone(local);},
  async write(_key,expected,value,signal){signal.throwIfAborted();if(expected!==(local?.revision??null))return {status:"conflict"};local={revision:(local?.revision??0)+1,value:structuredClone(value)};return {status:"written",revision:local.revision};}
 };
 const cloudPort={
  async read(_key,signal){signal.throwIfAborted();return structuredClone(cloud);},
  async write(_key,a,signal){signal.throwIfAborted();
   if(operation?.id===a.id){assert.deepEqual(operation,structuredClone(a));return {status:"saved",revision:"1"};}
   if(cloud||a.expectedRevision!==null)return {status:"conflict"};
   createHost(ports,archive,JSON.parse(parseCheckpoint(a.checkpoint).stateJson));
   cloud={revision:"1",checkpoint:structuredClone(a.checkpoint)};operation=structuredClone(a);writes++;throw Error("synthetic lost ACK");
  }
 };
 const options={scope:"catalogue-"+label,identity,local:localPort,cloud:cloudPort,timeoutMs:5000,operationId:()=>label+"-once"};
 let session=createSaveSession(options);assert.equal((await session.load()).status,"ready");assert.equal((await session.stage(checkpoint)).status,"stored");assert.equal((await session.flush()).status,"unavailable");session.dispose();
 session=createSaveSession(options);assert.equal((await session.load()).status,"ready");assert.equal((await session.flush()).status,"saved");session.dispose();
 session=createSaveSession(options);const opened=await session.load();assert.equal(opened.status,"ready");assert.deepEqual(opened.checkpoint,checkpoint);session.dispose();assert.equal(writes,1);
 return createHost(ports,archive,JSON.parse(opened.checkpoint.stateJson));
}
qualify("proto-material-barrier","gate-floor");const start=h.snap(),initialCells=nativeSpatial(start,false).solidCells;
assert.equal(support(start),1);
occupied=true;cast("proto-material-barrier","gate-floor","occupied","blocked-placement");assert.deepEqual(h.snap(),start);occupied=false;
const stale=h.preview("proto-material-barrier","gate-floor","stale");occupied=true;assert.equal(h.commit(stale,"proto-material-barrier","gate-floor","stale"),"stale-world");occupied=false;
cast("proto-material-barrier","gate-floor","fail","rollback",{fail:true});assert.deepEqual(h.snap(),start);
cast("proto-material-barrier","gate-floor","place");assert.equal(h.snap().inventory.stock.length,0);assert.equal(h.snap().placedStock.stock[0].quantity,1);
assert.equal(support(h.snap()),2);assert.equal(nativeSpatial(h.snap(),false).solidCells,initialCells+1);
h=await casReopen(restore(h),"barrier-c");assert.equal(h.commit(null,"proto-material-barrier","gate-floor","place"),"duplicate");
h.transport(1);assert.equal(h.snap().water[left],1024);assert.equal(h.snap().water[gate],0);
const blockedFlow=h.snap().water;const blockedGrid={water:h.snap().water,solid:h.snap().solid};
assert.ok(h.hearing().obstacleIds.includes("native-gate"));const gateHearing=h.hearing();assert.equal(gateHearing.heard,false);
const barrier={acousticGate:gateHearing,solidBefore:initialCells,solidAfter:nativeSpatial(h.snap(),false).solidCells,raisedSupport:support(h.snap()),inventory:0,placed:1,blockedFlow:[blockedFlow[left],blockedFlow[gate],blockedFlow[right]]};
qualify("proto-salvage","fixture-gate");
occupied=true;cast("proto-salvage","fixture-gate","occluded-salvage","not-owned-or-blocked");occupied=false;
const salvageStart=h.snap();cast("proto-salvage","sound-emitter","not-owned","not-owned-or-blocked");assert.deepEqual(h.snap(),salvageStart);cast("proto-salvage","fixture-gate","salvage-fail","rollback",{fail:true});assert.deepEqual(salvageStart,h.snap());
cast("proto-salvage","fixture-gate","salvage");assert.equal(h.snap().inventory.stock[0].quantity,1);assert.equal(h.snap().placedStock.stock.length,0);
h=await casReopen(restore(h),"salvage-c");assert.equal(h.commit(null,"proto-salvage","fixture-gate","salvage"),"duplicate");assert.equal(support(h.snap()),1);
const openGrid={water:h.snap().water,solid:h.snap().solid};h.transport(1);assert.deepEqual([h.snap().water[left],h.snap().water[gate],h.snap().water[right]],[512,512,0]);
h.transport(0);assert.deepEqual([h.snap().water[left],h.snap().water[gate],h.snap().water[right]],[512,256,256]);
assert.equal(h.hearing().heard,true);
const salvage={acousticOpen:h.hearing(),restoredStock:h.snap().inventory.stock[0].quantity,solidAfter:nativeSpatial(h.snap(),false).solidCells,support:support(h.snap()),restoredFlow:[512,256,256]};

const wetGate=h.snap();const wetCandidate=createHost(ports,h.authority(),wetGate);assert.equal(wetCandidate.preview("proto-material-barrier","gate-floor","wet-placement").reason,"native-contact");assert.deepEqual(wetCandidate.snap(),wetGate);
h=createHost(ports);qualify("proto-water-draw","water-left");const drawStart=h.snap(),beforeSurface=downward(drawStart,1.5).height;
cast("proto-water-draw","water-left","draw-fail","rollback",{fail:true});assert.deepEqual(h.snap(),drawStart);
cast("proto-water-draw","water-left","draw");assert.equal(h.snap().vessel.stock[0].quantity,512);assert.equal(h.snap().water[left],512);const afterSurface=downward(h.snap(),1.5).height;
assert.equal(beforeSurface,2);assert.equal(afterSurface,1.5);
h=await casReopen(restore(h),"water-c");assert.equal(h.commit(null,"proto-water-draw","water-left","draw"),"duplicate");
cast("proto-water-draw","water-left","full-vessel","no-capacity");
cast("proto-water-draw","release-right","release","committed",{mode:"release"});assert.equal(h.snap().vessel.stock.length,0);assert.equal(h.snap().water[right],512);assert.equal(downward(h.snap(),3.5).height,1.5);
h=await casReopen(restore(h),"release-c");assert.equal(h.commit(null,"proto-water-draw","release-right","release",{mode:"release"}),"duplicate");
assert.equal(h.snap().water.reduce((a,b)=>a+b,0),1024);
const flow={originalSurface:beforeSurface,drawnSurface:afterSurface,transferred:512,releasedSurface:downward(h.snap(),3.5).height,worldUnits:h.snap().water.reduce((a,b)=>a+b,0),vesselUnits:0};

fs.writeFileSync("gpu-grid.json",JSON.stringify({blocked:blockedGrid,open:openGrid}));
console.log(JSON.stringify({entry:process.env.SPELLCRAFT_ENTRY??"esm",effectPreparations:3,exactCASWrites:4,barrier,salvage,flow},null,2));
