import {describe,it,expect} from "vitest";
import {createSpellcraftEngine,prepareMaterialFluidWorldEffectV1,restoreMaterialFluidWorldSnapshotV1,WorldEffectError,
 type MaterialFluidProjectionV1,type MaterialFluidWorldSnapshotV1,type MaterialFluidCellV1,type MaterialFluidActivationV1,type MaterialFluidEffectProfileV1,type SpellcraftDeclaration,type SpellcraftCaster} from "../src/index.js";
const empty=(waterUnits=0):MaterialFluidCellV1=>({solid:false,waterUnits,placementId:null,ownerActorId:null,materialId:null,materialUnits:0});
const block=(ownerActorId="actor",placementId="block"):MaterialFluidCellV1=>({solid:true,waterUnits:0,placementId,ownerActorId,materialId:"stone",materialUnits:2});
const natural:MaterialFluidCellV1={...empty(),solid:true};
const base:MaterialFluidProjectionV1={gridId:"fixture-grid",sizeX:4,sizeY:1,sizeZ:1,unitsPerCell:1024,materialId:"stone",
 inventoryRevision:0,placementRevision:0,boundaryRevision:0,fluidRevision:0,vesselRevision:0,availableMaterialUnits:2,inventoryCapacityUnits:10,vesselWaterUnits:0,vesselCapacityUnits:512,cells:[empty(1024),empty(),empty(),natural]};
