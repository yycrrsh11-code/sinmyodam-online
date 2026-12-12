import {deriveCombatStats} from './combat-stats.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),finite=v=>typeof v==='number'&&Number.isFinite(v);
// Transitional reconciliation: existing local skill expenditure is accepted as a decrease;
// positive changes cannot exceed server-computed natural regeneration.
export function reconcileMana(save,defs,previous,reported,elapsed,alive,ignoreReport=false,now=Date.now()){
 const d=save?.s&&defs?.balance?.formula?deriveCombatStats(save,defs,now):null;
 const maxMp=clamp(finite(d?.mp)?d.mp:finite(previous?.maxMp)?previous.maxMp:finite(reported?.maxMp)?reported.maxMp:0,0,100000000);
 const starting=clamp(finite(previous?.mp)?previous.mp:finite(save?.s?.mp)?save.s.mp:finite(reported?.mp)?reported.mp:0,0,maxMp);
 const regen=alive&&finite(d?.regen)?clamp(d.regen,0,10000)*clamp(finite(elapsed)?elapsed:0,0,2):0;
 const ceiling=clamp(starting+regen,0,maxMp),value=finite(reported?.mp)?clamp(reported.mp,0,maxMp):starting;
 const mp=ignoreReport?ceiling:Math.min(ceiling,value);
 return {mp,maxMp,regen:Math.max(0,mp-starting),reportedMp:finite(reported?.mp)?reported.mp:null};
}
export function availableSkillMp(local,live,maximum){
 if(!finite(local)||!finite(maximum))return 0;
 return clamp(Math.min(local,finite(live)?live:local),0,Math.max(0,maximum));
}
