const { neon } = require('@neondatabase/serverless');
const {monitorAccess}=require('../lib/monitor-access.cjs');
const allowed = new Set(['solaris','dorado','meisa']);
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
  try{({payload}=await jwtVerify(match[1],jwks,{issuer:base.origin,requiredClaims:['sub','exp'],algorithms:['EdDSA','RS256','ES256']}));}catch(e){console.warn('favorites JWT verification failed',e.code||'unknown');return res.status(401).json({error:'auth',stage:'session'});}
  if(typeof payload.sub!=='string'||!payload.sub)return res.status(401).json({error:'auth'});
  const rows=await sql`SELECT id::text AS id,email FROM neon_auth."user" WHERE id::text=${payload.sub} AND "emailVerified"=true LIMIT 1`;
  if(!rows.length) return res.status(401).json({error:'auth',stage:'identity'});
  const id=rows[0].id;
  if(process.env.VERCEL_GIT_COMMIT_REF==='demo'){
   if(!await monitorAccess(sql,rows[0].email))return res.status(403).json({error:'invite_required'});
   const [legal]=await sql`SELECT 1 FROM public.umapi_demo_legal_acceptances WHERE user_id=${id} AND version=${'demo-2026-12-10-v2'}`;
   if(!legal)return res.status(403).json({error:'legal_required'});
  }
  stage='table';
  await sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_favorites (user_id text NOT NULL, horse_id text NOT NULL CHECK (horse_id IN ('solaris','dorado','meisa')), followed_at timestamptz DEFAULT now(), PRIMARY KEY(user_id,horse_id))`;
  await sql`ALTER TABLE public.umapi_demo_favorites ADD COLUMN IF NOT EXISTS followed_at timestamptz`;
  await sql`ALTER TABLE public.umapi_demo_favorites ALTER COLUMN followed_at SET DEFAULT now()`;
  await sql`UPDATE public.umapi_demo_favorites SET followed_at=now() WHERE user_id=${id} AND followed_at IS NULL`;
  stage='write';
  if(req.method==='POST'){
   const {horseId,saved}=req.body||{};
   if(!allowed.has(horseId)||typeof saved!=='boolean')return res.status(400).json({error:'input'});
   if(saved) await sql`INSERT INTO public.umapi_demo_favorites(user_id,horse_id,followed_at) VALUES (${id},${horseId},now()) ON CONFLICT DO NOTHING`;
   else await sql`DELETE FROM public.umapi_demo_favorites WHERE user_id=${id} AND horse_id=${horseId}`;
  }
  stage='read';
  const favorites=await sql`SELECT horse_id, followed_at FROM public.umapi_demo_favorites WHERE user_id=${id} ORDER BY horse_id`;
  return res.status(200).json({favorites:favorites.map(x=>x.horse_id),followedAt:Object.fromEntries(favorites.map(x=>[x.horse_id,x.followed_at]))});
 }catch(e){const code=typeof e?.code==='string'&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:'unknown';console.error('favorites failure',stage,code);return res.status(503).json({error:'unavailable',stage,code});}
};
