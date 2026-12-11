import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {patchCharacterSaveStream} from '../server/character-save-transform.js';

test('game stream hydrates a saved character and syncs completed actions',async()=>{
  const source="prefix const original=window.fetch;window.fetch=async function(url,options={}){let u=String(url);if(!u.startsWith('/api/'))return original(url,options);let reply=(o,ok=true)=>({ok,json:async()=>o});try{let q=JSON.parse(options.body||'{}');if(u==='/api/create'){create(q);return reply({ok:true})}tick(now());let msg=u==='/api/action'?action(q):'';save(u==='/api/action'&&q.kind!=='lifeMove');return reply(view(msg));}const slots=new Set(s.slots.active);for(let group of ['attack','support']){let successes=[];}function hit(s,k,t,c,D,now,rng,results){if(window.hostileCanHit56";
  const chunks=[];for(let i=0;i<source.length;i+=37)chunks.push(Buffer.from(source.slice(i,i+37)));
  const output=await new Promise((resolve,reject)=>{let value='';patchCharacterSaveStream(Readable.from(chunks),(...args)=>reject(Error(JSON.stringify(args)))).on('data',x=>value+=x).on('end',()=>resolve(value)).on('error',reject)});
  assert.match(output,/async function loadServerSave\(\)/);
  assert.match(output,/await loadServerSave\(\)/);
  assert.match(output,/\/api\/world\/save/);
  assert.match(output,/JSON\.stringify\(\{save:snapshot\}\)/);
  assert.match(output,/window\.__smdServerProcIds/);
  assert.match(output,/\/api\/world\/combat\/basic/);
});
