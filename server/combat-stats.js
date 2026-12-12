import {lifeBuffBonuses} from './life-recovery-effects.js';
// V64 deriveBase, derived and V3.2 fixed passive handoff.
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v)),num=v=>Number.isFinite(v)?v:0;
export const PASSIVE_ROWS=Object.freeze([["passive_v31_01","blade",40,"attackSpeedV31",8],["sword_lore","blade",10,"physicalAttack",0.08],["passive_v31_03","blade",70,"lifeStealV31",0.03],["warrior_spirit","blade",10,"hpPct",0.08],["spear_lore","spear",40,"physicalPenV31",0.1],["unyielding","spear",40,"physicalReduction",0.05],["passive_v31_07","spear",10,"areaDamageV31",0.1],["passive_v31_08","spear",10,"pdefPct",0.12],["keen","bow",40,"pcrit",4],["bow_lore","bow",10,"rangedDamageV31",0.08],["passive_v31_11","bow",70,"pcritDamageV31",20],["passive_v31_12","bow",10,"dodgeV31",5],["dao_boost","fan",10,"magicDamage",0.08],["energy_cycle","fan",10,"attackMpReductionV32",0.1],["passive_v31_15","fan",40,"mcritV31",4],["passive_v31_16","fan",70,"magicPenV31",0.1],["divine_blessing","bell",40,"healPct",0.12],["clear_mind","bell",10,"mpPct",0.1],["passive_v31_19","bell",10,"magicReductionV32",0.05],["passive_v31_20","bell",40,"shieldPctV31",0.15],["yokai_bond","gourd",40,"animalAttackV31",0.1],["soul_contract","gourd",10,"animalHpV31",0.15],["passive_v31_23","gourd",10,"animalHealV31",0.15],["passive_v31_24","gourd",70,"animalReductionV32",0.08],["passive_v32_25","common",0,"hpPct",0.1],["passive_v32_26","common",0,"mpPct",0.12],["passive_v32_27","common",0,"combatRegenV32",0.25],["passive_v32_28","common",0,"mpRegenV32",0.25],["passive_v32_29","common",0,"moveSpeed",8],["passive_v32_30","common",0,"pdefPct",0.08],["passive_v32_31","common",0,"mdefPctV32",0.08],["passive_v32_32","common",0,"hit",5],["passive_v32_33","common",0,"dodgeV31",4],["passive_v32_34","common",0,"statusDurationV32",0.15],["passive_v32_35","common",0,"lowHpDamageV32",0.1],["passive_v32_36","common",0,"lowHpReductionV32",0.1],["passive_v32_37","common",0,"skillMpReduction",0.08],["passive_v32_38","common",0,"procRateV32",0.1],["passive_v32_39","common",0,"procCooldownV32",0.08],["passive_v32_40","common",0,"receivedHealV32",0.1]]);
const training={blade:'무술',spear:'무술',bow:'궁술',fan:'도술',bell:'신술',gourd:'요괴술'};
const fit=(group,origin)=>origin==='common'||!origin||origin===group?1:origin==='gourd'?0:['blade','spear'].includes(group)&&['blade','spear'].includes(origin)?.8:.5;
export function deriveCombatBonuses(save,defs,now=Date.now()){
 const s=save?.s||{},group=defs?.catalog?.weapons?.[s.weapon]?.group,b={},add=(k,v)=>{b[k]=(b[k]||0)+num(v)};
 for(const k of ['reduction','summonAttack','summonHp','meleeSkillDamage','spearSkillDamage','rangedSkillDamage','daoDamage','healPct','uniqueHealPct','skillMpReduction','directDamage','hpPct'])add(k,s.equipment?.[k]);
 const equipped=new Set(Array.isArray(s.slots?.passive)?s.slots.passive.slice(0,defs?.balance?.passiveSlots??8):[]);
 for(const [id,origin,required,key,amount] of PASSIVE_ROWS){
  if(equipped.has(id)&&s.learned?.[id]&&required<=num(s.skills?.[training[origin]])&&(group||origin==='common'))add(key,amount*fit(group,origin));
 }
 for(const [key,e] of Object.entries(s.effects||{})){
  if(!e||!Number.isFinite(e.until)||e.until<=now||!Number.isFinite(e.amount)||!s.learned?.[e.source34])continue;
  const k=defs?.catalog?.skills?.find(q=>q.id===e.source34);if(!k||k.effect!=='buff')continue;
  const cleanse=k.id==='cleanse'&&['physicalAttack','magicAttack'].includes(key),expected=cleanse?.10+.08*clamp(num(s.learned[k.id]?.value),0,100)/100:num(k.amount);
  if((!cleanse&&k.effectKey!==key)||Math.abs(e.amount-expected)>1e-7||e.until>now+num(k.durationMs))continue;
  const amount=expected*fit(group,k.scope==='common'?'common':defs.catalog.weapons?.[k.linkedWeapon]?.group);
  if(key==='reduction')b.reduction=1-(1-(b.reduction||0))*(1-amount);else add(key,amount);
  if(k.id==='meteor_arrows'&&key==='hit')for(const [bonus,value] of Object.entries(k.buffBonuses||{}))add(bonus,num(value)*fit(group,'common'));
 }return b;
}
export function deriveCombatStats(save,defs,now=Date.now()){
 const s=save?.s||{},f=defs.balance.formula,c=defs.balance.caps,b=deriveCombatBonuses(save,defs,now);
 const life=lifeBuffBonuses(save,now),e=k=>num(life[k])+['equipment','buff','weaponBonus','passiveBonus'].reduce((n,q)=>n+num(s[q]?.[k]),0),v=k=>num(s.stats?.[k])+e(k),total=['STR','DEX','VIT','SPI','WIS','SEN'].reduce((n,k)=>n+num(s.stats?.[k]),0);
 return {b,hp:(200+total*3+v('VIT')*5+e('hp'))*(1+(b.hpPct||0)+num(life.hpPct)),
 mp:(50+total*.8+v('WIS')*3+v('SPI')*1.5+e('mp'))*(1+(b.mpPct||0)+num(life.mpPct)),
 melee:(v('STR')*f.melee+e('weaponPhysical')+e('attack')+e('meleeAttack'))*(1+(b.physicalAttack||0)),
 ranged:(v('DEX')*f.ranged+e('weaponPhysical')+e('attack')+e('rangedAttack'))*(1+(b.physicalAttack||0)),
 magic:(v('SPI')*f.magic+e('weaponMagic')+e('magic'))*(1+(b.magicAttack||0)),
 pdef:(v('VIT')*f.pdef+e('pdef'))*(1+(b.pdefPct||0)),mdef:(v('WIS')*f.mdefWis+v('SEN')*f.mdefSen+e('mdef'))*(1+(b.mdefPctV32||0)),
 phit:clamp(f.hitBase+v('DEX')*f.hitStat+e('phit')+e('hit')+(b.hit||0),0,100),
 mhit:clamp(f.hitBase+v('SPI')*f.hitStat+e('mhit')+e('hit')+(b.hit||0),0,100),
 pcrit:clamp(f.critBase+v('SEN')*f.critStat+e('pcrit')+(b.pcrit||0),0,c.crit),mcrit:clamp(f.critBase+v('SPI')*f.critStat+e('mcrit')+(b.mcritV31||0),0,c.crit),
 pcritDamage:clamp(c.baseCritDamage+e('critDamage')+e('pcritDamageV31')+(b.pcritDamageV31||0),0,c.critDamage),mcritDamage:clamp(c.baseCritDamage+e('critDamage')+e('mcritDamageV31'),0,c.critDamage),
 dodge:clamp(f.dodgeBase+v('SEN')*f.dodgeStat+e('dodge')+(b.dodgeV31||0)+(b.dodge||0),0,c.dodge??35),
 attackSpeed:clamp(e('attackSpeed')+(b.attackSpeedV31||0),0,c.attackSpeed),cooldownReduction:clamp(e('cooldownReduction'),0,c.cooldownReduction??30),castReduction:clamp(e('castReduction'),0,c.castReduction??50),resist:clamp(e('resist'),0,c.resist??60),
 heal:(v('WIS')*(f.heal??1.5)+e('heal'))*(1+(b.healPct||0)),regen:Math.max(0,f.regenBase+v('WIS')*f.regenWis+e('regen'))*(1+e('mpRegenPctV31'))*(1+(b.mpRegenV32||0)),
 hpRegenV31:Math.max(0,f.regenBase+v('VIT')*f.regenWis)*e('hpRegenPctV31')+(s.engaged?(f.regenBase+num(s.stats?.VIT)*f.regenWis)*(b.combatRegenV32||0):0)};
}
export function blessing(save,kind){const a=save?.s?.econ40?.bless;return a?.kind===kind&&a.left>0&&a.left<=3600000?([.02,.04,.05][a.tier-1]||0):0}
export function damageForHit(save,defs,skill,kind,crit,defense,d,fit=1){
 const b=d.b,s=save.s,f=defs.balance.formula,c=defs.balance.caps,physical=kind!=='magic';
 let bonus=1+(skill.scope==='exclusive'||skill.basic?b.weaponDamage||0:0)+(physical?0:b.magicDamage||0)+(b.directDamage||0);
 if(!skill.basic){if(kind==='melee')bonus+=b.meleeSkillDamage||0;if(skill.linkedWeapon==='test_spear'&&skill.scope==='exclusive')bonus+=b.spearSkillDamage||0;if(kind==='ranged')bonus+=b.rangedSkillDamage||0;if(skill.training==='도술')bonus+=b.daoDamage||0;}
 if(kind==='ranged')bonus+=b.rangedDamageV31||0;if(skill.target&&skill.target!=='single')bonus+=b.areaDamageV31||0;
 if(Number.isFinite(s.hp)&&s.hp/d.hp<=.30)bonus*=1+(b.lowHpDamageV32||0);bonus*=1+blessing(save,physical?'무신':'도신');
 const mastery=skill.basic?1:1+num(s.learned?.[skill.id]?.value)*(f.masterySlope??.002),power=Number.isFinite(skill.perHitOverride)?skill.perHitOverride:Number(skill.coefficient)/Math.max(1,Number(skill.hits)||1),trainingPower=f.skillBase+num(s.skills?.[skill.training])*f.skillSlope,def=Math.max(0,num(defense)*(1-clamp(physical?b.physicalPenV31||0:b.magicPenV31||0,0,1)));
 return Math.max(1,Math.round(d[kind]*power*mastery*bonus*fit*trainingPower*crit*(1-clamp(def/(def+f.defConstant),0,c.reduction/100))));
}
