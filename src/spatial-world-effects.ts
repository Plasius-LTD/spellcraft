import {check,data,id,integer,checkIds,checkInts,checkFlags,fence,validateWorldEffectCastAuthority,type WorldEffectBaseV1,type WorldEffectCastAuthorityV1,type ProfileBase,type WorldEffectAdvanceV1,type WorldEffectCancelV1} from "./world-effects.js";
import {metaKeys,tickKeys,activationKeys,checkMeta,checkActivationFence,position,squared,difference,samePosition,exactKind,cancellationFence,type PositionMmV1} from "./spatial-field-common.js";
const maxDistanceMm=1_000_000,maxDurationMs=3_600_000;
export interface RepulsionWorldEffectV1 extends WorldEffectBaseV1 {
 readonly kind:"repulsion";
 readonly bodyRevision:number;
 readonly positionMm:PositionMmV1;
 readonly anchored:boolean;
}
export interface SilenceEnvelopeV1 {
 readonly halfExtentMm:PositionMmV1;
 readonly transmission:number;
 readonly absorption:number;
 readonly lowPassHz:number;
}
export interface SilenceWorldEffectV1 extends WorldEffectBaseV1 {
 readonly kind:"silence";
 readonly activeUntilMs:number;
 readonly envelope:SilenceEnvelopeV1|null;
}
export type SpatialWorldEffectV1=RepulsionWorldEffectV1|SilenceWorldEffectV1;
export type SpatialWorldEffectProfileV1=
 | (ProfileBase&{readonly kind:"repulsion";readonly maxDisplacementMm:number})
 | (ProfileBase&{readonly kind:"silence";readonly envelope:SilenceEnvelopeV1});
/** Native host-prepared swept path, independently fenced against actual body
 * pose, occupancy and loaded collision region. Predicate booleans are trusted
 * host evidence, not an authentication or substitute for a collision query. */
export interface SpatialMovePlanV1 {
 readonly schemaVersion:1;
 readonly actorId:string;
 readonly bodyId:string;
 readonly worldRevision:number;
 readonly expectedBodyRevision:number;
 readonly resultingBodyRevision:number;
 readonly originMm:PositionMmV1;
 readonly intendedDeltaMm:PositionMmV1;
 readonly resultMm:PositionMmV1;
 readonly loadedPath:boolean;
 readonly collisionChecked:boolean;
 readonly occupancyClear:boolean;
}
export interface SpatialWorldEffectActivationV1 extends WorldEffectAdvanceV1,WorldEffectCastAuthorityV1 {
 readonly sequence:number;
 readonly decisionId:string;
 readonly profile:SpatialWorldEffectProfileV1;
 readonly plan:SpatialMovePlanV1|null;
}
function envelope(e:SilenceEnvelopeV1):SilenceEnvelopeV1{
 data(e,["halfExtentMm","transmission","absorption","lowPassHz"]);
 const halfExtentMm=position(e.halfExtentMm,1,100_000);
 for(const n of [e.transmission,e.absorption])check(typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1);
 check(integer(e.lowPassHz,20,20_000));check(e.transmission<1||e.absorption>0||e.lowPassHz<20_000);
 return Object.freeze({...e,halfExtentMm});
}
/** Restore/validate a current, host-owned aggregate snapshot. */
export function restoreSpatialWorldEffectV1(s:SpatialWorldEffectV1):SpatialWorldEffectV1{
 const k=exactKind(s,["repulsion","silence"]);
 if(k==="repulsion")data(s,[...metaKeys,"bodyRevision","positionMm","anchored"]);
 else data(s,[...metaKeys,"activeUntilMs","envelope"]);
 checkMeta(s);
 if(s.kind==="repulsion"){
  check(integer(s.bodyRevision));checkFlags([s.anchored]);return Object.freeze({...s,positionMm:position(s.positionMm)});
 }
 check(integer(s.activeUntilMs));check(s.activeUntilMs===0||s.activeUntilMs>s.atMs);
 check((s.activeUntilMs===0)===(s.envelope===null));
 return Object.freeze({...s,envelope:s.envelope===null?null:envelope(s.envelope)});
}
function validateProfile(p:SpatialWorldEffectProfileV1){
 const k=exactKind(p,["repulsion","silence"]),keys=["kind","spellId","effectId"];
 if(k==="repulsion")data(p,[...keys,"maxDisplacementMm"]);else data(p,[...keys,"envelope"]);
 checkIds([p.spellId,p.effectId]);
 if(p.kind==="repulsion")check(integer(p.maxDisplacementMm,1,maxDistanceMm));else envelope(p.envelope);
}
function move(s:RepulsionWorldEffectV1,p:SpatialMovePlanV1|null,maxMm:number){
 data(p,["schemaVersion","actorId","bodyId","worldRevision","expectedBodyRevision","resultingBodyRevision","originMm","intendedDeltaMm","resultMm","loadedPath","collisionChecked","occupancyClear"]);
 check(p!==null);check(p.schemaVersion===1);checkIds([p.actorId,p.bodyId]);checkInts([p.worldRevision,p.expectedBodyRevision,p.resultingBodyRevision]);
 check(p.actorId===s.actorId&&p.bodyId===s.targetId,"identity-mismatch");
 check(p.worldRevision===s.revision&&p.expectedBodyRevision===s.bodyRevision&&p.resultingBodyRevision===s.bodyRevision+1,"stale-revision");
 const origin=position(p.originMm),intended=position(p.intendedDeltaMm,-maxDistanceMm,maxDistanceMm),result=position(p.resultMm);
 check(samePosition(origin,s.positionMm),"identity-mismatch");checkFlags([p.loadedPath,p.collisionChecked,p.occupancyClear]);
 check(!s.anchored&&p.loadedPath&&p.collisionChecked&&p.occupancyClear,"target-ineligible");
 const delta=difference(result,origin),wanted=squared(intended),actual=squared(delta);
 check(wanted>0n&&wanted<=BigInt(maxMm)*BigInt(maxMm),"no-capacity");check(actual>0n&&actual<=wanted,"no-capacity");
 // Exact integer collinearity and forward progress, without simulating a
 // force. The independently checked host swept path determines stop point.
 for(const [a,b] of [[0,1],[0,2],[1,2]] as const)check(BigInt(intended[a])*BigInt(delta[b])===BigInt(intended[b])*BigInt(delta[a]),"identity-mismatch");
 const dot=intended.reduce((total,n,i)=>total+BigInt(n)*BigInt(delta[i]!),0n);check(dot>0n,"identity-mismatch");
 return {positionMm:result,bodyRevision:p.resultingBodyRevision};
}
/** Prepare a finite movement or local emitter acoustic configuration; commit
 * through actual host CAS. Does not apply forces or perform sound propagation. */
