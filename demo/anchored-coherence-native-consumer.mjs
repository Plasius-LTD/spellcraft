// Copy beside a freshly installed candidate @plasius/spellcraft tarball and
// released gpu-world-generator0.2.0, gpu-physics0.2.0, gpu-model-renderer0.9.0,
// game-runtime0.3.0. No actual player spell, permission or world save.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {writeFileSync} from "node:fs";
import * as spell from "@plasius/spellcraft";
import * as world from "@plasius/gpu-world-generator";
import {sweepSphereAabb} from "@plasius/gpu-physics/collision";
import {prepareNativeGeometry,createNativeQueryScene,batchNativeSurfaces} from "@plasius/gpu-model-renderer";
import {parseCheckpoint} from "@plasius/game-runtime";
const require=createRequire(import.meta.url);
const schema={sizeX:6,sizeY:3,sizeZ:3,voxelSize:1};
const count=schema.sizeX*schema.sizeY*schema.sizeZ;
const index=(x,y,z)=>x+schema.sizeX*(z+schema.sizeZ*y);
const materials=new Uint16Array(count),density=new Float32Array(count).fill(-1);
for(let z=0;z<3;z++)for(let x=0;x<6;x++){materials[index(x,0,z)]=world.VoxelMaterial.Rock;density[index(x,0,z)]=1;}
for(let y=1;y<3;y++){materials[index(4,y,1)]=world.VoxelMaterial.Rock;density[index(4,y,1)]=1;}
const chunk={schemaVersion:1,key:{seed:0,cx:0,cy:0,cz:0},spec:schema,climate:"temperate",biome:world.getWorldBiomeProfile("temperate"),materials,density,
 fields:new Float32Array(count*world.VOXEL_FIELD_STRIDE),fieldStride:world.VOXEL_FIELD_STRIDE,resources:[],
 bounds:{min:[0,0,0],max:[6,3,3]},coordinateConvention:world.WORLD_GENERATOR_COORDINATE_CONVENTION};
const mesh=world.buildVoxelCollisionMesh(chunk),boundary=world.buildVoxelFluidBoundaryField(chunk);
const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const geometry=prepareNativeGeometry({positions:Float32Array.from(mesh.positions),normals:Float32Array.from(mesh.normals),indices:Uint32Array.from(mesh.indices)});
const query=createNativeQueryScene([{instanceId:1,geometry,world:matrix,side:"both"}],10000);
const anchorHit=query.firstHit({origin:[2.5,2.5,1.5],direction:[0,-1,0],near:0,far:3});assert.ok(anchorHit);
const anchor=[2500,Math.round((2.5-anchorHit.distance)*1000),1500];assert.deepEqual(anchor,[2500,1000,1500]);
const fixtureUnits=[500,100,200,400,600,300];
// Existing canonical says local field, not wall occlusion. Here reviewed
// marked cells are walked floor cells within the fixture's explicit radius.
// No arbitrary class-to-radius rule; wall beyond coverage stays actual solid.
const floorCells=fixtureUnits.map((units,x)=>({id:"cell-"+x,positionMm:[x*1000+500,1000,1500],activeUnits:units,bufferedUnits:0}));
const coverage=floorCells.filter(c=>Math.abs(c.positionMm[0]-anchor[0])<=1500).map(c=>c.id);
assert.deepEqual(coverage,["cell-1","cell-2","cell-3"]);
for(const id of coverage){
 const c=floorCells.find(v=>v.id===id),hit=query.firstHit({origin:[c.positionMm[0]/1000,2.5,1.5],direction:[0,-1,0],near:0,far:3});
 assert.ok(hit);assert.ok(Math.abs(2.5-hit.distance-1)<1e-6);
}
// The physical player route is checked against the actual native solid bitmap
// (world x,z,y order) using released physics sweeps. No invented force/physics
// effect: the canon effect affects environmental intensity along that route.
function travel(){
 let at=[.5,1.3,1.5];const route=[at];
 for(const desired of [1.5,2.5,3.5,5.5]){
  const displacement=[desired-at[0],0,0];let first=null;
  for(let y=0;y<3;y++)for(let z=0;z<3;z++)for(let x=0;x<6;x++)if(boundary.solid[index(x,y,z)]){
   const hit=sweepSphereAabb({center:at,radius:.2},displacement,{min:[x,y,z],max:[x+1,y+1,z+1]});
   if(hit&&(!first||hit.time<first.time))first=hit;
  }
  at=first?[...first.position]:[desired,at[1],at[2]];route.push(at);
 }
 return route;
}
const path=travel();assert.ok(Math.abs(path[4][0]-3.8)<1e-6);
const sample=(region)=>travel().map(p=>region.cells[Math.floor(p[0])].activeUnits);
const total=(region)=>region.cells.reduce((sum,c)=>sum+c.activeUnits+c.bufferedUnits,0);
const baselineRegion={schemaVersion:1,regionId:"fixture-corridor",actorId:"traveller",revision:0,atMs:0,lastSequence:0,lastCastRevision:0,
 threadCapacity:2,threadsOccupied:1,field:null,cells:floorCells};
