import {deriveCombatBonuses,blessing} from './combat-stats.js';
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v)),n=v=>typeof v==='number'&&Number.isFinite(v)?v:0;
export const COMPANION_SUPPORT=Object.freeze({
 summon_yokai:{name:'생기수',req:0,mp:10,cd:5000,rate:.22,max:.38,heal:.18},
 yoki_bolt:{name:'영약',req:15,mp:16,cd:11000,rate:.15,max:.28,heal:.25,duration:5000},
 command_yokai:{name:'야성 촉진',req:35,mp:20,cd:18000,rate:.12,max:.24,amount:.20,duration:10000},
 empower_yokai:{name:'수호령',req:55,mp:24,cd:22000,rate:.10,max:.20,amount:.20,duration:10000},
 hundred_ghosts:{name:'만수회생',req:80,mp:38,cd:30000,rate:.07,max:.15,heal:.65}
});
export function companionCatalog(profiles,reference,specials){
 const result={};
 for(const [id,q] of Object.entries(specials||{})){
  const t=profiles?.[id]?.tameRuleV3;if(!t||t.tame_status!=='허용'||!Number.isFinite(q.baseAttack38))continue;
  const req=Number(t.required_taming),slots=Number(t.slots);if(!Number.isInteger(req)||req<0||!Number.isInteger(slots)||slots<1||slots>5)continue;
  result[id]={name:t.name_match,required:req,slots,chance:Number(t.base_success_pct_trial)/100,seconds:Number(t.channel_seconds),base:{hp:Math.round(reference.hp*q.hpPct/100),attack:q.baseAttack38,defense:reference.pdef*q.defPct/100,magicDefense:reference.mdef*q.mdefPct/100,intervalMs:q.intervalMs},special:q};
 }return result;
}
export function companionCapacity(save){return Math.min(5,1+Math.floor(clamp(n(save?.s?.skills?.['요괴술']),0,100)/20))}
export function companionRoster(save,defs,now=Date.now()){
 const s=save?.s||{},catalog=defs?.companions||{},skill=clamp(n(s.skills?.['요괴술']),0,100),capacity=companionCapacity(save),equipped=s.weapon==='test_gourd',b=deriveCombatBonuses(save,defs,now),f=.5+.005*skill;
 let remaining=capacity,used=0;const companions=[];
 for(const p of Object.values(s.tamingV32?.owned||{})){
  const c=catalog[p?.monsterId];if(!c||typeof p?.id!=='string'||!Number.isFinite(p.hp))continue;
  const maxHp=Math.max(1,Math.round(c.base.hp*f*(1+(equipped?n(s.equipment?.animalHpV31)+n(b.animalHpV31):0)))),hp=Math.max(0,Math.min(p.hp,maxHp)),alive=hp>0&&!p.stabled;
  if(alive)used+=c.slots;
  const active=alive&&equipped&&n(s.hp)>0&&skill>=c.required&&remaining>=c.slots;if(active)remaining-=c.slots;
  companions.push({id:p.id,monsterId:p.monsterId,name:c.name,slots:c.slots,hp,maxHp,active,stabled:!!p.stabled,attack:c.base.attack*f*(1+(equipped?n(s.equipment?.animalAttackV31)+n(b.animalAttackV31):0))*(1+(equipped?blessing(save,'만수'):0)),defense:c.base.defense*f,magicDefense:c.base.magicDefense*f,intervalMs:c.base.intervalMs,healBonus:equipped?n(s.equipment?.animalHealV31)+n(b.animalHealV31):0,reduction:equipped?n(b.animalReductionV32):0});
 }return {skill,capacity,used,equipped,companions};
}
export function companionSupportTargets(save,defs,id,now=Date.now()){
 const s=save?.s||{},cfg=COMPANION_SUPPORT[id],roster=companionRoster(save,defs,now),owned=s.tamingV32?.owned||{},pos=s.life?.pos;
 if(!cfg||!roster.equipped||roster.skill<cfg.req||!s.learned?.[id]||!(s.slots?.active||[]).includes(id)||s.proc138?.enabled?.[id]===false||!Number.isFinite(pos?.x)||!Number.isFinite(pos?.y)||n(s.cooldowns?.[id])>now)return [];
 const mp=cfg.mp*(1-clamp(n(deriveCombatBonuses(save,defs,now).skillMpReduction),0,.9));if(!Number.isFinite(s.mp)||s.mp<mp)return [];
 const candidates=roster.companions.filter(p=>p.active).map(p=>({...p,source:Object.values(owned).find(q=>q?.id===p.id)})).filter(p=>Number.isFinite(p.source?.x)&&Number.isFinite(p.source?.y)&&Math.hypot(p.source.x-pos.x,p.source.y-pos.y)<=10);
 if(['summon_yokai','yoki_bolt','hundred_ghosts'].includes(id)){const filtered=candidates.filter(p=>p.hp/p.maxHp<(id==='hundred_ghosts'?.82:.75)&&!(id==='yoki_bolt'&&n(p.source.hot?.until)>now)).sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp);return (id==='hundred_ghosts'?filtered:filtered.slice(0,1)).map(p=>p.id)}
 if(id==='command_yokai')return candidates.filter(p=>['follow','attack','protect'].includes(p.source.mode)&&p.source.inCombat&&n(p.source.furyUntil)<=now).map(p=>p.id);
 return candidates.filter(p=>p.source.inCombat&&n(p.source.guardUntil)<=now).map(p=>p.id);
}
