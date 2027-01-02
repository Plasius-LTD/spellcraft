import { check, data, id, integer, checkIds, checkInts, checkFlags, fence, validateWorldEffectCastAuthority,
 type WorldEffectBaseV1, type WorldEffectCastAuthorityV1, type ProfileBase, type WorldEffectAdvanceV1 } from "./world-effects.js";

/** Authoritative native occupied cell projection (not a renderer shell or
 * visual water sample). Natural solids have no placement/owner/material stock. */
export interface MaterialFluidCellV1 {
 readonly solid:boolean;
 readonly waterUnits:number;
 readonly placementId:string|null;
 readonly ownerActorId:string|null;
 readonly materialId:string|null;
 readonly materialUnits:number;
}
export interface MaterialFluidProjectionV1 {
 readonly gridId:string;
 readonly sizeX:number;
 readonly sizeY:number;
 readonly sizeZ:number;
 readonly unitsPerCell:number;
 readonly materialId:string;
 readonly inventoryRevision:number;
 readonly placementRevision:number;
 readonly boundaryRevision:number;
 readonly fluidRevision:number;
 readonly vesselRevision:number;
 readonly availableMaterialUnits:number;
 readonly inventoryCapacityUnits:number;
 readonly vesselWaterUnits:number;
 readonly vesselCapacityUnits:number;
 /** Dense authoritative grid in the host's declared versioned indexing convention. */
 readonly cells:readonly MaterialFluidCellV1[];
}
export interface MaterialFluidWorldSnapshotV1 extends WorldEffectBaseV1 {
 readonly kind:"material-fluid";
 readonly projection:MaterialFluidProjectionV1;
}
export type MaterialFluidEffectProfileV1=
 | (ProfileBase&{readonly kind:"place"|"salvage";readonly materialId:string;readonly maxUnits:number})
 | (ProfileBase&{readonly kind:"water-transfer";readonly maxUnits:number});
/** The independently authorized host obtains these projections from its actual
 * inventory, occupancy and fluid preparation ports. No host package is imported
 * here and these values are not authentication of client-supplied receipts. */
