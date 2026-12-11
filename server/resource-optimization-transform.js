import { Transform } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const replacements = [["function readyV39(){if(!loaded&&Object.keys(MOTION39).filter(k=>!k.includes('_skill_')).every(k=>motionImages39[k]?.complete&&motionImages39[k].naturalWidth)){loaded=true;requestAnimationFrame(loop)}}for(const [key,d] of Object.entries(MOTION39)){if(key.includes('_skill_'))continue;const im=new Image();motionImages39[key]=im;im.onload=readyV39;im.onerror=()=>{$('#error').style.display='block';window.bootErrors?.push('캐릭터 모션 로드 실패: '+key)};im.src=d.src;}readyV39();","function coreMotionKeys39(){return Object.keys(MOTION39).filter(k=>/^[01]_(idle|walk|attack|cast|hit|death)$/.test(k))}\nfunction motionRequest39(key){if(motionImages39[key])return motionImages39[key];const data=MOTION39[key];if(!data)return null;const im=new Image();motionImages39[key]=im;im.onload=readyV39;im.onerror=()=>{window.bootErrors?.push('캐릭터 모션 로드 실패: '+key);readyV39()};im.src=data.src;return im}\nfunction readyV39(){if(!loaded&&coreMotionKeys39().every(k=>motionImages39[k]?.complete)){loaded=true;requestAnimationFrame(loop)}}\nfor(const key of coreMotionKeys39())motionRequest39(key);readyV39();"],["const im=motionImages39[a.key];if(!im?.complete||!im.naturalWidth)return;","let im=motionImages39[a.key]||motionRequest39(a.key);\nif(!im?.complete||!im.naturalWidth){\n const generic=motionSelection39(gender,dir,act,elapsed,row,exact,null,false);\n im=motionImages39[generic.key];\n if(im?.complete&&im.naturalWidth)a=generic;\n else{\n  const idle=motionSelection39(gender,dir,'idle',elapsed,row,exact,null,false);\n  im=motionImages39[idle.key];a=idle;\n  if(!im?.complete||!im.naturalWidth){\n   const alternate=motionSelection39(gender===1?0:1,dir,'idle',elapsed,row,exact,null,false);\n   im=motionImages39[alternate.key];if(im?.complete&&im.naturalWidth)a=alternate;\n  }\n }\n if(!im?.complete||!im.naturalWidth)return;\n}"]];

export function patchResourceOptimizationStream(source, onMismatch = console.error) {
  const decoder = new StringDecoder('utf8');
  let pending = '';
  const replaced = new Map(replacements.map(([needle]) => [needle, 0]));
  const max = Math.max(...replacements.map(([needle]) => needle.length));
  return source.pipe(new Transform({
    transform(chunk, encoding, callback) {
      pending += decoder.write(chunk);
      const safe = Math.max(0, pending.length - max + 1);
      let output = '', cursor = 0;
      while (cursor < safe) {
        let nextIndex = safe, selected = null;
        for (const [needle, value] of replacements) {
          const index = pending.indexOf(needle, cursor);
          if (index >= cursor && index < nextIndex && index + needle.length <= pending.length) {
            nextIndex = index;
            selected = [needle, value];
          }
        }
        if (!selected) {
          output += pending.slice(cursor, safe);
          cursor = safe;
          break;
        }
        const [needle, value] = selected;
        output += pending.slice(cursor, nextIndex) + value;
        cursor = nextIndex + needle.length;
        replaced.set(needle, replaced.get(needle) + 1);
      }
      this.push(output);
      pending = pending.slice(cursor);
      callback();
    },
    flush(callback) {
      pending += decoder.end();
      for (const [needle, value] of replacements) {
        let count = 0, at = 0;
        while ((at = pending.indexOf(needle, at)) !== -1) {
          count++;
          at += needle.length;
        }
        if (count) {
          pending = pending.split(needle).join(value);
          replaced.set(needle, replaced.get(needle) + count);
        }
      }
      const counts = Object.fromEntries(replaced);
      if (Object.values(counts).some(count => count !== 1)) onMismatch('Resource optimization patch mismatch', counts);
      this.push(pending);
      callback();
    }
  }));
}
