'use strict';
window.StudioDesk = (() => {
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  function icon(button, name, title) {
    button.title = title;
    button.setAttribute('aria-label',title);
    const i = el('i');
    i.dataset.lucide = name;
    button.replaceChildren(i);
  }
  function tool(name,title,fn,label) {
    const b = el('button');
    icon(b,name,title);
    if (label) b.append(el('span',label));
    b.onclick = fn;
    return b;
  }
  const nameOf = doc => doc.title || '无标题文章';
  const site = 'https://sleepy-m.github.io';
  const cloud = 'https://sleepym-blog-studio.2036681827.workers.dev/studio/';
  const snapshot = ({title,body,categories,tags,date,entries,published}) =>
    JSON.stringify({title,body,categories,tags,date,entries,published});

  // One read-write transaction per document keeps simultaneous tabs from losing versions.
  function versions(ctx) {
    let db, warned = false;
    const last = new Map();
    function store(id, value) {
      db ||= new Promise((resolve,reject) => {
        const req = indexedDB.open('sleepy-versions',1);
        req.onupgradeneeded = () => req.result.createObjectStore('notes');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return db.then(database => new Promise((resolve,reject) => {
        const tx = database.transaction('notes','readwrite');
        const notes = tx.objectStore('notes'), read = notes.get(id);
        let rows;
        read.onsuccess = () => {
          rows = read.result || [];
          if (value === null) notes.delete(id);
          else if (value && rows[0]?.value !== value) {
            rows.unshift({at:Date.now(),value});
            notes.put(rows.slice(0,25),id);
          }
        };
        tx.oncomplete = () => resolve(rows);
        tx.onabort = () => reject(tx.error);
      })).catch(() => {
        if (!warned) ctx.toast('本机历史记录不可用，请导出备份。');
        warned = true;
        return [];
      });
    }
    function checkpoint(d,force) {
      if (!force && Date.now() - (last.get(d.id)||0) < 60000) return;
      last.set(d.id,Date.now());
      if (d.body || d.title || d.updated) return store(d.id,snapshot(d));
    }
    function show() {
      ctx.flushEdit();
      const d = ctx.active, now = snapshot(d);
      const wrap = el('div',null,'versions'), pick = el('select'), diff = el('pre');
      pick.ariaLabel = '版本时间';
      const box = ctx.dialog('本机版本历史',wrap);
      box.classList.add('history-box');
      const describe = item => {
        const data = JSON.parse(item);
        return [data.title, data.date, data.categories.join(' / '),data.tags.join(' · '),data.published?'可发布':'草稿',data.body].join('\n').replace(/data:image\/[^)]+/g,'[本机图片]');
      };
      store(d.id).then(rows=>{
        rows = rows.filter(r=>r.value!==now);
        if (!rows.length) {wrap.textContent='暂无更早版本'; return;}
        rows.forEach((r,i)=>pick.add(new Option(new Date(r.at).toLocaleString('zh-CN')+' · '+nameOf(JSON.parse(r.value)),i)));
        const restore = el('button','恢复此版本','primary');
        restore.onclick = async () => {
          if (ctx.busy || ctx.active!==d || snapshot(d)!==now) return;
          restore.disabled=true;
          const saved = await store(d.id,now);
          if (!saved.length || ctx.active!==d || snapshot(d)!==now) {restore.disabled=false;return;}
          ctx.restore(JSON.parse(rows[pick.value].value));
          box.close();
          ctx.toast('已恢复，原内容保留在历史中');
        };
        wrap.append(pick,el('p','旧版删除内容为橙色，当前新增内容为绿色。'),diff,restore);
        pick.onchange=()=>{
          const before=describe(rows[pick.value].value);
          const changes=Field.diffLines(before,describe(now),{timeout:150});
          diff.replaceChildren(...(changes||[{value:before}]).map(c=>el('span',c.value,c.added?'plus':c.removed?'minus':'')));
        };
        pick.onchange();
      });
    }
    return {checkpoint,show,forget:docs=>Promise.all(docs.map(d=>store(d.id,null)))};
  }

  function mount(ctx) {
    const p=ctx.prefs, history=versions(ctx), query=new URLSearchParams(location.search);
    const main=$('desk'), src=$('source-body');
    for (const k of ['trash','stars','pins','tabs','manual','recent']) if (!Array.isArray(p[k])) p[k]=[];
    let catalog=[], remote=[], filter='all', scroll=0, drag=null;
    const pub = ctx.cloudHost ? site : '';
    const topics=d=>d.categories || d.topics || [];
    const path=d=>d.source || d.path;
    const key=d=>path(d)||d.id;
    const published=d=>!!path(d);
    const edited=d=>d.updated || d.date || '';
    const intro=d=>d.desc || d.body?.slice(0,400).replace(/<!--.*?-->|!\[.*?\]\(.*|[#>*|_]/g,' ').replace(/\s+/g,' ').trim().slice(0,100);
    const visible=d=>d.body || d.title || d.updated || published(d);
    const byId=id=>ctx.visibleDrafts().find(d=>d.id===id);
    function all(){
      const docs=ctx.visibleDrafts().filter(visible);
      const paths=new Set(ctx.drafts.map(d=>d.path));
      for (const d of [...catalog,...remote]) {
        if (!paths.has(d.source)) docs.push(d);
        paths.add(d.source);
      }
      return docs;
    }
    function address(desk) {
      query.delete('edit');query.delete('new');
      if (desk) query.set('view','desk'); else query.delete('view');
      window.history.replaceState(null,'',location.pathname+(query.size?'?'+query:''));
    }
    function write(){
      if (!main.hidden) {
        main.hidden=true;
        document.body.classList.remove('at-desk');
        window.scrollTo(0,scroll);
        address(false);
      }
    }
    function show(){
      if (ctx.busy) return;
      ctx.leaveDraft();
      scroll=window.scrollY;
      main.hidden=false;
      document.body.classList.add('at-desk');
      window.scrollTo(0,0);
      address(true);
      render();
    }
    function track(d){
      p.trash=p.trash.filter(id=>id!==d.id);
      p.tabs=p.tabs.filter(id=>byId(id));
      if (!p.tabs.includes(d.id)) p.tabs.push(d.id);
      p.recent=[d.id,...p.recent.filter(id=>id!==d.id)].slice(0,30);
      ctx.savePrefs();
    }
    function open(d,edit=false) {
      if (ctx.busy) return;
      if (d.id) return ctx.openDraft(d);
      if (!edit && d.path) {location.assign(pub+'/'+d.path);return;}
      const item=remote.find(item=>item.source===d.source);
      if (ctx.me && item) return ctx.openPost({path:item.source},$('quick'));
      location.assign(cloud+'?edit='+encodeURIComponent(d.source));
    }
    function toggle(field,id){
      p[field]=p[field].includes(id)?p[field].filter(v=>v!==id):[...p[field],id];
      ctx.savePrefs();
      render();
    }
    function recycle(d){
      if (ctx.busy) return;
      const undo=p.trash.includes(d.id);
      if (!undo && d===ctx.active) {
        const other=ctx.visibleDrafts().find(v=>v!==d);
        if (other) ctx.openDraft(other);
        else ctx.createDraft({silent:true});
        show();
      }
      if (!undo) p.tabs=p.tabs.filter(id=>id!==d.id);
      toggle('trash',d.id);
      ctx.renderList();
      ctx.toast(undo?'已恢复笔记':'已移至本机回收站，云端和博客不变');
    }
    function tabs(){
      const bar=$('tabs'), left=bar.scrollLeft;
      bar.replaceChildren();
      for (const id of p.tabs) {
        const d=byId(id);if (!d) continue;
        const tab=el('div',null,d===ctx.active?'current':'');
        const title=el('button',nameOf(d));title.title=nameOf(d);title.onclick=()=>open(d);
        tab.append(title,tool('x','关闭标签',()=>{
          if (ctx.busy) return;
          p.tabs=p.tabs.filter(v=>v!==id);
          if (d===ctx.active) {
            const next=byId(p.tabs.at(-1));
            if (next) open(next); else show();
          }
          ctx.savePrefs();render();
        }));
        bar.append(tab);
      }
      bar.append(tool('plus','新建笔记',()=>ctx.createDraft()));
      bar.scrollLeft=left;
      const current=bar.querySelector('.current');
      if (current && (current.offsetLeft<left || current.offsetLeft+current.offsetWidth>left+bar.clientWidth))
        bar.scrollLeft=current.offsetLeft;
    }
    function matches(d,term){
      return !term || [nameOf(d),...topics(d),...(d.tags||[]),d.desc,d.body].join('\n').toLowerCase().includes(term.toLowerCase());
    }
    function picker(insert=false){
      if (ctx.busy) return;
      ctx.flushEdit();
      const range=getSelection().rangeCount?getSelection().getRangeAt(0).cloneRange():null;
      const wrap=el('div',null,'switcher'), input=el('input'), list=el('div');
      input.placeholder='搜索标题、标签、正文';input.type='search';wrap.append(input,list);
      const box=ctx.dialog(insert?'插入笔记链接':'快速切换',wrap);
      const docs=all().sort((a,b)=>(p.recent.indexOf(a.id)+1||99)-(p.recent.indexOf(b.id)+1||99));
      let n=0;
      function draw(){
        n=0; list.replaceChildren();
        for (const d of docs.filter(d=>matches(d,input.value)&&(!insert||d!==ctx.active&&d.title)).slice(0,30)) {
          const b=el('button',nameOf(d));
          b.append(el('small',published(d)?'已发布':'草稿'));
          b.onclick=()=>{
            if (insert && !Field.unique(docs,d.title)) {input.setCustomValidity('标题重复，请先区分同名笔记');input.reportValidity();return;}
            box.close();
            if (!insert) return open(d);
            const text='[['+d.title+']]';
            if (!src.hidden) {src.focus();src.setRangeText(text,src.selectionStart,src.selectionEnd,'end');}
            else {
              ctx.editor.focus();
              if (range && $('editor').contains(range.startContainer)) {const sel=getSelection(); sel.removeAllRanges();sel.addRange(range);}
              document.execCommand('insertText',false,text);
            }
            ctx.changed();
          };
          list.append(b);
        }
        if (!list.children.length) list.textContent='没有匹配的笔记';
        else list.firstChild.classList.add('current');
      }
      input.oninput=()=>{input.setCustomValidity('');draw();};
      input.onkeydown=e=>{
        const items=list.children;
        if (e.isComposing || !items.length) return;
        if (e.key==='Enter') {items[n].click();return;}
        if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
        e.preventDefault();
        items[n].classList.remove('current');
        n=(n+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
        items[n].classList.add('current'); items[n].scrollIntoView({block:'nearest'});
      };
      draw();input.focus();
    }
    function render(){
      tabs();
      if (main.hidden) {Field.icons();return;}
      const docs=all(), nav=$('filters'), shelf=$('shelf'), recent=$('recent');
      const groups=[
        ['all','files','全部笔记',docs],
        ['recent','clock','最近打开',p.recent.map(byId).filter(d=>d&&visible(d))],
        ['stars','star','收藏',docs.filter(d=>p.stars.includes(key(d)))],
        ['draft','pen-line','草稿',docs.filter(d=>!published(d))],
        ['published','globe','已发布',docs.filter(published)],
        ['trash','trash-2','回收站',ctx.drafts.filter(d=>p.trash.includes(d.id))]
      ];
      for (const topic of new Set(docs.flatMap(topics))) groups.push(['topic:'+topic,'folder',topic,docs.filter(d=>topics(d).includes(topic))]);
      if (!groups.some(g=>g[0]===filter)) filter='all';
      nav.replaceChildren();
      for (const [id,symbol,title,rows] of groups) {
        if (id===groups[6]?.[0]) nav.append(el('h3','主题'));
        const b=tool(symbol,title,()=>{filter=id;$('find-doc').value='';render();},title);
        b.append(el('small',String(rows.length)));
        if (filter===id) b.className='current';
        nav.append(b);
      }
      const account=$('desk-account');
      const link=el('a',ctx.me?'退出登录':$('login').textContent);
      link.href=$('login').href;
      if (ctx.me) link.onclick=e=>{e.preventDefault();$('logout').click();};
      account.replaceChildren(el('small',ctx.me?ctx.me.login:'本机工作台'),link);
      const current=groups.find(g=>g[0]===filter);
      $('collection').textContent=current[2];
      const term=$('find-doc').value.trim();
      const resume=groups[1][3][0];
      recent.hidden=filter!=='all'||!!term;
      recent.replaceChildren();
      if (resume) {
        recent.append(el('small','继续写作'),el('h2',nameOf(resume)),tool('arrow-right','继续写作',()=>open(resume)));
        recent.onclick=()=>open(resume);
      } else {
        recent.append(el('small','Sleepy. 手记'),el('h2','写下第一篇笔记'),tool('square-pen','开始写作',()=>ctx.openDraft(ctx.active)));
        recent.onclick=()=>ctx.openDraft(ctx.active);
      }
      recent.lastChild.onclick=null;
      const rows=current[3].filter(d=>matches(d,term));
      const order=$('order');order.value=p.order||'time';order.disabled=filter==='recent';
      const rank=d=>p.manual.indexOf(key(d))+1||Infinity;
      if (!order.disabled) rows.sort((a,b)=>Number(p.pins.includes(key(b)))-Number(p.pins.includes(key(a)))||
        (order.value==='title'?nameOf(a).localeCompare(nameOf(b),'zh'):order.value==='custom'?rank(a)-rank(b):edited(b).localeCompare(edited(a))));
      shelf.replaceChildren();shelf.classList.toggle('dense',!!p.dense);
      icon($('density'),p.dense?'list-collapse':'list',p.dense?'显示摘要':'紧凑列表');
      if (!rows.length) shelf.append(el('p',term?'没有匹配的笔记':'这里暂时没有笔记','desk-empty'));
      for (const d of rows) {
        const row=el('div',null,'note-row'), id=key(d);
        const inBin=filter==='trash', pin=p.pins.includes(id), star=p.stars.includes(id);
        const title=el('button',null,'row-title');
        title.append(el('strong',nameOf(d)),el('small',[published(d)?'已发布':d.cloud?'云端草稿':'本机草稿',...topics(d),edited(d).slice(0,10)].filter(Boolean).join(' · ')));
        if (!p.dense && intro(d)) title.append(el('span',intro(d)));
        title.onclick=()=>inBin?recycle(d):open(d);
        if (!inBin && !order.disabled) {
          const grip=tool('grip-vertical','拖动排序',()=>{});
          grip.draggable=true;
          grip.ondragstart=e=>{drag=id;e.dataTransfer.setData('text/plain',id);};
          grip.ondragend=()=>{drag=null;};
          row.ondragover=e=>{if (drag) e.preventDefault();};
          row.ondrop=e=>{
            if (!drag || drag===id) return;
            e.preventDefault();
            const ids=rows.map(key), to=ids.indexOf(id);
            ids.splice(ids.indexOf(drag),1);ids.splice(to,0,drag);
            p.manual=ids.concat(p.manual.filter(v=>!ids.includes(v)));
            p.order='custom';ctx.savePrefs();render();
          };
          row.append(grip);
        }
        row.append(title);
        if (inBin) row.append(tool('archive-restore','恢复',()=>recycle(d),'恢复'));
        else {
          const starBtn=tool('star',star?'取消收藏':'收藏',()=>toggle('stars',id));
          const pinBtn=tool('pin',pin?'取消置顶':'置顶',()=>toggle('pins',id));
          starBtn.classList.toggle('marked',star);pinBtn.classList.toggle('marked',pin);
          row.append(starBtn,pinBtn);
          if (d.id) row.append(tool('trash-2','移至本机回收站',()=>recycle(d)));
          else row.append(tool('square-pen','云端编辑',()=>open(d,true)));
        }
        shelf.append(row);
      }
      Field.icons();
    }
    function links(preview=false){
      ctx.flushEdit();
      const d=ctx.active,docs=all(), wrap=el('div'), refs=new Set();
      const targets=doc=>{
        const found=new Set();
        if (!doc.body) {
          for(const title of doc.links||[]) found.add(Field.unique(docs,title));
        } else Field.references(Field.markdown(doc.body),title=>{found.add(Field.unique(docs,title));});
        return found;
      };
      if (preview) {
        const article=el('article',null,'prose '+Field.kind(d.title,d.categories)),content=el('div');
        const html=Field.references(Field.markdown(d.body),title=>{
          const target=Field.unique(docs,title);
          if (!target) return;
          refs.add(target);
          return '<a href="#note-'+docs.indexOf(target)+'">'+title+'</a>';
        });
        content.innerHTML=Field.sanitize(Field.formatImages(html));
        article.append(el('h1',nameOf(d)),el('div',[d.date,...d.categories,...d.tags].join(' · '),'byline'),content);
        wrap.append(article);
        const box=ctx.dialog('发布预览',wrap);
        box.classList.add('reading-box');
        box.lastChild.textContent='返回编辑';
        content.onclick=e=>{
          const a=e.target.closest('a');if(!a)return;
          const hit=a.getAttribute('href')?.match(/^#note-(\d+)$/);
          if(hit && refs.has(docs[hit[1]])){e.preventDefault();box.close();open(docs[hit[1]]);}
          else {a.target='_blank';a.rel='noopener noreferrer';}
        };
        return;
      }
      const box=ctx.dialog('笔记链接',wrap);
      wrap.className='note-links';
      wrap.append(tool('plus','插入链接',()=>{box.close();picker(true);},'插入链接'));
      const outgoing=targets(d);
      for (const [title,items] of [['当前引用',docs.filter(v=>outgoing.has(v))],['反向链接',docs.filter(v=>v!==d&&targets(v).has(d))]]) {
        wrap.append(el('h3',title+' · '+items.length));
        for (const v of items) wrap.append(tool('arrow-up-right',nameOf(v),()=>{box.close();open(v);},nameOf(v)));
      }
      Field.icons();
    }
    function appearance(){
      const style=document.body.style;
      style.setProperty('--page-width',(p.width||760)+'px');
      style.setProperty('--page-size',(p.size||17)+'px');
      style.setProperty('--page-line',p.line||1.9);
      style.setProperty('--page-font',p.serif?'var(--serif)':'var(--sans)');
    }
    function settings(){
      const wrap=el('div',null,'type-options');
      for (const [field,label,min,max,step,defaultVal] of [['width','正文宽度',540,1080,20,760],['size','字号',14,24,1,17],['line','行距',1.4,2.5,.1,1.9]]) {
        const row=el('label',label),input=el('input'),value=el('output');
        Object.assign(input,{type:'range',min,max,step,value:p[field]||defaultVal});
        value.value=input.value;
        input.oninput=()=>{value.value=input.value;p[field]=+input.value;appearance();ctx.savePrefs();};
        row.append(input,value);wrap.append(row);
      }
      const row=el('label','字体'),fonts=el('select');
      fonts.add(new Option('现代黑体','sans'));fonts.add(new Option('经典宋体','serif'));
      fonts.value=p.serif?'serif':'sans';
      fonts.onchange=()=>{p.serif=fonts.value==='serif';appearance();ctx.savePrefs();};
      row.append(fonts);wrap.append(row);
      ctx.dialog('写作排版',wrap);
    }
    const pendingKey='sleepy-edit';
    let edit=query.get('edit');
    function login(){
      render();
      if (edit && sessionStorage.getItem(pendingKey)!==edit) {
        sessionStorage.setItem(pendingKey,edit);
        location.assign('/auth/login');
      }
    }
    function posts(items){
      remote=items.map(item=>({source:item.path,title:item.name.replace(/\.md$/i,'')}));
      render();
      const requested=edit||sessionStorage.getItem(pendingKey);
      if (!requested || !ctx.cloudHost) return;
      sessionStorage.removeItem(pendingKey);
      edit=null;
      address(false);
      const found=items.find(v=>v.path===requested);
      if (found) ctx.openPost(found,$('quick'));
      else ctx.toast('未找到对应的仓库文章');
    }
    function start(){
      if (ctx.cloudHost) {
        document.querySelector('.wordmark').href=site;
        $('login').href='/auth/login';
      }
      else $('login').href=cloud+'?view=desk';
      icon($('toggle-sidebar'),'panel-left','文档树');
      icon($('more'),'ellipsis','更多操作');
      icon($('insert'),'plus','插入内容');
      $('insert').append('插入');
      for(const [name,label,action] of [['image','插入图片',ctx.pickImage],['link-2','插入笔记链接',()=>picker(true)],['table-2','插入表格',()=>ctx.insert('table')],['code-xml','插入代码块',()=>ctx.insert('code')]]){
        const button=tool(name,label,action);
        button.onmousedown=e=>e.preventDefault();
        $('insert').after(button);
      }
      $('go-desk').onclick=show;
      $('resume').onclick=()=>open(ctx.active);
      $('compose').onclick=()=>ctx.createDraft();
      $('density').onclick=()=>{p.dense=!p.dense;ctx.savePrefs();render();};
      $('find-doc').oninput=render;
      $('order').onchange=e=>{p.order=e.target.value;ctx.savePrefs();render();};
      $('quick').onclick=()=>picker();
      document.addEventListener('keydown',e=>{
        if ((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='p'&&!e.isComposing) {
          e.preventDefault();
          if (!document.querySelector('dialog[open]')) picker();
        }
      },true);
      const source=tool('code-xml','Markdown 源码',()=>{
        if (ctx.busy) return;
        ctx.toggleSource();
        source.setAttribute('aria-pressed',!src.hidden);
        source.title=src.hidden?'Markdown 源码':'返回可视编辑';
      });
      $('doc-tools').append(
        tool('link-2','笔记链接',()=>links()),
        tool('history','版本历史',history.show),
        tool('sliders-horizontal','文章属性',()=>{document.body.classList.toggle('properties');$('title').scrollIntoView({block:'center'});}),
        tool('settings-2','写作排版',settings),source,
        tool('eye','发布预览',()=>links(true)),
        tool('panel-right','大纲',()=>$('toggle-outline').click())
      );
      src.addEventListener('input',ctx.changed);
      appearance();
      track(ctx.active);
      if (visible(ctx.active)) history.checkpoint(ctx.active);
      if (query.get('new')) {
        if (visible(ctx.active)) ctx.createDraft();
        else $('title').focus();
        address(false);
      } else if (query.get('view')==='desk') show();
      fetch('/studio/catalog.json').then(r=>r.json()).then(items=>{catalog=items;render();}).catch(()=>ctx.toast('公开文章列表暂不可用'));
    }
    return {start,write,render,track,posts,login,checkpoint:history.checkpoint,forget:history.forget};
  }
  return {mount,tool,el};
})();
