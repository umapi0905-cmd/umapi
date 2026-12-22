const gifts = Object.freeze({
  carrot: { name:'応援にんじん', price:300, max:10 },
  bunch: { name:'にんじんの束', price:1000, max:1 },
  basket: { name:'にんじんバスケット', price:3000, max:1 },
  bouquet: { name:'にんじんブーケ', price:10000, max:1 }
});
function amount(kind, quantity) {
  const gift = typeof kind === 'string' && Object.hasOwn(gifts,kind) && gifts[kind];
  return gift && Number.isInteger(quantity) && quantity >= 1 && quantity <= gift.max
    ? gift.price * quantity : null;
}
function inscription(body) {
  if (body.giftVersion === undefined) return {version:0,nick:'',message:''};
  const valid = (value,max) => typeof value === 'string' && value.length <= max &&
    !/[\u0000-\u001f\u007f]/u.test(value);
  if (body.giftVersion !== 5 || !valid(body.nick,12) || !valid(body.message,40)) return null;
  return {version:5,nick:body.nick.trim(),message:body.message.trim()};
}

// Only the account's completed orders count. Earlier purchases still count toward
// levels, without retroactively changing the rewards attached to them.
async function album(sql,id) {
  return sql`WITH paid AS (
    SELECT id,horse,amount,gift_kind,quantity,paid_at,thanks_sent_at,gift_version,gift_nick,gift_message,
      sum(amount) OVER by_horse AS total,
      count(*) OVER by_horse AS ordinal,
      count(*) FILTER (WHERE gift_version=5) OVER
        (PARTITION BY horse,gift_kind ORDER BY paid_at,id) AS issue
    FROM public.umapi_demo_support_orders
    WHERE user_id=${id} AND status='paid'
    WINDOW by_horse AS (PARTITION BY horse ORDER BY paid_at,id)
  )
  SELECT id::text,horse,gift_kind,amount,quantity,paid_at,gift_version,gift_nick,gift_message,
    to_char(paid_at AT TIME ZONE 'Asia/Tokyo','YYYY.MM.DD') AS day,
    thanks_sent_at IS NOT NULL AS delivered,total::text,ordinal::int,issue::int
  FROM paid ORDER BY paid_at,id`;
}
module.exports={gifts,amount,inscription,album};
