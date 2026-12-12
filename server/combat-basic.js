import {deriveCombatStats,damageForHit} from './combat-stats.js';
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));

// Apply only the approved, time-limited archer effect magnitude.
export function archerEffect(save,key,now=Date.now()){
  const source=key==='hit'?'focus':key==='dodge'?'swift':null;
  const e=save?.s?.effects?.[key];
  return source&&e?.source34===source&&Number.isFinite(e.until)&&e.until>now&&e.until<=now+20000&&Number(e.amount)===10?10:0;
}

// Preserve the V64 common, cross-weapon and gourd-exclusive skill rules.
export function skillWeaponFit(skill,weapon,catalog){
  if(!skill||!weapon?.group)return 0;
  const origin=catalog?.weapons?.[skill.linkedWeapon]?.group;
  if(skill.animalSupportV32||origin==='gourd')return weapon.group==='gourd'?1:0;
  if(skill.scope==='common')return 1;
  if(!origin)return !skill.weapons?.length||skill.weapons.includes(weapon.group)?1:0;
  if(origin===weapon.group)return 1;
  return ['blade','spear'].includes(origin)&&['blade','spear'].includes(weapon.group)?.8:.5;
}
// Apply only the approved, time-bounded bell attack buff.
export function approvedAttackBuff(save,magic,now=Date.now()){
  const s=save?.s,e=s?.effects?.[magic?'magicAttack':'physicalAttack'],m=Number(s?.learned?.cleanse?.value);
  if(!e||e.source34!=='cleanse'||!Number.isFinite(m)||m<0||m>100||
     !Number.isFinite(e.until)||e.until<=now||e.until>now+15000)return 0;
  const expected=.10+.08*m/100;
  return Number.isFinite(e.amount)&&Math.abs(e.amount-expected)<1e-8?expected:0;
}
export function calculateBasicDamage(save,defs,rng=Math.random,defense=0){
 const s=save?.s,weapon=defs.catalog?.weapons?.[s?.weapon],balance=defs.balance;
 if(!s||!weapon||!balance?.formula||!balance?.caps)return{error:'weapon'};
 if(Number.isFinite(s.hp)&&s.hp<=0)return{error:'dead'};
 const stats=s.stats||{},skills=s.skills||{},combat=balance.combatSkills||[];
 if(['STR','DEX','VIT','SPI','WIS','SEN'].some(k=>!Number.isFinite(stats[k])||stats[k]<balance.statMin||stats[k]>balance.statMax)||Object.values(stats).reduce((a,v)=>a+v,0)>balance.statTotal)return{error:'stats'};
 if(combat.some(k=>!Number.isFinite(skills[k]??0)||(skills[k]??0)<0||(skills[k]??0)>balance.skillMax)||combat.reduce((a,k)=>a+(skills[k]||0),0)>balance.combatTotal)return{error:'mastery'};
 for(const key of ['equipment','buff','lifeBonus','weaponBonus','passiveBonus']){const e=s[key];if(e!=null&&(typeof e!=='object'||Array.isArray(e)||Object.values(e).some(v=>!Number.isFinite(v)||Math.abs(v)>10000)))return{error:'equipment'};}
 const action=balance.actions?.[weapon.action];if(!action)return{error:'weapon'};
 const kind=action.type==='magic'?'magic':action.range==='ranged'?'ranged':'melee',physical=kind!=='magic',d=deriveCombatStats(save,defs);
 if(!Number.isFinite(d[kind])||d[kind]<=0)return{error:'attack'};
 const intervalMs=Math.max(1,Number(weapon.intervalMs)/(1+d.attackSpeed/100)),accuracy=physical?d.phit:d.mhit,critChance=physical?d.pcrit:d.mcrit;
 if(rng()*100>=accuracy)return{hit:false,damage:0,crit:false,intervalMs};
 const crit=rng()*100<critChance,skill={basic:true,scope:'exclusive',coefficient:weapon.coefficient??1,hits:1,training:weapon.training,target:'single'};
 return{hit:true,damage:damageForHit(save,defs,skill,kind,crit?(physical?d.pcritDamage:d.mcritDamage)/100:1,defense,d),crit,accuracy,critChance,intervalMs,defense};
}

export function mitigateBasicDamage(raw,defense,balance){
  const f=balance.formula,c=balance.caps,d=Number(defense)||0;
  return Math.max(1,Math.round(raw*(1-clamp(d/(d+Number(f.defConstant)),0,c.reduction/100))));
}

