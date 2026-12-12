import test from 'node:test';
import assert from 'node:assert/strict';
import {splitPartyDrop,partyMasteryMultiplier} from '../server/party-rewards.js';
test('integer conservation and rotating odd item',()=>{
 let cursor=0,total={a:0,b:0};for(const q of [1,1,3,5,2,8]){const r=splitPartyDrop(q,['a','b'],cursor);assert.equal(r.shares.reduce((n,v)=>n+v.quantity,0),q);for(const x of r.shares)total[x.characterId]+=x.quantity;cursor=r.nextCursor}assert.equal(total.a,total.b);assert.equal(splitPartyDrop(9,['a'],0).shares[0].quantity,9)
});
test('mastery requires two living connected party members in same region',()=>{
 const m=[{id:'a',hp:1,online:true,zoneId:'R001'},{id:'b',hp:1,online:true,zoneId:'R001'}];assert.equal(partyMasteryMultiplier(m,'a'),1.2);assert.equal(partyMasteryMultiplier(m.slice(0,1),'a'),1);for(const patch of [{hp:0},{online:false},{zoneId:'R002'}])assert.equal(partyMasteryMultiplier([m[0],{...m[1],...patch}],'a'),1)
});
