import {describe,it,expect} from "vitest";
import {createSpellcraftEngine,prepareWorldEffectV1,advanceWorldEffectV1,cancelWorldEffectV1,WorldEffectError,
 type SpellcraftCaster,type SpellcraftDeclaration,type WorldEffectSnapshotV1,type WorldEffectProfileV1,type WorldEffectActivationV1} from "../src/index.js";
const base={type:"spellcraftDeclaration",version:"1.0.0",targetKind:"entity",reserve:{base:31,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},range:{base:9,memory:4,power:2,maximum:1000},duration:{base:3,concurrency:1,maximum:60},chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}} as const;
const profiles:readonly WorldEffectProfileV1[]=[
 {kind:"vitality",spellId:"fixture-heal",effectId:"fixture-restoration",maxUnits:200},
 {kind:"anchor",spellId:"fixture-anchor",effectId:"fixture-anchor-effect"},
 {kind:"illumination",spellId:"fixture-light",effectId:"fixture-light-effect",energyUnits:200}
];
const admission={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false};
const meta={schemaVersion:1,actorId:"actor",targetId:"target",revision:0,lastSequence:0,lastCastRevision:0,lastDecisionId:null,atMs:100} as const;
const living:WorldEffectSnapshotV1={...meta,kind:"vitality",sourceUnits:260,health:650,maximumHealth:1000,alive:true};
const anchored:WorldEffectSnapshotV1={...meta,kind:"anchor",activeUntilMs:0};
const lamp:WorldEffectSnapshotV1={...meta,kind:"illumination",sourceUnits:1000,emittedUnits:0,activeUntilMs:0};
function expected(profile:WorldEffectProfileV1,world:WorldEffectSnapshotV1,overrides:Partial<SpellcraftCaster>={},duration?:number):WorldEffectActivationV1{
 const declaration:SpellcraftDeclaration={...base,spellId:profile.spellId,effectId:profile.effectId,duration:duration===undefined?base.duration:{base:duration,concurrency:0,maximum:60}},engine=createSpellcraftEngine([declaration]);
 const before:SpellcraftCaster={actorId:world.actorId,revision:world.lastSequence,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:2,knownSpellIds:[profile.spellId],...overrides};
 const ticket=engine.evaluate({type:"spellcraftCast",version:"1.0.0",decisionId:"fixture-decision-"+world.lastSequence,...admission,spellId:profile.spellId,targetId:world.targetId,caster:before,expectedRevision:before.revision,expectedFocusEpoch:before.focusEpoch,targets:[{targetId:world.targetId,kind:"entity",distance:2,visible:true}]});
 const cast=engine.commit(ticket,before,admission);if(cast.status!=="committed")throw Error(cast.reason);
 return {schemaVersion:1,decisionId:"fixture-decision-"+world.lastSequence,expectedRevision:world.revision,resultingRevision:world.revision+1,sequence:world.lastSequence+1,atMs:world.atMs,profile,before,cast,admission,contact:{actorId:world.actorId,targetId:world.targetId,distance:2,visible:true,eligible:true,worldRevision:world.revision,atMs:world.atMs}};
}
function reject(fn:()=>unknown,code:string){try{fn();throw Error("expected rejection");}catch(e){expect(e).toBeInstanceOf(WorldEffectError);expect((e as WorldEffectError).code).toBe(code);}}
const tick=(s:WorldEffectSnapshotV1,atMs:number)=>({schemaVersion:1 as const,expectedRevision:s.revision,resultingRevision:s.revision+1,atMs});
describe("finite physical world effect preparations",()=>{
 it("restores health only from bounded finite stock, exact replay and no revival",()=>{
  const p=expected(profiles[0]!,living),next=prepareWorldEffectV1(living,p);
  expect(next).toMatchObject({revision:1,lastSequence:1,sourceUnits:60,health:850});
  expect(prepareWorldEffectV1(living,p)).toEqual(next);expect(living.sourceUnits).toBe(260);
  reject(()=>prepareWorldEffectV1(next,p),"stale-revision");
  const recovered=JSON.parse(JSON.stringify(next)) as WorldEffectSnapshotV1;
  const second=prepareWorldEffectV1(recovered,expected(profiles[0]!,recovered));
  expect(second).toMatchObject({sourceUnits:0,health:910});
  reject(()=>prepareWorldEffectV1(second,expected(profiles[0]!,second)),"no-capacity");
  for(const state of [{...living,health:0,alive:false},{...living,health:1000}])reject(()=>prepareWorldEffectV1(state,expected(profiles[0]!,state)),state.alive?"no-capacity":"target-ineligible");
 });
 it("anchors only admitted current body; expiry or authorised cancellation releases without refund",()=>{
  const p=expected(profiles[1]!,anchored),active=prepareWorldEffectV1(anchored,p);
  expect(active).toMatchObject({activeUntilMs:5100,revision:1,lastSequence:1});
  reject(()=>prepareWorldEffectV1(active,expected(profiles[1]!,active)),"already-active");
  const mid=advanceWorldEffectV1(active,tick(active,1000));
  expect(mid).toMatchObject({activeUntilMs:5100,atMs:1000});
  const restored=JSON.parse(JSON.stringify(mid)) as WorldEffectSnapshotV1;
  const expired=advanceWorldEffectV1(restored,tick(restored,5100));expect(expired).toMatchObject({activeUntilMs:0,atMs:5100});
  const cancel=cancelWorldEffectV1(mid,{...tick(mid,1000),actorId:"actor",targetId:"target",authorized:true});expect(cancel).toMatchObject({activeUntilMs:0});
  reject(()=>cancelWorldEffectV1(mid,{...tick(mid,1000),actorId:"other",targetId:"target",authorized:true}),"identity-mismatch");
  reject(()=>cancelWorldEffectV1(mid,{...tick(mid,1000),actorId:"actor",targetId:"target",authorized:false}),"not-authorized");
  reject(()=>cancelWorldEffectV1(cancel,{...tick(cancel,1000),actorId:"actor",targetId:"target",authorized:true}),"no-active-effect");
 });
 it("normalizes only representational seconds-to-millisecond conversion, never genuine sub-ms",()=>{
  for(const [snapshot,profile] of [[anchored,profiles[1]!],[lamp,profiles[2]!]] as const){
   const r=expected(profile,snapshot,{},1.001);
   expect(r.cast.effect.seconds).toBe(1.001);expect(r.cast.effect.seconds*1000).toBe(1000.9999999999999);
   expect(prepareWorldEffectV1(snapshot,r)).toMatchObject({activeUntilMs:1101});
   reject(()=>prepareWorldEffectV1(snapshot,expected(profile,snapshot,{},.0005)),"invalid-input");
   reject(()=>prepareWorldEffectV1(snapshot,expected(profile,snapshot,{},1.0010000000000001)),"invalid-input");
  }
 });
 it("moves finite energy to emitted ledger, then expires/cancels without restoring spent stock",()=>{
  const first=prepareWorldEffectV1(lamp,expected(profiles[2]!,lamp));
  expect(first).toMatchObject({sourceUnits:800,emittedUnits:200,activeUntilMs:5100});
  const ended=advanceWorldEffectV1(first,tick(first,5100));expect(ended).toMatchObject({sourceUnits:800,emittedUnits:200,activeUntilMs:0});
  const second=prepareWorldEffectV1(ended,expected(profiles[2]!,ended));expect(second).toMatchObject({sourceUnits:600,emittedUnits:400});
  const cancel=cancelWorldEffectV1(second,{...tick(second,5100),actorId:"actor",targetId:"target",authorized:true});
  expect(cancel).toMatchObject({sourceUnits:600,emittedUnits:400,activeUntilMs:0});
  const empty={...lamp,sourceUnits:100};reject(()=>prepareWorldEffectV1(empty,expected(profiles[2]!,empty)),"no-capacity");
 });
});
describe("strict host receipt and world admission",()=>{
 it("rejects omitted, nonenumerable, accessor, invalid and sparse structures without invoking hidden code",()=>{
  const p=expected(profiles[0]!,living);const call=(s:unknown=living,r:unknown=p)=>prepareWorldEffectV1(s as WorldEffectSnapshotV1,r as WorldEffectActivationV1);
  for(const bad of [null,[],{...living,kind:"unsupported"},{...living,sourceUnits:-1},{...living,health:1100},{...living,alive:false},
   {...living,revision:Infinity},{...living,lastDecisionId:"unexpected"},{...living,lastCastRevision:1},{...living,lastSequence:1,lastDecisionId:"a"},
   {...lamp,activeUntilMs:100},{...lamp,emittedUnits:-1},{...living,actorId:"not valid"},{...living,extra:true}])reject(()=>call(bad),"invalid-input");
  const hidden={...living};Object.defineProperty(hidden,"sourceUnits",{value:260,enumerable:false});reject(()=>call(hidden),"invalid-input");
  const getter={...living};Object.defineProperty(getter,"kind",{get(){throw Error("must not invoke");},enumerable:true});reject(()=>call(getter),"invalid-input");
  const hiddenProfile={...p.profile};Object.defineProperty(hiddenProfile,"effectId",{value:p.profile.effectId,enumerable:false});reject(()=>call(living,{...p,profile:hiddenProfile}),"invalid-input");
  const hiddenCaster={...p.before};Object.defineProperty(hiddenCaster,"reserve",{value:100,enumerable:false});reject(()=>call(living,{...p,before:hiddenCaster}),"invalid-input");
  const hiddenCast={...p.cast};Object.defineProperty(hiddenCast,"cost",{value:31,enumerable:false});reject(()=>call(living,{...p,cast:hiddenCast}),"invalid-input");
  const hiddenIdArray=[...p.before.knownSpellIds];Object.defineProperty(hiddenIdArray,"0",{value:hiddenIdArray[0],enumerable:false});reject(()=>call(living,{...p,before:{...p.before,knownSpellIds:hiddenIdArray}}),"invalid-input");
  for(const before of [{...p.before,knownSpellIds:Array(1)},{...p.before,knownSpellIds:["a","a"]},{...p.before,knownSpellIds:["bad name"]},{...p.before,knownSpellIds:null},{...p.before,memory:21},{...p.before,chaos:NaN}])reject(()=>call(living,{...p,before}),"invalid-input");
  for(const r of [null,{...p,extra:true},{...p,schemaVersion:2},{...p,sequence:0},{...p,decisionId:" "},
   {...p,profile:{...p.profile,maxUnits:0}},{...p,contact:{...p.contact,eligible:1}},
   {...p,contact:{...p.contact,distance:Infinity}},{...p,admission:{...p.admission,cancelled:"false"}},
   {...p,cast:{...p.cast,cost:NaN}},{...p,cast:{...p.cast,effect:{...p.cast.effect,seconds:3601}}},
   {...p,cast:{...p.cast,status:"admitted"}}])reject(()=>call(living,r),"invalid-input");
  const light=expected(profiles[2]!,lamp);
  reject(()=>call(lamp,{...light,profile:{...light.profile,energyUnits:0}}),"invalid-input");
  const wrongClock={...light,cast:{...light.cast,effect:{...light.cast.effect,seconds:.0001}}};reject(()=>call(lamp,wrongClock),"invalid-input");
  const limit={...lamp,atMs:Number.MAX_SAFE_INTEGER};reject(()=>call(limit,expected(profiles[2]!,limit)),"invalid-input");
  const overflow={...lamp,emittedUnits:1_000_000_000};reject(()=>call(overflow,expected(profiles[2]!,overflow)),"no-capacity");
  expect(living.sourceUnits).toBe(260);expect(lamp.sourceUnits).toBe(1000);
 });
 it("fences actor, contact, current learned authority, stable receipt, revisions and fresh sequence",()=>{
  const p=expected(profiles[0]!,living),next=prepareWorldEffectV1(living,p);
  const call=(s:WorldEffectSnapshotV1,r:WorldEffectActivationV1)=>prepareWorldEffectV1(s,r);
  for(const [r,code] of [
   [{...p,expectedRevision:1},"stale-revision"],[{...p,resultingRevision:3},"stale-revision"],
   [{...p,atMs:101},"stale-clock"],[{...p,atMs:99},"stale-clock"],
   [{...p,admission:{...p.admission,featureFlagEnabled:false}},"not-authorized"],
   [{...p,admission:{...p.admission,capabilityAllowed:false}},"not-authorized"],
   [{...p,admission:{...p.admission,cancelled:true}},"cancelled"],
   [{...p,contact:{...p.contact,actorId:"other"}},"identity-mismatch"],
   [{...p,contact:{...p.contact,targetId:"other"}},"identity-mismatch"],
   [{...p,contact:{...p.contact,worldRevision:1}},"stale-revision"],
   [{...p,contact:{...p.contact,atMs:99}},"stale-clock"],
   [{...p,contact:{...p.contact,visible:false}},"target-ineligible"],
   [{...p,contact:{...p.contact,eligible:false}},"target-ineligible"],
   [{...p,contact:{...p.contact,distance:100}},"target-ineligible"],
   [{...p,before:{...p.before,actorId:"other"}},"identity-mismatch"],
   [{...p,cast:{...p.cast,caster:{...p.cast.caster,actorId:"other"}}},"identity-mismatch"],
   [{...p,cast:{...p.cast,effect:{...p.cast.effect,targetId:"other"}}},"identity-mismatch"],
   [{...p,cast:{...p.cast,effect:{...p.cast.effect,effectId:"other"}}},"identity-mismatch"],
   [{...p,profile:{kind:"anchor",spellId:p.profile.spellId,effectId:p.profile.effectId}},"identity-mismatch"],
   [{...p,cast:{...p.cast,caster:{...p.cast.caster,revision:4}}},"stale-cast"],
   [{...p,before:{...p.before,knownSpellIds:[]}},"not-authorized"],
   [{...p,cast:{...p.cast,caster:{...p.cast.caster,knownSpellIds:[]}}},"not-authorized"],
   [{...p,cast:{...p.cast,caster:{...p.cast.caster,knownSpellIds:[p.profile.spellId,"extra"]}}},"stale-cast"],
   [{...p,before:{...p.before,knownSpellIds:[p.profile.spellId,"old"]},cast:{...p.cast,caster:{...p.cast.caster,knownSpellIds:[p.profile.spellId,"new"]}}},"stale-cast"],
   [{...p,cast:{...p.cast,caster:{...p.cast.caster,focusEpoch:2}}},"stale-cast"],
   [{...p,cast:{...p.cast,caster:{...p.cast.caster,memory:3}}},"stale-cast"],
   [{...p,cast:{...p.cast,caster:{...p.cast.caster,power:3}}},"stale-cast"],
   [{...p,cast:{...p.cast,caster:{...p.cast.caster,concurrency:3}}},"stale-cast"],
   [{...p,before:{...p.before,mastery:2}},"stale-cast"],
   [{...p,cast:{...p.cast,effect:{...p.cast.effect,unstable:true}}},"unsupported-cast"],
   [{...p,cast:{...p.cast,caster:{...p.cast.caster,reserve:-1}}},"unsupported-cast"],
   [{...p,before:{...p.before,reserve:-1}},"unsupported-cast"],
   [{...p,cast:{...p.cast,caster:{...p.cast.caster,chaos:1}}},"unsupported-cast"],
   [{...p,cast:{...p.cast,cost:1}},"unsupported-cast"],
  ] as const)reject(()=>call(living,r),code);
  const fresh=expected(profiles[0]!,next);
  reject(()=>call(next,{...fresh,sequence:1}),"stale-cast");
  reject(()=>call(next,{...fresh,decisionId:p.decisionId}),"stale-cast");
  reject(()=>call(next,{...fresh,before:p.before,cast:p.cast}),"stale-cast");
  expect(Object.isFrozen(next)).toBe(true);expect(living.health).toBe(650);
 });
 it("validates tick/cancel and handles strict no-op clocks and vitality absolute clock",()=>{
  expect(advanceWorldEffectV1(living,tick(living,100))).toEqual(living);
  const next=advanceWorldEffectV1(living,tick(living,101));expect(next).toMatchObject({atMs:101,revision:1,sourceUnits:260,health:650});
  reject(()=>advanceWorldEffectV1(living,tick(living,99)),"stale-clock");
  reject(()=>cancelWorldEffectV1(living,{...tick(living,100),actorId:"actor",targetId:"target",authorized:true}),"no-active-effect");
  const anchor=prepareWorldEffectV1(anchored,expected(profiles[1]!,anchored));
  reject(()=>cancelWorldEffectV1(anchor,{...tick(anchor,101),actorId:"actor",targetId:"target",authorized:true}),"stale-clock");
  reject(()=>cancelWorldEffectV1(anchor,{...tick(anchor,100),actorId:"actor",targetId:"another",authorized:true}),"identity-mismatch");
 });
});
