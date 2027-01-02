import assert from "node:assert/strict";
import fs from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {validatePvoxV1,createPvoxSurfaceMeshV1} from "@plasius/gpu-model-voxel";
import {createNativeQueryScene,prepareNativeGeometry} from "@plasius/gpu-model-renderer";
import * as w from "@plasius/gpu-world-generator";
import {intersectSphereAabb} from "@plasius/gpu-physics/collision";
import * as esm from "@plasius/spellcraft";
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
 {kind:"vitality",spellId:"fixture-heal",effectId:"fixture-restoration",maxUnits:200,targetId:"living"},
 {kind:"anchor",spellId:"fixture-anchor",effectId:"fixture-anchor-effect",targetId:"body"},
 {kind:"illumination",spellId:"fixture-light",effectId:"fixture-light-effect",energyUnits:200,targetId:"lamp"}
];
const common={type:"spellcraftDeclaration",version:"1.0.0",targetKind:"entity",reserve:{base:31,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},range:{base:9,memory:4,power:2,maximum:1000},duration:{base:3,concurrency:1,maximum:60},chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}};
const policy={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false};
const clone=x=>JSON.parse(JSON.stringify(x));
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
function host(api,spec,archive=[],stored){
 const {targetId,...profile}=spec,actorId="fixture-"+spec.kind;
 const engine=api.createSpellcraftEngine([{...common,spellId:profile.spellId,effectId:profile.effectId}]),book=api.createSpellbook(),definitions=[{spellId:profile.spellId,declarationRevision:"fixture-r1"}];
 const meta={schemaVersion:1,actorId,targetId,revision:0,lastSequence:0,lastCastRevision:0,lastDecisionId:null,atMs:0,kind:spec.kind};
 const effect=spec.kind==="vitality"?{...meta,sourceUnits:260,health:650,maximumHealth:1000,alive:true}:spec.kind==="anchor"?{...meta,activeUntilMs:0}:{...meta,sourceUnits:1000,emittedUnits:0,activeUntilMs:0};
 const records=archive.map(clone);
 let s=stored?clone(stored):{effect,body:{id:"body",position:[.5,1.5,.5],radius:.2},book:book.create(actorId),caster:{actorId,revision:0,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:2,knownSpellIds:[]},receipts:[]};
 s.book=book.restore(s.book);
 assert.ok(s.book.entries.every(e=>records.some(r=>canonical(r)===canonical(e.grant))&&(!e.revocation||records.some(r=>canonical(r)===canonical(e.revocation)))));
 assert.deepEqual(s.caster.knownSpellIds,book.knownSpellIds(s.book,definitions));
 assert.deepEqual(api.advanceWorldEffectV1(s.effect,{schemaVersion:1,expectedRevision:s.effect.revision,resultingRevision:s.effect.revision+1,atMs:s.effect.atMs}),s.effect);
 function getReceipt(revoke=false){
  const prior=s.book.entries.find(e=>!e.revocation);
  const common={type:"spellbookAuthorityReceipt",version:"1.0.0",receiptId:"fixture-"+s.book.revision,evidenceRef:"fixture-academy",actorId,spellId:profile.spellId,declarationRevision:"fixture-r1",expectedActorRevision:s.caster.revision,expectedBookRevision:s.book.revision};
  const r=revoke?{...common,kind:"revoke",grantReceiptId:prior.grant.receiptId}:{...common,kind:"grant"};
  records.push(clone(r));return r;
 }
 function learn(r,accepted){
  const p=book.prepare(s.book,r,records.find(a=>a.receiptId===r.receiptId),{actorId,actorRevision:s.caster.revision,capabilityAllowed:accepted,evolutionIIOrLater:accepted,prerequisitesMet:accepted,declarationRevision:"fixture-r1"});
  if(p.status!=="prepared")return p.status;
  s={...s,book:p.next,caster:{...s.caster,revision:s.caster.revision+1,knownSpellIds:book.knownSpellIds(p.next,definitions)}};return "learned";
 }
 function cast(id,options={}){
  if(s.receipts.includes(id))return "duplicate";
  const hit=native.contact(s,targetId);assert.ok(hit?.visible&&hit.id===targetId);
  const p=engine.evaluate({type:"spellcraftCast",version:"1.0.0",decisionId:id,...policy,spellId:profile.spellId,targetId,caster:s.caster,expectedRevision:s.caster.revision,expectedFocusEpoch:s.caster.focusEpoch,targets:[{targetId,kind:"entity",distance:hit.distance,visible:hit.visible}]});
  if(p.status!=="admitted")return p.reason;
  const cast=engine.commit(p,s.caster,{...policy,cancelled:!!options.cancel});if(cast.status!=="committed")return cast.reason;
  const world=s.effect;
  try{
   const candidate=api.prepareWorldEffectV1(world,{schemaVersion:1,decisionId:id,expectedRevision:world.revision,resultingRevision:world.revision+1,sequence:world.lastSequence+1,atMs:world.atMs,profile,before:s.caster,cast,admission:policy,
    contact:{actorId,targetId,distance:hit.distance,visible:hit.visible,eligible:options.eligible!==false,worldRevision:world.revision,atMs:world.atMs}});
   if(options.fail)return "rollback";
   s={...s,effect:candidate,caster:cast.caster,receipts:[...s.receipts,id]};return "committed";
  }catch(e){assert.ok(e instanceof api.WorldEffectError);return e.code;}
 }
 function advance(atMs){const w=s.effect;s={...s,effect:api.advanceWorldEffectV1(w,{schemaVersion:1,expectedRevision:w.revision,resultingRevision:w.revision+1,atMs})};}
 function cancel(){const w=s.effect;s={...s,effect:api.cancelWorldEffectV1(w,{schemaVersion:1,expectedRevision:w.revision,resultingRevision:w.revision+1,atMs:w.atMs,actorId,targetId,authorized:true})};}
 function move(dx){
  if(s.effect.kind==="anchor"&&s.effect.activeUntilMs>s.effect.atMs)return false;
  const {position,radius}=s.body,delta=[dx,0,0],hits=cells.flatMap(b=>{const v=sweepSphereAabb({center:position,radius},delta,b);return v?[v]:[];}).sort((a,b)=>a.time-b.time);
  const time=hits.length?Math.max(0,hits[0].time-1e-6):1,newPosition=[position[0]+dx*time,position[1],position[2]];
  if(!native.pathLoaded(s,position,newPosition,radius))return false;
  s={...s,body:{...s.body,position:newPosition}};return true;
 }
 function visible(){
  if(s.effect.kind!=="illumination"||s.effect.activeUntilMs<=s.effect.atMs)return false;
  const hit=native.illuminationContact(s,"oak");return !!hit?.visible&&hit.id==="oak"&&hit.distance<=4.5;
 }
 return {snap:()=>clone(s),authority:()=>clone(records),getReceipt,learn,cast,advance,cancel,move,visible};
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
  let h=host(api,spec);assert.equal(h.cast("unlearned"),"not-learned");
  const grant=h.getReceipt();assert.equal(h.learn({...grant,evidenceRef:"forged"},true),"denied");assert.equal(h.learn(grant,false),"denied");assert.equal(h.learn(grant,true),"learned");
  const start=h.snap();assert.equal(h.cast("cancel",{cancel:true}),"cancelled");assert.equal(h.cast("ineligible",{eligible:false}),"target-ineligible");assert.equal(h.cast("rollback",{fail:true}),"rollback");assert.deepEqual(h.snap(),start);
  assert.equal(h.cast("applied"),"committed");assert.equal(h.snap().caster.reserve,69);
  const first=h.snap();h=await casReopen(api,spec,h,entry+"-"+spec.kind);assert.deepEqual(h.snap(),first);assert.equal(h.cast("applied"),"duplicate");
  const branch=host(api,spec,h.authority(),h.snap());assert.equal(branch.learn(branch.getReceipt(true),true),"learned");assert.equal(branch.cast("revoked"),"not-learned");
  if(spec.kind==="vitality"){
   assert.equal(first.effect.sourceUnits,60);assert.equal(first.effect.health,850);assert.equal(h.cast("second"),"committed");assert.equal(h.snap().effect.sourceUnits,0);assert.equal(h.snap().effect.health,910);assert.equal(h.cast("empty"),"no-capacity");
   receipts.push({kind:spec.kind,health:910,source:0,remainingReserve:h.snap().caster.reserve});
  }else if(spec.kind==="anchor"){
   assert.equal(h.move(3),false);assert.deepEqual(h.snap(),first);const cancel=host(api,spec,h.authority(),h.snap());cancel.cancel();assert.equal(cancel.move(3),true);assert.ok(cancel.snap().body.position[0]<2.8);
   h.advance(5000);assert.equal(h.move(3),true);assert.ok(h.snap().body.position[0]>2.79&&h.snap().body.position[0]<2.8);
   const hit=native.contact(h.snap(),"body");assert.equal(hit.id,"body");assert.ok(!cells.some(c=>(intersectSphereAabb({center:h.snap().body.position,radius:.2},c)?.penetration??0)>1e-7));
   receipts.push({kind:spec.kind,activeUntil:first.effect.activeUntilMs,expiredPosition:h.snap().body.position,solidCells:mesh.solidVoxelCount});
  }else{
   assert.equal(first.effect.sourceUnits,800);assert.equal(first.effect.emittedUnits,200);assert.equal(h.visible(),true);lightBlocked=true;assert.equal(h.visible(),false);lightBlocked=false;
   h.advance(5000);assert.equal(h.visible(),false);assert.equal(h.snap().effect.sourceUnits,800);assert.equal(h.snap().effect.emittedUnits,200);
   receipts.push({kind:spec.kind,source:800,emitted:200,occlusion:true,expiredDarkness:true});
  }
 }
 console.log(JSON.stringify({entry,receipts,casWrites:3},null,2));
}