export function prepareSpatialWorldEffectV1(snapshot:SpatialWorldEffectV1,request:SpatialWorldEffectActivationV1):SpatialWorldEffectV1{
 const s=restoreSpatialWorldEffectV1(snapshot);data(request,[...activationKeys,"plan"]);checkActivationFence(s,request);validateProfile(request.profile);
 validateWorldEffectCastAuthority(s,request,request.profile,s.kind===request.profile.kind);
 const shared={revision:request.resultingRevision,lastSequence:request.sequence,lastCastRevision:request.cast.caster.revision,lastDecisionId:request.decisionId};
 if(s.kind==="repulsion"){
  const p=request.profile;check(p.kind==="repulsion");return Object.freeze({...s,...shared,...move(s,request.plan,p.maxDisplacementMm)});
 }
 check(request.plan===null);check(s.activeUntilMs===0,"already-active");const p=request.profile;check(p.kind==="silence");
 const ms=request.cast.effect.seconds*1000;check(integer(ms,1,maxDurationMs));check(integer(s.atMs+ms));
 return Object.freeze({...s,...shared,activeUntilMs:s.atMs+ms,envelope:envelope(p.envelope)});
}
export function advanceSpatialSilenceV1(snapshot:SilenceWorldEffectV1,request:WorldEffectAdvanceV1):SilenceWorldEffectV1{
 const s=restoreSpatialWorldEffectV1(snapshot);check(s.kind==="silence");data(request,tickKeys);fence(s,request);
 if(request.atMs===s.atMs)return s;
 const active=s.activeUntilMs>request.atMs;
 return Object.freeze({...s,revision:request.resultingRevision,atMs:request.atMs,activeUntilMs:active?s.activeUntilMs:0,envelope:active?s.envelope:null});
}
export function cancelSpatialSilenceV1(snapshot:SilenceWorldEffectV1,request:WorldEffectCancelV1):SilenceWorldEffectV1{
 const s=restoreSpatialWorldEffectV1(snapshot);check(s.kind==="silence");cancellationFence(s,request);
 check(s.activeUntilMs!==0,"no-active-effect");return Object.freeze({...s,revision:request.resultingRevision,activeUntilMs:0,envelope:null});
}
