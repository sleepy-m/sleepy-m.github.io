import yaml from 'js-yaml';

// All resource targets are fixed. Never accept a repository or branch from the browser.
const OWNER='sleepy-m', USER_ID=142882860, REPO='sleepy-m.github.io', REPO_ID=1416752098;
const CLIENT_ID='Iv23liUgOz8kfsHVy3Gn', INSTALL_ID=171176168;
const ORIGIN='https://sleepym-blog-studio.2036681827.workers.dev', SITE='https://sleepy-m.github.io';
const enc=new TextEncoder(), dec=new TextDecoder();
const cookieName='__Host-blog-session', oauthCookie='__Host-blog-oauth';
const now=()=>Math.floor(Date.now()/1000);
class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
const fail=(status,message)=>{throw new HttpError(status,message);};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function b64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
function unb64(text){return Uint8Array.from(atob(text),c=>c.charCodeAt(0));}
function cookies(req){return Object.fromEntries((req.headers.get('Cookie')||'').split(';').map(v=>v.trim().split('=')));}
function cookie(name,value,maxAge){return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;}
function redirect(url,values=[]){const headers=new Headers({'Location':url,'Cache-Control':'no-store'});for(const v of values)headers.append('Set-Cookie',v);return new Response(null,{status:302,headers});}
async function aesKey(env){return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('blog-token-encryption-v1:'+env.GITHUB_CLIENT_SECRET)),'AES-GCM',false,['encrypt','decrypt']);}
async function seal(text,env){const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await aesKey(env),enc.encode(text));return b64(iv)+'.'+b64(new Uint8Array(data));}
async function unseal(text,env){const [iv,data]=text.split('.');return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},await aesKey(env),unb64(data)));}
async function digest(text){return b64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(text))));}
const schema=[
 'CREATE TABLE IF NOT EXISTS devices (sid TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, label TEXT NOT NULL, created INTEGER NOT NULL, lease TEXT, lease_until INTEGER DEFAULT 0 NOT NULL)',
 'CREATE TABLE IF NOT EXISTS stars (id TEXT PRIMARY KEY)',
 'CREATE TABLE IF NOT EXISTS versions (id TEXT, revision INTEGER, payload TEXT NOT NULL, updated TEXT NOT NULL, PRIMARY KEY(id, revision))',
 'CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, token TEXT NOT NULL, csrf TEXT NOT NULL, expires INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS oauth (id TEXT PRIMARY KEY, browser TEXT NOT NULL, verifier TEXT NOT NULL, expires INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL, updated TEXT NOT NULL, locked INTEGER NOT NULL DEFAULT 0, lock_expires INTEGER NOT NULL DEFAULT 0, lock_id TEXT NOT NULL DEFAULT \'\')'
];
schema.push('CREATE TRIGGER IF NOT EXISTS remove_device AFTER DELETE ON sessions BEGIN DELETE FROM devices WHERE sid=OLD.id; END');
schema.push(`CREATE TRIGGER IF NOT EXISTS save_previous_draft AFTER UPDATE OF revision ON drafts
 WHEN NEW.revision>OLD.revision AND OLD.payload<>NEW.payload
 BEGIN
  INSERT OR IGNORE INTO versions VALUES (OLD.id,OLD.revision,OLD.payload,OLD.updated);
  DELETE FROM versions WHERE id=OLD.id AND revision NOT IN
    (SELECT revision FROM versions WHERE id=OLD.id ORDER BY revision DESC LIMIT 12);
 END`);
