import { Transform } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const replacements = [
  ['"effectKey":"hit","amount":10,"durationMs":12000','"effectKey":"hit","amount":10,"durationMs":20000'],
  ['"effectKey":"moveSpeed","amount":25,"durationMs":5000','"effectKey":"dodge","amount":10,"durationMs":20000'],
  ["rapid_arrows:[0.12,0.24,4000,'basicHit','attack']","rapid_arrows:[0.09,0.25,4000,'basicHit','attack']"],
  ["focus:[0.09,0.18,18000,'basicHit','support']","focus:[0.09,0.25,18000,'basicHit','support']"],
  ["piercing_arrow:[0.055,0.13,9000,'basicHit','attack']","piercing_arrow:[0.09,0.25,9000,'basicHit','attack']"],
  ["swift:[0.05,0.12,15000,'basicHit','support']","swift:[0.09,0.25,15000,'basicHit','support']"],
  ["meteor_arrows:[0.02,0.06,30000,'basicHit','attack']","meteor_arrows:[0.09,0.25,30000,'basicHit','attack']"],
  [
    'function procProb138(id,m,seconds=1,mult=1){let p=PROC138[id];if(!p)return 0;let rate=',
    'function procProb138(id,m,seconds=1,mult=1){let p=PROC138[id];if(!p)return 0;if(["rapid_arrows","focus","piercing_arrow","swift","meteor_arrows"].includes(id)){let mastery=Math.max(0,Math.min(100,Number(m)||0))/100;return Math.max(.09,Math.min(.25,(.09+.16*mastery)*mult))}let rate='
  ]
];

export function patchArcherSkillStream(source, onMismatch = console.error) {
  const decoder = new StringDecoder('utf8');
  let pending = '';
  const replaced = new Map(replacements.map(([needle]) => [needle, 0]));
  const max = Math.max(...replacements.map(([needle]) => needle.length));
  return source.pipe(new Transform({
    transform(chunk, encoding, callback) {
      pending += decoder.write(chunk);
      const safe = Math.max(0, pending.length - max + 1);
      let output = '';
      let cursor = 0;
      while (cursor < safe) {
        let nextIndex = safe, selected = null;
        for (const [needle, value] of replacements) {
          const index = pending.indexOf(needle, cursor);
          if (index >= cursor && index < nextIndex && index < safe && index + needle.length <= pending.length) {
            nextIndex = index; selected = [needle, value];
          }
        }
        if (!selected) { output += pending.slice(cursor, safe); cursor = safe; break; }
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
        while ((at = pending.indexOf(needle, at)) !== -1) { count++; at += needle.length; }
        if (count) {
          pending = pending.split(needle).join(value);
          replaced.set(needle, replaced.get(needle) + count);
        }
      }
      const counts = Object.fromEntries(replaced);
      if (Object.values(counts).some(count => count !== 1)) onMismatch('Archer skill patch mismatch', counts);
      this.push(pending);
      callback();
    }
  }));
}
