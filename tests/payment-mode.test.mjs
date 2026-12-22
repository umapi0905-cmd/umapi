import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import mode from '../lib/payment-mode.cjs';

const demo={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'demo',STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_TEST_WEBHOOK_SECRET:'whsec_fixture'};
test('Demo gifts require a demo preview and test credentials',()=>{
 assert.equal(mode.testWebhookEnabled(demo),true);
 assert.equal(mode.testWebhookEnabled({...demo,VERCEL_TARGET_ENV:'preview'}),true);
 for(const override of [{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_ENV:'production'},{VERCEL_ENV:undefined},{VERCEL_TARGET_ENV:'production'},{STRIPE_TEST_SECRET_KEY:'sk_live_invalid'},{STRIPE_TEST_SECRET_KEY:''}]){
  assert.equal(mode.testPaymentsEnabled({...demo,...override}),false);
  assert.equal(mode.testWebhookEnabled({...demo,...override}),false);
 }
 assert.equal(mode.testWebhookEnabled({...demo,STRIPE_TEST_WEBHOOK_SECRET:''}),false);
});

test('Only the managed horse’s bouquet can pause or hit a monthly limit',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const original=process.env;
 process.env={...demo,NEON_AUTH_URL:'https://auth.example.test',UMAPI_MANAGER_ACCOUNTS:'{"farm@example.test":["solaris"]}'};
 t.after(()=>{process.env=original});
 const sql=(strings,...args)=>db.query(strings.reduce((s,p,i)=>s+(i?'$'+i:'')+p,''),args).then(r=>r.rows);
 sql.transaction=queries=>Promise.all(queries);
 await db.exec(`CREATE SCHEMA neon_auth;
 CREATE TABLE neon_auth."user"(id text,email text,"emailVerified" boolean);
 INSERT INTO neon_auth."user" VALUES ('farm','farm@example.test',true),('fan','fan@example.test',true);`);
 // Exercise the posts handler with local identities, an in-memory database and no network.
 const url=new URL('../api/posts.js',import.meta.url),mod={};
 const localRequire=createRequire(url);
 const source=readFileSync(url,'utf8').replace("await import('jose')","identity");
 const identity={createRemoteJWKSet:()=>null,jwtVerify:async token=>({payload:{sub:token.split('.')[0]}})};
 const intents=new Map();
 async function stripe(url,options){
  const path=new URL(url).pathname,form=new URLSearchParams(options.body);
  assert.ok(path.startsWith('/v1/payment_intents'));
  const id=path.split('/')[3]||'pi_'+form.get('metadata[order_id]').replaceAll('-','');
  if(!intents.has(id))intents.set(id,{id,livemode:false,object:'payment_intent',currency:'jpy',amount:Number(form.get('amount')),status:'requires_confirmation',metadata:Object.fromEntries(['order_id','horse','quantity','gift_kind'].map(k=>[k,form.get('metadata['+k+']')]))});
  const intent=intents.get(id);
  if(path.endsWith('/confirm')){intent.status='succeeded';intent.amount_received=intent.amount;}
  return {ok:true,json:async()=>intent};
 }
 new Function('module','require','identity','fetch',source)(mod,key=>key==='@neondatabase/serverless'?{neon:()=>sql}:localRequire(key),identity,stripe);
 async function post(user,action,args={},expected=200){
  const res={setHeader(){},status(n){this.code=n;return this},json(data){this.data=data}};
  await mod.exports({method:'POST',headers:{authorization:'Bearer '+user+'.b.c'},query:{},body:{action,...args}},res);
  assert.equal(res.code,expected,action+' '+(res.data?.error||''));
  return res.data;
 }
 process.env.VERCEL_ENV='production';
 await post('fan','supportCreate',{},403);
 process.env.VERCEL_ENV='preview';
 const {version}=await post('fan','legalStatus');
 await db.exec("INSERT INTO umapi_demo_monitor_access(email,cohort) SELECT email,'development' FROM neon_auth.\"user\"; INSERT INTO umapi_demo_audience_profiles(user_id,birth_date) SELECT id,'2000-01-01' FROM neon_auth.\"user\";");
 for(const user of ['farm','fan'])await post(user,'legalAccept',{version,agree:true});
 const horse='solaris';
 const settings=Object.fromEntries(['carrot','bunch','basket','bouquet'].map(kind=>[kind,{open:false,limit:1}]));
 const send=(gift,target=horse,expected=200)=>post('fan','supportCreate',{gift,id:randomUUID(),horse:target,quantity:1},expected);
 await post('fan','supportPolicySave',{horse,settings},403);
 await post('farm','supportPolicySave',{horse:'dorado',settings},403);
 await post('farm','supportPolicySave',{horse,settings});
 const {availability}=await post('fan','supportStatus',{horse});
 assert.equal(availability.bouquet.reason,'paused');
 assert.equal((await send('bouquet',horse,409)).error,'support_paused');
 assert.equal(intents.size,0);
 for(const kind of ['carrot','bunch','basket']){
  assert.equal(availability[kind].available,true);
  assert.equal(availability[kind].limit,null);
  await send(kind);
 }
 await send('bouquet','dorado');
 settings.bouquet.open=true;
 await post('farm','supportPolicySave',{horse,settings});
 await send('bouquet');
 assert.equal((await send('bouquet',horse,409)).error,'support_limit');
 assert.equal(intents.size,5);
});
