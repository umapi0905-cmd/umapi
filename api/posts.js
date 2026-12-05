const { neon } = require('@neondatabase/serverless');
module.exports = async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(!['GET','POST'].includes(req.method)) return res.status(405).json({error:'method'});
 const match=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(req.headers.authorization||'');
 if(!match) return res.status(401).json({error:'auth',stage:'header'});
 let stage='database';
 try{
  const sql=neon(process.env.DATABASE_URL);
  stage='session';
  const {createRemoteJWKSet,jwtVerify}=await import('jose');
  const base=new URL(process.env.NEON_AUTH_URL);
  const jwks=createRemoteJWKSet(new URL(base.href.replace(/\/$/,'')+'/.well-known/jwks.json'));
  let payload;
  try{({payload}=await jwtVerify(match[1],jwks,{issuer:base.origin,requiredClaims:['sub','exp'],algorithms:['EdDSA','RS256','ES256']}));}catch(e){console.warn('posts JWT verification failed',e.code||'unknown');return res.status(401).json({error:'auth',stage:'session'});}
  if(typeof payload.sub!=='string'||!payload.sub)return res.status(401).json({error:'auth'});
  const rows=await sql`SELECT id::text AS id FROM neon_auth."user" WHERE id::text=${payload.sub} AND "emailVerified"=true LIMIT 1`;
  if(!rows.length) return res.status(401).json({error:'auth',stage:'identity'});
  const id=rows[0].id;
  stage='table';
  await sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_posts (id uuid PRIMARY KEY, user_id text NOT NULL, horse_id text NOT NULL CHECK(horse_id IN ('solaris','dorado','meisa')), body text NOT NULL, photo text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_post_reports (post_id uuid NOT NULL REFERENCES public.umapi_demo_posts(id) ON DELETE CASCADE, user_id text NOT NULL, created_at timestamptz DEFAULT now(), PRIMARY KEY(post_id,user_id))`;
  await sql`ALTER TABLE public.umapi_demo_posts ALTER COLUMN horse_id DROP NOT NULL`;
  await sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS horse_ids text[]`;
  stage='write';
  let createdId=null;
  if(req.method==='POST'){
   const b=req.body||{};
   if(typeof b.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.id))return res.status(400).json({error:'input'});
   if(b.action==='delete')await sql`DELETE FROM public.umapi_demo_posts WHERE id=${b.id} AND user_id=${id}`;
   else if(b.action==='report')await sql`INSERT INTO public.umapi_demo_post_reports(post_id,user_id) SELECT id,${id} FROM public.umapi_demo_posts WHERE id=${b.id} AND user_id<>${id} ON CONFLICT DO NOTHING`;
   else if(b.action==='create'){
    const {body,photo}=b;
    const tags=b.horseIds??(b.horseId?[b.horseId]:[]);
    if(!Array.isArray(tags)||tags.length>3||new Set(tags).size!==tags.length||tags.some(t=>!['solaris','dorado','meisa'].includes(t))||typeof body!=='string'||body.length>500||typeof photo!=='string'||photo.length>350000||(!body.trim()&&!photo)||(photo&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)))return res.status(400).json({error:'input'});
    if(photo){const bytes=Buffer.from(photo.split(',')[1],'base64');if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return res.status(400).json({error:'image'});}
    const inserted=await sql`INSERT INTO public.umapi_demo_posts(id,user_id,horse_id,horse_ids,body,photo) SELECT ${b.id},${id},${tags[0]??null},ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(tags)}::jsonb)),${body.trim()},${photo} WHERE (SELECT count(*) FROM public.umapi_demo_posts WHERE user_id=${id})<50 ON CONFLICT DO NOTHING RETURNING id`;
    createdId=b.id;
    if(!inserted.length){const old=await sql`SELECT id FROM public.umapi_demo_posts WHERE id=${b.id} AND user_id=${id}`;if(!old.length)return res.status(429).json({error:'limit'});}
   }else return res.status(400).json({error:'input'});
  }
  stage='read';
  const posts=await sql`SELECT p.id::text AS id,p.horse_id,COALESCE(p.horse_ids,CASE WHEN p.horse_id IS NULL THEN ARRAY[]::text[] ELSE ARRAY[p.horse_id] END) AS horse_ids,p.body,p.photo,p.created_at,(p.user_id=${id}) AS mine,COALESCE(u.name,'うまぴユーザー') AS author FROM public.umapi_demo_posts p JOIN neon_auth."user" u ON u.id::text=p.user_id WHERE NOT EXISTS (SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id}) ORDER BY p.created_at DESC,p.id DESC LIMIT 8`;
  if(createdId){const saved=await sql`SELECT id FROM public.umapi_demo_posts WHERE id=${createdId} AND user_id=${id}`;if(!saved.length)return res.status(503).json({error:'unavailable',stage:'read'});}
  return res.status(200).json({posts,createdId});
 }catch(e){console.error('posts failure',stage,e.code||'unknown');return res.status(503).json({error:'unavailable',stage,code:typeof e.code==='string'&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:undefined});}
};
