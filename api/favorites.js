const { neon } = require('@neondatabase/serverless');
const allowed = new Set(['solaris','dorado','meisa']);
module.exports = async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(!['GET','POST'].includes(req.method)) return res.status(405).json({error:'method'});
 const match=/^Bearer ([A-Za-z0-9._~+\/=-]{16,512})$/.exec(req.headers.authorization||'');
 if(!match) return res.status(401).json({error:'auth'});
 let stage='database';
 try{
  const sql=neon(process.env.DATABASE_URL);
  stage='session';
  const rows=await sql`SELECT u.id::text AS id FROM neon_auth.session s JOIN neon_auth."user" u ON u.id=s."userId" WHERE s.token=${match[1]} AND s."expiresAt">now() AND u."emailVerified"=true LIMIT 1`;
  if(!rows.length) return res.status(401).json({error:'auth'});
  const id=rows[0].id;
  stage='table';
  await sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_favorites (user_id text NOT NULL, horse_id text NOT NULL CHECK (horse_id IN ('solaris','dorado','meisa')), PRIMARY KEY(user_id,horse_id))`;
  stage='write';
  if(req.method==='POST'){
   const {horseId,saved}=req.body||{};
   if(!allowed.has(horseId)||typeof saved!=='boolean')return res.status(400).json({error:'input'});
   if(saved) await sql`INSERT INTO public.umapi_demo_favorites(user_id,horse_id) VALUES (${id},${horseId}) ON CONFLICT DO NOTHING`;
   else await sql`DELETE FROM public.umapi_demo_favorites WHERE user_id=${id} AND horse_id=${horseId}`;
  }
  stage='read';
  const favorites=await sql`SELECT horse_id FROM public.umapi_demo_favorites WHERE user_id=${id} ORDER BY horse_id`;
  return res.status(200).json({favorites:favorites.map(x=>x.horse_id)});
 }catch(e){const code=typeof e?.code==='string'&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:'unknown';console.error('favorites failure',stage,code);return res.status(503).json({error:'unavailable',stage,code});}
};
