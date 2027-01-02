import {check,data,checkIds,checkInts,checkFlags,integer,fence,validateWorldEffectCastAuthority,worldEffectDurationMs,
 type WorldEffectBaseV1,type WorldEffectCastAuthorityV1,type ProfileBase,type WorldEffectAdvanceV1,type WorldEffectCancelV1} from "./world-effects.js";
import {metaKeys,tickKeys,activationKeys,checkMeta,checkActivationFence,cancellationFence} from "./spatial-field-common.js";

/** Current authority-owned natural rest state is independent of a provisional
 * Cognitive wakefulness overlay. The effect cannot fabricate a memory,
 * force disclosure, override body incapacitation or grant social authority. */
export interface CognitiveWakefulnessSnapshotV1 extends WorldEffectBaseV1 {
 readonly kind:"wakefulness";
 readonly targetStateRevision:number;
 readonly naturalAwake:boolean;
 readonly awakeCapable:boolean;
 readonly activeUntilMs:number;
}
export interface CognitiveWakefulnessProfileV1 extends ProfileBase {
 readonly kind:"wakefulness";
}
export interface CognitiveWakefulnessActivationV1 extends WorldEffectAdvanceV1,WorldEffectCastAuthorityV1{
 readonly sequence:number;
 readonly decisionId:string;
 readonly profile:CognitiveWakefulnessProfileV1;
 /** Independent trusted current host consent and capability, not client input.
  * A sleeping target must have given explicit prior wake authorization. */
 readonly wakeAuthority:{readonly targetStateRevision:number;readonly authorized:boolean;readonly relation:"self"|"consenting"};
}
export interface CognitiveNaturalStateV1 extends WorldEffectAdvanceV1 {
 readonly targetId:string;
 readonly expectedTargetStateRevision:number;
 readonly resultingTargetStateRevision:number;
 readonly naturalAwake:boolean;
 readonly awakeCapable:boolean;
}
/** A native observation only remains admissible when ordinary host perception
 * and data rights both allow it. No secret/unknown information is manufactured. */
export interface CognitiveObservationContactV1 {
 readonly observerId:string;
 readonly worldRevision:number;
 readonly targetStateRevision:number;
 readonly atMs:number;
 readonly nativeVisible:boolean;
 readonly knowledgeAllowed:boolean;
}
export function restoreCognitiveWakefulnessV1(s:CognitiveWakefulnessSnapshotV1):CognitiveWakefulnessSnapshotV1{
 data(s,[...metaKeys,"targetStateRevision","naturalAwake","awakeCapable","activeUntilMs"]);
 checkMeta(s);check(s.kind==="wakefulness");
 checkInts([s.targetStateRevision,s.activeUntilMs]);checkFlags([s.naturalAwake,s.awakeCapable]);
 check(s.activeUntilMs===0||(s.activeUntilMs>s.atMs&&s.lastSequence>0));
 check(s.awakeCapable||s.activeUntilMs===0);
 return Object.freeze({...s});
}
/** Non-spending pure preparation of a genuine host-committed learned cast.
 * Host CAS stores the actor cost and rest/effect state together. */
export function prepareCognitiveWakefulnessV1(snapshot:CognitiveWakefulnessSnapshotV1,event:CognitiveWakefulnessActivationV1):CognitiveWakefulnessSnapshotV1{
 const s=restoreCognitiveWakefulnessV1(snapshot);
 data(event,[...activationKeys,"wakeAuthority"]);checkActivationFence(s,event);
 data(event.profile,["kind","spellId","effectId"]);
 checkIds([event.profile.spellId,event.profile.effectId]);
 check(event.profile.kind==="wakefulness");
 data(event.wakeAuthority,["targetStateRevision","authorized","relation"]);
 checkInts([event.wakeAuthority.targetStateRevision]);checkFlags([event.wakeAuthority.authorized]);
 check(event.wakeAuthority.relation==="self"||event.wakeAuthority.relation==="consenting");
 check(event.wakeAuthority.targetStateRevision===s.targetStateRevision,"stale-revision");
 check(event.wakeAuthority.authorized,"not-authorized");
 check((event.wakeAuthority.relation==="self")===(s.actorId===s.targetId),"identity-mismatch");
 validateWorldEffectCastAuthority(s,event,event.profile,true);
 check(s.awakeCapable,"target-ineligible");
 check(s.activeUntilMs===0,"already-active");
 check(!s.naturalAwake,"no-capacity");
 const until=s.atMs+worldEffectDurationMs(event.cast.effect.seconds);check(integer(until));
 return Object.freeze({...s,revision:event.resultingRevision,lastSequence:event.sequence,lastCastRevision:event.cast.caster.revision,lastDecisionId:event.decisionId,activeUntilMs:until});
}
/** Advance the trusted simulation clock or an independently changed natural
 * rest state. Natural wake/sleep is never rewritten by the spell; becoming
 * incapable removes the overlay without refunding an already committed cost. */
