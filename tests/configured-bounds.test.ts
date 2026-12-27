import {describe,expect,it,vi} from "vitest";
import {createSpellcraftEngine} from "../src/execution.js";
import {getSchemaForType} from "@plasius/schema";
const limits={maxDeclarations:30000,maxKnownSpellIds:30000,maxTargets:4096};
const small={maxDeclarations:1,maxKnownSpellIds:1,maxTargets:1};
const definition=(spellId="spell-0",i=0)=>({type:"spellcraftDeclaration",version:"1.0.0",spellId,effectId:i%2?"electric":"fire",targetKind:"self",reserve:{base:31-i%4,masteryDiscount:2,minimumCost:14,minimumReserve:-40,floor:-45},range:{base:9,memory:4,power:2,maximum:1000},duration:{base:3,concurrency:1,maximum:60},chaos:{overdrawFactor:.36,maximum:100},mastery:{gain:1,maximum:9},readiness:{memory:1,power:1,concurrency:1}});
const caster=(knownSpellIds=["spell-0"])=>({actorId:"traveller",revision:0,focusEpoch:1,reserve:100,chaos:0,mastery:0,memory:1,power:1,concurrency:1,knownSpellIds});
const request=(knownSpellIds=["spell-0"],spellId="spell-0")=>({type:"spellcraftCast",version:"1.0.0",decisionId:"decision",featureFlagEnabled:true,capabilityAllowed:true,cancelled:false,spellId,targetId:"traveller",expectedRevision:0,expectedFocusEpoch:1,caster:caster(knownSpellIds),targets:[{targetId:"traveller",kind:"self",distance:0,visible:true}]});
const admission={featureFlagEnabled:true,capabilityAllowed:true,cancelled:false};
describe("configured complete spell execution bounds",()=>{
  it("rechecks complete validated counts when input descriptors change during validation",()=>{
    const engine=createSpellcraftEngine([definition()],small);
    const changingLength=(items:unknown[])=>{let reads=0;return new Proxy(items,{getOwnPropertyDescriptor(target,key){const d=Reflect.getOwnPropertyDescriptor(target,key);return key==='length'&&++reads===1?{...d,value:1}:d;}});};
    const r=request(),known=changingLength(['spell-0','other']);
    expect(engine.evaluate({...r,caster:{...r.caster,knownSpellIds:known}})).toMatchObject({reason:'invalid-request'});
    const next=changingLength(['spell-0','other']);
    expect(engine.commit(engine.evaluate(r),{...r.caster,knownSpellIds:next},admission)).toMatchObject({reason:'invalid-request'});
    const targets=changingLength([...r.targets,{targetId:'other',kind:'entity',distance:1,visible:true}]);
    expect(engine.evaluate({...r,targets})).toMatchObject({reason:'invalid-request'});
  });
  it("does not execute input accessors while checking configured array bounds",()=>{
    const engine=createSpellcraftEngine([definition()],small),get=vi.fn(()=>['spell-0']);
    const c=caster();Object.defineProperty(c,'knownSpellIds',{get,enumerable:true});
    expect(engine.evaluate({...request(),caster:c})).toMatchObject({reason:'invalid-request'});
    expect(engine.commit(engine.evaluate(request()),c,admission)).toMatchObject({reason:'invalid-request'});
    const targets=[request().targets[0]!];Object.defineProperty(targets,'0',{get,enumerable:true});
    expect(engine.evaluate({...request(),targets})).toMatchObject({reason:'invalid-request'});
    for(const key of ['type','version','caster','targets']){
      const r=request();Object.defineProperty(r,key,{get,enumerable:true});
      expect(engine.evaluate(r)).toMatchObject({reason:'invalid-request'});
    }
    const revoked=Proxy.revocable(caster(),{});revoked.revoke();
    expect(engine.evaluate({...request(),caster:revoked.proxy})).toMatchObject({reason:'invalid-request'});
    expect(engine.commit(engine.evaluate(request()),revoked.proxy,admission)).toMatchObject({reason:'invalid-request'});
    expect(get).not.toHaveBeenCalled();
  });
  it("does not replace globally registered contracts when constructing another engine",()=>{
    const first=createSpellcraftEngine([definition()],small);
    const requestSchema=getSchemaForType('spellcraftCast'),casterSchema=getSchemaForType('spellcraftCasterCheck');
    expect(requestSchema).toBeDefined();expect(casterSchema).toBeDefined();
    const other=createSpellcraftEngine([definition()],limits);
    expect(getSchemaForType('spellcraftCast')).toBe(requestSchema);
    expect(getSchemaForType('spellcraftCasterCheck')).toBe(casterSchema);
    expect(first.evaluate(request(['spell-0','other']))).toMatchObject({reason:'invalid-request'});
    expect(other.evaluate(request(['spell-0','other'])).status).toBe('admitted');
  });
  it("preserves256 defaults and rejects rather than truncating independently configured limits",()=>{
    expect(()=>createSpellcraftEngine(Array.from({length:257},(_,i)=>definition('spell-'+i)))).toThrow('invalid-spell-declaration');
    const engine=createSpellcraftEngine([definition()],small);
    expect(()=>createSpellcraftEngine([definition(),definition('other')],small)).toThrow('invalid-spell-declaration');
    expect(engine.evaluate(request(['spell-0','other']))).toMatchObject({reason:'invalid-request'});
    expect(engine.commit(engine.evaluate(request()),caster(['spell-0','other']),admission)).toMatchObject({reason:'invalid-request'});
    const r=request();r.targets.push({targetId:'other',kind:'entity',distance:1,visible:true});expect(engine.evaluate(r)).toMatchObject({reason:'invalid-request'});
    const expanded=createSpellcraftEngine([definition(),definition('other')],{maxDeclarations:2,maxKnownSpellIds:2,maxTargets:2});expect(expanded.evaluate({...r,caster:caster(['spell-0','other'])}).status).toBe('admitted');
    expect(createSpellcraftEngine([definition()]).evaluate(request(Array.from({length:257},(_,i)=>'spell-'+i)))).toMatchObject({reason:'invalid-request'});
  });
  it("validates exact safe options without defaults, coercions or getter execution",()=>{
    for(const value of [null,[],{}, {...small,unknown:1},{...small,maxDeclarations:0},{...small,maxDeclarations:65537},{...small,maxKnownSpellIds:-1},{...small,maxKnownSpellIds:65537},{...small,maxKnownSpellIds:1.2},{...small,maxTargets:4097},{...small,maxTargets:0},{...small,maxTargets:NaN},{...small,maxTargets:'1'},{...small,maxTargets:Infinity}])expect(()=>createSpellcraftEngine([definition()],value as never)).toThrow('invalid-spellcraft-limits');
    const get=vi.fn(()=>1),options={...small};Object.defineProperty(options,'maxTargets',{get,enumerable:true});expect(()=>createSpellcraftEngine([definition()],options)).toThrow('invalid-spellcraft-limits');expect(get).not.toHaveBeenCalled();
    const hidden={...small};Object.defineProperty(hidden,'extra',{value:1});
    const revoked=Proxy.revocable({...small},{});revoked.revoke();
    for(const invalid of [hidden,{...small,[Symbol('extra')]:1},Object.assign(Object.create({extra:1}),small),revoked.proxy])expect(()=>createSpellcraftEngine([definition()],invalid)).toThrow('invalid-spellcraft-limits');
    expect(()=>createSpellcraftEngine([definition()],{maxDeclarations:65536,maxKnownSpellIds:65536,maxTargets:4096})).not.toThrow();
  });
  it("copies options without freezing or following later caller changes",()=>{
    const options={...small},engine=createSpellcraftEngine([definition()],options);options.maxKnownSpellIds=3;
    expect(engine.evaluate(request(['spell-0','other']))).toMatchObject({reason:'invalid-request'});expect(Object.isFrozen(options)).toBe(false);
    expect(engine.evaluate(request()).status).toBe('admitted');
  });
  it("executes every one of30000 registered synthetic definitions without omissions or wrong effects",()=>{
    const definitions=Array.from({length:30000},(_,i)=>definition('spell-'+i,i)),engine=createSpellcraftEngine(definitions,limits);
    for(let i=0;i<definitions.length;i++){
      const d=definitions[i]!,r=request([d.spellId],d.spellId),p=engine.evaluate(r),result=engine.commit(p,r.caster,admission);
      expect(engine.describe(d.spellId,r.caster)).toEqual({cost:31-i%4,range:15,seconds:4});
      if(result.status!=='committed')throw Error('Missing registered spell '+i);
      expect(result.effect.effectId).toBe(d.effectId);expect(result.caster.knownSpellIds).toEqual([d.spellId]);expect(result.caster.reserve).toBe(100-(31-i%4));
    }
  },60000);
  it("preserves a complete30000-ID learned set and prior order-insensitive equality",()=>{
    const ids=Array.from({length:30000},(_,i)=>'spell-'+i),engine=createSpellcraftEngine([definition(ids.at(-1)!)],limits),r=request(ids,ids.at(-1)!);
    const before=structuredClone(r),p=engine.evaluate(r);expect(p.status).toBe('admitted');
    const result=engine.commit(p,{...r.caster,knownSpellIds:[...ids].reverse()},admission);
    if(result.status!=='committed')throw Error('Complete learned set was rejected');
    expect(result.caster.knownSpellIds).toEqual(ids);expect(r).toEqual(before);expect(Object.isFrozen(result.caster.knownSpellIds)).toBe(true);
    expect(engine.commit(p,r.caster,admission)).toMatchObject({reason:'invalid-proposal'});
  });
  it("handles newly registered and revoked knowledge without carrying stale proposals",()=>{
    const first=createSpellcraftEngine([definition()],{...small,maxKnownSpellIds:2}),r=request(['spell-0','new-spell'],'new-spell');
    expect(first.evaluate(r)).toMatchObject({reason:'unknown-spell'});
    const next=createSpellcraftEngine([definition(),definition('new-spell',1)],{maxDeclarations:2,maxKnownSpellIds:2,maxTargets:1});
    const p=next.evaluate(r);expect(p).toMatchObject({status:'admitted',effectId:'electric'});
    expect(next.commit(p,{...r.caster,knownSpellIds:['spell-0']},admission)).toMatchObject({reason:'stale-state'});
    expect(next.commit(p,r.caster,admission)).toMatchObject({reason:'invalid-proposal'});
    expect(next.evaluate({...r,caster:caster(['spell-0'])})).toMatchObject({reason:'not-learned'});
    expect(first.commit(next.evaluate(r),r.caster,admission)).toMatchObject({reason:'invalid-proposal'});
  });
  it("rejects duplicate/oversized complete sets, target facts and stale/fabricated state at large bounds",()=>{
    const engine=createSpellcraftEngine([definition()],limits);
    expect(engine.evaluate(request(Array.from({length:30001},(_,i)=>'spell-'+i)))).toMatchObject({reason:'invalid-request'});
    expect(engine.evaluate(request(['spell-0','spell-0']))).toMatchObject({reason:'invalid-request'});
    const r=request(),p=engine.evaluate(r);expect(engine.commit(p,{...r.caster,knownSpellIds:['different']},admission)).toMatchObject({reason:'stale-state'});
    const targets=Array.from({length:4096},(_,i)=>({targetId:'target-'+i,kind:'entity',distance:1,visible:true}));targets[0]=r.targets[0]!;
    expect(engine.evaluate({...r,targets}).status).toBe('admitted');expect(engine.evaluate({...r,targets:[...targets,{targetId:'overflow',kind:'entity',distance:1,visible:true}]})).toMatchObject({reason:'invalid-request'});
    expect(engine.evaluate({...r,targets:[...targets.slice(0,-1),{...targets.at(-1),visible:'true'}]})).toMatchObject({reason:'invalid-request'});
    expect(engine.evaluate({...r,targets:[r.targets[0]!,r.targets[0]!]})).toMatchObject({reason:'invalid-request'});
  });
});
