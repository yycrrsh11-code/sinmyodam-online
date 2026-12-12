import test from 'node:test';
import {deriveCombatStats,deriveCombatBonuses,PASSIVE_ROWS} from '../server/combat-stats.js';
import assert from 'node:assert/strict';
import {calculateBasicDamage,calculateProcDamage,mitigateBasicDamage,rollParalysis,archerEffect,rollWeaponPassive,resolveChargedWeapon,resolveBellCharge,skillWeaponFit,approvedAttackBuff} from '../server/combat-basic.js';

const defs={balance:{statMin:10,statMax:100,statTotal:350,skillMax:100,combatTotal:300,combatSkills:['무술','궁술','도술','신술','요괴술'],actions:{melee:{type:'physical',range:'melee'}},minIntervalMs:700,formula:{melee:1.2,ranged:1.2,magic:1.4,skillBase:.5,skillSlope:.01,hitBase:75,hitStat:.2,critBase:5,critStat:.12,defConstant:300,pdef:.8,mdefWis:.5,mdefSen:.3,dodgeBase:3,dodgeStat:.15,regenBase:.5,regenWis:.04},caps:{crit:50,critDamage:250,baseCritDamage:150,reduction:70,attackSpeed:100}},catalog:{weapons:{test_sword:{group:'blade',action:'melee',training:'무술',range:1.3,intervalMs:900,coefficient:1}},skills:[{id:'focus',effect:'buff',effectKey:'hit',amount:10,durationMs:20000,scope:'common'},{id:'swift',effect:'buff',effectKey:'dodge',amount:10,durationMs:20000,scope:'common'}]}};
const save={s:{weapon:'test_sword',stats:{STR:10,DEX:10,VIT:10,SPI:10,WIS:10,SEN:10},skills:{무술:0,궁술:0,도술:0,신술:0,요괴술:0},equipment:{meleeAttack:24}}};

test('server calculates a basic hit from saved stats, weapon and mastery',()=>{const hit=calculateBasicDamage(save,defs,(()=>{const values=[.1,.99];return()=>values.shift()??.99})());assert.equal(hit.hit,true);assert.equal(hit.damage,18);assert.equal(hit.intervalMs,900)});
test('server applies the shared defense formula and reduction cap',()=>{assert.equal(mitigateBasicDamage(18,15,defs.balance),17);assert.equal(mitigateBasicDamage(100,100000,defs.balance),30)});
test('server rejects out of cap combat snapshots',()=>{const bad=structuredClone(save);bad.s.stats.STR=101;assert.equal(calculateBasicDamage(bad,defs).error,'stats')});
test('server calculates every proc skill hit using mastery and monster defense',()=>{const skill={id:'double_slash',effect:'damage',attackStat:'melee',scope:'exclusive',weapons:['blade'],coefficient:1.8,hits:3,training:'무술'};const hit=calculateProcDamage(save,skill,defs,15,()=>.1);assert.equal(hit.hits,3);assert.equal(hit.damage,30)});

test('paralysis chance scales linearly to 35% at maximum mastery',()=>{assert.deepEqual(rollParalysis(0,()=>.001),{chance:0,paralyzed:false});assert.deepEqual(rollParalysis(50,()=>.174),{chance:.175,paralyzed:true});assert.deepEqual(rollParalysis(100,()=>.35),{chance:.35,paralyzed:false});assert.deepEqual(rollParalysis(100,()=>.349),{chance:.35,paralyzed:true})});

test('server computes incoming monster damage from saved defense and honors dodge',async()=>{const {calculateMonsterHit}=await import('../server/combat-runtime.js');const m={attack:40,attackType:'physical'};assert.equal(calculateMonsterHit(m,{s:{stats:{VIT:100},equipment:{}}},defs,'none',()=>.99).damage,32);assert.deepEqual(calculateMonsterHit(m,{s:{stats:{VIT:100,SEN:100},equipment:{}}},defs,'dodge',()=>0),{damage:0,dodged:true,blocked:false,attackType:'physical'})});

