import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHmac, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { PGlite } from '@electric-sql/pglite';

const require=createRequire(import.meta.url);
test('Signed demo callbacks recover interrupted gifts without duplicating an order',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const sql=(strings,...args)=>db.query(strings.reduce((s,p,i)=>s+(i?'$'+i:'')+p,''),args).then(r=>r.rows);
 await db.exec(`CREATE TABLE umapi_demo_support_orders(
  id uuid PRIMARY KEY, stripe_session text UNIQUE, horse text, quantity int, gift_kind text, amount int,
  status text DEFAULT 'pending',paid_at timestamptz)`);
 // Wire the real webhook to the disposable database. No external requests.
 const key=require.resolve('@neondatabase/serverless'),original=require.cache[key];
 require.cache[key]={loaded:true,exports:{neon:()=>sql}};
 const handler=require('../api/stripe-webhook.js');
 if(original)require.cache[key]=original;else delete require.cache[key];
 const env=process.env;
 const secret='whsec_fixture_only';
 process.env={...env,VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_GIT_COMMIT_REF:'demo',STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_TEST_WEBHOOK_SECRET:secret};
 t.after(()=>{process.env=env});
 async function deliver(type,obj,signingKey=secret,live=false){
  const body=JSON.stringify({type,livemode:live,data:{object:obj}});
  const time=Math.floor(Date.now()/1000);
  const sig=createHmac('sha256',signingKey).update(time+'.'+body).digest('hex');
  const req=Readable.from([body]);
  req.method='POST';req.headers={'stripe-signature':'t='+time+',v1='+sig};
  const res={setHeader(){},status(n){this.code=n;return this},json(data){this.data=data}};
  await handler(req,res);return res.code;
 }
 const id=randomUUID(),meta={order_id:id,horse:'solaris',quantity:'1',gift_kind:'carrot'};
 const item={object:'payment_intent',id:'pi_demo1',livemode:false,metadata:meta,amount:300,amount_received:300,status:'succeeded',currency:'jpy'};
 const type='payment_intent.succeeded';
 const read=()=>sql`SELECT status,paid_at FROM umapi_demo_support_orders WHERE id=${id}`;
 await sql`INSERT INTO umapi_demo_support_orders(id,horse,quantity,gift_kind,amount) VALUES(${id},'solaris',1,'carrot',300)`;
 assert.equal(await deliver(type,item),503);
 await sql`UPDATE umapi_demo_support_orders SET stripe_session='pi_demo1' WHERE id=${id}`;
 assert.equal(await deliver(type,item,'whsec_other'),400);
 assert.equal(await deliver(type,item,secret,true),400);
 for(const changes of [{id:'pi_other'},{amount_received:299},{currency:'usd'},{metadata:{...meta,horse:'dorado'}},{status:'processing'},{livemode:true}]){
  await deliver(type,{...item,...changes});
  assert.equal((await read())[0].status,'pending');
 }
 assert.equal(await deliver(type,item),200);
 const first=await read();
 assert.equal(first[0].status,'paid');assert.ok(first[0].paid_at);
 assert.equal(await deliver(type,item),200);
 await deliver('payment_intent.canceled',{...item,status:'canceled',amount_received:0});
 assert.deepEqual(await read(),first);
 const second=randomUUID();
 await sql`INSERT INTO umapi_demo_support_orders(id,stripe_session,horse,quantity,gift_kind,amount) VALUES(${second},'cs_test_demo2','solaris',1,'bunch',1000)`;
 const session={object:'checkout.session',id:'cs_test_demo2',mode:'payment',currency:'jpy',livemode:false,client_reference_id:second,metadata:{...meta,order_id:second,gift_kind:'bunch'},status:'complete',payment_status:'paid',amount_total:1000};
 assert.equal(await deliver('checkout.session.completed',session),200);
 assert.equal((await sql`SELECT status FROM umapi_demo_support_orders WHERE id=${second}`)[0].status,'paid');
});
