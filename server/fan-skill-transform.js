import { Transform } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const replacements = [
  [
    '"description":"단일 대상 · 190% · 1타","projectile":true',
    '"description":"요괴를 퇴마하는 기본 주문 · 단일 대상 · 190% · 1타","projectile":true'
  ],
  [
    '"wind_blade": "바람의 칼날로 한 적을 공격합니다."',
    '"wind_blade": "요괴를 퇴마하는 기본 주문"'
  ],
  [
    "let key=id==='fire_talisman'?'taeul':id==='lightning'?'gangwi':id==='thunder_seal'?'hangma':id==='cleanse'?'chuksa':null;",
    "let key=id==='wind_blade'?'toegwiju':id==='fire_talisman'?'taeul':id==='lightning'?'gangwi':id==='thunder_seal'?'hangma':id==='cleanse'?'chuksa':null;"
  ],
  [
    "function justDamage(id){return id==='lightning'||id==='thunder_seal'}",
    "function justDamage(id){return id==='wind_blade'||id==='lightning'||id==='thunder_seal'}"
  ]
];

export function patchFanSkillStream(source, onMismatch = console.error) {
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
          if (index >= cursor && index < nextIndex && index < safe && index + needle.length <= pending.length) {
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
      if (Object.values(counts).some(count => count !== 1)) onMismatch('Fan skill patch mismatch', counts);
      this.push(pending);
      callback();
    }
  }));
}
