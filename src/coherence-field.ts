import type { SpellcraftCommitted } from "./execution.js";

type PositionMm = readonly [number, number, number];
export interface CoherenceCellV1 {
  readonly id: string;
  readonly positionMm: PositionMm;
  /** Host-owned environmental intensity, not the caster's fatigue or chaos. */
  readonly activeUnits: number;
  readonly bufferedUnits: number;
}
/** These values must come from the host-reviewed effect declaration. They
 * are not inferred spell costs, class-to-radius mapping or global game rates. */
export interface AnchoredCoherenceProfileV1 {
  readonly effectId: string;
  readonly radiusMm: number;
  /** Exact integer units buffered per simulation millisecond over this field. */
  readonly unitsPerMs: number;
  readonly capacityUnits: number;
  readonly threadCost: number;
}
export interface CoherenceCoverageCellV1 {
  readonly id: string;
  readonly positionMm: PositionMm;
}
export interface AnchoredCoherenceFieldV1 {
  readonly id: string;
  readonly anchorId: string;
  readonly anchorMm: PositionMm;
  readonly startedAtMs: number;
  readonly expiresAtMs: number;
  readonly sequence: number;
  readonly casterRevision: number;
  readonly profile: AnchoredCoherenceProfileV1;
  /** Immutable, sorted coverage independently resolved by the trusted host. */
  readonly coverage: readonly CoherenceCoverageCellV1[];
}
export interface CoherenceRegionV1 {
  readonly schemaVersion: 1;
  readonly regionId: string;
  readonly actorId: string;
  readonly revision: number;
  readonly atMs: number;
  readonly lastSequence: number;
  /** Prevents reminting the same committed cast with a later region sequence. */
  readonly lastCastRevision: number;
  readonly threadCapacity: number;
  readonly threadsOccupied: number;
  readonly field: AnchoredCoherenceFieldV1 | null;
  readonly cells: readonly CoherenceCellV1[];
}
export interface CoherenceClockRequestV1 {
  readonly schemaVersion: 1;
  readonly expectedRevision: number;
  readonly resultingRevision: number;
  readonly atMs: number;
}
export interface CoherenceActivationV1 extends CoherenceClockRequestV1 {
  readonly sequence: number;
  readonly expectedCasterRevision: number;
  readonly regionId: string;
  readonly fieldId: string;
  readonly anchorId: string;
  readonly anchorValidity: "valid" | "blocked" | "miss";
  readonly anchorMm: PositionMm;
  readonly coveredCellIds: readonly string[];
  readonly profile: AnchoredCoherenceProfileV1;
  /** Produced by the existing admission+commit path, never a client payload. */
  readonly cast: SpellcraftCommitted;
}
export interface CoherenceCancellationV1 extends CoherenceClockRequestV1 {
  readonly fieldId: string;
}
export type CoherenceFieldErrorCode =
  | "invalid-input" | "stale-revision" | "stale-cast" | "stale-clock"
  | "field-active" | "no-field" | "anchor-invalid" | "out-of-range"
  | "threads-unavailable" | "identity-mismatch" | "unsupported-cast"
  | "limit-exceeded" | "aborted";
