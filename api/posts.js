const { neon } = require('@neondatabase/serverless');
let schemaReady=null;
let cachedJwks=null,cachedJwksUrl='';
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
  const jwksUrl=base.href.replace(/\/$/,'')+'/.well-known/jwks.json';
  if(!cachedJwks||cachedJwksUrl!==jwksUrl){cachedJwks=createRemoteJWKSet(new URL(jwksUrl));cachedJwksUrl=jwksUrl;}
  const jwks=cachedJwks;
  let payload;
  try{({payload}=await jwtVerify(match[1],jwks,{issuer:base.origin,requiredClaims:['sub','exp'],algorithms:['EdDSA','RS256','ES256']}));}catch(e){console.warn('posts JWT verification failed',e.code||'unknown');return res.status(401).json({error:'auth',stage:'session'});}
  if(typeof payload.sub!=='string'||!payload.sub)return res.status(401).json({error:'auth'});
  const rows=await sql`SELECT id::text AS id FROM neon_auth."user" WHERE id::text=${payload.sub} AND "emailVerified"=true LIMIT 1`;
  if(!rows.length) return res.status(401).json({error:'auth',stage:'identity'});
  const id=rows[0].id;
  stage='table';
  if(!schemaReady){schemaReady=sql.transaction([  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_posts (id uuid PRIMARY KEY, user_id text NOT NULL, horse_id text NOT NULL CHECK(horse_id IN ('solaris','dorado','meisa')), body text NOT NULL, photo text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now())`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_post_reports (post_id uuid NOT NULL REFERENCES public.umapi_demo_posts(id) ON DELETE CASCADE, user_id text NOT NULL, created_at timestamptz DEFAULT now(), PRIMARY KEY(post_id,user_id))`,
  sql`ALTER TABLE public.umapi_demo_posts ALTER COLUMN horse_id DROP NOT NULL`,
  sql`ALTER TABLE public.umapi_demo_posts ADD COLUMN IF NOT EXISTS horse_ids text[]`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_post_reactions (post_id uuid NOT NULL REFERENCES public.umapi_demo_posts(id) ON DELETE CASCADE,user_id text NOT NULL,kind text NOT NULL CHECK(kind IN ('like','repost')),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(post_id,user_id,kind))`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_post_comments (id uuid PRIMARY KEY,post_id uuid NOT NULL REFERENCES public.umapi_demo_posts(id) ON DELETE CASCADE,user_id text NOT NULL,body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 500),created_at timestamptz NOT NULL DEFAULT now())`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_comments_post_idx ON public.umapi_demo_post_comments(post_id,created_at)`,
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_comment_reports (comment_id uuid NOT NULL REFERENCES public.umapi_demo_post_comments(id) ON DELETE CASCADE,user_id text NOT NULL,PRIMARY KEY(comment_id,user_id))`,
sql`INSERT INTO public.umapi_demo_posts(id,user_id,horse_id,body,photo) VALUES ('00000000-0000-4000-8000-000000000001','system:daily','solaris','',''),('00000000-0000-4000-8000-000000000002','system:daily','solaris','',''),('00000000-0000-4000-8000-000000000003','system:daily','solaris','',''),('00000000-0000-4000-8000-000000000004','system:daily','dorado','',''),('00000000-0000-4000-8000-000000000005','system:daily','dorado','',''),('00000000-0000-4000-8000-000000000006','system:daily','dorado','',''),('00000000-0000-4000-8000-000000000007','system:daily','dorado','',''),('00000000-0000-4000-8000-000000000008','system:daily','meisa','',''),('00000000-0000-4000-8000-000000000009','system:daily','meisa','',''),('00000000-0000-4000-8000-000000000010','system:daily','meisa','','') ON CONFLICT DO NOTHING`,
]).catch(e=>{schemaReady=null;throw e;});}await schemaReady;
  stage='write';
  let createdId=null;
  const compact=req.method==='GET'&&req.query?.compact==='1';
  const horse=req.method==='GET'?(req.query?.horse??null):null;
  if(horse!==null&&!['solaris','dorado','meisa'].includes(horse))return res.status(400).json({error:'horse'});
  if(req.method==='POST'){
   const b=req.body||{};
   if(b.action==='photos'){
    if(!Array.isArray(b.ids)||b.ids.length>8||b.ids.some(v=>typeof v!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)))return res.status(400).json({error:'input'});
    const photos=await sql`SELECT p.id::text AS id,p.photo FROM public.umapi_demo_posts p JOIN neon_auth."user" u ON u.id::text=p.user_id WHERE p.id IN (SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(b.ids)}::jsonb)) AND p.user_id<>'system:daily' AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id}) AND p.photo<>''`;
    return res.status(200).json({photos});
   }
   if(typeof b.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.id))return res.status(400).json({error:'input'});
   if(b.action==='delete')await sql`DELETE FROM public.umapi_demo_posts WHERE id=${b.id} AND user_id=${id}`;
   else if(b.action==='report')await sql`INSERT INTO public.umapi_demo_post_reports(post_id,user_id) SELECT id,${id} FROM public.umapi_demo_posts WHERE id=${b.id} AND user_id<>${id} ON CONFLICT DO NOTHING`;
   else if(['like','repost','comments','comment','deleteComment','reportComment'].includes(b.action)){
    const visible=await sql`SELECT id FROM public.umapi_demo_posts p WHERE p.id=${b.id} AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id})`;
    if(!visible.length)return res.status(404).json({error:'post'});
    if(['like','repost'].includes(b.action)){
     if(typeof b.active!=='boolean'||(b.action==='repost'&&b.id.startsWith('00000000-0000-4000-8000-')))return res.status(400).json({error:'input'});
     if(b.active)await sql`INSERT INTO public.umapi_demo_post_reactions(post_id,user_id,kind) VALUES(${b.id},${id},${b.action}) ON CONFLICT DO NOTHING`;
     else await sql`DELETE FROM public.umapi_demo_post_reactions WHERE post_id=${b.id} AND user_id=${id} AND kind=${b.action}`;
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
     const comments=await sql`SELECT c.id::text AS id,c.body,c.created_at,(count(*) OVER())::int AS total,(c.user_id=${id}) AS mine,COALESCE(u.name,'うまぴユーザー') AS author FROM public.umapi_demo_post_comments c JOIN neon_auth."user" u ON u.id::text=c.user_id WHERE c.post_id=${b.id} AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_comment_reports r WHERE r.comment_id=c.id AND r.user_id=${id}) ORDER BY c.created_at DESC,c.id DESC LIMIT 50`;
     const commentCount=comments[0]?.total??0;
     return res.status(200).json({comments:comments.reverse().map(({total,...comment})=>comment),commentCount});
    }
   }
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
  const postsQuery=sql`SELECT p.id::text AS id,p.horse_id,COALESCE(p.horse_ids,CASE WHEN p.horse_id IS NULL THEN ARRAY[]::text[] ELSE ARRAY[p.horse_id] END) AS horse_ids,p.body,CASE WHEN ${compact} THEN '' ELSE p.photo END AS photo,(p.photo<>'') AS has_photo,p.created_at,(p.user_id=${id}) AS mine,COALESCE(u.name,'うまぴユーザー') AS author,
  (SELECT count(*)::int FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.kind='like') AS likes,
  (SELECT count(*)::int FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.kind='repost') AS reposts,
  (SELECT count(*)::int FROM public.umapi_demo_post_comments c WHERE c.post_id=p.id AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_comment_reports cr WHERE cr.comment_id=c.id AND cr.user_id=${id})) AS comments,
  EXISTS(SELECT 1 FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.user_id=${id} AND r.kind='like') AS liked,
  EXISTS(SELECT 1 FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.user_id=${id} AND r.kind='repost') AS reposted,
  latest.author AS repost_author
  FROM public.umapi_demo_posts p LEFT JOIN LATERAL (SELECT r.created_at,COALESCE(ru.name,'うまぴユーザー') AS author FROM public.umapi_demo_post_reactions r JOIN neon_auth."user" ru ON ru.id::text=r.user_id WHERE r.post_id=p.id AND r.kind='repost' ORDER BY r.created_at DESC,r.user_id LIMIT 1) latest ON true JOIN neon_auth."user" u ON u.id::text=p.user_id WHERE p.user_id<>'system:daily' AND (${horse}::text IS NULL OR ${horse}::text=ANY(COALESCE(p.horse_ids,CASE WHEN p.horse_id IS NULL THEN ARRAY[]::text[] ELSE ARRAY[p.horse_id] END))) AND NOT EXISTS (SELECT 1 FROM public.umapi_demo_post_reports r WHERE r.post_id=p.id AND r.user_id=${id}) ORDER BY GREATEST(p.created_at,latest.created_at) DESC,p.id DESC LIMIT 8`;
  const dailyQuery=horse?Promise.resolve([]):sql`SELECT p.id::text AS id,(SELECT count(*)::int FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.kind='like') AS likes,EXISTS(SELECT 1 FROM public.umapi_demo_post_reactions r WHERE r.post_id=p.id AND r.user_id=${id} AND r.kind='like') AS liked,(SELECT count(*)::int FROM public.umapi_demo_post_comments c WHERE c.post_id=p.id AND NOT EXISTS(SELECT 1 FROM public.umapi_demo_comment_reports cr WHERE cr.comment_id=c.id AND cr.user_id=${id})) AS comments FROM public.umapi_demo_posts p WHERE p.user_id='system:daily'`;
  const [posts,daily]=await Promise.all([postsQuery,dailyQuery]);
  if(createdId){const saved=await sql`SELECT id FROM public.umapi_demo_posts WHERE id=${createdId} AND user_id=${id}`;if(!saved.length)return res.status(503).json({error:'unavailable',stage:'read'});}
  return res.status(200).json({posts,daily,createdId});
 }catch(e){console.error('posts failure',stage,e.code||'unknown');return res.status(503).json({error:'unavailable',stage,code:typeof e.code==='string'&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:undefined});}
};
