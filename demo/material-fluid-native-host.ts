import {createHash} from "node:crypto";
import * as esm from "@plasius/spellcraft";
import {createRequire} from "node:module";
import type {SpellcraftDeclaration,SpellcraftCaster,SpellbookSnapshot,SpellbookAuthorityReceipt,MaterialFluidWorldSnapshotV1,MaterialFluidEffectProfileV1,MaterialFluidProjectionV1} from "@plasius/spellcraft";
const api:typeof esm=process.env.SPELLCRAFT_ENTRY==="cjs"?createRequire(import.meta.url)("@plasius/spellcraft"):esm;
const {createSpellcraftEngine,createSpellbook,prepareMaterialFluidWorldEffectV1,restoreMaterialFluidWorldSnapshotV1}=api;
import {createFluidBoundaryEditorV1,createFluidBoundaryField,createFluidVoxelVolume,stepFluidTransportSweep,type FluidBoundaryDeltaV1} from "@plasius/gpu-fluid";
import {transferStock,measureInventory,type StockSnapshot} from "@plasius/game-inventory";
import {sampleAcousticScene,DEFAULT_ACOUSTIC_MATERIALS,type AcousticObstacleBounds} from "@plasius/game-audio-spatial";
const base={type:"spellcraftDeclaration",version:"1.0.0",reserve:{base:31,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},range:{base:9,memory:4,power:2,maximum:1000},duration:{base:3,concurrency:1,maximum:60},chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}} as const;
export const declarations=[
 {...base,spellId:"proto-material-barrier",effectId:"assemble",targetKind:"point"},
 {...base,spellId:"proto-salvage",effectId:"recover-material",targetKind:"entity"},
 {...base,spellId:"proto-water-draw",effectId:"finite-water-transfer",targetKind:"point"}
] as const satisfies readonly SpellcraftDeclaration[];
type Spell=(typeof declarations)[number]["spellId"];
type WaterMode="draw"|"release";
const definitions=declarations.map(d=>({spellId:d.spellId,declarationRevision:"fixture-c-r1"}));
export const grid={chunkKey:{fluidBodyId:"fixture-channel",cx:0,cy:0,cz:0},sizeX:5,sizeY:3,sizeZ:3,voxelSize:1};
export const count=45,unitsPerCell=1024,index=(x:number,y:number,z:number)=>x+5*(y+3*z);
export const left=index(1,1,1),gate=index(2,1,1),right=index(3,1,1);
export const baseSolid=Array.from({length:count},(_,i)=>{const x=i%5,y=Math.floor(i/5)%3,z=Math.floor(i/15);return Number(y===0||y===1&&(z!==1||x===0||x===4));});
const catalogue=[{kind:"stone-block",units:1,stackLimit:1},{kind:"water-unit",units:1,stackLimit:1}];
const actorId="fixture-c";
const initialUnits=1024;
const sum=(a:readonly number[])=>a.reduce((x,y)=>x+y,0);
const clone=<T>(x:T):T=>JSON.parse(JSON.stringify(x)) as T;
const canonical=(v:unknown)=>JSON.stringify(v,(_k,item:unknown)=>item!==null&&typeof item==="object"&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
const same=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
const quantity=(snapshot:StockSnapshot,kind:string)=>snapshot.stock.find(s=>s.kind===kind)?.quantity??0;
export type State={revision:number;worldRevision:number;boundaryRevision:number;fluidRevision:number;lastCastRevision:number;lastSequence:number;lastDecisionId:string|null;atMs:number;caster:SpellcraftCaster;book:SpellbookSnapshot;inventory:StockSnapshot;placedStock:StockSnapshot;
 vessel:StockSnapshot;water:number[];solid:number[];placement:{id:string;owner:string;cell:number}|null;receipts:{id:string;spell:Spell;target:string;mode:WaterMode}[]};
type Hit={id:string;distance:number;visible:boolean};
type Ports={contact(s:State,target:string):Hit|null;nativeSolid(s:State):number[];occupantAtGate(s:State):boolean;acoustics(s:State):readonly AcousticObstacleBounds[]};
const policy={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false};
export function boundary(s:State){return createFluidBoundaryField({...grid,solid:Uint8Array.from(s.solid),openBoundaryMask:0});}
export function volume(s:State){return createFluidVoxelVolume({...grid,material:"water",initialVolumeFraction:(x,y,z)=>s.water[index(x,y,z)]!/unitsPerCell,initialTemperatureKelvin:293});}
function stock(owner:string,capacity:number,entries:{kind:string;quantity:number}[]):StockSnapshot{return {owner,capacity,revision:0,stock:entries};}
function transfer(source:StockSnapshot,destination:StockSnapshot,kind:string,n:number){return transferStock(catalogue,source,destination,{kind,quantity:n,expectedSourceRevision:source.revision,expectedDestinationRevision:destination.revision});}
export function createHost(ports:Ports,authority:readonly SpellbookAuthorityReceipt[]=[],saved?:State){
 const book=createSpellbook(),engine=createSpellcraftEngine(declarations),auth=authority.map(clone);
 const caster:SpellcraftCaster={actorId,revision:0,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:2,knownSpellIds:[]};
 const startWater=Array(count).fill(0) as number[];startWater[left]=initialUnits;
 let s:State=saved?clone(saved):{revision:0,worldRevision:0,boundaryRevision:0,fluidRevision:0,lastCastRevision:0,lastSequence:0,lastDecisionId:null,atMs:0,caster,book:book.create(actorId),inventory:stock(actorId,4,[{kind:"stone-block",quantity:1}]),placedStock:stock("placed-fixture",1,[]),
 vessel:stock("vessel-fixture",512,[]),water:startWater,solid:[...baseSolid],placement:null,receipts:[]};
 function known(){return book.knownSpellIds(s.book,definitions);}
 s.book=book.restore(s.book);
 if(s.book.actorId!==actorId||s.caster.actorId!==actorId||s.caster.revision!==s.revision||!same(s.caster.knownSpellIds,known())||s.book.entries.some(e=>!auth.some(a=>same(a,e.grant))||e.revocation&&!auth.some(a=>same(a,e.revocation))))throw Error("invalid authority");
 function validateWorld(a:State){
  if(a.solid.length!==count||a.water.length!==count||a.water.some((n,i)=>!Number.isSafeInteger(n)||n<0||n>unitsPerCell||a.solid[i]&&n>0)
   ||a.solid.some((n,i)=>n!==(baseSolid[i]||Number(i===gate&&!!a.placement)))||a.placement&&(a.placement.cell!==gate||a.placement.owner!==actorId)
   ||quantity(a.inventory,"stone-block")+quantity(a.placedStock,"stone-block")!==1||quantity(a.placedStock,"stone-block")!==Number(!!a.placement)
   ||sum(a.water)+quantity(a.vessel,"water-unit")!==initialUnits||!same(a.solid,ports.nativeSolid(a)))throw Error("invalid world");
  for(const inv of [a.inventory,a.placedStock,a.vessel])if(measureInventory(catalogue,inv.stock,inv.capacity).overfull)throw Error("inventory capacity");
 }
 validateWorld(s);
 function projection(a:State):MaterialFluidProjectionV1{
  return {gridId:"fixture-grid-1",sizeX:grid.sizeX,sizeY:grid.sizeY,sizeZ:grid.sizeZ,unitsPerCell,materialId:"stone-block",
   inventoryRevision:a.inventory.revision,placementRevision:a.placedStock.revision,boundaryRevision:a.boundaryRevision,fluidRevision:a.fluidRevision,vesselRevision:a.vessel.revision,
   availableMaterialUnits:quantity(a.inventory,"stone-block"),inventoryCapacityUnits:a.inventory.capacity,vesselWaterUnits:quantity(a.vessel,"water-unit"),vesselCapacityUnits:a.vessel.capacity,
   cells:a.solid.map((solid,i)=>({solid:solid===1,waterUnits:a.water[i]!,placementId:a.placement?.cell===i?a.placement.id:null,
    ownerActorId:a.placement?.cell===i?a.placement.owner:null,materialId:a.placement?.cell===i?"stone-block":null,materialUnits:a.placement?.cell===i?quantity(a.placedStock,"stone-block"):0}))};
 }
 function aggregate(a:State):MaterialFluidWorldSnapshotV1{
  return {schemaVersion:1,kind:"material-fluid",actorId,targetId:"fixture-channel",revision:a.worldRevision,atMs:a.atMs,
   lastSequence:a.lastSequence,lastCastRevision:a.lastCastRevision,lastDecisionId:a.lastDecisionId,projection:projection(a)};
 }
 const restored=restoreMaterialFluidWorldSnapshotV1(aggregate(s));if(!same(restored,aggregate(s)))throw Error("restored package projection mismatch");
 const snap=()=>clone(s);
 function issue(spell:Spell,eligible:boolean,revoke=false){
  if(!eligible)return null;const prev=s.book.entries.find(e=>!e.revocation&&e.grant.spellId===spell);if(revoke&&!prev)return null;
  const common={type:"spellbookAuthorityReceipt",version:"1.0.0",receiptId:"verified-"+spell+"-"+s.book.revision,evidenceRef:"independent-academy-fixture",actorId,spellId:spell,declarationRevision:"fixture-c-r1",expectedActorRevision:s.revision,expectedBookRevision:s.book.revision} as const;
  const r:SpellbookAuthorityReceipt=revoke?{...common,kind:"revoke",grantReceiptId:prev!.grant.receiptId}:{...common,kind:"grant"};auth.push(clone(r));return clone(r);
 }
 function adopt(r:unknown,eligible:boolean){
  const id=r&&typeof r==="object"?Object.getOwnPropertyDescriptor(r,"receiptId")?.value:undefined;
  const result=book.prepare(s.book,r,auth.find(a=>a.receiptId===id),{actorId,actorRevision:s.revision,capabilityAllowed:eligible,evolutionIIOrLater:eligible,prerequisitesMet:eligible,declarationRevision:"fixture-c-r1"});
  if(result.status!=="prepared")return result.status;
  s={...s,book:result.next,revision:s.revision+1,caster:{...s.caster,revision:s.revision+1,knownSpellIds:book.knownSpellIds(result.next,definitions)}};return "committed";
 }
 const pending=new WeakMap<object,{spell:Spell;target:string;id:string;mode:WaterMode;state:State;hit:Hit;occupied:boolean}>();
 function preview(spell:Spell,target:string,id:string,mode:WaterMode="draw"){
  const hit=ports.contact(s,target);if(!hit||hit.id!==target||!hit.visible)return {status:"rejected",reason:"native-contact"} as const;
  const p=engine.evaluate({type:"spellcraftCast",version:"1.0.0",...policy,spellId:spell,decisionId:id,targetId:"fixture-channel",caster:s.caster,expectedRevision:s.revision,expectedFocusEpoch:s.caster.focusEpoch,targets:[{targetId:"fixture-channel",kind:spell==="proto-material-barrier"||spell==="proto-water-draw"?"point":"entity",distance:hit.distance,visible:hit.visible}]});
  if(p.status==="admitted")pending.set(p,{spell,target,id,mode,state:snap(),hit:clone(hit),occupied:ports.occupantAtGate(s)});return p;
 }
 function editBoundary(before:State,next:State,add:boolean,id:string){
  const old=boundary(before),currentVolume=volume(before),editor=createFluidBoundaryEditorV1(old,before.boundaryRevision);
  const delta:FluidBoundaryDeltaV1={schemaVersion:1,...grid,source:{placementId:"fixture-gate",baseContentHash:createHash("sha256").update(Uint8Array.from(before.solid)).digest("hex"),gridVersion:"fixture-grid-1",operationId:id},
   expectedRevision:before.boundaryRevision,resultingRevision:before.boundaryRevision+1,cells:[{index:gate,expectedSolid:add?0:1,resultingSolid:add?1:0}]};
  const result=editor.apply(delta,{revision:before.boundaryRevision,volume:currentVolume});
  // Actual editor checks dry placement and returns unchanged conservative fractions.
  if(result.displacedCells!==0||result.volumeFractionDelta!==0||result.fluid.volume.volumeFraction.some((f,i)=>f!==before.water[i]!/unitsPerCell))throw Error("unexpected fluid mutation");
  next.solid=[...result.snapshot.boundary.solid];next.boundaryRevision=result.snapshot.revision;next.fluidRevision=before.fluidRevision+1;next.worldRevision=before.worldRevision+1;
 }
 function commit(p:unknown,spell:Spell,target:string,id:string,options:{mode?:WaterMode;cancel?:boolean;fail?:boolean}={}){
  const mode=options.mode??"draw",prior=s.receipts.find(r=>r.id===id);
  if(prior)return prior.spell===spell&&prior.target===target&&prior.mode===mode?"duplicate":"conflict";
  const a=p&&typeof p==="object"?pending.get(p):undefined;
  if(!a||a.spell!==spell||a.target!==target||a.id!==id||a.mode!==mode)return "invalid-proposal";
  pending.delete(p as object);
  if(!same(a.hit,ports.contact(s,target))||!same(a.state,s)||a.occupied!==ports.occupantAtGate(s))return "stale-world";
  const cast=engine.commit(p,s.caster,{...policy,cancelled:options.cancel===true});if(cast.status!=="committed")return cast.reason;
  const next=snap();
  if(spell==="proto-material-barrier"){
   if(target!=="gate-floor"||s.placement||s.water[gate]!==0||ports.occupantAtGate(s))return "blocked-placement";
   const result=transfer(s.inventory,s.placedStock,"stone-block",1);if(!result.ok)return result.reason;
   next.inventory=result.source;next.placedStock=result.destination;next.placement={id:"fixture-gate",owner:actorId,cell:gate};
   editBoundary(s,next,true,id);
  }else if(spell==="proto-salvage"){
   if(target!=="fixture-gate"||s.placement?.owner!==actorId||ports.occupantAtGate(s))return "not-owned-or-blocked";
   const result=transfer(s.placedStock,s.inventory,"stone-block",1);if(!result.ok)return result.reason;
   next.placedStock=result.source;next.inventory=result.destination;next.placement=null;editBoundary(s,next,false,id);
  }else{
   const cell=mode==="draw"?left:right;
   if(target!==(mode==="draw"?"water-left":"release-right")||s.solid[cell])return "not-water-contact";
   const pool=stock("pool-fixture",initialUnits,[{kind:"water-unit",quantity:sum(s.water)}]);
   const amount=mode==="draw"?Math.min(512-quantity(s.vessel,"water-unit"),s.water[cell]!):Math.min(quantity(s.vessel,"water-unit"),unitsPerCell-s.water[cell]!);
   if(!amount)return "no-capacity";
   const result=mode==="draw"?transfer(pool,s.vessel,"water-unit",amount):transfer(s.vessel,pool,"water-unit",amount);if(!result.ok)return result.reason;
   next.vessel=mode==="draw"?result.destination:result.source;next.water[cell]=s.water[cell]!+(mode==="draw"?-amount:amount);next.worldRevision++;next.fluidRevision++;
  }
  validateWorld(next);
  {
   const g=declarations.find(d=>d.spellId===spell)!;
   const profile:MaterialFluidEffectProfileV1=spell==="proto-water-draw"?{kind:"water-transfer",spellId:g.spellId,effectId:g.effectId,maxUnits:512}:
    {kind:spell==="proto-material-barrier"?"place":"salvage",spellId:g.spellId,effectId:g.effectId,materialId:"stone-block",maxUnits:1};
   const operation=spell==="proto-water-draw"?mode:spell==="proto-material-barrier"?"place":"salvage";
   const cell=spell==="proto-water-draw"?(mode==="draw"?left:right):gate;
   const prepared=prepareMaterialFluidWorldEffectV1(aggregate(s),{schemaVersion:1,expectedRevision:s.worldRevision,resultingRevision:next.worldRevision,sequence:s.lastSequence+1,atMs:s.atMs,decisionId:id,profile,before:s.caster,cast,admission:policy,
    contact:{actorId,targetId:"fixture-channel",worldRevision:s.worldRevision,atMs:s.atMs,distance:a.hit.distance,visible:a.hit.visible,eligible:true},
    receipt:{schemaVersion:1,gridId:"fixture-grid-1",decisionId:id,expectedRevision:s.worldRevision,resultingRevision:next.worldRevision,operation,placementId:spell==="proto-water-draw"?null:"fixture-gate",approvedCellIndices:[cell],occupancyClear:spell==="proto-water-draw"||!ports.occupantAtGate(s),after:projection(next)}});
   if(!same(prepared.projection,projection(next)))throw Error("package settlement projection does not match native host");
   next.lastSequence=prepared.lastSequence;next.lastCastRevision=prepared.lastCastRevision;next.lastDecisionId=prepared.lastDecisionId;
  }
  if(options.fail)return "rollback";
  next.caster=cast.caster;next.revision=cast.caster.revision;next.receipts.push({id,spell,target,mode});s=next;return "committed";
 }
 function transport(parity:0|1){
  const values=stepFluidTransportSweep(volume(s).volumeFraction,boundary(s).solid,{sizeX:5,sizeY:3,sizeZ:3,axis:0,parity,rate:1});
  const water=[...values].map(v=>v*unitsPerCell);
  // Exact fixed-lattice proof only; do not silently round solver output.
  if(water.some(v=>!Number.isSafeInteger(v))||sum(water)!==sum(s.water))throw Error("unsupported fractional transport");
  const next={...s,water,worldRevision:s.worldRevision+1,fluidRevision:s.fluidRevision+1};validateWorld(next);s=next;
 }
 function advance(atMs:number){if(!Number.isSafeInteger(atMs)||atMs<s.atMs)throw Error("stale clock");s={...s,atMs};}
 function hearing(){
  const emitter=[1.5,1.5,1.5] as const,listener=[3.5,1.5,1.5] as const;
  const obstacles=[...ports.acoustics(s)];
  const result=sampleAcousticScene({listener,emitter,obstacles});return {gain:result.gain,lowPassHz:result.lowPassHz,heard:result.gain>=.3,obstacleIds:result.obstacleIds};
 }
 return {snap,known,issue,adopt,preview,commit,transport,advance,hearing,authority:()=>clone(auth)};
}