export class CoherenceFieldError extends Error {
  constructor(public readonly code: CoherenceFieldErrorCode) {
    super(`Coherence field preparation rejected: ${code}`);
    this.name = "CoherenceFieldError";
  }
}
const MAX_CELLS=4096;
const MAX_COORD_MM=1_000_000_000;
const MAX_UNITS=1_000_000_000;
const MAX_RATE=1_000_000;
const MAX_DURATION_MS=3_600_000;
function fail(code:CoherenceFieldErrorCode):never {throw new CoherenceFieldError(code);}
function data(value:unknown,keys:readonly string[]):boolean{
  if(value===null||typeof value!=="object"||Array.isArray(value)||
    ![Object.prototype,null].includes(Object.getPrototypeOf(value)))return false;
  return Reflect.ownKeys(value).length===keys.length&&keys.every(key=>{
    const descriptor=Object.getOwnPropertyDescriptor(value,key);
    return descriptor!==undefined&&descriptor.enumerable&&Object.hasOwn(descriptor,"value");
  });
}
function dense(value:unknown,maximum:number):value is readonly unknown[]{
  if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype)return false;
  if(value.length>maximum)fail("limit-exceeded");
  if(Reflect.ownKeys(value).length!==value.length+1)return false;
  for(let i=0;i<value.length;i++){
    const descriptor=Object.getOwnPropertyDescriptor(value,i);
    if(!descriptor||!descriptor.enumerable||!Object.hasOwn(descriptor,"value"))return false;
  }
  return true;
}
function integer(n:unknown,min=0,max=Number.MAX_SAFE_INTEGER):n is number{
  return typeof n==="number"&&Number.isSafeInteger(n)&&n>=min&&n<=max;
}
function id(value:unknown):value is string{
  return typeof value==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/.test(value);
}
function point(position:PositionMm):PositionMm{
  if(!dense(position,3)||position.length!==3||!position.every(n=>integer(n,-MAX_COORD_MM,MAX_COORD_MM)))fail("invalid-input");
  return Object.freeze([position[0],position[1],position[2]]);
}
function checkAbort(signal:AbortSignal|undefined):void{
  if(signal!==undefined&&(!signal||typeof signal.aborted!=="boolean"||
    typeof signal.addEventListener!=="function"||typeof signal.removeEventListener!=="function"))fail("invalid-input");
  if(signal?.aborted)fail("aborted");
}
function copyProfile(input:AnchoredCoherenceProfileV1):AnchoredCoherenceProfileV1{
  if(!data(input,["effectId","radiusMm","unitsPerMs","capacityUnits","threadCost"])||!id(input.effectId)||
    !integer(input.radiusMm,1,MAX_COORD_MM)||!integer(input.unitsPerMs,1,MAX_RATE)||
    !integer(input.capacityUnits,1,MAX_UNITS)||!integer(input.threadCost,1,MAX_CELLS))fail("invalid-input");
  return Object.freeze({...input});
}
function copyCoverage(ids:readonly string[],cells:readonly CoherenceCellV1[],anchor:PositionMm,radius:number):readonly CoherenceCoverageCellV1[]{
  if(!dense(ids,MAX_CELLS)||ids.length===0)fail("invalid-input");
  const lookup=new Map(cells.map(cell=>[cell.id,cell]));
  let prior="";
  const out:CoherenceCoverageCellV1[]=[];
  for(const key of ids){
    if(!id(key)||key<=prior)fail("invalid-input");
    const cell=lookup.get(key);if(!cell)fail("identity-mismatch");
    const dx=BigInt(cell.positionMm[0]-anchor[0]),dy=BigInt(cell.positionMm[1]-anchor[1]),dz=BigInt(cell.positionMm[2]-anchor[2]),r=BigInt(radius);
    if(dx*dx+dy*dy+dz*dz>r*r)fail("out-of-range");
    prior=key;out.push(Object.freeze({id:key,positionMm:cell.positionMm}));
  }
  return Object.freeze(out);
}
function copyField(input:AnchoredCoherenceFieldV1,region:CoherenceRegionV1,cells:readonly CoherenceCellV1[]):AnchoredCoherenceFieldV1{
  if(!data(input,["id","anchorId","anchorMm","startedAtMs","expiresAtMs","sequence","casterRevision","profile","coverage"])||
    !id(input.id)||!id(input.anchorId)||!integer(input.startedAtMs)||!integer(input.expiresAtMs)||
    input.startedAtMs>region.atMs||input.expiresAtMs<=region.atMs||input.expiresAtMs-input.startedAtMs>MAX_DURATION_MS||
    input.sequence!==region.lastSequence||input.casterRevision!==region.lastCastRevision||
    !integer(input.sequence,1)||!integer(input.casterRevision,1))fail("invalid-input");
  const profile=copyProfile(input.profile),anchorMm=point(input.anchorMm);
  if(!dense(input.coverage,MAX_CELLS))fail("invalid-input");
  const priorIds:string[]=[];
  for(const member of input.coverage){
    if(!data(member,["id","positionMm"])||!id(member.id))fail("invalid-input");
    priorIds.push(member.id);
  }
  const coverage=copyCoverage(priorIds,cells,anchorMm,profile.radiusMm);
  for(let i=0;i<coverage.length;i++){
    const previous=point(input.coverage[i]!.positionMm);
    if(previous.some((v,j)=>v!==coverage[i]!.positionMm[j]))fail("identity-mismatch");
  }
  if(region.threadsOccupied<profile.threadCost)fail("threads-unavailable");
  const allowed=new Set(coverage.map(c=>c.id));
  let total=0;
  for(const cell of cells){
    if(cell.bufferedUnits!==0&&!allowed.has(cell.id))fail("identity-mismatch");
    total+=cell.bufferedUnits;
  }
  if(total>profile.capacityUnits)fail("invalid-input");
  return Object.freeze({...input,anchorMm,profile,coverage});
}
function copyRegion(region:CoherenceRegionV1):CoherenceRegionV1{
  if(!data(region,["schemaVersion","regionId","actorId","revision","atMs","lastSequence","lastCastRevision","threadCapacity","threadsOccupied","field","cells"])||
    region.schemaVersion!==1||!id(region.regionId)||!id(region.actorId)||!integer(region.revision)||
    !integer(region.atMs)||!integer(region.lastSequence)||!integer(region.lastCastRevision)||
    !integer(region.threadCapacity,1,MAX_CELLS)||!integer(region.threadsOccupied,0,region.threadCapacity)||
    !dense(region.cells,MAX_CELLS)||region.cells.length===0)fail("invalid-input");
  const cells:CoherenceCellV1[]=[];
  let prior="";
  for(const cell of region.cells){
    if(!data(cell,["id","positionMm","activeUnits","bufferedUnits"])||!id(cell.id)||cell.id<=prior||
      !integer(cell.activeUnits,0,MAX_UNITS)||!integer(cell.bufferedUnits,0,MAX_UNITS)||
      cell.activeUnits+cell.bufferedUnits>MAX_UNITS)fail("invalid-input");
    prior=cell.id;cells.push(Object.freeze({...cell,positionMm:point(cell.positionMm)}));
  }
  const field=region.field===null?null:copyField(region.field,region,cells);
  if(field===null&&cells.some(c=>c.bufferedUnits!==0))fail("invalid-input");
  return Object.freeze({...region,cells:Object.freeze(cells),field});
}
const clockKeys=["schemaVersion","expectedRevision","resultingRevision","atMs"] as const;
const activationKeys=[...clockKeys,"sequence","expectedCasterRevision","regionId","fieldId","anchorId","anchorValidity","anchorMm","coveredCellIds","profile","cast"] as const;
function checkClock(region:CoherenceRegionV1,request:CoherenceClockRequestV1,keys:readonly string[]):void{
  if(!data(request,keys)||request.schemaVersion!==1||!integer(request.expectedRevision)||
    !integer(request.resultingRevision)||request.resultingRevision!==request.expectedRevision+1||
    !integer(request.atMs))fail("invalid-input");
  if(request.expectedRevision!==region.revision)fail("stale-revision");
  if(request.atMs<region.atMs)fail("stale-clock");
}
function startDuration(region:CoherenceRegionV1,event:CoherenceActivationV1,profile:AnchoredCoherenceProfileV1):number{
  const cast=event.cast;
  if(!data(cast,["status","caster","effect","cost"])||cast.status!=="committed"||
    !data(cast.effect,["effectId","targetId","range","seconds","unstable"])||
    !id(cast.effect.effectId)||!id(cast.effect.targetId)||!Number.isFinite(cast.effect.range)||cast.effect.range<0||
    !Number.isFinite(cast.effect.seconds)||cast.effect.seconds<=0||cast.effect.seconds>MAX_DURATION_MS/1000||
    typeof cast.effect.unstable!=="boolean"||!Number.isFinite(cast.cost)||cast.cost<0||
    !data(cast.caster,["actorId","revision","focusEpoch","reserve","chaos","mastery","memory","power","concurrency","knownSpellIds"])||
    !id(cast.caster.actorId)||!integer(cast.caster.revision,1)||!integer(cast.caster.concurrency,1,MAX_CELLS)||
    !integer(event.expectedCasterRevision))fail("invalid-input");
  if(cast.effect.unstable)fail("unsupported-cast");
  if(cast.caster.actorId!==region.actorId||cast.effect.effectId!==profile.effectId||
    cast.effect.targetId!==event.anchorId||cast.caster.concurrency!==region.threadCapacity)fail("identity-mismatch");
  if(event.expectedCasterRevision<region.lastCastRevision||cast.caster.revision!==event.expectedCasterRevision+1||
    cast.caster.revision<=region.lastCastRevision)fail("stale-cast");
  const duration=Math.round(cast.effect.seconds*1000),expiry=region.atMs+duration;
  if(!integer(duration,1,MAX_DURATION_MS)||duration/1000!==cast.effect.seconds||!integer(expiry,1))fail("invalid-input");
  return expiry;
}
/** Pure anchored-field start preparation. The existing engine's commit is a
 * trusted host result; the host persists its caster debit, the region/thread
 * state and durable operation receipt in one compare-and-set. */
