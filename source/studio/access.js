'use strict';
(async()=>{
  const cloud='https://sleepym-blog-studio.2036681827.workers.dev';
  const pages='https://sleepy-m.github.io';
  const $=id=>document.getElementById(id);
  const query=new URLSearchParams(location.search);
  const status=text=>{$('auth-status').textContent=text;};
  const signin=$('sign-in');
  const draftsKey='sleepym-studio-drafts-v1';
  function intent(params){
    const clean=new URLSearchParams();
    if(params.get('new')==='1')clean.set('new','1');
    else if(/^source\/_posts\/[^/\\]+\.md$/.test(params.get('edit')))clean.set('edit',params.get('edit'));
    return clean.toString();
  }
  // The old origin never renders the editor. A transfer requires a user action
  // in a popup opened by the authenticated writer, and an exact origin match.
  if(location.origin!==cloud){
    if(location.origin===pages && window.opener && query.has('transfer')){
      status('等待写作室连接…');
      window.addEventListener('message',e=>{
        if(e.origin!==cloud || e.source!==window.opener || e.data!=='request-drafts')return;
        let drafts;
        try{
          const trash=JSON.parse(localStorage.getItem('sleepym-studio-prefs-v1')||'{}').trash||[];
          drafts=JSON.parse(localStorage.getItem(draftsKey)||'[]').filter(d=>!trash.includes(d.id)&&(d.title||d.body));
        }catch{status('无法读取旧草稿，原数据未改动。');return;}
        if(!drafts.length){status('此浏览器没有可导入的旧草稿。');return;}
        status('找到 '+drafts.length+' 份旧文档。仅导入私人草稿，不删除原件，不发布。');
        signin.hidden=false;signin.textContent='确认导入到写作室';
        signin.onclick=()=>{
          window.opener.postMessage({type:'legacy-drafts',drafts},cloud);
          window.close();
        };
      });
      window.opener.postMessage('legacy-ready',cloud);
      return;
    }
    const next=intent(query);
    location.replace(cloud+'/studio/'+(next?'?'+next:''));
    return;
  }
  const get=path=>fetch(path,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(20000)});
  const pending='sleepy-login-intent';
  $('retry-auth').onclick=()=>location.reload();
  function blocked(message){
    status(message);$('retry-auth').hidden=false;
  }
  function login(message){
    document.body.classList.add('locked');
    document.title='登录 · Sleepy. 手记';
    status(message);
    signin.hidden=false;
    get('/api/health').then(r=>r.json()).then(health=>{
      $('trusted').hidden=!health.remember;
    }).catch(()=>{});
    signin.onclick=()=>{
      const target=intent(query);
      if(target)sessionStorage.setItem(pending,target);
      const remember=!$('trusted').hidden&&$('remember').checked;
      location.assign('/auth/login?remember='+(remember?'1':'0'));
    };
  }
  let locked=false;
  function lock(message){
    if(locked)return;
    locked=true;
    window.dispatchEvent(new Event('studio-lock'));
    document.querySelectorAll('dialog[open]').forEach(d=>d.close());
    document.activeElement?.blur();
    login(message);
    for(const node of document.body.children)if(node.id!=='access')node.inert=true;
    document.addEventListener('keydown',e=>{
      if(!e.target.closest?.('#access'))e.stopImmediatePropagation();
    },true);
  }
  async function verify(){
    if(locked)return;
    try{
      const r=await get('/api/me');
      if(r.status===401||r.status===403)return lock('登录已过期，请重新登录。');
      if(r.ok && (await r.json()).csrf!==account.csrf)lock('登录状态已更新，请重新进入写作室。');
    }catch{ /* An already authenticated editor keeps unsynced notes offline. */ }
  }
  let account;
  try{
    const r=await get('/api/me');
    if(r.status===401||r.status===403){
      login(query.has('cancelled')?'已取消授权。':'仅限博客所有者 sleepy-m 访问');
      return;
    }
    if(!r.ok)throw Error();
    account=await r.json();
    if(account.login!=='sleepy-m'||!account.csrf)throw Error();
    const next=intent(query)||intent(new URLSearchParams(sessionStorage.getItem(pending)||''));
    sessionStorage.removeItem(pending);
    history.replaceState(null,'','/studio/'+(next?'?'+next:''));
    const room=$('private-room').content;
    const scripts=[...room.querySelectorAll('script')].map(n=>{
      n.remove();return {id:n.id,src:n.getAttribute('src')};
    });
    window.StudioAccess={account,lock,get locked(){return locked;}};
    // No draft or version history is read before the owner check.
    document.body.append(room);
    for(const {src,id} of scripts){
      if(locked)return;
      await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src=src;if(id)script.id=id;
        script.onload=resolve;script.onerror=reject;document.body.append(script);
      });
    }
    if(locked)return;
    document.body.classList.remove('locked');
    const timer=setInterval(()=>{if(!document.hidden)verify();},120000);
    function expiry(){
      if(locked)return;
      const remaining=account.expires*1000-Date.now();
      if(remaining<=0)lock('本次登录已到期，请重新登录。');
      else setTimeout(expiry,Math.min(2147483647,remaining));
    }
    expiry();
    window.addEventListener('studio-lock',()=>clearInterval(timer));
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)verify();});
    window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
    window.addEventListener('pagehide',()=>document.body.classList.add('locked'));
    window.addEventListener('storage',e=>{
      if(e.key==='sleepy-logout')lock('已退出登录。');
    });
  }catch{blocked('无法连接写作室，请检查网络后重试。');}
})();
