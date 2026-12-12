import { Transform } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const replacements = [
  ['"cleanse":{"name":"축사경"','"cleanse":{"name":"안토지신주"'],
  ['"manual_heal":{"name":"치유 기술서"', '"manual_heal":{"name":"정심경 기술서"'],
  ['"manual_cleanse":{"name":"정화 기술서"', '"manual_cleanse":{"name":"안토지신주 기술서"'],
  ['"manual_barrier":{"name":"보호결계 기술서"', '"manual_barrier":{"name":"팔문금사진경 기술서"'],
  ['"manual_divine_ring":{"name":"강신의 울림 기술서"', '"manual_divine_ring":{"name":"백살제해경 기술서"'],
  ['"id":"soul_ring","name":"영혼의 울림"', '"id":"soul_ring","name":"팔문경"'],
  ['"id":"heal","name":"치유"', '"id":"heal","name":"정심경"'],
  ['"id":"cleanse","name":"축사경"', '"id":"cleanse","name":"안토지신주"'],
  ['"id":"barrier","name":"보호결계"', '"id":"barrier","name":"팔문금사진경"'],

  ['"growth":{"effect":"damage","maxBonus":0.2},"description":"단일 대상 · 150% · 1타"', '"growth":{"effect":"damage","maxBonus":0.15},"description":"단일 대상 마법 피해 150% · 1타 · 숙련도 성장 최대 +15%"'],
  ['"effect":"cleanse","range":6,"target":"ally","hits":1', '"effect":"buff","effectKey":"physicalAttack","amount":0.1,"durationMs":15000,"range":6,"target":"ally","hits":1'],
  ['"growth":{"effect":"none","maxBonus":0},"description":"기존 정화 효과 유지"', '"growth":{"effect":"buff","maxBonus":0.08},"description":"자신 또는 아군의 물리·마법 공격력 +10~18% · 숙련도 비례"'],
  ['"effect":"shield","range":6,"target":"ally","hits":1', '"effect":"damage","range":6,"target":"circleTarget","radius":2.5,"hits":1'],
  ['"growth":{"effect":"none","maxBonus":0},"description":"보호막"', '"growth":{"effect":"damage","maxBonus":0},"description":"범위 피해 180% 후 1초마다 30% 도트 피해 · 5초"'],
  ['"materials":{},"maxTargets":1,"perHitCoefficient":1.8', '"materials":{},"maxTargets":6,"damageOverTime":{"durationMs":5000,"intervalMs":1000,"perHitCoefficient":0.1666666667,"tick":0},"perHitCoefficient":1.8'],

  ['"coefficient":3.5,"cooldownMs":50000,"mp":65,"effect":"heal","range":4,"target":"party","hits":1', '"coefficient":0.8,"cooldownMs":50000,"mp":65,"effect":"heal","range":4,"target":"circleSelf","radius":2.5,"hits":1'],
  ['"id":"divine_ring","name":"강신의 울림","scope":"exclusive","linkedWeapon":"test_bell","training":"신술","requiredTraining":{"신술":80},"requiredStats":{},"weapons":["bell"],"prerequisites":[],"acquisition":"secret","manual":"manual_divine_ring","slot":"active","prototypeOnly":false,"fx":null,"sfx":null,"icon":"assets/skill-icons/divine_ring.png","animation":"cast","coefficient":3.5,"cooldownMs":50000,"mp":65,"effect":"heal","range":4,"target":"party","hits":1,"attackStat":"magic","requiresSummon":false,"growth":{"effect":"heal","maxBonus":0.2},"description":"직접 회복"', '"id":"divine_ring","name":"백살제해경","scope":"exclusive","linkedWeapon":"test_bell","training":"신술","requiredTraining":{"신술":80},"requiredStats":{},"weapons":["bell"],"prerequisites":[],"acquisition":"secret","manual":"manual_divine_ring","slot":"active","prototypeOnly":false,"fx":null,"sfx":null,"icon":"assets/skill-icons/divine_ring.png","animation":"cast","coefficient":0.8,"cooldownMs":50000,"mp":65,"effect":"heal","range":4,"target":"circleSelf","radius":2.5,"hits":1,"attackStat":"magic","requiresSummon":false,"growth":{"effect":"heal","maxBonus":0.2},"description":"범위 도트 회복 80%씩 · 1초 간격 · 최대 4회 · 숙련도 성장 최대 +20%"'],
  ['"materials":{"life_030":1},"maxTargets":null,"perHitCoefficient":3.5', '"materials":{},"maxTargets":6,"perHitCoefficient":0.8'],

  ['"soul_ring": "방울의 영력으로 적을 공격합니다."', '"soul_ring": "팔문으로 영력을 모아 단일 적에게 마법 피해를 줍니다."'],
  ['"heal": "생명력을 회복합니다."', '"heal": "자신 또는 아군 한 명을 직접 회복합니다."'],
  ['"cleanse": "몸에 걸린 해로운 기운을 정화합니다."', '"cleanse": "자신 또는 아군의 물리·마법 공격력을 높입니다."'],
  ['"barrier": "보호 결계를 펼쳐 피해를 막습니다."', '"barrier": "대상 지점에 금사진을 펼쳐 범위에 지속 피해를 줍니다."'],
  ['"divine_ring": "신령한 울림으로 생명력을 회복합니다."', '"divine_ring": "범위 아군을 1초마다 회복하는 백살제해경을 펼칩니다."'],

  ['soul_ring:[.14,.28,3000,\'basicHit\',\'attack\']', 'soul_ring:[.14,.28,5000,\'basicHit\',\'attack\']'],
  ['heal:[.16,.32,5000,\'pulse\',\'support\']', 'heal:[.16,.32,8000,\'pulse\',\'support\']'],
  ['cleanse:[.30,.60,8000,\'pulse\',\'support\']', 'cleanse:[.30,.60,15000,\'pulse\',\'support\']'],
  ['barrier:[.12,.25,15000,\'incomingOrPulse\',\'support\']', 'barrier:[.12,.25,30000,\'basicHit\',\'attack\']'],
  ['divine_ring:[.08,.20,30000,\'pulse\',\'support\']', 'divine_ring:[.08,.20,50000,\'pulse\',\'support\']'],

  ['melee:d.melee*(1+(b.physicalAttack||0)),ranged:d.ranged*(1+(b.physicalAttack||0)),pdef:', 'melee:d.melee*(1+(b.physicalAttack||0)),ranged:d.ranged*(1+(b.physicalAttack||0)),magic:d.magic*(1+(b.magicAttack||0)),pdef:'],
  ['if(k.effect===\'buff\')s.effects[k.effectKey]={amount:k.amount,source34:k.id,until:now+k.durationMs};', 'if(k.effect===\'buff\'){let amount=k.id===\'cleanse\'?.10+.08*Math.max(0,Math.min(100,s.learned[k.id]?.value||0))/100:k.amount;s.effects[k.effectKey]={amount,source34:k.id,until:now+k.durationMs};if(k.id===\'cleanse\')s.effects.magicAttack={amount,source34:k.id,until:now+k.durationMs};}'],
  ['amount:Math.max(0,Math.round(damage*masteryPct*k.damageOverTime.maxPerTickRatio))', 'amount:Math.max(0,Math.round(damage*(k.damageOverTime.perHitCoefficient??masteryPct*k.damageOverTime.maxPerTickRatio)))'],
  ['if(k.effect===\'heal\')s.hp=Math.min(d.hp,s.hp+d.heal*k.coefficient*activeFit34(s,k,D)*skillPowerV3(s.skills[k.training],c.formula)*(1+s.learned[k.id].value*(c.formula.masterySlope??.002))*(1+(b.uniqueHealPct||0))*(1+(b.receivedHealV32||0)));', 'if(k.effect===\'heal\'){let amount=d.heal*k.coefficient*activeFit34(s,k,D)*skillPowerV3(s.skills[k.training],c.formula)*(1+s.learned[k.id].value*(c.formula.masterySlope??.002))*(1+(b.uniqueHealPct||0))*(1+(b.receivedHealV32||0));let targetId=window.__smdPartyTarget?.id||window.__smdWorldSocket?.identity?.characterId;if(window.__smdWorldSocket&&targetId){window.dispatchEvent(new CustomEvent("smd-party-heal-request",{detail:{targetId:String(targetId),amount:Math.round(amount),skillId:k.id===\'divine_ring\'?"divine_ring":"heal"}}))}else if(k.id===\'divine_ring\')s.healOverTime={sourceId:k.id,until:now+4000,next:now+1000,intervalMs:1000,amount:Math.round(amount),tick:0,maxTicks:4};else s.hp=Math.min(d.hp,s.hp+amount); }'],
  ['if(s.hp>0){let dt=Math.max(0,now-s.updated)/1000;s.mp=Math.min(d.mp,s.mp+dt*d.regen);s.hp=Math.min(d.hp,s.hp+dt*(d.hpRegenV31||0))}s.updated=now;', 'if(s.hp>0){let dt=Math.max(0,now-s.updated)/1000;s.mp=Math.min(d.mp,s.mp+dt*d.regen);s.hp=Math.min(d.hp,s.hp+dt*(d.hpRegenV31||0))}if(s.healOverTime){let h=s.healOverTime;while(h.tick<h.maxTicks&&now>=h.next&&h.next<=h.until){s.hp=Math.min(d.hp,s.hp+h.amount);h.tick++;h.next+=h.intervalMs}if(h.tick>=h.maxTicks||h.next>h.until)s.healOverTime=null}s.updated=now;']
];

export function patchBellSkillStream(source, onMismatch = console.error) {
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
      if (Object.values(counts).some(count => count !== 1)) onMismatch('Bell skill patch mismatch', counts);
      this.push(pending);
      callback();
    }
  }));
}
