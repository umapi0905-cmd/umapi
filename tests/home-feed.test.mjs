import test from 'node:test';
import assert from 'node:assert/strict';
import {rankHome} from '../home-feed.mjs';

const now=Date.parse('2026-12-21T00:00:00Z');
const make=(id,horse_id,extra={})=>({id,horse_id,created_at:new Date(now).toISOString(),likes:0,comments:0,reposts:0,...extra});
const prefs=[{horse_id:'solaris',favorite:true,interest:0},{horse_id:'dorado',favorite:false,interest:5}];
const rank=(posts,seen=[],pin)=>rankHome(posts,prefs,new Set(seen),pin,now,()=>0).map(p=>p.id);

test('favorite from outside the latest eight and unseen posts have priority',()=>{
 const posts=Array.from({length:10},(_,i)=>make(i,'meisa'));
 posts.push(make(10,null,{horse_ids:['solaris','dorado']}));
 const ids=rank(posts);
 assert.equal(ids[0],10);
 assert.equal(new Set(ids).size,8);
 assert.notEqual(rank(posts,[10])[0],10);
 assert.equal(rank(posts,[10],7)[0],7);
 assert.equal(posts[0].id,0);
});
test('interest, followed author, recent repost and popularity influence ranking',()=>{
 assert.equal(rank([make(1,'meisa'),make(2,'dorado')])[0],2);
 assert.equal(rank([make(1,null),make(2,null,{following:true})])[0],2);
 assert.equal(rank([make(1,null),make(2,null,{comments:4})])[0],2);
 assert.equal(rank([make(1,null,{created_at:'2025-01-01'}),make(2,null,{created_at:'2024-01-01',repost_at:new Date(now).toISOString()})])[0],2);
});
test('alternate horses when possible and handle cold starts',()=>{
 const posts=[make(1,'solaris'),make(2,'solaris'),make(3,'meisa')];
 assert.deepEqual(rank(posts),[1,3,2]);
 assert.deepEqual(rankHome([]),[]);
 assert.equal(rankHome([make(1,null)]).length,1);
});

test('keep the feed in groups of four across pages and skip a duplicate repost',async()=>{
 const {homeQueue}=await import('../home-feed.mjs');
 const posts=Array.from({length:42},(_,i)=>make(i+1,i===34?'solaris':'meisa'));
 const q=homeQueue({posts:posts.slice(0,36),interests:prefs,next:'next'});
 const shown=q.take(new Set());
 assert.equal(shown[0].id,35);
 assert.equal(shown.length,4);
 while(q.buffered)shown.push(...q.take());
 assert.equal(shown.length,36);
 assert(q.more);
 let requests=0;
 const read=async cursor=>{requests++;assert.equal(cursor,'next');return {posts:posts.slice(35),next:null};};
 await Promise.all([q.fetch(read),q.fetch(read)]);
 assert.equal(requests,1);
 shown.push(...q.take(),...q.take());
 assert.equal(shown.length,42);
 assert.equal(new Set(shown.map(p=>p.id)).size,42);
 assert.equal(q.more,false);
 assert.deepEqual(q.take(),[]);
});
test('retry a failed page without changing the cursor or discarding pending cards',async()=>{
 const {homeQueue}=await import('../home-feed.mjs');
 const q=homeQueue({posts:[make('a','dorado')],next:'cursor'});
 await assert.rejects(q.fetch(async()=>{throw Error('network');}));
 assert.equal(q.buffered,1);
 await assert.rejects(q.fetch(async()=>({posts:[],next:'cursor'})));
 await q.fetch(async cursor=>{assert.equal(cursor,'cursor');return {posts:[make('b','meisa')]};});
 assert.deepEqual(q.take().map(p=>p.id).sort(),['a','b']);
 assert(!q.more);
});

test('lead with tagged media even when a favorite text post or an untagged photo ranks high',async()=>{
 const {homeQueue}=await import('../home-feed.mjs');
 const posts=[make('text','solaris'),make('untagged',null,{has_photo:true}),make('video','meisa',{has_video:true})];
 assert.deepEqual(homeQueue({posts,interests:prefs},'text').take().slice(0,2).map(p=>p.id),['video','text']);
});
test('rotate covers, prioritize arrivals and never invent a post',async()=>{
 const {homeQueue}=await import('../home-feed.mjs');
 const posts=['a','b','c'].map(id=>make(id,'dorado',{has_photo:true}));
 const first=history=>homeQueue({posts},undefined,history).take()[0].id;
 assert.equal(first({leads:['b','a'],candidates:['a','b','c']}),'c');
 assert.equal(first({leads:['a','c','b'],candidates:['a','b','c']}),'b');
 assert.equal(first({leads:['a'],candidates:['a','c']}),'b');
 assert.equal(homeQueue({posts:[]}).take().length,0);
});

import {reuseHomePhotos} from '../home-feed.mjs';
test('refresh reuses only complete unchanged photos on the new authorized page',()=>{
 const item=make('a','solaris',{has_photo:true,photo_count:2,author_id:'user',edited_at:null});
 const old={...item,photo:'one',extra_photos:['two'],likes:10};
 const page=[{...item,likes:12}];
 reuseHomePhotos(page,[old,{...old,id:'removed'}]);
 assert.deepEqual(page,[{...old,likes:12}]);
 for(const diff of [{edited_at:'later'},{created_at:'later'},{photo_count:1},{has_photo:false},{id:'new'},{author_id:'other'}]){
  const fresh={...item,...diff};
  reuseHomePhotos([fresh],[old]);
  assert.equal(fresh.photo,undefined);
 }
 for(const diff of [{photoError:true},{extra_photos:[]}]){
  const fresh={...item};
  reuseHomePhotos([fresh],[{...old,...diff}]);
  assert.equal(fresh.photo,undefined);
 }
});

test('horse page changes survive buffered and in-flight home cards',async()=>{
 const {homeQueue}=await import('../home-feed.mjs');
 const cards=Array.from({length:8},(_,i)=>make(String(i),'solaris'));
 const q=homeQueue({posts:cards,next:'cursor'});
 const first=q.take();
 const buffered=cards.find(p=>!first.includes(p));
 q.patchReaction(buffered.id,{reposted:true,reposts:1});
 assert.equal(q.take().find(p=>p.id===buffered.id).reposted,true);
 let finish;
 const reading=q.fetch(()=>new Promise(resolve=>{finish=resolve;}));
 q.patchReaction('later',{reposted:true,reposts:1});
 q.patchReaction('later',{liked:true,likes:1});
 q.patchReaction('later',{reposted:false,reposts:0});
 finish({posts:[make('later','dorado',{reposted:true,reposts:1})]});
 await reading;
 const [later]=q.take();
 assert.deepEqual([later.reposted,later.reposts,later.liked,later.likes],[false,0,true,1]);
 assert.equal(q.more,false);
});