async function setup(env){await env.DB.batch(schema.map(s=>env.DB.prepare(s)));}
async function gh(token,path,method='GET',body){const r=await fetch('https://api.github.com'+path,{method,headers:{'Authorization':'Bearer '+token,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2026-03-10','User-Agent':'sleepym-blog-studio','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok){if(r.status===401)fail(401,'GitHub 登录已过期，请重新登录。');if(r.status===409||r.status===422)fail(409,'仓库已发生变化，请重新读取文章后核对修改。');fail(r.status===403?403:502,'GitHub 请求未完成（'+r.status+'），草稿已保留，请稍后重试。');}return r.status===204?null:r.json();}
const TRUST_SECONDS=30*86400;
async function exchange(env,fields){
 const res=await fetch('https://github.com/login/oauth/access_token',{method:'POST',
  headers:{'Content-Type':'application/json','Accept':'application/json'},
  body:JSON.stringify({client_id:CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,...fields}),
  signal:AbortSignal.timeout(10000)});
 const data=await res.json();
 if(res.status>=500||res.status===429)fail(503,'GitHub 暂时不可用，请重试。');
 if(!res.ok||!data.access_token)fail(401,'GitHub 授权失效，请重新登录。');
 return data;
}
function credentials(data,remember){
 return {access:data.access_token,until:data.expires_in?now()+data.expires_in:null,
  refresh:remember?data.refresh_token:null};
}
async function accessToken(row,env){
 let saved;
 try{saved=await unseal(row.token,env);}catch{fail(401,'登录会话失效，请重新登录。');}
 // Existing eight-hour sessions hold a single encrypted access token.
 if(!saved.startsWith('{'))return saved;
 const auth=JSON.parse(saved);
 if(!auth.until || auth.until>now()+120)return auth.access;
 if(!auth.refresh){
  if(auth.until>now())return auth.access;
  fail(401,'授权已过期，请重新登录。');
 }
 // GitHub rotates both credentials. Only the lease holder may redeem this refresh token.
 const lease=random();
 const locked=await env.DB.prepare('UPDATE devices SET lease=?, lease_until=? WHERE sid=? AND lease_until<=? AND EXISTS(SELECT 1 FROM sessions WHERE id=? AND token=?) RETURNING sid')
  .bind(lease,now()+25,row.id,now(),row.id,row.token).first();
 if(!locked){
  for(let i=0;i<12;i++){
   await new Promise(resolve=>setTimeout(resolve,250));
   const updated=await env.DB.prepare('SELECT token FROM sessions WHERE id=? AND expires>?').bind(row.id,now()).first();
   if(!updated)fail(401,'会话已结束。');
   if(updated.token!==row.token)return JSON.parse(await unseal(updated.token,env)).access;
  }
  fail(503,'授权正在更新，请稍后重试。');
 }
 try{
  const data=await exchange(env,{grant_type:'refresh_token',refresh_token:auth.refresh});
  const updated=await env.DB.prepare('UPDATE sessions SET token=? WHERE id=? AND token=? AND expires>? RETURNING id')
   .bind(await seal(JSON.stringify(credentials(data,true)),env),row.id,row.token,now()).first();
  if(!updated)fail(401,'会话已结束。');
  return data.access_token;
 }finally{
  await env.DB.prepare("UPDATE devices SET lease=NULL,lease_until=0 WHERE sid=? AND lease=?").bind(row.id,lease).run();
 }
}
async function session(req,env){
 const id=cookies(req)[cookieName];
 if(!id)fail(401,'请先使用 GitHub 登录。');
 const row=await env.DB.prepare('SELECT * FROM sessions WHERE id=? AND expires>?').bind(id,now()).first();
 if(!row)fail(401,'登录已过期，请重新登录。');
 const token=await accessToken(row,env);
 const user=await gh(token,'/user');
 if(user.id!==USER_ID)fail(403,'只有博客拥有者可以访问。');
 return {...row,token,user};
}
function csrf(req,s){if(req.headers.get('Origin')!==ORIGIN||req.headers.get('X-CSRF-Token')!==s.csrf)fail(403,'请求来源验证失败，请刷新页面。');}
async function readJson(req,max=6*1024*1024){if(!req.headers.get('Content-Type')?.startsWith('application/json'))fail(415,'需要 JSON 请求。');if(Number(req.headers.get('Content-Length'))>max)fail(413,'内容过大。');const reader=req.body?.getReader();if(!reader)fail(400,'请求为空。');const chunks=[];let length=0;while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>max){await reader.cancel();fail(413,'内容过大。');}chunks.push(value);}const bytes=new Uint8Array(length);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}try{return JSON.parse(dec.decode(bytes));}catch{fail(400,'JSON 格式错误。');}}
function idCheck(id){if(!/^[0-9a-f-]{36}$/.test(id))fail(400,'无效草稿 ID。');}
function postPath(path){if(typeof path!=='string'||!/^source\/_posts\/[^/\\]+\.md$/.test(path)||path.includes('..'))fail(400,'文章路径无效。');return path;}
export function splitPost(raw){const match=raw.replace(/^\uFEFF/,'').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/);if(!match)fail(422,'文章缺少有效的 YAML front matter，已停止以免丢失数据。');let metadata;try{metadata=yaml.load(match[1],{schema:yaml.JSON_SCHEMA});}catch{fail(422,'文章元数据格式无法识别。');}if(!metadata||typeof metadata!=='object'||Array.isArray(metadata))fail(422,'文章元数据必须是对象。');return {metadata,body:match[2].replace(/^\r?\n/,'')};}
export function validateDraft(d){if(!d||typeof d!=='object')fail(400,'草稿格式错误。');idCheck(d.id);if(typeof d.title!=='string'||d.title.length>200)fail(400,'标题不能超过 200 字。');if(typeof d.body!=='string'||enc.encode(d.body).length>1.5*1024*1024)fail(413,'云端草稿正文（含内嵌图片）不能超过 1.5MB，请下载备份并缩小图片。');if(d.path)postPath(d.path);if(d.baseSha&&!/^[a-f0-9]{40}$/.test(d.baseSha))fail(400,'文章版本无效。');if(d.path&&!d.baseSha)fail(400,'修改已有文章需要原始版本。');if(d.date&&!/^\d{4}-\d{2}-\d{2}$/.test(d.date))fail(400,'日期格式错误。');for(const name of ['categories','tags'])if(d[name]&&(!Array.isArray(d[name])||d[name].length>30||d[name].some(v=>typeof v!=='string'||v.length>80)))fail(400,'分类或标签格式错误。');return {id:d.id,title:d.title,body:d.body,date:d.date||new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),categories:d.categories||[],tags:d.tags||[],path:d.path||null,baseSha:d.baseSha||null};}
async function draftSave(env,d,expected){const updated=new Date().toISOString();let result;if(expected===0){result=await env.DB.prepare('INSERT INTO drafts (id,payload,revision,updated) VALUES (?,?,1,?) ON CONFLICT(id) DO NOTHING RETURNING revision').bind(d.id,JSON.stringify(d),updated).first();}else{result=await env.DB.prepare('UPDATE drafts SET payload=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND locked=0 RETURNING revision').bind(JSON.stringify(d),updated,d.id,expected).first();}if(!result)fail(409,'这份云端草稿在另一窗口或电脑有新修改。当前内容仍保存在本机，请下载备份再刷新核对。');return {...d,revision:result.revision,updated};}
export async function images(body){const blobs=[];let total=0;const re=/!\[([^\]]*)\]\((data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+))\)/g;for(const match of body.matchAll(re)){let bytes;try{bytes=unb64(match[4]);}catch{fail(400,'图片编码错误。');}total+=bytes.length;if(bytes.length>2*1024*1024||total>4*1024*1024)fail(413,'每张图片最多 2MB，每次发布内嵌图片合计最多 4MB。');const type=match[3],sig=Array.from(bytes.subarray(0,12));const valid=type==='png'?sig.slice(0,8).join(',')==='137,80,78,71,13,10,26,10':type==='jpeg'?sig[0]===255&&sig[1]===216&&sig[2]===255:type==='gif'?dec.decode(bytes.subarray(0,6)).match(/^GIF8[79]a$/):dec.decode(bytes.subarray(0,4))==='RIFF'&&dec.decode(bytes.subarray(8,12))==='WEBP';if(!valid)fail(400,'图片内容与格式不匹配。');const path='source/uploads/'+crypto.randomUUID()+'.'+(type==='jpeg'?'jpg':type);blobs.push({path,content:match[4],encoding:'base64'});body=body.replace(match[0],'!['+match[1]+'](/uploads/'+path.split('/').pop()+')');}if(/data:image\//i.test(body))fail(422,'存在无法转换的内嵌图片。请使用普通 Markdown 图片格式后重试。');return {body,blobs};}
async function publish(d,s,env){
 const base='/repos/'+OWNER+'/'+REPO;
 const ref=await gh(s.token,base+'/git/ref/heads/main');const commit=await gh(s.token,base+'/git/commits/'+ref.object.sha);const tree=await gh(s.token,base+'/git/trees/'+commit.tree.sha+'?recursive=1');if(tree.truncated)fail(422,'仓库文件列表过大，暂不能安全发布。');
 const path=d.path||'source/_posts/'+d.id+'.md';const old=tree.tree.find(e=>e.path===path);let metadata={};if(d.path){if(!old||old.sha!==d.baseSha)fail(409,'这篇文章在后台或其他电脑已更新，请重新读取后核对。');const blob=await gh(s.token,base+'/git/blobs/'+old.sha);metadata=splitPost(dec.decode(unb64(blob.content.replace(/\s/g,'')))).metadata;}else if(old)fail(409,'文章路径已经存在，请先读取它，不会覆盖。');
 const converted=await images(d.body);const post='---\n'+yaml.dump({...metadata,title:d.title,published:true,date:d.date,categories:d.categories,tags:d.tags,math:true},{lineWidth:-1,noRefs:true})+'---\n\n'+converted.body;
 const files=[...converted.blobs,{path,content:post,encoding:'utf-8'}];const entries=[];for(const file of files){const blob=await gh(s.token,base+'/git/blobs','POST',{content:file.content,encoding:file.encoding});entries.push({path:file.path,mode:'100644',type:'blob',sha:blob.sha});}
 const newTree=await gh(s.token,base+'/git/trees','POST',{base_tree:commit.tree.sha,tree:entries});const newCommit=await gh(s.token,base+'/git/commits','POST',{message:'Publish from writing studio: '+d.title,tree:newTree.sha,parents:[ref.object.sha]});await gh(s.token,base+'/git/refs/heads/main','PATCH',{sha:newCommit.sha,force:false});
 return {...d,path,baseSha:entries.find(e=>e.path===path).sha,body:converted.body,commit:newCommit.sha};
}
async function api(req,env,url){
 const s=await session(req,env);if(req.method!=='GET')csrf(req,s);
 if(url.pathname==='/api/history'&&req.method==='GET'){
  const id=url.searchParams.get('id');idCheck(id);
  const rows=await env.DB.prepare('SELECT revision,payload,updated FROM versions WHERE id=? ORDER BY revision DESC LIMIT 12').bind(id).all();
  return json(rows.results.map(row=>({...row,payload:JSON.parse(row.payload)})));
 }
 if(url.pathname==='/api/stars'&&['GET','PUT'].includes(req.method)){
  if(req.method==='PUT'){
   const {id,enabled}=await readJson(req,4096);
   if(typeof id!=='string'||typeof enabled!=='boolean')fail(400,'收藏信息无效');
   if(id.startsWith('source/'))postPath(id);else idCheck(id);
   const sql=enabled?'INSERT OR IGNORE INTO stars (id) VALUES (?)':'DELETE FROM stars WHERE id=?';
   await env.DB.prepare(sql).bind(id).run();
  }
  const rows=await env.DB.prepare('SELECT id FROM stars').all();
  return json({stars:rows.results.map(r=>r.id)});
 }
 if(url.pathname==='/api/me'&&req.method==='GET')return json({login:s.user.login,csrf:s.csrf,expires:s.expires,devices:true});
 if(url.pathname==='/api/devices'&&req.method==='GET'){
  const rows=await env.DB.prepare('SELECT handle,label,created,expires,sid=? AS current FROM devices JOIN sessions ON sid=id WHERE expires>? ORDER BY created DESC').bind(s.id,now()).all();
  return json(rows.results);
 }
 if(url.pathname==='/api/devices/revoke'&&req.method==='POST'){
  const {handle}=await readJson(req,512);
  if(typeof handle!=='string'||!handle)fail(400,'设备标识无效');
  const removed=await env.DB.prepare('DELETE FROM sessions WHERE id<>? AND id=(SELECT sid FROM devices WHERE handle=?) RETURNING id').bind(s.id,handle).first();
  if(!removed)fail(404,'没有可退出的设备');
  return json({ok:true});
 }
 if(url.pathname==='/api/logout'&&req.method==='POST'){await env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(s.id).run();return new Response('{}',{headers:{'Content-Type':'application/json','Cache-Control':'no-store','Set-Cookie':cookie(cookieName,'',0)}});}
 if(url.pathname==='/api/drafts'&&req.method==='GET'){const result=await env.DB.prepare('SELECT id,payload,revision,updated,locked FROM drafts ORDER BY updated DESC LIMIT 200').all();return json(result.results.map(r=>({...JSON.parse(r.payload),revision:r.revision,updated:r.updated,publishing:!!r.locked})));}
 if(url.pathname==='/api/drafts'&&req.method==='PUT'){const data=await readJson(req);const d=validateDraft(data.draft);if(!Number.isSafeInteger(data.revision)||data.revision<0)fail(400,'缺少草稿版本。');return json(await draftSave(env,d,data.revision));}
 if(url.pathname==='/api/posts'&&req.method==='GET'){const files=await gh(s.token,'/repos/'+OWNER+'/'+REPO+'/contents/source/_posts?ref=main');return json(files.filter(e=>e.type==='file'&&e.name.endsWith('.md')).map(e=>({name:e.name,path:e.path,sha:e.sha})));}
 if(url.pathname==='/api/post'&&req.method==='GET'){const path=postPath(url.searchParams.get('path'));const file=await gh(s.token,'/repos/'+OWNER+'/'+REPO+'/contents/'+path.split('/').map(encodeURIComponent).join('/')+'?ref=main');const parsed=splitPost(dec.decode(unb64(file.content.replace(/\s/g,''))));return json({id:crypto.randomUUID(),title:String(parsed.metadata.title||file.name),body:parsed.body,date:String(parsed.metadata.date||'').slice(0,10),categories:[parsed.metadata.categories||[]].flat().map(String),tags:[parsed.metadata.tags||[]].flat().map(String),path,baseSha:file.sha,revision:0});}
 if(url.pathname==='/api/publish'&&req.method==='POST'){
  const data=await readJson(req);idCheck(data.id||'');if(!Number.isSafeInteger(data.revision)||data.revision<1)fail(400,'缺少发布版本。');
  const lockId=crypto.randomUUID();
  const row=await env.DB.prepare('UPDATE drafts SET locked=1,lock_id=?,lock_expires=? WHERE id=? AND revision=? AND (locked=0 OR lock_expires<?) RETURNING payload').bind(lockId,now()+600,data.id,data.revision,now()).first();
  if(!row)fail(409,'草稿已变化或正在发布，请刷新核对。');
  let published=false;
  try{
   const d=validateDraft(JSON.parse(row.payload));if(!d.title.trim())fail(400,'发布前请填写标题。');
   const result=await publish(d,s,env);published=true;
   const saved=await env.DB.prepare('UPDATE drafts SET payload=?,revision=revision+1,updated=?,locked=0,lock_id=\'\',lock_expires=0 WHERE id=? AND lock_id=? RETURNING revision').bind(JSON.stringify(result),new Date().toISOString(),d.id,lockId).first();
   if(!saved)fail(409,'发布状态已改变，请核对 GitHub 提交，勿重复发布。');
   return json({...result,revision:saved.revision});
  }catch(e){if(published)fail(502,'文章已提交到 GitHub，但草稿状态更新失败。请在现有后台核对，勿重复发布。');throw e;}
  finally{await env.DB.prepare('UPDATE drafts SET locked=0,lock_id=\'\',lock_expires=0 WHERE id=? AND lock_id=?').bind(data.id,lockId).run();}
 }
 if(url.pathname==='/api/deployment'&&req.method==='GET'){const sha=url.searchParams.get('sha');if(!/^[a-f0-9]{40}$/.test(sha||''))fail(400,'提交版本无效。');const response=await fetch('https://api.github.com/repos/'+OWNER+'/'+REPO+'/actions/runs?head_sha='+sha+'&per_page=5',{headers:{'Accept':'application/vnd.github+json','User-Agent':'sleepym-blog-studio','X-GitHub-Api-Version':'2026-03-10'}});if(!response.ok)return json({status:'unknown',url:'https://github.com/'+OWNER+'/'+REPO+'/actions'});const runs=await response.json();const run=runs.workflow_runs.find(r=>r.path==='.github/workflows/pages.yml');return json(run?{status:run.status,conclusion:run.conclusion,url:run.html_url}:{status:'queued'});}
 fail(404,'接口不存在。');
}
async function auth(req,env,url){
 if(url.pathname==='/auth/login'){const remember=url.searchParams.get('remember')==='1',id=random(),browser=random(),verifier=random();await env.DB.prepare('INSERT INTO oauth (id,browser,verifier,expires) VALUES (?,?,?,?)').bind(id,await digest(browser),await seal(JSON.stringify({verifier,remember}),env),now()+600).run();const target=new URL('https://github.com/login/oauth/authorize');target.search=new URLSearchParams({client_id:CLIENT_ID,redirect_uri:ORIGIN+'/auth/callback',state:id,code_challenge:(await digest(verifier)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),code_challenge_method:'S256',login:OWNER,allow_signup:'false',scope:'offline_access'});return redirect(target.href,[cookie(oauthCookie,browser,600)]);}
 if(url.pathname==='/auth/callback'){
  const state=url.searchParams.get('state'),browser=cookies(req)[oauthCookie];
  if(!state||!browser)fail(403,'登录验证缺失，请重新开始。');
  const row=await env.DB.prepare('DELETE FROM oauth WHERE id=? AND expires>? AND browser=? RETURNING verifier').bind(state,now(),await digest(browser)).first();
  if(!row)fail(403,'登录验证过期或不匹配，请重新开始。');
  const code=url.searchParams.get('code');
  if(!code)return redirect(ORIGIN+'/studio/?cancelled=1',[cookie(oauthCookie,'',0)]);
  const saved=await unseal(row.verifier,env);
  const {verifier,remember}=saved.startsWith('{')?JSON.parse(saved):{verifier:saved,remember:false};
  const data=await exchange(env,{redirect_uri:ORIGIN+'/auth/callback',code,code_verifier:verifier,repository_id:String(REPO_ID)});
  const user=await gh(data.access_token,'/user');
  if(user.id!==USER_ID)fail(403,'这个写作后台只允许 sleepy-m 登录。');
  const accessible=await gh(data.access_token,'/user/installations/'+INSTALL_ID+'/repositories');
  if(!accessible.repositories.some(r=>r.id===REPO_ID))fail(403,'应用没有博客仓库访问权限。');
  const auth=credentials(data,remember);
  const seconds=remember?Math.min(TRUST_SECONDS,auth.refresh?data.refresh_token_expires_in||TRUST_SECONDS:data.expires_in||TRUST_SECONDS)
    :Math.min(28800,data.expires_in||28800);
  const id=random(),agent=req.headers.get('User-Agent')||'';
  const platform=agent.match(/Android|iPhone|iPad|Windows|Macintosh|Linux/i)?.[0]||'其他设备';
  const browserName=agent.match(/Edg|Firefox|Chrome|Safari/i)?.[0]||'浏览器';
  await env.DB.batch([
   env.DB.prepare('INSERT INTO sessions (id,token,csrf,expires) VALUES (?,?,?,?)')
    .bind(id,await seal(JSON.stringify(auth),env),random(),now()+seconds),
   env.DB.prepare('INSERT INTO devices (sid,handle,label,created) VALUES (?,?,?,?)')
    .bind(id,random(),platform+' · '+(agent.includes('Edg/')?'Edge':browserName),now())
  ]);
  const sessionCookie=remember?cookie(cookieName,id,seconds):cookie(cookieName,id,0).split('; Max-Age')[0];
  return redirect(ORIGIN+'/studio/',[cookie(oauthCookie,'',0),sessionCookie]);
 }
 fail(404,'登录接口不存在。');
}
export default {async fetch(req,env,ctx){try{const url=new URL(req.url);if(url.origin!==ORIGIN)fail(403,'服务地址不匹配。');if(url.pathname==='/api/health')return json({version:'cloud-studio-2',remember:true,configured:!!env.DB&&!!env.GITHUB_CLIENT_SECRET});if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/auth/')){if(!env.DB||!env.GITHUB_CLIENT_SECRET)fail(503,'后台安全配置尚未完成，请暂时使用现有编辑后台。');await setup(env);ctx.waitUntil(env.DB.batch([env.DB.prepare('DELETE FROM oauth WHERE expires<?').bind(now()),env.DB.prepare('DELETE FROM sessions WHERE expires<?').bind(now())]));return url.pathname.startsWith('/auth/')?await auth(req,env,url):await api(req,env,url);}
 if(req.method!=='GET'&&req.method!=='HEAD')fail(405,'不支持的请求。');if(url.pathname==='/')return redirect(ORIGIN+'/studio/');if(!(url.pathname.startsWith('/studio/')||url.pathname.startsWith('/vendor/')||url.pathname.startsWith('/uploads/')))fail(404,'页面不存在。');
 // The public login shell can load before sign-in, but not the editor bootstrap.
 if(url.pathname==='/studio/studio.js'){
  if(!env.DB||!env.GITHUB_CLIENT_SECRET)fail(503,'登录服务尚未配置');
  await setup(env);
  await session(req,env);
 }
 // workerd rejects redirect:'error'; manual mode also prevents following an unexpected external redirect.
 const upstream=await fetch(SITE+url.pathname+url.search,{method:req.method,redirect:'manual'});
 if(upstream.status>=300&&upstream.status<400)fail(502,'编辑器资源地址发生变化，请稍后重试。');
 const headers=new Headers(upstream.headers);headers.delete('Set-Cookie');headers.set('Referrer-Policy','no-referrer');headers.set('X-Content-Type-Options','nosniff');headers.set('X-Frame-Options','DENY');headers.set('Cache-Control',url.pathname.startsWith('/studio/')?'no-store':'public, max-age=3600');if(url.pathname.endsWith('.html')||url.pathname==='/studio/')headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");return new Response(upstream.body,{status:upstream.status,headers});}catch(error){return json({error:error instanceof HttpError?error.message:'服务请求失败，当前草稿不会自动丢弃。'},error instanceof HttpError?error.status:500);}}};
