const crypto=require('node:crypto');
const {neon}=require('@neondatabase/serverless');
const types=new Set(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.expired']);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
function signatureValid(raw,header,secret,now=Date.now()){
 if(typeof header!=='string'||header.length>8192)return false;
 const parts=header.split(',').map(s=>s.trim());
 const times=parts.filter(s=>s.startsWith('t='));
 if(times.length!==1||!/^t=\d{1,12}$/.test(times[0]))return false;
 const stamp=times[0].slice(2);
 if(Math.abs(now/1000-Number(stamp))>300)return false;
 const expected=crypto.createHmac('sha256',secret).update(stamp+'.').update(raw).digest();
 return parts.some(s=>/^v1=[a-f0-9]{64}$/i.test(s)&&crypto.timingSafeEqual(expected,Buffer.from(s.slice(3),'hex')));
}
const {amount:giftAmount}=require('../lib/support-gifts.cjs');
function validGiftAmount(kind,qty,amount){
 const expected=giftAmount(kind,qty);
 return expected!==null && amount===expected;
}
async function rawBody(req){
 const parts=[];let size=0;
 for await(const chunk of req){const b=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);size+=b.length;if(size>262144)throw Error('size');parts.push(b);}
 return Buffer.concat(parts);
}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'method'});
 const secret=process.env.STRIPE_TEST_WEBHOOK_SECRET||'';
 if(process.env.VERCEL_GIT_COMMIT_REF!=='demo'||!/^sk_test_[A-Za-z0-9_]+$/.test(process.env.STRIPE_TEST_SECRET_KEY||'')||!/^whsec_[A-Za-z0-9_]+$/.test(secret))return res.status(503).json({error:'test_not_configured'});
 let event;
 try{const raw=await rawBody(req);if(!signatureValid(raw,req.headers['stripe-signature'],secret))return res.status(400).json({error:'signature'});event=JSON.parse(raw.toString('utf8'));}catch{return res.status(400).json({error:'body'});}
 if(event?.livemode!==false)return res.status(400).json({error:'test_only'});
 // PaymentIntents are linked to the order before confirmation. A signed
 // event can finish that same order if the original request was interrupted.
 const intent=event.type==='payment_intent.succeeded'||event.type==='payment_intent.canceled';
 if(!intent&&!types.has(event.type))return res.status(200).json({received:true});
 const s=event.data?.object;
 const meta=s?.metadata;
 const ignore=()=>res.status(200).json({received:true,ignored:true});
 if(s?.livemode!==false||s.currency!=='jpy'||!uuid(meta?.order_id)||!['solaris','dorado','meisa'].includes(meta.horse)||!/^([1-9]|10)$/.test(meta.quantity||''))return ignore();
 const kind=intent?meta.gift_kind:meta.gift_kind??'carrot';
 const amount=intent?s.amount:s.amount_total;
 if(!validGiftAmount(kind,Number(meta.quantity),amount))return ignore();
 let status;
 if(intent){
  if(s.object!=='payment_intent'||!/^pi_[A-Za-z0-9]+$/.test(s.id||''))return ignore();
  if(event.type==='payment_intent.succeeded'&&s.status==='succeeded'&&s.amount_received===amount)status='paid';
  if(event.type==='payment_intent.canceled'&&s.status==='canceled'&&s.amount_received===0)status='expired';
 }else{
  if(s.object!=='checkout.session'||!/^cs_test_[A-Za-z0-9]+$/.test(s.id||'')||s.mode!=='payment'||s.client_reference_id!==meta.order_id)return ignore();
  if(event.type==='checkout.session.expired'&&s.status==='expired')status='expired';
  if(event.type!=='checkout.session.expired'&&s.status==='complete'&&s.payment_status==='paid')status='paid';
 }
 if(!status)return ignore();
 try{
  const sql=neon(process.env.DATABASE_URL);
  // Only a previously created, matching order can change. No insert, additive balance, or duplicate fulfilment.
  const rows=await sql`UPDATE public.umapi_demo_support_orders SET status=CASE WHEN status='paid' THEN 'paid' WHEN ${status}='paid' THEN 'paid' ELSE 'expired' END,paid_at=CASE WHEN ${status}='paid' THEN COALESCE(paid_at,now()) ELSE paid_at END WHERE id=${s.metadata.order_id} AND stripe_session=${s.id} AND horse=${s.metadata.horse} AND quantity=${Number(s.metadata.quantity)} AND gift_kind=${kind} AND amount=${amount} RETURNING id`;
  if(!rows.length){const pending=await sql`SELECT id FROM public.umapi_demo_support_orders WHERE id=${s.metadata.order_id} AND stripe_session IS NULL`;if(pending.length)return res.status(503).json({error:'order_link_pending'});}
  return res.status(200).json({received:true});
 }catch(e){console.warn('stripe webhook storage failure',typeof e.code==='string'&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:'unknown');return res.status(503).json({error:'retry'});}
};
module.exports.config={api:{bodyParser:false}};
