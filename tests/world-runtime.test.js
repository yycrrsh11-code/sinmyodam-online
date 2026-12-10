import test from 'node:test';
import assert from 'node:assert/strict';
import {worldApi} from '../server/world-api.js';
import {randomBytes} from 'node:crypto';
import {hashToken} from '../auth/session.js';

function response(){const out={};return {out,writeHead:(code,headers)=>{out.code=code;out.headers=headers},end:body=>{out.body=JSON.parse(body)}}}
function request(token,method='GET',body=''){return {method,headers:{cookie:`smd_session=${token}`,origin:'http://localhost:8080'},[Symbol.asyncIterator]:async function*(){if(body)yield Buffer.from(body)}}}

test('world endpoints require a real session',async()=>{const r=response();await worldApi(request(''),r,new URL('http://localhost/api/world/presence'),{query:async()=>({rows:[]})});assert.equal(r.out.code,401)});
test('presence is scoped to selected character and persists coordinates',async()=>{const token=randomBytes(32).toString('base64url'),calls=[];const db={query:async(sql,args)=>{calls.push([sql,args]);if(sql.includes('FROM smd_sessions'))return {rows:[{account_id:'a',selected_character:'c'}]};if(sql.includes('FROM smd_characters'))return {rows:[{id:'c',name:'테스트',account_id:'a'}],rowCount:1};return {rows:[]}}};const r=response();await worldApi(request(token,'POST',JSON.stringify({zoneId:'field',x:4.5,y:2.25,direction:3})),r,new URL('http://localhost/api/world/presence'),db);assert.equal(r.out.code,200);assert.equal(r.out.body.characterId,'c');assert.equal(calls.at(-1)[1][3],4.5)});

test('runtime constants keep the safe pickup radius and priority window',async()=>{const fs=await import('node:fs/promises');const [api,client]=await Promise.all([fs.readFile(new URL('../server/world-api.js',import.meta.url),'utf8'),fs.readFile(new URL('../client/game-enhancements.js',import.meta.url),'utf8')]);assert.match(api,/>1\.5/);assert.match(api,/interval '60 seconds'/);assert.match(client,/>1\.5/)});
