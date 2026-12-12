import { Transform } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const replacements = [
  ["\"id\":\"wind_blade\",\"name\":\"풍인\"","\"id\":\"wind_blade\",\"name\":\"퇴귀주\""],
  ["\"wind_blade\":{\"name\":\"풍인\"","\"wind_blade\":{\"name\":\"퇴귀주\""],
  ["\"name\": \"풍인\",","\"name\": \"퇴귀주\","],
  ["\"연출_기획명_ID대조필수\":\"풍인\"","\"연출_기획명_ID대조필수\":\"퇴귀주\""],
  ["\"whirlwind\":{\"name\":\"회오리\"","\"whirlwind\":{\"name\":\"축사경\""],
  ["\"name\": \"회오리\",","\"name\": \"축사경\","],
  ["\"연출_기획명_ID대조필수\":\"회오리\"","\"연출_기획명_ID대조필수\":\"축사경\""],
  ["fire_talisman:[.09,.19,5000,'basicHit','attack']", "fire_talisman:[.09,.19,5000,'basicHit','support']"],
  [
    '"description":"단일 대상 · 190% · 1타","projectile":true',
    '"description":"요괴를 퇴마하는 기본 주문 · 단일 대상 · 190% · 1타","projectile":true'
  ],
  [
    '"wind_blade": "바람의 칼날로 한 적을 공격합니다."',
    '"wind_blade": "요괴를 퇴마하는 기본 주문"'
  ],
  [
    "let spell={fire_talisman:'taeul',lightning:'gangwi',thunder_seal:'hangma',toegwiju:'toegwiju'}[q.key];",
    "let spell={wind_blade:'toegwiju',fire_talisman:'taeul',lightning:'gangwi',thunder_seal:'hangma',toegwiju:'toegwiju'}[q.key];"
  ],
  ['"manual_whirlwind":{"name":"회오리 기술서"', '"manual_whirlwind":{"name":"축사경 기술서"'],
  ['"id":"whirlwind","name":"회오리"', '"id":"whirlwind","name":"축사경"'],
  ['"whirlwind": "회오리를 일으켜 주변 적들을 공격합니다."', '"whirlwind": "축사경으로 주변 요괴를 공격합니다."'],
  ["const own=(id,cross)=>ready&&!cross&&!!M[id];", "const own=(id,cross)=>ready&&!cross&&!['wind_blade','fire_talisman','lightning','whirlwind','thunder_seal'].includes(id)&&!!M[id];"]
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
      if (Object.entries(counts).some(([needle,count]) => !count || (!needle.startsWith('"manual_whirlwind"') && count !== 1))) onMismatch('Fan skill patch mismatch', counts);
      this.push(pending);
      callback();
    }
  }));
}
