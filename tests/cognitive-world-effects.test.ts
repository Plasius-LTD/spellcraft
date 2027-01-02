import {describe,it,expect} from "vitest";
import {createSpellcraftEngine,restoreCognitiveWakefulnessV1,prepareCognitiveWakefulnessV1,advanceCognitiveWakefulnessV1,cancelCognitiveWakefulnessV1,cognitiveAwakeV1,canObserveWithCognitiveWakefulnessV1,WorldEffectError,
 type CognitiveWakefulnessSnapshotV1,type CognitiveWakefulnessActivationV1,type CognitiveObservationContactV1,type CognitiveNaturalStateV1,type SpellcraftDeclaration,type SpellcraftCaster} from "../src/index.js";
const declaration:SpellcraftDeclaration={
 type:"spellcraftDeclaration",version:"1.0.0",spellId:"fixture-wake",effectId:"fixture-wakefulness",targetKind:"entity",
 reserve:{base:31,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},
 range:{base:9,memory:4,power:2,maximum:1000},duration:{base:3,concurrency:1,maximum:60},
 chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}
};
const caster:SpellcraftCaster={actorId:"traveller",revision:0,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:2,knownSpellIds:["fixture-wake"]};
const admission={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false},engine=createSpellcraftEngine([declaration]);
function cast(targetId="sleeper"){
 const proposal=engine.evaluate({type:"spellcraftCast",version:"1.0.0",decisionId:"fixture",...admission,spellId:declaration.spellId,targetId,expectedRevision:0,expectedFocusEpoch:1,caster,targets:[{targetId,kind:"entity",distance:2,visible:true}]});
 const r=engine.commit(proposal,caster,admission);if(r.status!=="committed")throw Error(r.reason);return r;
}
const base=(targetId="sleeper"):CognitiveWakefulnessSnapshotV1=>({schemaVersion:1,actorId:"traveller",targetId,revision:0,atMs:0,lastSequence:0,lastCastRevision:0,lastDecisionId:null,kind:"wakefulness",targetStateRevision:5,naturalAwake:false,awakeCapable:true,activeUntilMs:0});
const tick=(s:CognitiveWakefulnessSnapshotV1,atMs:number)=>({schemaVersion:1 as const,expectedRevision:s.revision,resultingRevision:s.revision+1,atMs});
const activation=(s=base()):CognitiveWakefulnessActivationV1=>({...tick(s,0),sequence:1,decisionId:"fixture",profile:{kind:"wakefulness",spellId:declaration.spellId,effectId:declaration.effectId},before:caster,cast:cast(s.targetId),admission,contact:{actorId:s.actorId,targetId:s.targetId,worldRevision:s.revision,atMs:s.atMs,distance:2,visible:true,eligible:true},wakeAuthority:{targetStateRevision:s.targetStateRevision,authorized:true,relation:s.actorId===s.targetId?"self":"consenting"}});
const observation=(s:CognitiveWakefulnessSnapshotV1):CognitiveObservationContactV1=>({observerId:s.targetId,worldRevision:s.revision,targetStateRevision:s.targetStateRevision,atMs:s.atMs,nativeVisible:true,knowledgeAllowed:true});
function natural(s:CognitiveWakefulnessSnapshotV1,atMs:number,naturalAwake=s.naturalAwake,awakeCapable=s.awakeCapable):CognitiveNaturalStateV1{return {...tick(s,atMs),targetId:s.targetId,expectedTargetStateRevision:s.targetStateRevision,resultingTargetStateRevision:s.targetStateRevision+Number(naturalAwake!==s.naturalAwake||awakeCapable!==s.awakeCapable),naturalAwake,awakeCapable};}
function reject(fn:()=>unknown,code:WorldEffectError["code"]){try{fn();throw Error("expected rejection");}catch(e){expect(e).toBeInstanceOf(WorldEffectError);expect((e as WorldEffectError).code).toBe(code);}}
describe("temporary restorative wakefulness",()=>{
 it("opens only current ordinary observation while preserving natural rest and exact actor cost",()=>{
  const s=base(),a=activation(),first=prepareCognitiveWakefulnessV1(s,a);
  expect(cognitiveAwakeV1(s)).toBe(false);expect(canObserveWithCognitiveWakefulnessV1(s,observation(s))).toBe(false);
  expect(cognitiveAwakeV1(first)).toBe(true);expect(first.naturalAwake).toBe(false);expect(first.activeUntilMs).toBe(5000);
  expect(a.cast.caster.reserve).toBe(69);expect(prepareCognitiveWakefulnessV1(s,a)).toEqual(first);
  expect(canObserveWithCognitiveWakefulnessV1(first,observation(first))).toBe(true);
  expect(canObserveWithCognitiveWakefulnessV1(first,{...observation(first),nativeVisible:false})).toBe(false);
  expect(canObserveWithCognitiveWakefulnessV1(first,{...observation(first),knowledgeAllowed:false})).toBe(false);
  reject(()=>canObserveWithCognitiveWakefulnessV1(first,observation(s)),"stale-revision");
  reject(()=>canObserveWithCognitiveWakefulnessV1(first,{...observation(first),targetStateRevision:4}),"stale-revision");
  reject(()=>canObserveWithCognitiveWakefulnessV1(first,{...observation(first),atMs:1}),"stale-clock");
  reject(()=>canObserveWithCognitiveWakefulnessV1(first,{...observation(first),observerId:"other"}),"identity-mismatch");
  const saved=restoreCognitiveWakefulnessV1(JSON.parse(JSON.stringify(first)));expect(saved).toEqual(first);expect(Object.isFrozen(saved)).toBe(true);
  expect(advanceCognitiveWakefulnessV1(saved,natural(saved,0))).toEqual(saved);
  const elapsed=advanceCognitiveWakefulnessV1(saved,natural(saved,2000));expect(cognitiveAwakeV1(elapsed)).toBe(true);
  const expired=advanceCognitiveWakefulnessV1(elapsed,natural(elapsed,5000));expect(cognitiveAwakeV1(expired)).toBe(false);expect(expired.activeUntilMs).toBe(0);
  const cancelled=cancelCognitiveWakefulnessV1(first,{...tick(first,0),actorId:first.actorId,targetId:first.targetId,authorized:true});expect(cognitiveAwakeV1(cancelled)).toBe(false);
  expect(s.naturalAwake).toBe(false);expect(s.revision).toBe(0);
 });
 it("does not overwrite independently awakened actor or keep an incapable body awake",()=>{
  const first=prepareCognitiveWakefulnessV1(base(),activation());
  const awakened=advanceCognitiveWakefulnessV1(first,natural(first,0,true));expect(awakened.targetStateRevision).toBe(6);
  const expiry=advanceCognitiveWakefulnessV1(awakened,natural(awakened,5000));expect(expiry.activeUntilMs).toBe(0);expect(cognitiveAwakeV1(expiry)).toBe(true);
  const naturalSleep=advanceCognitiveWakefulnessV1(expiry,natural(expiry,5100,false));expect(cognitiveAwakeV1(naturalSleep)).toBe(false);
  const injured=advanceCognitiveWakefulnessV1(first,natural(first,10,false,false));expect(injured.activeUntilMs).toBe(0);expect(cognitiveAwakeV1(injured)).toBe(false);
  expect(cognitiveAwakeV1({...injured,naturalAwake:true})).toBe(false);
  const s=base("traveller");expect(cognitiveAwakeV1(prepareCognitiveWakefulnessV1(s,activation(s)))).toBe(true);
  const precise={...activation(),cast:{...activation().cast,effect:{...activation().cast.effect,seconds:1.001}}};
  expect(prepareCognitiveWakefulnessV1(base(),precise).activeUntilMs).toBe(1001);
 });
 it("fails closed malformed, stale, unlearned, disabled, unconsenting, blocked or duplicate acts",()=>{
  const s=base(),a=activation(),first=prepareCognitiveWakefulnessV1(s,a);
  reject(()=>prepareCognitiveWakefulnessV1(s,{...a,wakeAuthority:{...a.wakeAuthority,targetStateRevision:4}}),"stale-revision");
  reject(()=>prepareCognitiveWakefulnessV1(s,{...a,wakeAuthority:{...a.wakeAuthority,authorized:false}}),"not-authorized");
  reject(()=>prepareCognitiveWakefulnessV1(s,{...a,wakeAuthority:{...a.wakeAuthority,relation:"self"}}),"identity-mismatch");
  reject(()=>prepareCognitiveWakefulnessV1(s,{...a,wakeAuthority:{...a.wakeAuthority,relation:"other" as "self"}}),"invalid-input");
  reject(()=>prepareCognitiveWakefulnessV1(s,{...a,profile:{...a.profile,kind:"other" as "wakefulness"}}),"invalid-input");
  reject(()=>prepareCognitiveWakefulnessV1(s,{...a,contact:{...a.contact,visible:false}}),"target-ineligible");
  reject(()=>prepareCognitiveWakefulnessV1(s,{...a,admission:{...a.admission,featureFlagEnabled:false}}),"not-authorized");
  reject(()=>prepareCognitiveWakefulnessV1(s,{...a,admission:{...a.admission,cancelled:true}}),"cancelled");
  reject(()=>prepareCognitiveWakefulnessV1(s,{...a,before:{...a.before,knownSpellIds:[]}}),"not-authorized");
  reject(()=>prepareCognitiveWakefulnessV1({...s,naturalAwake:true},a),"no-capacity");
  reject(()=>prepareCognitiveWakefulnessV1({...s,awakeCapable:false},a),"target-ineligible");
  reject(()=>prepareCognitiveWakefulnessV1(first,a),"stale-revision");
  const nextBefore=a.cast.caster,nextCast={...a.cast,caster:{...nextBefore,revision:2,reserve:nextBefore.reserve-a.cast.cost,mastery:2}};
  reject(()=>prepareCognitiveWakefulnessV1(first,{...a,...tick(first,0),before:nextBefore,cast:nextCast,sequence:2,decisionId:"second",contact:{...a.contact,worldRevision:1}}),"already-active");
  reject(()=>advanceCognitiveWakefulnessV1(first,{...natural(first,10),targetId:"other"}),"identity-mismatch");
  reject(()=>advanceCognitiveWakefulnessV1(first,{...natural(first,10),expectedTargetStateRevision:4}),"stale-revision");
  reject(()=>advanceCognitiveWakefulnessV1(first,{...natural(first,10),resultingTargetStateRevision:6}),"stale-revision");
  reject(()=>cancelCognitiveWakefulnessV1(s,{...tick(s,0),actorId:s.actorId,targetId:s.targetId,authorized:true}),"no-active-effect");
  reject(()=>cancelCognitiveWakefulnessV1(first,{...tick(first,0),actorId:first.actorId,targetId:first.targetId,authorized:false}),"not-authorized");
  for(const bad of [{...s,kind:"sleep"},{...first,activeUntilMs:0,naturalAwake:1},{...first,activeUntilMs:-1},{...first,activeUntilMs:0,awakeCapable:"yes"},{...first,awakeCapable:false},{...s,activeUntilMs:1}]){
   reject(()=>restoreCognitiveWakefulnessV1(bad as CognitiveWakefulnessSnapshotV1),"invalid-input");
  }
  const getter=Object.defineProperty({...s},"naturalAwake",{get(){throw Error("must not invoke");},enumerable:true});
  reject(()=>restoreCognitiveWakefulnessV1(getter),"invalid-input");
 });
});
