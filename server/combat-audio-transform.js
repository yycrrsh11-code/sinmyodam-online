import { Transform } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const replacements = [
  [
    "let binary=atob(def.data.split(\",\")[1]),data=Uint8Array.from(binary,ch=>ch.charCodeAt(0)).buffer;buffers.set(key,await ctx.decodeAudioData(data))",
    "let data;if(/^data:/i.test(def.data)){let binary=atob(def.data.split(\",\")[1]);data=Uint8Array.from(binary,ch=>ch.charCodeAt(0)).buffer}else{let response=await (window.__smdNativeFetch||window.fetch.bind(window))(def.data);if(!response.ok)throw Error('SFX HTTP '+response.status);data=await response.arrayBuffer()}buffers.set(key,await ctx.decodeAudioData(data))"
  ],
  [
    "if(hits.length)play(conf.impact,'confirmed-impact:'+e.id);",
    "if(hits.length&&!(window.__smdWorldSocket?.ready&&Object.values(localRequire('./catalog.json').weapons).some(w=>w.basicId===e.id)))play(conf.impact,'confirmed-impact:'+e.id);"
  ],
  [
    "window.sfx123={ingest",
    "const confirmedBasics=new Map();function confirmBasic(e){if(!e?.requestId||!e.basicHit||!(Number(e.basicAppliedDamage??e.basicDamage)>0))return false;const id=String(e.requestId);if(confirmedBasics.has(id))return false;const at=performance.now();confirmedBasics.set(id,at);while(confirmedBasics.size>256)confirmedBasics.delete(confirmedBasics.keys().next().value);if(!enabled||document.hidden)return false;const cat=localRequire('./catalog.json'),w=Object.values(cat.weapons).find(w=>w.basicId===e.basicSkillId)||Object.values(cat.weapons).find(w=>w.group===e.basicWeaponGroup);const key=w?profile({id:w.basicId},{}).impact:(['fan','bell','gourd'].includes(e.basicWeaponGroup)?'magic_hit':'hit');if(!key)return false;const reason='server-basic:'+id;function attempt(){if(!enabled||document.hidden||performance.now()-at>800)return false;return play(key,reason)||key!=='hit'&&play('hit',reason)}if(attempt())return true;Promise.resolve(unlock()).then(()=>{attempt()}).catch(()=>{});return true}window.sfx123={confirmBasic,ingest"
  ]
];

export function patchCombatAudioStream(source, onMismatch = console.error) {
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
      if (Object.values(counts).some(count => count !== 1)) onMismatch('Combat audio patch mismatch', counts);
      this.push(pending);
      callback();
    }
  }));
}
