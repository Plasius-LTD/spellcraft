import {advanceSpellMaterial,resolveSpellImpact,type SpellMaterialProfile,type SpellMaterialState} from "./material.js";
import type {SpellcraftCommitted} from "./execution.js";
import {check,data,id,integer,checkIds,checkInts,checkFlags,checkCaster,fence,worldEffectDurationMs,validateWorldEffectCastAuthority,type WorldEffectBaseV1,type WorldEffectCastAuthorityV1,type ProfileBase,type WorldEffectAdvanceV1,type WorldEffectCancelV1} from "./world-effects.js";
import {metaKeys,tickKeys,activationKeys,checkMeta,checkActivationFence,position,squared,difference,dense,cancellationFence,type PositionMmV1} from "./spatial-field-common.js";
const maxTargets=4096,maxRadius=1_000_000,maxDurationMs=3_600_000;
export interface BurnZoneProfileV1 extends ProfileBase {
 readonly radiusMm:number;
 readonly threadCost:number;
}
export interface BurnZoneContactV1 {
 readonly targetId:string;
 readonly positionMm:PositionMmV1;
 readonly visible:boolean;
 readonly eligible:boolean;
}
export interface ActiveBurnZoneV1 {
 readonly fieldId:string;
 readonly anchorMm:PositionMmV1;
 readonly radiusMm:number;
 readonly threadCost:number;
 readonly startedAtMs:number;
 readonly expiresAtMs:number;
 readonly members:readonly string[];
 /** Internal authoritative receipt; not a public replication payload. */
 readonly cast:SpellcraftCommitted;
}
export interface BurnZoneWorldSnapshotV1 extends WorldEffectBaseV1 {
 readonly kind:"burn-zone";
 readonly threadCapacity:number;
 readonly threadsOccupied:number;
 readonly materialProfile:SpellMaterialProfile;
 readonly materials:readonly SpellMaterialState[];
 readonly field:ActiveBurnZoneV1|null;
}
export interface BurnZoneActivationV1 extends WorldEffectAdvanceV1,WorldEffectCastAuthorityV1 {
 readonly sequence:number;
 readonly decisionId:string;
 readonly profile:BurnZoneProfileV1;
 readonly fieldId:string;
 readonly anchorMm:PositionMmV1;
 readonly anchorEligible:boolean;
 readonly contacts:readonly BurnZoneContactV1[];
}
export interface BurnZoneAdvanceV1 extends WorldEffectAdvanceV1 {
 readonly fieldId:string|null;
 readonly anchorEligible:boolean;
 readonly contacts:readonly BurnZoneContactV1[];
}
export interface BurnZoneCancelV1 extends WorldEffectCancelV1 {readonly fieldId:string}
function materialProfile(p:SpellMaterialProfile):SpellMaterialProfile {
 data(p,["heatId","quenchId","damagePerMs"]);checkIds([p.heatId,p.quenchId]);check(p.heatId!==p.quenchId);check(integer(p.damagePerMs,1,1_000_000));return Object.freeze({...p});
}
function copyMaterial(p:SpellMaterialProfile,m:SpellMaterialState,atMs:number):SpellMaterialState{
 data(m,["targetId","sequence","atMs","health","fuelMs","burnMs"]);check(id(m.targetId));checkInts([m.sequence,m.atMs,m.health,m.fuelMs,m.burnMs]);
 check(m.atMs===atMs,"stale-clock");check(m.burnMs<=m.fuelMs);check(m.burnMs<=maxDurationMs);check(m.health>0||m.burnMs===0);
 return advanceSpellMaterial(p,m,atMs);
}
function castReceipt(c:SpellcraftCommitted,s:BurnZoneWorldSnapshotV1):SpellcraftCommitted{
 data(c,["status","caster","effect","cost"]);check(c.status==="committed");checkCaster(c.caster);data(c.effect,["effectId","targetId","range","seconds","unstable"]);
 checkIds([c.effect.effectId,c.effect.targetId]);checkFlags([c.effect.unstable]);check(!c.effect.unstable,"unsupported-cast");check(c.caster.reserve>=0,"unsupported-cast");
 for(const [n,max] of [[c.effect.range,1e6],[c.effect.seconds,3600],[c.cost,10000]] as const)check(typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=max);
 check(c.effect.effectId===s.materialProfile.heatId&&c.effect.targetId===s.targetId&&c.caster.actorId===s.actorId,"identity-mismatch");
 check(c.caster.revision===s.lastCastRevision,"stale-cast");
 return Object.freeze({...c,caster:Object.freeze({...c.caster,knownSpellIds:Object.freeze([...c.caster.knownSpellIds])}),effect:Object.freeze({...c.effect})});
}
function checkedMembers(members:readonly string[],ids:ReadonlySet<string>):readonly string[]{
 dense(members,maxTargets);let prior="";
 for(const id of members){checkIds([id]);check(id>prior);check(ids.has(id),"identity-mismatch");prior=id;}
 return Object.freeze([...members]);
}
export function restoreBurnZoneWorldSnapshotV1(s:BurnZoneWorldSnapshotV1):BurnZoneWorldSnapshotV1{
 data(s,[...metaKeys,"threadCapacity","threadsOccupied","materialProfile","materials","field"]);check(s.kind==="burn-zone");checkMeta(s);
 check(integer(s.threadCapacity,1,20));check(integer(s.threadsOccupied,0,s.threadCapacity));
 const profile=materialProfile(s.materialProfile);dense(s.materials,maxTargets);let prior="";
 const materials=Object.freeze(s.materials.map(m=>{const copy=copyMaterial(profile,m,s.atMs);check(copy.targetId>prior);prior=copy.targetId;return copy;}));
 if(s.field===null)return Object.freeze({...s,materialProfile:profile,materials});
 const f=s.field;data(f,["fieldId","anchorMm","radiusMm","threadCost","startedAtMs","expiresAtMs","members","cast"]);
 check(id(f.fieldId));check(integer(f.radiusMm,1,maxRadius));check(integer(f.threadCost,1,s.threadCapacity));check(f.threadCost<=s.threadsOccupied,"no-capacity");
 checkInts([f.startedAtMs,f.expiresAtMs]);check(f.startedAtMs<=s.atMs);check(f.expiresAtMs>s.atMs);check(integer(f.expiresAtMs-f.startedAtMs,1,maxDurationMs));
 const members=checkedMembers(f.members,new Set(materials.map(m=>m.targetId)));
 const cast=castReceipt(f.cast,s);check(f.expiresAtMs-f.startedAtMs===worldEffectDurationMs(cast.effect.seconds));
 const field=Object.freeze({...f,anchorMm:position(f.anchorMm),members,cast});
 return Object.freeze({...s,materialProfile:profile,materials,field});
}
function contactsFor(s:BurnZoneWorldSnapshotV1,contacts:readonly BurnZoneContactV1[],anchor:PositionMmV1,radiusMm:number):readonly string[]{
 dense(contacts,maxTargets);const known=new Set(s.materials.map(m=>m.targetId));const members:string[]=[];let prior="";
 for(const c of contacts){
  data(c,["targetId","positionMm","visible","eligible"]);check(id(c.targetId));check(c.targetId>prior);prior=c.targetId;
  check(known.has(c.targetId),"identity-mismatch");checkFlags([c.visible,c.eligible]);const p=position(c.positionMm);
  if(c.visible&&c.eligible&&squared(difference(p,anchor))<=BigInt(radiusMm)*BigInt(radiusMm))members.push(c.targetId);
 }
 return Object.freeze(members);
}
function secondsFor(ms:number){
 const seconds=ms/1000;
 // Existing material impact rounds its finite duration down to integer ms.
 // Avoid losing one millisecond solely from binary floating representation.
 return Math.floor(seconds*1000)===ms?seconds:(ms+.25)/1000;
}
function enter(s:BurnZoneWorldSnapshotV1,f:ActiveBurnZoneV1,nextMembers:readonly string[]):BurnZoneWorldSnapshotV1{
 const old=new Set(f.members),entered=new Set(nextMembers.filter(id=>!old.has(id)));
 const materials=Object.freeze(s.materials.map(m=>{
  if(!entered.has(m.targetId))return m;
  check(integer(m.sequence+1),"stale-cast");
  const impact={...f.cast,effect:{...f.cast.effect,targetId:m.targetId,seconds:secondsFor(f.expiresAtMs-s.atMs)}};
  const result=resolveSpellImpact(s.materialProfile,m,{sequence:m.sequence+1,atMs:s.atMs,contact:"hit",cast:impact});
  check(result.outcome!=="invalid"&&result.outcome!=="stale");return result.state;
 }));
 return Object.freeze({...s,materials,field:Object.freeze({...f,members:nextMembers})});
}
/** Start a single anchored field from the actual committed cast. Native host
 * controls contact/eligibility and the real fixed anchor/geometry. Existing
 * material engine owns all fuel, health and burning arithmetic. */
