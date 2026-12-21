import test from 'node:test';
import assert from 'node:assert/strict';
import {horses,questions,recommend,matchingMedia} from '../horse-match.mjs';

test('Any two matching answers beat one, for each of the three profiles',()=>{
 for(const {id} of horses){
  const other=horses.find(h=>h.id!==id).id;
  for(const q of questions){
   const picks={nature:id,face:id,coat:id,[q.key]:other};
   const results=recommend(picks);
   assert.equal(results[0].id,id);
   assert.equal(results[0].matches.length,2);
   assert.equal(results[1].id,other);
   assert.equal(new Set(results.map(h=>h.id)).size,horses.length);
  }
 }
});
test('Each preference works independently. Ties prefer the chosen portrait',()=>{
 for(const {key,label} of questions)for(const {id} of horses){
  const [first]=recommend({[key]:id});
  assert.equal(first.id,id);assert.deepEqual(first.matches,[label]);
 }
 assert.equal(recommend({nature:'meisa',face:'dorado',coat:'solaris'})[0].id,'dorado');
 assert.ok(recommend({face:'',nature:'',coat:''}).every(row=>row.matches.length===0));
});
test('Recommendations show only linked posts and active reels for this horse',()=>{
 const id='77777777-3333-4222-8333-111111111111';
 const video={id,managed_horse:'dorado',reel_at:'2026-12-21',has_video:true};
 const post={id,horse_ids:['meisa','dorado']};
 const media=matchingMedia('dorado',[video,{...video,reel_at:null},{...video,managed_horse:'solaris'}],[post,{id,horse_id:'meisa'}]);
 assert.deepEqual(media,{reels:[video],posts:[post]});
});

test('Prefer visual posts without modifying the original feed',()=>{
 const text={id:'77777777-3333-4222-8333-111111111111',horse_id:'solaris'};
 const photo={...text,id:'77777777-3333-4222-8333-111111111112',has_photo:true};
 const rows=[text,photo];
 assert.deepEqual(matchingMedia('solaris',[],rows).posts,[photo,text]);
 assert.deepEqual(rows,[text,photo]);
});