export function prepareAnchoredCoherenceFieldV1(region:CoherenceRegionV1,event:CoherenceActivationV1,options:{readonly signal?:AbortSignal}={}):CoherenceRegionV1{
  checkAbort(options.signal);
  const current=copyRegion(region);
  checkClock(current,event,activationKeys);
  if(event.atMs!==current.atMs)fail("stale-clock");
  if(current.field!==null)fail("field-active");
  if(!integer(event.sequence)||!id(event.fieldId)||!id(event.anchorId)||!id(event.regionId))fail("invalid-input");
  if(event.sequence<=current.lastSequence)fail("stale-cast");
  if(event.regionId!==current.regionId)fail("identity-mismatch");
  if(event.anchorValidity!=="valid")fail("anchor-invalid");
  const profile=copyProfile(event.profile),anchorMm=point(event.anchorMm);
  const coverage=copyCoverage(event.coveredCellIds,current.cells,anchorMm,profile.radiusMm);
  const expiry=startDuration(current,event,profile);
  if(current.threadsOccupied+profile.threadCost>current.threadCapacity)fail("threads-unavailable");
  const field=Object.freeze({id:event.fieldId,anchorId:event.anchorId,anchorMm,startedAtMs:current.atMs,expiresAtMs:expiry,
    sequence:event.sequence,casterRevision:event.cast.caster.revision,profile,coverage});
  checkAbort(options.signal);
  return Object.freeze({...current,field,threadsOccupied:current.threadsOccupied+profile.threadCost,
    revision:event.resultingRevision,lastSequence:event.sequence,lastCastRevision:event.cast.caster.revision});
}
function release(region:CoherenceRegionV1,field:AnchoredCoherenceFieldV1,cells:readonly CoherenceCellV1[]):CoherenceRegionV1{
  return Object.freeze({...region,field:null,threadsOccupied:region.threadsOccupied-field.profile.threadCost,
    cells:Object.freeze(cells.map(c=>Object.freeze({...c,activeUnits:c.activeUnits+c.bufferedUnits,bufferedUnits:0})))});
}
/** Absolute simulation-time advance. A fixed local buffer decreases effective
 * intensity only during the field; its total is never destroyed. On expiration
 * this preparation returns each cell's buffer to the source and releases its
 * reserved threads. Host must step before any external field/geometry changes. */
