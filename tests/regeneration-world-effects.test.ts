import {describe,it,expect} from "vitest";
import {createSpellcraftEngine,restoreRegenerationWorldV1,prepareRegenerationWorldV1,advanceRegenerationWorldV1,applyRegenerationHealthReceiptV1,cancelRegenerationWorldV1,WorldEffectError,
 type RegenerationWorldSnapshotV1,type RegenerationActivationV1,type RegenerationHealthReceiptV1,type SpellcraftDeclaration,type SpellcraftCaster} from "../src/index.js";
const declaration:SpellcraftDeclaration={
 type:"spellcraftDeclaration",version:"1.0.0",spellId:"fixture-regen",effectId:"fixture-regeneration",targetKind:"entity",
 reserve:{base:31,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},range:{base:9,memory:4,power:2,maximum:1000},duration:{base:3,concurrency:1,maximum:60},
 chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}
};
const caster:SpellcraftCaster={actorId:"caster",revision:0,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:2,knownSpellIds:["fixture-regen"]};
const admission={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false},engine=createSpellcraftEngine([declaration]);
function cast(){
 const proposal=engine.evaluate({type:"spellcraftCast",version:"1.0.0",decisionId:"fixture",...admission,spellId:declaration.spellId,targetId:"patient",expectedRevision:0,expectedFocusEpoch:1,caster,targets:[{targetId:"patient",kind:"entity",distance:2,visible:true}]});
 const r=engine.commit(proposal,caster,admission);if(r.status!=="committed")throw Error(r.reason);return r;
}
const base=():RegenerationWorldSnapshotV1=>({schemaVersion:1,actorId:"caster",targetId:"patient",kind:"regeneration",revision:0,atMs:0,lastSequence:0,lastCastRevision:0,lastDecisionId:null,
 healthRevision:5,health:650,maximumHealth:1000,alive:true,sourceUnits:600,transferredUnits:0,threadCapacity:2,threadsOccupied:1,active:null});
const tick=(s:RegenerationWorldSnapshotV1,atMs:number)=>({schemaVersion:1 as const,expectedRevision:s.revision,resultingRevision:s.revision+1,atMs});
const activation=(s=base()):RegenerationActivationV1=>({...tick(s,s.atMs),sequence:1,decisionId:"fixture",profile:{kind:"regeneration",spellId:declaration.spellId,effectId:declaration.effectId,unitsPerMs:2,threadCost:1},
 before:caster,cast:cast(),admission,contact:{actorId:s.actorId,targetId:s.targetId,worldRevision:s.revision,atMs:s.atMs,distance:2,visible:true,eligible:true},expectedHealthRevision:s.healthRevision});