export function prepareBurnZoneV1(snapshot:BurnZoneWorldSnapshotV1,request:BurnZoneActivationV1):BurnZoneWorldSnapshotV1{
 const s=restoreBurnZoneWorldSnapshotV1(snapshot);
 data(request,[...activationKeys,"fieldId","anchorMm","anchorEligible","contacts"]);checkActivationFence(s,request);
 data(request.profile,["spellId","effectId","radiusMm","threadCost"]);checkIds([request.profile.spellId,request.profile.effectId,request.fieldId]);
 check(integer(request.profile.radiusMm,1,maxRadius));check(integer(request.profile.threadCost,1,20));
 const p=request.profile,anchorMm=position(request.anchorMm);checkFlags([request.anchorEligible]);check(request.anchorEligible,"target-ineligible");
 validateWorldEffectCastAuthority(s,request,p,true);
 check(p.effectId===s.materialProfile.heatId,"identity-mismatch");check(s.field===null,"already-active");
 check(s.threadCapacity===request.cast.caster.concurrency,"identity-mismatch");check(s.threadsOccupied+p.threadCost<=s.threadCapacity,"no-capacity");
 const duration=worldEffectDurationMs(request.cast.effect.seconds);check(integer(s.atMs+duration));
 const shared={revision:request.resultingRevision,lastSequence:request.sequence,lastCastRevision:request.cast.caster.revision,lastDecisionId:request.decisionId};
 const active={...s,...shared,threadsOccupied:s.threadsOccupied+p.threadCost};
 const cast=castReceipt(request.cast,active);
 const field:ActiveBurnZoneV1={fieldId:request.fieldId,anchorMm,radiusMm:p.radiusMm,threadCost:p.threadCost,startedAtMs:s.atMs,expiresAtMs:s.atMs+duration,members:[],cast};
 return enter(active,field,contactsFor(s,request.contacts,anchorMm,p.radiusMm));
}
/** Advance actual autonomous material damage, then admit new native entrants
 * at this fixed simulation clock. Existing members or still-burning reentrants
 * do not refresh fire. Expiry/cancel releases only this field's thread(s). */
