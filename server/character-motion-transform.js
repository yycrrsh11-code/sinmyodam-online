import { Transform } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const oldMotionSelection = "function motionSelection39(gender,dir,act,elapsed,row,exact,weapon,skillCast=false){const sex39=gender===1?1:0,face=Number.isInteger(exact)&&exact>=0&&exact<8?exact:rowV5(dir,row),r=spriteRows42[face];const motion=(act==='attack'||act==='cast')&&motionWeapons39[weapon]?(skillCast?'skill_':'')+motionWeapons39[weapon]:MOTION39[sex39+'_'+act]?act:'idle';const key=sex39+'_'+motion,count=MOTION39[key].cols,fps=(cfg[act]||cfg.idle)[2];let i=Math.max(0,Math.floor(elapsed*fps));i=act==='idle'||act==='walk'?i%count:Math.min(count-1,i);let rr=r,flip=sex39===1&&motion==='walk'&&r===1;if(sex39===1&&r===5){if(motion==='walk'&&i===5)i=1;else if(motion==='attack'&&i>=3){rr=3;flip=true;}else if(['spear','fan'].includes(motion)&&i===5)i=0;}const clipped49=MOTION_SAFE49[key]?.[rr*count+i];if(Number.isInteger(clipped49)&&clipped49>=0&&clipped49<count)i=clipped49;return {key,row:rr,frame:i,count,face,sex:sex39,flip,restored49:Number.isInteger(clipped49)};}";
const newMotionSelection = "function motionSelection39(gender,dir,act,elapsed,row,exact,weapon,skillCast=false){const sex39=gender===1?1:0,face=Number.isInteger(exact)&&exact>=0&&exact<8?exact:rowV5(dir,row),r=spriteRows42[face];const motion=(act==='attack'||act==='cast')&&motionWeapons39[weapon]?(skillCast?'skill_':'')+motionWeapons39[weapon]:MOTION39[sex39+'_'+act]?act:'idle';const key=sex39+'_'+motion,femaleGrid=sex39===1&&!skillCast&&['idle','walk','attack','cast','hit','death'].includes(act),count=femaleGrid?({idle:1,walk:4,attack:4,cast:4,hit:2,death:4}[act]||1):MOTION39[key].cols,fps=(cfg[act]||cfg.idle)[2];let i=Math.max(0,Math.floor(elapsed*fps));i=act==='idle'||act==='walk'?i%count:Math.min(count-1,i);let rr=r,flip=sex39===1&&motion==='walk'&&r===1;if(femaleGrid){const wi=['sword','bell','bow','spear','fan','gourd'].indexOf(motionWeapons39[weapon]||'sword');rr=act==='death'?face:Math.max(0,wi)*8+face;flip=false;}else if(sex39===1&&r===5){if(motion==='walk'&&i===5)i=1;else if(motion==='attack'&&i>=3){rr=3;flip=true;}else if(['spear','fan'].includes(motion)&&i===5)i=0;}const clipped49=femaleGrid?null:MOTION_SAFE49[key]?.[rr*count+i];if(Number.isInteger(clipped49)&&clipped49>=0&&clipped49<count)i=clipped49;return {key,row:rr,frame:i,count,face,sex:sex39,flip,cell:femaleGrid?181:200,restored49:Number.isInteger(clipped49)}};";
const weaponAttackSelection = newMotionSelection
  .replace("const motion=(act==='attack'||act==='cast')&&motionWeapons39[weapon]?(skillCast?'skill_':'')+motionWeapons39[weapon]:MOTION39[sex39+'_'+act]?act:'idle';", "const motion=(act==='attack'||act==='cast')?(motionWeapons39[weapon]||'sword'):MOTION39[sex39+'_'+act]?act:'idle';")
  .replace("femaleGrid=sex39===1&&!skillCast&&['idle','walk','attack','cast','hit','death'].includes(act)", "motionGrid=['idle','walk','attack','cast','hit'].includes(act)||sex39===1&&act==='death'")
  .replaceAll('femaleGrid', 'motionGrid');