test('server derives max HP from persisted stats and HP bonuses',async()=>{const {derivePlayerMaxHp}=await import('../server/combat-runtime.js');const snapshot={s:{stats:{STR:10,DEX:10,VIT:10,SPI:10,WIS:10,SEN:10},equipment:{hp:25},learned:{passive_v32_25:{}},slots:{passive:['passive_v32_25']},life:{buffs:{food:{key:'hpPct',amount:.05,until:Date.now()+60000}}},lifeBonus:{hp:5,hpPct:.99}}};assert.equal(derivePlayerMaxHp(snapshot,defs),523)});

test('HP regeneration is computed server-side from persisted regeneration bonuses',async()=>{const {deriveHpRegenPerSecond}=await import('../server/combat-runtime.js');const snapshot={s:{stats:{VIT:50},equipment:{hpRegenPctV31:.1},engaged:true,learned:{passive_v32_27:{}},slots:{passive:['passive_v32_27']}}};assert.equal(deriveHpRegenPerSecond(snapshot,defs),.875)});


test('focus increases hit chance only while its approved effect is active',()=>{const x=structuredClone(save);x.s.learned={focus:{value:0}};x.s.effects={hit:{source34:'focus',amount:10,until:Date.now()+10000}};assert.equal(calculateBasicDamage(save,defs,()=>.82).hit,false);assert.equal(calculateBasicDamage(x,defs,()=>.82).hit,true);assert.equal(archerEffect(x,'hit',Date.now()+11000),0);x.s.effects.hit.amount=100;assert.equal(archerEffect(x,'hit'),0)});
test('swift contributes ten percentage points to existing dodge checks',async()=>{const {calculateMonsterHit}=await import('../server/combat-runtime.js');const x=structuredClone(save);x.s.learned={swift:{value:0}};x.s.effects={dodge:{source34:'swift',amount:10,until:Date.now()+10000}};assert.equal(calculateMonsterHit({attack:40},save,defs,'dodge',()=>.10).dodged,false);assert.equal(calculateMonsterHit({attack:40},x,defs,'dodge',()=>.10).dodged,true);assert.equal(calculateMonsterHit({attack:40},x,defs,'none',()=>.10).dodged,false)});
test('attack speed interval stays the same on hits and misses',()=>{const x=structuredClone(save);x.s.equipment.attackSpeed=20;assert.equal(calculateBasicDamage(x,defs,()=>.1).intervalMs,750);assert.equal(calculateBasicDamage(x,defs,()=>.99).intervalMs,750)});


test('fan passive scales from 7 to 15 percent and preserves uniform orb counts',()=>{assert.equal(rollWeaponPassive('fan',0,()=>.071),null);assert.equal(rollWeaponPassive('fan',100,()=>.151),null);for(let i=0;i<5;i++){const rolls=[0,(i+.5)/5,.5];const p=rollWeaponPassive('fan',100,()=>rolls.shift());assert.equal(p.count,i+1);assert.equal(Math.round(p.multiplier*100),15);assert.equal(p.cooldownMs,6500)}});
test('bow weakness uses approved chance, damage and internal cooldown',()=>{assert.equal(rollWeaponPassive('bow',0,()=>.081),null);assert.equal(rollWeaponPassive('bow',100,()=>.201),null);assert.deepEqual(rollWeaponPassive('bow',100,()=>.19),{id:'bow_weakness',multiplier:1.3,cooldownMs:10000});assert.equal(rollWeaponPassive('blade',100,()=>0),null)});


test('blade charge uses handoff gains and full charge plans four or five normal damage hits',()=>{assert.equal(resolveChargedWeapon('blade',0,0,100).charge,5);assert.equal(resolveChargedWeapon('blade',0,100,100,1).charge,23);assert.equal(resolveChargedWeapon('blade',95,0,100).charge,100);let a=resolveChargedWeapon('blade',100,50,100,0,()=>.1);assert.equal(a.activation.count,4);assert.equal(a.activation.intervalMs,240);assert.equal(a.extraDamage,300);assert.equal(resolveChargedWeapon('blade',100,50,100,0,()=>.9).extraDamage,400)});
test('spear triggers at full charge for 95 percent extra basic damage, then resets',()=>{assert.equal(resolveChargedWeapon('spear',0,100,100,1).charge,36);const a=resolveChargedWeapon('spear',94,0,100);assert.equal(a.activation.multiplier,.95);assert.equal(a.extraDamage,95);assert.equal(a.charge,0);assert.equal(resolveChargedWeapon('spear',94,0,0).charge,94);assert.equal(resolveChargedWeapon('fan',100,100,100),null)});

