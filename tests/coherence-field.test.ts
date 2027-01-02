import {describe,it,expect} from "vitest";
import {
  prepareAnchoredCoherenceFieldV1,advanceAnchoredCoherenceFieldV1,cancelAnchoredCoherenceFieldV1,
  CoherenceFieldError,createSpellcraftEngine,
  type CoherenceRegionV1,type CoherenceActivationV1,type SpellcraftDeclaration,type SpellcraftCaster,
} from "../src/index.js";
// Synthetic port qualification only. Not a canonical compact spell/price.
const declaration:SpellcraftDeclaration={
 type:"spellcraftDeclaration",version:"1.0.0",spellId:"fixture-field",effectId:"fixture-coherence",targetKind:"point",
 reserve:{base:31,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},
 range:{base:9,memory:4,power:2,maximum:1000},duration:{base:3,concurrency:1,maximum:60},
 chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}
};
const caster:SpellcraftCaster={actorId:"traveller",revision:0,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:2,knownSpellIds:["fixture-field"]};
const admission={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false};
const engine=createSpellcraftEngine([declaration]);
function cast(){
 const proposal=engine.evaluate({type:"spellcraftCast",version:"1.0.0",decisionId:"fixture",...admission,spellId:declaration.spellId,targetId:"anchor",
 expectedRevision:0,expectedFocusEpoch:1,caster,targets:[{targetId:"anchor",kind:"point",distance:2,visible:true}]});
 const result=engine.commit(proposal,caster,admission);if(result.status!=="committed")throw Error(result.reason);return result;
}
function region():CoherenceRegionV1{return {schemaVersion:1,regionId:"grove",actorId:"traveller",revision:0,atMs:10,lastSequence:0,lastCastRevision:0,
 threadCapacity:2,threadsOccupied:1,field:null,cells:[
  {id:"a",positionMm:[0,0,0],activeUnits:100,bufferedUnits:0},
  {id:"b",positionMm:[1000,0,0],activeUnits:400,bufferedUnits:0},
  {id:"c",positionMm:[4000,0,0],activeUnits:500,bufferedUnits:0},
 ]};}