// Approved weapon passives; rolls are performed only on confirmed basic hits.
export function rollWeaponPassive(group,mastery,rng=Math.random){
  const m=clamp(Number(mastery)||0,0,100)/100;
  if(group==='fan'){
    if(rng()>=.07+.08*m)return null;
    return {id:'fan_spirit',count:1+Math.floor(rng()*5),multiplier:.10+.05*m,cooldownMs:5000+Math.floor(rng()*3001)};
  }
  if(group==='bow'){
    if(rng()>=.08+.12*m)return null;
    return {id:'bow_weakness',multiplier:1.3,cooldownMs:10000};
  }
  return null;
}

// Charge rules from the weapon handoff. Damage is calculated from the
// confirmed, mitigated basic hit, without changing its original coefficient.
export function resolveChargedWeapon(group,charge,mastery,basicDamage,skillHits=0,rng=Math.random){
  if(group!=='blade'&&group!=='spear')return null;
  const before=clamp(Number(charge)||0,0,100),m=clamp(Number(mastery)||0,0,100)/100;
  const damage=Math.max(0,Math.round(Number(basicDamage)||0));
  if(!damage)return {group,charge:before,extraDamage:0,activation:null};
  const n=clamp(Math.floor(Number(skillHits)||0),0,20);
  const gain=group==='blade'?5+4*m+n*(9+5*m):6+6*m+n*(12+12*m);
  if(group==='blade'&&before>=100){
    const count=rng()<.5?4:5;
    return {group,charge:0,extraDamage:damage*(count-1),activation:{id:'blade_combo',count,intervalMs:240,damagePerHit:damage,multiplier:1}};
  }
  const next=Math.min(100,before+gain);
  if(group==='spear'&&next>=100){
    const extraDamage=Math.round(damage*.95);
    return {group,charge:0,extraDamage,activation:{id:'pacheon_ilseomchang',count:1,damagePerHit:extraDamage,multiplier:.95}};
  }
  return {group,charge:next,extraDamage:0,activation:null};
}

export function resolveBellCharge(previous,mastery,landed,skillHits=0,now=Date.now()){
  const m=clamp(Number(mastery)||0,0,100)/100,charge=clamp(Number(previous?.charge)||0,0,100);
  const activeUntil=Number(previous?.activeUntil)||0,cooldownUntil=Number(previous?.cooldownUntil)||0;
  const active=now<activeUntil;
  const bonus=active?.03+.04*m:0;
  if(active||now<cooldownUntil||!landed)return {group:'bell',charge,activeUntil,cooldownUntil,bonus};
  const next=Math.min(100,charge+5+4*m+clamp(Math.floor(Number(skillHits)||0),0,20)*(9+5*m));
  if(next>=100)return {group:'bell',charge:0,activeUntil:now+20000,cooldownUntil:now+40000,bonus:.03+.04*m};
  return {group:'bell',charge:next,activeUntil:0,cooldownUntil:0,bonus:0};
}

export function rollParalysis(mastery,rng=Math.random){
  const level=clamp(Number(mastery)||0,0,100),chance=.35*level/100;
  return {chance,paralyzed:rng()<chance};
}

export function calculateProcDamage(save,skill,defs,defense=0,rng=Math.random){
 const s=save?.s,weapon=defs.catalog?.weapons?.[s?.weapon];
 if(!s||!weapon||skill?.effect!=='damage'||!Number.isFinite(Number(skill.coefficient)))return{error:'skill'};
 const fit=skillWeaponFit(skill,weapon,defs.catalog);if(!fit)return{error:'weapon'};
 const kind=skill.attackStat==='magic'?'magic':skill.attackStat==='ranged'?'ranged':'melee',physical=kind!=='magic',d=deriveCombatStats(save,defs);
 if(!Number.isFinite(d[kind])||d[kind]<=0)return{error:'attack'};
 const accuracy=physical?d.phit:d.mhit,critChance=clamp((physical?d.pcrit:d.mcrit)+(Number(skill.critChanceBonus)||0),0,100),mastery=Number(s.learned?.[skill.id]?.value)||0;
 let damage=0,hits=0,hitDetails=[];const count=Math.max(1,Math.min(20,Math.floor(Number(skill.hits)||1)));
 for(let i=0;i<count;i++){if(rng()*100>=accuracy){hitDetails.push({damage:0,crit:false});continue}const critical=rng()*100<critChance,crit=critical?(physical?d.pcritDamage:d.mcritDamage)/100:1,amount=damageForHit(save,defs,Array.isArray(skill.hitCoefficients)?{...skill,perHitOverride:skill.hitCoefficients[i]}:skill,kind,crit,defense,d,fit);damage+=amount;hits++;hitDetails.push({damage:amount,crit:critical})}
 return{damage,hits,mastery,accuracy,critChance,hitDetails};
}
