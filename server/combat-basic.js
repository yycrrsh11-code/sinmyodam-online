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
export function calculateBasicDamage(save,defs,rng=Math.random){
  const s=save?.s,weapon=defs.catalog?.weapons?.[s?.weapon],balance=defs.balance;
  if(!s||!weapon||!balance?.formula||!balance?.caps)return{error:'weapon'};
  const stats=s.stats||{},skills=s.skills||{},combat=balance.combatSkills||[];
  if(Object.values(stats).some(v=>!Number.isFinite(v)||v<balance.statMin||v>balance.statMax)||Object.values(stats).reduce((a,v)=>a+v,0)>balance.statTotal)return{error:'stats'};
  if(combat.some(k=>!Number.isFinite(skills[k]??0)||(skills[k]??0)<0||(skills[k]??0)>balance.skillMax)||combat.reduce((a,k)=>a+(skills[k]||0),0)>balance.combatTotal)return{error:'mastery'};
  const e=s.equipment||{};if(!e||typeof e!=='object'||Array.isArray(e)||Object.values(e).some(v=>!Number.isFinite(v)||Math.abs(v)>10000))return{error:'equipment'};
  const a=balance.actions?.[weapon.action],f=balance.formula,c=balance.caps;if(!a)return{error:'weapon'};
  const magic=a.type==='magic',ranged=a.range==='ranged',mainStat=magic?'SPI':ranged?'DEX':'STR';
  const attack=(stats[mainStat]*Number(f[magic?'magic':ranged?'ranged':'melee'])+(e.attack||0)+(e.weaponPhysical||0)+(magic?(e.magic||0)+(e.weaponMagic||0):(ranged?(e.rangedAttack||0):(e.meleeAttack||0))))*(1+approvedAttackBuff(save,magic));
  if(!Number.isFinite(attack)||attack<=0)return{error:'attack'};
  const skillPower=Math.max(.1,Number(f.skillBase)+Number(skills[weapon.training]||0)*Number(f.skillSlope));
  const accuracy=clamp(Number(f.hitBase)+stats[magic?'SPI':'DEX']*Number(f.hitStat)+(e.hit||0)+(magic?(e.mhit||0):(e.phit||0))+archerEffect(save,'hit'),0,100);
  const critChance=clamp(Number(f.critBase)+stats[magic?'SPI':'SEN']*Number(f.critStat)+(magic?(e.mcrit||0):(e.pcrit||0)),0,c.crit);
  const critDamage=clamp(Number(c.baseCritDamage)+(e.critDamage||0),0,c.critDamage)/100;
  const defense=0; // Filled from the server-owned monster template by the attack handler.
  const weaponBonus=1+(e.weaponDamage||0)+(magic?(e.magicDamage||0):0)+(e.directDamage||0);
  const intervalMs=Math.max(balance.minIntervalMs,Number(weapon.intervalMs)/(1+clamp(e.attackSpeed||0,0,c.attackSpeed)/100));
  if(rng()*100>=accuracy)return{hit:false,damage:0,crit:false,intervalMs};
  const crit=rng()*100<critChance,critical=crit?critDamage:1;
  return{hit:true,damage:Math.max(1,Math.round(attack*Number(weapon.coefficient||1)*skillPower*weaponBonus*critical)),crit,accuracy,critChance,intervalMs,defense};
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
  const s=save?.s,balance=defs.balance,weapon=defs.catalog?.weapons?.[s?.weapon];
  if(!s||!weapon||skill?.effect!=='damage'||!Number.isFinite(Number(skill.coefficient)))return{error:'skill'};
  const stats=s.stats||{},learned=s.learned?.[skill.id],mastery=Number(learned?.value)||0,training=Number(s.skills?.[skill.training])||0;
  const magic=skill.attackStat==='magic',ranged=skill.attackStat==='ranged',mainStat=magic?'SPI':ranged?'DEX':'STR',e=s.equipment||{};
  if(!Number.isFinite(stats[mainStat]))return{error:'stats'};
  const fit=skillWeaponFit(skill,weapon,defs.catalog);if(!fit)return{error:'weapon'};
  const f=balance.formula,c=balance.caps,atk=(stats[mainStat]*Number(f[magic?'magic':ranged?'ranged':'melee'])+(Number(e.attack)||0)+(Number(e.weaponPhysical)||0)+(magic?(Number(e.magic)||0)+(Number(e.weaponMagic)||0):(ranged?(Number(e.rangedAttack)||0):(Number(e.meleeAttack)||0))))*(1+approvedAttackBuff(save,magic));
  const bonus=1+(skill.scope==='exclusive'?(Number(e.weaponDamage)||0):0)+(magic?(Number(e.magicDamage)||0):0)+(Number(e.directDamage)||0);
  const accuracy=clamp(Number(f.hitBase)+stats[magic?'SPI':'DEX']*Number(f.hitStat)+(Number(e.hit)||0)+(magic?(Number(e.mhit)||0):(Number(e.phit)||0))+archerEffect(save,'hit'),0,100);
  const critChance=clamp(Number(f.critBase)+stats[magic?'SPI':'SEN']*Number(f.critStat)+(magic?(Number(e.mcrit)||0):(Number(e.pcrit)||0)),0,c.crit);
  const critDamage=clamp(Number(c.baseCritDamage)+(Number(e.critDamage)||0),0,c.critDamage)/100;
  const skillPower=Math.max(.1,Number(f.skillBase)+training*Number(f.skillSlope)),masteryMultiplier=1+mastery*Number(f.masterySlope??.002);
  let damage=0,hits=0;const count=Math.max(1,Math.min(20,Number(skill.hits)||1));
  for(let i=0;i<count;i++){
    if(rng()*100>=accuracy)continue;
    const crit=rng()*100<critChance?critDamage:1;
    const raw=Math.max(1,Math.round(atk*(Number(skill.coefficient)/count)*skillPower*masteryMultiplier*bonus*fit*crit));
    damage+=mitigateBasicDamage(raw,Number(defense)||0,balance);hits++;
  }
  return{damage,hits,mastery,accuracy,critChance};
}