function activate(overrides:Partial<CoherenceActivationV1>={}):CoherenceActivationV1{
 return {schemaVersion:1,expectedRevision:0,resultingRevision:1,atMs:10,sequence:1,expectedCasterRevision:0,
  regionId:"grove",fieldId:"ward-1",anchorId:"anchor",anchorValidity:"valid",anchorMm:[0,0,0],coveredCellIds:["a","b"],
  profile:{effectId:"fixture-coherence",radiusMm:1500,unitsPerMs:2,capacityUnits:200,threadCost:1},cast:cast(),...overrides};
}
const tick=(s:CoherenceRegionV1,atMs:number)=>({schemaVersion:1 as const,expectedRevision:s.revision,resultingRevision:s.revision+1,atMs});
const quantities=(s:CoherenceRegionV1)=>s.cells.map(c=>[c.activeUnits,c.bufferedUnits]);
function reject(fn:()=>unknown,code:CoherenceFieldError["code"]){try{fn();throw Error("expected rejection");}catch(e){expect(e).toBeInstanceOf(CoherenceFieldError);expect((e as CoherenceFieldError).code).toBe(code);}}
describe("finite anchored coherence settlement",()=>{
 it("conserves local chaos by deterministic buffering, preserves outside cells and returns exactly at expiry",()=>{
  const base=region(),request=activate();
  const first=prepareAnchoredCoherenceFieldV1(base,request);
  expect(first.threadsOccupied).toBe(2);expect(first.field).toMatchObject({startedAtMs:10,expiresAtMs:5010,profile:{threadCost:1}});
  expect(request.cast.caster.reserve).toBe(69);expect(base.threadsOccupied).toBe(1);
  expect(prepareAnchoredCoherenceFieldV1(base,request)).toEqual(first);
  reject(()=>prepareAnchoredCoherenceFieldV1(first,request),"stale-revision");
  const partial=advanceAnchoredCoherenceFieldV1(first,tick(first,30));
  expect(quantities(partial)).toEqual([[60,40],[400,0],[500,0]]);
  const saturated=advanceAnchoredCoherenceFieldV1(partial,tick(partial,110));
  expect(quantities(saturated)).toEqual([[0,100],[300,100],[500,0]]);
  const moved={...partial,cells:partial.cells.map(c=>c.id==="b"?{...c,positionMm:[900,0,0] as const}:c)};
  reject(()=>advanceAnchoredCoherenceFieldV1(moved,tick(moved,110)),"identity-mismatch");
  const direct=advanceAnchoredCoherenceFieldV1(first,tick(first,110));
  expect(quantities(direct)).toEqual(quantities(saturated));
  const restored=JSON.parse(JSON.stringify(saturated)) as CoherenceRegionV1;
  const expired=advanceAnchoredCoherenceFieldV1(restored,tick(restored,5010));
  expect(quantities(expired)).toEqual(quantities(base));expect(expired.field).toBeNull();expect(expired.threadsOccupied).toBe(1);
  expect(expired.lastCastRevision).toBe(1);expect(expired.lastSequence).toBe(1);
  expect(advanceAnchoredCoherenceFieldV1(expired,tick(expired,5010))).toEqual(expired);
  reject(()=>prepareAnchoredCoherenceFieldV1(expired,{...request,expectedRevision:expired.revision,resultingRevision:expired.revision+1,atMs:5010,sequence:2}),"stale-cast");
 });
 it("cancel returns all buffered units and releases only the reserved thread, without moving the fixed anchor",()=>{
  const first=prepareAnchoredCoherenceFieldV1(region(),activate());
  const elapsed=advanceAnchoredCoherenceFieldV1(first,tick(first,65));
  const changed={...elapsed,threadsOccupied:elapsed.threadsOccupied-1}; // another thread completed under host authority
  const stopped=cancelAnchoredCoherenceFieldV1(changed,{...tick(changed,65),fieldId:"ward-1"});
  expect(stopped.threadsOccupied).toBe(0);expect(stopped.field).toBeNull();expect(quantities(stopped)).toEqual(quantities(region()));
  reject(()=>cancelAnchoredCoherenceFieldV1(stopped,{...tick(stopped,65),fieldId:"ward-1"}),"no-field");
  reject(()=>cancelAnchoredCoherenceFieldV1(elapsed,{...tick(elapsed,65),fieldId:"other"}),"identity-mismatch");
  reject(()=>cancelAnchoredCoherenceFieldV1(elapsed,{...tick(elapsed,66),fieldId:"ward-1"}),"stale-clock");
  reject(()=>prepareAnchoredCoherenceFieldV1(first,{...activate(),expectedRevision:1,resultingRevision:2,sequence:2}),"field-active");
 });
 it("requires reviewed fixed spatial coverage, cast/source identity, finite time, exact thread availability, and precommit cancellation",()=>{
  const base=region(),request=activate();const abort=new AbortController();abort.abort();
  reject(()=>prepareAnchoredCoherenceFieldV1(base,request,{signal:abort.signal}),"aborted");
  reject(()=>prepareAnchoredCoherenceFieldV1({...base,threadsOccupied:2},request),"threads-unavailable");
  reject(()=>prepareAnchoredCoherenceFieldV1(base,{...request,anchorValidity:"blocked"}),"anchor-invalid");
  reject(()=>prepareAnchoredCoherenceFieldV1(base,{...request,coveredCellIds:["a","c"]}),"out-of-range");
  reject(()=>prepareAnchoredCoherenceFieldV1(base,{...request,coveredCellIds:["a","missing"]}),"identity-mismatch");
  reject(()=>prepareAnchoredCoherenceFieldV1(base,{...request,regionId:"other"}),"identity-mismatch");
  reject(()=>prepareAnchoredCoherenceFieldV1(base,{...request,anchorId:"other"}),"identity-mismatch");
  reject(()=>prepareAnchoredCoherenceFieldV1(base,{...request,cast:{...request.cast,effect:{...request.cast.effect,effectId:"other"}}}),"identity-mismatch");
  reject(()=>prepareAnchoredCoherenceFieldV1(base,{...request,atMs:11}),"stale-clock");
  reject(()=>prepareAnchoredCoherenceFieldV1(base,{...request,sequence:0}),"stale-cast");
  reject(()=>prepareAnchoredCoherenceFieldV1(base,{...request,cast:{...request.cast,effect:{...request.cast.effect,seconds:0}}}),"invalid-input");
  expect(quantities(base)).toEqual([[100,0],[400,0],[500,0]]);expect(base.threadsOccupied).toBe(1);
 });
});

