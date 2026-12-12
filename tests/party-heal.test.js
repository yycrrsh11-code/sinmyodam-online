import test from 'node:test';
import assert from 'node:assert/strict';
import {eligibleHealTarget,chooseHealTarget,healAmount} from '../server/party-heal.js';
const p=(id,hp,x=0,zoneId='R001')=>({id,x,y:0,zoneId,authenticated:true,state:{hp,maxHp:100}});
test('injured partner before self; self if partner full',()=>{const a=p('a',20),b=p('b',70,3);assert.equal(chooseHealTarget(a,[a,b]).id,'b');b.state.hp=100;assert.equal(chooseHealTarget(a,[a,b]).id,'a');a.state.hp=100;assert.equal(chooseHealTarget(a,[a,b]),null)});
test('range and death/zone/disconnect prevent healing',()=>{const a=p('a',70);assert.equal(eligibleHealTarget(a,p('b',50,6),6),true);assert.equal(eligibleHealTarget(a,p('b',50,6.1),6),false);assert.equal(eligibleHealTarget(a,p('b',0),6),false);assert.equal(eligibleHealTarget(a,p('b',50,0,'R002'),6),false);assert.equal(eligibleHealTarget(a,{...p('b',50),authenticated:false},6),false);assert.equal(eligibleHealTarget(a,{...p('b',50),reviving:true},6),false);assert.equal(eligibleHealTarget(a,p('b',50,3),2.5),false)});
test('heal clamp does not revive, overfill, or apply more than legacy half-max cap',()=>{assert.equal(healAmount(0,100,50),0);assert.equal(healAmount(95,100,50),5);assert.equal(healAmount(10,100,100),50);assert.equal(healAmount(10,100,20),20);assert.equal(healAmount(10,100,-1),0)});