const state:MaterialFluidWorldSnapshotV1={schemaVersion:1,actorId:"actor",targetId:"aggregate",revision:0,atMs:0,lastSequence:0,lastCastRevision:0,lastDecisionId:null,kind:"material-fluid",projection:base};
const place:MaterialFluidEffectProfileV1={kind:"place",spellId:"fixture-assemble",effectId:"fixture-place",materialId:"stone",maxUnits:2};
const salvage:MaterialFluidEffectProfileV1={kind:"salvage",spellId:"fixture-salvage",effectId:"fixture-recover",materialId:"stone",maxUnits:2};
const water:MaterialFluidEffectProfileV1={kind:"water-transfer",spellId:"fixture-transfer",effectId:"fixture-water",maxUnits:512};
const admission={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false};
function cast(s:MaterialFluidWorldSnapshotV1,profile:MaterialFluidEffectProfileV1,after:MaterialFluidProjectionV1,operation:MaterialFluidActivationV1["receipt"]["operation"],indices:readonly number[]):MaterialFluidActivationV1{
 const declaration:SpellcraftDeclaration={type:"spellcraftDeclaration",version:"1.0.0",spellId:profile.spellId,effectId:profile.effectId,targetKind:operation==="salvage"?"entity":"point",reserve:{base:31,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},range:{base:9,memory:4,power:2,maximum:1000},duration:{base:3,concurrency:1,maximum:60},chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}};
 const engine=createSpellcraftEngine([declaration]),before:SpellcraftCaster={actorId:s.actorId,revision:s.lastCastRevision,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:1,knownSpellIds:[profile.spellId]};
 const decisionId="decision-"+s.lastSequence;
 const proposal=engine.evaluate({type:"spellcraftCast",version:"1.0.0",decisionId,...admission,spellId:profile.spellId,targetId:s.targetId,caster:before,expectedRevision:before.revision,expectedFocusEpoch:1,targets:[{targetId:s.targetId,kind:declaration.targetKind,distance:2,visible:true}]});
 const committed=engine.commit(proposal,before,admission);if(committed.status!=="committed")throw Error(committed.reason);
 return {schemaVersion:1,expectedRevision:s.revision,resultingRevision:s.revision+1,sequence:s.lastSequence+1,atMs:s.atMs,decisionId,profile,before,cast:committed,admission,contact:{actorId:s.actorId,targetId:s.targetId,worldRevision:s.revision,atMs:s.atMs,distance:2,visible:true,eligible:true},
  receipt:{schemaVersion:1,gridId:s.projection.gridId,decisionId,expectedRevision:s.revision,resultingRevision:s.revision+1,operation,placementId:profile.kind==="water-transfer"?null:"block",approvedCellIndices:indices,occupancyClear:true,after}};
}
function materialNext(p:MaterialFluidProjectionV1,add:boolean):MaterialFluidProjectionV1{
 return {...p,inventoryRevision:p.inventoryRevision+1,placementRevision:p.placementRevision+1,boundaryRevision:p.boundaryRevision+1,fluidRevision:p.fluidRevision+1,availableMaterialUnits:p.availableMaterialUnits+(add?-2:2),
 cells:p.cells.map((c,i)=>i===1?(add?block():empty()):c)};
}
function waterNext(p:MaterialFluidProjectionV1,draw:boolean):MaterialFluidProjectionV1{
 return {...p,vesselRevision:p.vesselRevision+1,fluidRevision:p.fluidRevision+1,vesselWaterUnits:draw?512:0,cells:p.cells.map((c,i)=>i===(draw?0:2)?empty(512):c)};
}
const run=(s:unknown,r:unknown)=>prepareMaterialFluidWorldEffectV1(s as MaterialFluidWorldSnapshotV1,r as MaterialFluidActivationV1);
function reject(fn:()=>unknown,code:string){try{fn();throw Error("expected rejection");}catch(e){expect(e).toBeInstanceOf(WorldEffectError);expect((e as WorldEffectError).code).toBe(code);}}
describe("verified material and fluid preparation",()=>{
 it("creates finite dry owned barrier then salvages the same whole placement, without stock or water creation",()=>{
  const p=cast(state,place,materialNext(base,true),"place",[1]),next=run(state,p);
  expect(next).toMatchObject({revision:1,lastSequence:1,projection:{availableMaterialUnits:0,inventoryRevision:1,boundaryRevision:1,fluidRevision:1}});
  expect(next.projection.cells[1]).toEqual(block());expect(base.cells[1]).toEqual(empty());
  expect(Object.isFrozen(next.projection.cells[1])).toBe(true);expect(Object.isFrozen(next.projection.cells)).toBe(true);
  expect(run(state,p)).toEqual(next);reject(()=>run(next,p),"stale-revision");
  const restored=restoreMaterialFluidWorldSnapshotV1(JSON.parse(JSON.stringify(next)) as MaterialFluidWorldSnapshotV1);
  expect(Object.isFrozen(restored.projection.cells[1])).toBe(true);
  const removed=run(restored,cast(restored,salvage,materialNext(restored.projection,false),"salvage",[1]));
  expect(removed.projection.availableMaterialUnits).toBe(2);expect(removed.projection.cells).toEqual(base.cells);expect(removed.projection.boundaryRevision).toBe(2);expect(removed.projection.vesselRevision).toBe(0);
 });
 it("draws and releases actual finite water to capacity, without changing collision or material ledger",()=>{
  const p=cast(state,water,waterNext(base,true),"draw",[0]),drawn=run(state,p);
  expect(drawn.projection.vesselWaterUnits).toBe(512);expect(drawn.projection.cells[0]!.waterUnits).toBe(512);
  reject(()=>run(drawn,p),"stale-revision");
  const restored=JSON.parse(JSON.stringify(drawn)) as MaterialFluidWorldSnapshotV1;
  const returned=run(restored,cast(restored,water,waterNext(restored.projection,false),"release",[2]));
  expect(returned.projection.vesselWaterUnits).toBe(0);expect(returned.projection.cells.map(c=>c.waterUnits)).toEqual([512,0,512,0]);
  expect(returned.projection.fluidRevision).toBe(2);expect(returned.projection.boundaryRevision).toBe(0);expect(returned.projection.inventoryRevision).toBe(0);
 });
});
describe("material and fluid receipt rejection",()=>{
 it("rejects occupied, wet, other-owner, partial, stale and changed stock/boundary projections",()=>{
  const p=cast(state,place,materialNext(base,true),"place",[1]);
  const patch=(receipt:Partial<MaterialFluidActivationV1["receipt"]>)=>({...p,receipt:{...p.receipt,...receipt}});
  const cell=(c:MaterialFluidCellV1)=>({...p.receipt.after,cells:p.receipt.after.cells.map((v,i)=>i===1?c:v)});
  reject(()=>run(state,patch({occupancyClear:false})),"target-ineligible");
  reject(()=>run(state,patch({operation:"salvage"})),"identity-mismatch");
  reject(()=>run(state,patch({placementId:null})),"invalid-input");
  reject(()=>run(state,patch({after:cell(block("other"))})),"not-authorized");
  reject(()=>run(state,patch({after:cell({...block(),materialId:"different"})})),"identity-mismatch");
  reject(()=>run(state,patch({after:cell(block("actor","other-placement"))})),"identity-mismatch");
  reject(()=>run(state,patch({after:cell(natural)})),"identity-mismatch");
  reject(()=>run(state,patch({after:cell({...block(),solid:false})})),"invalid-input");
  reject(()=>run(state,patch({after:{...p.receipt.after,availableMaterialUnits:1}})),"invalid-input");
  reject(()=>run(state,patch({after:{...p.receipt.after,vesselWaterUnits:1}})),"invalid-input");
  reject(()=>run(state,patch({after:{...p.receipt.after,boundaryRevision:0}})),"stale-revision");
  reject(()=>run(state,patch({after:{...p.receipt.after,inventoryRevision:0}})),"stale-revision");
  reject(()=>run(state,patch({after:{...p.receipt.after,placementRevision:0}})),"stale-revision");
  reject(()=>run(state,patch({after:{...p.receipt.after,fluidRevision:0}})),"stale-revision");
  reject(()=>run(state,patch({after:{...p.receipt.after,vesselRevision:1}})),"stale-revision");
  reject(()=>run(state,{...p,profile:{...place,materialId:"wrong"}}),"identity-mismatch");
  reject(()=>run(state,{...p,profile:{...place,maxUnits:1}}),"no-capacity");
  const wet={...state,projection:{...base,cells:[empty(512),empty(512),empty(),natural]}};
  reject(()=>run(wet,cast(wet,place,materialNext(wet.projection,true),"place",[1])),"target-ineligible");
  const occupied={...state,projection:{...base,cells:[empty(1024),natural,empty(),natural]}};
  reject(()=>run(occupied,cast(occupied,place,materialNext(occupied.projection,true),"place",[1])),"target-ineligible");
  const existing={...state,projection:{...base,cells:[empty(1024),empty(),block(),natural]}};
  reject(()=>run(existing,cast(existing,place,materialNext(existing.projection,true),"place",[1])),"identity-mismatch");
  const placed=run(state,p);
  const partial={...placed,projection:{...placed.projection,cells:[empty(1024),block(),block(),natural]}};
  reject(()=>run(partial,cast(partial,salvage,materialNext(partial.projection,false),"salvage",[1])),"identity-mismatch");
  const foreign={...placed,projection:{...placed.projection,cells:[empty(1024),block("other"),empty(),natural]}};
  reject(()=>run(foreign,cast(foreign,salvage,materialNext(foreign.projection,false),"salvage",[1])),"not-authorized");
  expect(state.projection.availableMaterialUnits).toBe(2);
 });
 it("rejects extraneous cell mutations, solid/water mismatch, overdraw and receipt mismatches",()=>{
  const p=cast(state,water,waterNext(base,true),"draw",[0]);
  const patch=(receipt:Partial<MaterialFluidActivationV1["receipt"]>)=>({...p,receipt:{...p.receipt,...receipt}});
  const after=p.receipt.after;
  reject(()=>run(state,patch({operation:"place"})),"identity-mismatch");
  reject(()=>run(state,patch({placementId:"unexpected"})),"invalid-input");
  reject(()=>run(state,patch({approvedCellIndices:[0,1]})),"invalid-input");
  reject(()=>run(state,patch({occupancyClear:false})),"target-ineligible");
  reject(()=>run(state,patch({after:{...after,availableMaterialUnits:1}})),"invalid-input");
  reject(()=>run(state,patch({after:{...after,vesselWaterUnits:511}})),"invalid-input");
  reject(()=>run(state,patch({after:{...after,cells:[empty(512),empty(1),empty(),natural]}})),"invalid-input");
  reject(()=>run(state,patch({after:{...after,cells:[natural,empty(),empty(),natural]}})),"target-ineligible");
  reject(()=>run(state,patch({after:{...after,vesselWaterUnits:0,cells:base.cells}})),"no-capacity");
  reject(()=>run(state,patch({after:{...after,vesselWaterUnits:513}})),"invalid-input");
  reject(()=>run(state,patch({gridId:"other"})),"identity-mismatch");reject(()=>run(state,patch({decisionId:"other"})),"identity-mismatch");
  reject(()=>run(state,patch({expectedRevision:5})),"stale-revision");reject(()=>run(state,patch({resultingRevision:4})),"stale-revision");
  for(const indices of [[],[1,0],[0,0],[4],[-1],Array(1)])reject(()=>run(state,patch({approvedCellIndices:indices})),"invalid-input");
  reject(()=>run(state,patch({after:{...after,gridId:"other"}})),"identity-mismatch");
  reject(()=>run(state,patch({after:{...after,materialId:"other"}})),"identity-mismatch");
  reject(()=>run(state,patch({after:{...after,sizeX:2,sizeY:2}})),"identity-mismatch");
  reject(()=>run(state,patch({after:{...after,unitsPerCell:2048}})),"identity-mismatch");
  reject(()=>run(state,patch({after:{...after,inventoryCapacityUnits:11}})),"identity-mismatch");
  reject(()=>run(state,patch({after:{...after,vesselCapacityUnits:600}})),"identity-mismatch");
  const drawn=run(state,p),solidTarget={...drawn,projection:{...drawn.projection,cells:[empty(512),empty(),natural,natural]}};
  const releaseAfter={...waterNext(solidTarget.projection,false),cells:[empty(512),empty(),empty(512),natural]};
  reject(()=>run(solidTarget,cast(solidTarget,water,releaseAfter,"release",[2])),"target-ineligible");
 });
 it("rejects malformed or hidden data and retains common actor/cast contact fences",()=>{
  const p=cast(state,water,waterNext(base,true),"draw",[0]);
  for(const invalid of [null,{...state,kind:"other"},{...state,schemaVersion:2},{...state,lastDecisionId:"a"},{...state,lastCastRevision:1},{...state,lastSequence:1,lastDecisionId:"a"},{...state,actorId:"not valid"}])reject(()=>run(invalid,p),"invalid-input");
  const malformed=[
   {...base,sizeX:0},{...base,unitsPerCell:0},{...base,gridId:" "},{...base,fluidRevision:-1},{...base,cells:[]},{...base,cells:Array(4)},
   {...base,vesselWaterUnits:513},{...base,availableMaterialUnits:11},{...base,cells:[empty(1025),empty(),empty(),natural]},
   {...base,cells:[empty(1024),{...empty(),materialUnits:1},empty(),natural]},
   {...base,cells:[empty(1024),{...empty(),materialId:"stone"},empty(),natural]},
   {...base,cells:[empty(1024),{...empty(),ownerActorId:"actor"},empty(),natural]},
   {...base,cells:[empty(1024),{...block(),materialUnits:0},empty(),natural]},
   {...base,cells:[empty(1024),{...block(),waterUnits:1},empty(),natural]},
   {...base,cells:[empty(1024),{...block(),solid:false},empty(),natural]},
  ];
  for(const projection of malformed)reject(()=>run({...state,projection},p),"invalid-input");
  const hidden={...base.cells[0]!};Object.defineProperty(hidden,"waterUnits",{value:1024,enumerable:false});reject(()=>run({...state,projection:{...base,cells:[hidden,...base.cells.slice(1)]}},p),"invalid-input");
  const hiddenReceipt={...p.receipt};Object.defineProperty(hiddenReceipt,"after",{value:p.receipt.after,enumerable:false});reject(()=>run(state,{...p,receipt:hiddenReceipt}),"invalid-input");
  const hiddenIndices=[0];Object.defineProperty(hiddenIndices,"0",{value:0,enumerable:false});reject(()=>run(state,{...p,receipt:{...p.receipt,approvedCellIndices:hiddenIndices}}),"invalid-input");
  reject(()=>run(state,{...p,profile:{...water,kind:"unknown"}}),"invalid-input");
  reject(()=>run(state,{...p,profile:{...water,maxUnits:0}}),"invalid-input");
  reject(()=>run(state,{...p,atMs:1}),"stale-clock");
  reject(()=>run(state,{...p,sequence:0}),"invalid-input");
  reject(()=>run(state,{...p,admission:{...admission,cancelled:true}}),"cancelled");
  reject(()=>run(state,{...p,contact:{...p.contact,visible:false}}),"target-ineligible");
  reject(()=>run(state,{...p,before:{...p.before,knownSpellIds:[]}}),"not-authorized");
  const next=run(state,p),fresh=cast(next,water,waterNext(next.projection,false),"release",[2]);
  reject(()=>run(next,{...fresh,sequence:1}),"stale-cast");reject(()=>run(next,{...fresh,decisionId:p.decisionId}),"stale-cast");
  reject(()=>run(next,{...fresh,before:p.before,cast:p.cast}),"stale-cast");
 });
});