export function advanceAnchoredCoherenceFieldV1(region:CoherenceRegionV1,request:CoherenceClockRequestV1,options:{readonly signal?:AbortSignal}={}):CoherenceRegionV1{
  checkAbort(options.signal);
  const current=copyRegion(region);
  checkClock(current,request,clockKeys);
  if(request.atMs===current.atMs)return current;
  const next=Object.freeze({...current,atMs:request.atMs,revision:request.resultingRevision});
  const field=current.field;
  if(field===null)return next;
  const elapsed=Math.min(request.atMs,field.expiresAtMs)-current.atMs;
  const bufferedTotal=current.cells.reduce((sum,c)=>sum+c.bufferedUnits,0);
  let remaining=Math.min(field.profile.capacityUnits-bufferedTotal,elapsed*field.profile.unitsPerMs);
  const covered=new Set(field.coverage.map(c=>c.id));
  const cells=current.cells.map(c=>{
    const moved=covered.has(c.id)?Math.min(c.activeUnits,remaining):0;
    remaining-=moved;
    return Object.freeze({...c,activeUnits:c.activeUnits-moved,bufferedUnits:c.bufferedUnits+moved});
  });
  const staged=Object.freeze({...next,cells:Object.freeze(cells)});
  checkAbort(options.signal);
  return request.atMs>=field.expiresAtMs?release(staged,field,cells):staged;
}
/** Cancel only at the already-advanced host clock. The host should advance
 * first to settle the exact elapsed interval. Neither cancellation nor expiry
 * creates or destroys environmental intensity, or refunds the prior cast. */
