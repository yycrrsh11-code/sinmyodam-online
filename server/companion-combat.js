import {companionRoster} from './companion-runtime.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const pos=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y),distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function companionAttackBudget(companion,special,state={},now=Date.now(),fury=0){
 const q=special,raw=Math.max(0,num(companion.attack))*(1+clamp(num(fury),0,.2)),every=Math.max(2,Math.floor(num(q.every,4))),mult=Math.max(1,num(q.mult,1)),count=Math.max(0,Math.floor(num(state.count)))%every;
 const triggered=count===every-1&&now>=num(state.nextSpecial);
 if(q.boss38)return {special:triggered,raw:raw*(triggered?mult:1),state:{count:triggered?0:Math.min(every-1,count+1),reserve:0,nextSpecial:triggered?now+num(q.cooldown38):num(state.nextSpecial)}};
 const reserve=Math.max(0,num(state.reserve)),cut=(mult-1)/(every-1),amount=triggered?raw+Math.min(reserve,raw*(mult-1)):raw*(1-cut);
 return {special:triggered,raw:Math.max(0,amount),state:{count:(count+1)%every,reserve:triggered?0:Math.min(raw*(mult-1),reserve+raw-amount),nextSpecial:0}};
}
export function companionDamage(raw,defense,balance,hitIndex=1,cumulative=false){
 const d=Math.max(0,num(defense)),constant=Math.max(1,num(balance?.formula?.defConstant,300)),cap=clamp(num(balance?.caps?.reduction,70)/100,0,1),effective=Math.max(0,raw)*(1-clamp(d/(d+constant),0,cap));
 return cumulative?Math.floor(effective*hitIndex+1e-7)-Math.floor(effective*(hitIndex-1)+1e-7):Math.floor(effective+1e-9);
}
export function planCompanionStrike(companion,q,budget,primary,nearby,balance){
 if(!primary||!(primary.hp>0)||!pos(primary)||!(budget.raw>0))return [];
 const amount=budget.raw,rows=[],multi=(n,delay,step,ratio=1/n)=>{for(let i=0;i<n;i++)rows.push({target:primary,delay:delay+i*step,index:i+1,raw:amount*ratio})};
 const area=(n,delay,full)=>{const candidates=[...new Map(nearby.filter(v=>v.id!==primary.id&&v.hp>0&&pos(v)&&distance(v,primary)<=num(q.radius)).map(v=>[v.id,v])).values()].sort((a,b)=>distance(a,primary)-distance(b,primary)).slice(0,Math.max(0,n-1)),targets=[primary,...candidates];targets.forEach((target,i)=>rows.push({target,delay,index:i+1,raw:amount*(full||targets.length===1?1:i===0?.65:.35/(targets.length-1))}))};
 const id=companion.monsterId;
 if(!budget.special)rows.push({target:primary,delay:0,index:1,raw:amount});
 else if(q.boss38&&id==='monster_36')multi(3,160,380);
 else if(q.boss38&&id==='monster_37')multi(3,480,300);
 else if(q.boss38&&id==='monster_38')area(4,620,true);
 else if(q.boss38&&id==='monster_39')multi(9,520,160);
 else if(q.kind==='area')area(Math.max(1,Math.floor(num(q.count,1))),0,!!q.boss38);
 else if(['multi','poison'].includes(q.kind)&&q.count>1){const n=Math.floor(q.count),first=q.kind==='poison'?.4:1/n;rows.push({target:primary,delay:0,index:1,raw:amount*first});for(let i=1;i<n;i++)rows.push({target:primary,delay:i*(q.kind==='poison'?350:120),index:i+1,raw:amount*(1-first)/(n-1)})}
 else rows.push({target:primary,delay:0,index:1,raw:amount});
 return rows.map(v=>({...v,damage:companionDamage(v.raw,q.damageType==='magic'?(v.target.magicDefense??v.target.defense):(v.target.physicalDefense??v.target.defense),balance,v.index,id==='monster_39'&&budget.special),name:budget.special?q.name:null,kind:budget.special?q.kind:'basic'})).filter(v=>v.damage>0);
}
export function eligibleCompanionStrike(save,defs,owner,petId,source,target,now=Date.now()){
 if(!save?.s||!pos(owner)||!pos(source)||!pos(target)||!(owner.hp>0)||owner.zoneId==='village'||target.zoneId!==owner.zoneId||!(target.hp>0)||distance(owner,target)>12||distance(owner,source)>12)return null;
 const p=Object.values(save.s.tamingV32?.owned||{}).find(a=>a?.id===petId),c=companionRoster(save,defs,now).companions.find(a=>a.id===petId&&a.active),q=c&&defs.companions?.[c.monsterId]?.special;
 if(!p||!c||!q||save.s.tamingV32?.channel||!(p.loyalty>0)||!['follow','attack','protect'].includes(p.mode)||distance(source,target)>num(q.reach))return null;
 return {companion:c,source:p,special:q};
}
export function companionIncomingDamage(monster,companion,balance,{guard=0,specialGuard=0,defBuff=0,weakness=0}={}){
 const stat=Math.max(0,num(monster.attackType==='magic'?companion.magicDefense:companion.defense))*(1+Math.max(0,num(defBuff))),cap=clamp(num(balance?.caps?.reduction,70)/100,0,1),def=clamp(stat/(stat+Math.max(1,num(balance?.formula?.defConstant,300))),0,cap);
 const reduction=1-(1-def)*(1-clamp(num(companion.reduction),0,1))*(1-clamp(num(guard),0,.2))*(1-clamp(num(specialGuard),0,.2));
 return Math.max(1,Math.round(Math.max(0,num(monster.attack))*(1-clamp(num(weakness),0,.2))*(1-clamp(reduction,0,cap))));
}
export function createCompanionAggro(){
 const rows=new Map(),decay=(v,t)=>v?v.amount*Math.pow(.5,Math.max(0,t-v.at)/6000):0,key=(zone,id,death)=>JSON.stringify([zone,id,death]);
 const get=(zone,id,death,t)=>{const k=key(zone,id,death);let row=rows.get(k);if(!row){row={scores:new Map(),targets:new Map(),at:t};rows.set(k,row)}row.at=t;if(rows.size>4096){for(const [k,v] of rows)if(t-v.at>60000)rows.delete(k);while(rows.size>4096)rows.delete(rows.keys().next().value)}return row};
 return {
  add(zone,id,death,owner,actor,amount,t){if(!zone||!id||!owner||!actor||!(amount>0)||!Number.isFinite(amount))return;const row=get(zone,id,death,t),k=JSON.stringify([owner,actor]);row.scores.set(k,{amount:decay(row.scores.get(k),t)+amount,at:t});if(row.scores.size>64)row.scores.delete(row.scores.keys().next().value)},
  choose(zone,id,death,owner,candidates,t){if(!candidates.length)return null;const row=get(zone,id,death,t),score=c=>decay(row.scores.get(JSON.stringify([owner,c.id])),t),prev=row.targets.get(owner)||{id:'player',changed:-Infinity};let current=candidates.find(c=>c.id===prev.id),best=candidates[0];for(const c of candidates)if(score(c)>score(best))best=c;if(!current||best.id!==current.id&&t-prev.changed>=750&&score(best)>score(current)*1.15){current=best;row.targets.set(owner,{id:best.id,changed:t})}return current},
  clear(zone,id,death){rows.delete(key(zone,id,death))}
 };
}
