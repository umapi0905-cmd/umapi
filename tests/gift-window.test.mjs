import {test} from 'node:test';
import assert from 'node:assert/strict';
import {giftRows,forgetGiftRows,memorySummary} from '../gift-window.mjs';

test('Gift history shares in-flight reads, expires and is invalidated by a new payment',async t=>{
 const a={},b={};
 globalThis.window={umapiAccount:a};
 t.after(()=>delete globalThis.window);
 let calls=0;
 const request=async()=>({test:true,orders:[{id:++calls}]});
 const first=giftRows(a,request);
 assert.equal(giftRows(a,request),first);
 assert.equal((await first)[0].id,1);
 assert.equal(giftRows(a,request),first);
 forgetGiftRows(a);
 assert.equal((await giftRows(a,request))[0].id,2);
 const now=Date.now();
 t.mock.method(Date,'now',()=>now+31000);
 assert.equal((await giftRows(a,request))[0].id,3);
 window.umapiAccount=b;
 assert.equal((await giftRows(b,request))[0].id,4);
 forgetGiftRows(b);
 const pending=giftRows(b,request);
 window.umapiAccount=a;
 await assert.rejects(pending,/album/);
 window.umapiAccount=b;
 await assert.rejects(giftRows(b,async()=>({orders:[]})),/album/);
 assert.equal((await giftRows(b,request))[0].id,6);
});

test('Both memory screens use the same completed orders and retain all-time totals',()=>{
 const rows=Array.from({length:22},(_,i)=>({id:i,horse:'solaris',ordinal:i+1,total:String((i+1)*300),paid_at:i+1}));
 rows.splice(1,0,{horse:'meisa',ordinal:1,total:'1000',paid_at:1});
 const summary=memorySummary(rows);
 assert.deepEqual(summary.horses,[
  {horse:'solaris',support_count:22,support_amount:'6600',first_paid:1,last_paid:22},
  {horse:'meisa',support_count:1,support_amount:'1000',first_paid:1,last_paid:1}
 ]);
 assert.equal(summary.recent.length,20);
 assert.equal(summary.recent[0].id,21);
 assert.equal(summary.recent.at(-1).id,2);
 assert.equal(rows[0].id,0);
});