export function cancelAnchoredCoherenceFieldV1(region:CoherenceRegionV1,request:CoherenceCancellationV1,options:{readonly signal?:AbortSignal}={}):CoherenceRegionV1{
  checkAbort(options.signal);
  const current=copyRegion(region);
  checkClock(current,request,[...clockKeys,"fieldId"]);
  if(request.atMs!==current.atMs)fail("stale-clock");
  const field=current.field;
  if(field===null)fail("no-field");
  if(request.fieldId!==field.id)fail("identity-mismatch");
  const result=release(Object.freeze({...current,revision:request.resultingRevision}),field,current.cells);
  checkAbort(options.signal);
  return result;
}

/** Self-attached mobile coherence, distinct from a fixed anchored field.
 * Body and coverage are trusted current host state, not a teleport or player-
 * supplied position. The host must update this and its actual body in one CAS. */
export interface MobileCoherenceRegionV1 {
  readonly schemaVersion:1;
  readonly mode:"mobile-coherence";
  readonly region:CoherenceRegionV1;
  readonly bodyRevision:number;
  readonly bodyPositionMm:PositionMm;
}
export interface MobileCoherenceMovementV1 extends CoherenceClockRequestV1 {
  readonly actorId:string;
  readonly fieldId:string;
  readonly expectedBodyRevision:number;
  readonly resultingBodyRevision:number;
  readonly fromMm:PositionMm;
  readonly toMm:PositionMm;
  /** Independently verified by the host's authoritative loaded collision
   * world. A blocked/missing path cannot be treated as valid movement. */
  readonly path:"verified"|"blocked"|"missing";
  readonly coveredCellIds:readonly string[];
}
const samePoint=(a:PositionMm,b:PositionMm)=>a.every((coordinate,i)=>coordinate===b[i]);
/** Restore exact body/field/region binding; reject a fixed field or misplaced
 * buffers. The region's existing conservation and state validator is shared. */
export function restoreMobileCoherenceRegionV1(input:MobileCoherenceRegionV1):MobileCoherenceRegionV1{
  if(!data(input,["schemaVersion","mode","region","bodyRevision","bodyPositionMm"])||
    input.schemaVersion!==1||input.mode!=="mobile-coherence"||!integer(input.bodyRevision))fail("invalid-input");
  const region=copyRegion(input.region),bodyPositionMm=point(input.bodyPositionMm);
  if(region.field!==null&&(
    region.field.anchorId!==region.actorId||!samePoint(region.field.anchorMm,bodyPositionMm)||
    region.field.profile.threadCost!==2))fail("identity-mismatch");
  return Object.freeze({...input,region,bodyPositionMm});
}
/** Canonical Mobile Mantle declares two sustained threads. Radius, rate,
 * capacity and duration remain independently approved actual host inputs. */
