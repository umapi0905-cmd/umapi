import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import gifts from '../lib/support-gifts.cjs';
import purposes from '../lib/support-purpose.cjs';

test('Four prices and quantity limits match the gift screen',()=>{
 const totals=Object.keys(gifts.gifts).map(k=>gifts.amount(k,1));
 assert.deepEqual(totals,[300,1000,3000,10000]);
 assert.deepEqual(purposes.estimate(totals.reduce((a,b)=>a+b)),{horse:10010,service:4290});
 assert.equal(gifts.amount('carrot',10),3000);
 for(const key of ['bunch','basket','bouquet'])assert.equal(gifts.amount(key,2),null);
 for(const q of [0,11,1.25,'1',null])assert.equal(gifts.amount('carrot',q),null);
 for(const key of ['constructor','__proto__',[],null])assert.equal(gifts.amount(key,1),null);
});

test('Gift inscriptions are bounded and legacy orders keep their original version',()=>{
 const card={giftVersion:5,nick:' うまぴ ',message:' いつもありがとう！ '};
 assert.deepEqual(gifts.inscription(card),{version:5,nick:'うまぴ',message:'いつもありがとう！'});
 assert.equal(gifts.inscription({}).version,0);
 for(const patch of [{giftVersion:6},{nick:'あ'.repeat(13)},{message:'x'.repeat(41)},{nick:[]},{message:'\0'}])
  assert.equal(gifts.inscription({...card,...patch}),null);
});

test('A personal album counts only completed orders, per horse and per reward',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const sql=(parts,...values)=>db.query(parts.reduce((text,part,i)=>text+(i?'$'+i:'')+part,''),values).then(result=>result.rows);
 await db.exec(`CREATE TABLE umapi_demo_support_orders (
  id serial primary key,horse text,amount int,gift_kind text,quantity int DEFAULT 1,paid_at timestamptz DEFAULT '2026-12-21 18:00:00+00',
  thanks_sent_at timestamptz,gift_version int,gift_nick text,gift_message text,user_id text,status text);
  INSERT INTO umapi_demo_support_orders(user_id,horse,amount,gift_kind,status,gift_version) VALUES
  ('one','solaris',3000,'basket','paid',0),
  ('one','solaris',3000,'basket','pending',5),
  ('one','solaris',3000,'basket','expired',5),
  ('two','solaris',3000,'basket','paid',5),
  ('one','solaris',3000,'basket','paid',5),
  ('one','meisa',1000,'bunch','paid',5),
  ('one','solaris',1000,'bunch','paid',5),
  ('one','solaris',3000,'basket','paid',5);`);
 const orders=await gifts.album(sql,'one');
 assert.deepEqual(orders.map(r=>[r.gift_version,r.ordinal,r.issue,Number(r.total)]),[
  [0,1,0,3000],[5,2,1,6000],[5,1,1,1000],[5,3,1,7000],[5,4,2,10000]
 ]);
 assert.equal(orders[0].day,'2026.12.22');
 assert.deepEqual(await gifts.album(sql,'one'),orders);
 assert.deepEqual(await gifts.album(sql,'other'),[]);
});
