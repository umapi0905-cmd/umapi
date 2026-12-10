const { neon } = require('@neondatabase/serverless');
const {monitorAccess}=require('../lib/monitor-access.cjs');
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
  try{({payload}=await jwtVerify(match[1],jwks,{issuer:base.origin,requiredClaims:['sub','exp'],algorithms:['EdDSA','RS256','ES256']}));}catch(e){console.warn('profile JWT verification failed',e.code||'unknown');return res.status(401).json({error:'auth',stage:'session'});}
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
  await sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_profiles (user_id text PRIMARY KEY, bio text NOT NULL DEFAULT '', photo text NOT NULL DEFAULT '')`;
  if(req.method==='POST'){
   const {bio,photo}=req.body||{};
   if(typeof bio!=='string'||bio.length>150||typeof photo!=='string'||photo.length>180000|| (photo&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)))return res.status(400).json({error:'input'});
   if(photo){const bytes=Buffer.from(photo.split(',')[1],'base64');if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return res.status(400).json({error:'image'});}
   await sql`INSERT INTO public.umapi_demo_profiles(user_id,bio,photo) VALUES (${id},${bio.trim()},${photo}) ON CONFLICT(user_id) DO UPDATE SET bio=EXCLUDED.bio,photo=EXCLUDED.photo`;
  }
  const profiles=await sql`SELECT bio,photo FROM public.umapi_demo_profiles WHERE user_id=${id}`;
  return res.status(200).json({profile:profiles[0]||{bio:'',photo:''}});
 }catch(e){console.error('profile failure',stage,e.code||'unknown');return res.status(503).json({error:'unavailable'});}
};
