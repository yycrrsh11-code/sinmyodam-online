import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../client/companion-sync.js',import.meta.url),'utf8');
function boot(){const window={};new Function('window',source)(window);return window.__smdCompanionSync}
const state=()=>({gold:10,hp:100,skills:{'요괴술':40},inventory:{ore:3},items:{},itemLog:[],tamingV32:{owned:{dead:{id:'dead'}}}});
const packet={enabled:true,success:true,revision:'3',grants:[{revision:'1',kind:'gold',quantity:4,at:10,dropId:'d'},{revision:'2',kind:'item',itemKey:'ore',quantity:2},{revision:'3',kind:'gear',itemKey:'armor',quantity:1,at:10,item:{uid:'g',templateId:'armor',dur40:100}}],ownership:{revision:'5',owned:{}}};
test('receipts apply once, keep existing inventory, and remove dead companions',()=>{const s=state(),a=boot();assert.equal(a.applySync(s,packet),true);assert.equal(s.gold,14);assert.equal(s.inventory.ore,5);assert.equal(s.items.g.dur40,100);assert.deepEqual(s.tamingV32.owned,{});assert.equal(s.companionGrantRevision,'3');assert.equal(a.applySync(s,packet),false);assert.equal(s.gold,14);assert.equal(s.inventory.ore,5)});
test('missing or malformed receipt does not partially apply',()=>{const s=state(),a=boot(),before=JSON.stringify(s);assert.throws(()=>a.applySync(s,{...packet,grants:[packet.grants[0],packet.grants[2]]}));assert.equal(JSON.stringify(s),before);assert.throws(()=>a.applySync(s,{...packet,grants:[packet.grants[0]]}));assert.equal(JSON.stringify(s),before)});
test('older ownership snapshots do not resurrect animals',()=>{const s=state(),a=boot();a.applySync(s,packet);a.applySync(s,{...packet,ownership:{revision:'4',owned:{dead:{id:'dead'}}}});assert.deepEqual(s.tamingV32.owned,{})});
