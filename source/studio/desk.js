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
      const box = ctx.dialog('版本历史',wrap);
      box.classList.add('history-box');
      const describe = item => {
        const data = JSON.parse(item);
        return [data.title, data.date, data.categories.join(' / '),data.tags.join(' · '),data.published?'可发布':'草稿',data.body].join('\n').replace(/data:image\/[^)]+/g,'[本机图片]');
      };
      async function load(){
        const rows=await store(d.id);
        if(ctx.me && d.cloud)try{
          const remote=await ctx.api('/api/history?id='+encodeURIComponent(d.id));
          for(const r of remote)rows.push({cloud:true,at:Date.parse(r.updated),value:snapshot({...d,...r.payload})});
          rows.sort((a,b)=>b.at-a.at);
        }catch{box.firstChild.textContent='版本历史 · 仅本机';}
        return rows;
      }
      load().then(rows=>{
        rows = rows.filter(r=>r.value!==now);
        if (!rows.length) {wrap.textContent='暂无更早版本'; return;}
        rows.forEach((r,i)=>pick.add(new Option((r.cloud?'云端 · ':'本机 · ')+new Date(r.at).toLocaleString('zh-CN')+' · '+nameOf(JSON.parse(r.value)),i)));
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
    const src=$('source-body');
    for (const k of ['trash','stars','pins','tabs','manual','recent']) if (!Array.isArray(p[k])) p[k]=[];
    let catalog=[], remote=[], filter='all', drag=null;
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
    function address(){
      for (const param of ['edit','new','view'])query.delete(param);
      window.history.replaceState(null,'',location.pathname+(query.size?'?'+query:''));
    }
    let starsQueue=Promise.resolve(),starChange=0;
    function syncStars(id){
      if(!ctx.me)return;
      const enabled=p.stars.includes(id),current=++starChange;
      starsQueue=starsQueue.then(async()=>{
        let data=id?await ctx.api('/api/stars','PUT',{id,enabled}):await ctx.api('/api/stars');
        if(!id&&!p.starsMigrated){
          for(const old of p.stars)if(!data.stars.includes(old))data=await ctx.api('/api/stars','PUT',{id:old,enabled:true});
          p.starsMigrated=true;
        }
        if(current===starChange){p.stars=data.stars;ctx.savePrefs();render();}
      }).catch(()=>ctx.toast('云端收藏暂不可用，已保留本机设置。'));
    }
    function track(d){
      {
        let parent=StudioDocumentTree.parent(d);
        while(parent && folded.has(parent)){
          folded.delete(parent);
          const ancestor=ctx.drafts.find(item=>StudioDocumentTree.id(item)===parent);
          parent=ancestor&&StudioDocumentTree.parent(ancestor);
        }
        p.folded=[...folded];
      }
      p.trash=p.trash.filter(id=>id!==d.id);
      p.tabs=p.tabs.filter(id=>byId(id)&&(id===d.id||visible(byId(id))));
      if (!p.tabs.includes(d.id)) p.tabs.push(d.id);
      p.recent=[d.id,...p.recent.filter(id=>id!==d.id)].slice(0,30);
      ctx.savePrefs();
    }
    function open(d,edit=false) {
      if (ctx.busy) return;
      if (d.id) return ctx.openDraft(d);
      if (!edit && d.path) return lib.reference(d);
      const item=remote.find(item=>item.source===d.source);
      if (ctx.me && item) return ctx.openPost({path:item.source},$('quick'));
      location.assign(cloud+'?edit='+encodeURIComponent(d.source));
    }
    function toggle(field,id){
      p[field]=p[field].includes(id)?p[field].filter(v=>v!==id):[...p[field],id];
      ctx.savePrefs();
      if(field==='stars')syncStars(id);
      render();
    }
    function recycle(d){
      if (ctx.busy) return;
      const undo=p.trash.includes(d.id);
      if (!undo && d===ctx.active) {
        const other=ctx.visibleDrafts().find(v=>v!==d);
        if (other) ctx.openDraft(other);
        else ctx.createDraft({silent:true});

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
            if (next) open(next); else {track(d);$('search').focus();}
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
      return !term || [nameOf(d),...topics(d),...(d.tags||[]),d.desc,d.text,d.body].join('\n').toLowerCase().includes(term.toLowerCase());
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
    const lib=StudioLibrary.mount(ctx,{all,open,tool,el,nameOf,key});
    const folded=new Set(p.folded||[]);
    const pop=el('div',null,'leaf-menu');pop.hidden=true;document.body.append(pop);
    function dismiss(){pop.hidden=true;}
    document.addEventListener('pointerdown',e=>{if(!pop.contains(e.target))dismiss();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')dismiss();});
    $('drafts').onscroll=dismiss;
    function menu(d,btn){
      pop.replaceChildren();
      const id=key(d);
      const add=(glyph,title,fn)=>pop.append(tool(glyph,title,()=>{dismiss();fn();},title));
      if(filter==='trash')add('archive-restore','恢复笔记',()=>recycle(d));
      else {
        add('columns-2','在右侧阅读',()=>lib.reference(d));
        add('star',p.stars.includes(id)?'取消收藏':'收藏',()=>toggle('stars',id));
        add('pin',p.pins.includes(id)?'取消置顶':'置顶',()=>toggle('pins',id));
        if(d.id){
          add('file-plus-2','新建子文档',()=>{open(d);if(ctx.active===d)$('new-child').click();});
          add('trash-2','移至本机回收站',()=>recycle(d));
        }else add('square-pen','云端编辑',()=>open(d,true));
      }
      pop.hidden=false;Field.icons();
      const r=btn.getBoundingClientRect();
      pop.style.left=Math.max(8,Math.min(innerWidth-pop.offsetWidth-10,r.right-24))+'px';
      pop.style.top=Math.max(8,Math.min(innerHeight-pop.offsetHeight-10,r.bottom+3))+'px';
    }
    function render(){
      tabs();
      const docs=all(),nav=$('filters'),tree=$('drafts'),topic=$('collection');
      const groups=[
        ['all','files','全部笔记',docs],
        ['recent','clock','最近打开',p.recent.map(byId).filter(d=>d&&visible(d))],
        ['stars','star','收藏',docs.filter(d=>p.stars.includes(key(d)))],
        ['draft','pen-line','草稿',docs.filter(d=>!published(d))],
        ['published','globe','已发布',docs.filter(published)],
        ['trash','trash-2','回收站',ctx.drafts.filter(d=>p.trash.includes(d.id))]
      ];
      nav.replaceChildren();
      for(const [id,glyph,title,items] of groups){
        const button=tool(glyph,title,()=>{filter=id;$('search').value='';topic.value='';render();},title);
        button.setAttribute('aria-pressed',id===filter);
        button.append(el('small',String(items.length)));nav.append(button);
      }
      const prev=topic.value;
      topic.replaceChildren(new Option('文档树',''));
      for(const t of new Set(docs.flatMap(topics)))topic.add(new Option(t,t,false,t===prev));
      const q=$('search').value.trim(),bin=filter==='trash';
      const rows=groups.find(g=>g[0]===filter)[3].filter(d=>matches(d,q)&&(!topic.value||topics(d).includes(topic.value)));
      const order=$('order');order.value=p.order||'time';order.disabled=filter==='recent';
      const rank=d=>p.manual.indexOf(key(d))+1||Infinity;
      if(!order.disabled)rows.sort((a,b)=>Number(p.pins.includes(key(b)))-Number(p.pins.includes(key(a)))||
        (order.value==='title'?nameOf(a).localeCompare(nameOf(b),'zh'):order.value==='custom'?rank(a)-rank(b):edited(b).localeCompare(edited(a))));
      const top=tree.scrollTop;
      tree.replaceChildren();
      icon($('density'),p.summary?'list':'list-collapse',p.summary?'紧凑列表':'显示摘要');
      const nested=!q && filter==='all' && !topic.value;
      const nodes=nested?StudioDocumentTree.forest(rows.map(d=>({id:key(d),body:d.body,item:d}))):rows.map(item=>({doc:{item},children:[]}));
      function walk(branch,host){
        for(const {doc,children} of branch){
          const d=doc.item,id=key(d),row=el('div',null,'tree-row'),group=el('div',null,'branch');
          const toggle=tool('chevron-right','展开或收起',()=>{
            if(folded.has(id))folded.delete(id);else folded.add(id);
            p.folded=[...folded];ctx.savePrefs();render();
          });
          toggle.disabled=!children.length;
          group.hidden=folded.has(id);
          toggle.setAttribute('aria-expanded',!group.hidden);toggle.className='twist';
          const leaf=tool(children.length?(group.hidden?'folder':'folder-open'):published(d)?'globe':'file-text',nameOf(d),()=>{
            if(bin)return recycle(d);
            if(!d.id && d.path)return lib.reference(d);
            open(d);
          },nameOf(d));
          leaf.className='leaf';
          if(p.summary && intro(d))leaf.lastChild.append(el('small',intro(d)));
          const extra=tool(bin?'archive-restore':'ellipsis',bin?'恢复':'笔记操作',()=>bin?recycle(d):menu(d,extra));
          extra.className='leaf-more';
          row.classList.toggle('current',d===ctx.active);
          row.append(toggle,leaf);
          if(!bin && (p.pins.includes(id)||p.stars.includes(id))){
            const mark=el('i');mark.dataset.lucide=p.pins.includes(id)?'pin':'star';row.append(mark);
          }
          row.append(extra);
          row.oncontextmenu=e=>{e.preventDefault();menu(d,extra);};
          row.draggable=!bin&&!order.disabled;
          row.ondragstart=e=>{drag=id;e.dataTransfer.setData('text/plain',nameOf(d));};
          row.ondragend=()=>{drag=null;};
          row.ondragover=e=>{if(drag){e.preventDefault();row.classList.add('drop-line');}};
          row.ondragleave=()=>row.classList.remove('drop-line');
          row.ondrop=e=>{
            if(!drag)return;e.preventDefault();row.classList.remove('drop-line');
            const ids=rows.map(key),to=ids.indexOf(id);
            ids.splice(ids.indexOf(drag),1);ids.splice(to,0,drag);
            p.manual=ids.concat(p.manual.filter(v=>!ids.includes(v)));p.order='custom';ctx.savePrefs();render();
          };
          host.append(row);
          if(children.length){host.append(group);walk(children,group);}
        }
      }
      walk(nodes,tree);
      if(!rows.length)tree.append(el('p',q?'未找到匹配的笔记':'暂无笔记','tree-empty'));
      tree.scrollTop=top;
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
      else $('login').href=cloud;
      icon($('toggle-sidebar'),'panel-left','文档树');
      icon($('more'),'ellipsis','更多操作');
      icon($('insert'),'plus','插入内容');
      $('insert').append('插入');
      for(const [name,label,action] of [['image','插入图片',ctx.pickImage],['link-2','插入笔记链接',()=>picker(true)],['table-2','插入表格',()=>ctx.insert('table')],['code-xml','插入代码块',()=>ctx.insert('code')]]){
        const button=tool(name,label,action);
        button.onmousedown=e=>e.preventDefault();
        $('insert').after(button);
      }
      if(ctx.cloudHost)document.querySelector('.public-link').href=site;
      $('density').onclick=()=>{p.summary=!p.summary;ctx.savePrefs();render();};
      $('tree-settings').onclick=()=>{$('tree-options').hidden=!$('tree-options').hidden;};
      $('collection').onchange=render;
      $('fold-tree').onclick=()=>{
        if(folded.size) folded.clear();else for(const d of all())folded.add(key(d));
        p.folded=[...folded];ctx.savePrefs();render();
      };
      lib.start();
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
      } else if (query.has('view'))address();
      fetch('/studio/library.json').then(r=>r.json()).then(({library,uploads})=>{
        catalog=library;lib.uploads=uploads;render();
      }).catch(()=>ctx.toast('公开文章列表暂不可用'));
    }
    return {start,render,track,posts,login,syncStars,check:lib.check,checkpoint:history.checkpoint,forget:history.forget};
  }
  return {mount,tool,el};
})();