test('bell gauge is active for 20 seconds then has a 20-second lockout',()=>{const a=resolveBellCharge({charge:91},100,true,0,1000);assert.equal(a.charge,0);assert.equal(a.activeUntil,21000);assert.equal(a.cooldownUntil,41000);assert.equal(a.bonus,.07);assert.equal(resolveBellCharge(a,0,true,0,20999).bonus,.03);assert.equal(resolveBellCharge(a,100,true,1,21000).charge,0);assert.equal(resolveBellCharge(a,100,true,1,41000).charge,23);assert.equal(resolveBellCharge({charge:30},100,false,0,1000).charge,30)});


test('weapon fit retains original V64 group rules across all six weapons',()=>{
 const groups=['blade','spear','bow','fan','bell','gourd'];
 const catalog={weapons:Object.fromEntries(groups.map(group=>[group,{group}]))};
 for(const origin of groups)for(const group of groups){
  const expected=origin==='gourd'?(group==='gourd'?1:0):origin===group?1:['blade','spear'].includes(origin)&&['blade','spear'].includes(group)?.8:.5;
  assert.equal(skillWeaponFit({scope:'exclusive',linkedWeapon:origin,weapons:[origin]},catalog.weapons[group],catalog),expected);
  assert.equal(skillWeaponFit({scope:'common',linkedWeapon:origin},catalog.weapons[group],catalog),origin==='gourd'?(group==='gourd'?1:0):1);
 }
});
test('approved An-to-jisinju attack buff is mastery scaled and expires',()=>{
 const now=100000,x={s:{learned:{cleanse:{value:100}},effects:{physicalAttack:{source34:'cleanse',amount:.18,until:now+15000},magicAttack:{source34:'cleanse',amount:.18,until:now+15000}}}};
 assert.ok(Math.abs(approvedAttackBuff(x,false,now)-.18)<1e-8);
 assert.ok(Math.abs(approvedAttackBuff(x,true,now)-.18)<1e-8);
 assert.equal(approvedAttackBuff(x,false,now+15000),0);
 x.s.effects.physicalAttack.amount=.99;assert.equal(approvedAttackBuff(x,false,now),0);
});

test('V64 magic excludes weaponPhysical and attack',()=>{const x=structuredClone(save),d=structuredClone(defs);d.balance.actions.magic={type:'magic',range:'ranged'};d.catalog.weapons.test_fan={group:'fan',action:'magic',training:'도술',coefficient:1.35,intervalMs:1400};x.s.weapon='test_fan';x.s.equipment={weaponPhysical:100,attack:20};assert.equal(deriveCombatStats(x,d).magic,14);assert.equal(calculateBasicDamage(x,d,()=>.1).damage,9)});
test('all forty handoff passive entries obey training and slot checks',()=>{assert.equal(PASSIVE_ROWS.length,40);assert.equal(new Set(PASSIVE_ROWS.map(r=>r[0])).size,40);const x=structuredClone(save);x.s.skills['무술']=40;x.s.learned={passive_v31_01:{value:0}};x.s.slots={passive:['passive_v31_01','passive_v31_01']};assert.equal(deriveCombatBonuses(x,defs).attackSpeedV31,8);assert.equal(calculateBasicDamage(x,defs,()=>.1).intervalMs,900/1.08);x.s.skills['무술']=39;assert.equal(deriveCombatBonuses(x,defs).attackSpeedV31,undefined)});
test('dead player cannot deal basic damage',()=>{const x=structuredClone(save);x.s.hp=0;assert.equal(calculateBasicDamage(x,defs).error,'dead')});
test('defense is applied in one final rounding',()=>{assert.equal(calculateBasicDamage(save,defs,()=>.1,300).damage,9)});