export interface MaterialFluidPreparedReceiptV1 {
 readonly schemaVersion:1;
 readonly gridId:string;
 readonly decisionId:string;
 readonly expectedRevision:number;
 readonly resultingRevision:number;
 readonly operation:"place"|"salvage"|"draw"|"release";
 readonly placementId:string|null;
 readonly approvedCellIndices:readonly number[];
 readonly occupancyClear:boolean;
 readonly after:MaterialFluidProjectionV1;
}
export interface MaterialFluidActivationV1 extends WorldEffectAdvanceV1, WorldEffectCastAuthorityV1 {
 readonly sequence:number;
 readonly decisionId:string;
 readonly profile:MaterialFluidEffectProfileV1;
 readonly receipt:MaterialFluidPreparedReceiptV1;
}
const maxCells=4096,maxUnits=1_000_000_000;
const baseKeys=["schemaVersion","actorId","targetId","revision","atMs","lastSequence","lastCastRevision","lastDecisionId","kind","projection"] as const;
const projectionKeys=["gridId","sizeX","sizeY","sizeZ","unitsPerCell","materialId","inventoryRevision","placementRevision","boundaryRevision","fluidRevision","vesselRevision","availableMaterialUnits","inventoryCapacityUnits","vesselWaterUnits","vesselCapacityUnits","cells"] as const;
const cellKeys=["solid","waterUnits","placementId","ownerActorId","materialId","materialUnits"] as const;
function dense<T>(a:readonly T[],maximum:number):void{
 check(Array.isArray(a));check(Object.getPrototypeOf(a)===Array.prototype);
 check(a.length<=maximum);check(Reflect.ownKeys(a).length===a.length+1);
 for(let i=0;i<a.length;i++){
  const d=Object.getOwnPropertyDescriptor(a,i);
  check(d!==undefined&&d.enumerable===true&&Object.hasOwn(d,"value"));
 }
}
function copyCell(c:MaterialFluidCellV1,capacity:number):MaterialFluidCellV1{
 data(c,cellKeys);checkFlags([c.solid]);check(integer(c.waterUnits,0,capacity));check(integer(c.materialUnits,0,maxUnits));
 if(c.placementId===null){
  check(c.ownerActorId===null);check(c.materialId===null);check(c.materialUnits===0);
 }else{
  checkIds([c.placementId,c.ownerActorId,c.materialId]);check(c.solid);check(c.materialUnits>0);
 }
 if(c.solid)check(c.waterUnits===0);
 return Object.freeze({...c});
}
const waterTotal=(p:MaterialFluidProjectionV1)=>p.cells.reduce((total,c)=>total+c.waterUnits,p.vesselWaterUnits);
function copyProjection(p:MaterialFluidProjectionV1):MaterialFluidProjectionV1{
 data(p,projectionKeys);checkIds([p.gridId,p.materialId]);
 checkInts([p.sizeX,p.sizeY,p.sizeZ],1,128);check(integer(p.unitsPerCell,1,maxUnits));
 checkInts([p.inventoryRevision,p.placementRevision,p.boundaryRevision,p.fluidRevision,p.vesselRevision]);
 checkInts([p.availableMaterialUnits,p.inventoryCapacityUnits,p.vesselWaterUnits,p.vesselCapacityUnits],0,maxUnits);
 check(p.availableMaterialUnits<=p.inventoryCapacityUnits);check(p.vesselWaterUnits<=p.vesselCapacityUnits);
 dense(p.cells,maxCells);check(p.cells.length===p.sizeX*p.sizeY*p.sizeZ);
 const cells=Object.freeze(p.cells.map(c=>copyCell(c,p.unitsPerCell)));
 const result=Object.freeze({...p,cells});
 check(waterTotal(result)<=maxUnits);
 check(cells.reduce((total,c)=>total+c.materialUnits,p.availableMaterialUnits)<=maxUnits);
 return result;
}
/** Validate and copy a persisted projection before the host reuses it. */
export function restoreMaterialFluidWorldSnapshotV1(s:MaterialFluidWorldSnapshotV1):MaterialFluidWorldSnapshotV1{
 data(s,baseKeys);check(s.schemaVersion===1);check(s.kind==="material-fluid");checkIds([s.actorId,s.targetId]);
 checkInts([s.revision,s.atMs,s.lastSequence,s.lastCastRevision]);
 if(s.lastDecisionId!==null)check(id(s.lastDecisionId));
 check((s.lastSequence===0)===(s.lastDecisionId===null));check((s.lastSequence===0)===(s.lastCastRevision===0));
 return Object.freeze({...s,projection:copyProjection(s.projection)});
}
function checkProfile(p:MaterialFluidEffectProfileV1){
 check(p!==null&&typeof p==="object");
 const d=Object.getOwnPropertyDescriptor(p,"kind");
 check(d!==undefined&&d.enumerable===true&&Object.hasOwn(d,"value"));
 const kind:unknown=d.value;
 check(kind==="place"||kind==="salvage"||kind==="water-transfer");
 const keys=["kind","spellId","effectId","maxUnits"];
 if(kind==="water-transfer")data(p,keys);
 else data(p,[...keys,"materialId"]);
 checkIds([p.spellId,p.effectId]);check(integer(p.maxUnits,1,maxUnits));
 if(p.kind!=="water-transfer")check(id(p.materialId));
}
function receiptProjection(r:MaterialFluidPreparedReceiptV1,s:MaterialFluidWorldSnapshotV1,request:MaterialFluidActivationV1){
 data(r,["schemaVersion","gridId","decisionId","expectedRevision","resultingRevision","operation","placementId","approvedCellIndices","occupancyClear","after"]);
 check(r.schemaVersion===1);checkIds([r.gridId,r.decisionId]);checkInts([r.expectedRevision,r.resultingRevision]);checkFlags([r.occupancyClear]);
 check(r.gridId===s.projection.gridId,"identity-mismatch");check(r.decisionId===request.decisionId,"identity-mismatch");
 check(r.expectedRevision===request.expectedRevision,"stale-revision");check(r.resultingRevision===request.resultingRevision,"stale-revision");
 check(["place","salvage","draw","release"].includes(r.operation));
 dense(r.approvedCellIndices,maxCells);check(r.approvedCellIndices.length>0);
 let previous=-1;
 for(const i of r.approvedCellIndices){check(integer(i,0,s.projection.cells.length-1));check(i>previous);previous=i;}
 const next=copyProjection(r.after),before=s.projection;
 check(next.gridId===before.gridId,"identity-mismatch");check(next.materialId===before.materialId,"identity-mismatch");
 check(next.sizeX===before.sizeX&&next.sizeY===before.sizeY&&next.sizeZ===before.sizeZ&&next.unitsPerCell===before.unitsPerCell,"identity-mismatch");
 check(next.inventoryCapacityUnits===before.inventoryCapacityUnits,"identity-mismatch");check(next.vesselCapacityUnits===before.vesselCapacityUnits,"identity-mismatch");
 return next;
}
function sameCell(a:MaterialFluidCellV1,b:MaterialFluidCellV1){return cellKeys.every(k=>a[k]===b[k]);}
function revisions(before:MaterialFluidProjectionV1,next:MaterialFluidProjectionV1,material:boolean){
 const d=Number(material);
 check(next.inventoryRevision===before.inventoryRevision+d,"stale-revision");
 check(next.placementRevision===before.placementRevision+d,"stale-revision");
 check(next.boundaryRevision===before.boundaryRevision+d,"stale-revision");
 check(next.fluidRevision===before.fluidRevision+1,"stale-revision");
 check(next.vesselRevision===before.vesselRevision+1-d,"stale-revision");
}
function materialSettlement(s:MaterialFluidWorldSnapshotV1,p:MaterialFluidEffectProfileV1,r:MaterialFluidPreparedReceiptV1,next:MaterialFluidProjectionV1){
 check(p.kind!=="water-transfer");check(p.kind===r.operation,"identity-mismatch");
 const prior=s.projection;
 check(p.materialId===prior.materialId,"identity-mismatch");check(id(r.placementId));
 check(r.occupancyClear,"target-ineligible");revisions(prior,next,true);
 check(next.vesselWaterUnits===prior.vesselWaterUnits);
 const indices=new Set(r.approvedCellIndices);
 let amount=0;
 const place=p.kind==="place";
 for(let i=0;i<prior.cells.length;i++){
  const before=prior.cells[i]!,after=next.cells[i]!;
  if(!indices.has(i)){
   check(sameCell(before,after));
   // A placement is one atomic authored object/identity; neither create a
   // duplicate placement nor silently salvage part and orphan the rest.
   check(before.placementId!==r.placementId,"identity-mismatch");
   continue;
  }
  const empty=place?before:after,solid=place?after:before;
  check(!empty.solid,"target-ineligible");
  check(empty.waterUnits===0,"target-ineligible");check(empty.placementId===null);
  check(solid.solid);check(solid.placementId===r.placementId,"identity-mismatch");
  check(solid.ownerActorId===s.actorId,"not-authorized");check(solid.materialId===prior.materialId,"identity-mismatch");
  check(solid.materialUnits>0);amount+=solid.materialUnits;
 }
 check(integer(amount,1,p.maxUnits),"no-capacity");
 check(next.availableMaterialUnits===prior.availableMaterialUnits+(place?-amount:amount));
 check(waterTotal(next)===waterTotal(prior));
}
function waterSettlement(s:MaterialFluidWorldSnapshotV1,p:MaterialFluidEffectProfileV1,r:MaterialFluidPreparedReceiptV1,next:MaterialFluidProjectionV1){
 check(p.kind==="water-transfer","identity-mismatch");
 check(r.operation==="draw"||r.operation==="release","identity-mismatch");
 check(r.placementId===null);check(r.approvedCellIndices.length===1);check(r.occupancyClear,"target-ineligible");
 const prior=s.projection;revisions(prior,next,false);
 check(next.availableMaterialUnits===prior.availableMaterialUnits);
 const index=r.approvedCellIndices[0]!;
 for(let i=0;i<prior.cells.length;i++){
  const before=prior.cells[i]!,after=next.cells[i]!;
  if(i!==index){check(sameCell(before,after));continue;}
  check(!before.solid,"target-ineligible");check(!after.solid,"target-ineligible");
  check(before.placementId===null);check(after.placementId===null);
  const amount=r.operation==="draw"?before.waterUnits-after.waterUnits:after.waterUnits-before.waterUnits;
  check(integer(amount,1,p.maxUnits),"no-capacity");
  check(next.vesselWaterUnits===prior.vesselWaterUnits+(r.operation==="draw"?amount:-amount));
 }
 check(waterTotal(next)===waterTotal(prior));
}
/** Check the independently prepared host receipt and return the immutable
 * aggregate candidate. This validates finite deltas; it does not implement
 * transferStock, collision/placement, fluid solvers or storage. The actual host
 * must CAS actor, underlying inventory/placement/boundary/fluid/vessel revisions,
 * projection and decision receipt together; a failed check writes nothing. */
export function prepareMaterialFluidWorldEffectV1(snapshot:MaterialFluidWorldSnapshotV1,request:MaterialFluidActivationV1):MaterialFluidWorldSnapshotV1{
 const s=restoreMaterialFluidWorldSnapshotV1(snapshot);
 data(request,["schemaVersion","expectedRevision","resultingRevision","atMs","sequence","decisionId","profile","before","cast","admission","contact","receipt"]);
 fence(s,request);check(request.atMs===s.atMs,"stale-clock");
 check(integer(request.sequence,1));check(id(request.decisionId));check(request.sequence>s.lastSequence,"stale-cast");check(request.decisionId!==s.lastDecisionId,"stale-cast");
 checkProfile(request.profile);validateWorldEffectCastAuthority(s,request,request.profile,true);
 const next=receiptProjection(request.receipt,s,request);
 if(request.profile.kind==="water-transfer")waterSettlement(s,request.profile,request.receipt,next);
 else materialSettlement(s,request.profile,request.receipt,next);
 return Object.freeze({...s,projection:next,revision:request.resultingRevision,lastSequence:request.sequence,lastCastRevision:request.cast.caster.revision,lastDecisionId:request.decisionId});
}
