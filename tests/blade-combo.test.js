import test from 'node:test';
import assert from 'node:assert/strict';
import {applyBladeComboHit} from '../server/blade-combo.js';
function fixture(){
 const plan={combo_id:'a',remaining:3,step:1,expires_at_ms:9000,next_at_ms:1240,weapon_id:'test_sword',zone_id:'forest',target_id:'m',death_count:1,damage:20,last_result:null};
 let hp=50,generation=1,published=0;
 const player={hp:100,x:0,y:0,zoneId:'forest'};
 const tx={async query(sql,args=[]){
  if(sql.startsWith('SELECT *'))return {rows:args[1]===plan.combo_id?[plan]:[]};
  if(sql.includes("save_data->"))return {rows:[{weapon:'test_sword'}]};
  if(sql.includes('FROM smd_world_entities'))return {rows:[{id:'m',zoneId:'forest',x:1,y:0,hp,maxHp:50,deathCount:generation,respawnMs:10000}]};
  if(sql.startsWith('UPDATE smd_world_entities')){hp=args[2];generation=args[3]}
  if(sql.includes('SET remaining=$2')){plan.remaining=args[1];plan.step=args[2];plan.next_at_ms=args[3];plan.last_result=JSON.parse(args[4])}
  if(sql.includes('SET remaining=0'))plan.remaining=0;
  return {rows:[]};
 },release(){}};
 return {plan,db:{connect:async()=>tx,query:tx.query},world:{comboPlayer:()=>player,publishEntity:()=>published++},defs:{catalog:{weapons:{test_sword:{group:'blade',range:2}}}},player,hp:()=>hp,published:()=>published,setGeneration:v=>{generation=v}};
}
const go=(m,step,at)=>applyBladeComboHit(m.db,m.world,m.defs,'c',{comboId:'a',step},()=>at);
test('sequence, timing and duplicate requests',async()=>{
 const m=fixture();assert.equal((await go(m,2,1200)).status,429);assert.equal(m.hp(),50);
 assert.equal((await go(m,3,1240)).status,409);assert.equal((await go(m,2,1240)).body.entity.hp,30);
 await go(m,2,1250);assert.equal(m.hp(),30);assert.equal(m.published(),1);
 assert.equal((await go(m,3,1480)).body.entity.hp,10);const last=await go(m,4,1720);
 assert.equal(last.body.entity.hp,0);assert.equal(last.body.entity.deathCount,2);assert.equal(last.body.done,true);
 await go(m,4,1800);assert.equal(m.published(),3);
});
test('player death cancels combo',async()=>{const m=fixture();m.player.hp=0;assert.equal((await go(m,2,1240)).body.done,true);assert.equal(m.hp(),50);assert.equal(m.plan.remaining,0)});
test('range exit cancels combo',async()=>{const m=fixture();m.player.x=100;assert.equal((await go(m,2,1240)).body.done,true);assert.equal(m.hp(),50);assert.equal(m.plan.remaining,0)});
test('monster generation change cancels combo',async()=>{const m=fixture();m.setGeneration(2);assert.equal((await go(m,2,1240)).body.done,true);assert.equal(m.hp(),50);assert.equal(m.plan.remaining,0)});
test('zone change cancels combo',async()=>{const m=fixture();m.player.zoneId='village';assert.equal((await go(m,2,1240)).body.done,true);assert.equal(m.hp(),50);assert.equal(m.plan.remaining,0)});
test('explicit cancellation',async()=>{const m=fixture();const a=await applyBladeComboHit(m.db,m.world,m.defs,'c',{comboId:'a',cancel:true},()=>1240);assert.equal(a.body.done,true);assert.equal(m.plan.remaining,0);assert.equal((await go(m,2,1500)).status,409);assert.equal(m.hp(),50)});
