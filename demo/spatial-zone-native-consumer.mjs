import assert from "node:assert/strict";
import fs from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {validatePvoxV1,createPvoxSurfaceMeshV1} from "@plasius/gpu-model-voxel";
import {createNativeQueryScene,prepareNativeGeometry} from "@plasius/gpu-model-renderer";
import * as w from "@plasius/gpu-world-generator";
import {intersectSphereAabb} from "@plasius/gpu-physics/collision";
import * as esm from "@plasius/spellcraft";
import {sampleAcousticScene,DEFAULT_ACOUSTIC_MATERIALS} from "@plasius/game-audio-spatial";
import {createRequire} from "node:module";
import {sweepSphereAabb} from "@plasius/gpu-physics/collision";
const require=createRequire(import.meta.url);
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
const spec={sizeX:5,sizeY:3,sizeZ:5,voxelSize:1};
const materials=new Uint16Array(75),density=new Float32Array(75).fill(-1),cells=[];
const ix=(x,y,z)=>x+5*(z+5*y);
for(let y=0;y<3;y++)for(let z=0;z<5;z++)for(let x=0;x<5;x++){
 if(y===0||x===3&&y===1&&z===0){
  const i=ix(x,y,z);materials[i]=w.VoxelMaterial.Rock;density[i]=1;
  cells.push({min:[x,y,z],max:[x+1,y+1,z+1]});
 }
}
const chunk={schemaVersion:1,key:{seed:0,cx:0,cy:0,cz:0},spec,climate:"temperate",biome:w.getWorldBiomeProfile("temperate"),materials,density,fields:new Float32Array(75*w.VOXEL_FIELD_STRIDE),fieldStride:w.VOXEL_FIELD_STRIDE,resources:[],bounds:{min:[0,0,0],max:[5,3,5]},coordinateConvention:w.WORLD_GENERATOR_COORDINATE_CONVENTION};
const mesh=w.buildVoxelCollisionMesh(chunk);assert.equal(mesh.solidVoxelCount,26);assert.equal(cells.length,26);
const mat=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const terrainPositions=[],terrainNormals=[];for(const index of mesh.indices){terrainPositions.push(...mesh.positions.slice(index*3,index*3+3));terrainNormals.push(...mesh.normals.slice(index*3,index*3+3));}
const terrain={instanceId:90,geometry:prepareNativeGeometry({positions:Float32Array.from(terrainPositions),normals:Float32Array.from(terrainNormals)}),world:mat,side:"both"};
const living=place("tree_oak",11,-3,0,2.8),stone=place("rocks-large",22,-6,0,.85);
const oak=place("tree_oak",33,0,0,2.8),lamp=place("rocks-large",55,0,-3,.85),occluder=place("wall",77,0,-1.5,1.6);
let reedAt=7,lightBlocked=false,loaded=true;
const names={11:"living",22:"stone",33:"oak",44:"reed",55:"lamp",66:"body",77:"occluder",90:"terrain"};
function movingBody(s){const body=place("rocks-large",66,s.body.position[0],s.body.position[2],.4),matrix=body.world.slice();matrix[13]=s.body.position[1]-.2;return {...body,world:matrix};}
function scene(s,illumination=false){
 const reed=place("tree_oak",44,reedAt,0,1);
 return createNativeQueryScene([living,stone,oak,reed,lamp,movingBody(s),...(illumination?[]:[terrain]),...(lightBlocked?[occluder]:[])],200000);
}
function aim(s,target,illumin=false){
 const [x,y,z]=target==="body"?s.body.position:target==="living"?[-3,.4,0]:target==="stone"?[-6,.4,0]:target==="lamp"||target==="zone-anchor"?[0,.4,-3]:target==="oak"?[0,.4,0]:[reedAt,.4,0];
 const origin=illumin?[0,1.3,-3]:[x,y,z+1.8];
 const delta=[x-origin[0],y-origin[1],z-origin[2]],distance=Math.hypot(...delta);
 if(distance<.01)return null;
 const query=target==="oak"||target==="reed"||illumin?scene(s,true):scene(s);
 const hit=query.firstHit({origin,direction:delta.map(n=>n/distance),near:.01,far:distance+1});
 if(!hit)return null;
 const id=target==="zone-anchor"&&hit.instanceId===55?"zone-anchor":names[hit.instanceId];
 return {id,visible:id===target,distance:hit.distance};
}
const native={
 contact:(s,t)=>aim(s,t),
 collisionCells:()=>cells,
 pathLoaded:(_s,a,b,r)=>loaded&&[a,b].every(p=>p[0]-r>=0&&p[0]+r<=5&&p[2]-r>=0&&p[2]+r<=5&&p[1]-r>=0&&p[1]+r<=3),
 illuminationContact:(s,t)=>aim(s,t,true),
 entrants:(s)=>["oak","reed"].flatMap(t=>{const x=t==="oak"?0:reedAt;if(Math.hypot(x,3,.9)>4.5)return [];const hit=aim(s,t,true);return hit&&hit.visible?[hit]:[];})
};
const specs=[
 {kind:"repulsion",spellId:"fixture-repulse",effectId:"fixture-repel",maxDisplacementMm:3000,targetId:"body"},
 {kind:"silence",spellId:"fixture-silence",effectId:"fixture-sound",envelope:{halfExtentMm:[300,100,100],transmission:.2,absorption:.5,lowPassHz:500},targetId:"body"},
 {kind:"burn-zone",spellId:"fixture-burn-zone",effectId:"heat",radiusMm:4500,threadCost:1,targetId:"zone-anchor"}
];
const common={type:"spellcraftDeclaration",version:"1.0.0",reserve:{base:31,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},range:{base:9,memory:4,power:2,maximum:1000},duration:{base:3,concurrency:1,maximum:60},chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}};
const policy={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false};
const clone=x=>JSON.parse(JSON.stringify(x));
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
function host(api,spec,archive=[],stored){
 const {targetId,...rawProfile}=spec,profile=spec.kind==="burn-zone"?{spellId:spec.spellId,effectId:spec.effectId,radiusMm:spec.radiusMm,threadCost:spec.threadCost}:rawProfile,actorId="fixture-"+spec.kind,kind=spec.kind==="burn-zone"?"point":"entity";
 const engine=api.createSpellcraftEngine([{...common,targetKind:kind,spellId:profile.spellId,effectId:profile.effectId}]),book=api.createSpellbook(),definitions=[{spellId:profile.spellId,declarationRevision:"fixture-r1"}];
 const meta={schemaVersion:1,actorId,targetId,revision:0,lastSequence:0,lastCastRevision:0,lastDecisionId:null,atMs:0,kind:spec.kind};
 const material=targetId=>({targetId,atMs:0,sequence:0,health:9000,fuelMs:5000,burnMs:0});
 const effect=spec.kind==="repulsion"?{...meta,bodyRevision:0,positionMm:[500,1500,500],anchored:false}:spec.kind==="silence"?{...meta,activeUntilMs:0,envelope:null}:
  {...meta,threadCapacity:2,threadsOccupied:1,materialProfile:{heatId:"heat",quenchId:"quench",damagePerMs:1},materials:[material("oak"),material("reed")],field:null};
 const records=archive.map(clone);
 let s=stored?clone(stored):{effect,body:{id:"body",position:[.5,1.5,.5],radius:.2},book:book.create(actorId),caster:{actorId,revision:0,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:2,knownSpellIds:[]},receipts:[]};
 s.book=book.restore(s.book);
 assert.ok(s.book.entries.every(e=>records.some(r=>canonical(r)===canonical(e.grant))&&(!e.revocation||records.some(r=>canonical(r)===canonical(e.revocation)))));
 assert.deepEqual(s.caster.knownSpellIds,book.knownSpellIds(s.book,definitions));
 assert.deepEqual(spec.kind==="burn-zone"?api.restoreBurnZoneWorldSnapshotV1(s.effect):api.restoreSpatialWorldEffectV1(s.effect),s.effect);
 if(spec.kind==="repulsion")assert.deepEqual(s.body.position,s.effect.positionMm.map(mm=>mm/1000));
 function getReceipt(revoke=false){
  const prior=s.book.entries.find(e=>!e.revocation),common={type:"spellbookAuthorityReceipt",version:"1.0.0",receiptId:"fixture-"+s.book.revision,evidenceRef:"fixture-academy",actorId,spellId:profile.spellId,declarationRevision:"fixture-r1",expectedActorRevision:s.caster.revision,expectedBookRevision:s.book.revision};
  const r=revoke?{...common,kind:"revoke",grantReceiptId:prior.grant.receiptId}:{...common,kind:"grant"};records.push(clone(r));return r;
 }
 function learn(r,accepted){
  const p=book.prepare(s.book,r,records.find(a=>a.receiptId===r.receiptId),{actorId,actorRevision:s.caster.revision,capabilityAllowed:accepted,evolutionIIOrLater:accepted,prerequisitesMet:accepted,declarationRevision:"fixture-r1"});
  if(p.status!=="prepared")return p.status;s={...s,book:p.next,caster:{...s.caster,revision:s.caster.revision+1,knownSpellIds:book.knownSpellIds(p.next,definitions)}};return "learned";
 }
 function contacts(){
  return native.entrants(s).map(hit=>({targetId:hit.id,positionMm:[hit.id==="oak"?0:reedAt*1000,400,0],visible:hit.visible,eligible:true})).sort((a,b)=>a.targetId.localeCompare(b.targetId));
 }
 function nativePlan(){
  const {position,radius}=s.body,delta=[3,0,0],hits=native.collisionCells(s).flatMap(b=>{const v=sweepSphereAabb({center:position,radius},delta,b);return v?[v]:[];}).sort((a,b)=>a.time-b.time);
  const fraction=hits.length?Math.max(0,hits[0].time-1e-6):1;
  const resultMm=[Math.floor((position[0]+3*fraction)*1000),Math.round(position[1]*1000),Math.round(position[2]*1000)],destination=resultMm.map(mm=>mm/1000);
  const pathLoaded=native.pathLoaded(s,position,destination,radius),occupancyClear=!cells.some(c=>(intersectSphereAabb({center:destination,radius},c)?.penetration??0)>1e-7);
  assert.equal(hits.length>0,true);
  return {schemaVersion:1,actorId,bodyId:targetId,worldRevision:s.effect.revision,expectedBodyRevision:s.effect.bodyRevision,resultingBodyRevision:s.effect.bodyRevision+1,originMm:s.effect.positionMm,intendedDeltaMm:[3000,0,0],resultMm,loadedPath:pathLoaded,collisionChecked:true,occupancyClear};
 }
 function cast(id,options={}){
  if(s.receipts.includes(id))return "duplicate";
  const hit=native.contact(s,targetId);assert.ok(hit?.visible&&hit.id===targetId);
  const p=engine.evaluate({type:"spellcraftCast",version:"1.0.0",decisionId:id,...policy,spellId:profile.spellId,targetId,caster:s.caster,expectedRevision:s.caster.revision,expectedFocusEpoch:s.caster.focusEpoch,targets:[{targetId,kind,distance:hit.distance,visible:hit.visible}]});
  if(p.status!=="admitted")return p.reason;
  const cast=engine.commit(p,s.caster,{...policy,cancelled:!!options.cancel});if(cast.status!=="committed")return cast.reason;
  const world=s.effect,request={schemaVersion:1,decisionId:id,expectedRevision:world.revision,resultingRevision:world.revision+1,sequence:world.lastSequence+1,atMs:world.atMs,profile,before:s.caster,cast,admission:policy,contact:{actorId,targetId,distance:hit.distance,visible:hit.visible,eligible:options.eligible!==false,worldRevision:world.revision,atMs:world.atMs}};
  try{
   const candidate=spec.kind==="burn-zone"?api.prepareBurnZoneV1(world,{...request,fieldId:"fixture-zone",anchorMm:[0,1300,-3000],anchorEligible:true,contacts:contacts()}):
    api.prepareSpatialWorldEffectV1(world,{...request,plan:spec.kind==="repulsion"?nativePlan():null});
   if(options.fail)return "rollback";
   const body=spec.kind==="repulsion"?{...s.body,position:candidate.positionMm.map(mm=>mm/1000)}:s.body;
   s={...s,effect:candidate,body,caster:cast.caster,receipts:[...s.receipts,id]};return "committed";
  }catch(e){assert.ok(e instanceof api.WorldEffectError);return e.code;}
 }
 function tick(atMs){return {schemaVersion:1,expectedRevision:s.effect.revision,resultingRevision:s.effect.revision+1,atMs};}
 function advance(atMs,anchorEligible=!!s.effect.field){
  const w=s.effect,next=spec.kind==="burn-zone"?api.advanceBurnZoneV1(w,{...tick(atMs),fieldId:w.field?.fieldId??null,anchorEligible,contacts:w.field?contacts():[]}):api.advanceSpatialSilenceV1(w,tick(atMs));
  s={...s,effect:next};
 }
 function cancel(){const w=s.effect,r={...tick(w.atMs),actorId,targetId,authorized:true};s={...s,effect:spec.kind==="burn-zone"?api.cancelBurnZoneV1(w,{...r,fieldId:"fixture-zone"}):api.cancelSpatialSilenceV1(w,r)};}
 function hearing(behindWall=false){
  const emitter=s.body.position,listener=[behindWall?4.5:2.5,1.5,.5],obstacles=cells.map((c,i)=>({...c,obstacleId:"native-voxel-"+i,material:DEFAULT_ACOUSTIC_MATERIALS.stone}));
  if(s.effect.kind==="silence"&&s.effect.envelope){
   const e=s.effect.envelope,half=e.halfExtentMm.map(n=>n/1000);
   obstacles.push({obstacleId:"fixture-silence",min:emitter.map((n,i)=>n-half[i]),max:emitter.map((n,i)=>n+half[i]),material:{materialId:"fixture-silence",transmission:e.transmission,absorption:e.absorption,lowPassHz:e.lowPassHz}});
  }
  const a=sampleAcousticScene({listener,emitter,obstacles});return {gain:a.gain,lowPassHz:a.lowPassHz,heard:a.gain>=.3,obstacleIds:a.obstacleIds};
 }
 return {snap:()=>clone(s),authority:()=>clone(records),getReceipt,learn,cast,advance,cancel,hearing};
}
async function casReopen(api,spec,h,label){
 const actor=h.snap(),archive=h.authority(),identity={gameId:"world-effect-"+label,rulesVersion:"1.0.0",contentVersion:"1.0.0"};
 const checkpoint=parseCheckpoint({...identity,type:"gameCheckpoint",version:"1.0.0",tick:actor.caster.revision,randomState:123,stateJson:JSON.stringify(actor),players:[{playerId:"fixture",sequence:-1}],pending:[]});
 let local=null,cloud=null,operation=null,writes=0;
 const localPort={async read(_k,signal){signal.throwIfAborted();return structuredClone(local);},async write(_k,expected,value,signal){signal.throwIfAborted();if(expected!==(local?.revision??null))return {status:"conflict"};local={revision:(local?.revision??0)+1,value:structuredClone(value)};return {status:"written",revision:local.revision};}};
 const cloudPort={async read(_k,signal){signal.throwIfAborted();return structuredClone(cloud);},async write(_k,a,signal){signal.throwIfAborted();if(operation?.id===a.id){assert.deepEqual(operation,structuredClone(a));return {status:"saved",revision:"1"};}if(cloud||a.expectedRevision!==null)return {status:"conflict"};
  host(api,spec,archive,JSON.parse(parseCheckpoint(a.checkpoint).stateJson));
  cloud={revision:"1",checkpoint:structuredClone(a.checkpoint)};operation=structuredClone(a);writes++;throw Error("synthetic ACK lost");}};
 const options={scope:"world-effect-"+label,identity,local:localPort,cloud:cloudPort,timeoutMs:5000,operationId:()=>label+"-once"};
 let session=createSaveSession(options);assert.equal((await session.load()).status,"ready");assert.equal((await session.stage(checkpoint)).status,"stored");assert.equal((await session.flush()).status,"unavailable");session.dispose();
 session=createSaveSession(options);assert.equal((await session.load()).status,"ready");assert.equal((await session.flush()).status,"saved");session.dispose();
 session=createSaveSession(options);const opened=await session.load();assert.equal(opened.status,"ready");assert.deepEqual(opened.checkpoint,checkpoint);session.dispose();assert.equal(writes,1);return host(api,spec,archive,JSON.parse(opened.checkpoint.stateJson));
}
for(const [entry,api] of [["esm",esm],["cjs",require("@plasius/spellcraft")]]){
 const receipts=[];
 for(const spec of specs){
  reedAt=7;let h=host(api,spec);assert.equal(h.cast("unlearned"),"not-learned");
  const grant=h.getReceipt();assert.equal(h.learn({...grant,evidenceRef:"forged"},true),"denied");assert.equal(h.learn(grant,false),"denied");assert.equal(h.learn(grant,true),"learned");
  const initial=h.snap(),clear=spec.kind==="silence"?h.hearing():null;
  if(clear){assert.equal(clear.heard,true);assert.equal(h.hearing(true).heard,false);}
  assert.equal(h.cast("cancel",{cancel:true}),"cancelled");assert.equal(h.cast("ineligible",{eligible:false}),"target-ineligible");assert.equal(h.cast("rollback",{fail:true}),"rollback");assert.deepEqual(h.snap(),initial);
  if(spec.kind==="repulsion"){loaded=false;assert.equal(h.cast("missing"),"target-ineligible");assert.deepEqual(h.snap(),initial);loaded=true;}
  assert.equal(h.cast("applied"),"committed");assert.equal(h.snap().caster.reserve,69);
  const first=h.snap();h=await casReopen(api,spec,h,entry+"-"+spec.kind);assert.deepEqual(h.snap(),first);assert.equal(h.cast("applied"),"duplicate");
  const branch=host(api,spec,h.authority(),h.snap());assert.equal(branch.learn(branch.getReceipt(true),true),"learned");assert.equal(branch.cast("revoked"),"not-learned");
  if(spec.kind==="repulsion"){
   assert.deepEqual(h.snap().body.position,[2.799,1.5,.5]);
   assert.equal(native.contact(h.snap(),"body").id,"body");assert.ok(!cells.some(c=>(intersectSphereAabb({center:h.snap().body.position,radius:.2},c)?.penetration??0)>1e-7));
   receipts.push({kind:spec.kind,positionMm:h.snap().effect.positionMm,solidCells:mesh.solidVoxelCount,noPenetration:true});
  }else if(spec.kind==="silence"){
   const quiet=h.hearing();assert.equal(quiet.heard,false);assert.equal(quiet.lowPassHz,500);assert.ok(quiet.gain<clear.gain);assert.equal(h.hearing(true).heard,false);
   const cancelled=host(api,spec,h.authority(),h.snap());cancelled.cancel();assert.deepEqual(cancelled.hearing(),clear);
   h.advance(5000);assert.deepEqual(h.hearing(),clear);receipts.push({kind:spec.kind,clear,quiet,expired:h.hearing()});
  }else{
   assert.deepEqual(h.snap().effect.field.members,["oak"]);assert.equal(h.snap().effect.threadsOccupied,2);h.advance(1000);
   reedAt=3;h.advance(1000);assert.deepEqual(h.snap().effect.field.members,["oak","reed"]);assert.equal(h.snap().effect.materials[1].burnMs,4000);
   const entered=h.snap();h.advance(1000);assert.deepEqual(h.snap(),entered);
   h.advance(2000);reedAt=7;h.advance(2000);assert.deepEqual(h.snap().effect.field.members,["oak"]);
   reedAt=3;h.advance(2500);assert.equal(h.snap().effect.materials[1].burnMs,2500);assert.equal(h.snap().effect.materials[1].health,7500);
   const cancelled=host(api,spec,h.authority(),h.snap());cancelled.cancel();assert.equal(cancelled.snap().effect.threadsOccupied,1);assert.deepEqual(cancelled.snap().effect.materials,h.snap().effect.materials);
   const lost=host(api,spec,h.authority(),h.snap());lost.advance(2500,false);assert.equal(lost.snap().effect.field,null);
   h.advance(5000);assert.equal(h.snap().effect.threadsOccupied,1);assert.equal(h.snap().effect.materials[1].health,5000);assert.equal(h.snap().effect.field,null);
   receipts.push({kind:spec.kind,entered:entered.effect.field.members,exitThenReenter:true,reedHealth:5000,threadsReleased:1});
  }
 }
 console.log(JSON.stringify({entry,receipts,casWrites:3},null,2));
}