export function advanceCognitiveWakefulnessV1(snapshot:CognitiveWakefulnessSnapshotV1,event:CognitiveNaturalStateV1):CognitiveWakefulnessSnapshotV1{
 const s=restoreCognitiveWakefulnessV1(snapshot);
 data(event,[...tickKeys,"targetId","expectedTargetStateRevision","resultingTargetStateRevision","naturalAwake","awakeCapable"]);
 fence(s,event);checkIds([event.targetId]);check(event.targetId===s.targetId,"identity-mismatch");
 checkInts([event.expectedTargetStateRevision,event.resultingTargetStateRevision]);
 check(event.expectedTargetStateRevision===s.targetStateRevision,"stale-revision");
 checkFlags([event.naturalAwake,event.awakeCapable]);
 const changed=event.naturalAwake!==s.naturalAwake||event.awakeCapable!==s.awakeCapable;
 check(event.resultingTargetStateRevision===s.targetStateRevision+Number(changed),"stale-revision");
 if(!changed&&event.atMs===s.atMs)return s;
 return Object.freeze({...s,revision:event.resultingRevision,atMs:event.atMs,targetStateRevision:event.resultingTargetStateRevision,
  naturalAwake:event.naturalAwake,awakeCapable:event.awakeCapable,activeUntilMs:event.awakeCapable&&s.activeUntilMs>event.atMs?s.activeUntilMs:0});
}
export function cancelCognitiveWakefulnessV1(snapshot:CognitiveWakefulnessSnapshotV1,event:WorldEffectCancelV1):CognitiveWakefulnessSnapshotV1{
 const s=restoreCognitiveWakefulnessV1(snapshot);
 cancellationFence(s,event);check(s.activeUntilMs!==0,"no-active-effect");
 return Object.freeze({...s,revision:event.resultingRevision,activeUntilMs:0});
}
/** Derived current wakefulness may be consumed by ordinary world actor ports. */
export function cognitiveAwakeV1(snapshot:CognitiveWakefulnessSnapshotV1):boolean{
 const s=restoreCognitiveWakefulnessV1(snapshot);
 return s.awakeCapable&&(s.naturalAwake||s.activeUntilMs>s.atMs);
}
/** Guard actual host observations at the exact current actor/aggregate clock.
 * This does not create an observed event or bypass ordinary disclosure rights. */
export function canObserveWithCognitiveWakefulnessV1(snapshot:CognitiveWakefulnessSnapshotV1,contact:CognitiveObservationContactV1):boolean{
 const s=restoreCognitiveWakefulnessV1(snapshot);
 data(contact,["observerId","worldRevision","targetStateRevision","atMs","nativeVisible","knowledgeAllowed"]);
 checkIds([contact.observerId]);checkInts([contact.worldRevision,contact.targetStateRevision,contact.atMs]);checkFlags([contact.nativeVisible,contact.knowledgeAllowed]);
 check(contact.observerId===s.targetId,"identity-mismatch");
 check(contact.worldRevision===s.revision&&contact.targetStateRevision===s.targetStateRevision,"stale-revision");
 check(contact.atMs===s.atMs,"stale-clock");
 return cognitiveAwakeV1(s)&&contact.nativeVisible&&contact.knowledgeAllowed;
}