const injury=(s:RegenerationWorldSnapshotV1,afterHealth:number):RegenerationHealthReceiptV1=>({...tick(s,s.atMs),targetId:s.targetId,expectedHealthRevision:s.healthRevision,resultingHealthRevision:s.healthRevision+1,beforeHealth:s.health,afterHealth,verified:true});
const q=(s:RegenerationWorldSnapshotV1)=>[s.health,s.sourceUnits,s.transferredUnits,s.threadsOccupied];
function reject(fn:()=>unknown,code:WorldEffectError["code"]){try{fn();throw Error("expected rejection");}catch(e){expect(e).toBeInstanceOf(WorldEffectError);expect((e as WorldEffectError).code).toBe(code);}}
describe("finite sustained Vitality",()=>{
 it("consumes only elapsed actual missing health, waits at cap, responds to independently checked later injury, depletes and ends",()=>{
  const s=base(),a=activation(),first=prepareRegenerationWorldV1(s,a);expect(q(first)).toEqual([650,600,0,2]);expect(a.cast.caster.reserve).toBe(69);
  expect(prepareRegenerationWorldV1(s,a)).toEqual(first);expect(first.active?.untilMs).toBe(5000);
  expect(advanceRegenerationWorldV1(first,tick(first,0))).toEqual(first);
  const h1=advanceRegenerationWorldV1(first,tick(first,100));expect(q(h1)).toEqual([850,400,200,2]);expect(h1.healthRevision).toBe(6);
  const full=advanceRegenerationWorldV1(h1,tick(h1,200));expect(q(full)).toEqual([1000,250,350,2]);
  const wait=advanceRegenerationWorldV1(full,tick(full,300));expect(q(wait)).toEqual(q(full));expect(wait.healthRevision).toBe(full.healthRevision);
  const hit=applyRegenerationHealthReceiptV1(wait,injury(wait,750));expect(q(hit)).toEqual([750,250,350,2]);expect(hit.healthRevision).toBe(wait.healthRevision+1);
  const resumed=advanceRegenerationWorldV1(hit,tick(hit,350));expect(q(resumed)).toEqual([850,150,450,2]);
  const saved=restoreRegenerationWorldV1(JSON.parse(JSON.stringify(resumed)));expect(saved).toEqual(resumed);expect(Object.isFrozen(saved.active)).toBe(true);
  const exhausted=advanceRegenerationWorldV1(saved,tick(saved,500));expect(q(exhausted)).toEqual([1000,0,600,1]);expect(exhausted.active).toBeNull();
  const later=advanceRegenerationWorldV1(exhausted,tick(exhausted,1000));expect(q(later)).toEqual(q(exhausted));
  expect(q(s)).toEqual([650,600,0,1]);expect(s.revision).toBe(0);
 });
 it("expires/cancels without refund, death ends effect and external legal change cannot resurrect",()=>{
  const first=prepareRegenerationWorldV1(base(),activation());
  const elapsed=advanceRegenerationWorldV1(first,tick(first,100));
  const cancelled=cancelRegenerationWorldV1(elapsed,{...tick(elapsed,100),actorId:elapsed.actorId,targetId:elapsed.targetId,authorized:true});
  expect(q(cancelled)).toEqual([850,400,200,1]);expect(cancelled.active).toBeNull();
  const expires=advanceRegenerationWorldV1(first,tick(first,5000));expect(q(expires)).toEqual([1000,250,350,1]);expect(expires.active).toBeNull();
  const death=applyRegenerationHealthReceiptV1(elapsed,injury(elapsed,0));expect(q(death)).toEqual([0,400,200,1]);expect(death.active).toBeNull();expect(death.alive).toBe(false);
  expect(q(advanceRegenerationWorldV1(death,tick(death,1000)))).toEqual(q(death));
  reject(()=>applyRegenerationHealthReceiptV1(death,injury(death,10)),"target-ineligible");
  const outside=applyRegenerationHealthReceiptV1(elapsed,injury(elapsed,900));expect(q(outside)).toEqual([900,400,200,2]);
  const precise={...activation(),cast:{...activation().cast,effect:{...activation().cast.effect,seconds:1.001}}};
  expect(prepareRegenerationWorldV1(base(),precise).active?.untilMs).toBe(1001);
 });
 it("rejects invalid, stale, denied, unsupported and duplicated preparation, receipt and malformed saved state",()=>{
  const s=base(),a=activation(),first=prepareRegenerationWorldV1(s,a);
  reject(()=>prepareRegenerationWorldV1(s,{...a,expectedHealthRevision:4}),"stale-revision");
  reject(()=>prepareRegenerationWorldV1(s,{...a,profile:{...a.profile,unitsPerMs:0}}),"invalid-input");
  reject(()=>prepareRegenerationWorldV1(s,{...a,profile:{...a.profile,threadCost:0}}),"invalid-input");
  reject(()=>prepareRegenerationWorldV1(s,{...a,profile:{...a.profile,kind:"other" as "regeneration"}}),"invalid-input");
  reject(()=>prepareRegenerationWorldV1({...s,sourceUnits:0},a),"no-capacity");
  reject(()=>prepareRegenerationWorldV1({...s,health:1000},a),"no-capacity");
  reject(()=>prepareRegenerationWorldV1({...s,health:0,alive:false},a),"target-ineligible");
  reject(()=>prepareRegenerationWorldV1({...s,threadCapacity:3},a),"identity-mismatch");
  reject(()=>prepareRegenerationWorldV1({...s,threadsOccupied:2},a),"no-capacity");
  reject(()=>prepareRegenerationWorldV1(s,{...a,contact:{...a.contact,visible:false}}),"target-ineligible");
  reject(()=>prepareRegenerationWorldV1(s,{...a,admission:{...a.admission,capabilityAllowed:false}}),"not-authorized");
  reject(()=>prepareRegenerationWorldV1(first,a),"stale-revision");
  const nextBefore=a.cast.caster,nextCast={...a.cast,caster:{...nextBefore,revision:2,reserve:nextBefore.reserve-a.cast.cost,mastery:2}};
  reject(()=>prepareRegenerationWorldV1(first,{...a,...tick(first,0),sequence:2,decisionId:"next",before:nextBefore,cast:nextCast,contact:{...a.contact,worldRevision:1}}),"already-active");
  reject(()=>applyRegenerationHealthReceiptV1(first,{...injury(first,550),atMs:5}),"stale-clock");
  reject(()=>applyRegenerationHealthReceiptV1(first,{...injury(first,550),targetId:"other"}),"identity-mismatch");
  reject(()=>applyRegenerationHealthReceiptV1(first,{...injury(first,550),expectedHealthRevision:4}),"stale-revision");
  reject(()=>applyRegenerationHealthReceiptV1(first,{...injury(first,550),resultingHealthRevision:9}),"stale-revision");
  reject(()=>applyRegenerationHealthReceiptV1(first,{...injury(first,550),beforeHealth:649}),"stale-revision");
  reject(()=>applyRegenerationHealthReceiptV1(first,{...injury(first,550),verified:false}),"not-authorized");
  reject(()=>applyRegenerationHealthReceiptV1(first,injury(first,650)),"target-ineligible");
  reject(()=>cancelRegenerationWorldV1(s,{...tick(s,0),actorId:s.actorId,targetId:s.targetId,authorized:true}),"no-active-effect");
  reject(()=>cancelRegenerationWorldV1(first,{...tick(first,0),actorId:first.actorId,targetId:first.targetId,authorized:false}),"not-authorized");
  for(const bad of [
   {...s,kind:"other"},{...s,maximumHealth:0},{...s,sourceUnits:1_000_000_000,transferredUnits:1},
   {...s,health:1001},{...s,alive:false},{...s,threadCapacity:0},{...s,threadsOccupied:3},
   {...first,threadsOccupied:0},{...first,active:{...first.active,untilMs:0}},{...first,active:{...first.active,untilMs:4_000_000}},
   {...first,active:{...first.active,unitsPerMs:0}},{...first,active:{...first.active,threadCost:3}},{...first,sourceUnits:0},{...first,health:0,alive:false},
   {...first,lastSequence:0,lastCastRevision:0,lastDecisionId:null},
  ])reject(()=>restoreRegenerationWorldV1(bad as RegenerationWorldSnapshotV1),"invalid-input");
  reject(()=>advanceRegenerationWorldV1({...first,healthRevision:Number.MAX_SAFE_INTEGER},tick(first,10)),"invalid-input");
 });
});
