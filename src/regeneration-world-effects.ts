import {check,data,checkIds,checkInts,checkFlags,integer,fence,validateWorldEffectCastAuthority,worldEffectDurationMs,
 type WorldEffectBaseV1,type WorldEffectCastAuthorityV1,type ProfileBase,type WorldEffectAdvanceV1,type WorldEffectCancelV1} from "./world-effects.js";
import {metaKeys,tickKeys,activationKeys,checkMeta,checkActivationFence,cancellationFence} from "./spatial-field-common.js";

/** Finite sustained living-target restoration: no source generation, health
 * authority, injury solver, resurrection, implicit rate or spell registration. */
export interface RegenerationActiveV1 {
 readonly untilMs:number;
 readonly unitsPerMs:number;
 readonly threadCost:number;
}
export interface RegenerationWorldSnapshotV1 extends WorldEffectBaseV1 {
 readonly kind:"regeneration";
 readonly healthRevision:number;
 readonly health:number;
 readonly maximumHealth:number;
 readonly alive:boolean;
 readonly sourceUnits:number;
 readonly transferredUnits:number;
 readonly threadCapacity:number;
 readonly threadsOccupied:number;
 readonly active:RegenerationActiveV1|null;
}
export interface RegenerationProfileV1 extends ProfileBase {
 readonly kind:"regeneration";
 /** Approved finite host profile, never a default canonical price/scale. */
 readonly unitsPerMs:number;
 readonly threadCost:number;
}
export interface RegenerationActivationV1 extends WorldEffectAdvanceV1,WorldEffectCastAuthorityV1 {
 readonly sequence:number;
 readonly decisionId:string;
 readonly profile:RegenerationProfileV1;
 readonly expectedHealthRevision:number;
}
/** Independently admitted authoritative external health change at the already
 * advanced clock; never a client claim or permission to generate damage. */
export interface RegenerationHealthReceiptV1 extends WorldEffectAdvanceV1 {
 readonly targetId:string;
 readonly expectedHealthRevision:number;
 readonly resultingHealthRevision:number;
 readonly beforeHealth:number;
 readonly afterHealth:number;
 readonly verified:boolean;
}
const maximumUnits=1_000_000_000,maximumRate=1_000_000,maximumThreads=20,maximumDurationMs=3_600_000;
const activeKeys=["untilMs","unitsPerMs","threadCost"] as const;
export function restoreRegenerationWorldV1(s:RegenerationWorldSnapshotV1):RegenerationWorldSnapshotV1{
 data(s,[...metaKeys,"healthRevision","health","maximumHealth","alive","sourceUnits","transferredUnits","threadCapacity","threadsOccupied","active"]);
 checkMeta(s);check(s.kind==="regeneration");checkInts([s.healthRevision]);
 checkInts([s.health,s.maximumHealth,s.sourceUnits,s.transferredUnits],0,maximumUnits);
 check(s.maximumHealth>0&&s.health<=s.maximumHealth);check(s.sourceUnits+s.transferredUnits<=maximumUnits);
 checkFlags([s.alive]);check(s.alive===(s.health>0));
 check(integer(s.threadCapacity,1,maximumThreads));check(integer(s.threadsOccupied,0,s.threadCapacity));
 let active:RegenerationActiveV1|null=null;
 if(s.active!==null){
  data(s.active,activeKeys);check(integer(s.active.untilMs,s.atMs+1));check(s.active.untilMs-s.atMs<=maximumDurationMs);
  check(integer(s.active.unitsPerMs,1,maximumRate));check(integer(s.active.threadCost,1,s.threadCapacity));
  check(s.threadsOccupied>=s.active.threadCost);check(s.alive&&s.sourceUnits>0&&s.lastSequence>0);
  active=Object.freeze({...s.active});
 }
 return Object.freeze({...s,active});
}
/** Commit no immediate healing; reserve exact independently authored threads
 * and an elapsed-time window. Actor cost and aggregate remain one host CAS. */
