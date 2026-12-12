import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

function readJsonAfter(source,marker){
  const markerAt=source.indexOf(marker);if(markerAt<0)throw Error(`게임 정의를 찾을 수 없습니다: ${marker}`);
  const start=source.indexOf('{',markerAt+marker.length);if(start<0)throw Error(`게임 정의 JSON이 없습니다: ${marker}`);
  let depth=0,string=false,escape=false;
  for(let i=start;i<source.length;i++){
    const c=source[i];
    if(string){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')string=false;continue}
    if(c==='"'){string=true;continue}
    if(c==='{')depth++;
    else if(c==='}'&&--depth===0)return JSON.parse(source.slice(start,i+1));
  }
  throw Error(`게임 정의 JSON이 끝나지 않았습니다: ${marker}`);
}

export function parseGameDefinitions(source){
  const content=readJsonAfter(source,'const CONTENT123=');
  const meta=readJsonAfter(source,'const OFFLINE_META=');
  const profileMarker='factories["./balance.json"]=(r,m)=>{m.exports=';
  const balance=readJsonAfter(source,profileMarker);
  const catalog=readJsonAfter(source,'factories["./catalog.json"]=(r,m)=>{m.exports=');
  const equipment=readJsonAfter(source,'factories["./equipment.json"]=(r,m)=>{m.exports=');
  const procAt=source.indexOf('const PROC138=Object.freeze(Object.fromEntries(Object.entries({');
  const procEnd=procAt<0?-1:source.indexOf('const PROC_TOKEN138',procAt);
  const procSource=procAt>=0&&procEnd>procAt?source.slice(procAt,procEnd):'';
  const procRules=Object.fromEntries([...procSource.matchAll(/([A-Za-z0-9_]+):\[\s*((?:\d+(?:\.\d*)?|\.\d+))\s*,\s*((?:\d+(?:\.\d*)?|\.\d+))\s*,\s*(\d+)\s*,'([^']+)','([^']+)'\]/g)].map(m=>[m[1],{initial:Number(m[2]),max:Number(m[3]),cooldownMs:Number(m[4]),trigger:m[5],group:m[6]}]));
  for(const id of ['rapid_arrows','focus','piercing_arrow','swift','meteor_arrows'])if(procRules[id])Object.assign(procRules[id],{initial:.09,max:.25});
  const chuksa=catalog.skills?.find(k=>k.id==='whirlwind');if(chuksa)chuksa.name='축사경';
  const chuksaManual=catalog.items?.manual_whirlwind;if(chuksaManual)chuksaManual.name='축사경 기술서';
  const focus=catalog.skills?.find(k=>k.id==='focus');if(focus)Object.assign(focus,{effectKey:'hit',amount:10,durationMs:20000});
  const swift=catalog.skills?.find(k=>k.id==='swift');if(swift)Object.assign(swift,{effectKey:'dodge',amount:10,durationMs:20000});
  const spawns=(meta.spawns||[]).flatMap(s=>{
    const p=content.profiles?.[s.monsterId];if(!p||typeof s.id!=='string')return[];
    return [{id:s.id,zoneId:String(s.region||'field'),monsterId:s.monsterId,name:String(meta.assets?.[s.monsterId]?.name||s.monsterId),x:Number(s.x),y:Number(s.y),respawnMs:Math.max(5000,Math.min(120000,Number(s.respawnMs)||15000))}];
  }).filter(s=>Number.isFinite(s.x)&&Number.isFinite(s.y));
  const profiles=Object.entries(content.profiles||{}).map(([id,p])=>({id,hp:Number(p.hp),attack:Number(p.attack),defense:Number(p.defense),risk:Number(p.risk)||0,intervalMs:Math.max(500,Math.min(30000,Number(p.intervalMs)||2400)),attackRange:Math.max(.5,Math.min(12,Number(p.attackRange)||1.5)),attackType:p.attackType||([2,5,6,7,10,11,14,22,26,28,29,37,38,39].includes(Number(id.split('_').pop()))?'magic':'physical'),rank:String(p.rankV3||'일반'),category:String(p.category||'other')})).filter(p=>Number.isFinite(p.hp)&&p.hp>0&&Number.isFinite(p.attack)&&Number.isFinite(p.defense));
  return {profiles,spawns,balance,catalog,equipment,procRules};
}

export async function loadGameDefinitions(root){
  const source=await readFile(resolve(root,'client/game.html'),'utf8');
  return parseGameDefinitions(source);
}
