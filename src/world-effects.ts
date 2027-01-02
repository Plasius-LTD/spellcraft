import type { SpellcraftAdmission, SpellcraftCaster, SpellcraftCommitted } from "./execution.js";

/** An aggregate, host-owned resource and current target snapshot. Its revision
 * covers both; the host must compare and swap it with the actor and decision
 * journal, never overwrite a separately updated stock/body from this result. */
export interface WorldEffectBaseV1 {
 readonly schemaVersion:1;
 readonly actorId:string;
 readonly targetId:string;
 readonly revision:number;
 readonly atMs:number;
 readonly lastSequence:number;
 readonly lastCastRevision:number;
 readonly lastDecisionId:string|null;
}
export interface VitalityWorldEffectV1 extends WorldEffectBaseV1 {
 readonly kind:"vitality";
 readonly sourceUnits:number;
 readonly health:number;
 readonly maximumHealth:number;
 readonly alive:boolean;
}
export interface AnchorWorldEffectV1 extends WorldEffectBaseV1 {
 readonly kind:"anchor";
 /** Absolute simulation millisecond; zero means no active anchor. */
 readonly activeUntilMs:number;
}
export interface IlluminationWorldEffectV1 extends WorldEffectBaseV1 {
 readonly kind:"illumination";
 readonly sourceUnits:number;
 /** Cumulative finite energy admitted to the emitter, not a measure of radiance. */
 readonly emittedUnits:number;
 readonly activeUntilMs:number;
}
export type WorldEffectSnapshotV1=VitalityWorldEffectV1|AnchorWorldEffectV1|IlluminationWorldEffectV1;
export interface ProfileBase { readonly spellId:string; readonly effectId:string }
export type WorldEffectProfileV1=
 | (ProfileBase&{readonly kind:"vitality";readonly maxUnits:number})
 | (ProfileBase&{readonly kind:"anchor"})
 | (ProfileBase&{readonly kind:"illumination";readonly energyUnits:number});
/** Independently checked current contact and target eligibility at the same
 * aggregate revision. Game/physics hosts own visibility, body identity,
 * consent/relationship, world geometry and resource rights. */