export function prepareRegenerationWorldV1(snapshot:RegenerationWorldSnapshotV1,event:RegenerationActivationV1):RegenerationWorldSnapshotV1{
 const s=restoreRegenerationWorldV1(snapshot);
 data(event,[...activationKeys,"expectedHealthRevision"]);checkActivationFence(s,event);
 data(event.profile,["kind","spellId","effectId","unitsPerMs","threadCost"]);
 checkIds([event.profile.spellId,event.profile.effectId]);check(event.profile.kind==="regeneration");
 check(integer(event.profile.unitsPerMs,1,maximumRate));check(integer(event.profile.threadCost,1,maximumThreads));
 checkInts([event.expectedHealthRevision]);check(event.expectedHealthRevision===s.healthRevision,"stale-revision");
 validateWorldEffectCastAuthority(s,event,event.profile,true);
 check(s.alive,"target-ineligible");check(s.active===null,"already-active");
 check(s.sourceUnits>0&&s.health<s.maximumHealth,"no-capacity");
 check(s.threadCapacity===event.before.concurrency,"identity-mismatch");
 check(s.threadsOccupied+event.profile.threadCost<=s.threadCapacity,"no-capacity");
 const untilMs=s.atMs+worldEffectDurationMs(event.cast.effect.seconds);check(integer(untilMs));
 return Object.freeze({...s,revision:event.resultingRevision,lastSequence:event.sequence,lastCastRevision:event.cast.caster.revision,lastDecisionId:event.decisionId,
  threadsOccupied:s.threadsOccupied+event.profile.threadCost,active:Object.freeze({untilMs,unitsPerMs:event.profile.unitsPerMs,threadCost:event.profile.threadCost})});
}
function release(s:RegenerationWorldSnapshotV1,active:RegenerationActiveV1):RegenerationWorldSnapshotV1{
 return Object.freeze({...s,active:null,threadsOccupied:s.threadsOccupied-active.threadCost});
}
/** Settle only elapsed time from the current real health. Full health spends
 * nothing; a subsequent independently admitted injury may be treated only in
 * subsequent time. Exhaustion, expiry and death release just owned threads. */
export function advanceRegenerationWorldV1(snapshot:RegenerationWorldSnapshotV1,event:WorldEffectAdvanceV1):RegenerationWorldSnapshotV1{
 const s=restoreRegenerationWorldV1(snapshot);data(event,tickKeys);fence(s,event);
 if(event.atMs===s.atMs)return s;
 const active=s.active,next={...s,revision:event.resultingRevision,atMs:event.atMs};
 if(active===null)return Object.freeze(next);
 const elapsed=Math.min(event.atMs,active.untilMs)-s.atMs;
 // Cap before multiplication to avoid unbounded integer arithmetic.
 const limit=Math.min(s.sourceUnits,s.maximumHealth-s.health);
 const boundedElapsed=Math.min(elapsed,Math.ceil(limit/active.unitsPerMs));
 const amount=Math.min(limit,boundedElapsed*active.unitsPerMs);
 const healthRevision=s.healthRevision+Number(amount>0);check(integer(healthRevision));
 const settled=Object.freeze({...next,health:s.health+amount,healthRevision,sourceUnits:s.sourceUnits-amount,transferredUnits:s.transferredUnits+amount});
 return event.atMs>=active.untilMs||settled.sourceUnits===0?release(settled,active):settled;
}
/** Apply a verified external actual health transition only at the current
 * simulation clock. Host must advance first; no retroactive healing or
 * resurrection. External health arithmetic does not use spell source stock. */
export function applyRegenerationHealthReceiptV1(snapshot:RegenerationWorldSnapshotV1,event:RegenerationHealthReceiptV1):RegenerationWorldSnapshotV1{
 const s=restoreRegenerationWorldV1(snapshot);
 data(event,[...tickKeys,"targetId","expectedHealthRevision","resultingHealthRevision","beforeHealth","afterHealth","verified"]);
 fence(s,event);check(event.atMs===s.atMs,"stale-clock");
 checkIds([event.targetId]);check(event.targetId===s.targetId,"identity-mismatch");
 checkInts([event.expectedHealthRevision,event.resultingHealthRevision]);
 check(event.expectedHealthRevision===s.healthRevision&&event.resultingHealthRevision===s.healthRevision+1,"stale-revision");
 checkInts([event.beforeHealth,event.afterHealth],0,s.maximumHealth);checkFlags([event.verified]);check(event.verified,"not-authorized");
 check(event.beforeHealth===s.health,"stale-revision");check(s.alive&&event.afterHealth!==s.health,"target-ineligible");
 const next=Object.freeze({...s,revision:event.resultingRevision,healthRevision:event.resultingHealthRevision,health:event.afterHealth,alive:event.afterHealth>0});
 return !next.alive&&next.active!==null?release(next,next.active):next;
}
export function cancelRegenerationWorldV1(snapshot:RegenerationWorldSnapshotV1,event:WorldEffectCancelV1):RegenerationWorldSnapshotV1{
 const s=restoreRegenerationWorldV1(snapshot);cancellationFence(s,event);check(s.active!==null,"no-active-effect");
 return release(Object.freeze({...s,revision:event.resultingRevision}),s.active);
}
