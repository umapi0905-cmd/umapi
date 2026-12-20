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
