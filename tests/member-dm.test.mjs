import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import dm from '../lib/member-dm.cjs';

test('mutual private messages',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const sql=(ss,...values)=>db.query(ss.reduce((s,part,i)=>s+(i?'$'+i:'')+part,''),values).then(x=>x.rows);
 await db.exec(`CREATE SCHEMA neon_auth;
  CREATE TABLE neon_auth."user"(id text primary key,name text,"emailVerified" boolean);
  INSERT INTO neon_auth."user" VALUES ('alice','A',true),('bob','B',true),('cat','C',true);
  CREATE TABLE umapi_demo_user_follows(follower_id text,followed_id text,PRIMARY KEY(follower_id,followed_id));
  INSERT INTO umapi_demo_user_follows VALUES ('alice','bob'),('cat','bob'),('bob','cat');`);
 await Promise.all(dm.schema(sql));
 async function request(id,action,peer,fields={},expected=200){
  const res={status(code){this.code=code;return this;},json(data){this.data=data;}};
  await dm.handle(sql,id,{viewer:id,action,peer,...fields},res);
  assert.equal(res.code,expected,JSON.stringify(res.data));return res.data;
 }
 const payload={text:'  こんにちは！🐴  ',nonce:randomUUID()};
 await t.test('one-way, self and wrong account denied',async()=>{
  assert.deepEqual((await request('alice','dmList')).peers,[]);
  await request('alice','dmSend','bob',payload,403);
  await request('bob','dmThread','alice',{},403);
  await request('alice','dmSend','alice',payload,400);
  await request('bob','dmList',null,{viewer:'alice'},403);
 });
 await db.exec("INSERT INTO umapi_demo_user_follows VALUES ('bob','alice')");
 await t.test('empty thread, validation and idempotent send',async()=>{
  assert.deepEqual((await request('alice','dmThread','bob')).messages,[]);
  for(const text of ['   ','a'.repeat(501),'\0'])await request('alice','dmSend','bob',{...payload,text},400);
  const first=await request('alice','dmSend','bob',payload);
  assert.deepEqual(await request('alice','dmSend','bob',payload),first);
  await request('alice','dmSend','bob',{...payload,text:'別の内容'},409);
 });
 await t.test('only participants can see messages and only the recipient can mark them',async()=>{
  const {messages}=await request('bob','dmThread','alice');
  assert.equal(messages.length,1);assert.equal(messages[0].body,'こんにちは！🐴');
  assert(!messages[0].mine&&messages[0].unread);
  const ids=[messages[0].id];
  assert.deepEqual((await request('cat','dmThread','bob')).messages,[]);
  assert.equal((await request('cat','dmRead','bob',{ids})).marked,0);
  assert.equal((await request('alice','dmRead','bob',{ids})).marked,0);
  assert.equal((await request('bob','dmList')).peers[0].unread,1);
  assert.equal((await request('bob','dmRead','alice',{ids})).marked,1);
  assert.equal((await request('bob','dmList')).peers[0].unread,0);
 });
 await t.test('paging and retry limits',async()=>{
  for(let i=0;i<30;i++)await request('bob','dmSend','alice',{text:String(i),nonce:randomUUID()});
  await request('bob','dmSend','alice',{text:'wait',nonce:randomUUID()},429);
  for(let i=0;i<12;i++)await request('alice','dmSend','bob',{text:String(i),nonce:randomUUID()});
  const page=await request('alice','dmThread','bob');assert(page.more);
  const prev=await request('alice','dmThread','bob',{before:page.messages[0].id});
  assert.equal(prev.messages.length,3);assert(!prev.more);
  assert.equal(new Set([...page.messages,...prev.messages].map(x=>x.id)).size,43);
 });
 await t.test('unverified or unfollowed peer loses access in both directions',async()=>{
  await db.exec("UPDATE neon_auth.\"user\" SET \"emailVerified\"=false WHERE id='alice'");
  await request('bob','dmThread','alice',{},403);
  await db.exec("UPDATE neon_auth.\"user\" SET \"emailVerified\"=true; DELETE FROM umapi_demo_user_follows WHERE follower_id='alice'");
  for(const [x,y] of [['alice','bob'],['bob','alice']]){
   await request(x,'dmThread',y,{},403);
   await request(x,'dmSend',y,payload,403);
   assert(!(await request(x,'dmList')).peers.some(p=>p.id===y));
  }
 });
});
