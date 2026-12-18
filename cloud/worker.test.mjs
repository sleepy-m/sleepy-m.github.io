import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{splitPost,validateDraft,images} from './worker.mjs';
const origin='https://sleepym-blog-studio.2036681827.workers.dev';
function database(){const db=new DatabaseSync(':memory:');return {prepare(sql){let values=[];return {bind(...v){values=v;return this;},async first(){return db.prepare(sql).get(...values)||null;},async all(){return {results:db.prepare(sql).all(...values)};},async run(){return {meta:db.prepare(sql).run(...values)};}};},async batch(statements){return Promise.all(statements.map(s=>s.run()));},close(){db.close();}};}
function context(){return {waitUntil(p){p.catch(()=>{});}};}
test('static proxy uses workerd-compatible manual redirects and fails closed on redirects',async()=>{
 const realFetch=globalThis.fetch;
 try {
  globalThis.fetch=async(url,options)=>{assert.equal(options.redirect,'manual');assert.equal(url,'https://sleepy-m.github.io/studio/');return new Response('<html>studio</html>',{headers:{'Content-Type':'text/html','Set-Cookie':'untrusted=1'}});};
  const response=await worker.fetch(new Request(origin+'/studio/'),{},context());
  assert.equal(response.status,200);assert.equal(response.headers.get('Set-Cookie'),null);assert.equal(response.headers.get('X-Frame-Options'),'DENY');
  globalThis.fetch=async()=>new Response(null,{status:302,headers:{Location:'https://example.com/'}});
  assert.equal((await worker.fetch(new Request(origin+'/studio/'),{},context())).status,502);
 }finally{globalThis.fetch=realFetch;}
});
test('YAML metadata and formula source survive parsing',()=>{const d=splitPost('---\ntitle: 你好\ndate: 2026-10-14\ncustom: keep\npublished: false\n---\n\n$E=mc^2$');assert.equal(d.metadata.custom,'keep');assert.equal(d.metadata.date,'2026-10-14');assert.equal(d.body,'$E=mc^2$');assert.throws(()=>splitPost('no front matter'));});
test('draft validation blocks path traversal and oversized bodies',()=>{const d={id:crypto.randomUUID(),title:'test',body:'text'};assert.equal(validateDraft(d).title,'test');assert.throws(()=>validateDraft({...d,path:'_config.yml',baseSha:'a'.repeat(40)}));assert.throws(()=>validateDraft({...d,path:'source/_posts/../bad.md',baseSha:'a'.repeat(40)}));assert.throws(()=>validateDraft({...d,body:'a'.repeat(1600000)}));assert.throws(()=>validateDraft({...d,tags:['x'.repeat(81)]}));});
test('inline images become fixed upload paths and reject disguised HTML',async()=>{const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jr2sAAAAASUVORK5CYII=';const result=await images('![图](data:image/png;base64,'+png+')');assert.match(result.body,/\/uploads\/[\da-f-]+\.png/);assert.equal(result.blobs.length,1);await assert.rejects(images('![图](data:image/png;base64,PGh0bWw+PC9odG1sPg==)'));});
test('unconfigured Worker fails closed',async()=>{const r=await worker.fetch(new Request(origin+'/api/drafts'),{},context());assert.equal(r.status,503);const health=await worker.fetch(new Request(origin+'/api/health'),{},context());assert.equal((await health.json()).configured,false);});
test('OAuth, owner check, CSRF and optimistic draft revisions',async()=>{
 const DB=database(),env={DB,GITHUB_CLIENT_SECRET:'FAKE-TEST-SECRET-never-a-real-credential'};
 const realFetch=globalThis.fetch;let loginUser=142882860,gitMock=false,gitFailure=false;const gitWrites=[];
 globalThis.fetch=async(url,options)=>{
  if(String(url).includes('/login/oauth/access_token')){const body=JSON.parse(options.body);assert.equal(body.repository_id,'1416752098');assert.equal(body.code_verifier.length,43);return Response.json({access_token:'FAKE-USER-TOKEN',expires_in:28800});}
  if(String(url)==='https://api.github.com/user')return Response.json({id:loginUser,login:'sleepy-m'});
  if(String(url).includes('/user/installations/'))return Response.json({repositories:[{id:1416752098}]});
  if(gitMock&&String(url).startsWith('https://api.github.com/repos/sleepy-m/sleepy-m.github.io/git/')){
   if(gitFailure)return new Response('{}',{status:500});
   const path=new URL(url).pathname,body=options.body?JSON.parse(options.body):null;
   if(options.method!=='GET')gitWrites.push({path,body});
   if(path.endsWith('/ref/heads/main'))return Response.json({object:{sha:'a'.repeat(40)}});
   if(path.endsWith('/commits/'+'a'.repeat(40)))return Response.json({tree:{sha:'b'.repeat(40)}});
   if(path.endsWith('/trees/'+'b'.repeat(40)))return Response.json({tree:[],truncated:false});
   if(path.endsWith('/blobs'))return Response.json({sha:'c'.repeat(40)});
   if(path.endsWith('/trees'))return Response.json({sha:'d'.repeat(40)});
   if(path.endsWith('/commits'))return Response.json({sha:'e'.repeat(40)});
   if(path.endsWith('/refs/heads/main')){assert.equal(body.force,false);return Response.json({object:{sha:body.sha}});}
  }
  throw Error('Unexpected external call in test: '+url);
 };
 try{
  assert.equal((await worker.fetch(new Request(origin+'/api/drafts'),env,context())).status,401);
  const login=await worker.fetch(new Request(origin+'/auth/login'),env,context());const authURL=new URL(login.headers.get('Location'));assert.equal(authURL.searchParams.get('code_challenge_method'),'S256');const state=authURL.searchParams.get('state');const oauthCookie=login.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await worker.fetch(new Request(origin+'/auth/callback?state='+state+'&code=fake'),env,context())).status,403);
  const callback=await worker.fetch(new Request(origin+'/auth/callback?state='+state+'&code=fake',{headers:{Cookie:oauthCookie}}),env,context());assert.equal(callback.status,302);const sessionCookie=callback.headers.getSetCookie().find(v=>v.startsWith('__Host-blog-session=')).split(';')[0];assert.match(callback.headers.getSetCookie().join(' '),/HttpOnly/);
  assert.equal((await worker.fetch(new Request(origin+'/auth/callback?state='+state+'&code=fake',{headers:{Cookie:oauthCookie}}),env,context())).status,403,'OAuth state cannot be replayed');
  const me=await (await worker.fetch(new Request(origin+'/api/me',{headers:{Cookie:sessionCookie}}),env,context())).json();assert.equal(me.login,'sleepy-m');assert.equal(me.token,undefined);
  const id=crypto.randomUUID(),draft={id,title:'私有草稿',body:'$x^2$'};
  const request=(body,extra={})=>new Request(origin+'/api/drafts',{method:'PUT',headers:{Cookie:sessionCookie,'Content-Type':'application/json',Origin:origin,'X-CSRF-Token':me.csrf,...extra},body:JSON.stringify(body)});
  assert.equal((await worker.fetch(request({draft,revision:0},{Origin:'https://evil.invalid'}),env,context())).status,403);
  const saved=await worker.fetch(request({draft,revision:0}),env,context());assert.equal(saved.status,200);assert.equal((await saved.json()).revision,1);
  assert.equal((await worker.fetch(request({draft:{...draft,body:'overwrite'},revision:0}),env,context())).status,409);
  assert.equal((await worker.fetch(request({draft:{...draft,body:'new'},revision:1}),env,context())).status,200);
  const read=async path=>(await worker.fetch(new Request(origin+path,{headers:{Cookie:sessionCookie}}),env,context())).json();
  const history=await read('/api/history?id='+id);
  assert.equal(history.length,1);
  assert.equal(history[0].payload.body,draft.body);
  assert.equal(history[0].revision,1);
  const star=(enabled,token)=>worker.fetch(new Request(origin+'/api/stars',{method:'PUT',headers:{
    Cookie:sessionCookie,Origin:origin,'X-CSRF-Token':token,'Content-Type':'application/json'
  },body:JSON.stringify({id,enabled})}),env,context());
  assert.equal((await star(true,'wrong')).status,403);
  assert.equal((await star(true,me.csrf)).status,200);
  assert.deepEqual((await read('/api/stars')).stars,[id]);
  assert.deepEqual((await (await star(false,me.csrf)).json()).stars,[]);
  const list=await (await worker.fetch(new Request(origin+'/api/drafts',{headers:{Cookie:sessionCookie}}),env,context())).json();assert.equal(list[0].body,'new');assert.equal(list[0].revision,2);
  gitMock=true;const publishRequest=revision=>new Request(origin+'/api/publish',{method:'POST',headers:{Cookie:sessionCookie,'Content-Type':'application/json',Origin:origin,'X-CSRF-Token':me.csrf},body:JSON.stringify({id,revision})});
  const published=await worker.fetch(publishRequest(2),env,context());assert.equal(published.status,200);const publication=await published.json();assert.equal(publication.revision,3);assert.equal(publication.commit,'e'.repeat(40));assert.match(publication.path,/^source\/_posts\/[a-f0-9-]+\.md$/);assert.equal(gitWrites.filter(w=>w.path.endsWith('/refs/heads/main')).length,1);assert.match(gitWrites.find(w=>w.path.endsWith('/blobs')).body.content,/published: true/);
  assert.equal((await worker.fetch(publishRequest(2),env,context())).status,409,'stale publish cannot run twice');
  gitFailure=true;assert.equal((await worker.fetch(publishRequest(3),env,context())).status,502);const afterFailure=await (await worker.fetch(new Request(origin+'/api/drafts',{headers:{Cookie:sessionCookie}}),env,context())).json();assert.equal(afterFailure[0].publishing,false,'failed publish releases draft lock');assert.equal(afterFailure[0].body,'new');gitFailure=false;
  loginUser=1;assert.equal((await worker.fetch(new Request(origin+'/api/drafts',{headers:{Cookie:sessionCookie}}),env,context())).status,403);loginUser=142882860;
  assert.equal((await worker.fetch(new Request(origin+'/api/post?path=_config.yml',{headers:{Cookie:sessionCookie}}),env,context())).status,400);
  const logout=await worker.fetch(new Request(origin+'/api/logout',{method:'POST',headers:{Cookie:sessionCookie,Origin:origin,'X-CSRF-Token':me.csrf}}),env,context());assert.equal(logout.status,200);assert.equal((await worker.fetch(new Request(origin+'/api/me',{headers:{Cookie:sessionCookie}}),env,context())).status,401);
 }finally{globalThis.fetch=realFetch;DB.close();}
});
test('trusted device sessions rotate once, keep credentials private, and support remote sign-out',async()=>{
 const DB=database(),env={DB,GITHUB_CLIENT_SECRET:'test-secret'};
 const initial=globalThis.fetch;
 let rotations=0;
 globalThis.fetch=async(url,opts)=>{
  if(url==='https://github.com/login/oauth/access_token'){
   const grant=JSON.parse(opts.body);
   if(grant.grant_type==='refresh_token'){
    assert.equal(grant.refresh_token,'test-renew');
    rotations++;
    return Response.json({access_token:'test-next',expires_in:28800,refresh_token:'test-rotated'});
   }
   return Response.json({access_token:'test-first',expires_in:60,refresh_token:'test-renew',refresh_token_expires_in:15897600});
  }
  if(url==='https://api.github.com/user')return Response.json({id:142882860,login:'sleepy-m'});
  if(url.includes('/installations/'))return Response.json({repositories:[{id:1416752098}]});
  throw Error('unexpected request');
 };
 const get=(path,session='')=>worker.fetch(new Request(origin+path,{headers:{Cookie:session}}),env,context());
 async function enter(remember){
  const login=await get('/auth/login?remember='+remember);
  const state=new URL(login.headers.get('Location')).searchParams.get('state');
  const callback=await get('/auth/callback?code=test&state='+state,login.headers.get('Set-Cookie').split(';')[0]);
  return callback.headers.getSetCookie().find(v=>v.startsWith('__Host-blog-session='));
 }
 try{
  assert.equal((await get('/studio/studio.js')).status,401);
  const trusted=await enter(1),temporary=await enter(0);
  assert.match(trusted,/Max-Age=2592000/);
  assert.doesNotMatch(temporary,/Max-Age/);
  const a=trusted.split(';')[0],b=temporary.split(';')[0];
  const attempts=await Promise.all([get('/api/me',a),get('/api/me',a)]);
  assert.deepEqual(attempts.map(r=>r.status),[200,200]);
  assert.equal(rotations,1);
  const me=await attempts[0].json();
  const devices=await (await get('/api/devices',a)).json();
  assert.equal(devices.length,2);
  assert.equal(JSON.stringify([devices,me]).includes(a.split('=')[1]),false);
  const row=await DB.prepare('SELECT token FROM sessions WHERE id=?').bind(a.split('=')[1]).first();
  assert.doesNotMatch(row.token,/test-next|test-rotated/);
  const revoke=csrf=>worker.fetch(new Request(origin+'/api/devices/revoke',{method:'POST',
   headers:{Cookie:a,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':csrf},
   body:JSON.stringify({handle:devices.find(d=>!d.current).handle})}),env,context());
  assert.equal((await revoke('wrong')).status,403);
  assert.equal((await revoke(me.csrf)).status,200);
  assert.equal((await get('/api/me',b)).status,401);
  assert.equal((await get('/api/me',a)).status,200);
  assert.equal((await (await get('/api/devices',a)).json()).length,1);
 }finally{globalThis.fetch=initial;DB.close();}
});
