'use strict';
window.StudioBlocks = {mount(ctx){
  const {el,tool}=StudioDesk;
  const root=document.querySelector('#editor'), slot=root.parentElement;
  const layer=el('div',null,'decorations');
  slot.append(layer);
  const bars=new Map();
  let selected=null,frame=0;
  const visible=node=>node?.isConnected && node.getClientRects().length;
  const codeOf=block=>block.querySelector('.vditor-ir__marker--pre code');
  const langOf=block=>block.querySelector('[data-type=code-block-info]').textContent.replace(/\u200b/g,'').trim();
  function editText(event) {
    if (event.isComposing || event.target.readOnly) return;
    const input=event.target, {value,selectionStart:a,selectionEnd:b}=input;
    const cmd=(event.metaKey||event.ctrlKey)&&event.shiftKey?({k:'delete',d:'duplicate'})[event.key.toLowerCase()]:
      event.ctrlKey&&event.altKey?({ArrowUp:'up',ArrowDown:'down'})[event.key]:null;
    let result;
    if (cmd) result=StudioEditing.editLines(value,a,b,cmd);
    else if (!event.ctrlKey && !event.metaKey) result=StudioEditing.editCode(value,a,b,event.key,event.shiftKey);
    if (!result) return;
    event.preventDefault();
    input.select();
    if (!document.execCommand('insertText',false,result.text)) {
      input.value=result.text;input.dispatchEvent(new Event('input'));
    }
    input.setSelectionRange(result.start,result.end);
  }
  document.querySelector('#source-body').addEventListener('keydown',editText);
  const langs=el('datalist');langs.id='languages';slot.append(langs);
  for(const name of ['javascript','typescript','python','cpp','c','java','go','rust','bash','powershell','json','yaml','html','css','sql','markdown','plaintext']) langs.append(new Option(name,name));
  function editBlock(block,languageOnly){
    const text=codeOf(block).textContent;
    const fields=el('div',null,'code-fields'),lang=el('input'),input=el('textarea'),apply=el('button','应用','primary');
    lang.value=langOf(block);lang.placeholder='语言';lang.autocomplete='off';lang.setAttribute('list','languages');
    lang.setAttribute('aria-label','代码语言');
    input.value=text.replace(/\n$/,'');input.spellcheck=false;input.ariaLabel='编辑代码';input.onkeydown=editText;
    fields.append(lang);
    if (!languageOnly) fields.append(input);
    fields.append(apply);
    const box=ctx.dialog(languageOnly?'切换语言':'编辑代码块',fields);
    if (!languageOnly) {box.classList.add('code-box');input.focus();}
    function save(){
      if (ctx.busy || !block.isConnected) return;
      if (!/^[\w.+#-]*$/.test(lang.value.trim())) {lang.setCustomValidity('请输入有效语言标识');lang.reportValidity();return;}
      const code=codeOf(block),info=block.querySelector('[data-type=code-block-info]');
      const language=lang.value.trim();
      info.textContent='\u200b'+language;
      code.textContent=languageOnly?text:input.value+'\n';
      const preview=block.querySelector('.vditor-ir__preview');
      preview.querySelector('code').textContent=code.textContent;
      code.className=preview.querySelector('code').className=language?'language-'+language:'';
      preview.dataset.render='2';
      box.close();
      signal(block);
    }
    lang.oninput=()=>lang.setCustomValidity('');
    box.onkeydown=e=>{
      if (!e.isComposing && e.key==='Enter' && e.target===lang) {e.preventDefault();save();}
      if ((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s') {e.preventDefault();save();}
    };
    apply.onclick=save;
  }
  function signal(node){
    const live=node.closest('.vditor-reset');
    live.focus({preventScroll:true});
    const range=document.createRange();
    // Keep the caret before Lute's terminal newline. A caret after it adds a blank line.
    const code=codeOf(node);
    if (code?.firstChild) range.setStart(code.firstChild,Math.max(0,code.textContent.length-1));
    else range.selectNodeContents(node);
    range.collapse(!!code);
    const sel=getSelection();sel.removeAllRanges();sel.addRange(range);
    live.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertReplacementText'}));
    ctx.changed();schedule();
  }
  function build(block){
    const bar=el('div',null,'code-bar'),numbers=el('div',null,'numbers');
    numbers.ariaHidden='true';
    const collapse=tool('chevron-down','折叠代码',()=>{
      const hidden=block.classList.toggle('folded');
      collapse.style.transform=hidden?'rotate(-90deg)':'';
      collapse.title=hidden?'展开代码':'折叠代码';collapse.ariaLabel=collapse.title;
      schedule();
    });
    const lang=el('button');lang.title='切换语言';lang.onclick=()=>editBlock(block,true);
    const copy=tool('copy','复制代码',async()=>{
      try {await navigator.clipboard.writeText(codeOf(block).textContent);ctx.toast('已复制代码');}
      catch {ctx.toast('复制失败，请选中代码后复制');}
    });
    bar.append(collapse,lang,copy,tool('expand','独立编辑代码',()=>editBlock(block,false)));
    layer.append(bar,numbers);
    bars.set(block,{bar,numbers,lang});
  }
  // Position logical line numbers against the real text ranges, including wrapped lines.
  function lines(block,entry,base){
    const node=codeOf(block),rect=(visible(node)?node:block.querySelector('.vditor-ir__preview code')).getBoundingClientRect();
    const {numbers}=entry;
    numbers.hidden=block.classList.contains('folded')||!rect.width;
    if (numbers.hidden) return;
    numbers.style.left=(rect.left-base.left)+'px';
    numbers.style.top=(rect.top-base.top)+'px';
    if (entry.width===rect.width && entry.text===node.textContent) return;
    entry.width=rect.width;entry.text=node.textContent;
    numbers.replaceChildren();
    const rows=entry.text.replace(/\n$/,'').split('\n');
    const range=document.createRange(),first=node.firstChild;
    let offset=0,top=15;
    for (const [i,row] of rows.entries()){
      if (first?.nodeType===3 && first.length>=offset+1) {
        range.setStart(first,offset);range.setEnd(first,offset+1);
        const r=range.getBoundingClientRect();
        if (r.height) top=Math.round((r.top-rect.top-15)/24)*24+15;
      }
      const line=el('span',String(i+1));
      line.style.top=top+'px';numbers.append(line);
      offset+=row.length+1;top+=24;
    }
  }
  const controls=el('div',null,'image-tools'),handle=el('button',null,'image-grip');
  handle.title='拖动调整宽度';handle.ariaLabel=handle.title;
  layer.append(controls,handle);
  function display(img){
    const {align,width}=Field.imageStyle(img.alt);
    if (!width) return;
    img.style.width=width+'%';img.dataset.align=align;
  }
  function adjust(width,align){
    if (ctx.busy || !visible(selected)) return;
    const img=selected,wrap=img.closest('[data-type=img]'),meta=Field.imageStyle(img.alt);
    const alt=wrap.querySelectorAll('.vditor-ir__marker--bracket')[1];
    if (!alt) return;
    img.alt=alt.textContent=meta.alt+' {width='+width+'%,align='+align+'}';
    display(img);
    signal(wrap);
  }
  for (const [align,label] of [['left','左对齐'],['center','居中'],['right','右对齐']]) {
    controls.append(tool('align-'+align,label,()=>adjust(Field.imageStyle(selected.alt).width||75,align)));
  }
  controls.append(tool('expand','查看原图',()=>{
    const img=el('img');img.src=selected.src;
    const box=ctx.dialog('图片预览',img);box.classList.add('zoom-box');img.onclick=()=>box.close();
  }));
  handle.onpointerdown=e=>{
    if (!selected) return;
    e.preventDefault();
    const img=selected,start=e.clientX,initial=img.getBoundingClientRect().width;
    const container=img.closest('td,th,p,li')||root;
    const align=Field.imageStyle(img.alt).align||'left';
    handle.setPointerCapture(e.pointerId);
    let width;
    handle.onpointermove=ev=>{
      const delta=(ev.clientX-start)*(align==='right'?-1:align==='center'?2:1);
      width=Math.max(10,Math.min(100,Math.round((initial+delta)*100/container.clientWidth)));
      img.style.width=width+'%';schedule();
    };
    handle.onlostpointercapture=()=>{
      handle.onpointermove=null;
      if(width) adjust(width,align);
    };
  };
  document.addEventListener('pointerdown',e=>{
    if (layer.contains(e.target)) return;
    selected=e.target.closest('#editor [data-type=img] img');
    schedule();
  },true);
  function position(){
    frame=0;
    layer.hidden=!visible(root);
    if (layer.hidden) return;
    const base=slot.getBoundingClientRect();
    for (const [block,{bar,numbers}] of bars) if (!root.contains(block)){
      bar.remove();numbers.remove();bars.delete(block);
    }
    let added=false;
    for(const block of root.querySelectorAll('.vditor-ir [data-type=code-block]')){
      if (!codeOf(block)) continue;
      if (!bars.has(block)) {build(block);added=true;}
      const entry=bars.get(block),rect=block.getBoundingClientRect();
      Object.assign(entry.bar.style,{top:(rect.top-base.top)+'px',left:(rect.left-base.left)+'px',width:rect.width+'px'});
      entry.lang.textContent=langOf(block)||'纯文本';
      lines(block,entry,base);
    }
    for (const img of root.querySelectorAll('[data-type=img] img')) display(img);
    controls.hidden=handle.hidden=!visible(selected);
    if (!controls.hidden) {
      const r=selected.getBoundingClientRect();
      controls.style.top=(r.top-base.top-38)+'px';
      controls.style.left=Math.max(0,Math.min(base.width-150,r.left-base.left))+'px';
      handle.style.top=(r.bottom-base.top-9)+'px';
      handle.style.left=((selected.dataset.align==='right'?r.left:r.right)-base.left-9)+'px';
    }
    if (added) Field.icons();
  }
  function schedule(){if(!frame) frame=requestAnimationFrame(position);}
  new ResizeObserver(schedule).observe(root);
  new MutationObserver(schedule).observe(root,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['class']});
  root.addEventListener('load',schedule,true);
  Field.icons();schedule();
}};
