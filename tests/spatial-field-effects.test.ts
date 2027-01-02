import {describe,it,expect} from "vitest";
import {createSpellcraftEngine,prepareSpatialWorldEffectV1,restoreSpatialWorldEffectV1,advanceSpatialSilenceV1,cancelSpatialSilenceV1,
 prepareBurnZoneV1,restoreBurnZoneWorldSnapshotV1,advanceBurnZoneV1,cancelBurnZoneV1,WorldEffectError,
 type SpellcraftCaster,type SpellcraftDeclaration,type SpatialWorldEffectV1,type SpatialWorldEffectProfileV1,type SpatialWorldEffectActivationV1,type SpatialMovePlanV1,type SilenceWorldEffectV1,
 type BurnZoneWorldSnapshotV1,type BurnZoneActivationV1,type BurnZoneContactV1,type BurnZoneProfileV1} from "../src/index.js";
const common={type:"spellcraftDeclaration",version:"1.0.0",reserve:{base:31,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},range:{base:9,memory:4,power:2,maximum:1000},duration:{base:3,concurrency:1,maximum:60},chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}} as const;
const admission={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false};
const meta={schemaVersion:1,actorId:"actor",targetId:"target",revision:0,lastSequence:0,lastCastRevision:0,lastDecisionId:null,atMs:0} as const;
const body:SpatialWorldEffectV1={...meta,kind:"repulsion",bodyRevision:2,positionMm:[500,1500,500],anchored:false};
const emptySilence:SilenceWorldEffectV1={...meta,kind:"silence",activeUntilMs:0,envelope:null};
const repulse:SpatialWorldEffectProfileV1={kind:"repulsion",spellId:"fixture-push",effectId:"fixture-repel",maxDisplacementMm:3000};
const quiet:SpatialWorldEffectProfileV1={kind:"silence",spellId:"fixture-silence",effectId:"fixture-sound",envelope:{halfExtentMm:[300,100,100],transmission:.2,absorption:.5,lowPassHz:500}};
const plan:SpatialMovePlanV1={schemaVersion:1,actorId:"actor",bodyId:"target",worldRevision:0,expectedBodyRevision:2,resultingBodyRevision:3,originMm:[500,1500,500],intendedDeltaMm:[3000,0,0],resultMm:[2799,1500,500],loadedPath:true,collisionChecked:true,occupancyClear:true};
const profile:BurnZoneProfileV1={spellId:"fixture-burn-zone",effectId:"heat",radiusMm:4500,threadCost:1};
const material=(targetId:string)=>({targetId,atMs:0,sequence:0,health:9000,fuelMs:5000,burnMs:0});
const zone:BurnZoneWorldSnapshotV1={...meta,kind:"burn-zone",threadCapacity:2,threadsOccupied:1,materialProfile:{heatId:"heat",quenchId:"quench",damagePerMs:1},materials:[material("oak"),material("reed")],field:null};
const oak:BurnZoneContactV1={targetId:"oak",positionMm:[0,0,0],visible:true,eligible:true};
const reed:BurnZoneContactV1={targetId:"reed",positionMm:[3000,0,3000],visible:true,eligible:true};
function receipt(s:SpatialWorldEffectV1|BurnZoneWorldSnapshotV1,p:{spellId:string;effectId:string},targetKind:"entity"|"point",duration?:number){
 const declaration:SpellcraftDeclaration={...common,spellId:p.spellId,effectId:p.effectId,targetKind,duration:duration===undefined?common.duration:{base:duration,concurrency:0,maximum:60}},engine=createSpellcraftEngine([declaration]);
 const before:SpellcraftCaster={actorId:s.actorId,revision:s.lastCastRevision,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:2,knownSpellIds:[p.spellId]};
 const decisionId="decision-"+s.lastSequence,proposal=engine.evaluate({type:"spellcraftCast",version:"1.0.0",decisionId,...admission,spellId:p.spellId,targetId:s.targetId,caster:before,expectedRevision:before.revision,expectedFocusEpoch:before.focusEpoch,targets:[{targetId:s.targetId,kind:targetKind,distance:2,visible:true}]});
 const cast=engine.commit(proposal,before,admission);if(cast.status!=="committed")throw Error(cast.reason);
 return {schemaVersion:1 as const,expectedRevision:s.revision,resultingRevision:s.revision+1,atMs:s.atMs,sequence:s.lastSequence+1,decisionId,before,cast,admission,contact:{actorId:s.actorId,targetId:s.targetId,worldRevision:s.revision,atMs:s.atMs,distance:2,visible:true,eligible:true}};
}
function spatial(s:SpatialWorldEffectV1,p:SpatialWorldEffectProfileV1,m:SpatialMovePlanV1|null):SpatialWorldEffectActivationV1{return {...receipt(s,p,"entity"),profile:p,plan:m};}
function start(s=zone,contacts:readonly BurnZoneContactV1[]=[oak]):BurnZoneActivationV1{return {...receipt(s,profile,"point"),profile,fieldId:"zone-1",anchorMm:[0,0,0],anchorEligible:true,contacts};}
const tick=(s:SpatialWorldEffectV1|BurnZoneWorldSnapshotV1,atMs:number)=>({schemaVersion:1 as const,expectedRevision:s.revision,resultingRevision:s.revision+1,atMs});
const regionTick=(s:BurnZoneWorldSnapshotV1,atMs:number,contacts:readonly BurnZoneContactV1[]=[],anchorEligible=!!s.field)=>({...tick(s,atMs),fieldId:s.field?.fieldId??null,anchorEligible,contacts});
const cancel=(s:SpatialWorldEffectV1|BurnZoneWorldSnapshotV1)=>({...tick(s,s.atMs),actorId:s.actorId,targetId:s.targetId,authorized:true});
function reject(fn:()=>unknown,code:string){try{fn();throw Error("expected rejection");}catch(e){expect(e).toBeInstanceOf(WorldEffectError);expect((e as WorldEffectError).code).toBe(code);}}
describe("actual committed native spatial plans",()=>{
 it("accepts a bounded collinear collision-checked stop, not an arbitrary displacement",()=>{
  const r=spatial(body,repulse,plan),next=prepareSpatialWorldEffectV1(body,r);
  expect(next).toMatchObject({positionMm:[2799,1500,500],bodyRevision:3,revision:1,lastSequence:1});
  expect(Object.isFrozen(next)).toBe(true);expect(Object.isFrozen((next as typeof body).positionMm)).toBe(true);
  expect(restoreSpatialWorldEffectV1(JSON.parse(JSON.stringify(next)) as SpatialWorldEffectV1)).toEqual(next);
  expect(prepareSpatialWorldEffectV1(body,r)).toEqual(next);expect(body.positionMm).toEqual([500,1500,500]);
  reject(()=>prepareSpatialWorldEffectV1(next,r),"stale-revision");
 });
 it("stores only bounded reviewed emitter attenuation and releases on cancel/expiry",()=>{
  const p=spatial(emptySilence,quiet,null),active=prepareSpatialWorldEffectV1(emptySilence,p) as SilenceWorldEffectV1;
  expect(active).toMatchObject({activeUntilMs:5000,envelope:quiet.envelope});
  expect(Object.isFrozen(active.envelope?.halfExtentMm)).toBe(true);
  expect(advanceSpatialSilenceV1(active,tick(active,0))).toEqual(active);
  const later=advanceSpatialSilenceV1(active,tick(active,1000));expect(later.activeUntilMs).toBe(5000);
  const cancelled=cancelSpatialSilenceV1(later,cancel(later));expect(cancelled).toMatchObject({activeUntilMs:0,envelope:null});
  const expired=advanceSpatialSilenceV1(later,tick(later,5000));expect(expired).toMatchObject({activeUntilMs:0,envelope:null});
  reject(()=>prepareSpatialWorldEffectV1(active,spatial(active,quiet,null)),"already-active");
  reject(()=>cancelSpatialSilenceV1(cancelled,cancel(cancelled)),"no-active-effect");
 });
});
describe("dynamic actual fire/material field",()=>{
 it("uses genuine material engine for dynamic native entrants, exit, reentry, exact finite fuel and one reserved thread",()=>{
  const r=start(),first=prepareBurnZoneV1(zone,r);expect(first.field?.members).toEqual(["oak"]);expect(first.threadsOccupied).toBe(2);
  expect(first.materials.map(m=>[m.health,m.burnMs])).toEqual([[9000,5000],[9000,0]]);
  expect(prepareBurnZoneV1(zone,r)).toEqual(first);expect(zone.materials[0]!.burnMs).toBe(0);
  reject(()=>prepareBurnZoneV1(first,r),"stale-revision");
  const moved=advanceBurnZoneV1(first,regionTick(first,1000,[oak,reed]));
  expect(moved.materials.map(m=>[m.health,m.burnMs])).toEqual([[8000,4000],[9000,4000]]);
  expect(advanceBurnZoneV1(moved,regionTick(moved,1000,[oak,reed]))).toEqual(moved);
  const exited=advanceBurnZoneV1(moved,regionTick(moved,2000,[oak]));expect(exited.field?.members).toEqual(["oak"]);expect(exited.materials[1]!.burnMs).toBe(3000);
  const returned=advanceBurnZoneV1(exited,regionTick(exited,2500,[oak,reed]));expect(returned.materials[1]).toMatchObject({health:7500,burnMs:2500,sequence:2});
  const restored=restoreBurnZoneWorldSnapshotV1(JSON.parse(JSON.stringify(returned)) as BurnZoneWorldSnapshotV1);
  expect(Object.isFrozen(restored.field?.cast.caster.knownSpellIds)).toBe(true);
  const expired=advanceBurnZoneV1(restored,regionTick(restored,5000,[oak,reed]));expect(expired.field).toBeNull();expect(expired.threadsOccupied).toBe(1);
  expect(expired.materials.map(m=>[m.health,m.fuelMs,m.burnMs])).toEqual([[4000,0,0],[5000,1000,0]]);
  expect(advanceBurnZoneV1(expired,regionTick(expired,5000))).toEqual(expired);
  expect(advanceBurnZoneV1(expired,regionTick(expired,6000)).materials[1]!.health).toBe(5000);
 });
 it("releases only this field's reserved thread on explicit cancel/anchor loss without undoing applied burn",()=>{
  const first=prepareBurnZoneV1(zone,start()),otherDone={...first,threadsOccupied:1};
  const cancelled=cancelBurnZoneV1(otherDone,{...cancel(otherDone),fieldId:"zone-1"});expect(cancelled.field).toBeNull();expect(cancelled.threadsOccupied).toBe(0);
  expect(cancelled.materials).toEqual(first.materials);
  const elapsed=advanceBurnZoneV1(cancelled,regionTick(cancelled,1000));expect(elapsed.materials[0]).toMatchObject({health:8000,burnMs:4000});
  const anchorGone=advanceBurnZoneV1(first,regionTick(first,0,[oak],false));expect(anchorGone.field).toBeNull();expect(anchorGone.threadsOccupied).toBe(1);
  const filtered=prepareBurnZoneV1(zone,start(zone,[{...oak,visible:false},{...reed,positionMm:[4501,0,0]}]));expect(filtered.field?.members).toEqual([]);expect(filtered.materials).toEqual(zone.materials);
  const ineligible=prepareBurnZoneV1(zone,start(zone,[{...oak,eligible:false},reed]));expect(ineligible.field?.members).toEqual(["reed"]);
 });
});
describe("strict native plan and timed state rejection",()=>{
 it("rejects stale, hidden, out-of-range, noncollinear, backwards and unverified movement",()=>{
  const r=spatial(body,repulse,plan);
  const run=(s:unknown=body,p:unknown=r)=>prepareSpatialWorldEffectV1(s as SpatialWorldEffectV1,p as SpatialWorldEffectActivationV1);
  for(const invalid of [null,{...body,kind:"bad"},{...body,positionMm:[0,0]},{...body,positionMm:[0,0,Infinity]},{...body,bodyRevision:-1},{...body,anchored:1},{...body,lastDecisionId:"unexpected"}])reject(()=>run(invalid),"invalid-input");
  const hidden={...body};Object.defineProperty(hidden,"positionMm",{value:body.positionMm,enumerable:false});reject(()=>run(hidden),"invalid-input");
  const sparse=Array(3);sparse[0]=0;sparse[2]=0;reject(()=>run({...body,positionMm:sparse}),"invalid-input");
  const accessor={...plan};Object.defineProperty(accessor,"resultMm",{get(){throw Error("invoked");},enumerable:true});
  reject(()=>run(body,{...r,plan:accessor}),"invalid-input");
  for(const [patch,code] of [
   [{actorId:"other"},"identity-mismatch"],[{bodyId:"other"},"identity-mismatch"],[{worldRevision:1},"stale-revision"],[{expectedBodyRevision:1},"stale-revision"],[{resultingBodyRevision:5},"stale-revision"],
   [{originMm:[600,1500,500]},"identity-mismatch"],[{loadedPath:false},"target-ineligible"],[{collisionChecked:false},"target-ineligible"],[{occupancyClear:false},"target-ineligible"],
   [{intendedDeltaMm:[0,0,0]},"no-capacity"],[{intendedDeltaMm:[3001,0,0]},"no-capacity"],[{resultMm:[500,1500,500]},"no-capacity"],[{resultMm:[3501,1500,500]},"no-capacity"],
   [{resultMm:[1000,1600,500]},"identity-mismatch"],[{resultMm:[-500,1500,500]},"identity-mismatch"],[{resultMm:[1.5,1500,500]},"invalid-input"],
  ] as const)reject(()=>run(body,{...r,plan:{...plan,...patch}}),code);
  reject(()=>run({...body,anchored:true}),"target-ineligible");
  reject(()=>run(body,{...r,plan:null}),"invalid-input");
  reject(()=>run(body,{...r,profile:{...repulse,maxDisplacementMm:0}}),"invalid-input");
  reject(()=>run(body,{...r,contact:{...r.contact,visible:false}}),"target-ineligible");
  reject(()=>run(body,{...r,admission:{...r.admission,cancelled:true}}),"cancelled");
  reject(()=>run(body,{...r,atMs:1}),"stale-clock");
  reject(()=>run(body,{...r,profile:quiet}),"identity-mismatch");
  const next=prepareSpatialWorldEffectV1(body,r);const fresh=spatial(next,repulse,plan);
  reject(()=>run(next,{...fresh,sequence:1}),"stale-cast");reject(()=>run(next,{...fresh,decisionId:r.decisionId}),"stale-cast");
 });
 it("fails closed on malformed, ineffective or stale silence controls",()=>{
  const r=spatial(emptySilence,quiet,null);
  const change=(e:unknown)=>({...r,profile:{...quiet,envelope:e}});
  for(const e of [null,{...quiet.envelope,halfExtentMm:[0,1,1]},{...quiet.envelope,transmission:1.1},{...quiet.envelope,absorption:-1},{...quiet.envelope,lowPassHz:19},{...quiet.envelope,transmission:1,absorption:0,lowPassHz:20000}])reject(()=>prepareSpatialWorldEffectV1(emptySilence,change(e) as SpatialWorldEffectActivationV1),"invalid-input");
  const filter=prepareSpatialWorldEffectV1(emptySilence,change({...quiet.envelope,transmission:1,absorption:0,lowPassHz:1000}) as SpatialWorldEffectActivationV1) as SilenceWorldEffectV1;
  expect(filter.envelope?.lowPassHz).toBe(1000);
  const absorbed=prepareSpatialWorldEffectV1(emptySilence,change({...quiet.envelope,transmission:1,absorption:.1,lowPassHz:20000}) as SpatialWorldEffectActivationV1) as SilenceWorldEffectV1;
  expect(absorbed.envelope?.absorption).toBe(.1);
  reject(()=>prepareSpatialWorldEffectV1(emptySilence,{...r,plan}),"invalid-input");
  reject(()=>prepareSpatialWorldEffectV1(emptySilence,{...r,cast:{...r.cast,effect:{...r.cast.effect,seconds:.0001}}}),"invalid-input");
  const active=prepareSpatialWorldEffectV1(emptySilence,r) as SilenceWorldEffectV1;
  reject(()=>restoreSpatialWorldEffectV1({...active,activeUntilMs:0}),"invalid-input");
  reject(()=>restoreSpatialWorldEffectV1({...active,envelope:null}),"invalid-input");
  reject(()=>cancelSpatialSilenceV1(active,{...cancel(active),authorized:false}),"not-authorized");
  reject(()=>cancelSpatialSilenceV1(active,{...cancel(active),actorId:"other"}),"identity-mismatch");
  reject(()=>cancelSpatialSilenceV1(active,{...cancel(active),atMs:1}),"stale-clock");
  reject(()=>advanceSpatialSilenceV1(active,{...tick(active,1),expectedRevision:0}),"stale-revision");
 });
 it("handles dead native fuel and exact integer remaining milliseconds at late entry",()=>{
  const dead={...zone,materials:[{...material("oak"),health:0},material("reed")]};
  const started=prepareBurnZoneV1(dead,start(dead,[oak]));expect(started.materials[0]!.burnMs).toBe(0);
  const remaining=Array.from({length:4999},(_,i)=>i+1).find(i=>Math.floor(i/1000*1000)!==i);expect(remaining).toBeDefined();
  const later=advanceBurnZoneV1(started,regionTick(started,5000-remaining!,[oak,reed]));
  expect(later.materials[1]!.burnMs).toBe(remaining);
 });
 it("uses exact round-trip authored duration in silence and anchored burn",()=>{
  const exactSilence=prepareSpatialWorldEffectV1(emptySilence,{...receipt(emptySilence,quiet,"entity",1.001),profile:quiet,plan:null}) as SilenceWorldEffectV1;
  expect(exactSilence.activeUntilMs).toBe(1001);
  reject(()=>prepareSpatialWorldEffectV1(emptySilence,{...receipt(emptySilence,quiet,"entity",.0005),profile:quiet,plan:null}),"invalid-input");
  const exactZone=prepareBurnZoneV1(zone,{...start(),...receipt(zone,profile,"point",1.001)});
  expect(exactZone.field?.expiresAtMs).toBe(1001);expect(exactZone.materials[0]!.burnMs).toBe(1001);
  expect(restoreBurnZoneWorldSnapshotV1(JSON.parse(JSON.stringify(exactZone)) as BurnZoneWorldSnapshotV1)).toEqual(exactZone);
  reject(()=>prepareBurnZoneV1(zone,{...start(),...receipt(zone,profile,"point",.0005)}),"invalid-input");
 });
 it("validates current burn snapshot, field receipt, target list, profile and thread limits",()=>{
  const r=start(),first=prepareBurnZoneV1(zone,r),f=first.field!;
  const run=(s:unknown=zone,p:unknown=r)=>prepareBurnZoneV1(s as BurnZoneWorldSnapshotV1,p as BurnZoneActivationV1);
  for(const invalid of [null,{...zone,kind:"bad"},{...zone,threadCapacity:0},{...zone,threadsOccupied:3},{...zone,materialProfile:{...zone.materialProfile,quenchId:"heat"}},
   {...zone,materialProfile:{...zone.materialProfile,damagePerMs:0}},{...zone,materials:[...zone.materials].reverse()},{...zone,materials:[{...material("oak"),health:0,burnMs:1}]},
   {...zone,materials:[{...material("oak"),fuelMs:0,burnMs:1}]},{...zone,materials:[{...material("oak"),sequence:-1}]},{...zone,materials:Array(2)}])reject(()=>run(invalid),"invalid-input");
  reject(()=>run({...zone,materials:[{...material("oak"),atMs:1}]}),"stale-clock");
  const hiddenMaterial={...material("oak")};Object.defineProperty(hiddenMaterial,"health",{value:9000,enumerable:false});reject(()=>run({...zone,materials:[hiddenMaterial,...zone.materials.slice(1)]}),"invalid-input");
  for(const invalid of [{...f,radiusMm:0},{...f,expiresAtMs:0},{...f,expiresAtMs:5001},{...f,startedAtMs:1},{...f,fieldId:" "},{...f,members:["oak","oak"]},{...f,threadCost:0},
   {...f,cast:{...f.cast,cost:Infinity}},{...f,cast:{...f.cast,effect:{...f.cast.effect,seconds:3601}}}])reject(()=>restoreBurnZoneWorldSnapshotV1({...first,field:invalid}),"invalid-input");
  reject(()=>restoreBurnZoneWorldSnapshotV1({...first,field:{...f,members:["missing"]}}),"identity-mismatch");
  reject(()=>restoreBurnZoneWorldSnapshotV1({...first,threadsOccupied:0}),"no-capacity");
  reject(()=>restoreBurnZoneWorldSnapshotV1({...first,field:{...f,cast:{...f.cast,effect:{...f.cast.effect,unstable:true}}}}),"unsupported-cast");
  reject(()=>restoreBurnZoneWorldSnapshotV1({...first,field:{...f,cast:{...f.cast,caster:{...f.cast.caster,reserve:-1}}}}),"unsupported-cast");
  reject(()=>restoreBurnZoneWorldSnapshotV1({...first,field:{...f,cast:{...f.cast,effect:{...f.cast.effect,targetId:"other"}}}}),"identity-mismatch");
  reject(()=>restoreBurnZoneWorldSnapshotV1({...first,field:{...f,cast:{...f.cast,caster:{...f.cast.caster,revision:3}}}}),"stale-cast");
  for(const contacts of [[reed,oak],[oak,oak],[{...oak,positionMm:[0,0,Infinity]}],[{...oak,visible:1}],Array(1)])reject(()=>run(zone,{...r,contacts}),"invalid-input");
  reject(()=>run(zone,{...r,contacts:[{...oak,targetId:"unknown"}]}),"identity-mismatch");
  reject(()=>run(zone,{...r,profile:{...profile,radiusMm:0}}),"invalid-input");
  reject(()=>run(zone,{...r,profile:{...profile,threadCost:0}}),"invalid-input");
  reject(()=>run(zone,{...r,anchorEligible:false}),"target-ineligible");
  reject(()=>run(zone,{...r,contact:{...r.contact,eligible:false}}),"target-ineligible");
  reject(()=>run(zone,{...r,admission:{...admission,capabilityAllowed:false}}),"not-authorized");
  reject(()=>run({...zone,threadCapacity:3}),"identity-mismatch");
  reject(()=>run({...zone,threadsOccupied:2}),"no-capacity");
  reject(()=>run(first,start(first)),"already-active");
  reject(()=>run(zone,{...r,cast:{...r.cast,effect:{...r.cast.effect,seconds:.0001}}}),"invalid-input");
  reject(()=>advanceBurnZoneV1(first,{...regionTick(first,1),fieldId:"bad"}),"identity-mismatch");
  reject(()=>advanceBurnZoneV1(zone,{...regionTick(zone,1),fieldId:"bad"}),"identity-mismatch");
  reject(()=>advanceBurnZoneV1(zone,regionTick(zone,1,[oak])),"invalid-input");
  reject(()=>cancelBurnZoneV1(zone,{...cancel(zone),fieldId:"field"}),"no-active-effect");
  reject(()=>cancelBurnZoneV1(first,{...cancel(first),fieldId:"wrong"}),"identity-mismatch");
  const exhausted={...zone,materials:[{...material("oak"),sequence:Number.MAX_SAFE_INTEGER},material("reed")]};
  reject(()=>run(exhausted,start(exhausted)),"stale-cast");
 });
});
