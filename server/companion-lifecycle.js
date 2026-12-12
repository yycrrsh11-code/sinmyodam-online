import {COMPANION_SUPPORT,companionRoster,companionSupportTargets} from './companion-runtime.js';
import {deriveCombatStats} from './combat-stats.js';
import {companionIncomingDamage} from './companion-combat.js';
// V64 supportCastV32 uses 1470, not the V35 companion stat reference of 1700.
export const SUPPORT_REFERENCE_HP=1470;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),num=v=>Number.isFinite(v)?v:0;
const clone=v=>JSON.parse(JSON.stringify(v));
const locate=(save,id)=>Object.entries(save?.s?.tamingV32?.owned||{}).find(([,p])=>p?.id===id);
const heal=(p,c,amount)=>{if(!p||!(p.hp>0)||!(amount>0))return 0;const before=Math.min(c.maxHp,p.hp);p.hp=Math.min(c.maxHp,before+amount*(1+Math.max(0,num(c.healBonus))));return p.hp-before};
function rejected(save,reason){return {success:false,reason,save}}
export function planCompanionSupport(save,defs,id,now=Date.now()){
 const cfg=Object.hasOwn(COMPANION_SUPPORT,id)?COMPANION_SUPPORT[id]:null,s=save?.s;
 if(!cfg||!s||!defs?.balance?.formula||!Number.isFinite(now))return rejected(save,'invalid');
 const mastery=s.learned?.[id]?.value;
 if(!Number.isFinite(mastery)||mastery<0||mastery>100)return rejected(save,'mastery');
 const targetIds=companionSupportTargets(save,defs,id,now);
 if(!targetIds.length)return rejected(save,'no-target');
 const d=deriveCombatStats(save,defs,now),b=d.b,f=defs.balance.formula;
 const mp=cfg.mp*(1-clamp(num(b.skillMpReduction),0,.9)),training=clamp(num(s.skills?.['요괴술']),0,100),scale=(f.skillBase+training*f.skillSlope)/1.5*(1+mastery*.002);
 if(!Number.isFinite(scale)||scale<=0||!Number.isFinite(mp)||!Number.isFinite(s.mp)||s.mp<mp)return rejected(save,'mana');
 const next=clone(save),ns=next.s,roster=companionRoster(next,defs,now).companions;
 const targets=targetIds.map(id=>({c:roster.find(p=>p.id===id),p:locate(next,id)?.[1]})).filter(v=>v.c?.active&&v.p?.hp>0);
 if(!targets.length)return rejected(save,'no-target');
 const results=[];
 if(id==='summon_yokai'||id==='hundred_ghosts'){
  const budget=SUPPORT_REFERENCE_HP*cfg.heal*scale,totalMissing=targets.reduce((n,v)=>n+Math.max(0,v.c.maxHp-v.c.hp),0);
  for(const {p,c} of targets){const amount=heal(p,c,budget*Math.max(0,c.maxHp-c.hp)/Math.max(1,totalMissing));if(amount>0)results.push({targetId:p.id,amount,outcome:'heal',hp:p.hp,maxHp:c.maxHp})}
  if(!results.length)return rejected(save,'full-health');
 }else if(id==='yoki_bolt'){
  const {p}=targets[0];p.hot={until:now+cfg.duration,next:now+1000,amount:SUPPORT_REFERENCE_HP*cfg.heal*scale/5};
 }else if(id==='command_yokai'){
  for(const {p} of targets){p.furyUntil=now+cfg.duration;p.fury=cfg.amount}
 }else if(id==='empower_yokai'){
  for(const {p} of targets){p.guardUntil=now+cfg.duration;p.guard=cfg.amount}
 }
 const cooldown=now+Math.round(cfg.cd*(1-clamp(num(d.cooldownReduction),0,100)/100)*(1-clamp(num(b.procCooldownV32),0,.9)));
 ns.mp-=mp;ns.cooldowns??={};ns.cooldowns[id]=cooldown;ns.lastCombat=now;
 return {success:true,save:next,id,targetIds:targets.map(v=>v.p.id),results,mpCost:mp,cooldownUntil:cooldown,at:now};
}
// Mirrors original active-companion-only HoT processing. Each due tick is consumed at most once.
export function processCompanionRecovery(save,defs,now=Date.now()){
 if(!save?.s||!Number.isFinite(now))return {save,results:[]};
 const next=clone(save),results=[];
 for(const c of companionRoster(next,defs,now).companions){
  if(!c.active)continue;const p=locate(next,c.id)?.[1],h=p?.hot;if(!h)continue;
  if(!Number.isFinite(h.until)||!Number.isFinite(h.next)||!Number.isFinite(h.amount)||h.amount<=0||h.until<now||h.until-now>5000){delete p.hot;continue}
  if(h.next>now)continue;
  const amount=heal(p,c,h.amount);if(amount>0)results.push({targetId:p.id,amount,outcome:'heal',hp:p.hp,maxHp:c.maxHp});
  h.next=now+1000;if(now>=h.until)delete p.hot;
 }
 return {save:next,results};
}
// The caller must supply a server-selected attacker and enforce its attack cooldown and world reach.
export function applyCompanionIncoming(save,defs,petId,monster,now=Date.now()){
 if(!save?.s||!defs?.balance||!Number.isFinite(monster?.attack)||monster.attack<=0||!Number.isFinite(now))return rejected(save,'invalid');
 const c=companionRoster(save,defs,now).companions.find(v=>v.id===petId&&v.active),found=locate(save,petId);
 if(!c||!found)return rejected(save,'inactive');
 const next=clone(save),[key,p]=locate(next,petId),guard=p.guardUntil>now?clamp(num(p.guard),0,.2):0,special=p.specialGuard35?.until>now?p.specialGuard35:{};
 const damage=companionIncomingDamage(monster,c,defs.balance,{guard,specialGuard:clamp(num(special.reduction),0,.2),defBuff:Math.max(0,num(special.defBuff38)),weakness:clamp(num(monster.weakness),0,.2)});
 const before=c.hp;p.hp=Math.max(0,before-damage);
 const result={targetId:petId,monsterId:p.monsterId,amount:before-p.hp,hp:p.hp,maxHp:c.maxHp,outcome:'hurt',dead:p.hp<=0};
 if(result.dead){delete next.s.tamingV32.owned[key];next.s.tamingV32.notice=c.name+' 사망 · 영구 소멸';next.s.tamingV32.noticeAt=now}
 return {success:true,save:next,result};
}
// Candidates are only admitted if the caller's world collision and attack range checks have passed.
export function chooseCompanionRecipient(aggro,save,defs,owner,monster,canAttack,now=Date.now()){
 if(!owner||owner.hp<=0||!monster||monster.hp<=0||owner.zoneId!==monster.zoneId||typeof canAttack!=='function')return null;
 const candidates=[];
 if(canAttack(owner,monster))candidates.push({id:'player',x:owner.x,y:owner.y});
 for(const c of companionRoster(save,defs,now).companions){
  if(!c.active)continue;const p=locate(save,c.id)?.[1];
  if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&canAttack(p,monster))candidates.push({id:p.id,x:p.x,y:p.y});
 }
 return aggro.choose(owner.zoneId,String(monster.id),Number(monster.deathCount)||0,String(owner.id),candidates,now);
}
