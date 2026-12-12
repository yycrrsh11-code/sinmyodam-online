import { Transform } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

const replacements = [
  [
    "{\"id\":\"rapid_arrows\",\"name\":\"연사\",\"scope\":\"exclusive\",\"linkedWeapon\":\"test_bow\",\"training\":\"궁술\",\"requiredTraining\":{\"궁술\":0},\"requiredStats\":{},\"weapons\":[\"bow\"],\"prerequisites\":[],\"acquisition\":\"training\",\"manual\":null,\"slot\":\"active\",\"prototypeOnly\":false,\"fx\":null,\"sfx\":null,\"icon\":\"assets/skill-icons/rapid_arrows.png\",\"animation\":\"attack\",\"coefficient\":1.8,\"cooldownMs\":6000,\"mp\":10,\"effect\":\"damage\",\"range\":7,\"target\":\"single\",\"hits\":3,\"attackStat\":\"ranged\",\"requiresSummon\":false,\"growth\":{\"effect\":\"damage\",\"maxBonus\":0.2},\"description\":\"단일 대상 · 180% · 3타\",\"projectile\":true,\"impactMs\":null,\"castMs\":null,\"timingStatus\":\"unapproved\",\"effectPlan\":{\"assetId\":null,\"soundId\":null,\"hitTimesMs\":null,\"projectileSpeed\":null,\"layers\":null,\"particles\":null,\"description\":\"화살 3발, 가느다란 먹빛 잔상\",\"status\":\"asset_missing\",\"testHitIntervalMs\":180,\"testProjectileDelayMs\":180},\"materials\":{},\"maxTargets\":1,\"perHitCoefficient\":0.6,\"individualMastery\":true}",
    "{\"id\":\"rapid_arrows\",\"name\":\"부적살\",\"scope\":\"exclusive\",\"linkedWeapon\":\"test_bow\",\"training\":\"궁술\",\"requiredTraining\":{\"궁술\":0},\"requiredStats\":{},\"weapons\":[\"bow\"],\"prerequisites\":[],\"acquisition\":\"training\",\"manual\":null,\"slot\":\"active\",\"prototypeOnly\":false,\"fx\":null,\"sfx\":null,\"icon\":\"assets/skill-icons/rapid_arrows.png\",\"animation\":\"attack\",\"coefficient\":1.8,\"cooldownMs\":4000,\"mp\":10,\"effect\":\"damage\",\"range\":7,\"target\":\"single\",\"hits\":1,\"attackStat\":\"ranged\",\"requiresSummon\":false,\"growth\":{\"effect\":\"damage\",\"maxBonus\":0.2},\"description\":\"단일 대상 · 180% · 1타\",\"projectile\":true,\"impactMs\":null,\"castMs\":null,\"timingStatus\":\"unapproved\",\"effectPlan\":{\"assetId\":null,\"soundId\":null,\"hitTimesMs\":null,\"projectileSpeed\":null,\"layers\":null,\"particles\":null,\"description\":\"화살 3발, 가느다란 먹빛 잔상\",\"status\":\"asset_missing\",\"testHitIntervalMs\":180,\"testProjectileDelayMs\":180},\"materials\":{},\"maxTargets\":1,\"perHitCoefficient\":1.8,\"individualMastery\":true}"
  ],
  [
    "{\"id\":\"focus\",\"name\":\"집중\",\"scope\":\"common\",\"linkedWeapon\":\"test_bow\",\"training\":\"궁술\",\"requiredTraining\":{\"궁술\":15},\"requiredStats\":{},\"weapons\":[],\"prerequisites\":[],\"acquisition\":\"manual\",\"manual\":\"manual_focus\",\"slot\":\"active\",\"prototypeOnly\":false,\"fx\":null,\"sfx\":null,\"icon\":\"assets/skill-icons/focus.png\",\"animation\":\"cast\",\"coefficient\":0,\"cooldownMs\":30000,\"mp\":15,\"effect\":\"buff\",\"range\":0,\"target\":\"self\",\"hits\":1,\"attackStat\":\"ranged\",\"requiresSummon\":false,\"growth\":{\"effect\":\"none\",\"maxBonus\":0},\"description\":\"자신 강화\",\"effectKey\":\"hit\",\"amount\":10,\"durationMs\":12000,\"impactMs\":null,\"castMs\":null,\"timingStatus\":\"unapproved\",\"effectPlan\":{\"assetId\":null,\"soundId\":null,\"hitTimesMs\":null,\"projectileSpeed\":null,\"layers\":null,\"particles\":null,\"description\":\"눈 주변 은백색 섬광, 집중 영기\",\"status\":\"asset_missing\",\"testHitIntervalMs\":180,\"testProjectileDelayMs\":0},\"materials\":{},\"maxTargets\":1,\"perHitCoefficient\":0.0,\"individualMastery\":true}",
    "{\"id\":\"focus\",\"name\":\"불화전\",\"scope\":\"exclusive\",\"linkedWeapon\":\"test_bow\",\"training\":\"궁술\",\"requiredTraining\":{\"궁술\":15},\"requiredStats\":{},\"weapons\":[\"bow\"],\"prerequisites\":[],\"acquisition\":\"manual\",\"manual\":\"manual_focus\",\"slot\":\"active\",\"prototypeOnly\":false,\"fx\":null,\"sfx\":null,\"icon\":\"assets/skill-icons/focus.png\",\"animation\":\"attack\",\"coefficient\":2.4,\"cooldownMs\":8000,\"mp\":18,\"effect\":\"damage\",\"range\":7,\"target\":\"single\",\"hits\":1,\"attackStat\":\"ranged\",\"requiresSummon\":false,\"growth\":{\"effect\":\"damage\",\"maxBonus\":0.2},\"description\":\"단일 대상 · 240% · 화상 5% × 3회\",\"impactMs\":null,\"castMs\":null,\"timingStatus\":\"unapproved\",\"effectPlan\":{\"assetId\":null,\"soundId\":null,\"hitTimesMs\":null,\"projectileSpeed\":null,\"layers\":null,\"particles\":null,\"description\":\"눈 주변 은백색 섬광, 집중 영기\",\"status\":\"asset_missing\",\"testHitIntervalMs\":180,\"testProjectileDelayMs\":0},\"materials\":{},\"maxTargets\":1,\"perHitCoefficient\":2.4,\"individualMastery\":true,\"projectile\":true,\"damageOverTime\":{\"durationMs\":3000,\"intervalMs\":1000,\"perHitCoefficient\":0.05}}"
  ],
  [
    "{\"id\":\"piercing_arrow\",\"name\":\"관통시\",\"scope\":\"exclusive\",\"linkedWeapon\":\"test_bow\",\"training\":\"궁술\",\"requiredTraining\":{\"궁술\":35},\"requiredStats\":{},\"weapons\":[\"bow\"],\"prerequisites\":[],\"acquisition\":\"manual\",\"manual\":\"manual_piercing_arrow\",\"slot\":\"active\",\"prototypeOnly\":false,\"fx\":null,\"sfx\":null,\"icon\":\"assets/skill-icons/piercing_arrow.png\",\"animation\":\"attack\",\"coefficient\":2.7,\"cooldownMs\":12000,\"mp\":20,\"effect\":\"damage\",\"range\":9,\"target\":\"line\",\"hits\":1,\"attackStat\":\"ranged\",\"requiresSummon\":false,\"growth\":{\"effect\":\"damage\",\"maxBonus\":0.2},\"description\":\"범위 공격\",\"width\":0.8,\"projectile\":true,\"impactMs\":null,\"castMs\":null,\"timingStatus\":\"unapproved\",\"effectPlan\":{\"assetId\":null,\"soundId\":null,\"hitTimesMs\":null,\"projectileSpeed\":null,\"layers\":null,\"particles\":null,\"description\":\"응축된 관통 먹빛 화살\",\"status\":\"asset_missing\",\"testHitIntervalMs\":180,\"testProjectileDelayMs\":180},\"materials\":{},\"maxTargets\":6,\"perHitCoefficient\":2.7,\"individualMastery\":true}",
    "{\"id\":\"piercing_arrow\",\"name\":\"벼락살\",\"scope\":\"exclusive\",\"linkedWeapon\":\"test_bow\",\"training\":\"궁술\",\"requiredTraining\":{\"궁술\":35},\"requiredStats\":{},\"weapons\":[\"bow\"],\"prerequisites\":[],\"acquisition\":\"manual\",\"manual\":\"manual_piercing_arrow\",\"slot\":\"active\",\"prototypeOnly\":false,\"fx\":null,\"sfx\":null,\"icon\":\"assets/skill-icons/piercing_arrow.png\",\"animation\":\"attack\",\"coefficient\":3.6,\"cooldownMs\":14000,\"mp\":28,\"effect\":\"damage\",\"range\":9,\"target\":\"single\",\"hits\":1,\"attackStat\":\"ranged\",\"requiresSummon\":false,\"growth\":{\"effect\":\"damage\",\"maxBonus\":0.2},\"description\":\"단일 대상 · 360% · 치명타 확률 +20%p\",\"projectile\":true,\"impactMs\":null,\"castMs\":null,\"timingStatus\":\"unapproved\",\"effectPlan\":{\"assetId\":null,\"soundId\":null,\"hitTimesMs\":null,\"projectileSpeed\":null,\"layers\":null,\"particles\":null,\"description\":\"응축된 관통 먹빛 화살\",\"status\":\"asset_missing\",\"testHitIntervalMs\":180,\"testProjectileDelayMs\":180},\"materials\":{},\"maxTargets\":1,\"perHitCoefficient\":3.6,\"individualMastery\":true,\"critChanceBonus\":20}"
  ],
  [
    "{\"id\":\"swift\",\"name\":\"경신술\",\"scope\":\"common\",\"linkedWeapon\":\"test_bow\",\"training\":\"궁술\",\"requiredTraining\":{\"궁술\":55},\"requiredStats\":{},\"weapons\":[],\"prerequisites\":[],\"acquisition\":\"manual\",\"manual\":\"manual_swift\",\"slot\":\"active\",\"prototypeOnly\":false,\"fx\":null,\"sfx\":null,\"icon\":\"assets/skill-icons/swift.png\",\"animation\":\"cast\",\"coefficient\":0,\"cooldownMs\":25000,\"mp\":25,\"effect\":\"buff\",\"range\":0,\"target\":\"self\",\"hits\":1,\"attackStat\":\"ranged\",\"requiresSummon\":false,\"growth\":{\"effect\":\"none\",\"maxBonus\":0},\"description\":\"자신 강화\",\"effectKey\":\"moveSpeed\",\"amount\":25,\"durationMs\":5000,\"impactMs\":null,\"castMs\":null,\"timingStatus\":\"unapproved\",\"effectPlan\":{\"assetId\":null,\"soundId\":null,\"hitTimesMs\":null,\"projectileSpeed\":null,\"layers\":null,\"particles\":null,\"description\":\"발밑 청회색 붓획 잔상\",\"status\":\"asset_missing\",\"testHitIntervalMs\":180,\"testProjectileDelayMs\":0},\"materials\":{},\"maxTargets\":1,\"perHitCoefficient\":0.0,\"individualMastery\":true}",
    "{\"id\":\"swift\",\"name\":\"신기전\",\"scope\":\"exclusive\",\"linkedWeapon\":\"test_bow\",\"training\":\"궁술\",\"requiredTraining\":{\"궁술\":55},\"requiredStats\":{},\"weapons\":[\"bow\"],\"prerequisites\":[],\"acquisition\":\"manual\",\"manual\":\"manual_swift\",\"slot\":\"active\",\"prototypeOnly\":false,\"fx\":null,\"sfx\":null,\"icon\":\"assets/skill-icons/swift.png\",\"animation\":\"attack\",\"coefficient\":3.6,\"cooldownMs\":22000,\"mp\":40,\"effect\":\"damage\",\"range\":8,\"target\":\"circleTarget\",\"hits\":3,\"attackStat\":\"ranged\",\"requiresSummon\":false,\"growth\":{\"effect\":\"damage\",\"maxBonus\":0.2},\"description\":\"대상 주변 반경 3칸 · 최대 6마리 · 100%+100%+160%\",\"impactMs\":null,\"castMs\":null,\"timingStatus\":\"unapproved\",\"effectPlan\":{\"assetId\":null,\"soundId\":null,\"hitTimesMs\":null,\"projectileSpeed\":null,\"layers\":null,\"particles\":null,\"description\":\"발밑 청회색 붓획 잔상\",\"status\":\"asset_missing\",\"testHitIntervalMs\":180,\"testProjectileDelayMs\":0},\"materials\":{},\"maxTargets\":6,\"perHitCoefficient\":1.2,\"individualMastery\":true,\"radius\":3,\"projectile\":true,\"hitCoefficients\":[1,1,1.6]}"
  ],
  [
    "{\"id\":\"meteor_arrows\",\"name\":\"유성시\",\"scope\":\"exclusive\",\"linkedWeapon\":\"test_bow\",\"training\":\"궁술\",\"requiredTraining\":{\"궁술\":80},\"requiredStats\":{},\"weapons\":[\"bow\"],\"prerequisites\":[],\"acquisition\":\"secret\",\"manual\":\"manual_meteor_arrows\",\"slot\":\"active\",\"prototypeOnly\":false,\"fx\":null,\"sfx\":null,\"icon\":\"assets/skill-icons/meteor_arrows.png\",\"animation\":\"attack\",\"coefficient\":5,\"cooldownMs\":45000,\"mp\":60,\"effect\":\"damage\",\"range\":8,\"target\":\"single\",\"hits\":5,\"attackStat\":\"ranged\",\"requiresSummon\":false,\"growth\":{\"effect\":\"damage\",\"maxBonus\":0.2},\"description\":\"단일 대상 · 500% · 5타\",\"projectile\":true,\"impactMs\":null,\"castMs\":null,\"timingStatus\":\"unapproved\",\"effectPlan\":{\"assetId\":null,\"soundId\":null,\"hitTimesMs\":null,\"projectileSpeed\":null,\"layers\":null,\"particles\":null,\"description\":\"화살 5발 순차, 마지막 먹물 파열 및 충격파\",\"status\":\"asset_missing\",\"testHitIntervalMs\":180,\"testProjectileDelayMs\":180},\"materials\":{\"life_031\":1},\"maxTargets\":1,\"perHitCoefficient\":1.0,\"individualMastery\":true}",
    "{\"id\":\"meteor_arrows\",\"name\":\"바람눈\",\"scope\":\"common\",\"linkedWeapon\":\"test_bow\",\"training\":\"궁술\",\"requiredTraining\":{\"궁술\":80},\"requiredStats\":{},\"weapons\":[],\"prerequisites\":[],\"acquisition\":\"secret\",\"manual\":\"manual_meteor_arrows\",\"slot\":\"active\",\"prototypeOnly\":false,\"fx\":null,\"sfx\":null,\"icon\":\"assets/skill-icons/meteor_arrows.png\",\"animation\":\"cast\",\"coefficient\":0,\"cooldownMs\":30000,\"mp\":30,\"effect\":\"buff\",\"range\":0,\"target\":\"self\",\"hits\":1,\"attackStat\":\"ranged\",\"requiresSummon\":false,\"growth\":{\"effect\":\"none\",\"maxBonus\":0},\"description\":\"명중 +10 · 치명타 확률 +10%p · 공격속도 +15% · 10초\",\"projectile\":false,\"impactMs\":null,\"castMs\":null,\"timingStatus\":\"unapproved\",\"effectPlan\":{\"assetId\":null,\"soundId\":null,\"hitTimesMs\":null,\"projectileSpeed\":null,\"layers\":null,\"particles\":null,\"description\":\"화살 5발 순차, 마지막 먹물 파열 및 충격파\",\"status\":\"asset_missing\",\"testHitIntervalMs\":180,\"testProjectileDelayMs\":180},\"materials\":{},\"maxTargets\":1,\"perHitCoefficient\":0,\"individualMastery\":true,\"effectKey\":\"hit\",\"amount\":10,\"durationMs\":10000,\"buffBonuses\":{\"pcrit\":10,\"mcritV31\":10,\"attackSpeedV31\":15}}"
  ],
  [
    "rapid_arrows:[0.12,0.24,4000,'basicHit','attack']",
    "rapid_arrows:[0.09,0.25,4000,'basicHit','attack']"
  ],
  [
    "focus:[0.09,0.18,18000,'basicHit','support']",
    "focus:[0.09,0.25,8000,'basicHit','attack']"
  ],
  [
    "\"manual_focus\":{\"name\":\"집중 기술서\"",
    "\"manual_focus\":{\"name\":\"불화전 기술서\""
  ],
  [
    "piercing_arrow:[0.055,0.13,9000,'basicHit','attack']",
    "piercing_arrow:[0.09,0.25,14000,'basicHit','attack']"
  ],
  [
    "\"manual_piercing_arrow\":{\"name\":\"관통시 기술서\"",
    "\"manual_piercing_arrow\":{\"name\":\"벼락살 기술서\""
  ],
  [
    "swift:[0.05,0.12,15000,'basicHit','support']",
    "swift:[0.09,0.25,22000,'basicHit','attack']"
  ],
  [
    "\"manual_swift\":{\"name\":\"경신술 기술서\"",
    "\"manual_swift\":{\"name\":\"신기전 기술서\""
  ],
  [
    "meteor_arrows:[0.02,0.06,30000,'basicHit','attack']",
    "meteor_arrows:[0.09,0.25,30000,'basicHit','support']"
  ],
  [
    "\"manual_meteor_arrows\":{\"name\":\"유성시 기술서\"",
    "\"manual_meteor_arrows\":{\"name\":\"바람눈 기술서\""
  ],
  [
    "\"rapid_arrows\":{\"shots\":[{\"launch\":40,\"speed\":22},{\"launch\":220,\"speed\":23},{\"launch\":400,\"speed\":24.5}]}",
    "\"rapid_arrows\":[300],\"focus\":[630],\"swift\":[380,740,1120]"
  ],
  [
    "\"piercing_arrow\":{\"launch\":400,\"speed\":22}",
    "\"piercing_arrow\":[440]"
  ],
  [
    "\"meteor_arrows\":[380,500,620,695,745]",
    "\"meteor_arrows\":[]"
  ],
  [
    "function procProb138(id,m,seconds=1,mult=1){let p=PROC138[id];if(!p)return 0;let rate=",
    "function procProb138(id,m,seconds=1,mult=1){let p=PROC138[id];if(!p)return 0;if([\"rapid_arrows\",\"focus\",\"piercing_arrow\",\"swift\",\"meteor_arrows\"].includes(id)){let mastery=Math.max(0,Math.min(100,Number(m)||0))/100;return Math.max(.09,Math.min(.25,(.09+.16*mastery)*mult))}let rate="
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