export interface WorldEffectContactV1 {
 readonly actorId:string;
 readonly targetId:string;
 readonly worldRevision:number;
 readonly atMs:number;
 readonly distance:number;
 readonly visible:boolean;
 readonly eligible:boolean;
}
export interface WorldEffectActivationV1 {
 readonly schemaVersion:1;
 readonly expectedRevision:number;
 readonly resultingRevision:number;
 readonly sequence:number;
 readonly atMs:number;
 readonly decisionId:string;
 readonly profile:WorldEffectProfileV1;
 /** The host independently reads the current actor and a genuine engine commit.
  * These are trusted host inputs, not authentication of client-shaped objects. */
 readonly before:SpellcraftCaster;
 readonly cast:SpellcraftCommitted;
 readonly admission:SpellcraftAdmission;
 readonly contact:WorldEffectContactV1;
}
export interface WorldEffectAdvanceV1 {
 readonly schemaVersion:1;
 readonly expectedRevision:number;
 readonly resultingRevision:number;
 readonly atMs:number;
}
export interface WorldEffectCancelV1 extends WorldEffectAdvanceV1 {
 readonly actorId:string;
 readonly targetId:string;
 readonly authorized:boolean;
}
export type WorldEffectErrorCode="invalid-input"|"stale-revision"|"stale-clock"|"stale-cast"|"identity-mismatch"|"not-authorized"|"cancelled"|"target-ineligible"|"unsupported-cast"|"no-capacity"|"already-active"|"no-active-effect";
export class WorldEffectError extends Error {
 constructor(public readonly code:WorldEffectErrorCode){super("World effect preparation rejected: "+code);this.name="WorldEffectError";}
}
const maxUnits=1_000_000_000,maxDurationMs=3_600_000;
const baseKeys=["schemaVersion","actorId","targetId","revision","atMs","lastSequence","lastCastRevision","lastDecisionId","kind"] as const;
const tickKeys=["schemaVersion","expectedRevision","resultingRevision","atMs"] as const;
function fail(code:WorldEffectErrorCode):never {throw new WorldEffectError(code);}
export function check(value:unknown,code:WorldEffectErrorCode="invalid-input"):asserts value {if(!value)fail(code);}
export function data(value:unknown,keys:readonly string[]):void {
 check(value!==null&&typeof value==="object"&&!Array.isArray(value));
 check([Object.prototype,null].includes(Object.getPrototypeOf(value)));
 check(Reflect.ownKeys(value).length===keys.length);
 for(const k of keys){
  const d=Object.getOwnPropertyDescriptor(value,k);
  check(d!==undefined&&d.enumerable===true&&Object.hasOwn(d,"value"));
 }
}
function kind(value:unknown):WorldEffectSnapshotV1["kind"] {
 check(value!==null&&typeof value==="object");
 const descriptor=Object.getOwnPropertyDescriptor(value,"kind");
 check(descriptor!==undefined&&descriptor.enumerable===true&&Object.hasOwn(descriptor,"value"));
 const k:unknown=descriptor.value;
 check(k==="vitality"||k==="anchor"||k==="illumination");return k;
}
export function id(value:unknown){return typeof value==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(value);}
export function integer(value:unknown,min=0,max=Number.MAX_SAFE_INTEGER):value is number {
 return typeof value==="number"&&Number.isSafeInteger(value)&&value>=min&&value<=max;
}
function finite(value:unknown,min:number,max:number):value is number{
 return typeof value==="number"&&Number.isFinite(value)&&value>=min&&value<=max;
}
export function checkIds(values:readonly unknown[]){for(const value of values)check(id(value));}
export function checkInts(values:readonly unknown[],min=0,max=Number.MAX_SAFE_INTEGER){for(const value of values)check(integer(value,min,max));}
export function checkFlags(values:readonly unknown[]){for(const value of values)check(typeof value==="boolean");}
function copySnapshot(s:WorldEffectSnapshotV1):WorldEffectSnapshotV1 {
 const k=kind(s);
 if(k==="vitality"){
  data(s,[...baseKeys,"sourceUnits","health","maximumHealth","alive"]);
 }else if(k==="anchor"){
  data(s,[...baseKeys,"activeUntilMs"]);
 }else data(s,[...baseKeys,"sourceUnits","emittedUnits","activeUntilMs"]);
 check(s.schemaVersion===1);checkIds([s.actorId,s.targetId]);
 checkInts([s.revision,s.atMs,s.lastSequence,s.lastCastRevision]);
 if(s.lastDecisionId!==null)check(id(s.lastDecisionId));
 check((s.lastSequence===0)===(s.lastDecisionId===null));
 check((s.lastSequence===0)===(s.lastCastRevision===0));
 if(s.kind==="vitality"){
  checkInts([s.sourceUnits,s.health,s.maximumHealth],0,maxUnits);
  check(s.maximumHealth>0);check(s.health<=s.maximumHealth);
  checkFlags([s.alive]);check(s.alive===(s.health>0));
 }else{
  check(integer(s.activeUntilMs));
  check(s.activeUntilMs===0||s.activeUntilMs>s.atMs);
  if(s.kind==="illumination")checkInts([s.sourceUnits,s.emittedUnits],0,maxUnits);
 }
 return Object.freeze({...s});
}
function checkProfile(p:WorldEffectProfileV1){
 const k=kind(p),keys=["kind","spellId","effectId"];
 if(k==="vitality")data(p,[...keys,"maxUnits"]);
 else if(k==="illumination")data(p,[...keys,"energyUnits"]);
 else data(p,keys);
 checkIds([p.spellId,p.effectId]);
 if(p.kind==="vitality")check(integer(p.maxUnits,1,maxUnits));
 if(p.kind==="illumination")check(integer(p.energyUnits,1,maxUnits));
}
function checkKnown(a:readonly string[]){
 check(Array.isArray(a));check(Object.getPrototypeOf(a)===Array.prototype);
 check(a.length<=65536);check(Reflect.ownKeys(a).length===a.length+1);
 for(let i=0;i<a.length;i++){
  const d=Object.getOwnPropertyDescriptor(a,i);
  check(d!==undefined&&d.enumerable===true&&Object.hasOwn(d,"value"));check(id(d.value));
 }
 check(new Set(a).size===a.length);
}
export function checkCaster(c:SpellcraftCaster){
 data(c,["actorId","revision","focusEpoch","reserve","chaos","mastery","memory","power","concurrency","knownSpellIds"]);
 check(id(c.actorId));checkInts([c.revision,c.focusEpoch]);checkInts([c.memory,c.power,c.concurrency],1,20);
 check(integer(c.mastery,0,10000));check(finite(c.reserve,-1e6,1e6));check(finite(c.chaos,0,10000));checkKnown(c.knownSpellIds);
}
export function fence(s:WorldEffectBaseV1,r:WorldEffectAdvanceV1){
 check(r.schemaVersion===1);checkInts([r.expectedRevision,r.resultingRevision,r.atMs]);
 check(r.expectedRevision===s.revision,"stale-revision");
 check(r.resultingRevision===s.revision+1,"stale-revision");
 check(r.atMs>=s.atMs,"stale-clock");
}
function checkActivation(s:WorldEffectSnapshotV1,r:WorldEffectActivationV1){
 data(r,[...tickKeys,"sequence","decisionId","profile","before","cast","admission","contact"]);fence(s,r);
 check(r.atMs===s.atMs,"stale-clock");
 check(integer(r.sequence,1));check(id(r.decisionId));
 check(r.sequence>s.lastSequence,"stale-cast");check(r.decisionId!==s.lastDecisionId,"stale-cast");
 checkProfile(r.profile);
 validateWorldEffectCastAuthority(s,r,r.profile,s.kind===r.profile.kind);
}
export type WorldEffectCastAuthorityV1=Pick<WorldEffectActivationV1,"before"|"cast"|"admission"|"contact">;
/** Internal common trusted-host receipt validation; root exports remain explicit. */
export function validateWorldEffectCastAuthority(s:WorldEffectBaseV1,r:WorldEffectCastAuthorityV1,profile:ProfileBase,kindMatches:boolean){ data(r.admission,["featureFlagEnabled","capabilityAllowed","cancelled"]);checkFlags([r.admission.featureFlagEnabled,r.admission.capabilityAllowed,r.admission.cancelled]);
 check(r.admission.featureFlagEnabled&&r.admission.capabilityAllowed,"not-authorized");check(!r.admission.cancelled,"cancelled");
 data(r.contact,["actorId","targetId","worldRevision","atMs","distance","visible","eligible"]);
 checkIds([r.contact.actorId,r.contact.targetId]);checkInts([r.contact.worldRevision,r.contact.atMs]);check(finite(r.contact.distance,0,1e6));checkFlags([r.contact.visible,r.contact.eligible]);
 check(r.contact.actorId===s.actorId&&r.contact.targetId===s.targetId,"identity-mismatch");
 check(r.contact.worldRevision===s.revision,"stale-revision");check(r.contact.atMs===s.atMs,"stale-clock");
 check(r.contact.visible&&r.contact.eligible,"target-ineligible");
 checkCaster(r.before);
 data(r.cast,["status","caster","effect","cost"]);check(r.cast.status==="committed");
 checkCaster(r.cast.caster);data(r.cast.effect,["effectId","targetId","range","seconds","unstable"]);
 const {caster:after,effect,cost}=r.cast,before=r.before;
 checkIds([effect.effectId,effect.targetId]);check(finite(effect.range,0,1e6));check(finite(effect.seconds,0,3600));checkFlags([effect.unstable]);check(finite(cost,0,10000));
 check(before.actorId===s.actorId&&after.actorId===s.actorId&&effect.targetId===s.targetId&&effect.effectId===profile.effectId&&kindMatches,"identity-mismatch");
 check(before.revision>=s.lastCastRevision&&after.revision===before.revision+1,"stale-cast");
 check(before.knownSpellIds.includes(profile.spellId)&&after.knownSpellIds.includes(profile.spellId),"not-authorized");
 const known=new Set(before.knownSpellIds);
 check(after.knownSpellIds.length===known.size&&after.knownSpellIds.every(id=>known.has(id)),"stale-cast");
 check(after.focusEpoch===before.focusEpoch&&after.memory===before.memory&&after.power===before.power&&after.concurrency===before.concurrency&&after.mastery>=before.mastery,"stale-cast");
 check(!effect.unstable&&after.reserve>=0&&before.reserve>=0&&after.chaos===before.chaos,"unsupported-cast");
 // Compare subtraction in the same order used by the engine, preserving fractional costs.
 check(after.reserve===before.reserve-cost,"unsupported-cast");
 check(r.contact.distance<=effect.range,"target-ineligible");
}
/** Internal exact decimal-millisecond duration conversion. Round-trip
 * equality normalizes multiplication representation error (e.g. 1.001s),
 * without admitting a representable sub-millisecond duration. */