export function prepareMobileCoherenceFieldV1(input:MobileCoherenceRegionV1,event:CoherenceActivationV1,options:{readonly signal?:AbortSignal}={}):MobileCoherenceRegionV1{
  checkAbort(options.signal);
  const current=restoreMobileCoherenceRegionV1(input);
  if(!data(event,activationKeys))fail("invalid-input");
  const profile=copyProfile(event.profile);
  if(event.anchorId!==current.region.actorId||!samePoint(point(event.anchorMm),current.bodyPositionMm)||profile.threadCost!==2)
    fail("identity-mismatch");
  const region=prepareAnchoredCoherenceFieldV1(current.region,event,options);
  return Object.freeze({...current,region});
}
/** Advance the old coverage first, then change the body/coverage at the
 * same authoritative instant. Departing cells recover their own buffer;
 * overlap retains it; newly covered cells receive no retroactive suppression.
 * There is no transferred/deleted chaos, extra cast or extra thread charge. */
export function moveMobileCoherenceFieldV1(input:MobileCoherenceRegionV1,event:MobileCoherenceMovementV1,options:{readonly signal?:AbortSignal}={}):MobileCoherenceRegionV1{
  checkAbort(options.signal);
  const current=restoreMobileCoherenceRegionV1(input),region=current.region;
  checkClock(region,event,[...clockKeys,"actorId","fieldId","expectedBodyRevision","resultingBodyRevision","fromMm","toMm","path","coveredCellIds"]);
  if(!integer(event.expectedBodyRevision)||!integer(event.resultingBodyRevision)||
    event.resultingBodyRevision!==event.expectedBodyRevision+1||!id(event.actorId)||!id(event.fieldId))fail("invalid-input");
  if(event.expectedBodyRevision!==current.bodyRevision)fail("stale-revision");
  const fromMm=point(event.fromMm),toMm=point(event.toMm);
  if(event.actorId!==region.actorId||!samePoint(fromMm,current.bodyPositionMm))fail("identity-mismatch");
  if(event.path!=="verified")fail("anchor-invalid");
  const field=region.field;
  if(field===null)fail("no-field");
  if(event.fieldId!==field.id)fail("identity-mismatch");
  const coverage=copyCoverage(event.coveredCellIds,region.cells,toMm,field.profile.radiusMm);
  const advanced=advanceAnchoredCoherenceFieldV1(region,{schemaVersion:1,expectedRevision:event.expectedRevision,
    resultingRevision:event.resultingRevision,atMs:event.atMs},options);
  let moved:CoherenceRegionV1;
  if(advanced.field===null){
    // The effect expired before the move; the verified body may still move.
    moved=advanced;
  }else{
    const allowed=new Set(coverage.map(c=>c.id));
    const cells=Object.freeze(advanced.cells.map(c=>allowed.has(c.id)?c:
      Object.freeze({...c,activeUnits:c.activeUnits+c.bufferedUnits,bufferedUnits:0})));
    // A move at the same clock still advances the aggregate revision exactly once.
    moved=Object.freeze({...advanced,revision:event.resultingRevision,cells,
      field:Object.freeze({...advanced.field,anchorMm:toMm,coverage})});
  }
  checkAbort(options.signal);
  return restoreMobileCoherenceRegionV1({...current,region:moved,bodyRevision:event.resultingBodyRevision,bodyPositionMm:toMm});
}
/** Clock-only advance keeps the current self position and releases on expiry. */
export function advanceMobileCoherenceFieldV1(input:MobileCoherenceRegionV1,event:CoherenceClockRequestV1,options:{readonly signal?:AbortSignal}={}):MobileCoherenceRegionV1{
  checkAbort(options.signal);
  const current=restoreMobileCoherenceRegionV1(input);
  const region=advanceAnchoredCoherenceFieldV1(current.region,event,options);
  return Object.freeze({...current,region});
}
/** Cancel at the host clock, release exactly this aura's threads and local
 * conserved buffers; no cast refund or body modification. */
export function cancelMobileCoherenceFieldV1(input:MobileCoherenceRegionV1,event:CoherenceCancellationV1,options:{readonly signal?:AbortSignal}={}):MobileCoherenceRegionV1{
  checkAbort(options.signal);
  const current=restoreMobileCoherenceRegionV1(input);
  const region=cancelAnchoredCoherenceFieldV1(current.region,event,options);
  return Object.freeze({...current,region});
}