const replacements = [
  [oldMotionSelection, weaponAttackSelection],
  ["const pad=4,cell=200,padDraw=pad*size/192;", "const pad=4,cell=Number(im.dataset.smdCell)||200,padDraw=pad*size/192;"],
  ["if(skillCast)preloadSkill55(gender,weapon);", "if(skillCast)skillCast=false;"],
  ["preloadSkill55(j.character?.sex??sex,j.weapon);", ""],
  ["oldVisualAction((e.animation||(basic?j.weapons[j.weapon]?.animation:k?.animation))||'cast');p.skillMotion55=!basic;weaponRig.start(performance.now(),!e.crossWeapon34&&!basic&&k?.scope==='common');", "const attackFrames=4,attackDuration=attackFrames/cfg.attack[2];if(p.act!=='attack'||p.t>=attackDuration)oldVisualAction('attack');p.skillMotion55=false;if(!window.__smdBladeComboMotionBound){window.__smdBladeComboMotionBound=true;window.addEventListener('smd-blade-combo-hit',()=>{if(equippedWeapon!=='test_sword'||p.act==='death')return;oldVisualAction('attack');p.t=0;p.skillMotion55=false;weaponRig.start(performance.now(),false);});}const attackElapsed=Number(j.life?.now)-Number(e.at);if(Number.isFinite(attackElapsed)&&attackElapsed>0)p.t=Math.min(attackDuration,attackElapsed/1000);weaponRig.start(performance.now(),false);"],
  ["async function request(q){if(q&&worldData){", "async function request(q){if(q&&p.act==='attack'&&p.t<4/cfg.attack[2]&&(['basic','use','skill','tech','cast','ability'].includes(q.kind)||q.kind==='act'&&['attack','cast'].includes(q.key)))return;if(q&&worldData){"],
  ["function action(a){if(a==='revive')", "function action(a){if(a==='cast')a='attack';if(a==='revive')"],
  ["if(p.act==='death'||p.t<cfg[p.act][1]/cfg[p.act][2])return;", "if(p.act==='death'||p.t<(p.act==='attack'?4:cfg[p.act][1])/cfg[p.act][2])return;"],
];

export function patchCharacterMotionStream(source, onMismatch = console.error) {
  return source;
  const decoder = new StringDecoder('utf8');
  let pending = '';
  const replaced = new Map(replacements.map(([needle]) => [needle, 0]));
  const max = Math.max(...replacements.map(([needle]) => needle.length));
  return source.pipe(new Transform({
    transform(chunk, encoding, callback) {
      pending += decoder.write(chunk);
      const safe = Math.max(0, pending.length - max + 1);
      if (safe) {
        let output = '';
        let cursor = 0;
        while (cursor < safe) {
          let nextIndex = safe;
          let selected = null;
          for (const [needle, value] of replacements) {
            const index = pending.indexOf(needle, cursor);
            if (index >= cursor && index < nextIndex && index < safe && index + needle.length <= pending.length) {
              nextIndex = index;
              selected = [needle, value];
            }
          }
          if (!selected) {
            output += pending.slice(cursor, safe);
            break;
          }
          const [needle, value] = selected;
          output += pending.slice(cursor, nextIndex) + value;
          cursor = nextIndex + needle.length;
          replaced.set(needle, replaced.get(needle) + 1);
        }
        this.push(output);
        pending = pending.slice(Math.max(safe, cursor));
      }
      callback();
    },
    flush(callback) {
      pending += decoder.end();
      for (const [needle, value] of replacements) {
        const count = pending.split(needle).length - 1;
        if (count) {
          pending = pending.split(needle).join(value);
          replaced.set(needle, replaced.get(needle) + count);
        }
      }
      if ([...replaced.values()].some(count => count !== 1)) {
        onMismatch('Character motion patch mismatch', Object.fromEntries(replaced));
      }
      this.push(pending);
      callback();
    },
  }));
}

// The V64 game bundle has no lexical variable named "monsters".
// Use the latest server-backed world snapshot for the optional environment tick.
export function patchMonstersReferenceStream(source) {
  const needle = "window.smdEnvironment?.applyToMonsters(monsters);";
  const replacement = "window.smdEnvironment?.applyToMonsters(window.latestView125?.world?.monsters||[]);";
  const decoder = new StringDecoder('utf8');
  let pending = '';
  return source.pipe(new Transform({
    transform(chunk, encoding, callback) {
      pending += decoder.write(chunk);
      const safe = Math.max(0, pending.length - needle.length + 1);
      let cursor = 0, out = '';
      while (true) {
        const at = pending.indexOf(needle, cursor);
        if (at < 0 || at >= safe) break;
        out += pending.slice(cursor, at) + replacement;
        cursor = at + needle.length;
      }
      const end = Math.max(safe, cursor);
      out += pending.slice(cursor, end);
      this.push(out);
      pending = pending.slice(end);
      callback();
    },
    flush(callback) {
      pending += decoder.end();
      this.push(pending.split(needle).join(replacement));
      callback();
    }
  }));
}