describe("strict field preparation and rollback",()=>{
 it("rejects malformed/corrupt region, request, cast and bounded coverage without mutation",()=>{
  const a=region(),r=activate();
  const run=(s:unknown=a,e:unknown=r,signal?:unknown)=>prepareAnchoredCoherenceFieldV1(s as CoherenceRegionV1,e as CoherenceActivationV1,{signal:signal as AbortSignal});
  for(const bad of [null,[],{...a,revision:-1},{...a,schemaVersion:2},{...a,regionId:"not an id"},{...a,threadCapacity:0},
   {...a,cells:[]},{...a,cells:null},{...a,cells:[...a.cells].reverse()},
   {...a,cells:[{...a.cells[0],activeUnits:-1},...a.cells.slice(1)]},
   {...a,cells:[{...a.cells[0],positionMm:[0,Infinity,0]},...a.cells.slice(1)]},
   {...a,cells:[{...a.cells[0],bufferedUnits:1},...a.cells.slice(1)]},
   {...a,cells:[{...a.cells[0],activeUnits:1_000_000_000,bufferedUnits:1},...a.cells.slice(1)]},
   {...a,cells:Array(3)}, // sparse input
  ])reject(()=>run(bad),"invalid-input");
  const accessor=[...a.cells];Object.defineProperty(accessor,"0",{get:()=>a.cells[0],enumerable:true});
  reject(()=>run({...a,cells:accessor}),"invalid-input");
  const hiddenCell={...a.cells[0]!};Object.defineProperty(hiddenCell,"activeUnits",{value:100,enumerable:false});
  reject(()=>run({...a,cells:[hiddenCell,...a.cells.slice(1)]}),"invalid-input");
  const hiddenProfile={...r.profile};Object.defineProperty(hiddenProfile,"radiusMm",{value:r.profile.radiusMm,enumerable:false});
  reject(()=>run(a,{...r,profile:hiddenProfile}),"invalid-input");
  const hiddenArray=[...a.cells];Object.defineProperty(hiddenArray,"0",{value:a.cells[0],enumerable:false});
  reject(()=>run({...a,cells:hiddenArray}),"invalid-input");
  expect(quantities(a)).toEqual([[100,0],[400,0],[500,0]]);
  const noisy=[...a.cells];Object.assign(noisy,{extra:1});reject(()=>run({...a,cells:noisy}),"invalid-input");
  reject(()=>run({...a,cells:Array.from({length:4097},()=>a.cells[0])}),"limit-exceeded");
  for(const bad of [null,{...r,unknown:0},{...r,resultingRevision:4},{...r,schemaVersion:0},{...r,fieldId:"bad id"},
    {...r,profile:{...r.profile,unitsPerMs:0}},{...r,profile:{...r.profile,radiusMm:0}},
    {...r,anchorMm:[0,0]},{...r,coveredCellIds:[]},{...r,coveredCellIds:["b","a"]},
    {...r,coveredCellIds:["a","a"]},{...r,cast:null},
    {...r,cast:{...r.cast,cost:Infinity}},{...r,cast:{...r.cast,effect:{...r.cast.effect,seconds:.0001}}},
    {...r,cast:{...r.cast,caster:{...r.cast.caster,revision:0}}},
   ])reject(()=>run(a,bad),"invalid-input");
  reject(()=>run(a,r,{}),"invalid-input");
  reject(()=>run(a,{...r,cast:{...r.cast,effect:{...r.cast.effect,unstable:true}}}),"unsupported-cast");
  reject(()=>run(a,{...r,cast:{...r.cast,caster:{...r.cast.caster,concurrency:3}}}),"identity-mismatch");
  reject(()=>run(a,{...r,expectedCasterRevision:1}),"stale-cast");
  const latest={...a,atMs:Number.MAX_SAFE_INTEGER};
  reject(()=>run(latest,{...r,atMs:latest.atMs}),"invalid-input");
  expect(a.field).toBeNull();
 });
 it("validates persisted active field, uses exact saturation and no-op timing, and rejects corrupted membership/thread state",()=>{
  const a=region(),r=activate(),first=prepareAnchoredCoherenceFieldV1(a,r);
  const active=advanceAnchoredCoherenceFieldV1(first,tick(first,40));
  if(!active.field)throw Error("fixture");
  const field=active.field;
  const run=(s:unknown)=>advanceAnchoredCoherenceFieldV1(s as CoherenceRegionV1,tick(active,50));
  for(const bad of [
   {...active,field:{...field,expiresAtMs:active.atMs}},
   {...active,field:{...field,coverage:null}},
   {...active,field:{...field,coverage:[{id:"a"},{id:"b"}]}},
   {...active,field:{...field,profile:{...field.profile,capacityUnits:1}}},
   {...active,field:{...field,sequence:0}},
  ])reject(()=>run(bad),"invalid-input");
  reject(()=>run({...active,threadsOccupied:0}),"threads-unavailable");
  reject(()=>run({...active,cells:active.cells.map(c=>c.id==="c"?{...c,bufferedUnits:1}:c)}),"identity-mismatch");
  reject(()=>advanceAnchoredCoherenceFieldV1(active,tick(active,39)),"stale-clock");
  const later=advanceAnchoredCoherenceFieldV1(a,tick(a,20));expect(later.field).toBeNull();expect(later.atMs).toBe(20);
  const expired=advanceAnchoredCoherenceFieldV1(active,tick(active,Number.MAX_SAFE_INTEGER));
  expect(expired.field).toBeNull();expect(quantities(expired)).toEqual(quantities(a));
  const abort=new AbortController();abort.abort();
  reject(()=>advanceAnchoredCoherenceFieldV1(active,tick(active,44),{signal:abort.signal}),"aborted");
  reject(()=>cancelAnchoredCoherenceFieldV1(active,{...tick(active,40),fieldId:field.id},{signal:abort.signal}),"aborted");
  expect(active.field).toEqual(field);expect(quantities(active)).toEqual([[40,60],[400,0],[500,0]]);
 });
});
