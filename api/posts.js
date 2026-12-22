const { neon } = require('@neondatabase/serverless');
const {normalizeEmail,monitorAccess}=require('../lib/monitor-access.cjs');
const memberDM=require('../lib/member-dm.cjs');
const purposes=require('../lib/support-purpose.cjs');
let schemaReady=null;
// Bump when changing the schema transaction (including the DM schema).
const schemaVersion='posts-2026-12-22-v1';
const VIDEO_MAX=100000000,VIDEO_BUDGET=600000000;
const VIDEO_TYPES=['video/mp4','video/quicktime'];
const validPoster=v=>typeof v==='string'&&v.length<=48000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
const MANAGED_HORSES=['solaris','dorado','meisa'];
function assignedHorses(email){
 if(process.env.VERCEL_GIT_COMMIT_REF!=='demo'||typeof email!=='string')return [];
 try{const config=JSON.parse(process.env.UMAPI_MANAGER_ACCOUNTS||'{}');if(!config||typeof config!=='object'||Array.isArray(config))return [];const key=email.trim().toLowerCase();const grants=Object.hasOwn(config,key)?config[key]:null;return Array.isArray(grants)?MANAGED_HORSES.filter(h=>grants.includes(h)):[];}catch{return [];}
}
// Separate owner permission; horse manager grants never imply owner access.
function isPlatformOwner(email){
 if(process.env.VERCEL_GIT_COMMIT_REF!=='demo'||typeof email!=='string')return false;
 try{const allowed=JSON.parse(process.env.UMAPI_OWNER_EMAILS||'[]');return Array.isArray(allowed)&&allowed.some(v=>typeof v==='string'&&v.trim().toLowerCase()===email.trim().toLowerCase());}catch{return false;}
}
const videoEnabled=()=>Boolean(process.env.BLOB_READ_WRITE_TOKEN)&&process.env.VERCEL_GIT_COMMIT_REF==='demo';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
function validVideo(meta,path){return meta?.pathname===path&&Number.isInteger(meta.size)&&meta.size>0&&meta.size<=VIDEO_MAX&&VIDEO_TYPES.includes(meta.contentType)&&/^https:\/\/[a-z0-9-]+\.private\.blob\.vercel-storage\.com\//i.test(meta.url);}
// Upload paths are unique and immutable. Cache only the HEAD result, never video
// bytes, viewer permissions or the mapping from a post to its storage path.
const videoHeaders=new Map();
async function rangeMetadata(path){
 const now=Date.now();
 const old=videoHeaders.get(path);
 if(old?.until>now)return old.job;
 const job=import('@vercel/blob').then(({head})=>head(path)).then(meta=>validVideo(meta,path)?meta:null);
 videoHeaders.delete(path);
 if(videoHeaders.size>=32)videoHeaders.delete(videoHeaders.keys().next().value);
 videoHeaders.set(path,{job,until:now+120000});
 let result;
 try{return result=await job;}
 finally{if(!result&&videoHeaders.get(path)?.job===job)videoHeaders.delete(path);}
}
const crypto=require('node:crypto');
const STREAM_COOKIE='__Secure-umapi-video';
const streamCookieAttrs='; Path=/api/posts; HttpOnly; Secure; SameSite=Strict';
const streamSignature=value=>crypto.createHmac('sha256',process.env.BLOB_READ_WRITE_TOKEN).update('umapi-video-session-v1:'+value).digest('base64url');
function streamTicket(id,exp){const value=Buffer.from(JSON.stringify({id,exp})).toString('base64url');return value+'.'+streamSignature(value);}
function issueVideoSession(res,id,payload){
 if(!videoEnabled())return 0;
 const exp=Math.min(Date.now()+120000,Number(payload.exp)*1000);
 if(!Number.isSafeInteger(exp)||exp<=Date.now())return 0;
 res.setHeader('Set-Cookie',STREAM_COOKIE+'='+streamTicket(id,exp)+streamCookieAttrs+'; Max-Age='+Math.max(1,Math.floor((exp-Date.now())/1000)));
 return exp;
}
function streamIdentity(cookie){
 try{const raw=(cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(STREAM_COOKIE+'='))?.slice(STREAM_COOKIE.length+1);if(!raw||raw.length>2048)return null;const [value,sig,extra]=raw.split('.');if(extra!==undefined||!value||!sig)return null;const expected=Buffer.from(streamSignature(value)),actual=Buffer.from(sig);if(expected.length!==actual.length||!crypto.timingSafeEqual(expected,actual))return null;const p=JSON.parse(Buffer.from(value,'base64url').toString('utf8'));return typeof p.id==='string'&&p.id&&Number.isSafeInteger(p.exp)&&p.exp>Date.now()?p.id:null;}catch{return null;}
}
function byteRange(header,size){if(typeof header!=='string')return null;const m=/^bytes=(\d*)-(\d*)$/.exec(header);if(!m||(!m[1]&&!m[2]))return false;let start,end;if(!m[1]){const suffix=Number(m[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return false;start=Math.max(0,size-suffix);end=size-1;}else{start=Number(m[1]);end=m[2]?Number(m[2]):size-1;if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||end<start)return false;end=Math.min(end,size-1);}return {start,end};}
const SUPPORT_ORIGIN='https://umaoshi-git-demo-umapi.vercel.app';
const SUPPORT_PRICE=300;
const giftTools=require('../lib/support-gifts.cjs');
const SUPPORT_GIFTS=giftTools.gifts;
const giftAmount=giftTools.amount;
const SUPPORT_HORSES={solaris:'ソラリス',dorado:'ドラド',meisa:'メイサ'};
const {isGiftDemo,testPaymentsEnabled:supportEnabled,testWebhookEnabled}=require('../lib/payment-mode.cjs');
async function stripeTest(path,form,key,resource='checkout/sessions'){
 if(!supportEnabled())throw Error('test_disabled');
 const headers={Authorization:'Bearer '+process.env.STRIPE_TEST_SECRET_KEY,'Stripe-Version':'2026-11-18.endive'};
 if(form){headers['Content-Type']='application/x-www-form-urlencoded';headers['Idempotency-Key']=key;}
 const response=await fetch('https://api.stripe.com/v1/'+resource+path,{method:form?'POST':'GET',headers,...(form?{body:new URLSearchParams(form)}:{}),redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!response.ok){const detail=await response.json().catch(()=>null);const safe=v=>typeof v==='string'&&/^[a-zA-Z0-9_\[\].-]{1,100}$/.test(v)?v:'unknown';console.warn('stripe test request failed',resource,form?(path.endsWith('/confirm')?'confirm':path.endsWith('/cancel')||path.endsWith('/expire')?'cancel':'create'):'retrieve',response.status,safe(detail?.error?.type),safe(detail?.error?.code),safe(detail?.error?.param));throw Error('stripe_request');}
 const data=await response.json();if(data.livemode!==false||!(resource==='payment_intents'?/^pi_[A-Za-z0-9]+$/:/^cs_test_[A-Za-z0-9]+$/).test(data.id||''))throw Error('stripe_mode');return data;
}
function validSupportSession(session,row){return session.livemode===false&&session.mode==='payment'&&session.currency==='jpy'&&session.amount_total===Number(row.amount)&&session.client_reference_id===row.id&&session.metadata?.order_id===row.id&&session.metadata?.horse===row.horse&&session.metadata?.quantity===String(row.quantity)&&(session.metadata?.gift_kind??'carrot')===row.gift_kind&&giftAmount(row.gift_kind,Number(row.quantity))===Number(row.amount)&&(!row.stripe_session||session.id===row.stripe_session);}
function supportCheckoutUrl(session){try{const u=new URL(session.url);return u.protocol==='https:'&&u.hostname==='checkout.stripe.com'&&!u.username&&!u.password&&!u.port?u.href:'';}catch{return '';}}
const stripeIntent=(path,form,key)=>stripeTest(path,form,key,'payment_intents');
function validSupportIntent(intent,row){
 return intent.livemode===false&&intent.object==='payment_intent'&&intent.currency==='jpy'&&intent.amount===Number(row.amount)&&intent.metadata?.order_id===row.id&&intent.metadata?.horse===row.horse&&intent.metadata?.quantity===String(row.quantity)&&intent.metadata?.gift_kind===row.gift_kind&&giftAmount(row.gift_kind,Number(row.quantity))===Number(row.amount)&&(!row.stripe_session||row.stripe_session===intent.id)&&(intent.status!=='succeeded'||intent.amount_received===Number(row.amount));
}
function supportIntentStatus(intent){return intent.status==='succeeded'?'paid':intent.status==='canceled'?'expired':'pending';}
async function saveSupportState(sql,row,id,status){
 const [saved]=await sql`UPDATE public.umapi_demo_support_orders SET status=CASE WHEN status='paid' OR ${status}='paid' THEN 'paid' WHEN status='expired' OR ${status}='expired' THEN 'expired' ELSE 'pending' END,paid_at=CASE WHEN ${status}='paid' THEN COALESCE(paid_at,now()) ELSE paid_at END WHERE id=${row.id} AND user_id=${id} RETURNING status`;
 if(!saved)throw Error('support_save');return saved.status;
}
const SUPPORT_KINDS=Object.keys(SUPPORT_GIFTS);
const SURVEY_OPTIONS={"gender":["男性","女性","その他"],"region":["北海道","青森県","岩手県","宮城県","秋田県","山形県","福島県","茨城県","栃木県","群馬県","埼玉県","千葉県","東京都","神奈川県","新潟県","富山県","石川県","福井県","山梨県","長野県","岐阜県","静岡県","愛知県","三重県","滋賀県","京都府","大阪府","兵庫県","奈良県","和歌山県","鳥取県","島根県","岡山県","広島県","山口県","徳島県","香川県","愛媛県","高知県","福岡県","佐賀県","長崎県","熊本県","大分県","宮崎県","鹿児島県","沖縄県","海外"],"interests":["競馬が好き","乗馬・馬術が好き","引退競走馬に関心がある","馬の写真・動画を見るのが好き","馬に関わる仕事・活動をしている","特定の推し馬がいる","これから馬について知りたい"],"source":["Instagram","X（旧Twitter）","TikTok","YouTube","友人・知人の紹介","馬術部・牧場からの紹介","インターネット検索","その他"]};
const jstToday=(now=Date.now())=>new Date(now+9*3600000).toISOString().slice(0,10);
// Demo only: self-declared age remains for statistics; all registered ages can simulate payments.
function supportAgeEligibility(dob,now=Date.now()){
 if(typeof dob!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(dob)||dob<'1900-01-01'||dob>jstToday(now))return 'survey_required';
 const d=new Date(dob+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==dob)return 'survey_required';
 const eighteenth=String(Number(dob.slice(0,4))+18).padStart(4,'0')+dob.slice(4);
 return jstToday(now)>=eighteenth?'adult':'underage';
}
async function supportAgeStatus(sql,id){
 const [profile]=await sql`SELECT birth_date::text AS dob FROM public.umapi_demo_audience_profiles WHERE user_id=${id}`;
 return supportAgeEligibility(profile?.dob);
}
function validateSurvey(b,now=Date.now()){
 const dob=b.birthDate;if(typeof dob!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(dob)||dob<'1900-01-01'||dob>jstToday(now))return null;
 const parsed=new Date(dob+'T00:00:00Z');if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==dob)return null;
 const clean={birthDate:dob};for(const k of ['gender','region','source']){const v=b[k];if(v!==null&&v!==''&&!SURVEY_OPTIONS[k].includes(v))return null;clean[k]=v||null;}
 if(!Array.isArray(b.interests)||b.interests.length>SURVEY_OPTIONS.interests.length||!b.interests.every(v=>SURVEY_OPTIONS.interests.includes(v)))return null;
 clean.interests=[...new Set(b.interests)];return clean;
}
function safeAudience(rows){
 const out={age:[],gender:[],region:[],interests:[],source:[]};
 for(const dimension of Object.keys(out)){
  const groups=rows.filter(r=>r.dimension===dimension);
  // Do not expose small cohorts or small purchaser groups. Complementary suppression
  // prevents subtraction of a single withheld purchaser group from the overall total.
  const visible=groups.filter(r=>Number(r.members)>=5);
  if(dimension!=='interests'&&groups.filter(r=>Number(r.members)>0&&Number(r.members)<5).length===1&&visible.length){
   // Hide one additional membership cohort instead of revealing the small group's count by subtraction.
   visible.sort((a,b)=>Number(a.members)-Number(b.members));visible.shift();
  }
  const canShow=visible.filter(r=>Number(r.supporters)>=5);
  const suppressed=groups.filter(r=>!canShow.includes(r)&&Number(r.supporters)>0);
  const hideAllMoney=dimension!=='interests'&&suppressed.length===1;
  for(const r of visible){
   const members=Number(r.members),supporters=Number(r.supporters),gross=Number(r.gross);
   if(![members,supporters,gross].every(Number.isSafeInteger)||members<5||supporters<0||supporters>members||gross<0)continue;
   out[dimension].push({label:String(r.label),members,supporters:!hideAllMoney&&supporters>=5?supporters:null,gross:!hideAllMoney&&supporters>=5?gross:null});
  }
 }
 return out;
}
function supportPolicyInput(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!SUPPORT_KINDS.includes(k)))return null;
 if(!Object.hasOwn(value,'bunch'))value={...value,bunch:{open:true,limit:null}};
 const clean={};for(const k of SUPPORT_KINDS){const p=value[k];if(!p||typeof p.open!=='boolean'||!(p.limit===null||Number.isInteger(p.limit)&&p.limit>=1&&p.limit<=10000))return null;clean[k]={open:k==='bouquet'?p.open:true,limit:k==='bouquet'?p.limit:null};}return clean;
}
async function supportAvailability(sql,horse){
 const [policy]=await sql`SELECT (settings->'bouquet'->>'open')::boolean AS bouquet_open,(settings->'bouquet'->>'limit')::integer AS bouquet_limit FROM public.umapi_demo_support_policy WHERE horse=${horse}`;
 const counts=await sql`SELECT gift_kind,count(*)::int AS used FROM public.umapi_demo_support_orders WHERE horse=${horse} AND status IN ('pending','paid') AND created_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo') GROUP BY gift_kind`;
 const settings={carrot:{open:true,limit:null},bunch:{open:true,limit:null},basket:{open:true,limit:null},bouquet:{open:policy?.bouquet_open!==false,limit:policy?.bouquet_limit==null?null:Number(policy.bouquet_limit)}};
 const result={};for(const k of SUPPORT_KINDS){const p=settings[k],used=Number(counts.find(r=>r.gift_kind===k)?.used||0);result[k]={...p,used,available:p.open&&(p.limit===null||used<p.limit)};}return result;
}
let cachedJwks=null,cachedJwksUrl='';
module.exports = async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(!['GET','POST'].includes(req.method)) return res.status(405).json({error:'method'});
 const giftAction=req.body?.action;
 if(!isGiftDemo()&&(req.query?.supportVideo!==undefined||(typeof giftAction==='string'&&giftAction.startsWith('support'))))return res.status(403).json({error:'test_only'});
 const streaming=req.method==='GET'&&req.query?.stream==='1'&&req.query?.video!==undefined;
 if(req.method==='POST'&&req.body?.action==='clearVideoSession'){res.setHeader('Set-Cookie',STREAM_COOKIE+'='+streamCookieAttrs+'; Max-Age=0');return res.status(200).json({ok:true});}
 if(streaming&&(!videoEnabled()||req.headers['sec-fetch-site']==='cross-site'))return res.status(401).json({error:'auth'});
 const streamUser=streaming?streamIdentity(req.headers.cookie):null;
 const match=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(req.headers.authorization||'');
 if(!match&&!streamUser) return res.status(401).json({error:'auth',stage:'header'});
 let stage='database';
 try{
  const sql=neon(process.env.DATABASE_URL);
  stage='session';
  let payload;
  if(streamUser)payload={sub:streamUser};else{
  const {createRemoteJWKSet,jwtVerify}=await import('jose');
  const base=new URL(process.env.NEON_AUTH_URL);
  const jwksUrl=base.href.replace(/\/$/,'')+'/.well-known/jwks.json';
  if(!cachedJwks||cachedJwksUrl!==jwksUrl){cachedJwks=createRemoteJWKSet(new URL(jwksUrl));cachedJwksUrl=jwksUrl;}
  const jwks=cachedJwks;
  try{({payload}=await jwtVerify(match[1],jwks,{issuer:base.origin,requiredClaims:['sub','exp'],algorithms:['EdDSA','RS256','ES256']}));}catch(e){console.warn('posts JWT verification failed',e.code||'unknown');return res.status(401).json({error:'auth',stage:'session'});}
  }
  if(typeof payload.sub!=='string'||!payload.sub)return res.status(401).json({error:'auth'});
  const version='demo-2026-12-10-v2',action=req.method==='POST'?req.body?.action:null;
  const bootstrap=action==='legalStatus'&&req.body.bootstrap===true;
  const checkHome=bootstrap||action==='photos'||action==='videoPosters'||
    (req.method==='GET'&&req.query?.home==='1'&&req.query?.compact==='1');
  // A fresh identity and access snapshot per request, even on a warm worker.
  // Only a completed schema migration is reusable between users.
  let snapshot,rows;
  if(process.env.VERCEL_GIT_COMMIT_REF==='demo'&&(checkHome||!schemaReady)){
   try{
    rows=await sql`SELECT u.id::text AS id,u.email,m.email AS invited_email,l.accepted_at,
      p.user_id IS NOT NULL AS complete,p.horse_guide_pending,
      EXISTS(SELECT 1 FROM public.umapi_demo_monitor_migrations WHERE name=${schemaVersion}) AS migrated
     FROM neon_auth."user" u
     LEFT JOIN public.umapi_demo_monitor_access m ON m.email=lower(trim(u.email)) AND m.active
     LEFT JOIN public.umapi_demo_legal_acceptances l ON l.user_id=u.id::text AND l.version=${version}
     LEFT JOIN public.umapi_demo_audience_profiles p ON p.user_id=u.id::text
     WHERE u.id::text=${payload.sub} AND u."emailVerified"=true LIMIT 1`;
    if(rows[0]?.migrated===true){
     schemaReady??=Promise.resolve();
     if(checkHome)snapshot=rows[0];
    }
   }catch(e){
    if(!['42P01','42703'].includes(e.code))throw e; // New or older installation.
   }
  }
  rows??=await sql`SELECT id::text AS id,email FROM neon_auth."user" WHERE id::text=${payload.sub} AND "emailVerified"=true LIMIT 1`;
  if(!rows.length) return res.status(401).json({error:'auth',stage:'identity'});
  const id=rows[0].id,managerHorses=assignedHorses(rows[0].email),platformOwner=isPlatformOwner(rows[0].email);
  const postVideo=target=>sql`SELECT p.video_path FROM public.umapi_demo_posts p WHERE p.id=${target} AND p.video_path<>'' AND (p.post_kind IN ('normal','reel_feed') OR p.user_id=${id} OR p.story_until>now() OR (p.reel_at IS NOT NULL AND p.video_path<>'')) AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id})`;
  let streamRows;
  stage='table';
  if(!schemaReady){schemaReady=sql.transaction([  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_posts (id uuid PRIMARY KEY, user_id text NOT NULL, horse_id text NOT NULL CHECK(horse_id IN ('solaris','dorado','meisa')), body text NOT NULL, photo text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now())`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_post_reports (post_id uuid NOT NULL REFERENCES public.umapi_demo_posts(id) ON DELETE CASCADE, user_id text NOT NULL, created_at timestamptz DEFAULT now(), PRIMARY KEY(post_id,user_id))`,
  sql`ALTER TABLE public.umapi_demo_posts ALTER COLUMN horse_id DROP NOT NULL`,
  sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS horse_ids text[]`,
  sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS edited_at timestamptz`,
  sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS extra_photos text[] NOT NULL DEFAULT ARRAY[]::text[]`,
  sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS video_path text NOT NULL DEFAULT ''`,
  sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS video_poster text NOT NULL DEFAULT ''`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_support_purposes (
   horse text PRIMARY KEY CHECK(horse IN ('solaris','dorado','meisa')),
   categories jsonb NOT NULL CHECK(jsonb_typeof(categories)='array'),
   updated_at timestamptz NOT NULL DEFAULT now())`,
  sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS activity_report boolean NOT NULL DEFAULT false`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_support_orders (id uuid PRIMARY KEY,user_id text NOT NULL,horse text NOT NULL CHECK(horse IN ('solaris','dorado','meisa')),quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 10),amount integer NOT NULL CHECK(amount=quantity*300),stripe_session text UNIQUE,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','expired')),created_at timestamptz NOT NULL DEFAULT now(),paid_at timestamptz)`,
  sql`ALTER TABLE public.umapi_demo_support_orders ADD COLUMN IF NOT EXISTS gift_kind text NOT NULL DEFAULT 'carrot', ADD COLUMN IF NOT EXISTS thanks_video_path text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS thanks_sent_at timestamptz`,
  sql`ALTER TABLE public.umapi_demo_support_orders
   ADD COLUMN IF NOT EXISTS gift_version smallint NOT NULL DEFAULT 0,
   ADD COLUMN IF NOT EXISTS gift_nick varchar(12) NOT NULL DEFAULT '',
   ADD COLUMN IF NOT EXISTS gift_message varchar(40) NOT NULL DEFAULT ''`,
  sql`DO $$ DECLARE legacy record; BEGIN FOR legacy IN SELECT conname FROM pg_constraint WHERE conrelid='public.umapi_demo_support_orders'::regclass AND contype='c' AND regexp_replace(pg_get_expr(conbin,conrelid),'[[:space:]()]','','g')='amount=quantity*300' LOOP EXECUTE format('ALTER TABLE public.umapi_demo_support_orders DROP CONSTRAINT %I',legacy.conname); END LOOP; IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.umapi_demo_support_orders'::regclass AND conname='umapi_demo_gift_price_v5') THEN
   ALTER TABLE public.umapi_demo_support_orders DROP CONSTRAINT IF EXISTS umapi_demo_support_gift_price_check;
   ALTER TABLE public.umapi_demo_support_orders ADD CONSTRAINT umapi_demo_gift_price_v5 CHECK ((gift_kind='carrot' AND amount=quantity*300) OR (gift_kind='bunch' AND quantity=1 AND amount=1000) OR (gift_kind='basket' AND quantity=1 AND amount=3000) OR (gift_kind='bouquet' AND quantity=1 AND amount=10000)); END IF; END $$`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_support_user_idx ON public.umapi_demo_support_orders(user_id,created_at DESC)`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_active_days (user_id text NOT NULL,day date NOT NULL,PRIMARY KEY(user_id,day))`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_active_days_day_idx ON public.umapi_demo_active_days(day,user_id)`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_media_days (user_id text NOT NULL,day date NOT NULL,post_id uuid NOT NULL,kind text NOT NULL CHECK(kind IN ('reel','story')),horse text NOT NULL CHECK(horse IN ('solaris','dorado','meisa')),PRIMARY KEY(user_id,day,post_id,kind))`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_media_days_day_idx ON public.umapi_demo_media_days(day,kind,horse)`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_listing_drafts (id uuid PRIMARY KEY,horse_name text NOT NULL CHECK(char_length(horse_name) BETWEEN 1 AND 60),organization text NOT NULL CHECK(char_length(organization) BETWEEN 1 AND 100),manager_id text,notes text NOT NULL DEFAULT '' CHECK(char_length(notes)<=500),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now())`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_test_feedback (user_id text PRIMARY KEY,ease integer NOT NULL CHECK(ease BETWEEN 1 AND 5),return_intent integer NOT NULL CHECK(return_intent BETWEEN 1 AND 5),recommend integer NOT NULL CHECK(recommend BETWEEN 1 AND 5),support_intent text NOT NULL CHECK(support_intent IN ('yes','maybe','no','unknown')),favorite text NOT NULL CHECK(favorite IN ('horse','feed','media','community','gift','dm','other','unknown')),comment text NOT NULL DEFAULT '' CHECK(char_length(comment)<=1000),created_at timestamptz NOT NULL DEFAULT now())`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_legal_acceptances (user_id text NOT NULL,version text NOT NULL,accepted_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,version))`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_monitor_access (email text PRIMARY KEY,cohort text NOT NULL CHECK(cohort IN ('development','monitor')),active boolean NOT NULL DEFAULT true,invited_at timestamptz NOT NULL DEFAULT now())`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_monitor_links (id uuid PRIMARY KEY,token_hash text UNIQUE NOT NULL,max_members integer NOT NULL CHECK(max_members BETWEEN 1 AND 100),active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL)`,
  sql`ALTER TABLE public.umapi_demo_monitor_access ADD COLUMN IF NOT EXISTS link_id uuid REFERENCES public.umapi_demo_monitor_links(id)`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_monitor_access_link_idx ON public.umapi_demo_monitor_access(link_id)`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_monitor_migrations (name text PRIMARY KEY)`,
  sql`WITH once AS (INSERT INTO public.umapi_demo_monitor_migrations(name) VALUES('initial-dev-members-v1') ON CONFLICT DO NOTHING RETURNING name) INSERT INTO public.umapi_demo_monitor_access(email,cohort) SELECT DISTINCT lower(trim(u.email)),'development' FROM once CROSS JOIN neon_auth."user" u JOIN public.umapi_demo_legal_acceptances a ON a.user_id=u.id::text WHERE u."emailVerified"=true AND u.email IS NOT NULL AND trim(u.email)<>'' ON CONFLICT DO NOTHING`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_audience_profiles (user_id text PRIMARY KEY,birth_date date NOT NULL,gender text,region text,interests text[] NOT NULL DEFAULT ARRAY[]::text[],source text,updated_at timestamptz NOT NULL DEFAULT now())`,
  sql`ALTER TABLE public.umapi_demo_audience_profiles ADD COLUMN IF NOT EXISTS horse_guide_pending boolean NOT NULL DEFAULT false`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_support_policy (horse text PRIMARY KEY CHECK(horse IN ('solaris','dorado','meisa')),settings jsonb NOT NULL DEFAULT '{"carrot":{"open":true,"limit":null},"basket":{"open":true,"limit":null},"bouquet":{"open":true,"limit":null}}'::jsonb)`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_support_horse_month_idx ON public.umapi_demo_support_orders(horse,gift_kind,created_at) WHERE status IN ('pending','paid')`,
  sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS managed_horse text`,
  sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS reel_at timestamptz`,
  sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS story_until timestamptz`,
  sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS post_kind text NOT NULL DEFAULT 'normal' CHECK(post_kind IN ('normal','story','reel','reel_feed'))`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_video_slots (post_id uuid PRIMARY KEY,user_id text NOT NULL,slot int UNIQUE NOT NULL CHECK(slot BETWEEN 1 AND 20),owner_slot int NOT NULL CONSTRAINT umapi_demo_video_slots_owner_slot_v2_check CHECK(owner_slot BETWEEN 1 AND 20),pathname text UNIQUE NOT NULL,expires_at timestamptz NOT NULL,state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','published','discarded')),UNIQUE(user_id,owner_slot))`,
  sql`DO $umapi$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.umapi_demo_video_slots'::regclass AND conname='umapi_demo_video_slots_owner_slot_v2_check') THEN ALTER TABLE public.umapi_demo_video_slots DROP CONSTRAINT IF EXISTS umapi_demo_video_slots_owner_slot_check; ALTER TABLE public.umapi_demo_video_slots ADD CONSTRAINT umapi_demo_video_slots_owner_slot_v2_check CHECK(owner_slot BETWEEN 1 AND 20); END IF; END; $umapi$`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_activity_by_horse ON public.umapi_demo_posts(managed_horse,created_at DESC) WHERE activity_report`,
  sql`ALTER TABLE public.umapi_demo_video_slots ADD COLUMN IF NOT EXISTS managed_horse text`,
  sql`ALTER TABLE public.umapi_demo_video_slots ADD COLUMN IF NOT EXISTS private_support boolean NOT NULL DEFAULT false`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_private_video_slots (order_id uuid PRIMARY KEY REFERENCES public.umapi_demo_support_orders(id),user_id text NOT NULL,pathname text UNIQUE NOT NULL,reserved_bytes int NOT NULL CHECK(reserved_bytes BETWEEN 1 AND 100000000),media_type text NOT NULL CHECK(media_type IN ('video/mp4','video/quicktime')),expires_at timestamptz NOT NULL,state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','published','discarded')))`,
  sql`ALTER TABLE public.umapi_demo_video_slots ADD COLUMN IF NOT EXISTS reserved_bytes integer NOT NULL DEFAULT 30000000 CHECK(reserved_bytes BETWEEN 1 AND 100000000)`,
  sql`ALTER TABLE public.umapi_demo_video_slots ADD COLUMN IF NOT EXISTS media_type text NOT NULL DEFAULT 'video/mp4' CHECK(media_type IN ('video/mp4','video/quicktime'))`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_post_reactions (post_id uuid NOT NULL REFERENCES public.umapi_demo_posts(id) ON DELETE CASCADE,user_id text NOT NULL,kind text NOT NULL CHECK(kind IN ('like','repost')),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(post_id,user_id,kind))`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_reel_saves (post_id uuid NOT NULL REFERENCES public.umapi_demo_posts(id) ON DELETE CASCADE,user_id text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,post_id))`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_post_comments (id uuid PRIMARY KEY,post_id uuid NOT NULL REFERENCES public.umapi_demo_posts(id) ON DELETE CASCADE,user_id text NOT NULL,body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 500),created_at timestamptz NOT NULL DEFAULT now())`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_notification_reads (recipient_id text NOT NULL, event_key text NOT NULL, read_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(recipient_id,event_key))`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_user_follows (follower_id text NOT NULL,followed_id text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(follower_id,followed_id),CHECK(follower_id<>followed_id))`,
  ...memberDM.schema(sql),
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_user_follows_target_idx ON public.umapi_demo_user_follows(followed_id,created_at)`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_reactions_user_idx ON public.umapi_demo_post_reactions(user_id,kind,created_at DESC)`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_posts_owner_idx ON public.umapi_demo_posts(user_id)`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_comments_post_idx ON public.umapi_demo_post_comments(post_id,created_at)`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_comment_reports (comment_id uuid NOT NULL REFERENCES public.umapi_demo_post_comments(id) ON DELETE CASCADE,user_id text NOT NULL,PRIMARY KEY(comment_id,user_id))`,
sql`INSERT INTO public.umapi_demo_posts(id,user_id,horse_id,body,photo) VALUES ('00000000-0000-4000-8000-000000000001','system:daily','solaris','',''),('00000000-0000-4000-8000-000000000002','system:daily','solaris','',''),('00000000-0000-4000-8000-000000000003','system:daily','solaris','',''),('00000000-0000-4000-8000-000000000004','system:daily','dorado','',''),('00000000-0000-4000-8000-000000000005','system:daily','dorado','',''),('00000000-0000-4000-8000-000000000006','system:daily','dorado','',''),('00000000-0000-4000-8000-000000000007','system:daily','dorado','',''),('00000000-0000-4000-8000-000000000008','system:daily','meisa','',''),('00000000-0000-4000-8000-000000000009','system:daily','meisa','',''),('00000000-0000-4000-8000-000000000010','system:daily','meisa','','') ON CONFLICT DO NOTHING`,
  sql`INSERT INTO public.umapi_demo_monitor_migrations(name) VALUES(${schemaVersion}) ON CONFLICT DO NOTHING`
]).catch(e=>{schemaReady=null;throw e;});}await schemaReady;
  if(process.env.VERCEL_GIT_COMMIT_REF==='demo'){
   if(action==='monitorRedeem'){
    const token=req.body.token,email=normalizeEmail(rows[0].email);
    if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||!email)return res.status(400).json({error:'invite_invalid'});
    if(await monitorAccess(sql,email))return res.status(200).json({joined:true});
    const hash=crypto.createHash('sha256').update(token).digest('hex');
    // Lock the link first, then count claims in a fresh READ COMMITTED statement.
    // The email primary key prevents duplicate claims, even through different links.
    const [locked,inserted]=await sql.transaction([
     sql`SELECT id FROM public.umapi_demo_monitor_links WHERE token_hash=${hash} FOR UPDATE`,
     sql`INSERT INTO public.umapi_demo_monitor_access(email,cohort,active,link_id)
      SELECT ${email},'monitor',true,l.id FROM public.umapi_demo_monitor_links l
      WHERE l.token_hash=${hash} AND l.active AND l.expires_at>now()
       AND (SELECT count(*) FROM public.umapi_demo_monitor_access a WHERE a.link_id=l.id)<l.max_members
      ON CONFLICT(email) DO NOTHING RETURNING email`
    ],{isolationLevel:'ReadCommitted'});
    if(inserted.length||await monitorAccess(sql,email))return res.status(200).json({joined:true});
    return res.status(403).json({error:'invite_unavailable'});
   }
   const acceptance=()=>sql`SELECT l.accepted_at,p.user_id IS NOT NULL AS complete,p.horse_guide_pending
    FROM public.umapi_demo_legal_acceptances l
    LEFT JOIN public.umapi_demo_audience_profiles p ON ${bootstrap} AND p.user_id=l.user_id
    WHERE l.user_id=${id} AND l.version=${version}`;
   // Overlap independent permission reads. A legalAccept write still needs a fresh read afterwards.
   const checkStream=streaming&&req.query.supportVideo===undefined&&uuid(req.query.video);
   const [invited,batch,checked]=await Promise.all([
    snapshot?.invited_email===normalizeEmail(rows[0].email)||monitorAccess(sql,rows[0].email),
    checkStream?sql.transaction([acceptance(),postVideo(req.query.video)]):null,
    checkHome&&!checkStream?(snapshot?(snapshot.accepted_at?[snapshot]:[]):acceptance()):null
   ]);
   if(batch)streamRows=batch[1];
   if(!invited){
    if(action==='legalStatus')return res.status(200).json({version,accepted:false,invited:false,acceptedAt:null});
    if(!['supportVerify','supportCancel','supportHistory'].includes(action))return res.status(403).json({error:'invite_required'});
   }
   if(action==='legalAccept'){
    if(req.body.version!==version||req.body.agree!==true)return res.status(400).json({error:'legal_version'});
    await sql`INSERT INTO public.umapi_demo_legal_acceptances(user_id,version) VALUES(${id},${version}) ON CONFLICT DO NOTHING`;
   }
   const [legal]=batch?.[0]??checked??await acceptance();
   if(bootstrap&&legal){
    const complete=legal.complete===true;
    const status={version,accepted:true,invited:true,acceptedAt:legal.accepted_at,complete,showHorseGuide:legal.horse_guide_pending===true,videoUntil:complete?issueVideoSession(res,id,payload):0};
    // The optional first page is only available after all onboarding checks pass.
    if(complete&&req.body.includeHome===true){
     try{status.feed=await readFeed({compact:true,home:true});}
     catch{console.warn('initial home unavailable');} // Client can retry the ordinary GET.
     if(status.feed&&req.body.cover){
      try{await includeCover(status.feed,req.body.cover);}
      catch{console.warn('initial cover unavailable');} // Keep the compact page usable.
     }
    }
    return res.status(200).json(status);
   }
   if(action==='legalStatus'||action==='legalAccept')return res.status(200).json({version,accepted:!!legal,invited:true,acceptedAt:legal?.accepted_at??null});
   // Preserve reconciliation/cancellation and past order access even if consent has not yet been given.
   if(!legal&&!['supportVerify','supportCancel','supportHistory'].includes(action))return res.status(403).json({error:'legal_required',version});
  }
  if(req.method==='POST'&&req.body?.action==='videoSession'){
   if(!videoEnabled())return res.status(503).json({error:'video_disabled'});
   const exp=issueVideoSession(res,id,payload);
   if(!exp)return res.status(401).json({error:'auth'});
   return res.status(200).json({expiresAt:exp});
  }
  stage='write';
  if(req.method==='POST'&&memberDM.actions.has(req.body?.action)){
   if(process.env.VERCEL_GIT_COMMIT_REF!=='demo')return res.status(403).json({error:'test_only'});
   return await memberDM.handle(sql,id,req.body,res);
  }
  // Like history is private to the verified account. Only currently visible posts are returned.
  if(req.method==='GET'&&req.query?.likedPosts==='1'){
   const posts=await sql`SELECT p.id::text AS id,p.body,p.managed_horse,p.horse_id,p.reel_at,p.story_until,p.post_kind,p.created_at,(p.video_path<>'') AS has_video,(p.photo<>'') AS has_photo,(p.user_id='system:daily') AS daily,COALESCE(u.name,'馬の日常') AS author
   FROM public.umapi_demo_post_reactions l JOIN public.umapi_demo_posts p ON p.id=l.post_id LEFT JOIN neon_auth."user" u ON u.id::text=p.user_id
   WHERE l.user_id=${id} AND l.kind='like' AND (p.post_kind IN ('normal','reel_feed') OR p.story_until>now() OR (p.reel_at IS NOT NULL AND p.video_path<>'')) AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id}) ORDER BY l.created_at DESC,p.id DESC LIMIT 150`;
   return res.status(200).json({posts});
  }
  // Publication reuses the existing post and its private media; no duplicate upload.
  if(req.method==='GET'&&(req.query?.managerMedia==='1'||req.query?.reelId!==undefined)){
   const target=req.query.reelId??null;
   if(target!==null&&!uuid(target))return res.status(400).json({error:'input'});
   const media=await sql`SELECT p.id::text AS id,p.managed_horse,p.body,p.created_at,p.reel_at,p.story_until,(p.video_path<>'') AS has_video,(p.photo<>'') AS has_photo,(p.user_id=${id}) AS mine,
   (SELECT v.reserved_bytes FROM public.umapi_demo_video_slots v WHERE v.post_id=p.id AND v.state='published') AS video_bytes,
   (SELECT count(*)::int FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.kind='like') AS likes,
   EXISTS(SELECT 1 FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.kind='like' AND r.user_id=${id}) AS liked,
   (SELECT count(*)::int FROM public.umapi_demo_post_comments c WHERE c.post_id=p.id AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_comment_reports cr WHERE cr.comment_id=c.id AND cr.user_id=${id})) AS comments
   FROM public.umapi_demo_posts p
   WHERE p.managed_horse IN ('solaris','dorado','meisa') AND (p.story_until>now() OR (p.reel_at IS NOT NULL AND p.video_path<>'')) AND (${target}::uuid IS NULL OR p.id=${target}::uuid) AND (${target}::uuid IS NULL OR (p.reel_at IS NOT NULL AND p.video_path<>'')) AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id}) ORDER BY GREATEST(p.reel_at,p.story_until-interval '24 hours') DESC,p.id DESC LIMIT 150`;
   return res.status(200).json({media,serverTime:new Date().toISOString()});
  }
  if(req.method==='POST'&&req.body?.action==='saveReel')return res.status(403).json({error:'saving_disabled'});
  if(req.method==='POST'&&req.body?.action==='publishMedia'){
   const b=req.body;
   if(!uuid(b.id)||!['reel','story'].includes(b.kind)||typeof b.active!=='boolean')return res.status(400).json({error:'input'});
   if(!managerHorses.length)return res.status(403).json({error:'manager_required'});
   const grants=JSON.stringify(managerHorses);
   const updated=b.kind==='reel'?await sql`UPDATE public.umapi_demo_posts SET reel_at=CASE WHEN ${b.active} THEN COALESCE(reel_at,now()) ELSE NULL END WHERE id=${b.id} AND user_id=${id} AND managed_horse IN (SELECT jsonb_array_elements_text(${grants}::jsonb)) AND video_path<>'' RETURNING id::text AS id,reel_at,story_until`:await sql`UPDATE public.umapi_demo_posts SET story_until=CASE WHEN ${b.active} THEN now()+interval '24 hours' ELSE NULL END WHERE id=${b.id} AND user_id=${id} AND managed_horse IN (SELECT jsonb_array_elements_text(${grants}::jsonb)) AND (photo<>'' OR video_path<>'') RETURNING id::text AS id,reel_at,story_until`;
   return updated.length?res.status(200).json({post:updated[0]}):res.status(404).json({error:'post'});
  }
  // Manager access is granted only by the server-side verified account allowlist.
  if(req.method==='GET'&&req.query?.managerPosts==='1'){
   if(!managerHorses.length)return res.status(403).json({error:'manager_required'});
   const posts=await sql`SELECT id::text AS id,managed_horse,body,created_at,reel_at,story_until,post_kind,(video_path<>'') AS has_video,(photo<>'') AS has_photo FROM public.umapi_demo_posts WHERE user_id=${id} AND managed_horse IN (SELECT jsonb_array_elements_text(${JSON.stringify(managerHorses)}::jsonb)) ORDER BY created_at DESC LIMIT 50`;
   return res.status(200).json({posts,managerHorses,videoEnabled:videoEnabled()});
  }
  // Video storage is private, and only enabled on the demo branch.
  if(req.method==='GET'&&(req.query?.video!==undefined||req.query?.supportVideo!==undefined)){
   if(!videoEnabled())return res.status(503).json({error:'video_disabled'});
   const privateSupport=req.query.supportVideo!==undefined,target=privateSupport?req.query.supportVideo:req.query.video;if(!uuid(target))return res.status(400).json({error:'input'});
   const [row]=privateSupport?await sql`SELECT thanks_video_path AS video_path FROM public.umapi_demo_support_orders WHERE id=${target} AND user_id=${id} AND status='paid' AND gift_kind='bouquet' AND thanks_sent_at IS NOT NULL AND thanks_video_path<>''`:(streamRows??await postVideo(target));
   if(!row)return res.status(404).json({error:'post'});
   if(streaming&&req.headers.range!==undefined){
    const meta=await rangeMetadata(row.video_path);
    if(!meta)return res.status(404).json({error:'video'});
    const range=byteRange(req.headers.range,meta.size);
    if(!range){res.setHeader('Content-Range','bytes */'+meta.size);return res.status(416).end();}
    const {start,end}=range,expected='bytes '+start+'-'+end+'/'+meta.size;
    const stop=new AbortController();const close=()=>stop.abort();res.once('close',close);
    try{
     const upstream=await fetch(meta.url,{headers:{Authorization:'Bearer '+process.env.BLOB_READ_WRITE_TOKEN,Range:'bytes='+start+'-'+end,'Accept-Encoding':'identity'},redirect:'error',signal:stop.signal});
     if(upstream.status!==206||upstream.headers.get('content-range')!==expected||Number(upstream.headers.get('content-length'))!==end-start+1||!upstream.body){await upstream.body?.cancel();return res.status(502).json({error:'range_unavailable'});}
     res.statusCode=206;res.setHeader('Content-Range',expected);res.setHeader('Accept-Ranges','bytes');res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type',meta.contentType);res.setHeader('Content-Length',String(end-start+1));res.setHeader('Content-Disposition','inline');res.setHeader('X-Content-Type-Options','nosniff');
     const {Readable}=require('node:stream');const {pipeline}=require('node:stream/promises');await pipeline(Readable.fromWeb(upstream.body),res);return;
    }finally{res.removeListener('close',close);}
   }
   const {get}=await import('@vercel/blob');
   // Each upload has a unique immutable path; access is checked above on every request.
   const media=await get(row.video_path,{access:'private',useCache:true});
   if(media?.statusCode!==200||!validVideo(media.blob,row.video_path)){if(media?.stream)await media.stream.cancel();return res.status(404).json({error:'video'});}
   res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type',media.blob.contentType);res.setHeader('Content-Length',String(media.blob.size));res.setHeader('Content-Disposition','inline');res.setHeader('X-Content-Type-Options','nosniff');if(streaming)res.setHeader('Accept-Ranges','bytes');
   const {Readable}=require('node:stream');const {pipeline}=require('node:stream/promises');
   await pipeline(Readable.fromWeb(media.stream),res);return;
  }
  if(req.method==='POST'&&['reserveVideo','supportReserveVideo'].includes(req.body?.action)){
   if(!videoEnabled())return res.status(503).json({error:'video_disabled'});
   const b=req.body,privateSupport=b.action==='supportReserveVideo';if(!managerHorses.includes(b.managedHorse))return res.status(403).json({error:'manager_required'});
   const type=b.contentType??'video/mp4';
   if(!uuid(b.id)||!Number.isInteger(b.size)||b.size<1||b.size>VIDEO_MAX||!VIDEO_TYPES.includes(type))return res.status(400).json({error:'input'});
   if(privateSupport){
    const [order]=await sql`SELECT id FROM public.umapi_demo_support_orders WHERE id=${b.id} AND horse=${b.managedHorse} AND gift_kind='bouquet' AND status='paid' AND thanks_video_path=''`;if(!order)return res.status(404).json({error:'order'});
    const {head,del,BlobNotFoundError}=await import('@vercel/blob');
    const stale=await sql`UPDATE public.umapi_demo_private_video_slots SET state='discarded' WHERE order_id IN (SELECT order_id FROM public.umapi_demo_private_video_slots WHERE (state='reserved' OR state='discarded') AND expires_at<now()-interval '5 minutes' LIMIT 3) AND state IN ('reserved','discarded') RETURNING order_id,pathname`;
    for(const row of stale){try{await del(row.pathname);await sql`DELETE FROM public.umapi_demo_private_video_slots WHERE order_id=${row.order_id} AND pathname=${row.pathname} AND state='discarded'`;}catch{console.warn('private video cleanup pending');}}
    let [slot]=await sql`SELECT pathname,reserved_bytes,media_type,expires_at,state FROM public.umapi_demo_private_video_slots WHERE order_id=${b.id} AND user_id=${id}`;
    if(!slot){
     const pathname='demo/private-thanks/'+b.id+'-'+crypto.randomUUID()+(type==='video/quicktime'?'.mov':'.mp4');
     try{const [allocated]=await sql.transaction([sql`INSERT INTO public.umapi_demo_private_video_slots(order_id,user_id,pathname,reserved_bytes,media_type,expires_at) SELECT ${b.id},${id},${pathname},${b.size},${type},now()+interval '15 minutes' WHERE (SELECT count(*) FROM public.umapi_demo_private_video_slots)<10 AND (SELECT COALESCE(sum(reserved_bytes),0) FROM public.umapi_demo_private_video_slots)+${b.size}<=200000000 ON CONFLICT DO NOTHING RETURNING pathname,reserved_bytes,media_type,expires_at,state`],{isolationLevel:'Serializable'});[slot]=allocated;}catch(e){if(e.code==='40001')return res.status(409).json({error:'video_retry'});throw e;}
    }
    if(!slot||slot.state!=='reserved')return res.status(429).json({error:'video_limit'});
    if(slot.media_type!==type||slot.reserved_bytes!==b.size)return res.status(409).json({error:'video_reservation'});
    let existing;try{existing=await head(slot.pathname);}catch(e){if(!(e instanceof BlobNotFoundError))throw e;}
    if(existing){if(!validVideo(existing,slot.pathname)||existing.contentType!==type||existing.size!==b.size)return res.status(409).json({error:'video_invalid'});return res.status(200).json({uploaded:true});}
    const validUntil=Date.parse(slot.expires_at);if(!Number.isFinite(validUntil)||validUntil<=Date.now())return res.status(409).json({error:'video_expired'});
    const {generateClientTokenFromReadWriteToken}=await import('@vercel/blob/client');
    const token=await generateClientTokenFromReadWriteToken({pathname:slot.pathname,maximumSizeInBytes:slot.reserved_bytes,allowedContentTypes:[type],addRandomSuffix:false,allowOverwrite:false,validUntil});
    return res.status(200).json({pathname:slot.pathname,token});
   }
   const {head,del,BlobNotFoundError}=await import('@vercel/blob');
   // Slots remain reserved until a token cannot be used again. Cleanup is idempotent.
   const stale=await sql`UPDATE public.umapi_demo_video_slots SET state='discarded' WHERE post_id IN(SELECT post_id FROM public.umapi_demo_video_slots WHERE (state='discarded' AND expires_at<now()-interval '1 hour') OR (state='reserved' AND expires_at<now()-interval '5 minutes') LIMIT 3) AND state IN ('discarded','reserved') RETURNING post_id,pathname`;
   for(const row of stale){try{await del(row.pathname);await sql`DELETE FROM public.umapi_demo_video_slots WHERE post_id=${row.post_id} AND pathname=${row.pathname} AND state='discarded'`;}catch{console.warn('video cleanup pending');}}
   const pathname='demo/videos/'+b.id+'-'+require('node:crypto').randomUUID()+(type==='video/quicktime'?'.mov':'.mp4');
   let [slot]=await sql`SELECT post_id,pathname,expires_at,state,managed_horse,reserved_bytes,media_type,private_support FROM public.umapi_demo_video_slots WHERE post_id=${b.id} AND user_id=${id}`;
   if(!slot){
    try{const [allocated]=await sql.transaction([sql`INSERT INTO public.umapi_demo_video_slots(post_id,user_id,slot,owner_slot,pathname,expires_at,managed_horse,reserved_bytes,media_type,private_support) SELECT ${b.id},${id},s,o,${pathname},now()+interval '15 minutes',${b.managedHorse},${b.size},${type},false FROM generate_series(1,20) s CROSS JOIN generate_series(1,20) o WHERE NOT EXISTS(SELECT 1 FROM public.umapi_demo_video_slots v WHERE v.slot=s OR (v.user_id=${id} AND v.owner_slot=o)) AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_posts p WHERE p.id=${b.id}) AND (SELECT COALESCE(sum(reserved_bytes),0) FROM public.umapi_demo_video_slots)+${b.size}<=${VIDEO_BUDGET} ORDER BY s,o LIMIT 1 ON CONFLICT DO NOTHING RETURNING post_id,pathname,expires_at,state,managed_horse,reserved_bytes,media_type,private_support`],{isolationLevel:'Serializable'});[slot]=allocated;}catch(e){if(e.code==='40001')return res.status(409).json({error:'video_retry'});throw e;}
   }
   if(slot&&(slot.private_support!==false||slot.media_type!==type||b.size>slot.reserved_bytes))return res.status(409).json({error:'video_reservation'});
   if(slot&&slot.managed_horse!==b.managedHorse)return res.status(403).json({error:'manager_required'});
   if(slot?.state==='published'){const posted=await sql`SELECT id FROM public.umapi_demo_posts WHERE id=${b.id} AND user_id=${id} AND video_path=${slot.pathname}`;if(posted.length)return res.status(200).json({uploaded:true});}
   if(!slot||slot.state!=='reserved')return res.status(429).json({error:'video_limit'});
   let existing;try{existing=await head(slot.pathname);}catch(err){if(!(err instanceof BlobNotFoundError))throw err;}
   if(existing){if(!validVideo(existing,slot.pathname)||existing.contentType!==slot.media_type||existing.size>slot.reserved_bytes)return res.status(409).json({error:'video_invalid'});return res.status(200).json({uploaded:true});}
   const validUntil=Date.parse(slot.expires_at);if(!Number.isFinite(validUntil)||validUntil<=Date.now())return res.status(409).json({error:'video_expired'});
   const {generateClientTokenFromReadWriteToken}=await import('@vercel/blob/client');
   const token=await generateClientTokenFromReadWriteToken({pathname:slot.pathname,maximumSizeInBytes:slot.reserved_bytes,allowedContentTypes:[slot.media_type],addRandomSuffix:false,allowOverwrite:false,validUntil});
   return res.status(200).json({pathname:slot.pathname,token});
  }
  // Member profiles expose only nickname and verified-member connections, never email.
  const followAction=req.method==='POST'&&req.body?.action==='followUser';
  if(followAction||(req.method==='GET'&&req.query?.memberProfile!==undefined)){
   const requested=followAction?req.body.target:req.query.memberProfile;
   if(typeof requested!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(requested))return res.status(400).json({error:'input'});
   const target=requested==='me'&&!followAction?id:requested;
   if(followAction&&req.body.viewer!==undefined&&req.body.viewer!==id)return res.status(403).json({error:'account'});
   if(followAction&&(target===id||typeof req.body.active!=='boolean'))return res.status(400).json({error:'input'});
   stage='read';
   const member=await sql`SELECT id::text AS id,COALESCE(name,'うまぴユーザー') AS name FROM neon_auth."user" WHERE id::text=${target} AND "emailVerified"=true LIMIT 1`;
   if(!member.length)return res.status(404).json({error:'member'});
   if(followAction){
    stage='write';
    if(req.body.active)await sql`INSERT INTO public.umapi_demo_user_follows(follower_id,followed_id) VALUES(${id},${target}) ON CONFLICT DO NOTHING`;
    else await sql`DELETE FROM public.umapi_demo_user_follows WHERE follower_id=${id} AND followed_id=${target}`;
   }
   stage='read';
   const [counts]=await sql`SELECT (SELECT count(*)::int FROM public.umapi_demo_user_follows f JOIN neon_auth."user" u ON u.id::text=f.follower_id AND u."emailVerified"=true WHERE f.followed_id=${target}) AS followers,(SELECT count(*)::int FROM public.umapi_demo_user_follows f JOIN neon_auth."user" u ON u.id::text=f.followed_id AND u."emailVerified"=true WHERE f.follower_id=${target}) AS following_count,EXISTS(SELECT 1 FROM public.umapi_demo_user_follows WHERE follower_id=${id} AND followed_id=${target}) AS following,EXISTS(SELECT 1 FROM public.umapi_demo_user_follows WHERE follower_id=${target} AND followed_id=${id}) AS follows_me`;
   const list=req.method==='GET'?req.query?.connections:undefined;
   if(list!==undefined&&!['followers','following'].includes(list))return res.status(400).json({error:'input'});
   let connections;
   if(list==='followers')connections=await sql`SELECT u.id::text AS id,COALESCE(u.name,'うまぴユーザー') AS name FROM public.umapi_demo_user_follows f JOIN neon_auth."user" u ON u.id::text=f.follower_id AND u."emailVerified"=true WHERE f.followed_id=${target} ORDER BY f.created_at DESC,u.id LIMIT 50`;
   if(list==='following')connections=await sql`SELECT u.id::text AS id,COALESCE(u.name,'うまぴユーザー') AS name FROM public.umapi_demo_user_follows f JOIN neon_auth."user" u ON u.id::text=f.followed_id AND u."emailVerified"=true WHERE f.follower_id=${target} ORDER BY f.created_at DESC,u.id LIMIT 50`;
   return res.status(200).json({member:{...member[0],...counts,mine:target===id},connections});
  }
  // Notifications are derived from current, persisted interactions. No extra reaction write.
  if((req.method==='GET'&&req.query?.inbox==='1')||(req.method==='POST'&&req.body?.action==='readNotifications')){
   const keys=req.method==='POST'?req.body.keys:[];
   if(!Array.isArray(keys)||keys.length>50||keys.some(k=>typeof k!=='string'||!/^[0-9a-f]{32}$/.test(k)))return res.status(400).json({error:'input'});
   stage='read';
   const result=await sql`WITH events AS (
    SELECT md5(r.kind||':'||r.post_id::text||':'||r.user_id) AS event_key,r.kind,r.post_id,r.user_id AS actor_id,r.created_at,''::text AS excerpt
    FROM public.umapi_demo_posts p JOIN public.umapi_demo_post_reactions r ON r.post_id=p.id
    WHERE p.user_id=${id} AND r.user_id<>${id}
    UNION ALL
    SELECT md5('comment:'||c.id::text),'comment',c.post_id,c.user_id,c.created_at,left(c.body,160)
    FROM public.umapi_demo_posts p JOIN public.umapi_demo_post_comments c ON c.post_id=p.id
    WHERE p.user_id=${id} AND c.user_id<>${id} AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_comment_reports cr WHERE cr.comment_id=c.id AND cr.user_id=${id})
    UNION ALL
    SELECT md5('follow:'||f.followed_id||':'||f.follower_id),'follow',NULL::uuid,f.follower_id,f.created_at,''::text
    FROM public.umapi_demo_user_follows f WHERE f.followed_id=${id}
    UNION ALL
    SELECT md5('activity:'||p.id::text),'activity',p.id,p.user_id,p.created_at,p.managed_horse
    FROM public.umapi_demo_posts p
    WHERE p.activity_report AND p.post_kind IN ('normal','reel_feed') AND p.user_id<>${id}
     AND EXISTS(SELECT 1 FROM public.umapi_demo_support_orders o
      WHERE o.user_id=${id} AND o.horse=p.managed_horse AND o.status='paid' AND o.paid_at<=p.created_at)
     AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id})
   ), gifts AS (
    SELECT o.id,o.horse,o.gift_kind,o.quantity,o.amount,COALESCE(o.paid_at,o.created_at) AS paid_at,
     o.gift_kind='bouquet' AND o.thanks_sent_at IS NULL AS waiting,
     COALESCE(u.name,'うまぴユーザー') AS supporter
    FROM public.umapi_demo_support_orders o LEFT JOIN neon_auth."user" u ON u.id::text=o.user_id
    WHERE o.status='paid' AND o.horse IN (SELECT jsonb_array_elements_text(${JSON.stringify(managerHorses)}::jsonb))
   ), visible AS (
    SELECT e.*,COALESCE(u.name,'うまぴユーザー') AS author,NULL::jsonb AS gift FROM events e JOIN neon_auth."user" u ON u.id::text=e.actor_id
    UNION ALL
    SELECT md5('gift:'||g.id::text),'gift',NULL::uuid,NULL::text,g.paid_at,''::text,g.supporter,
     jsonb_build_object('id',g.id,'horse',g.horse,'gift_kind',g.gift_kind,'quantity',g.quantity,'amount',g.amount,'waiting',g.waiting)
    FROM gifts g
   ), marked AS (
    INSERT INTO public.umapi_demo_notification_reads(recipient_id,event_key)
    SELECT ${id},event_key FROM visible WHERE event_key IN(SELECT jsonb_array_elements_text(${JSON.stringify(keys)}::jsonb))
    ON CONFLICT DO NOTHING RETURNING event_key
   ), items AS (
    SELECT v.event_key,v.kind,v.post_id::text AS post_id,v.actor_id,v.created_at,v.excerpt,v.author,v.gift,
    (nr.event_key IS NOT NULL OR m.event_key IS NOT NULL) AS is_read
    FROM visible v LEFT JOIN public.umapi_demo_notification_reads nr ON nr.recipient_id=${id} AND nr.event_key=v.event_key
    LEFT JOIN marked m ON m.event_key=v.event_key
   ), pending AS (
    SELECT horse,count(*)::int AS total FROM gifts WHERE waiting GROUP BY horse
   ), page AS (
   SELECT *, (count(*) FILTER(WHERE NOT is_read) OVER())::int AS unread,
    (SELECT jsonb_object_agg(horse,total) FROM pending) AS awaiting
   FROM items ORDER BY is_read ASC,created_at DESC,event_key DESC LIMIT 50
   ), dm AS (
    SELECT count(*)::int AS dm_unread FROM public.umapi_demo_messages m
    JOIN public.umapi_demo_user_follows f ON f.follower_id=m.sender_id AND f.followed_id=m.recipient_id
    JOIN public.umapi_demo_user_follows r ON r.follower_id=m.recipient_id AND r.followed_id=m.sender_id
    JOIN neon_auth."user" u ON u.id::text=m.sender_id AND u."emailVerified"=true
    WHERE m.recipient_id=${id} AND m.read_at IS NULL
   )
   SELECT * FROM dm LEFT JOIN page ON true ORDER BY is_read ASC,created_at DESC,event_key DESC`;
   const notifications=result.filter(row=>row.event_key).map(({unread,awaiting,dm_unread,...item})=>item);
   return res.status(200).json({notifications,unread:result[0]?.unread??0,awaiting:result[0]?.awaiting??{},dmUnread:result[0]?.dm_unread??0});
  }
  if(req.method==='GET'&&req.query?.notificationPost!==undefined){
   const target=req.query.notificationPost;
   if(typeof target!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(target))return res.status(400).json({error:'input'});
   stage='read';
   const [post]=await sql`SELECT p.id::text AS id,p.activity_report,p.user_id AS author_id,(p.user_id=${id}) AS mine,p.body,p.photo,p.extra_photos,p.managed_horse,(p.video_path<>'') AS has_video,p.created_at,p.edited_at,COALESCE(u.name,'うまぴユーザー') AS author FROM public.umapi_demo_posts p JOIN neon_auth."user" u ON u.id::text=p.user_id WHERE p.id=${target} AND
    (p.user_id=${id} OR (p.activity_report AND p.post_kind IN ('normal','reel_feed')
     AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id})))`;
   return post?res.status(200).json({post}):res.status(404).json({error:'post'});
  }
  let createdId=null,editedId=null;
  const compact=req.query?.compact==='1';
  const horse=req.method==='GET'?(req.query?.horse??null):null;
  if(horse!==null&&!['solaris','dorado','meisa'].includes(horse))return res.status(400).json({error:'horse'});
  if(req.method==='POST'){
   const b=req.body||{};
   if(['ownerMonitorLinks','ownerMonitorLinkCreate','ownerMonitorLinkDisable','ownerMonitorLinkUpdate'].includes(b.action)){
    if(!platformOwner)return res.status(403).json({error:'owner_required'});
    if(b.action==='ownerMonitorLinkCreate'){
     if(!Number.isInteger(b.maxMembers)||b.maxMembers<1||b.maxMembers>100||!Number.isInteger(b.days)||b.days<1||b.days>30)return res.status(400).json({error:'input'});
     const token=crypto.randomBytes(32).toString('hex'),hash=crypto.createHash('sha256').update(token).digest('hex'),linkId=crypto.randomUUID();
     const [link]=await sql`INSERT INTO public.umapi_demo_monitor_links(id,token_hash,max_members,expires_at) VALUES(${linkId},${hash},${b.maxMembers},now()+${b.days}::int*interval '1 day') RETURNING id::text AS id,expires_at`;
     return res.status(200).json({created:true,id:link.id,token,expiresAt:link.expires_at});
    }
    if(b.action==='ownerMonitorLinkUpdate'){
     if(!uuid(b.id)||!Number.isInteger(b.maxMembers)||b.maxMembers<1||b.maxMembers>100||!Number.isInteger(b.extendDays)||b.extendDays<0||b.extendDays>30)return res.status(400).json({error:'input'});
     // Serialize changes with redemption and link disabling. Count after obtaining the lock.
     const [locked,updated]=await sql.transaction([
      sql`SELECT id FROM public.umapi_demo_monitor_links WHERE id=${b.id} FOR UPDATE`,
      sql`UPDATE public.umapi_demo_monitor_links l SET max_members=${b.maxMembers},expires_at=CASE WHEN ${b.extendDays}::int=0 THEN l.expires_at ELSE GREATEST(l.expires_at,now())+${b.extendDays}::int*interval '1 day' END
       WHERE l.id=${b.id} AND l.active AND (SELECT count(*) FROM public.umapi_demo_monitor_access a WHERE a.link_id=l.id)<=${b.maxMembers}
       RETURNING l.id::text AS id,l.max_members,l.expires_at,(SELECT count(*)::int FROM public.umapi_demo_monitor_access a WHERE a.link_id=l.id) AS joined`
     ],{isolationLevel:'ReadCommitted'});
     if(!locked.length)return res.status(404).json({error:'invite'});
     if(!updated.length)return res.status(409).json({error:'invite_update_conflict'});
     return res.status(200).json({saved:true,...updated[0]});
    }
    if(b.action==='ownerMonitorLinkDisable'){
     if(!uuid(b.id))return res.status(400).json({error:'input'});
     const updated=await sql`UPDATE public.umapi_demo_monitor_links SET active=false WHERE id=${b.id} RETURNING id`;
     return updated.length?res.status(200).json({disabled:true}):res.status(404).json({error:'invite'});
    }
    const links=await sql`SELECT l.id::text AS id,l.max_members,l.active,l.created_at,l.expires_at,(l.expires_at<=now()) AS expired,(SELECT count(*)::int FROM public.umapi_demo_monitor_access a WHERE a.link_id=l.id) AS joined FROM public.umapi_demo_monitor_links l ORDER BY l.created_at DESC LIMIT 100`;
    return res.status(200).json({test:true,links});
   }
   if(['ownerMonitorList','ownerMonitorSave'].includes(b.action)){
    if(!platformOwner)return res.status(403).json({error:'owner_required'});
    if(b.action==='ownerMonitorSave'){
     const email=normalizeEmail(b.email);
     if(email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||typeof b.active!=='boolean')return res.status(400).json({error:'input'});
     const saved=await sql`INSERT INTO public.umapi_demo_monitor_access(email,cohort,active) SELECT ${email},'monitor',${b.active} WHERE ${b.active} OR EXISTS(SELECT 1 FROM public.umapi_demo_monitor_access WHERE email=${email} AND cohort='monitor') ON CONFLICT(email) DO UPDATE SET active=EXCLUDED.active WHERE umapi_demo_monitor_access.cohort='monitor' RETURNING email,active`;
     if(!saved.length)return res.status(409).json({error:'development_or_missing'});
     return res.status(200).json({saved:true,email:saved[0].email,active:saved[0].active});
    }
    const entries=await sql`SELECT a.email,a.active,a.invited_at,EXISTS(SELECT 1 FROM neon_auth."user" u WHERE lower(trim(u.email))=a.email AND u."emailVerified"=true) AS registered FROM public.umapi_demo_monitor_access a WHERE a.cohort='monitor' ORDER BY a.invited_at DESC,a.email LIMIT 1000`;
    return res.status(200).json({test:true,entries});
   }
   if(['feedbackStatus','feedbackSave','ownerFeedback'].includes(b.action)){
    if(process.env.VERCEL_GIT_COMMIT_REF!=='demo')return res.status(403).json({error:'test_only'});
    if(b.action==='ownerFeedback'){
     if(!platformOwner)return res.status(403).json({error:'owner_required'});
     const cohort=b.cohort??'all';if(!['all','monitor'].includes(cohort)||!Number.isSafeInteger(b.page)||b.page<1||b.page>10000)return res.status(400).json({error:'input'});
     const [summary,ratings,choices,comments]=await sql.transaction([
      sql`SELECT count(*)::int AS responses,round(avg(ease),2)::float8 AS ease,round(avg(return_intent),2)::float8 AS return_intent,round(avg(recommend),2)::float8 AS recommend FROM public.umapi_demo_test_feedback f WHERE (${cohort}='all' OR EXISTS(SELECT 1 FROM neon_auth."user" u JOIN public.umapi_demo_monitor_access a ON a.email=lower(trim(u.email)) WHERE u.id::text=f.user_id AND a.cohort='monitor' AND f.created_at>=a.invited_at))`,
      sql`SELECT v.kind,v.rating,count(*)::int AS count FROM public.umapi_demo_test_feedback f CROSS JOIN LATERAL (VALUES ('ease',f.ease),('return_intent',f.return_intent),('recommend',f.recommend)) v(kind,rating) WHERE (${cohort}='all' OR EXISTS(SELECT 1 FROM neon_auth."user" u JOIN public.umapi_demo_monitor_access a ON a.email=lower(trim(u.email)) WHERE u.id::text=f.user_id AND a.cohort='monitor' AND f.created_at>=a.invited_at)) GROUP BY v.kind,v.rating`,
      sql`SELECT v.kind,v.choice,count(*)::int AS count FROM public.umapi_demo_test_feedback f CROSS JOIN LATERAL (VALUES ('support_intent',f.support_intent),('favorite',f.favorite)) v(kind,choice) WHERE (${cohort}='all' OR EXISTS(SELECT 1 FROM neon_auth."user" u JOIN public.umapi_demo_monitor_access a ON a.email=lower(trim(u.email)) WHERE u.id::text=f.user_id AND a.cohort='monitor' AND f.created_at>=a.invited_at)) GROUP BY v.kind,v.choice`,
      sql`SELECT f.comment FROM public.umapi_demo_test_feedback f WHERE f.comment<>'' AND (${cohort}='all' OR EXISTS(SELECT 1 FROM neon_auth."user" u JOIN public.umapi_demo_monitor_access a ON a.email=lower(trim(u.email)) WHERE u.id::text=f.user_id AND a.cohort='monitor' AND f.created_at>=a.invited_at)) ORDER BY f.created_at DESC,f.user_id LIMIT 31 OFFSET ${(b.page-1)*30}`
     ],{isolationLevel:'RepeatableRead',readOnly:true});
     return res.status(200).json({test:true,cohort,summary:summary[0],ratings,choices,comments:comments.slice(0,30).map(r=>r.comment),page:b.page,hasMore:comments.length>30});
    }
    if(b.action==='feedbackStatus'){
     const [r]=await sql`SELECT EXISTS(SELECT 1 FROM public.umapi_demo_test_feedback WHERE user_id=${id}) AS complete`;
     return res.status(200).json({complete:r?.complete===true});
    }
    const scores=[b.ease,b.returnIntent,b.recommend];
    if(!scores.every(v=>Number.isInteger(v)&&v>=1&&v<=5)||!['yes','maybe','no','unknown'].includes(b.supportIntent)||!['horse','feed','media','community','gift','dm','other','unknown'].includes(b.favorite)||typeof b.comment!=='string'||b.comment.length>1000)return res.status(400).json({error:'input'});
    const saved=await sql`INSERT INTO public.umapi_demo_test_feedback(user_id,ease,return_intent,recommend,support_intent,favorite,comment) SELECT ${id},${b.ease},${b.returnIntent},${b.recommend},${b.supportIntent},${b.favorite},${b.comment.trim()} WHERE EXISTS(SELECT 1 FROM public.umapi_demo_audience_profiles WHERE user_id=${id}) ON CONFLICT(user_id) DO NOTHING RETURNING user_id`;
    if(!saved.length){const [r]=await sql`SELECT EXISTS(SELECT 1 FROM public.umapi_demo_test_feedback WHERE user_id=${id}) AS complete`;return res.status(409).json({error:r?.complete?'feedback_already_completed':'survey_required'});}
    return res.status(200).json({complete:true});
   }
   if(b.action==='finishHorseGuide'){
    if(process.env.VERCEL_GIT_COMMIT_REF!=='demo')return res.status(403).json({error:'test_only'});
    await sql`UPDATE public.umapi_demo_audience_profiles SET horse_guide_pending=false WHERE user_id=${id} AND horse_guide_pending`;
    return res.status(200).json({finished:true});
   }
   if(['surveyStatus','surveyGet','surveySave'].includes(b.action)){
    if(process.env.VERCEL_GIT_COMMIT_REF!=='demo')return res.status(403).json({error:'test_only'});
    if(b.action==='surveyStatus'){const [row]=await sql`SELECT EXISTS(SELECT 1 FROM public.umapi_demo_audience_profiles WHERE user_id=${id}) AS complete`;return res.status(200).json({complete:row?.complete===true});}
    if(b.action==='surveySave'){
     const p=validateSurvey(b);if(!p)return res.status(400).json({error:'survey_input'});
     // One registration per verified account. The primary key makes concurrent submissions safe.
     const saved=await sql`INSERT INTO public.umapi_demo_audience_profiles(user_id,horse_guide_pending,birth_date,gender,region,interests,source) VALUES (${id},true,${p.birthDate}::date,${p.gender},${p.region},ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(p.interests)}::jsonb)),${p.source}) ON CONFLICT(user_id) DO NOTHING RETURNING user_id`;
     if(!saved.length)return res.status(409).json({error:'survey_already_completed'});
    }
    const [p]=await sql`SELECT birth_date::text AS "birthDate",gender,region,interests,source FROM public.umapi_demo_audience_profiles WHERE user_id=${id}`;
    return res.status(200).json({complete:!!p,profile:p||null});
   }
   if(b.action==='activityRecord'){
    if(process.env.VERCEL_GIT_COMMIT_REF!=='demo')return res.status(403).json({error:'test_only'});
    if(!Array.isArray(b.views)||b.views.length>20||!b.views.every(v=>v&&uuid(v.id)&&['reel','story'].includes(v.kind)))return res.status(400).json({error:'input'});
    await sql.transaction([
     sql`INSERT INTO public.umapi_demo_active_days(user_id,day) SELECT ${id},(now() AT TIME ZONE 'Asia/Tokyo')::date WHERE EXISTS(SELECT 1 FROM public.umapi_demo_audience_profiles WHERE user_id=${id}) ON CONFLICT DO NOTHING`,
     sql`INSERT INTO public.umapi_demo_media_days(user_id,day,post_id,kind,horse)
      SELECT ${id},(now() AT TIME ZONE 'Asia/Tokyo')::date,p.id,v.kind,p.managed_horse
      FROM jsonb_to_recordset(${JSON.stringify(b.views)}::jsonb) AS v(id uuid,kind text) JOIN public.umapi_demo_posts p ON p.id=v.id
      WHERE p.managed_horse IN ('solaris','dorado','meisa') AND ((v.kind='reel' AND p.reel_at IS NOT NULL AND p.video_path<>'') OR (v.kind='story' AND p.story_until>now() AND (p.photo<>'' OR p.video_path<>'')))
      AND EXISTS(SELECT 1 FROM public.umapi_demo_audience_profiles WHERE user_id=${id}) AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id})
      ON CONFLICT DO NOTHING`
    ]);
    return res.status(200).json({recorded:true});
   }
   // Read-only member directory. Never return individual survey answers, payment history or email.
   if(['ownerListings','ownerListingSave','ownerListingDelete'].includes(b.action)){
    if(!platformOwner)return res.status(403).json({error:'owner_required'});
    if(b.action==='ownerListings'){
     const drafts=await sql`SELECT d.id::text AS id,d.horse_name,d.organization,d.manager_id,d.notes,d.updated_at,CASE WHEN u."emailVerified"=true THEN COALESCE(u.name,'うまぴユーザー') ELSE NULL END AS manager_name FROM public.umapi_demo_listing_drafts d LEFT JOIN neon_auth."user" u ON u.id::text=d.manager_id ORDER BY d.updated_at DESC,d.id LIMIT 100`;
     const members=await sql`SELECT id::text AS id,COALESCE(name,'うまぴユーザー') AS name,email FROM neon_auth."user" WHERE "emailVerified"=true`;
     const horses=MANAGED_HORSES.map(h=>({id:h,name:SUPPORT_HORSES[h],managers:members.filter(u=>assignedHorses(u.email).includes(h)).map(u=>({id:u.id,name:u.name}))}));
     return res.status(200).json({test:true,horses,drafts});
    }
    if(!uuid(b.id))return res.status(400).json({error:'input'});
    if(b.action==='ownerListingDelete'){
     await sql`DELETE FROM public.umapi_demo_listing_drafts WHERE id=${b.id}`;
     return res.status(200).json({deleted:true,id:b.id});
    }
    const horseName=typeof b.horseName==='string'?b.horseName.trim():'',organization=typeof b.organization==='string'?b.organization.trim():'',notes=typeof b.notes==='string'?b.notes.trim():null;
    const managerId=b.managerId===null?null:typeof b.managerId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(b.managerId)?b.managerId:undefined;
    if(!horseName||horseName.length>60||!organization||organization.length>100||notes===null||notes.length>500||managerId===undefined)return res.status(400).json({error:'input'});
    if(managerId){const members=await sql`SELECT id FROM neon_auth."user" WHERE id::text=${managerId} AND "emailVerified"=true LIMIT 1`;if(!members.length)return res.status(400).json({error:'manager_not_found'});}
    const saved=await sql`INSERT INTO public.umapi_demo_listing_drafts(id,horse_name,organization,manager_id,notes) SELECT ${b.id},${horseName},${organization},${managerId},${notes} WHERE EXISTS(SELECT 1 FROM public.umapi_demo_listing_drafts WHERE id=${b.id}) OR (SELECT count(*) FROM public.umapi_demo_listing_drafts)<100 ON CONFLICT(id) DO UPDATE SET horse_name=EXCLUDED.horse_name,organization=EXCLUDED.organization,manager_id=EXCLUDED.manager_id,notes=EXCLUDED.notes,updated_at=now() RETURNING id::text AS id`;
    if(!saved.length)return res.status(409).json({error:'draft_limit'});
    return res.status(200).json({saved:true,id:saved[0].id});
   }
   if(b.action==='ownerMembers'){
    if(!platformOwner)return res.status(403).json({error:'owner_required'});
    if(typeof b.search!=='string'||b.search.length>100||!['all','complete','incomplete'].includes(b.filter)||!Number.isSafeInteger(b.page)||b.page<1||b.page>10000)return res.status(400).json({error:'input'});
    const search=b.search.trim(),filter=b.filter,offset=(b.page-1)*30;
    const [summary,rows]=await sql.transaction([
     sql`SELECT count(*)::int AS total,count(p.user_id)::int AS complete FROM neon_auth."user" u LEFT JOIN public.umapi_demo_audience_profiles p ON p.user_id=u.id::text WHERE u."emailVerified"=true`,
     sql`SELECT u.id::text AS id,COALESCE(u.name,'うまぴユーザー') AS name,u.email,(p.user_id IS NOT NULL) AS complete
      FROM neon_auth."user" u LEFT JOIN public.umapi_demo_audience_profiles p ON p.user_id=u.id::text
      WHERE u."emailVerified"=true
       AND (${filter}='all' OR (${filter}='complete' AND p.user_id IS NOT NULL) OR (${filter}='incomplete' AND p.user_id IS NULL))
       AND (${search}='' OR strpos(lower(COALESCE(u.name,'')),lower(${search}))>0 OR u.id::text=${search} OR lower(u.email)=lower(${search}))
      ORDER BY lower(COALESCE(u.name,'')),u.id LIMIT 31 OFFSET ${offset}`
    ],{isolationLevel:'RepeatableRead',readOnly:true});
    const members=rows.slice(0,30).map(u=>({id:u.id,name:u.name,complete:u.complete===true,owner:isPlatformOwner(u.email),horses:assignedHorses(u.email)}));
    return res.status(200).json({test:true,summary:{total:Number(summary[0].total),complete:Number(summary[0].complete)},page:b.page,hasMore:rows.length>30,members});
   }


   // Temporary owner-only monitor detail view. No extra tracking or persistent exports.
   if(b.action==='ownerMonitorParticipants'){
    if(!platformOwner)return res.status(403).json({error:'owner_required'});
    if(process.env.VERCEL_GIT_COMMIT_REF!=='demo'||process.env.UMAPI_MONITOR_DETAILS==='false')return res.status(403).json({error:'test_disabled'});
    if(!Number.isSafeInteger(b.page)||b.page<1||b.page>10000)return res.status(400).json({error:'input'});
    const participants=await sql`SELECT a.email,a.active,(u.id IS NOT NULL) AS registered,
     COALESCE(u."emailVerified",false) AS verified,u.name,u."createdAt" AS registered_at,
     EXISTS(SELECT 1 FROM public.umapi_demo_audience_profiles p WHERE p.user_id=u.id::text) AS complete,
     (SELECT count(*)::int FROM public.umapi_demo_active_days d WHERE d.user_id=u.id::text AND d.day BETWEEN (a.invited_at AT TIME ZONE 'Asia/Tokyo')::date AND (now() AT TIME ZONE 'Asia/Tokyo')::date) AS used_days,
     (SELECT max(d.day)::text FROM public.umapi_demo_active_days d WHERE d.user_id=u.id::text AND d.day BETWEEN (a.invited_at AT TIME ZONE 'Asia/Tokyo')::date AND (now() AT TIME ZONE 'Asia/Tokyo')::date) AS last_active_day,
     (SELECT count(DISTINCT f.horse_id)::int FROM public.umapi_demo_favorites f WHERE f.user_id=u.id::text) AS horses,
     (SELECT count(*)::int FROM public.umapi_demo_support_orders o WHERE o.user_id=u.id::text AND o.status='paid' AND o.paid_at>=a.invited_at) AS orders
     FROM public.umapi_demo_monitor_access a
     LEFT JOIN LATERAL (SELECT id,name,"emailVerified","createdAt" FROM neon_auth."user" WHERE lower(trim(email))=a.email ORDER BY "emailVerified" DESC,"createdAt" DESC,id LIMIT 1) u ON true
     WHERE a.cohort='monitor' ORDER BY a.invited_at DESC,a.email LIMIT 31 OFFSET ${(b.page-1)*30}`;
    const entries=participants.slice(0,30);
    let loginAvailable=false;
    try{
     const logins=await sql`SELECT lower(trim(u.email)) AS email,max(s."createdAt") AS last_login
      FROM neon_auth."user" u JOIN neon_auth.session s ON s."userId"=u.id
      JOIN public.umapi_demo_monitor_access a ON a.email=lower(trim(u.email)) AND a.cohort='monitor'
      WHERE a.email IN (SELECT jsonb_array_elements_text(${JSON.stringify(entries.map(e=>e.email))}::jsonb))
      AND u."emailVerified"=true AND s."createdAt">=a.invited_at GROUP BY lower(trim(u.email))`;
     const byEmail=new Map(logins.map(x=>[x.email,x.last_login]));
     for(const entry of entries)entry.last_login=byEmail.get(entry.email)??null;
     loginAvailable=true;
    }catch(e){console.warn('monitor login timestamp unavailable',e.code||'unknown');}
    return res.status(200).json({test:true,entries,page:b.page,hasMore:participants.length>30,loginAvailable});
   }
   if(b.action==='ownerMonitorSummary'){
    if(!platformOwner)return res.status(403).json({error:'owner_required'});
    if(process.env.VERCEL_GIT_COMMIT_REF!=='demo')return res.status(403).json({error:'test_only'});
    const [summary]=await sql`WITH clock AS (SELECT (now() AT TIME ZONE 'Asia/Tokyo')::date AS today),
     monitors AS (
      SELECT a.email,a.active,a.invited_at,u.id::text AS user_id,(p.user_id IS NOT NULL) AS complete
      FROM public.umapi_demo_monitor_access a
      LEFT JOIN neon_auth."user" u ON lower(trim(u.email))=a.email AND u."emailVerified"=true
      LEFT JOIN public.umapi_demo_audience_profiles p ON p.user_id=u.id::text
      WHERE a.cohort='monitor'
     ), days AS (
      SELECT m.user_id,count(*)::int AS used_days,
       bool_or(d.day=c.today) AS today_active,bool_or(d.day BETWEEN c.today-6 AND c.today) AS week_active
      FROM monitors m JOIN public.umapi_demo_active_days d ON d.user_id=m.user_id
      CROSS JOIN clock c WHERE d.day BETWEEN (m.invited_at AT TIME ZONE 'Asia/Tokyo')::date AND c.today
      GROUP BY m.user_id
     ), paid AS (
      SELECT m.user_id,count(*)::int AS orders,COALESCE(sum(o.amount),0)::bigint AS gross
      FROM monitors m JOIN public.umapi_demo_support_orders o ON o.user_id=m.user_id
      WHERE o.status='paid' AND o.paid_at>=m.invited_at GROUP BY m.user_id
     )
     SELECT count(*)::int AS invited,count(*) FILTER(WHERE NOT m.active)::int AS stopped,
      count(m.user_id)::int AS registered,count(*) FILTER(WHERE m.complete)::int AS complete,
      count(d.user_id)::int AS used,count(*) FILTER(WHERE d.used_days>=2)::int AS repeated,
      count(*) FILTER(WHERE d.today_active)::int AS today_active,count(*) FILTER(WHERE d.week_active)::int AS week_active,
      count(p.user_id)::int AS supporters,COALESCE(sum(p.orders),0)::int AS orders,
      COALESCE(sum(p.gross),0)::bigint AS gross
     FROM monitors m LEFT JOIN days d ON d.user_id=m.user_id LEFT JOIN paid p ON p.user_id=m.user_id`;
    const result={};for(const key of ['invited','stopped','registered','complete','used','repeated','today_active','week_active','supporters','orders','gross'])result[key]=Number(summary[key]);
    return res.status(200).json({test:true,summary:result,participantDetails:process.env.UMAPI_MONITOR_DETAILS!=='false'});
   }
   if(b.action==='ownerBehavior'){
    if(!platformOwner)return res.status(403).json({error:'owner_required'});
    const [activity,payments,media,trend]=await sql.transaction([
     sql`WITH clock AS (SELECT (now() AT TIME ZONE 'Asia/Tokyo')::date AS today),firsts AS (SELECT user_id,min(day) AS first_day FROM public.umapi_demo_active_days GROUP BY user_id),cohort AS (SELECT f.user_id,f.first_day FROM firsts f CROSS JOIN clock c WHERE f.first_day BETWEEN c.today-30 AND c.today-8)
      SELECT (SELECT min(day)::text FROM public.umapi_demo_active_days) AS tracking_start,
       (SELECT count(DISTINCT user_id)::int FROM public.umapi_demo_active_days WHERE day=(SELECT today FROM clock)) AS dau,
       (SELECT count(DISTINCT user_id)::int FROM public.umapi_demo_active_days WHERE day BETWEEN (SELECT today-6 FROM clock) AND (SELECT today FROM clock)) AS wau,
       (SELECT count(DISTINCT user_id)::int FROM public.umapi_demo_active_days WHERE day BETWEEN (SELECT today-29 FROM clock) AND (SELECT today FROM clock)) AS mau,
       (SELECT count(*)::int FROM cohort) AS retention_eligible,
       (SELECT count(*)::int FROM cohort f WHERE EXISTS(SELECT 1 FROM public.umapi_demo_active_days d WHERE d.user_id=f.user_id AND d.day=f.first_day+7)) AS retention_returned`,
     sql`WITH paid AS (SELECT o.user_id,min(o.paid_at) AS first_paid,count(*) AS orders,count(*) FILTER(WHERE o.paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')) AS month_orders FROM public.umapi_demo_support_orders o JOIN neon_auth."user" u ON u.id::text=o.user_id AND u."emailVerified"=true WHERE o.status='paid' GROUP BY o.user_id)
      SELECT (SELECT count(*)::int FROM neon_auth."user" WHERE "emailVerified"=true) AS members,count(*)::int AS supporters,count(*) FILTER(WHERE orders>=2)::int AS repeat_supporters,count(*) FILTER(WHERE first_paid >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo'))::int AS first_month,count(*) FILTER(WHERE month_orders>0)::int AS month_supporters,count(*) FILTER(WHERE month_orders>0 AND orders>=2)::int AS repeat_month FROM paid`,
     sql`SELECT kind,horse,count(*)::int AS daily_views,count(DISTINCT user_id)::int AS viewers FROM public.umapi_demo_media_days WHERE day BETWEEN (now() AT TIME ZONE 'Asia/Tokyo')::date-29 AND (now() AT TIME ZONE 'Asia/Tokyo')::date GROUP BY kind,horse ORDER BY kind,horse`,
     sql`SELECT day::text AS day,count(*)::int AS active FROM public.umapi_demo_active_days WHERE day BETWEEN (now() AT TIME ZONE 'Asia/Tokyo')::date-13 AND (now() AT TIME ZONE 'Asia/Tokyo')::date GROUP BY day ORDER BY day`
    ],{isolationLevel:'RepeatableRead',readOnly:true});
    const a=activity[0],p=payments[0];
    // These are platform-wide totals only; no individual identifiers or viewing histories.
    const rate=(n,d)=>Number(d)>0?Math.round(Number(n)/Number(d)*1000)/10:null;
    return res.status(200).json({test:true,activity:{...a,retention_rate:rate(a.retention_returned,a.retention_eligible)},payments:{...p,conversion_rate:rate(p.supporters,p.members),repeat_rate:rate(p.repeat_supporters,p.supporters)},media,trend});
   }
   if(b.action==='ownerAudience'){
    if(!platformOwner)return res.status(403).json({error:'owner_required'});
    if(!['month','all'].includes(b.period))return res.status(400).json({error:'input'});
    const groups=await sql`WITH spend AS (
     SELECT user_id,sum(amount)::bigint AS gross FROM public.umapi_demo_support_orders WHERE status='paid' AND (${b.period}='all' OR paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')) GROUP BY user_id
    ), members AS (
     SELECT p.user_id,p.birth_date,p.gender,p.region,p.interests,p.source,COALESCE(s.gross,0) AS gross,EXTRACT(YEAR FROM age((now() AT TIME ZONE 'Asia/Tokyo')::date,p.birth_date))::int AS age_years
     FROM neon_auth."user" u LEFT JOIN public.umapi_demo_audience_profiles p ON p.user_id=u.id::text LEFT JOIN spend s ON s.user_id=u.id::text WHERE u."emailVerified"=true
    ), expanded AS (
     SELECT d.dimension,d.label,m.gross FROM members m CROSS JOIN LATERAL (VALUES
      ('age',CASE WHEN age_years IS NULL THEN '未回答' WHEN age_years<18 THEN '18歳未満' WHEN age_years<20 THEN '18〜19歳' WHEN age_years<30 THEN '20代' WHEN age_years<40 THEN '30代' WHEN age_years<50 THEN '40代' WHEN age_years<60 THEN '50代' WHEN age_years<70 THEN '60代' ELSE '70歳以上' END),
      ('gender',COALESCE(m.gender,'未回答')),('region',COALESCE(m.region,'未回答')),('source',COALESCE(m.source,'未回答'))
     ) AS d(dimension,label)
     UNION ALL SELECT 'interests',i.label,m.gross FROM members m CROSS JOIN LATERAL unnest(CASE WHEN COALESCE(cardinality(m.interests),0)=0 THEN ARRAY['未回答']::text[] ELSE m.interests END) AS i(label)
    ) SELECT dimension,label,count(*)::int AS members,count(*) FILTER (WHERE gross>0)::int AS supporters,COALESCE(sum(gross),0)::text AS gross FROM expanded GROUP BY dimension,label ORDER BY dimension,label`;
    return res.status(200).json({test:true,period:b.period,minGroup:5,groups:safeAudience(groups)});
   }
   if(b.action==='ownerSupportTrend'){
    if(!platformOwner)return res.status(403).json({error:'owner_required'});
    if(!['7','30','90'].includes(b.period)||!['all',...MANAGED_HORSES].includes(b.horse)||!['all',...SUPPORT_KINDS].includes(b.gift))return res.status(400).json({error:'input'});
    const days=Number(b.period);
    // Generate zero-sales dates too, so weekday averages use actual calendar days.
    const rows=await sql`WITH clock AS (SELECT (now() AT TIME ZONE 'Asia/Tokyo')::date AS today),
     dates AS (SELECT (c.today-i)::date AS day FROM clock c CROSS JOIN generate_series(0,${days}::int-1) AS x(i)),
     paid AS (
      SELECT (o.paid_at AT TIME ZONE 'Asia/Tokyo')::date AS day,count(*)::int AS orders,COALESCE(sum(o.quantity),0)::text AS quantity,
       COALESCE(sum(o.amount),0)::text AS gross,COALESCE(sum(round(o.amount::numeric*${purposes.horseRate}::numeric/100)),0)::text AS horse_amount,
       COALESCE(sum(round(o.amount::numeric*36/1000)),0)::text AS fee
      FROM public.umapi_demo_support_orders o CROSS JOIN clock c
      WHERE o.status='paid' AND o.paid_at >= ((c.today-(${days}::int-1))::timestamp AT TIME ZONE 'Asia/Tokyo')
       AND o.paid_at < ((c.today+1)::timestamp AT TIME ZONE 'Asia/Tokyo')
       AND (${b.horse}='all' OR o.horse=${b.horse}) AND (${b.gift}='all' OR o.gift_kind=${b.gift})
      GROUP BY (o.paid_at AT TIME ZONE 'Asia/Tokyo')::date
     )
     SELECT d.day::text AS day,EXTRACT(ISODOW FROM d.day)::int AS weekday,COALESCE(p.orders,0) AS orders,COALESCE(p.quantity,'0') AS quantity,
      COALESCE(p.gross,'0') AS gross,COALESCE(p.horse_amount,'0') AS horse_amount,COALESCE(p.fee,'0') AS fee
     FROM dates d LEFT JOIN paid p ON p.day=d.day ORDER BY d.day`;
    const daily=rows.map(r=>{const x={day:r.day,weekday:Number(r.weekday),orders:Number(r.orders),quantity:Number(r.quantity),gross:Number(r.gross),horseAmount:Number(r.horse_amount),estimatedFee:Number(r.fee)};x.platformNet=x.gross-x.horseAmount-x.estimatedFee;if(!Object.entries(x).filter(([k])=>k!=='day').every(([,v])=>Number.isSafeInteger(v)&&v>=0)||x.weekday<1||x.weekday>7)throw Error('trend_data');return x;});
    const totals=()=>({days:0,orders:0,quantity:0,gross:0,horseAmount:0,estimatedFee:0,platformNet:0});
    const weekdays=Array.from({length:7},(_,i)=>({weekday:i+1,...totals(),completeDays:0,completeGross:0}));
    const total=totals();const today=daily.at(-1)?.day;
    for(const row of daily){const w=weekdays[row.weekday-1];for(const t of [total,w]){t.days++;for(const k of ['orders','quantity','gross','horseAmount','estimatedFee','platformNet'])t[k]+=row[k];}if(row.day!==today){w.completeDays++;w.completeGross+=row.gross;}}
    for(const w of weekdays)w.averageGross=w.completeDays?Math.round(w.completeGross/w.completeDays):null;
    return res.status(200).json({test:true,estimate:true,period:b.period,horse:b.horse,gift:b.gift,today,daily,weekdays,total});
   }
   if(b.action==='ownerDashboard'){
    if(!platformOwner)return res.status(403).json({error:'owner_required'});
    const [groups,metrics]=await sql.transaction([
     sql`SELECT horse,gift_kind,count(*)::int AS orders,COALESCE(sum(quantity),0)::text AS quantity,COALESCE(sum(amount),0)::text AS gross,COALESCE(sum(round(amount::numeric*${purposes.horseRate}::numeric/100)),0)::text AS horse_amount,COALESCE(sum(round(amount::numeric*36/1000)),0)::text AS fee, count(*) FILTER (WHERE paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo'))::int AS month_orders,COALESCE(sum(quantity) FILTER (WHERE paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')),0)::text AS month_quantity,COALESCE(sum(amount) FILTER (WHERE paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')),0)::text AS month_gross,COALESCE(sum(round(amount::numeric*${purposes.horseRate}::numeric/100)) FILTER (WHERE paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')),0)::text AS month_horse_amount,COALESCE(sum(round(amount::numeric*36/1000)) FILTER (WHERE paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')),0)::text AS month_fee FROM public.umapi_demo_support_orders WHERE status='paid' GROUP BY horse,gift_kind`,
     sql`SELECT (SELECT count(*)::int FROM neon_auth."user" WHERE "emailVerified"=true) AS verified_members,(SELECT count(*)::int FROM public.umapi_demo_posts WHERE user_id<>'system:daily' AND created_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')) AS month_posts,(SELECT count(DISTINCT user_id)::int FROM public.umapi_demo_posts WHERE user_id<>'system:daily' AND created_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')) AS month_posters,(SELECT count(DISTINCT user_id)::int FROM public.umapi_demo_support_orders WHERE status='paid' AND paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')) AS month_supporters`
    ],{isolationLevel:'RepeatableRead',readOnly:true});
    const blank=()=>({orders:0,quantity:0,gross:0,horseAmount:0,estimatedFee:0,platformGross:0,platformNet:0});
    function rollup(key){
     const total=blank(),horses=Object.fromEntries(MANAGED_HORSES.map(h=>[h,blank()])),gifts=Object.fromEntries(SUPPORT_KINDS.map(g=>[g,blank()]));
     for(const row of groups){if(!Object.hasOwn(horses,row.horse)||!Object.hasOwn(gifts,row.gift_kind))throw Error('unknown_support_group');const p=key==='month'?'month_':'';const item={orders:Number(row[p+'orders']),quantity:Number(row[p+'quantity']),gross:Number(row[p+'gross']),horseAmount:Number(row[p+'horse_amount']),estimatedFee:Number(row[p+'fee'])};item.platformGross=item.gross-item.horseAmount;item.platformNet=item.platformGross-item.estimatedFee;if(!Object.values(item).every(Number.isSafeInteger))throw Error('support_total');for(const target of [total,horses[row.horse],gifts[row.gift_kind]])for(const k of Object.keys(item))target[k]+=item[k];}
     return {total,horses,gifts};
    }
    return res.status(200).json({test:true,estimate:true,horseRate:purposes.horseRate,serviceFeeRate:purposes.serviceFeeRate,feeRate:3.6,month:rollup('month'),all:rollup('all'),metrics:metrics[0]});
   }
   if(['supportAlbum','supportUsage','supportUsageSave','supportStatus','supportCreate','supportVerify','supportHistory','supportMemories','supportCancel','supportManager','supportPolicySave','supportSendVideo'].includes(b.action)){
    if(process.env.VERCEL_GIT_COMMIT_REF!=='demo')return res.status(403).json({error:'test_only'});
    if(b.action==='supportUsage'||b.action==='supportUsageSave'){
     if(typeof b.horse!=='string'||!Object.hasOwn(SUPPORT_HORSES,b.horse))return res.status(400).json({error:'horse'});
     if(b.action==='supportUsageSave'){
      if(!managerHorses.includes(b.horse))return res.status(403).json({error:'manager_required'});
      if(!purposes.validCategories(b.categories))return res.status(400).json({error:'categories'});
      const [row]=await sql`INSERT INTO public.umapi_demo_support_purposes(horse,categories)
       VALUES(${b.horse},${JSON.stringify(b.categories)}::jsonb)
       ON CONFLICT(horse) DO UPDATE SET categories=excluded.categories,updated_at=now()
       RETURNING categories`;
      return res.status(200).json(row);
     }
     const [settings,reports]=await Promise.all([
      sql`SELECT categories FROM public.umapi_demo_support_purposes WHERE horse=${b.horse}`,
      sql`SELECT p.id::text AS id,p.body,p.created_at,p.photo<>'' AS has_photo,p.video_path<>'' AS has_video
       FROM public.umapi_demo_posts p JOIN neon_auth."user" u ON u.id::text=p.user_id
       WHERE p.activity_report AND p.managed_horse=${b.horse} AND p.post_kind IN ('normal','reel_feed')
        AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id})
       ORDER BY p.created_at DESC,p.id DESC LIMIT 5`
     ]);
     return res.status(200).json({categories:settings[0]?.categories??[],reports});
    }
    if(b.action==='supportStatus'){
     if(!Object.hasOwn(SUPPORT_HORSES,b.horse))return res.status(400).json({error:'input'});
     const [policy,ageStatus]=await Promise.all([supportAvailability(sql,b.horse),supportAgeStatus(sql,id)]);
     return res.status(200).json({enabled:testWebhookEnabled(),canPurchase:testWebhookEnabled()&&ageStatus!=='survey_required',ageStatus,test:true,unitPrice:SUPPORT_PRICE,maxQuantity:10,gifts:SUPPORT_GIFTS,availability:Object.fromEntries(SUPPORT_KINDS.map(k=>[k,{available:policy[k].available,reason:!policy[k].open?'paused':!policy[k].available?'limit':'',limit:policy[k].limit,remaining:k==='bouquet'&&policy[k].limit!==null?Math.max(0,policy[k].limit-policy[k].used):null}]))});
    }
    if(b.action==='supportPolicySave'){
     if(!managerHorses.includes(b.horse))return res.status(403).json({error:'manager_required'});
     const settings=supportPolicyInput(b.settings);if(!settings)return res.status(400).json({error:'input'});
     await sql`INSERT INTO public.umapi_demo_support_policy(horse,settings) VALUES (${b.horse},${JSON.stringify(settings)}::jsonb) ON CONFLICT(horse) DO UPDATE SET settings=EXCLUDED.settings`;
     const policy=await supportAvailability(sql,b.horse);if(policy.bouquet.limit!==settings.bouquet.limit||policy.bouquet.open!==settings.bouquet.open)return res.status(409).json({error:'policy_not_saved'});
     return res.status(200).json({test:true,policy});
    }
    if(b.action==='supportAlbum')return res.status(200).json({test:true,orders:await giftTools.album(sql,id)});
    if(b.action==='supportHistory'&&b.view==='horseDM'){
     // Individual videos may arrive after the order has left the recent history.
     const orders=await sql`WITH recent AS (
       SELECT id FROM public.umapi_demo_support_orders WHERE user_id=${id} AND status='paid' ORDER BY paid_at DESC,id DESC LIMIT 50
      )
      SELECT id::text AS id,horse,quantity,amount,gift_kind,gift_version,status,created_at,paid_at,thanks_sent_at
      FROM public.umapi_demo_support_orders
      WHERE user_id=${id} AND status='paid' AND (gift_kind='bouquet' OR id IN (SELECT id FROM recent))
      ORDER BY paid_at DESC,id DESC`;
     return res.status(200).json({test:true,orders});
    }
    if(b.action==='supportHistory'){const orders=await sql`SELECT id::text AS id,horse,quantity,amount,gift_kind,gift_version,status,created_at,paid_at,thanks_sent_at,(stripe_session IS NOT NULL) AS has_session FROM public.umapi_demo_support_orders WHERE user_id=${id} ORDER BY created_at DESC LIMIT 50`;return res.status(200).json({test:true,orders});}
    if(b.action==='supportMemories'){
     const [horses,recent]=await Promise.all([
      sql`SELECT horse,count(*)::int AS support_count,COALESCE(sum(amount),0)::text AS support_amount,min(paid_at) AS first_paid,max(paid_at) AS last_paid FROM public.umapi_demo_support_orders WHERE user_id=${id} AND status='paid' GROUP BY horse`,
      sql`SELECT id::text AS id,horse,gift_kind,quantity,paid_at FROM public.umapi_demo_support_orders WHERE user_id=${id} AND status='paid' ORDER BY paid_at DESC NULLS LAST,id DESC LIMIT 20`
     ]);
     let milestone=null;
     if(b.orderId!==undefined){
      if(!uuid(b.orderId))return res.status(400).json({error:'input'});
      const [row]=await sql`SELECT target.horse,target.amount::text AS order_amount,COALESCE(sum(prior.amount),0)::text AS previous_amount,count(prior.id)::int AS previous_count
       FROM public.umapi_demo_support_orders target LEFT JOIN public.umapi_demo_support_orders prior ON prior.user_id=target.user_id AND prior.horse=target.horse AND prior.status='paid' AND (prior.paid_at,prior.id)<(target.paid_at,target.id)
       WHERE target.id=${b.orderId} AND target.user_id=${id} AND target.status='paid' AND target.paid_at IS NOT NULL GROUP BY target.id,target.horse,target.amount`;
      milestone=row||null;
     }
     return res.status(200).json({test:true,horses,recent,milestone});
    }
    if(b.action==='supportManager'){
     if(!managerHorses.includes(b.horse))return res.status(403).json({error:'manager_required'});
     if(b.orderId!==undefined&&!uuid(b.orderId))return res.status(400).json({error:'input'});
     const [summary]=await sql`SELECT count(*)::int AS orders,COALESCE(sum(amount),0)::text AS amount,COALESCE(sum(quantity) FILTER (WHERE gift_kind='carrot'),0)::text AS carrots,count(*) FILTER (WHERE gift_kind='bouquet' AND thanks_sent_at IS NULL)::int AS awaiting,COALESCE(sum(amount) FILTER (WHERE paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')),0)::text AS month_amount,count(*) FILTER (WHERE paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo'))::int AS month_orders, count(*) FILTER (WHERE gift_kind='carrot')::int AS carrot_orders,count(*) FILTER (WHERE gift_kind='bunch')::int AS bunch_orders,count(*) FILTER (WHERE gift_kind='basket')::int AS basket_orders,count(*) FILTER (WHERE gift_kind='bouquet')::int AS bouquet_orders,count(*) FILTER (WHERE gift_kind='bouquet' AND thanks_sent_at IS NOT NULL)::int AS sent FROM public.umapi_demo_support_orders WHERE horse=${b.horse} AND status='paid'`;
     const orders=await sql`SELECT o.id::text AS id,o.gift_kind,o.quantity,o.amount,o.paid_at,o.thanks_sent_at,o.gift_nick,o.gift_message,COALESCE(u.name,'うまぴユーザー') AS supporter FROM public.umapi_demo_support_orders o LEFT JOIN neon_auth."user" u ON u.id::text=o.user_id WHERE o.horse=${b.horse} AND o.status='paid' ORDER BY
      CASE WHEN o.id=${b.orderId??null}::uuid THEN 0 ELSE 1 END,
      CASE WHEN o.gift_kind='bouquet' AND o.thanks_sent_at IS NULL THEN COALESCE(o.paid_at,o.created_at) END ASC NULLS LAST,
      o.paid_at DESC,o.id DESC LIMIT 100`;
     // Creator view: disclose contractual service fee, not internal platform costs.
     const [estimate]=await sql`SELECT COALESCE(sum(round(amount::numeric*${purposes.horseRate}::numeric/100)),0)::text AS horse_all,COALESCE(sum(round(amount::numeric*${purposes.horseRate}::numeric/100)) FILTER (WHERE paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')),0)::text AS horse_month,COALESCE(sum(amount),0)::text AS gross_all,COALESCE(sum(amount) FILTER (WHERE paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')),0)::text AS gross_month FROM public.umapi_demo_support_orders WHERE horse=${b.horse} AND status='paid'`;
     const period=(gross,horse)=>{const g=Number(gross),h=Number(horse);return {gross:g,horse:h,serviceFee:g-h};};
     const distribution={estimate:true,horseRate:purposes.horseRate,serviceFeeRate:purposes.serviceFeeRate,month:period(estimate.gross_month,estimate.horse_month),all:period(estimate.gross_all,estimate.horse_all)};
     return res.status(200).json({test:true,summary,orders,distribution,policy:await supportAvailability(sql,b.horse),videoEnabled:videoEnabled()});
    }
    if(b.action==='supportSendVideo'){
     if(!videoEnabled()||!uuid(b.id)||!managerHorses.includes(b.horse))return res.status(403).json({error:'manager_required'});
     const [order]=await sql`SELECT id,thanks_sent_at FROM public.umapi_demo_support_orders WHERE id=${b.id} AND horse=${b.horse} AND status='paid' AND gift_kind='bouquet'`;
     if(!order)return res.status(404).json({error:'order'});
     if(order.thanks_sent_at)return res.status(200).json({test:true,sent:true});
     const [slot]=await sql`SELECT pathname,reserved_bytes,media_type FROM public.umapi_demo_private_video_slots WHERE order_id=${b.id} AND user_id=${id} AND state='reserved'`;
     if(!slot)return res.status(409).json({error:'video_reservation'});
     const {head}=await import('@vercel/blob');const meta=await head(slot.pathname);
     if(!validVideo(meta,slot.pathname)||meta.contentType!==slot.media_type||meta.size>slot.reserved_bytes)return res.status(400).json({error:'video_invalid'});
     const [saved]=await sql`WITH claim AS (UPDATE public.umapi_demo_private_video_slots SET state='published' WHERE order_id=${b.id} AND user_id=${id} AND state='reserved' AND pathname=${slot.pathname} RETURNING pathname) UPDATE public.umapi_demo_support_orders SET thanks_video_path=claim.pathname,thanks_sent_at=now() FROM claim WHERE id=${b.id} AND horse=${b.horse} AND status='paid' AND gift_kind='bouquet' AND thanks_video_path='' RETURNING id`;
     if(!saved){const [sent]=await sql`SELECT id FROM public.umapi_demo_support_orders WHERE id=${b.id} AND horse=${b.horse} AND thanks_sent_at IS NOT NULL`;if(!sent)return res.status(409).json({error:'video_reservation'});}
     return res.status(200).json({test:true,sent:true});
    }
    if(!supportEnabled())return res.status(503).json({error:'test_not_configured'});
    if(!uuid(b.id))return res.status(400).json({error:'input'});
    if(b.action==='supportCreate'){
     if(!testWebhookEnabled())return res.status(503).json({error:'test_not_configured'});
     const ageStatus=await supportAgeStatus(sql,id);
     if(ageStatus==='survey_required')return res.status(409).json({error:'survey_required'});
     const kind=b.gift??'carrot',amount=giftAmount(kind,b.quantity);if(!Object.hasOwn(SUPPORT_HORSES,b.horse)||amount===null)return res.status(400).json({error:'input'});
     const card=giftTools.inscription(b);
     if(!card||typeof b.horse!=='string')return res.status(400).json({error:'input'});
     // A horse policy row serializes new order reservations and policy changes.
     // Count by acceptance month; pending orders reserve capacity until confirmed expired.
     await sql.transaction([
      sql`INSERT INTO public.umapi_demo_support_policy(horse) VALUES (${b.horse}) ON CONFLICT DO NOTHING`,
      sql`SELECT horse FROM public.umapi_demo_support_policy WHERE horse=${b.horse} FOR UPDATE`,
      sql`INSERT INTO public.umapi_demo_support_orders(id,user_id,horse,quantity,amount,gift_kind,gift_version,gift_nick,gift_message)
       SELECT ${b.id},${id},${b.horse},${b.quantity},${amount},${kind},${card.version},${card.nick},${card.message}
       FROM public.umapi_demo_support_policy p WHERE p.horse=${b.horse}
       AND (${kind}<>'bouquet' OR (p.settings->${kind}->>'open')::boolean IS TRUE)
       AND (${kind}<>'bouquet' OR (p.settings->${kind}->>'limit') IS NULL OR
        (SELECT count(*) FROM public.umapi_demo_support_orders o WHERE o.horse=p.horse AND o.gift_kind=${kind} AND o.status IN ('pending','paid') AND o.created_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Tokyo') AT TIME ZONE 'Asia/Tokyo')) < (p.settings->${kind}->>'limit')::integer)
       AND (SELECT count(*) FROM public.umapi_demo_support_orders WHERE user_id=${id} AND created_at>now()-interval '1 hour')<20
       ON CONFLICT DO NOTHING`
     ],{isolationLevel:'ReadCommitted'});
     const [row]=await sql`SELECT id::text AS id,horse,quantity,amount,gift_kind,stripe_session,status,created_at,gift_version,gift_nick,gift_message FROM public.umapi_demo_support_orders WHERE id=${b.id} AND user_id=${id}`;
     if(!row){const policy=await supportAvailability(sql,b.horse);return res.status(409).json({error:!policy[kind].open?'support_paused':!policy[kind].available?'support_limit':'order'});}
     if(card.version===5&&(row.gift_version!==5||row.gift_nick!==card.nick||row.gift_message!==card.message))return res.status(409).json({error:'order'});
     if(row.horse!==b.horse||Number(row.quantity)!==b.quantity||row.gift_kind!==kind||Number(row.amount)!==amount)return res.status(409).json({error:'order'});
     if(row.status!=='pending')return res.status(200).json({test:true,orderId:row.id,verify:true});
     if(!row.stripe_session&&Date.now()-Date.parse(row.created_at)>23*3600000)return res.status(409).json({error:'order_expired'});
     // Old Checkout orders can be reconciled/canceled, never create another payment for them.
     if(row.stripe_session?.startsWith('cs_test_'))return res.status(200).json({test:true,orderId:row.id,verify:true});
     const form={amount:String(row.amount),currency:'jpy','allowed_payment_method_types[0]':'card',capture_method:'automatic',confirmation_method:'manual',description:'【テスト・請求なし】'+SUPPORT_HORSES[row.horse]+'への'+SUPPORT_GIFTS[row.gift_kind].name,'metadata[order_id]':row.id,'metadata[horse]':row.horse,'metadata[quantity]':String(row.quantity),'metadata[gift_kind]':row.gift_kind};
     let intent=row.stripe_session?await stripeIntent('/'+encodeURIComponent(row.stripe_session)):await stripeIntent('',form,'umapi-demo-intent-'+row.id);
     if(!validSupportIntent(intent,row))throw Error('stripe_mismatch');
     // Persist the ID before confirmation: retry/verify uses the same Stripe object.
     const linked=await sql`UPDATE public.umapi_demo_support_orders SET stripe_session=${intent.id} WHERE id=${row.id} AND user_id=${id} AND status='pending' AND (stripe_session IS NULL OR stripe_session=${intent.id}) RETURNING id`;
     if(!linked.length)return res.status(200).json({test:true,orderId:row.id,verify:true});
     if(['requires_payment_method','requires_confirmation'].includes(intent.status)){
      try{intent=await stripeIntent('/'+encodeURIComponent(intent.id)+'/confirm',{payment_method:'pm_card_visa',error_on_requires_action:'true'},'umapi-demo-confirm-'+row.id);}
      catch{intent=await stripeIntent('/'+encodeURIComponent(intent.id));}
     }
     if(!validSupportIntent(intent,{...row,stripe_session:intent.id}))throw Error('stripe_mismatch');
     await saveSupportState(sql,row,id,supportIntentStatus(intent));
     return res.status(200).json({test:true,orderId:row.id,verify:true});
    }
    const [row]=await sql`SELECT id::text AS id,horse,quantity,amount,gift_kind,gift_version,stripe_session,status FROM public.umapi_demo_support_orders WHERE id=${b.id} AND user_id=${id}`;
    if(!row)return res.status(404).json({error:'order'});
    const canPurchase=testWebhookEnabled()&&(await supportAgeStatus(sql,id))!=='survey_required'&&!row.stripe_session?.startsWith('cs_test_');
    if(b.action==='supportCancel'&&row.status==='pending'&&!row.stripe_session){
     // No linked Stripe object means confirmation could not have begun.
     const [canceled]=await sql`UPDATE public.umapi_demo_support_orders SET status='expired' WHERE id=${row.id} AND user_id=${id} AND stripe_session IS NULL AND status='pending' RETURNING status`;
     if(canceled)return res.status(200).json({test:true,status:'expired',canPurchase:false,hasSession:false,horse:row.horse,quantity:row.quantity,amount:row.amount,gift_kind:row.gift_kind,gift_version:row.gift_version});
     return res.status(409).json({error:'order_changed'});
    }
    if(row.status==='paid'||row.status==='expired'||!row.stripe_session)return res.status(200).json({test:true,status:row.status,canPurchase,hasSession:Boolean(row.stripe_session),horse:row.horse,quantity:row.quantity,amount:row.amount,gift_kind:row.gift_kind,gift_version:row.gift_version});
    if(/^pi_[A-Za-z0-9]+$/.test(row.stripe_session)){
     let intent=await stripeIntent('/'+encodeURIComponent(row.stripe_session));
     if(!validSupportIntent(intent,row))throw Error('stripe_mismatch');
     if(b.action==='supportCancel'&&!['succeeded','canceled'].includes(intent.status)){
      try{intent=await stripeIntent('/'+encodeURIComponent(row.stripe_session)+'/cancel',{},'umapi-demo-cancel-intent-'+row.id);}
      catch{intent=await stripeIntent('/'+encodeURIComponent(row.stripe_session));}
      if(!validSupportIntent(intent,row))throw Error('stripe_mismatch');
     }
     const status=await saveSupportState(sql,row,id,supportIntentStatus(intent));
     return res.status(200).json({test:true,status,canPurchase,hasSession:true,horse:row.horse,quantity:row.quantity,amount:row.amount,gift_kind:row.gift_kind,gift_version:row.gift_version});
    }
    let session=await stripeTest('/'+encodeURIComponent(row.stripe_session));if(!validSupportSession(session,row))throw Error('stripe_mismatch');
    if(b.action==='supportCancel'&&session.status==='open'){
     // Only Stripe can close a payable session; a concurrent payment always takes precedence.
     try{session=await stripeTest('/'+encodeURIComponent(row.stripe_session)+'/expire',{},'umapi-demo-expire-'+row.id);}
     catch{session=await stripeTest('/'+encodeURIComponent(row.stripe_session));if(session.status==='open')throw Error('stripe_cancel');}
     if(!validSupportSession(session,row))throw Error('stripe_mismatch');
    }
    const status=session.status==='complete'&&session.payment_status==='paid'?'paid':session.status==='expired'?'expired':'pending';
    const [saved]=await sql`UPDATE public.umapi_demo_support_orders SET status=CASE WHEN status='paid' OR ${status}='paid' THEN 'paid' WHEN status='expired' OR ${status}='expired' THEN 'expired' ELSE 'pending' END,paid_at=CASE WHEN ${status}='paid' THEN COALESCE(paid_at,now()) ELSE paid_at END WHERE id=${row.id} AND user_id=${id} RETURNING status`;
    return res.status(200).json({test:true,status:saved.status,canPurchase,hasSession:true,horse:row.horse,quantity:row.quantity,amount:row.amount,gift_kind:row.gift_kind,gift_version:row.gift_version});
   }
   if(b.action==='edit')return res.status(403).json({error:'editing_disabled'});
   if(b.action==='videoPosters'){
    if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>8||!b.ids.every(uuid))return res.status(400).json({error:'input'});
    const posters=await sql`SELECT p.id::text AS id,p.video_poster AS poster FROM public.umapi_demo_posts p WHERE p.id IN (SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(b.ids)}::jsonb)) AND p.video_path<>'' AND (p.post_kind IN ('normal','reel_feed') OR p.user_id=${id} OR p.story_until>now() OR p.reel_at IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id})`;
    return res.status(200).json({posters});
   }
   if(b.action==='setVideoPoster'){
    if(!uuid(b.id)||!validPoster(b.poster))return res.status(400).json({error:'input'});
    const updated=await sql`UPDATE public.umapi_demo_posts SET video_poster=${b.poster} WHERE id=${b.id} AND user_id=${id} AND managed_horse IN (SELECT jsonb_array_elements_text(${JSON.stringify(managerHorses)}::jsonb)) AND video_path<>'' AND video_poster='' RETURNING id`;
    return res.status(200).json({saved:updated.length===1});
   }
   if(b.action==='photos'){
    if(!Array.isArray(b.ids)||b.ids.length>8||b.ids.some(v=>typeof v!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)))return res.status(400).json({error:'input'});
    const photos=await sql`SELECT p.id::text AS id,p.photo,CASE WHEN ${b.ids.length===1} THEN p.extra_photos ELSE ARRAY[]::text[] END AS extra_photos FROM public.umapi_demo_posts p JOIN neon_auth."user" u ON u.id::text=p.user_id WHERE p.id IN (SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(b.ids)}::jsonb)) AND p.user_id<>'system:daily' AND (p.post_kind IN ('normal','reel_feed') OR p.user_id=${id} OR p.story_until>now() OR (p.reel_at IS NOT NULL AND p.video_path<>'')) AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id}) AND p.photo<>''`;
    return res.status(200).json({photos});
   }
   if(typeof b.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.id))return res.status(400).json({error:'input'});
   if(b.action==='delete'){
    const removed=await sql`WITH removed AS (DELETE FROM public.umapi_demo_posts WHERE id=${b.id} AND user_id=${id} RETURNING id,video_path) UPDATE public.umapi_demo_video_slots v SET state='discarded' FROM removed r WHERE v.post_id=r.id AND v.user_id=${id} RETURNING v.pathname`;
    if(removed.length&&videoEnabled()){try{const {del}=await import('@vercel/blob');await del(removed[0].pathname);}catch{console.warn('video deletion pending');}}
   }
   else if(b.action==='report')await sql`INSERT INTO public.umapi_demo_post_reports(post_id,user_id) SELECT id,${id} FROM public.umapi_demo_posts WHERE id=${b.id} AND user_id<>${id} ON CONFLICT DO NOTHING`;
   else if(['like','repost','comments','comment','deleteComment','reportComment'].includes(b.action)){
    const visible=await sql`SELECT id FROM public.umapi_demo_posts p WHERE p.id=${b.id} AND (p.post_kind IN ('normal','reel_feed') OR (${b.action!=='repost'} AND ((p.reel_at IS NOT NULL AND p.video_path<>'') OR p.story_until>now()) AND p.managed_horse IN ('solaris','dorado','meisa'))) AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id})`;
    if(!visible.length)return res.status(404).json({error:'post'});
    if(['like','repost'].includes(b.action)){
     if(typeof b.active!=='boolean'||(b.action==='repost'&&b.id.startsWith('00000000-0000-4000-8000-')))return res.status(400).json({error:'input'});
     if(b.active)await sql`INSERT INTO public.umapi_demo_post_reactions(post_id,user_id,kind) VALUES(${b.id},${id},${b.action}) ON CONFLICT DO NOTHING`;
     else await sql`DELETE FROM public.umapi_demo_post_reactions WHERE post_id=${b.id} AND user_id=${id} AND kind=${b.action}`;
     if(b.action==='repost'&&b.compact===true){
      stage='read';
      // Return the count, viewer state and most recent remaining sharer in one snapshot.
      const [reaction]=await sql`WITH shares AS (
       SELECT user_id,created_at FROM public.umapi_demo_post_reactions WHERE post_id=${b.id} AND kind='repost'
      ) SELECT totals.*,latest.repost_author,latest.repost_author_id,latest.repost_at FROM
       (SELECT count(*)::int AS reposts,COALESCE(bool_or(user_id=${id}),false) AS reposted FROM shares) totals
       LEFT JOIN LATERAL (
        SELECT COALESCE(u.name,'うまぴユーザー') AS repost_author,r.user_id AS repost_author_id,r.created_at AS repost_at
        FROM shares r JOIN neon_auth."user" u ON u.id::text=r.user_id
        ORDER BY r.created_at DESC,r.user_id LIMIT 1
       ) latest ON true`;
      return res.status(200).json({reaction:{id:b.id,...reaction}});
     }
     if(b.action==='like'&&b.compact===true){
      stage='read';
      const [reaction]=await sql`SELECT count(*)::int AS likes,COALESCE(bool_or(user_id=${id}),false) AS liked FROM public.umapi_demo_post_reactions WHERE post_id=${b.id} AND kind='like'`;
      return res.status(200).json({reaction:{id:b.id,...reaction}});
     }
    }else{
     if(b.action!=='comments'&&(typeof b.commentId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.commentId)))return res.status(400).json({error:'input'});
     if(b.action==='comment'){
      if(typeof b.body!=='string'||!b.body.trim()||b.body.length>500)return res.status(400).json({error:'input'});
      const inserted=await sql`INSERT INTO public.umapi_demo_post_comments(id,post_id,user_id,body) SELECT ${b.commentId},${b.id},${id},${b.body.trim()} WHERE (SELECT count(*) FROM public.umapi_demo_post_comments WHERE user_id=${id} AND created_at>now()-interval '1 hour')<30 ON CONFLICT DO NOTHING RETURNING id`;
      if(!inserted.length){const existing=await sql`SELECT id FROM public.umapi_demo_post_comments WHERE id=${b.commentId} AND user_id=${id} AND post_id=${b.id}`;if(!existing.length)return res.status(429).json({error:'limit'});}
     }else if(b.action==='deleteComment')await sql`DELETE FROM public.umapi_demo_post_comments WHERE id=${b.commentId} AND post_id=${b.id} AND user_id=${id}`;
     else if(b.action==='reportComment')await sql`INSERT INTO public.umapi_demo_comment_reports(comment_id,user_id) SELECT id,${id} FROM public.umapi_demo_post_comments WHERE id=${b.commentId} AND post_id=${b.id} AND user_id<>${id} ON CONFLICT DO NOTHING`;
     stage='read';
     const comments=await sql`SELECT c.id::text AS id,c.body,c.created_at,c.user_id AS author_id,(count(*) OVER())::int AS total,(c.user_id=${id}) AS mine,COALESCE(u.name,'うまぴユーザー') AS author FROM public.umapi_demo_post_comments c JOIN neon_auth."user" u ON u.id::text=c.user_id WHERE c.post_id=${b.id} AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_comment_reports r WHERE r.comment_id=c.id AND r.user_id=${id}) ORDER BY c.created_at DESC,c.id DESC LIMIT 50`;
     const commentCount=comments[0]?.total??0;
     return res.status(200).json({comments:comments.reverse().map(({total,...comment})=>comment),commentCount});
    }
   }
   else if(b.action==='edit'){
    const {body,photo}=b;
    const tags=b.horseIds;
    const replacePhoto=photo!==undefined;
    if(!Array.isArray(tags)||tags.length>3||new Set(tags).size!==tags.length||tags.some(t=>!['solaris','dorado','meisa'].includes(t))||typeof body!=='string'||body.length>500||(replacePhoto&&(typeof photo!=='string'||photo.length>350000||(photo&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)))))return res.status(400).json({error:'input'});
    if(replacePhoto&&photo){const bytes=Buffer.from(photo.split(',')[1],'base64');if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return res.status(400).json({error:'image'});}
    const owner=await sql`SELECT (photo<>'') AS has_photo FROM public.umapi_demo_posts WHERE id=${b.id} AND user_id=${id}`;
    if(!owner.length)return res.status(404).json({error:'post'});
    if(!body.trim()&&!(replacePhoto?photo:owner[0].has_photo))return res.status(400).json({error:'input'});
    const updated=await sql`UPDATE public.umapi_demo_posts SET body=${body.trim()},horse_id=${tags[0]??null},horse_ids=ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(tags)}::jsonb)),photo=CASE WHEN ${replacePhoto} THEN ${photo??''} ELSE photo END,edited_at=now() WHERE id=${b.id} AND user_id=${id} AND (${Boolean(body.trim())} OR CASE WHEN ${replacePhoto} THEN ${Boolean(photo)} ELSE photo<>'' END) RETURNING id::text AS id`;
    if(!updated.length)return res.status(409).json({error:'post'});
    editedId=updated[0].id;
   }
   else if(b.action==='create'){
    const {body}=b;
    const wantsVideo=b.video===true,managedHorse=b.managedHorse??null,kind=b.postKind??'normal';
    if(b.activityReport!==undefined&&typeof b.activityReport!=='boolean')return res.status(400).json({error:'input'});
    const activity=b.activityReport===true;
    if(activity&&(process.env.VERCEL_GIT_COMMIT_REF!=='demo'||!managerHorses.includes(managedHorse)))return res.status(403).json({error:'manager_required'});
    if(activity&&!['normal','reel_feed'].includes(kind))return res.status(400).json({error:'activity_feed_required'});
    if(b.quickStory!==undefined&&typeof b.quickStory!=='boolean')return res.status(400).json({error:'input'});
    if(b.quickStory===true&&!managerHorses.includes(managedHorse))return res.status(403).json({error:'manager_required'});
    const wantsStory=kind==='story'||b.quickStory===true;
    const poster=wantsVideo&&validPoster(b.videoPoster)?b.videoPoster:'';
    if(!['normal','story','reel','reel_feed'].includes(kind))return res.status(400).json({error:'input'});
    if(kind!=='normal'&&!managerHorses.includes(managedHorse))return res.status(403).json({error:'manager_required'});
    if((kind==='reel'||kind==='reel_feed')&&!wantsVideo)return res.status(400).json({error:'input'});
    if((wantsVideo||managedHorse!==null)&&!managerHorses.includes(managedHorse))return res.status(403).json({error:'manager_required'});
    if(b.video!==undefined&&typeof b.video!=='boolean')return res.status(400).json({error:'input'});
    if(wantsVideo&&!videoEnabled())return res.status(503).json({error:'video_disabled'});
    const images=b.photos??(b.photo?[b.photo]:[]);
    if(!Array.isArray(images)||images.length>4||images.some(x=>typeof x!=='string'||!x||x.length>350000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(x)))return res.status(400).json({error:'image'});
    for(const image of images){const bytes=Buffer.from(image.split(',')[1],'base64');if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return res.status(400).json({error:'image'});}
    const photo=images[0]||'',extras=images.slice(1);
    if(wantsStory&&!wantsVideo&&!photo)return res.status(400).json({error:'input'});
    if(kind==='story'&&(!wantsVideo&&images.length!==1))return res.status(400).json({error:'input'});
    const tags=b.horseIds??(b.horseId?[b.horseId]:[]);
    if(!Array.isArray(tags)||tags.length>3||new Set(tags).size!==tags.length||tags.some(t=>!['solaris','dorado','meisa'].includes(t))||typeof body!=='string'||body.length>500||typeof photo!=='string'||photo.length>350000||(!body.trim()&&!photo&&!wantsVideo)||(wantsVideo&&images.length)||(photo&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)))return res.status(400).json({error:'input'});
    if(managedHorse!==null&&(tags.length!==1||tags[0]!==managedHorse))return res.status(400).json({error:'horse'});
    if(photo){const bytes=Buffer.from(photo.split(',')[1],'base64');if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return res.status(400).json({error:'image'});}
    let inserted;
    if(wantsVideo){
     const old=await sql`SELECT id FROM public.umapi_demo_posts WHERE id=${b.id} AND user_id=${id} AND managed_horse=${managedHorse} AND video_path<>'' AND post_kind=${kind} AND activity_report=${activity}`;
     if(old.length)inserted=old;
     else{
      const [slot]=await sql`SELECT pathname,reserved_bytes,media_type FROM public.umapi_demo_video_slots WHERE post_id=${b.id} AND user_id=${id} AND managed_horse=${managedHorse} AND state='reserved' AND private_support=false`;
      if(!slot)return res.status(409).json({error:'video_reservation'});
      const {head}=await import('@vercel/blob');const meta=await head(slot.pathname);
      if(!validVideo(meta,slot.pathname)||meta.contentType!==slot.media_type||meta.size>slot.reserved_bytes)return res.status(400).json({error:'video_invalid'});
      inserted=await sql`WITH claim AS (UPDATE public.umapi_demo_video_slots SET state='published' WHERE post_id=${b.id} AND user_id=${id} AND managed_horse=${managedHorse} AND state='reserved' AND private_support=false AND (SELECT count(*) FROM public.umapi_demo_posts WHERE user_id=${id})<50 AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_posts WHERE id=${b.id}) RETURNING pathname) INSERT INTO public.umapi_demo_posts(id,user_id,horse_id,horse_ids,body,photo,video_path,video_poster,managed_horse,activity_report,post_kind,reel_at,story_until) SELECT ${b.id},${id},${tags[0]??null},ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(tags)}::jsonb)),${body.trim()},'',pathname,${poster},${managedHorse},${activity},${kind},CASE WHEN ${kind} IN ('reel','reel_feed') THEN now() ELSE NULL END,CASE WHEN ${wantsStory} THEN now()+interval '24 hours' ELSE NULL END FROM claim RETURNING id`;
     }
    }else inserted=await sql`INSERT INTO public.umapi_demo_posts(id,user_id,horse_id,horse_ids,body,photo,extra_photos,managed_horse,activity_report,post_kind,story_until) SELECT ${b.id},${id},${tags[0]??null},ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(tags)}::jsonb)),${body.trim()},${photo},ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(extras)}::jsonb)),${managedHorse},${activity},${kind},CASE WHEN ${wantsStory} THEN now()+interval '24 hours' ELSE NULL END WHERE (SELECT count(*) FROM public.umapi_demo_posts WHERE user_id=${id})<50 AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_video_slots WHERE post_id=${b.id}) ON CONFLICT DO NOTHING RETURNING id`;
    createdId=b.id;
    if(!inserted.length){const old=await sql`SELECT id FROM public.umapi_demo_posts WHERE id=${b.id} AND user_id=${id} AND (video_path<>'')=${wantsVideo} AND managed_horse IS NOT DISTINCT FROM ${managedHorse}::text AND post_kind=${kind} AND activity_report=${activity}`;if(!old.length)return res.status(429).json({error:'limit'});}
   }else return res.status(400).json({error:'input'});
  }
  stage='read';
  const home=compact&&horse===null&&req.query?.home==='1';
  const cursor=home?req.query?.before:undefined;
  let beforeTime=null,beforeId=null;
  if(cursor!==undefined){
   if(req.method!=='GET'||typeof cursor!=='string')return res.status(400).json({error:'cursor'});
   const pair=cursor.split('_');
   if(pair.length!==2||!uuid(pair[1])||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(pair[0])||
    !Number.isFinite(Date.parse(pair[0]))||new Date(pair[0]).toISOString().slice(0,23)!==pair[0].slice(0,23))return res.status(400).json({error:'cursor'});
   [beforeTime,beforeId]=pair;
  }
  const page=await readFeed({compact,home,horse,beforeTime,beforeId});
  if(beforeTime)return res.status(200).json(page);
  if(createdId){const saved=await sql`SELECT id FROM public.umapi_demo_posts WHERE id=${createdId} AND user_id=${id}`;if(!saved.length)return res.status(503).json({error:'unavailable',stage:'read'});}
  return res.status(200).json({...page,createdId,editedId});

  async function includeCover(feed,history){
   // History only influences order. Never fetch a client-supplied photo ID.
   const clean=list=>Array.isArray(list)?list.slice(0,36).filter(uuid):[];
   const {homeQueue,horseMedia}=await import('../home-feed.mjs');
   const [lead]=homeQueue(feed,undefined,{leads:clean(history.leads),candidates:clean(history.candidates)}).take(new Set());
   if(!horseMedia(lead))return;
   feed.coverId=lead.id;
   if(!lead.has_photo)return;
   const [row]=await sql`SELECT p.photo FROM public.umapi_demo_posts p
     JOIN neon_auth."user" u ON u.id::text=p.user_id
     WHERE p.id=${lead.id} AND p.post_kind IN ('normal','reel_feed') AND p.user_id<>'system:daily'
     AND p.photo<>'' AND octet_length(p.photo)<=350000
     AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id})`;
   if(row)lead.photo=row.photo;
  }
  async function readFeed({compact,home,horse=null,beforeTime=null,beforeId=null}){
  const postsQuery=sql`SELECT p.id::text AS id,p.activity_report,p.horse_id,COALESCE(p.horse_ids,CASE WHEN p.horse_id IS NULL THEN ARRAY[]::text[] ELSE ARRAY[p.horse_id] END) AS horse_ids,p.body,CASE WHEN ${compact} THEN '' ELSE p.photo END AS photo,(p.photo<>'') AS has_photo,p.managed_horse,(p.video_path<>'') AS has_video,((CASE WHEN p.photo<>'' THEN 1 ELSE 0 END)+cardinality(p.extra_photos))::int AS photo_count,p.created_at,p.edited_at,p.user_id AS author_id,(p.user_id=${id}) AS mine,COALESCE(u.name,'うまぴユーザー') AS author,
  (SELECT count(*)::int FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.kind='like') AS likes,
  (SELECT count(*)::int FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.kind='repost') AS reposts,
  (SELECT count(*)::int FROM public.umapi_demo_post_comments c WHERE c.post_id=p.id AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_comment_reports cr WHERE cr.comment_id=c.id AND cr.user_id=${id})) AS comments,
  EXISTS(SELECT 1 FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.user_id=${id} AND r.kind='like') AS liked,
  EXISTS(SELECT 1 FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.user_id=${id} AND r.kind='repost') AS reposted,
  latest.author AS repost_author,latest.actor_id AS repost_author_id,latest.created_at AS repost_at,
  CASE WHEN ${home} THEN to_char(GREATEST(p.created_at,latest.created_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END AS activity_key,
  CASE WHEN ${home} AND p.video_path<>'' THEN (SELECT v.reserved_bytes FROM public.umapi_demo_video_slots v WHERE v.post_id=p.id AND v.state='published') END AS video_bytes,
  CASE WHEN ${home} THEN EXISTS(SELECT 1 FROM public.umapi_demo_user_follows f WHERE f.follower_id=${id} AND f.followed_id=p.user_id) END AS following
  FROM public.umapi_demo_posts p LEFT JOIN LATERAL (SELECT r.created_at,r.user_id AS actor_id,COALESCE(ru.name,'うまぴユーザー') AS author FROM public.umapi_demo_post_reactions r JOIN neon_auth."user" ru ON ru.id::text=r.user_id WHERE r.post_id=p.id AND r.kind='repost' ORDER BY r.created_at DESC,r.user_id LIMIT 1) latest ON true JOIN neon_auth."user" u ON u.id::text=p.user_id WHERE p.user_id<>'system:daily' AND p.post_kind IN ('normal','reel_feed') AND (${horse}::text IS NULL OR ${horse}::text=ANY(COALESCE(p.horse_ids,CASE WHEN p.horse_id IS NULL THEN ARRAY[]::text[] ELSE ARRAY[p.horse_id] END))) AND NOT EXISTS (SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id})
  AND (${beforeTime}::timestamptz IS NULL OR (GREATEST(p.created_at,latest.created_at),p.id)<(${beforeTime}::timestamptz,${beforeId}::uuid))
  ORDER BY GREATEST(p.created_at,latest.created_at) DESC,p.id DESC LIMIT ${home?37:8}`;
  const dailyQuery=horse||beforeTime?Promise.resolve([]):sql`SELECT p.id::text AS id,(SELECT count(*)::int FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.kind='like') AS likes,EXISTS(SELECT 1 FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.user_id=${id} AND r.kind='like') AS liked,(SELECT count(*)::int FROM public.umapi_demo_post_comments c WHERE c.post_id=p.id AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_comment_reports cr WHERE cr.comment_id=c.id AND cr.user_id=${id})) AS comments FROM public.umapi_demo_posts p WHERE p.user_id='system:daily'`;
  // Only the signed-in viewer's recent interactions. A new installation may not have favorites yet.
  const interestsQuery=home&&!beforeTime?sql`
   WITH recent AS (
    SELECT post_id,created_at FROM public.umapi_demo_post_reactions WHERE user_id=${id} AND kind='like'
    UNION ALL SELECT post_id,created_at FROM public.umapi_demo_post_comments WHERE user_id=${id}
    ORDER BY created_at DESC LIMIT 100
   ), signals AS (
    SELECT DISTINCT p.id,unnest(COALESCE(p.horse_ids,ARRAY[p.horse_id])) AS horse_id
    FROM recent r JOIN public.umapi_demo_posts p ON p.id=r.post_id
    WHERE r.created_at>now()-interval '60 days' AND NOT EXISTS(
     SELECT 1 FROM public.umapi_demo_post_reports x WHERE x.user_id=${id} AND x.post_id=p.id)
   )
   SELECT horse_id,count(s.id)::int AS interest, bool_or(f.user_id IS NOT NULL) AS favorite FROM signals s
   FULL JOIN (SELECT user_id,horse_id FROM public.umapi_demo_favorites WHERE user_id=${id}) f USING(horse_id)
   WHERE horse_id IS NOT NULL GROUP BY horse_id`.catch(e=>{console.warn('home preferences unavailable',e.code);return [];}):[];
  const [candidates,daily,interests]=await Promise.all([postsQuery,dailyQuery,interestsQuery]);
  const more=home&&candidates.length>36;
  const last=more?candidates[35]:null;
  const next=last?last.activity_key+'_'+last.id:null;
  const posts=candidates.slice(0,36).map(({activity_key,...p})=>p);
  if(beforeTime)return {posts,next};
  return {posts,daily,...(home?{interests,next}:{}),videoEnabled:videoEnabled(),managerHorses,platformOwner};
  }
 }catch(e){console.error('posts failure',stage,e.code||(['stripe_mode','stripe_mismatch','stripe_request','support_save','test_disabled'].includes(e.message)?e.message:'unknown'));if(res.headersSent){res.destroy?.();return;}return res.status(503).json({error:'unavailable',stage,code:typeof e.code==='string'&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:undefined});}
};
