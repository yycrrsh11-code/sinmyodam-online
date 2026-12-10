import test from 'node:test';
import assert from 'node:assert/strict';
import {adminApi} from '../server/admin-api.js';

function response(){return {headers:{},status:0,body:'',writeHead(c,h){this.status=c;this.headers=h},end(x){this.body=x}}}
test('every admin API requires a stored session', async()=>{
  const db={query:async()=>({rows:[]})}; const res=response();
  assert.equal(await adminApi({method:'GET',headers:{},url:'/api/admin/dashboard'},res,new URL('https://x/api/admin/dashboard'),db),true);
  assert.equal(res.status,401); assert.match(res.body,/관리자 인증/);
});
test('authenticated dashboard reports account, character, online and database state', async()=>{
  const db={query:async(sql)=>{
    if(sql.startsWith('SELECT email FROM smd_admin_sessions')) return {rows:[{email:'admin@example.com'}]};
    if(sql.includes('FROM smd_accounts')) return {rows:[{count:3}]};
    if(sql.includes('FROM smd_characters')) return {rows:[{count:4}]};
    if(sql.includes('FROM smd_character_presence')) return {rows:[{count:2}]};
    if(sql.includes('FROM smd_admin_settings')) return {rows:[{value:false}]};
    if(sql.includes('count(*)')||sql.includes('count(DISTINCT')) return {rows:[{count:0}]};
    return {rows:[]};
  }}; const res=response();
  await adminApi({method:'GET',headers:{cookie:'smd_admin=random'},url:'/api/admin/dashboard'},res,new URL('https://x/api/admin/dashboard'),db);
  assert.equal(res.status,200); const data=JSON.parse(res.body); assert.equal(data.accounts,3); assert.equal(data.characters,4); assert.equal(data.online,2); assert.equal(data.db,'connected');
});
