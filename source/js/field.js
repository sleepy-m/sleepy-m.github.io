'use strict';
(() => {
 const $=s=>document.querySelector(s),root=document.documentElement;
 const dialog=$('#finder'),input=$('#finder input');
 let notes;
 const typography=$('#reading');
 typography.hidden=!$('.prose');
 try{root.dataset.reading=localStorage.getItem('sleepy-reading')||'auto'}catch{}
 typography.onclick=()=>{
  const box=document.createElement('dialog');box.className='reading-options';
  for(const [mode,label] of [['auto','跟随文章'],['paper','极简纸张'],['journal','纸质书刊'],['docs','技术文档']]){
   const button=document.createElement('button');
   button.textContent=label;button.setAttribute('aria-pressed',root.dataset.reading===mode);
   button.onclick=()=>{root.dataset.reading=mode;try{localStorage.setItem('sleepy-reading',mode)}catch{} box.close()};
   box.append(button);
  }
  box.onclick=e=>{if(e.target===box)box.close()};
  box.onclose=()=>box.remove();document.body.append(box);box.showModal();
 };
 function results(){
  const query=input.value.toLowerCase().trim(),list=$('#finder section');
  list.replaceChildren();
  for(const d of notes.filter(d=>[d.title,...d.topics,d.text].join(' ').toLowerCase().includes(query)).slice(0,40)){
   const a=document.createElement('a');a.href='/'+d.path;a.textContent=d.title;list.append(a);
  }
  if(!list.children.length)list.textContent='没有找到匹配的笔记';
 }
 $('#find').onclick=async()=>{
  dialog.showModal();input.focus();input.select();
  try{notes??=await fetch('/notes.json').then(r=>r.json());results()}
  catch{$('#finder section').textContent='索引载入失败，请重试'}
 };
 $('#finder button').onclick=()=>dialog.close();
 input.oninput=()=>{if(notes)results()};
 input.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter')$('#finder a')?.click()};
 document.addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='p'&&!e.shiftKey){e.preventDefault();$('#find').click()}
 });
 for(const b of document.querySelectorAll('#filters button'))b.onclick=()=>{
  for(const t of b.parentNode.children)t.setAttribute('aria-pressed',String(t===b));
  for(const row of document.querySelectorAll('.note'))row.hidden=b!==b.parentNode.firstElementChild&&!JSON.parse(row.dataset.topics).includes(b.textContent);
 };
 const toc=$('#toc'),heads=[...document.querySelectorAll('#article :is(h2,h3,h4)')];
 if(toc&&heads.length){
  toc.textContent='本文目录';
  heads.forEach((h,i)=>{const a=document.createElement('a');h.id||='heading-'+i;a.href='#'+encodeURIComponent(h.id);a.textContent=h.textContent;if(h.tagName!=='H2')a.className='sub';toc.append(a)});
 }
 let current;
 function progress(){
  if(!$('#article'))return;
  $('#progress').style.width=Math.min(100,100*scrollY/Math.max(1,root.scrollHeight-innerHeight))+'%';
  if(!toc)return;
  const i=Math.max(0,heads.findLastIndex(h=>h.getBoundingClientRect().top<130));
  if(i!==current){current=i;toc.querySelector('.active')?.classList.remove('active');const a=toc.children[i];if(a){a.classList.add('active');toc.scrollTop=a.offsetTop-toc.clientHeight/3}}
 }
 window.addEventListener('scroll',progress,{passive:true});progress();
 for(const img of document.querySelectorAll('.prose img'))img.onclick=()=>{
  const box=document.createElement('dialog');box.className='zoom';box.append(img.cloneNode());box.onclick=()=>box.close();box.onclose=()=>box.remove();document.body.append(box);box.showModal();
 };
 for(const pre of document.querySelectorAll('.prose pre')){
  if(!pre.closest('.code-wrapper')){
   const wrap=document.createElement('div');wrap.className='code-wrapper';
   pre.before(wrap);wrap.append(pre);
  }
  const button=document.createElement('button');button.innerHTML='<i data-lucide="copy"></i>';button.title='复制代码';button.ariaLabel='复制代码';
  button.onclick=async()=>{try{await navigator.clipboard.writeText(pre.innerText);button.textContent='已复制'}catch{button.textContent='请手动复制'}setTimeout(()=>{button.innerHTML='<i data-lucide="copy"></i>';Field.icons()},1400)};
  pre.after(button);
 }
 function cover(){
  const canvas=$('[data-cover]');if(!canvas)return;
  const ctx=canvas.getContext('2d'),type=canvas.dataset.cover;
  const dark=getComputedStyle(root).colorScheme==='dark'||(root.dataset.theme!=='light'&&root.dataset.theme!=='dark'&&matchMedia('(prefers-color-scheme: dark)').matches);
  ctx.fillStyle=dark?'#1d302f':'#e8f0ea';ctx.fillRect(0,0,960,540);
  const pen=dark?'#90b9ae':'#38685b',mark=dark?'#f3ae7a':'#bb512c';
  ctx.lineWidth=1.25;ctx.strokeStyle=pen;
  if(type==='study'){
   for(let i=0;i<42;i++){
    ctx.globalAlpha=.09+i*.014;ctx.beginPath();
    for(let x=0;x<=960;x+=2)ctx.lineTo(x,258+102*Math.sin(x/128+i/25)+58*Math.sin(x/95-i/17)+i*4-70);
    ctx.stroke();
   }
   ctx.globalAlpha=1;ctx.font='italic 62px Georgia';ctx.fillStyle=pen;ctx.fillText('ƒ (x)  =  ∫  sin x  dx',65,115);
   ctx.font='26px Consolas';ctx.fillStyle=mark;ctx.fillText('01   /   FORMULA',634,495);
  }else if(type==='essay'){
   ctx.fillStyle=mark;ctx.beginPath();ctx.arc(665,169,79,0,2*Math.PI);ctx.fill();
   for(let i=0;i<36;i++){
    ctx.beginPath();ctx.globalAlpha=.75;for(let x=0;x<=960;x+=5)ctx.lineTo(x,316+82*Math.cos(x/151+i/15)+i*7+17*Math.sin(x/55+i/30));ctx.stroke();
   }
  }else{
   for(let j=0;j<30;j++){ctx.globalAlpha=.65;ctx.beginPath();for(let x=0;x<=960;x+=3)ctx.lineTo(x,14*j+67+98*Math.sin(x/148+j/11)+25*Math.sin(x/41));ctx.stroke()}
   ctx.globalAlpha=1;ctx.lineWidth=5;ctx.strokeStyle=mark;ctx.beginPath();ctx.moveTo(68,448);ctx.bezierCurveTo(300,405,468,98,876,92);ctx.stroke();
  }
  ctx.globalAlpha=1;
 }
 const photo=$('.cover img');if(photo){photo.onerror=()=>{photo.hidden=true;$('canvas').hidden=false};if(photo.complete&&!photo.naturalWidth)photo.onerror()}
 function theme(){
  const mode=root.dataset.theme||'paper',b=$('#theme');
  b.innerHTML='<i data-lucide="'+({paper:'monitor',light:'sun',dark:'moon'}[mode]||'monitor')+'"></i>';
  b.title='外观：'+({paper:'跟随系统',light:'浅色',dark:'深色'}[mode]||'跟随系统');Field.icons();cover()
 }
 $('#theme').onclick=()=>{const mode=root.dataset.theme=({light:'dark',dark:'paper',paper:'light'}[root.dataset.theme]||'light');theme();
  try{const key='sleepym-studio-prefs-v1';localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)||'{}'),theme:mode}))}catch{}
 };
 theme();matchMedia('(prefers-color-scheme: dark)').addEventListener('change',cover);
})();
