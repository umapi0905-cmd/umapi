// Rank once per refresh. Only the eight selected posts will request media.
export function rankHome(posts, interests=[], seen=new Set(), pin, now=Date.now(), random=Math.random){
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
 let previous=[];
 while(pool.length&&selected.length<8){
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
