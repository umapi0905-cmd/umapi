export const horseMedia=p=>!!p&&(p.has_photo||p.has_video)&&[p.managed_horse,p.horse_id,...(p.horse_ids||[])].some(h=>['solaris','dorado','meisa'].includes(h));
// Rank only new cards. Already displayed posts keep their positions.
export function rankHome(posts, interests=[], seen=new Set(), pin, now=Date.now(), random=Math.random, limit=8, previous=[]){
 const prefs=new Map(interests.map(row=>[row.horse_id,row]));
 const pool=posts.map(post=>{
  const horses=(post.horse_ids||[post.horse_id]).filter(Boolean);
  const favorite=horses.some(h=>prefs.get(h)?.favorite);
  const interest=Math.max(0,...horses.map(h=>prefs.get(h)?.interest||0));
  const age=Math.max(0,now-(Date.parse(post.repost_at||post.created_at)||now))/86400000;
  const popularity=Math.log2(1+post.likes+post.comments+post.reposts)||0;
  const score=(post.id===pin?1000:0)+(favorite?52:0)+Math.min(20,interest*4)
   +(post.following?16:0)+Math.min(9,popularity*2)+random()*4
   -Math.min(90,Math.log2(1+age)*10)-(seen.has(post.id)?72:0);
  return {post,horses,score,favorite};
 });
 const selected=[];
 while(pool.length&&selected.length<limit){
  let best=0,max=-Infinity;
  for(const [i,item] of pool.entries()){
   const repeat=item.horses.some(h=>previous.includes(h));
   const explore=selected.length===3&&!item.favorite&&item.horses.length&&!seen.has(item.post.id);
   const value=item.score-(repeat?62:0)+(explore?55:0);
   if(value>max){best=i;max=value;}
  }
  const [winner]=pool.splice(best,1);
  selected.push(winner.post);
  previous=winner.horses;
 }
 return selected;
}

// The server cursor follows chronological order, independent of personalized display order.
export function homeQueue(first,pin,history={}){
 let initial=true;
 const previous=new Set(history.candidates||[]);
 const recent=history.leads||[];
 const known=new Set();
 const prefs=first.interests||[];
 let pending=null,remaining=[],next=null,last=[];
 // A horse page can change a reaction while a home page is buffered or in flight.
 const changes=new Map();
 function add(page){
  if(!Array.isArray(page.posts)||page.next&&typeof page.next!=='string')throw Error('home page');
  if(page.next&&page.next===next)throw Error('stalled cursor');
  for(const p of page.posts){
   if(!p?.id||known.has(p.id))continue;
   known.add(p.id);remaining.push(Object.assign(p,changes.get(p.id)));
  }
  next=page.next||null;
 }
 add(first);
 return {
  get more(){return remaining.length>0||!!next;},
  get buffered(){return remaining.length;},
  patchReaction(id,patch){
   const card=remaining.find(p=>p.id===id);
   if(card)Object.assign(card,patch);
   else if(!known.has(id))changes.set(id,{...changes.get(id),...patch});
  },
  fetch(read){
   if(pending)return pending;
   if(!next)return Promise.resolve();
   pending=read(next).then(add).finally(()=>{pending=null;});
   return pending;
  },
  take(seen){
   // Rank inside the eligible group so a text post cannot take the cover slot.
   let pool=remaining.filter(horseMedia);
   if(initial&&pool.length){
    const fresh=previous.size?pool.filter(p=>!previous.has(p.id)):[];
    if(fresh.length)pool=fresh;
    const unseen=pool.filter(p=>!recent.includes(p.id));
    if(unseen.length)pool=unseen;
    else if(pool.length>1){
     const oldest=Math.max(...pool.map(p=>recent.indexOf(p.id)));
     pool=pool.filter(p=>recent.indexOf(p.id)===oldest);
    }
   }
   const lead=rankHome(pool,prefs,seen,pin,Date.now(),Math.random,1,last)[0];
   const cards=rankHome(remaining,prefs,seen,lead?.id||pin,Date.now(),Math.random,4,last);
   if(initial&&pin&&lead&&lead.id!==pin){
    const saved=remaining.find(p=>p.id===pin);
    if(saved)cards.splice(1,cards.length-1,saved,...cards.slice(1).filter(p=>p!==saved).slice(0,2));
   }
   initial=false;
   pin=undefined;
   const picked=new Set(cards.map(p=>p.id));
   remaining=remaining.filter(p=>!picked.has(p.id));
   const tail=cards.at(-1);
   if(tail)last=(tail.horse_ids||[tail.horse_id]).filter(Boolean);
   return cards;
  }
 };
}

// Only the same member's immediately preceding page is considered. Fresh metadata
// determines visibility and order. Never carry forward reactions, text or errors.
export function reuseHomePhotos(posts,previous){
 if(!Array.isArray(previous))return;
 const loaded=new Map(previous.filter(p=>p.photo&&!p.photoError).map(p=>[p.id,p]));
 for(const p of posts){
  const old=loaded.get(p.id);
  if(!old||!p.has_photo||p.photo||!p.created_at||p.created_at!==old.created_at||
     p.author_id!==old.author_id||p.edited_at!==old.edited_at||p.photo_count!==old.photo_count||
     p.photo_count!==1+(old.extra_photos?.length||0))continue;
  p.photo=old.photo;
  p.extra_photos=old.extra_photos;
 }
}
