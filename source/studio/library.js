'use strict';
window.StudioLibrary={mount(ctx,{all,open,tool,el,nameOf,key}){
  const $=id=>document.getElementById(id);
  const panel=$('reference'), p=ctx.prefs, editor=$('editor');
  const html=d=>d.html||Field.formatImages(Field.markdown(d.body||''));
  const parsed=d=>new DOMParser().parseFromString(Field.sanitize(html(d)),'text/html');
  const command=(name,label,fn)=>tool(name,label,fn,label);
  const active=()=>{ctx.flushEdit();return ctx.active;};
  function form(tag,title){
    const node=el(tag);node.ariaLabel=title;node.placeholder=title;return node;
  }
  function closePanel(){
    panel.hidden=true;document.body.classList.remove('split');panel.replaceChildren();
  }
  function reference(doc){
    active();
    const docs=all().filter(d=>d.id||d.html);
    if(!docs.length)return ctx.toast('暂无可阅读的笔记');
    if(!docs.includes(doc))doc=docs.find(d=>d!==ctx.active)||docs[0];
    const bar=el('div',null,'reference-bar'),select=form('select','切换参考笔记'),body=el('article',null,'prose');
    for(const d of docs)select.add(new Option(nameOf(d),key(d),false,d===doc));
    function draw(){
      doc=docs[select.selectedIndex];
      const fragment=parsed(doc);
      for(const a of fragment.querySelectorAll('a')){
        a.target='_blank';a.rel='noopener noreferrer';
        if(ctx.cloudHost && a.getAttribute('href')?.startsWith('/'))a.href='https://sleepy-m.github.io'+a.getAttribute('href');
      }
      body.replaceChildren(el('h1',nameOf(doc)),...fragment.body.childNodes);
      body.scrollTop=0;
    }
    select.onchange=draw;
    bar.append(select,tool('square-pen','打开编辑',()=>{closePanel();open(doc,true);}),tool('x','关闭参考栏',closePanel));
    panel.replaceChildren(bar,body);panel.hidden=false;document.body.classList.add('split');
    if(innerWidth<=1100)ctx.closeSidebar();
    draw();Field.icons();
  }
  function replace(){
    active();
    const wrap=el('div',null,'replace-form'),find=form('input','查找内容'),to=form('input','替换为'),scope=form('select','查找范围');
    scope.add(new Option('当前笔记','one'));scope.add(new Option('全部可编辑笔记','all'));
    const flags=['正则表达式','区分大小写'].map(title=>{
      const label=el('label'),input=el('input');input.type='checkbox';label.append(input,title);return label;
    });
    const results=el('div',null,'results-preview'),preview=el('button','查找并预览','primary'),apply=el('button','应用替换','primary');
    wrap.append(find,to,scope,...flags,preview,results,apply);
    const box=ctx.dialog('查找和替换',wrap);
    let worker,timer,edits;
    function reset(){
      clearTimeout(timer);worker?.terminate();results.replaceChildren();apply.hidden=true;
    }
    reset();wrap.oninput=reset;box.addEventListener('close',reset);
    find.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter')preview.click();};
    preview.onclick=()=>{
      reset();
      const docs=scope.value==='one'?[active()]:ctx.visibleDrafts();
      const bodies=docs.map(d=>d.body);
      results.textContent='正在查找…';
      worker=new Worker('/studio/replace-worker.js');
      timer=setTimeout(()=>{reset();results.textContent='查找超时，请缩小范围';},2500);
      worker.onmessage=({data})=>{
        reset();
        if(data.error){results.textContent=data.error;return;}
        results.append(el('strong',data.changes.length+' 篇笔记 · '+data.total+' 处匹配'));
        edits=[];
        for(const {i,count,example,after} of data.changes){
          const doc=docs[i],before=bodies[i],row=el('details'),line=el('summary',nameOf(doc)+' · '+count+' 处');
          row.append(line,el('p',example));
          if(before!==after){
            edits.push({doc,before,after});
            const hide=text=>text.replace(/data:image\/[^)]+/g,'[图片]');
            const changes=Field.diffLines(hide(before),hide(after),{timeout:80});
            for(const part of changes||[{added:true,value:hide(after)}])if(part.added||part.removed)row.append(el('pre',part.value,part.added?'plus':'minus'));
          }
          results.append(row);
        }
        apply.hidden=!edits.length;apply.textContent='替换 '+edits.length+' 篇笔记';
      };
      worker.postMessage({bodies,find:find.value,replace:to.value,regex:flags[0].firstChild.checked,exact:flags[1].firstChild.checked});
    };
    apply.onclick=async()=>{
      if(!confirm('确认替换 '+edits.length+' 篇笔记的正文？不会直接发布。'))return;
      if(await ctx.updateBodies(edits)){box.close();ctx.toast('替换完成');}
    };
    find.focus();
  }
  function images(){
    const current=active(),target=ctx.imageTarget(),items=new Map();
    for(const url of tools.uploads)items.set(url,{alt:decodeURIComponent(url.split('/').pop()),refs:new Set()});
    for(const doc of all()){
      for(const img of parsed(doc).images){
        const url=img.getAttribute('src');if(!url)continue;
        if(!items.has(url))items.set(url,{alt:img.alt||'图片',refs:new Set()});
        items.get(url).refs.add(doc);
      }
    }
    const wrap=el('div'),grid=el('div',null,'image-grid'),filter=form('input','按图片或笔记搜索');
    const box=ctx.dialog('图片管理',wrap);box.classList.add('large-box');
    wrap.append(filter,command('plus','插入新图片',()=>{box.close();ctx.pickImage();}),grid);
    function render(){
      grid.replaceChildren();
      for(const [url,{alt,refs}] of items){
        const names=[...refs].map(nameOf);
        if(![alt,...names].join(' ').includes(filter.value.trim()))continue;
        const tile=el('section'),image=el('img'),details=el('details');
        image.src=url;image.alt=alt;image.loading='lazy';image.referrerPolicy='no-referrer';
        image.onclick=()=>{const big=image.cloneNode();ctx.dialog(alt,big).classList.add('zoom-box');};
        details.append(el('summary',refs.size+' 篇引用'));
        for(const d of refs)details.append(command('arrow-up-right',nameOf(d),()=>{box.close();reference(d);}));
        const insert=command('plus','插入',()=>{
          if(current!==ctx.active||ctx.busy)return;
          box.close();
          const md='!['+alt.replace(/[\[\]|\n]/g,'')+']('+url.replace(/\(/g,'%28').replace(/\)/g,'%29')+')';
          if(ctx.source){
            const src=$('source-body');src.setRangeText(md,src.selectionStart,src.selectionEnd,'end');
          }else ctx.insertImageAt(md,target);
          ctx.changed();
        });
        tile.append(image,el('strong',alt),details,insert);
        if(refs.has(current))tile.append(command('replace','替换本篇',()=>{
          const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp,image/gif';
          file.onchange=async()=>{
            const f=file.files[0];if(!f)return;
            if(f.size>1500000 || !/^image\/(png|jpeg|webp|gif)$/.test(f.type))return alert('请使用 1.5 MB 以内的 PNG、JPEG、WebP 或 GIF 图片');
            const reader=new FileReader();
            reader.onload=async()=>{
              const before=current.body;
              const after=before.replace(/(!\[[^\]\n]*\]\()([^)\s]+)(?=[\s)])/g,(match,head,src)=>src===url?head+reader.result:match);
              if(after===before)return alert('此图片不是可直接替换的 Markdown 图片。');
              if(await ctx.updateBodies([{doc:current,before,after}])){box.close();ctx.toast('已替换当前笔记中的图片');}
            };
            reader.readAsDataURL(f);
          };
          file.click();
        }));
        grid.append(tile);
      }
      if(!grid.childElementCount)grid.textContent='暂无匹配的图片';
      Field.icons();
    }
    filter.oninput=render;render();
  }
  function graph(){
    const current=active(),docs=all(),wrap=el('div'),local=el('button','聚焦当前笔记'),stage=el('div',null,'graph-stage');
    wrap.append(local,stage);
    const box=ctx.dialog('知识关系图',wrap);box.classList.add('large-box');
    const edges=[];
    for(const d of docs){
      const targets=new Set(d.links||[]);
      if(d.body)Field.references(Field.markdown(d.body),title=>{targets.add(title);});
      const parent=StudioDocumentTree.parent(d);
      const others=[...targets].map(title=>Field.unique(docs,title));
      if(parent)others.push(docs.find(n=>StudioDocumentTree.id(n)===parent));
      for(const other of new Set(others))if(other && other!==d)edges.push([d,other]);
    }
    let focused=false;
    function draw(){
      stage.replaceChildren();
      const links=edges.filter(pair=>!focused||pair.includes(current));
      const nodes=(focused?[...new Set([current,...links.flat()])]:docs).map(d=>({d}));
      if(!nodes.length){stage.textContent='暂无笔记';return;}
      const width=Math.max(stage.clientWidth,Math.ceil(Math.sqrt(nodes.length))*160),height=Math.max(360,Math.ceil(Math.sqrt(nodes.length))*85);
      const cvs=el('canvas');cvs.width=width;cvs.height=height;stage.append(cvs);
      const g=cvs.getContext('2d');
      const network=links.map(([a,b])=>({source:nodes.find(n=>n.d===a),target:nodes.find(n=>n.d===b)}));
      Field.forceSimulation(nodes).force('link',Field.forceLink(network).distance(160))
        .force('charge',Field.forceManyBody().strength(-500)).force('collision',Field.forceCollide(74))
        .force('center',Field.forceCenter(width/2,height/2)).stop().tick(150);
      const normalize=(axis,size,pad)=>{
        const values=nodes.map(n=>n[axis]),min=Math.min(...values),max=Math.max(...values);
        for(const node of nodes)node[axis]=min===max?size/2:pad+(node[axis]-min)/(max-min)*(size-pad*2);
      };
      normalize('x',width,74);normalize('y',height,32);
      g.strokeStyle=getComputedStyle(stage).color;
      for(const {source:a,target:b} of network){g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke();}
      for(const {d,x,y} of nodes){
        const btn=tool(d===current?'pen-line':'file-text',nameOf(d),()=>{box.close();open(d);},nameOf(d));
        btn.className=d===current?'current':'';btn.style.left=x+'px';btn.style.top=y+'px';stage.append(btn);
      }
      Field.icons();
    }
    local.onclick=()=>{focused=!focused;local.textContent=focused?'全部笔记':'聚焦当前笔记';draw();};draw();
  }
  async function check(publishing=false){
    const doc=active(), issues=[], paths=new Set(), docs=all().filter(d=>d.path||d.source);
    const wrap=el('div','正在检查…','check-results'),box=ctx.dialog('发布前检查',wrap);
    const result=new Promise(resolve=>box.addEventListener('close',()=>resolve(box.returnValue==='publish')));
    if(!doc.title)issues.push('标题为空');
    let level=1;
    for(const t of Field.parse(doc.body)){
      if(t.type==='heading_open'){
        const next=+t.tag[1];
        if(next>level+1)issues.push('第 '+(t.map[0]+1)+' 行：标题跨级 H'+level+' → H'+next);
        level=next;
      }
    }
    Field.references(html(doc),title=>{if(!Field.unique(docs,title))issues.push('没有唯一的公开笔记：'+title);});
    const fragment=parsed(doc);
    let external=0;
    for(const n of fragment.querySelectorAll('a,img')){
      const url=n.getAttribute(n.tagName==='A'?'href':'src')||'';
      if(!url){issues.push('缺少地址：'+(n.alt||n.textContent||'图片'));continue;}
      if(/^(data:|mailto:|tel:|#)/.test(url))continue;
      if(/^(https?:)?\/\//.test(url) && !url.startsWith('https://sleepy-m.github.io/')){external++;continue;}
      const path=url.replace(/^https:\/\/sleepy-m.github.io/,'').split(/[?#]/)[0];
      if(!path.startsWith('/')){issues.push('请确认相对路径：'+path);continue;}
      if(ctx.cloudHost&&!/^\/(uploads|studio|vendor)\//.test(path)){
        if(!docs.some(d=>'/'+d.path===path)&&path!=='/')issues.push('需核实站内地址：'+path);
      }else paths.add(path);
    }
    await Promise.all([...paths].map(async path=>{
      try{
        const url=new URL(path,location.origin);
        if(url.origin!==location.origin || !await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(3500)}).then(r=>r.ok))issues.push('站内资源不可用：'+path);
      }catch{issues.push('未能验证：'+path);}
    }));
    if(box.open){
      wrap.replaceChildren(el('strong',issues.length?issues.length+' 项待确认':'未发现问题'));
      for(const issue of issues)wrap.append(el('p',issue));
      if(external)wrap.append(el('p',external+' 个外部地址未验证可达性'));
      if(publishing){
        const publish=el('button',issues.length?'仍然发布':'确认发布','primary');
        publish.onclick=()=>box.close('publish');wrap.append(publish);
      }
    }
    return result;
  }
  function blocks(){
    const handle=tool('grip-vertical','段落操作',()=>{}),menu=el('div',null,'leaf-menu');
    handle.className='block-grip';handle.style.touchAction='none';handle.hidden=menu.hidden=true;
    document.body.append(handle,menu);
    let block,drag,target;
    const locate=node=>node.closest?.('#editor .vditor-ir .vditor-reset > :is(p,h1,h2,h3,h4,h5,h6,blockquote,ul,ol)');
    function hide(){handle.hidden=menu.hidden=true;}
    function change(action,to){
      if(!block?.isConnected || ctx.busy || ctx.source)return;
      const doc=active(),before=ctx.readBody(),root=block.parentElement;
      const children=[...root.children].filter(n=>n.hasAttribute('data-block'));
      const tokens=Field.parse(before).filter(t=>t.level===0 && t.map && !t.type.endsWith('_close'));
      const lines=before.split('\n');
      const start=children.indexOf(block),token=tokens[start];
      if(children.length!==tokens.length || !token || token.tag!==block.localName){
        ctx.toast('此复合段落请在源码中调整');return;
      }
      const [a,b]=token.map,source=lines.slice(a,b);
      if(action==='move'){
        const dest=tokens[children.indexOf(to)];
        if(!dest || dest===token)return;
        const after=dest.map[0]>a;
        const at=after?dest.map[1]:dest.map[0];
        lines.splice(a,b-a);
        lines.splice(after?at-(b-a):at,0,'',...source,'');
      }else if(action==='duplicate')lines.splice(b,0,'',...source);
      else if(action==='copy'){
        navigator.clipboard.writeText(source.join('\n')).then(()=>ctx.toast('已复制段落'),()=>ctx.toast('剪贴板不可用'));
        return;
      }else{
        const plain=source.map(line=>line.replace(/^ {0,3}(#{1,6}\s+|>\s?)/,''));
        lines.splice(a,b-a,...plain.map((line,i)=>action==='>'?'> '+line:i===0?action+line:line));
      }
      ctx.checkpoint(doc,true);
      const scroll=scrollY;
      ctx.setBody(lines.join('\n'));ctx.changed();window.scrollTo(0,scroll);hide();
    }
    editor.addEventListener('pointermove',e=>{
      if(!menu.hidden || drag || e.pointerType==='touch')return;
      block=locate(e.target);
      if(!block || block.getBoundingClientRect().top<94){hide();return;}
      const rect=block.getBoundingClientRect();
      handle.hidden=false;handle.style.left=(rect.left-30)+'px';handle.style.top=rect.top+'px';
    });
    handle.onclick=()=>{
      if(suppressMenu){suppressMenu=false;return;}
      if(!block?.isConnected)return;
      menu.replaceChildren();
      const options=[['copy','复制 Markdown','copy'],['file-plus-2','创建副本','duplicate']];
      if(block.matches('p,h1,h2,h3,h4,h5,h6,blockquote'))options.push(['align-left','正文',''],['heading-2','二级标题','## '],['quote','引用','>']);
      for(const [glyph,label,action] of options)menu.append(command(glyph,label,()=>{menu.hidden=true;change(action);}));
      menu.hidden=false;menu.style.left=handle.style.left;menu.style.top=Math.min(innerHeight-menu.offsetHeight-8,handle.getBoundingClientRect().bottom)+'px';Field.icons();
    };
    let suppressMenu=false;
    const clear=()=>{target?.classList.remove('drop-above','drop-below');target=null;};
    handle.onpointerdown=e=>{
      if(e.button!==0)return;
      suppressMenu=false;
      const start=e.clientY;
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove=move=>{
        if(!drag&&Math.abs(move.clientY-start)<5)return;
        drag=true;clear();
        target=locate(document.elementFromPoint(move.clientX,move.clientY)||editor);
        if(target&&target!==block)target.classList.add(block.compareDocumentPosition(target)&4?'drop-below':'drop-above');
      };
      handle.onpointerup=()=>{
        if(drag&&target&&target!==block)change('move',target);
        suppressMenu=drag;clear();drag=false;handle.onpointermove=null;
      };
      handle.onpointercancel=()=>{clear();drag=false;handle.onpointermove=null;};
    };
    window.addEventListener('scroll',hide,{passive:true});
    document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&!handle.contains(e.target))hide();});
    document.addEventListener('keydown',hide);
  }
  function start(){
    blocks();
    const toggle=$('immersive');
    const wake=()=>document.body.classList.remove('writing');
    let times=[];
    toggle.setAttribute('aria-pressed',p.fade!==false);
    toggle.onclick=()=>{p.fade=p.fade===false;toggle.setAttribute('aria-pressed',p.fade);ctx.savePrefs();wake();};
    document.addEventListener('input',e=>{
      if(p.fade===false||!e.target.closest('.editor-slot')||e.isComposing)return;
      times=times.filter(t=>Date.now()-t<1600);times.push(Date.now());
      if(times.length>=4)document.body.classList.add('writing');
    });
    for(const name of ['pointermove','pointerdown','focusin'])document.addEventListener(name,wake);
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape')wake();
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='h'&&!document.querySelector('dialog[open]')){
        e.preventDefault();replace();
      }
    },true);
    $('toolbox').append(tool('replace','查找和替换',replace),tool('images','图片管理',images),
      tool('network','知识关系图',graph),tool('columns-2','双栏阅读',()=>panel.hidden?reference():closePanel()));
    $('check-note').onclick=()=>check();
  }
  const tools={start,reference,check,uploads:[]};
  return tools;
}};
