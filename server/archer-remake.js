// Stable IDs preserve existing learned skill mastery, manuals and active slots.
export const ARCHER_REMAKE=Object.freeze({
  "rapid_arrows": {
    "name": "부적살",
    "effect": "damage",
    "scope": "exclusive",
    "coefficient": 1.8,
    "hits": 1,
    "mp": 10,
    "cooldownMs": 4000,
    "range": 7,
    "target": "single",
    "maxTargets": 1,
    "animation": "attack",
    "projectile": true,
    "description": "단일 대상 · 180% · 1타",
    "timing": [
      300
    ]
  },
  "focus": {
    "name": "불화전",
    "effect": "damage",
    "scope": "exclusive",
    "coefficient": 2.4,
    "hits": 1,
    "mp": 18,
    "cooldownMs": 8000,
    "range": 7,
    "target": "single",
    "maxTargets": 1,
    "animation": "attack",
    "projectile": true,
    "description": "단일 대상 · 240% · 화상 5% × 3회",
    "damageOverTime": {
      "durationMs": 3000,
      "intervalMs": 1000,
      "perHitCoefficient": 0.05
    },
    "timing": [
      630
    ]
  },
  "piercing_arrow": {
    "name": "벼락살",
    "effect": "damage",
    "scope": "exclusive",
    "coefficient": 3.6,
    "hits": 1,
    "mp": 28,
    "cooldownMs": 14000,
    "range": 9,
    "target": "single",
    "maxTargets": 1,
    "animation": "attack",
    "projectile": true,
    "description": "단일 대상 · 360% · 치명타 확률 +20%p",
    "critChanceBonus": 20,
    "timing": [
      440
    ]
  },
  "swift": {
    "name": "신기전",
    "effect": "damage",
    "scope": "exclusive",
    "coefficient": 3.6,
    "hits": 3,
    "mp": 40,
    "cooldownMs": 22000,
    "range": 8,
    "target": "circleTarget",
    "radius": 3,
    "maxTargets": 6,
    "animation": "attack",
    "projectile": true,
    "description": "대상 주변 반경 3칸 · 최대 6마리 · 100%+100%+160%",
    "hitCoefficients": [
      1,
      1,
      1.6
    ],
    "timing": [
      380,
      740,
      1120
    ]
  },
  "meteor_arrows": {
    "name": "바람눈",
    "effect": "buff",
    "scope": "common",
    "coefficient": 0,
    "hits": 1,
    "mp": 30,
    "cooldownMs": 30000,
    "range": 0,
    "target": "self",
    "maxTargets": 1,
    "animation": "cast",
    "projectile": false,
    "description": "명중 +10 · 치명타 확률 +10%p · 공격속도 +15% · 10초",
    "effectKey": "hit",
    "amount": 10,
    "durationMs": 10000,
    "buffBonuses": {
      "pcrit": 10,
      "mcritV31": 10,
      "attackSpeedV31": 15
    },
    "timing": []
  }
});
export function remakeArcherSkill(skill){
 const cfg=ARCHER_REMAKE[skill?.id];if(!cfg)return skill;
 const {timing,...patch}=cfg,out={...skill,...patch,materials:{},weapons:cfg.scope==='common'?[]:['bow'],growth:cfg.effect==='damage'?{effect:'damage',maxBonus:.2}:{effect:'none',maxBonus:0},perHitCoefficient:cfg.coefficient/cfg.hits};
 for(const key of ['effectKey','amount','durationMs','damageOverTime','critChanceBonus','hitCoefficients','buffBonuses','radius','width'])if(!Object.hasOwn(patch,key))delete out[key];
 return out;
}
export function applyArcherRemake(catalog,procRules,procTiming){
 for(const [id,cfg] of Object.entries(ARCHER_REMAKE)){
  const index=catalog.skills?.findIndex(k=>k.id===id)??-1;
  if(index>=0)catalog.skills[index]=remakeArcherSkill(catalog.skills[index]);
  if(procRules[id])Object.assign(procRules[id],{initial:.09,max:.25,group:cfg.effect==='buff'?'support':'attack',cooldownMs:cfg.cooldownMs});
  if(cfg.timing.length)procTiming[id]=cfg.timing.slice();else delete procTiming[id];
  const manual=catalog.items?.['manual_'+id];if(manual)manual.name=cfg.name+' 기술서';
 }
}
