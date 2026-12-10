import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyAdminCredential,createAdminSession,requireAdminSession} from '../server/admin-auth.js';
const payload={iss:'https://accounts.google.com',aud:'client',email:'yycrrsh11@gmail.com',email_verified:true,exp:Math.floor(Date.now()/1000)+60};
test('accepts verified configured admin',async()=>{const p=await verifyAdminCredential({credential:'x',clientId:'client',adminEmail:'yycrrsh11@gmail.com',google:{verifyIdToken:async()=>({getPayload:()=>payload})}});assert.equal(p.email,payload.email)});
for(const bad of [{email:'other@gmail.com'},{email_verified:false},{iss:'bad'},{exp:Math.floor(Date.now()/1000)-1}])test('rejects invalid admin claim',async()=>{await assert.rejects(()=>verifyAdminCredential({credential:'x',clientId:'client',adminEmail:'yycrrsh11@gmail.com',google:{verifyIdToken:async()=>({getPayload:()=>({...payload,...bad})})}}))});
test('stores and validates random session',async()=>{const rows=[];const db={query:async(sql,args)=>{if(sql.startsWith('INSERT')){rows.push({token_hash:args[0],email:args[1]});return {}}return {rows:rows.filter(x=>x.token_hash===args[0])}}};const token=await createAdminSession(db,'yycrrsh11@gmail.com','1.2.3.4','test');assert.equal((await requireAdminSession(db,token)).email,'yycrrsh11@gmail.com');assert.equal((await requireAdminSession(db,'forged')),null)});
