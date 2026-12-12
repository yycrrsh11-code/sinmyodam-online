import {deriveCombatStats,blessing} from './combat-stats.js';
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function derivePlayerMaxHp(save,defs){if(!save?.s||!defs?.balance?.formula)return null;return Math.max(1,Math.min(100000000,Math.round(deriveCombatStats(save,defs).hp)))}
export function deriveHpRegenPerSecond(save,defs){if(!save?.s||!defs?.balance?.formula)return 0;return Math.max(0,Math.min(10000,deriveCombatStats(save,defs).hpRegenV31))}
export function calculateMonsterHit(monster,save,defs,stance='none',rng=Math.random){
 const f=defs?.balance?.formula,c=defs?.balance?.caps;if(!f||!c||!Number.isFinite(Number(monster?.attack)))return{error:'combat'};
 const d=deriveCombatStats(save,defs),b=d.b,magic=monster.attackType==='magic',attackType=magic?'magic':'physical',defense=Math.max(0,magic?d.mdef:d.pdef);
 if(stance==='dodge'&&rng()*100<d.dodge)return{damage:0,dodged:true,blocked:false,attackType};
 if(stance==='block'&&rng()<Number(defs.balance?.arena?.blockChance||0))return{damage:0,dodged:false,blocked:true,attackType};
 const hp=save?.s?.hp,mitigation=defense/(defense+f.defConstant),reduction=1-(1-mitigation)*(1-clamp(b.reduction||0,0,1))*(1-clamp((magic?b.magicReductionV32:b.physicalReduction)||0,0,1))*(1-(Number.isFinite(hp)&&hp/d.hp<=.30?b.lowHpReductionV32||0:0))*(1-blessing(save,'수호'));
 return{damage:Math.max(1,Math.round(Number(monster.attack)*(1-clamp(reduction,0,c.reduction/100)))),dodged:false,blocked:false,attackType};
}