export function worldEffectDurationMs(seconds:number):number {
 const ms=Math.round(seconds*1000);
 check(integer(ms,1,maxDurationMs));check(ms/1000===seconds);return ms;
}
function until(s:WorldEffectSnapshotV1,r:WorldEffectActivationV1){
 const ms=worldEffectDurationMs(r.cast.effect.seconds);
 check(integer(s.atMs+ms));return s.atMs+ms;
}
/** Prepare a pure, immutable candidate. Actor debit and world/resource commit
 * remain a single host CAS with durable decision receipt; do not write actor
 * state if this reducer rejects or host CAS fails. No new spell is registered. */
export function prepareWorldEffectV1(snapshot:WorldEffectSnapshotV1,request:WorldEffectActivationV1):WorldEffectSnapshotV1 {
 const s=copySnapshot(snapshot);checkActivation(s,request);
 const shared={revision:request.resultingRevision,lastSequence:request.sequence,lastCastRevision:request.cast.caster.revision,lastDecisionId:request.decisionId};
 if(s.kind==="vitality"){
  const p=request.profile;check(p.kind==="vitality");
  check(s.alive,"target-ineligible");const amount=Math.min(s.sourceUnits,s.maximumHealth-s.health,p.maxUnits);
  check(amount>0,"no-capacity");return Object.freeze({...s,...shared,sourceUnits:s.sourceUnits-amount,health:s.health+amount});
 }
 check(s.activeUntilMs===0,"already-active");
 const activeUntilMs=until(s,request);
 if(s.kind==="anchor")return Object.freeze({...s,...shared,activeUntilMs});
 const p=request.profile;check(p.kind==="illumination");
 check(s.sourceUnits>=p.energyUnits,"no-capacity");check(integer(s.emittedUnits+p.energyUnits,0,maxUnits),"no-capacity");
 return Object.freeze({...s,...shared,activeUntilMs,sourceUnits:s.sourceUnits-p.energyUnits,emittedUnits:s.emittedUnits+p.energyUnits});
}
/** Absolute simulation lifecycle. Host movement/visibility ports consult the
 * returned active interval, and must never infer physical forces or light transport here. */
