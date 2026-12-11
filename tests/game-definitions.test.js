import test from 'node:test';
import assert from 'node:assert/strict';
import {parseGameDefinitions} from '../server/game-definitions.js';

test('server extracts fixed monster stats and spawn coordinates from game data',()=>{
  const source='const CONTENT123={"profiles":{"monster_41":{"hp":80,"attack":4,"defense":3,"risk":0,"intervalMs":2100,"rankV3":"일반"}}};const OFFLINE_META={"spawns":[{"id":"forest_test_1","monsterId":"monster_41","region":"forest","x":12,"y":18,"respawnMs":15000}],"assets":{"monster_41":{"name":"산토끼"}}};factories["./balance.json"]=(r,m)=>{m.exports={"formula":{"defConstant":300}}};factories["./catalog.json"]=(r,m)=>{m.exports={"weapons":{"test_sword":{"name":"환도"}}}};';
  const defs=parseGameDefinitions(source);
  assert.equal(defs.profiles[0].id,'monster_41');
  assert.equal(defs.profiles[0].hp,80);
  assert.equal(defs.spawns[0].name,'산토끼');
  assert.equal(defs.spawns[0].zoneId,'forest');
  assert.equal(defs.balance.formula.defConstant,300);
  assert.equal(defs.catalog.weapons.test_sword.name,'환도');
});
