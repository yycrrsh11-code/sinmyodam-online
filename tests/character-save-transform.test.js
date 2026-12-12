import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {patchCharacterSaveStream} from '../server/character-save-transform.js';

test('game stream hydrates a saved character and syncs completed actions',async()=>{
  const source="prefix const original=window.fetch;window.fetch=async function(url,options={}){let u=String(url);if(!u.startsWith('/api/'))return original(url,options);let reply=(o,ok=true)=>({ok,json:async()=>o});try{let q=JSON.parse(options.body||'{}');if(u==='/api/create'){create(q);return reply({ok:true})}tick(now());let msg=u==='/api/action'?action(q):'';save(u==='/api/action'&&q.kind!=='lifeMove');return reply(view(msg));}const slots=new Set(s.slots.active);for(let group of ['attack','support']){let successes=[];}function hit(s,k,t,c,D,now,rng,results){if(window.hostileCanHit56";
  const fixture=Buffer.from(source+';'+["function mastery(s,k,x,r){let a=s.learned?.[k.id];if(k.slot!=='active'||!a||a.value>=100||!Number.isFinite(x)||x<=0)return;","function view(s,c,D){init(s,c,D);return {proc138:","btn.onclick=()=>hunt?stop():window.huntSettings125.open(start);","let r=await fetch('/api/world/route',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({region})}),j=await r.json();if(generation!==yokiRouteGeneration)return;if(!r.ok||!j.route?.length)throw Error(j.error||'경로 없음');"].join(';'));
  const chunks=[];for(let i=0;i<fixture.length;i+=37)chunks.push(fixture.subarray(i,i+37));
  const output=await new Promise((resolve,reject)=>{let value='';patchCharacterSaveStream(Readable.from(chunks),(...args)=>reject(Error(JSON.stringify(args)))).on('data',x=>value+=x).on('end',()=>resolve(value)).on('error',reject)});
  assert.match(output,/async function loadServerSave\(\)/);
  assert.match(output,/await loadServerSave\(\)/);
  assert.match(output,/\/api\/world\/save/);
  assert.match(output,/JSON\.stringify\(\{save:snapshot\}\)/);
  assert.match(output,/window\.__smdServerProcIds/);
  assert.match(output,/\/api\/world\/combat\/basic/);
  assert.match(output,/__smdPartyMastery/);
  assert.match(output,/\/api\/world\/combat\/potion/);
  assert.match(output,/await smdSaveQueue/);
  assert.match(output,/smdActionQueue/);
  assert.match(output,/__smdProjectWorld=window\.__smdBellProjectWorld/);
  assert.match(output,/life_064/);
  assert.match(output,/s\.life\.buffs=pj\.buffs/);
  assert.match(output,/__smdApplyRevivePosition/);
  assert.match(output,/__smdLocalRoute\(region\)/);
  assert.match(output,/zoneId:\(\(\)=>/);
});