export function advanceBurnZoneV1(snapshot:BurnZoneWorldSnapshotV1,request:BurnZoneAdvanceV1):BurnZoneWorldSnapshotV1{
 const s=restoreBurnZoneWorldSnapshotV1(snapshot);data(request,[...tickKeys,"fieldId","anchorEligible","contacts"]);fence(s,request);checkFlags([request.anchorEligible]);
 if(s.field===null){
  check(request.fieldId===null,"identity-mismatch");check(!request.anchorEligible);dense(request.contacts,maxTargets);check(request.contacts.length===0);
  if(request.atMs===s.atMs)return s;
  return Object.freeze({...s,revision:request.resultingRevision,atMs:request.atMs,materials:Object.freeze(s.materials.map(m=>advanceSpellMaterial(s.materialProfile,m,request.atMs)))});
 }
 const f=s.field;check(request.fieldId===f.fieldId,"identity-mismatch");
 const members=contactsFor(s,request.contacts,f.anchorMm,f.radiusMm);
 if(request.anchorEligible&&request.atMs===s.atMs&&members.length===f.members.length&&members.every((id,i)=>id===f.members[i]))return s;
 const next=Object.freeze({...s,revision:request.resultingRevision,atMs:request.atMs,materials:Object.freeze(s.materials.map(m=>advanceSpellMaterial(s.materialProfile,m,request.atMs)))});
 if(!request.anchorEligible||request.atMs>=f.expiresAtMs)return Object.freeze({...next,field:null,threadsOccupied:s.threadsOccupied-f.threadCost});
 return enter(next,f,members);
}
export function cancelBurnZoneV1(snapshot:BurnZoneWorldSnapshotV1,request:BurnZoneCancelV1):BurnZoneWorldSnapshotV1{
 const s=restoreBurnZoneWorldSnapshotV1(snapshot);cancellationFence(s,request,["fieldId"]);
 check(s.field!==null,"no-active-effect");check(id(request.fieldId));check(request.fieldId===s.field.fieldId,"identity-mismatch");
 return Object.freeze({...s,revision:request.resultingRevision,field:null,threadsOccupied:s.threadsOccupied-s.field.threadCost});
}