const caster={actorId:"traveller",revision:0,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:2,knownSpellIds:["fixture-field"]};
// Synthetic compact declaration for testing the port; the numeric policy is
// the existing compact test fixture, NOT a registered MCC class 5 spell price.
const declaration={type:"spellcraftDeclaration",version:"1.0.0",spellId:"fixture-field",effectId:"fixture-coherence",targetKind:"point",
 reserve:{base:31,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},range:{base:9,memory:4,power:2,maximum:1000},
 duration:{base:3,concurrency:1,maximum:60},chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}};
const permitted={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false};
const request=(r,atMs)=>({schemaVersion:1,expectedRevision:r.revision,resultingRevision:r.revision+1,atMs});
const copy=value=>JSON.parse(JSON.stringify(value));
function host(api,value={region:baselineRegion,caster,receipt:null}){
 let stored=copy(value);
 const engine=api.createSpellcraftEngine([declaration]);
 function activate({expected=0,id="fixture-ward",allow=permitted,fail=false,signal}={}){
  if(stored.receipt?.id===id)return stored.receipt.expected===expected?"duplicate":"conflict";
  if(stored.region.revision!==expected)return "stale";
  const proposal=engine.evaluate({type:"spellcraftCast",version:"1.0.0",decisionId:id,...allow,spellId:declaration.spellId,targetId:"fixture-anchor",
   expectedRevision:stored.caster.revision,expectedFocusEpoch:stored.caster.focusEpoch,caster:stored.caster,
   targets:[{targetId:"fixture-anchor",kind:"point",distance:Math.hypot(path[0][0]-anchor[0]/1000,path[0][1]-anchor[1]/1000,path[0][2]-anchor[2]/1000),visible:true}]});
  if(proposal.status!=="admitted")return proposal.reason;
  const result=engine.commit(proposal,stored.caster,allow);assert.equal(result.status,"committed");
  const next=api.prepareAnchoredCoherenceFieldV1(stored.region,{...request(stored.region,stored.region.atMs),
   sequence:1,expectedCasterRevision:stored.caster.revision,regionId:stored.region.regionId,fieldId:id,anchorId:"fixture-anchor",
   anchorValidity:"valid",anchorMm:anchor,coveredCellIds:coverage,profile:{effectId:declaration.effectId,radiusMm:1500,unitsPerMs:2,capacityUnits:250,threadCost:1},cast:result},{signal});
  assert.equal(total(next),total(stored.region));
  if(fail)return "rollback";
  stored={region:next,caster:result.caster,receipt:{id,expected,cost:result.cost}};
  return "committed";
 }
 function advance(atMs,expected,fail=false){
  if(stored.region.revision!==expected)return "stale";
  const next=api.advanceAnchoredCoherenceFieldV1(stored.region,request(stored.region,atMs));
  assert.equal(total(next),total(stored.region));
  if(fail)return "rollback";stored={...stored,region:next};return "advanced";
 }
 return {activate,advance,snapshot:()=>copy(stored)};
}
function restore(state){
 const checkpoint=parseCheckpoint({type:"gameCheckpoint",version:"1.0.0",gameId:"coherence-field-fixture",rulesVersion:"1.0.0",contentVersion:"1.0.0",tick:state.region.revision,
 randomState:1,stateJson:JSON.stringify(state),players:[{playerId:"traveller",sequence:-1}],pending:[]});
 return JSON.parse(checkpoint.stateJson);
}
// Optional diagnostic native raster of the *actual* world floor/surface under
// the real active environmental state. Not the game UI or a canon VFX design.
function render(region){
 const ground={positions:Float32Array.from(mesh.positions),normals:Float32Array.from(mesh.normals),indices:Uint32Array.from(mesh.indices),world:matrix,tint:[.24,.24,.24]};
 const cells=region.cells.map((c,i)=>{
  const z=1,y=1.004,x=i,q=c.activeUnits/600;
  return {positions:new Float32Array([x,y,z,x+1,y,z,x+1,y,z+1,x,y,z+1]),normals:new Float32Array([0,1,0,0,1,0,0,1,0,0,1,0]),
   indices:new Uint16Array([0,2,1,0,3,2]),world:matrix,tint:[.12+.65*q,.58-.42*q,.42-.24*q]};
 }).filter((_,i)=>i!==4); // no marker through actual wall cell
 return Array.from(batchNativeSurfaces([ground,...cells],10000));
}
const batches={};
for(const [entry,api] of [["esm",spell],["cjs",require("@plasius/spellcraft")]]){
 const h=host(api),initial=h.snapshot();assert.equal(h.activate({allow:{...permitted,featureFlagEnabled:false}}),"disabled");
 assert.equal(h.activate({fail:true}),"rollback");assert.deepEqual(h.snapshot(),initial);
 assert.equal(h.activate(),"committed");const started=h.snapshot();assert.equal(started.caster.reserve,69);assert.equal(started.region.threadsOccupied,2);
 assert.equal(h.activate(),"duplicate");assert.deepEqual(h.snapshot(),started);
 assert.equal(h.advance(125,1,true),"rollback");assert.deepEqual(h.snapshot(),started);
 assert.equal(h.advance(125,1),"advanced");
 const damped=h.snapshot();assert.equal(damped.region.cells.reduce((a,c)=>a+c.bufferedUnits,0),250);
 assert.deepEqual(sample(initial.region),[500,100,200,400,400]);assert.deepEqual(sample(damped.region),[500,0,50,400,400]);
 const retry=host(api,restore(damped));assert.equal(retry.activate(),"duplicate");assert.deepEqual(retry.snapshot(),damped);
 assert.equal(retry.advance(5000,2),"advanced");const expired=retry.snapshot();
 assert.equal(expired.region.field,null);assert.equal(expired.region.threadsOccupied,1);assert.equal(expired.caster.reserve,69);
 assert.deepEqual(sample(expired.region),sample(initial.region));assert.equal(total(expired.region),2100);
 const direct=host(api,restore(started));assert.equal(direct.advance(5000,1),"advanced");assert.deepEqual(direct.snapshot().region.cells,expired.region.cells);
 const cancelled=api.cancelAnchoredCoherenceFieldV1(damped.region,{...request(damped.region,125),fieldId:damped.region.field.id});
 assert.deepEqual(cancelled.cells,initial.region.cells);assert.equal(cancelled.threadsOccupied,1);
 assert.equal(expired.region.cells[5].activeUnits,300);
 // Exact renderer input differs only by active environmental values; the
 // collision-controlled native path is unchanged at every lifecycle state.
 assert.deepEqual(travel(),path);
 if(entry==="esm"){batches.initial=render(initial.region);batches.damped=render(damped.region);batches.expired=render(expired.region);}
 console.log(JSON.stringify({entry,anchor,covered:coverage,nativeWorldSolidCells:mesh.solidVoxelCount,physicalPositions:path.map(p=>p[0]),colliderHash:createHash("sha256").update(JSON.stringify(mesh.positions)).digest("hex"),
  observedActive:{initial:sample(initial.region),damped:sample(damped.region),expired:sample(expired.region)},
  total:[total(initial.region),total(damped.region),total(expired.region)],buffered:250,thread:[1,2,1],reserve:[100,69,69],
  durationMs:started.region.field.expiresAtMs,rollback:"unchanged",replay:"one debit",cancel:"restored",noNewSpell:true},null,2));
}
writeFileSync("native-batches.json",JSON.stringify(batches));