export function advanceWorldEffectV1(snapshot:WorldEffectSnapshotV1,request:WorldEffectAdvanceV1):WorldEffectSnapshotV1{
 const s=copySnapshot(snapshot);data(request,tickKeys);fence(s,request);
 if(request.atMs===s.atMs)return s;
 const shared={revision:request.resultingRevision,atMs:request.atMs};
 if(s.kind==="vitality")return Object.freeze({...s,...shared});
 return Object.freeze({...s,...shared,activeUntilMs:s.activeUntilMs>request.atMs?s.activeUntilMs:0});
}
/** Release only this timed host effect, not already consumed source energy. */
export function cancelWorldEffectV1(snapshot:WorldEffectSnapshotV1,request:WorldEffectCancelV1):WorldEffectSnapshotV1{
 const s=copySnapshot(snapshot);data(request,[...tickKeys,"actorId","targetId","authorized"]);fence(s,request);
 check(request.atMs===s.atMs,"stale-clock");checkIds([request.actorId,request.targetId]);checkFlags([request.authorized]);
 check(request.actorId===s.actorId&&request.targetId===s.targetId,"identity-mismatch");check(request.authorized,"not-authorized");
 check(s.kind!=="vitality"&&s.activeUntilMs!==0,"no-active-effect");
 return Object.freeze({...s,revision:request.resultingRevision,activeUntilMs:0});
}
