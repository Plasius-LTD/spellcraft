import {describe,it,expect} from "vitest";
import {createSpellcraftEngine,prepareMobileCoherenceFieldV1,advanceMobileCoherenceFieldV1,moveMobileCoherenceFieldV1,cancelMobileCoherenceFieldV1,restoreMobileCoherenceRegionV1,prepareAnchoredCoherenceFieldV1,CoherenceFieldError,
 type MobileCoherenceRegionV1,type MobileCoherenceMovementV1,type CoherenceActivationV1,type SpellcraftDeclaration,type SpellcraftCaster} from "../src/index.js";
const declaration:SpellcraftDeclaration={
 type:"spellcraftDeclaration",version:"1.0.0",spellId:"fixture-mantle",effectId:"fixture-mobile-coherence",targetKind:"entity",
 reserve:{base:31,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},
 range:{base:9,memory:4,power:2,maximum:1000},duration:{base:3,concurrency:1,maximum:60},
 chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}
};
const caster:SpellcraftCaster={actorId:"traveller",revision:0,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:3,knownSpellIds:["fixture-mantle"]};
const admission={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false},engine=createSpellcraftEngine([declaration]);
function cast(){
 const proposal=engine.evaluate({type:"spellcraftCast",version:"1.0.0",decisionId:"mantle-fixture",...admission,spellId:declaration.spellId,targetId:"traveller",
 expectedRevision:0,expectedFocusEpoch:1,caster,targets:[{targetId:"traveller",kind:"entity",distance:0,visible:true}]});
 const result=engine.commit(proposal,caster,admission);if(result.status!=="committed")throw Error(result.reason);return result;
}
const base=():MobileCoherenceRegionV1=>({schemaVersion:1,mode:"mobile-coherence",bodyRevision:5,bodyPositionMm:[0,0,0],region:{schemaVersion:1,regionId:"grove",actorId:"traveller",revision:0,atMs:0,lastSequence:0,lastCastRevision:0,threadCapacity:3,threadsOccupied:1,field:null,cells:[
 {id:"a",positionMm:[0,0,0],activeUnits:100,bufferedUnits:0},{id:"b",positionMm:[1000,0,0],activeUnits:400,bufferedUnits:0},
 {id:"c",positionMm:[2500,0,0],activeUnits:500,bufferedUnits:0},{id:"d",positionMm:[3500,0,0],activeUnits:600,bufferedUnits:0},
]}});
const clock=(s:MobileCoherenceRegionV1,atMs:number)=>({schemaVersion:1 as const,expectedRevision:s.region.revision,resultingRevision:s.region.revision+1,atMs});
const activation=():CoherenceActivationV1=>({...clock(base(),0),sequence:1,expectedCasterRevision:0,regionId:"grove",fieldId:"aura",anchorId:"traveller",anchorValidity:"valid",anchorMm:[0,0,0],coveredCellIds:["a","b"],profile:{effectId:declaration.effectId,radiusMm:1500,unitsPerMs:2,capacityUnits:250,threadCost:2},cast:cast()});
const move=(s:MobileCoherenceRegionV1,atMs=150):MobileCoherenceMovementV1=>({...clock(s,atMs),actorId:"traveller",fieldId:"aura",expectedBodyRevision:s.bodyRevision,resultingBodyRevision:s.bodyRevision+1,fromMm:s.bodyPositionMm,toMm:[2000,0,0],path:"verified",coveredCellIds:["b","c","d"]});
const q=(s:MobileCoherenceRegionV1)=>s.region.cells.map(c=>[c.activeUnits,c.bufferedUnits]);
const sum=(s:MobileCoherenceRegionV1)=>s.region.cells.reduce((n,c)=>n+c.activeUnits+c.bufferedUnits,0);
function reject(fn:()=>unknown,code:CoherenceFieldError["code"]){try{fn();throw Error("expected rejection");}catch(e){expect(e).toBeInstanceOf(CoherenceFieldError);expect((e as CoherenceFieldError).code).toBe(code);}}
describe("self-attached mobile coherence",()=>{
 it("advances old coverage, restores departed buffer locally, retains overlap, then buffers only new coverage",()=>{
  const start=base(),a=activation(),first=prepareMobileCoherenceFieldV1(start,a);
  expect(first.region.threadsOccupied).toBe(3);expect(a.cast.caster.reserve).toBe(69);
  const partial=advanceMobileCoherenceFieldV1(first,clock(first,100));expect(q(partial)).toEqual([[0,100],[300,100],[500,0],[600,0]]);
  const request=move(partial),moved=moveMobileCoherenceFieldV1(partial,request);
  expect(q(moved)).toEqual([[100,0],[250,150],[500,0],[600,0]]);
  expect(moved.region.field?.coverage.map(c=>c.id)).toEqual(["b","c","d"]);expect(moved.region.field?.anchorMm).toEqual([2000,0,0]);
  expect(moved.region.field?.startedAtMs).toBe(0);expect(moved.region.threadsOccupied).toBe(3);
  expect(moveMobileCoherenceFieldV1(partial,request)).toEqual(moved);
  reject(()=>moveMobileCoherenceFieldV1(moved,request),"stale-revision");
  const advanced=advanceMobileCoherenceFieldV1(moved,clock(moved,200));expect(q(advanced)).toEqual([[100,0],[150,250],[500,0],[600,0]]);
  const movedAgain=moveMobileCoherenceFieldV1(advanced,{...move(advanced,200),toMm:[3500,0,0],coveredCellIds:["c","d"]});
  expect(q(movedAgain)).toEqual([[100,0],[400,0],[500,0],[600,0]]);expect(movedAgain.region.revision).toBe(advanced.region.revision+1);
  const fresh=advanceMobileCoherenceFieldV1(movedAgain,clock(movedAgain,250));expect(q(fresh)).toEqual([[100,0],[400,0],[400,100],[600,0]]);
  expect(sum(fresh)).toBe(sum(start));
  const reopened=restoreMobileCoherenceRegionV1(JSON.parse(JSON.stringify(fresh)));expect(reopened).toEqual(fresh);expect(Object.isFrozen(reopened.region.cells[0])).toBe(true);
  const expiry=advanceMobileCoherenceFieldV1(reopened,clock(reopened,6000));expect(q(expiry)).toEqual(q(start));expect(expiry.region.field).toBeNull();expect(expiry.region.threadsOccupied).toBe(1);
  expect(expiry.bodyPositionMm).toEqual([3500,0,0]);expect(start.region.threadsOccupied).toBe(1);expect(q(start)).toEqual([[100,0],[400,0],[500,0],[600,0]]);
  const cancelled=cancelMobileCoherenceFieldV1(fresh,{...clock(fresh,250),fieldId:"aura"});expect(q(cancelled)).toEqual(q(start));expect(cancelled.region.threadsOccupied).toBe(1);
 });
 it("rejects invalid host receipt, wrong body, old or missing path, malformed persisted mobile state and unauthorized anchor",()=>{
  const start=base(),a=activation(),first=prepareMobileCoherenceFieldV1(start,a),r=move(first);
  const checkMove=(overrides:Partial<MobileCoherenceMovementV1>,code:CoherenceFieldError["code"])=>reject(()=>moveMobileCoherenceFieldV1(first,{...r,...overrides}),code);
  checkMove({expectedBodyRevision:4,resultingBodyRevision:5},"stale-revision");
  checkMove({resultingBodyRevision:7},"invalid-input");checkMove({actorId:"other"},"identity-mismatch");
  checkMove({fromMm:[1,0,0]},"identity-mismatch");checkMove({path:"blocked"},"anchor-invalid");checkMove({path:"missing"},"anchor-invalid");
  checkMove({fieldId:"other"},"identity-mismatch");checkMove({coveredCellIds:["a"]},"out-of-range");
  checkMove({coveredCellIds:["missing"]},"identity-mismatch");checkMove({coveredCellIds:[]},"invalid-input");
  checkMove({coveredCellIds:["d","b"]},"invalid-input");checkMove({atMs:-1},"invalid-input");
  const later=advanceMobileCoherenceFieldV1(first,clock(first,100));reject(()=>moveMobileCoherenceFieldV1(later,move(later,99)),"stale-clock");
  reject(()=>moveMobileCoherenceFieldV1(start,move(start)),"no-field");
  reject(()=>prepareMobileCoherenceFieldV1(start,{...a,anchorId:"other"}),"identity-mismatch");
  reject(()=>prepareMobileCoherenceFieldV1(start,{...a,anchorMm:[1,0,0]}),"identity-mismatch");
  reject(()=>prepareMobileCoherenceFieldV1(start,{...a,profile:{...a.profile,threadCost:1}}),"identity-mismatch");
  reject(()=>prepareMobileCoherenceFieldV1({...start,region:{...start.region,threadsOccupied:2}},a),"threads-unavailable");
  reject(()=>restoreMobileCoherenceRegionV1({...first,bodyPositionMm:[1,0,0]}),"identity-mismatch");
  reject(()=>restoreMobileCoherenceRegionV1({...first,bodyRevision:-1}),"invalid-input");
  reject(()=>restoreMobileCoherenceRegionV1({...first,mode:"fixed"} as unknown as MobileCoherenceRegionV1),"invalid-input");
  const field=first.region.field!;reject(()=>restoreMobileCoherenceRegionV1({...first,region:{...first.region,field:{...field,anchorId:"other"}}}),"identity-mismatch");
  reject(()=>restoreMobileCoherenceRegionV1({...first,region:{...first.region,field:{...field,profile:{...field.profile,threadCost:1}}}}),"identity-mismatch");
  reject(()=>prepareMobileCoherenceFieldV1(start,{...a,extra:0} as CoherenceActivationV1),"invalid-input");
  const abort=new AbortController();abort.abort();
  for(const fn of [()=>prepareMobileCoherenceFieldV1(start,a,{signal:abort.signal}),()=>moveMobileCoherenceFieldV1(first,r,{signal:abort.signal}),
    ()=>advanceMobileCoherenceFieldV1(first,clock(first,100),{signal:abort.signal}),()=>cancelMobileCoherenceFieldV1(first,{...clock(first,0),fieldId:"aura"},{signal:abort.signal})])reject(fn,"aborted");
  expect(q(start)).toEqual(q(first));expect(first.bodyRevision).toBe(5);
 });
 it("expires before an endpoint movement without restarting coverage, rejects fractional ms but accepts exact 1.001",()=>{
  const start=base(),a=activation(),first=prepareMobileCoherenceFieldV1(start,a);
  const expired=moveMobileCoherenceFieldV1(first,move(first,6000));expect(expired.region.field).toBeNull();
  expect(expired.bodyRevision).toBe(6);expect(expired.bodyPositionMm).toEqual([2000,0,0]);expect(q(expired)).toEqual(q(start));
  const precise={...a,cast:{...a.cast,effect:{...a.cast.effect,seconds:1.001}}};
  expect(prepareMobileCoherenceFieldV1(start,precise).region.field?.expiresAtMs).toBe(1001);
  expect(prepareAnchoredCoherenceFieldV1(start.region,precise).field?.expiresAtMs).toBe(1001);
  for(const seconds of [.0005,1.0010000000000001])reject(()=>prepareMobileCoherenceFieldV1(start,{...a,cast:{...a.cast,effect:{...a.cast.effect,seconds}}}),"invalid-input");
 });
});
