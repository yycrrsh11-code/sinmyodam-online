import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../client/weapon-combat-vfx-bridge.js',import.meta.url),'utf8');
function boot(){
 const handlers={},frames=new Map(),casts=[],draws=[],audio=[],state={skillEvents:[]};let seq=0,t=0;
 const ctx={setTransform(){},clearRect(){}},canvas={style:{},getContext:()=>ctx},document={hidden:false,body:{append(){}},createElement:()=>canvas,addEventListener(){}};
 const window={devicePixelRatio:1,PacheonIlseomchangVFX:{create:()=>({cast:p=>casts.push(p),update:(dt,id)=>draws.push(id),draw(){}})},__smdCurrentZone:()=> 'z',__smdWorldSocket:{identity:{characterId:'self'}},localTest:{state,monsters:[]},sfx123:{confirmBasic:e=>audio.push(e)},dispatchEvent(){}};
 new Function('window','document','addEventListener','requestAnimationFrame','cancelAnimationFrame','performance','innerWidth','innerHeight','CustomEvent',source)(window,document,(k,f)=>handlers[k]=f,f=>{frames.set(++seq,f);return seq},id=>frames.delete(id),{now:()=>t},800,600,class{});
 return {window,casts,draws,audio,state,emit:(k,detail)=>handlers[k]({detail}),frame:()=>{t+=16;const next=[...frames.values()];frames.clear();next.forEach(f=>f(t))}};
}
const spell={id:'pacheon_ilseomchang',phase:'start',eventId:'e1',zoneId:'z',caster:{x:1,y:2},target:{x:3,y:4}};
test('charge cast waits for projection, uses bell projection fallback, draws once per event',()=>{const b=boot();b.emit('smd-weapon-charge',{visual:spell});assert.equal(b.casts.length,0);b.window.__smdProjectWorld=()=>({x:NaN,y:0});b.window.__smdBellProjectWorld=(x,y)=>({x:x*20,y:y*20});b.frame();assert.equal(b.casts.length,1);assert.deepEqual(b.casts[0].target,{x:60,y:80});b.emit('smd-world-message',{type:'combatEvent',characterId:null,event:spell});b.frame();assert.equal(b.casts.length,1);assert.ok(b.draws.includes('e1'))});
test('sword confirmed follow-up hit adds existing ink and sound only once',()=>{const b=boot(),event={id:'blade_combo',phase:'impact',eventId:'hit2',sourceCharacterId:'self',damage:10,hit:2,target:{x:2,y:3},targetId:'m'};for(let i=0;i<2;i++)b.emit('smd-world-message',{type:'combatEvent',characterId:null,event});assert.equal(b.audio.length,1);assert.equal(b.state.skillEvents.length,1);assert.equal(b.state.skillEvents[0].results[0].amount,10);b.emit('smd-world-message',{type:'combatEvent',characterId:null,event:{...event,eventId:'remote',sourceCharacterId:'other'}});assert.equal(b.audio.length,1)});
