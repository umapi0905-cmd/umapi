// The caller supplies the verified account ID, never a sender from the request.
function schema(sql){
 return [
  sql`CREATE TABLE IF NOT EXISTS public.umapi_demo_messages (
   id bigserial PRIMARY KEY, sender_id text NOT NULL, recipient_id text NOT NULL,
   nonce uuid NOT NULL, body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 500),
   created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz,
   CHECK(sender_id<>recipient_id), UNIQUE(sender_id,nonce))`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_messages_pair_idx ON public.umapi_demo_messages(sender_id,recipient_id,id DESC)`,
  sql`CREATE INDEX IF NOT EXISTS umapi_demo_messages_unread_idx ON public.umapi_demo_messages(recipient_id,sender_id) WHERE read_at IS NULL`
 ];
}
const validId=x=>typeof x==='string'&&/^[1-9][0-9]{0,18}$/.test(x)&&BigInt(x)<=9223372036854775807n;
const actions=new Set(['dmList','dmThread','dmSend','dmRead']);
async function handle(sql,id,b,res){
 const error=(code,reason)=>res.status(code).json({error:reason});
 const ok=value=>res.status(200).json(value);
 if(b.viewer!==id)return error(403,'dm_account');
 if(b.action==='dmList'){
  const peers=await sql`SELECT u.id::text AS id,COALESCE(u.name,'うまぴユーザー') AS name,
   recent.body AS preview,recent.created_at,recent.sender_id=${id} AS mine,
   (SELECT count(*)::int FROM public.umapi_demo_messages m WHERE m.recipient_id=${id} AND m.sender_id=f.followed_id AND m.read_at IS NULL) AS unread
   FROM public.umapi_demo_user_follows f
   JOIN public.umapi_demo_user_follows r ON r.follower_id=f.followed_id AND r.followed_id=f.follower_id
   JOIN neon_auth."user" u ON u.id::text=f.followed_id AND u."emailVerified"=true
   LEFT JOIN LATERAL (
    SELECT m.body,m.created_at,m.sender_id,m.id FROM public.umapi_demo_messages m
    WHERE (m.sender_id=${id} AND m.recipient_id=f.followed_id) OR (m.recipient_id=${id} AND m.sender_id=f.followed_id)
    ORDER BY m.id DESC LIMIT 1
   ) recent ON true
   WHERE f.follower_id=${id} ORDER BY recent.id DESC NULLS LAST,u.name,u.id`;
  return ok({peers});
 }
 const peer=b.peer;
 if(typeof peer!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(peer)||peer===id)return error(400,'dm_peer');
 // Check both directions in the statement that actually reads/writes the messages.
 if(b.action==='dmThread'){
  if(b.before!==undefined&&!validId(b.before))return error(400,'dm_cursor');
  const rows=await sql`SELECT COALESCE(u.name,'うまぴユーザー') AS name,m.id::text AS id,
   m.body,m.created_at,m.sender_id=${id} AS mine,(m.recipient_id=${id} AND m.read_at IS NULL) AS unread
   FROM public.umapi_demo_user_follows f
   JOIN public.umapi_demo_user_follows r ON r.follower_id=f.followed_id AND r.followed_id=f.follower_id
   JOIN neon_auth."user" u ON u.id::text=f.followed_id AND u."emailVerified"=true
   LEFT JOIN LATERAL (
    SELECT * FROM public.umapi_demo_messages t WHERE
     ((t.sender_id=${id} AND t.recipient_id=f.followed_id) OR (t.recipient_id=${id} AND t.sender_id=f.followed_id))
     AND (${b.before??null}::bigint IS NULL OR t.id<${b.before??null}::bigint)
    ORDER BY t.id DESC LIMIT 41
   ) m ON true
   WHERE f.follower_id=${id} AND f.followed_id=${peer} ORDER BY m.id DESC`;
  if(!rows.length)return error(403,'dm_mutual');
  const messages=rows.slice(0,40).filter(row=>row.id).reverse().map(({name,...item})=>item);
  return ok({name:rows[0].name,messages,more:rows.length>40});
 }
 if(b.action==='dmRead'){
  if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>40||!b.ids.every(validId))return error(400,'dm_ids');
  const rows=await sql`UPDATE public.umapi_demo_messages m SET read_at=now()
   FROM public.umapi_demo_user_follows f JOIN public.umapi_demo_user_follows r
    ON r.follower_id=f.followed_id AND r.followed_id=f.follower_id
   JOIN neon_auth."user" u ON u.id::text=f.followed_id AND u."emailVerified"=true
   WHERE f.follower_id=${id} AND f.followed_id=${peer}
    AND m.sender_id=f.followed_id AND m.recipient_id=f.follower_id AND m.read_at IS NULL
    AND m.id IN (SELECT jsonb_array_elements_text(${JSON.stringify(b.ids)}::jsonb)::bigint) RETURNING m.id`;
  return ok({marked:rows.length});
 }
 if(b.action!=='dmSend')return error(400,'dm_action');
 const body=typeof b.text==='string'?b.text.trim():'';
 if(!body||body.length>1000||Array.from(body).length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(body)||
    typeof b.nonce!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(b.nonce))return error(400,'dm_input');
 const [result]=await sql`WITH mutual AS (
   SELECT f.followed_id FROM public.umapi_demo_user_follows f
   JOIN public.umapi_demo_user_follows r ON r.follower_id=f.followed_id AND r.followed_id=f.follower_id
   JOIN neon_auth."user" u ON u.id::text=f.followed_id AND u."emailVerified"=true
   WHERE f.follower_id=${id} AND f.followed_id=${peer} FOR SHARE OF f,r
  ), prior AS (
   SELECT id,recipient_id,body FROM public.umapi_demo_messages WHERE sender_id=${id} AND nonce=${b.nonce}
  ), saved AS (
   INSERT INTO public.umapi_demo_messages (sender_id,recipient_id,nonce,body)
   SELECT ${id},followed_id,${b.nonce},${body} FROM mutual
   WHERE NOT EXISTS(SELECT 1 FROM prior) AND
    (SELECT count(*) FROM public.umapi_demo_messages WHERE sender_id=${id} AND created_at>now()-interval '1 minute')<30
   ON CONFLICT(sender_id,nonce) DO NOTHING RETURNING id
  )
  SELECT EXISTS(SELECT 1 FROM mutual) AS allowed,
   EXISTS(SELECT 1 FROM prior WHERE recipient_id<>${peer} OR body<>${body}) AS conflict,
   COALESCE((SELECT id FROM saved),(SELECT id FROM prior))::text AS id`;
 if(!result.allowed)return error(403,'dm_mutual');
 if(result.conflict)return error(409,'dm_nonce');
 if(!result.id)return error(429,'dm_limit');
 return ok({sent:true,id:result.id});
}
module.exports={schema,actions,handle};
