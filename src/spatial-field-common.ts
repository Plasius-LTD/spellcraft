import {check,data,id,integer,checkIds,checkInts,fence,type WorldEffectBaseV1,type WorldEffectAdvanceV1} from "./world-effects.js";

export type PositionMmV1=readonly [number,number,number];
export const metaKeys=["schemaVersion","actorId","targetId","revision","atMs","lastSequence","lastCastRevision","lastDecisionId","kind"] as const;
export const tickKeys=["schemaVersion","expectedRevision","resultingRevision","atMs"] as const;
export const activationKeys=[...tickKeys,"sequence","decisionId","profile","before","cast","admission","contact"] as const;
export const maxCoordinate=1_000_000_000;
export function checkMeta(s:WorldEffectBaseV1){
 check(s.schemaVersion===1);checkIds([s.actorId,s.targetId]);checkInts([s.revision,s.atMs,s.lastSequence,s.lastCastRevision]);
 if(s.lastDecisionId!==null)check(id(s.lastDecisionId));
 check((s.lastSequence===0)===(s.lastDecisionId===null));check((s.lastSequence===0)===(s.lastCastRevision===0));
}
export function checkActivationFence(s:WorldEffectBaseV1,r:WorldEffectAdvanceV1&{readonly sequence:number;readonly decisionId:string}){
 fence(s,r);check(r.atMs===s.atMs,"stale-clock");check(integer(r.sequence,1));check(id(r.decisionId));
 check(r.sequence>s.lastSequence,"stale-cast");check(r.decisionId!==s.lastDecisionId,"stale-cast");
}
export function dense<T>(a:readonly T[],max:number){
 check(Array.isArray(a));check(Object.getPrototypeOf(a)===Array.prototype);check(a.length<=max);check(Reflect.ownKeys(a).length===a.length+1);
 for(let i=0;i<a.length;i++){const d=Object.getOwnPropertyDescriptor(a,i);check(d!==undefined&&d.enumerable===true&&Object.hasOwn(d,"value"));}
}
export function position(p:PositionMmV1,min=-maxCoordinate,max=maxCoordinate):PositionMmV1{
 dense(p,3);check(p.length===3);checkInts(p,min,max);return Object.freeze([p[0],p[1],p[2]]);
}
export function squared(p:PositionMmV1){return p.reduce((sum,n)=>sum+BigInt(n)*BigInt(n),0n);}
export function difference(a:PositionMmV1,b:PositionMmV1):PositionMmV1{return [a[0]-b[0],a[1]-b[1],a[2]-b[2]];}
export function samePosition(a:PositionMmV1,b:PositionMmV1){return a.every((n,i)=>n===b[i]);}
export function exactKind(v:unknown,allowed:readonly string[]){
 check(v!==null&&typeof v==="object");const d=Object.getOwnPropertyDescriptor(v,"kind");check(d!==undefined&&d.enumerable===true&&Object.hasOwn(d,"value"));
 check(typeof d.value==="string"&&allowed.includes(d.value));return d.value as string;
}
export function cancellationFence(s:WorldEffectBaseV1,r:WorldEffectAdvanceV1&{readonly actorId:string;readonly targetId:string;readonly authorized:boolean},extra:readonly string[]=[]){
 data(r,[...tickKeys,"actorId","targetId","authorized",...extra]);fence(s,r);check(r.atMs===s.atMs,"stale-clock");
 checkIds([r.actorId,r.targetId]);check(typeof r.authorized==="boolean");check(r.actorId===s.actorId&&r.targetId===s.targetId,"identity-mismatch");check(r.authorized,"not-authorized");
}
