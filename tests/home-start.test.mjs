import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {homeQueue} from '../home-feed.mjs';

test('startup checks current access and includes only the ranked first photo',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const sql=(strings,...args)=>db.query(strings.reduce((s,p,i)=>s+(i?'$'+i:'')+p,''),args).then(r=>r.rows);
 let migrations=0;
 sql.transaction=queries=>{
  assert.ok([...queries].every(Boolean));
  migrations++;
  return Promise.all(queries);
 };
 await db.exec(`CREATE SCHEMA neon_auth;
 CREATE TABLE neon_auth."user"(id text,name text,email text,"emailVerified" boolean);
 INSERT INTO neon_auth."user" VALUES ('viewer','viewer','viewer@example.test',true);
 CREATE TABLE umapi_demo_favorites(user_id text,horse_id text);`);
 const url=new URL('../api/posts.js',import.meta.url),localRequire=createRequire(url);
 const source=readFileSync(url,'utf8').replace("await import('jose')","identity");
 const identity={createRemoteJWKSet:()=>null,jwtVerify:async()=>({payload:{sub:'viewer'}})};
 const env={VERCEL_GIT_COMMIT_REF:'demo',VERCEL_ENV:'preview',NEON_AUTH_URL:'https://auth.example.test'};
 const previous=process.env;
 process.env={...env};
 t.after(()=>{process.env=previous;});
 function coldStart(){
  const mod={};
  new Function('module','require','identity','process','fetch',source)(
   mod,key=>key==='@neondatabase/serverless'?{neon:()=>sql}:localRequire(key),identity,{env},()=>{throw Error('network disabled')});
  return mod.exports;
 }
 let handler=coldStart();
 async function open(cover={},expected=200){
  const res={setHeader(){},status(n){this.code=n;return this},json(data){this.data=data}};
  const body={action:'legalStatus',bootstrap:true,includeHome:true,cover};
  await handler({method:'POST',headers:{authorization:'Bearer a.b.c'},query:{},body},res);
  assert.equal(res.code,expected);
  return res.data;
 }
 const {version,invited,feed}=await open();
 assert.equal(invited,false);
 assert.equal(feed,undefined);
 await db.exec(`INSERT INTO umapi_demo_monitor_access(email,cohort) VALUES('viewer@example.test','development');`);
 assert.equal((await open()).accepted,false);
 await sql`INSERT INTO umapi_demo_legal_acceptances(user_id,version) VALUES('viewer',${version})`;
 const incomplete=await open();
 assert.equal(incomplete.complete,false);
 assert.equal(incomplete.feed,undefined);
 await db.exec(`INSERT INTO umapi_demo_audience_profiles(user_id,birth_date) VALUES ('viewer','2000-01-01');
 INSERT INTO umapi_demo_favorites VALUES ('viewer','dorado');`);
 const a=randomUUID(),b=randomUUID(),hidden=randomUUID();
 await sql`INSERT INTO umapi_demo_posts(id,user_id,horse_id,body,photo) VALUES
  (${a},'viewer','dorado','','first'),(${b},'viewer','solaris','','second'),(${hidden},'viewer','dorado','','hidden')`;
 await sql`INSERT INTO umapi_demo_post_reports(post_id,user_id) VALUES(${hidden},'viewer')`;
 handler=coldStart();
 const first=(await open({id:hidden})).feed;
 assert.equal(migrations,1);
 assert.equal(first.coverId,a);
 assert.equal(first.posts.length,2);
 assert.deepEqual(first.posts.filter(p=>p.photo).map(p=>p.photo),['first']);
 const history={leads:[a],candidates:[a,b]};
 const next=(await open(history)).feed;
 assert.equal(next.coverId,b);
 assert.equal(homeQueue(next,next.coverId,history).take(new Set())[0].photo,'second');
 const legacy=(await open(null)).feed;
 assert.ok(legacy.posts.every(p=>p.photo===''));
 await db.exec("UPDATE umapi_demo_monitor_access SET active=false");
 assert.equal((await open()).feed,undefined);
 await db.exec('UPDATE neon_auth."user" SET "emailVerified"=false');
 assert.equal((await open({},401)).feed,undefined);
});
