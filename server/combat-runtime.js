import {archerEffect} from './combat-basic.js';
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));

export function derivePlayerMaxHp(save,defs){
  const s=save?.s,f=defs?.balance?.formula;if(!s||!f)return null;
  const stats=s.stats||{},keys=['STR','DEX','VIT','SPI','WIS','SEN'],total=keys.reduce((n,k)=>n+(Number(stats[k])||0),0),sources=['equipment','buff','lifeBonus','weaponBonus','passiveBonus'],bonus=k=>sources.reduce((n,key)=>n+(Number(s[key]?.[k])||0),0);
  const base=200+total*3+((Number(stats.VIT)||0)+bonus('VIT'))*5+bonus('hp');
  const mult=1+(Number(s.combatBonus?.hpPct)||0)+(Number(s.lifeBonus?.hpPct)||0);
  return Math.max(1,Math.min(100000000,Math.round(base*mult)));
}

export function deriveHpRegenPerSecond(save,defs){
  const s=save?.s,f=defs?.balance?.formula;if(!s||!f)return 0;
  const stats=s.stats||{},sources=['equipment','buff','lifeBonus','weaponBonus','passiveBonus'],bonus=k=>sources.reduce((n,key)=>n+(Number(s[key]?.[k])||0),0),base=Math.max(0,Number(f.regenBase)+(Number(stats.VIT)||0)*Number(f.regenWis)+bonus('VIT')*Number(f.regenWis));
  const passive=base*Math.max(0,bonus('hpRegenPctV31'));
  const combat=s.engaged?Math.max(0,(Number(f.regenBase)+(Number(stats.VIT)||0)*Number(f.regenWis))*(Number(s.combatBonus?.combatRegenV32)||0)):0;
  return Math.max(0,Math.min(10000,passive+combat));
}

export function calculateMonsterHit(monster,save,defs,stance='none',rng=Math.random){
  const f=defs?.balance?.formula,c=defs?.balance?.caps;
  if(!f||!c||!Number.isFinite(Number(monster?.attack)))return{error:'combat'};
  const s=save?.s||{},stats=s.stats||{},sources=['equipment','buff','lifeBonus','weaponBonus','passiveBonus'],bonus=k=>sources.reduce((n,key)=>n+(Number(s[key]?.[k])||0),0),magic=monster.attackType==='magic',combat=s.combatBonus||{};
  const defense=magic
    ?((Number(stats.WIS)||0)+bonus('WIS'))*Number(f.mdefWis)+((Number(stats.SEN)||0)+bonus('SEN'))*Number(f.mdefSen)+bonus('mdef')
    :(((Number(stats.VIT)||0)+bonus('VIT'))*Number(f.pdef)+bonus('pdef'))*(1+(Number(combat.pdefPct)||0));
  if(stance==='dodge'){
    const chance=clamp(Number(f.dodgeBase)+((Number(stats.SEN)||0)+bonus('SEN'))*Number(f.dodgeStat)+bonus('dodge')+(Number(combat.dodgeV31)||0)+archerEffect(save,'dodge'),0,c.dodge||50);
    if(rng()*100<chance)return{damage:0,dodged:true,blocked:false,attackType:magic?'magic':'physical'};
  }
  if(stance==='block'&&rng()<Number(defs.balance?.arena?.blockChance||0))return{damage:0,dodged:false,blocked:true,attackType:magic?'magic':'physical'};
  const mitigation=clamp(defense/(defense+Number(f.defConstant)),0,c.reduction/100),reduction=clamp(Number(combat.reduction)||0,0,1);
  const damage=Math.max(1,Math.round(Number(monster.attack)*(1-mitigation)*(1-reduction)));
  return{damage,dodged:false,blocked:false,attackType:magic?'magic':'physical'};
}
