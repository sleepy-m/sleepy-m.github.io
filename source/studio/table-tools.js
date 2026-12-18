'use strict';
// Markdown tables stay portable; editing controls live beside the active cell.
(() => {
 const marker=/^<!-- studio-table-layout (\{[^\n]*\}) -->\s*$/;
 function cells(line){return line.trim().replace(/^\|/,'').replace(/(?<!\\)\|$/,'').split(/(?<!\\)\|/).map(s=>s.trim());}
 function tables(source){
  const lines=source.split('\n'),found=[];let fence=null,offset=0;
  for(let i=0;i<lines.length;i++){
   const line=lines[i],fm=line.match(/^ {0,3}(`{3,}|~{3,})/);
   if(fm){if(!fence)fence=fm[1];else if(fm[1][0]===fence[0]&&fm[1].length>=fence.length)fence=null;offset+=line.length+1;continue;}
   if(fence){offset+=line.length+1;continue;}
   const next=lines[i+1];
   if(next&&line.includes('|')&&cells(next).every(s=>/^:?-+:?$/.test(s))&&cells(next).length===cells(line).length){
    const start=offset,rows=[cells(line)],align=cells(next);let j=i+2;
    while(j<lines.length&&lines[j].trim()&&lines[j].includes('|')){rows.push(cells(lines[j]));j++;}
    const width=align.length;for(const row of rows){while(row.length<width)row.push('');if(row.length>width)row.length=width;}
    let meta={},metaStart=start,previousIndex=i-1;while(previousIndex>=0&&!lines[previousIndex].trim())previousIndex--;
    const previous=lines[previousIndex]?.match(marker);
    if(previous){try{meta=JSON.parse(previous[1]);metaStart=start-lines.slice(previousIndex,i).reduce((n,s)=>n+s.length+1,0);}catch{}}
    found.push({start:metaStart,end:start+lines.slice(i,j).join('\n').length,rows,align,meta});
    offset+=lines.slice(i,j).reduce((n,s)=>n+s.length+1,0);i=j-1;
   }else offset+=line.length+1;
  }return found;
 }
 function normalizeSeparators(value){
  if(!value||!value.includes('|'))return value;
  return value.split('\n').map(line=>{
   if(!line.trim().startsWith('|'))return line;
   const parts=line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|');
   if(!parts.length||!parts.every(cell=>/^\s*:?-+:?\s*$/.test(cell)))return line;
   return '| '+parts.map(cell=>{const text=cell.trim();return(text.startsWith(':')?':':'')+'---'+(text.endsWith(':')?':':'');}).join(' | ')+' |';
  }).join('\n');
 }

 function serialize(rows,align,widths,heights){
  const escape=value=>String(value??'').replace(/\r?\n/g,'<br>').replace(/(?<!\\)\|/g,'\\|');
  const line=row=>'| '+row.map(escape).join(' | ')+' |';
  const rule=value=>(value.startsWith(':')?':':'')+'---'+(value.endsWith(':')?':':'');
  return'<!-- studio-table-layout '+JSON.stringify({widths,heights})+' -->\n'+[line(rows[0]),line(align.map(rule)),...rows.slice(1).map(line)].join('\n');
 }
 window.StudioTableTools={normalizeSeparators,tables,serialize,mount({root,getValue,setValue,onChange,isBusy,onImage}){
  const toolbar=document.createElement('div');toolbar.className='table-context-tools';toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','当前单元格的表格操作');toolbar.hidden=true;
  const handles=document.createElement('div');handles.className='table-column-handles';handles.setAttribute('role','group');handles.setAttribute('aria-label','表格行列选择与尺寸调整');
  document.body.append(toolbar,handles);
  let current={index:-1,row:0,col:0,table:null},anchor=null,selected={r0:0,r1:0,c0:0,c1:0},selectionKind='cell',layoutTimer=0,placeTimer=0,dragging=false,selectionDrag=null,handleTable=null,handleList=[];
  const visibleTables=()=>[...root.querySelectorAll('table')].filter(table=>table.getClientRects().length);
  function domTableIndex(table){return visibleTables().indexOf(table);}
  function cellAt(node){
   const cell=node?.closest?.('td,th'),table=cell?.closest('table');
   if(!cell||!root.contains(table))return null;
   const index=domTableIndex(table);if(index<0)return null;
   return{index,row:cell.parentElement.rowIndex,col:cell.cellIndex,table,cell};
  }
  function selectionCell(){
   const selection=getSelection();if(!selection?.rangeCount)return null;
   let node=selection.anchorNode;if(node?.nodeType===3)node=node.parentElement;
   return cellAt(node);
  }
  function choose(hit){
   if(!hit)return;
   const inside=selected.index===hit.index&&hit.row>=selected.r0&&hit.row<=selected.r1&&hit.col>=selected.c0&&hit.col<=selected.c1;
   if(!inside){anchor={index:hit.index,row:hit.row,col:hit.col};selected={index:hit.index,r0:hit.row,r1:hit.row,c0:hit.col,c1:hit.col};selectionKind='cell';}
   current={index:hit.index,row:hit.row,col:hit.col,table:hit.table};place();
  }
  function paintSelection(table){
   for(const row of table.rows)for(const cell of row.cells)cell.classList.remove('studio-table-selected');
   if(selected.index!==current.index)return;
   for(let row=selected.r0;row<=selected.r1;row++)for(let col=selected.c0;col<=selected.c1;col++)table.rows[row]?.cells[col]?.classList.add('studio-table-selected');
  }
  function selectHeader(spec,extendTo=spec.index){
   const table=handleTable,index=domTableIndex(table);if(!table||index<0)return;
   const axis=spec.axis==='select-row'?'row':'col';
   const row=axis==='row'?spec.index:clamp(current.row,0,table.rows.length-1);
   const col=axis==='col'?spec.index:clamp(current.col,0,(table.rows[0]?.cells.length||1)-1);
   current={index,row,col,table};
   selectionKind=axis==='row'?'rows':'columns';
   anchor={index,row:axis==='row'?spec.index:0,col:axis==='col'?spec.index:0};
   selected=axis==='row'
    ?{index,r0:Math.min(spec.index,extendTo),r1:Math.max(spec.index,extendTo),c0:0,c1:(table.rows[0]?.cells.length||1)-1}
    :{index,r0:0,r1:table.rows.length-1,c0:Math.min(spec.index,extendTo),c1:Math.max(spec.index,extendTo)};
   paintSelection(table);place();
  }
  function clamp(n,min,max){return Math.max(min,Math.min(max,n));}
  function dimensions(index,domTable){
   const parsed=tables(getValue())[index];
   const width=parsed?.align.length||domTable.rows[0]?.cells.length||1;
   const widths=Array.from({length:width},(_,i)=>clamp(Number(parsed?.meta.widths?.[i])||domTable.rows[0]?.cells[i]?.getBoundingClientRect().width||180,80,600));
   const heights=Array.from({length:domTable.rows.length},(_,i)=>clamp(Number(parsed?.meta.heights?.[i])||domTable.rows[i]?.getBoundingClientRect().height||56,44,500));
   return{widths,heights};
  }
  function writeTable(index,mutate,focus){
   if(isBusy())return false;
   const source=getValue(),items=tables(source),table=items[index];if(!table)return false;
   const rows=table.rows.map(row=>row.slice()),align=table.align.slice();
   let{widths,heights}=dimensions(index,visibleTables()[index]);
   const data={rows,align,widths,heights};mutate(data);
   if(!rows.length||!align.length)return false;
   while(heights.length<rows.length)heights.push(56);heights.length=rows.length;
   while(widths.length<align.length)widths.push(160);widths.length=align.length;
   for(const row of rows){while(row.length<align.length)row.push('');row.length=align.length;}
   const value=source.slice(0,table.start)+serialize(rows,align,widths,heights)+source.slice(table.end);
   setValue(value);onChange();
   current={index,row:clamp(focus.row,0,rows.length-1),col:clamp(focus.col,0,align.length-1),table:null};
   selectionKind='cell';
   anchor={index,row:current.row,col:current.col};selected={index,r0:current.row,r1:current.row,c0:current.col,c1:current.col};
   const next=visibleTables()[index];
   if(next){current.table=next;focusCell(next,current.row,current.col);place();}
   return true;
  }
  function focusCell(table,row,col){
   const cell=table.rows[row]?.cells[col];if(!cell)return;
   const roots=[...root.querySelectorAll('.vditor-ir .vditor-reset,.vditor-wysiwyg .vditor-reset,.vditor-sv .vditor-reset')];
   const editor=roots.find(node=>node.isConnected&&node.getClientRects().length&&node.isContentEditable)||roots.find(node=>node.isConnected&&node.getClientRects().length);
   editor?.focus({preventScroll:true});
   const range=document.createRange();range.selectNodeContents(cell);range.collapse(false);
   const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
   choose(cellAt(cell));
  }
  function makeButton(label,title,handler){
   const button=document.createElement('button');button.type='button';button.className='table-context-button';button.textContent=label;button.title=title;button.setAttribute('aria-label',title);
   button.addEventListener('mousedown',event=>event.preventDefault());button.addEventListener('click',handler);return button;
  }
  async function copyText(text){
   try{await navigator.clipboard.writeText(text);return true;}catch{
    const selection=getSelection(),saved=selection?.rangeCount?selection.getRangeAt(0).cloneRange():null,focused=document.activeElement;
    const field=document.createElement('textarea');field.value=text;field.style.cssText='position:fixed;opacity:0;pointer-events:none';document.body.append(field);field.select();
    const copied=document.execCommand('copy');field.remove();focused?.focus({preventScroll:true});
    if(saved&&saved.startContainer.isConnected){selection.removeAllRanges();selection.addRange(saved);}
    return copied;
   }
  }
  // Vditor's generated inline handlers are blocked by the studio CSP. Use one
  // delegated handler for mouse and keyboard, without weakening that policy.
  root.addEventListener('click',async event=>{
   const button=event.target.closest?.('.vditor-copy span');if(!button||!root.contains(button))return;
   const code=button.closest('.vditor-ir__preview')?.querySelector('code');if(!code)return;
   event.preventDefault();event.stopImmediatePropagation();
   const copied=await copyText(code.textContent);
   button.setAttribute('aria-label',copied?'已复制':'复制失败，请选中代码后复制');
   setTimeout(()=>{if(button.isConnected)button.setAttribute('aria-label','复制代码');},1800);
  },true);
  root.addEventListener('keydown',event=>{
   if(!['Enter',' '].includes(event.key)||!event.target.matches?.('.vditor-copy span'))return;
   event.preventDefault();event.stopImmediatePropagation();event.target.click();
  },true);
  function selectionBounds(){
   if(current.table?.isConnected){
    const cells=[...current.table.querySelectorAll('.studio-table-selected')];
    if(cells.length){
     const rows=cells.map(cell=>cell.parentElement.rowIndex),cols=cells.map(cell=>cell.cellIndex);
     return{index:current.index,r0:Math.min(...rows),r1:Math.max(...rows),c0:Math.min(...cols),c1:Math.max(...cols)};
    }
   }
   if(selected.index===current.index)return selected;
   return{r0:current.row,r1:current.row,c0:current.col,c1:current.col};
  }
  async function copyRows(){
   const parsed=tables(getValue())[current.index];if(!parsed)return;
   const b=selectionBounds(),r0=selectionKind==='rows'?b.r0:current.row,r1=selectionKind==='rows'?b.r1:current.row;
   const matrix=parsed.rows.slice(r0,r1+1);
   await copyMatrix(matrix);
  }
  async function copyColumns(){
   const parsed=tables(getValue())[current.index];if(!parsed)return;
   const b=selectionBounds(),c0=selectionKind==='columns'?b.c0:current.col,c1=selectionKind==='columns'?b.c1:current.col;
   const matrix=parsed.rows.map(row=>row.slice(c0,c1+1));
   await copyMatrix(matrix);
  }
  async function copySelection(){
   const parsed=tables(getValue())[current.index];if(!parsed)return;
   const b=selectionBounds(),matrix=parsed.rows.slice(b.r0,b.r1+1).map(row=>row.slice(b.c0,b.c1+1));
   await copyMatrix(matrix);
  }
  async function copyMatrix(matrix){
   const text=matrix.map(row=>row.join('\t')).join('\n');
   const escape=value=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
   const html='<table><tbody>'+matrix.map(row=>'<tr>'+row.map(cell=>'<td>'+escape(cell)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
   try{await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([text],{type:'text/plain'}),'text/html':new Blob([html],{type:'text/html'})})]);}
   catch{await copyText(text);}
  }
  const copyRange=makeButton('复制选区','将高亮的行、列或单元格区域复制为表格',copySelection);
  const copyRow=makeButton('复制行','选择行头圆点后复制选中行；否则复制当前行',copyRows);
  const copyColumn=makeButton('复制列','选择列头圆点后复制选中列；否则复制当前列',copyColumns);
  const addRow=makeButton('＋ 行 ↓','在当前行下方插入一行',()=>writeTable(current.index,data=>{data.rows.splice(current.row+1,0,data.align.map(()=>''));data.heights.splice(current.row+1,0,56);current.row++;},{get row(){return current.row;},get col(){return current.col;}}));
  const addCol=makeButton('＋ 列 →','在当前列右侧插入一列',()=>writeTable(current.index,data=>{const at=current.col+1;data.align.splice(at,0,'---');data.widths.splice(at,0,160);data.rows.forEach(row=>row.splice(at,0,''));current.col=at;},{get row(){return current.row;},get col(){return current.col;}}));
  const deleteRow=makeButton('删行','删除当前行（表头行会保留）',()=>writeTable(current.index,data=>{if(current.row>0){data.rows.splice(current.row,1);data.heights.splice(current.row,1);current.row--; }},{get row(){return current.row;},get col(){return current.col;}}));
  const deleteCol=makeButton('删列','删除当前列',()=>writeTable(current.index,data=>{if(data.align.length>1){data.align.splice(current.col,1);data.widths.splice(current.col,1);data.rows.forEach(row=>row.splice(current.col,1));current.col=Math.max(0,current.col-1);}},{get row(){return current.row;},get col(){return current.col;}}));
  const position=document.createElement('span');position.className='table-context-position';position.setAttribute('aria-live','polite');
  const image=makeButton('插入图片','在当前单元格插入图片',()=>onImage?.());
  toolbar.append(image,copyRange,copyRow,copyColumn,addRow,addCol,deleteRow,deleteCol,position);
  const menu=document.createElement('div');menu.className='cell-menu';menu.hidden=true;
  document.body.append(menu);
  const clear=makeButton('清空选区','清空所选单元格',()=>{
   const b=selectionBounds();
   writeTable(current.index,data=>{
    for(let i=b.r0;i<=b.r1;i++)data.rows[i].fill('',b.c0,b.c1+1);
   },{row:b.r0,col:b.c0});
  });
  for(const action of [image,copyRange,clear,addRow,addCol,deleteRow,deleteCol]){
   menu.append(makeButton(action.textContent,action.title,()=>{menu.hidden=true;action.click();}));
  }
  root.addEventListener('contextmenu',event=>{
   const hit=cellAt(event.target);if(!hit||isBusy()||event.shiftKey)return;
   event.preventDefault();focusCell(hit.table,hit.row,hit.col);choose(hit);paintSelection(hit.table);
   menu.hidden=false;
   menu.style.left=Math.min(event.clientX,innerWidth-menu.offsetWidth-8)+'px';
   menu.style.top=Math.max(4,Math.min(event.clientY,innerHeight-menu.offsetHeight-8))+'px';
  });
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))menu.hidden=true;});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')menu.hidden=true;});
  window.addEventListener('scroll',()=>{menu.hidden=true;},{passive:true});

  function applyWidths(table,widths){
   table.style.tableLayout='fixed';table.style.width=(widths.reduce((a,b)=>a+b,0)+2)+'px';table.style.maxWidth='none';
   for(const row of table.rows)for(let col=0;col<row.cells.length;col++)row.cells[col].style.width=(widths[col]||160)+'px';
  }
  function applyHeights(table,heights){for(let row=0;row<table.rows.length;row++)table.rows[row].style.height=(heights[row]||56)+'px';}
  function clearHandles(){handles.replaceChildren();handleTable=null;handleList=[];}
  function buildHandles(table,index,widths,heights){
   const head=table.rows[0];if(!head)return;
   const specs=[];
   for(let col=0;col<head.cells.length;col++)specs.push({key:'sc'+col,axis:'select-col',index:col});
   for(let row=0;row<table.rows.length;row++)specs.push({key:'sr'+row,axis:'select-row',index:row});
   for(let col=0;col<head.cells.length-1;col++)specs.push({key:'c'+col,axis:'x',index:col});
   for(let row=0;row<table.rows.length;row++)specs.push({key:'r'+row,axis:'y',index:row});
   if(handleTable!==table||handleList.map(item=>item.key).join(',')!==specs.map(item=>item.key).join(',')){clearHandles();handleTable=table;}
   const positionHandle=(handle,spec)=>{
    if(spec.axis==='select-col'){
     const cell=head.cells[spec.index].getBoundingClientRect();
     handle.style.left=(cell.left+cell.width/2-9)+'px';handle.style.top=(table.getBoundingClientRect().top-11)+'px';handle.style.width='18px';handle.style.height='18px';
    }else if(spec.axis==='select-row'){
     const row=table.rows[spec.index].getBoundingClientRect(),bounds=table.getBoundingClientRect();
     handle.style.left=(bounds.left-12)+'px';handle.style.top=(row.top+row.height/2-9)+'px';handle.style.width='18px';handle.style.height='18px';
    }else if(spec.axis==='x'){
     const edge=head.cells[spec.index].getBoundingClientRect(),bounds=table.getBoundingClientRect();
     handle.style.left=(edge.right-4)+'px';handle.style.top=bounds.top+'px';handle.style.height=bounds.height+'px';handle.style.width='9px';
    }else{
     const row=table.rows[spec.index],edge=row.getBoundingClientRect(),bounds=table.getBoundingClientRect();
     handle.style.left=bounds.left+'px';handle.style.top=(edge.bottom-4)+'px';handle.style.width=bounds.width+'px';handle.style.height='9px';
    }
   };
   if(handleList.length===specs.length){handleList.forEach((item,i)=>positionHandle(item.element,specs[i]));return;}
   for(const spec of specs){
    const handle=document.createElement('button');handle.type='button';
    const isSelector=spec.axis==='select-col'||spec.axis==='select-row';
    handle.className=isSelector?'table-select-handle '+(spec.axis==='select-col'?'table-select-column':'table-select-row'):spec.axis==='x'?'table-column-handle':'table-row-handle';
    handle.title=spec.axis==='select-col'?`选择第 ${spec.index+1} 列（拖动可多选）`:spec.axis==='select-row'?`选择第 ${spec.index+1} 行（拖动可多选）`:spec.axis==='x'?'拖动调整列宽':'拖动调整行高';
    handle.setAttribute('aria-label',spec.axis==='select-col'?`选择第 ${spec.index+1} 列`:spec.axis==='select-row'?`选择第 ${spec.index+1} 行`:spec.axis==='x'?`拖动调整第 ${spec.index+1} 列宽`:`拖动调整第 ${spec.index+1} 行高`);
    if(!isSelector){handle.setAttribute('aria-orientation',spec.axis==='x'?'vertical':'horizontal');handle.setAttribute('role','separator');}
    positionHandle(handle,spec);handles.append(handle);handleList.push({key:spec.key,element:handle});
    if(isSelector){
     handle.onpointerdown=event=>{
      event.preventDefault();event.stopPropagation();selectionDrag={axis:spec.axis,start:spec.index,table,index};selectHeader(spec);
     };
     handle.onclick=event=>{if(event.detail===0)selectHeader(spec);};
     continue;
    }
    handle.onpointerdown=event=>{
     event.preventDefault();event.stopPropagation();dragging=true;
     const start=spec.axis==='x'?event.clientX:event.clientY;
     const values=spec.axis==='x'?widths.slice():heights.slice(),next=values.slice(),initial=values[spec.index];
     const move=moveEvent=>{
      if(!dragging)return;
      const point=spec.axis==='x'?moveEvent.clientX:moveEvent.clientY;
      next[spec.index]=clamp(initial+point-start,spec.axis==='x'?80:44,spec.axis==='x'?600:500);
      if(spec.axis==='x')applyWidths(table,next);else applyHeights(table,next);
      positionHandle(handle,spec);
     };
     const finish=()=>{
      if(!dragging)return;dragging=false;
      document.removeEventListener('pointermove',move,true);document.removeEventListener('mousemove',move,true);
      document.removeEventListener('pointerup',finish,true);document.removeEventListener('mouseup',finish,true);
      writeTable(index,data=>{if(spec.axis==='x')data.widths=next.slice();else data.heights=next.slice();},{row:current.row,col:current.col});
     };
     document.addEventListener('pointermove',move,true);document.addEventListener('mousemove',move,true);
     document.addEventListener('pointerup',finish,true);document.addEventListener('mouseup',finish,true);
    };
    handle.onkeydown=event=>{
     const horizontal=spec.axis==='x',positive=horizontal?'ArrowRight':'ArrowDown',negative=horizontal?'ArrowLeft':'ArrowUp';
     if(event.key!==positive&&event.key!==negative)return;event.preventDefault();
     const values=horizontal?widths.slice():heights.slice();
     values[spec.index]=clamp(values[spec.index]+(event.key===positive?10:-10),horizontal?80:44,horizontal?600:500);
     if(horizontal){applyWidths(table,values);writeTable(index,data=>{data.widths=values.slice();},{row:current.row,col:current.col});}
     else{applyHeights(table,values);writeTable(index,data=>{data.heights=values.slice();},{row:current.row,col:current.col});}
    };
   }
  }
  function selectionHandleAtPoint(event){
   const element=document.elementFromPoint(event.clientX,event.clientY)?.closest?.('.table-select-handle');
   if(!element||!handles.contains(element)||!selectionDrag)return;
   const item=handleList.find(entry=>entry.element===element);
   if(!item||!item.key.startsWith(selectionDrag.axis==='select-row'?'sr':'sc'))return;
   const next=Number(item.key.slice(2));
   if(Number.isInteger(next))selectHeader({axis:selectionDrag.axis,index:selectionDrag.start},next);
  }
  function finishSelectionDrag(){selectionDrag=null;document.removeEventListener('pointermove',selectionHandleAtPoint,true);document.removeEventListener('pointerup',finishSelectionDrag,true);document.removeEventListener('pointercancel',finishSelectionDrag,true);}
  function place(){
   if(isBusy()||!current.table?.isConnected){toolbar.hidden=true;clearHandles();return;}
   const table=current.table,rect=table.getBoundingClientRect();
   if(!rect.width||!rect.height){toolbar.hidden=true;clearHandles();return;}
   const rowCount=table.rows.length,colCount=table.rows[0]?.cells.length||1;
   current.row=clamp(current.row,0,rowCount-1);current.col=clamp(current.col,0,colCount-1);
   deleteRow.disabled=current.row===0;deleteCol.disabled=colCount<=1;
   const b=selected.index===current.index?selected:{r0:current.row,r1:current.row,c0:current.col,c1:current.col};
   const rows=b.r0===b.r1?`${b.r0+1} 行`:`第 ${b.r0+1}-${b.r1+1} 行`,cols=b.c0===b.c1?`${b.c0+1} 列`:`第 ${b.c0+1}-${b.c1+1} 列`;
   position.textContent=`${rows} · ${cols}`;
   copyRange.textContent=selectionKind==='rows'?'复制选中行':selectionKind==='columns'?'复制选中列':'复制选区';
   toolbar.hidden=false;toolbar.style.left=clamp(rect.left,8,innerWidth-toolbar.offsetWidth-8)+'px';toolbar.style.top=Math.max(8,rect.top-toolbar.offsetHeight-10)+'px';
   const {widths,heights}=dimensions(current.index,table);buildHandles(table,current.index,widths,heights);
   paintSelection(table);
  }
  function updateLayout(){
   if(isBusy())return;
   for(const button of root.querySelectorAll('.vditor-copy span')){
    button.removeAttribute('onclick');button.removeAttribute('onmouseover');
    button.setAttribute('role','button');button.tabIndex=0;
    if(!button.hasAttribute('aria-label')||button.getAttribute('aria-label')==='复制')button.setAttribute('aria-label','复制代码');
   }
   for(const inline of root.querySelectorAll('td [data-type="html-inline"],th [data-type="html-inline"]')){
    inline.classList.toggle('studio-cell-break',/^<br\s*\/?>$/i.test(inline.textContent.trim()));
   }
   for(const code of root.querySelectorAll('code[data-type="html-block"]')){
    const text=code.textContent.trim();
    if(text.match(marker)||/^<!-- studio-document \{[^\n]*\} -->$/.test(text))code.parentElement.classList.add('studio-table-meta');
    else if(text==='<!-- more -->')code.parentElement.classList.add('studio-more');
   }
   const parsed=tables(getValue()),visible=visibleTables();
   visible.forEach((table,index)=>{
    const meta=parsed[index]?.meta;if(!meta||!Array.isArray(meta.widths))return;
    const widths=meta.widths.map(value=>clamp(Number(value)||180,80,600));
    applyWidths(table,widths);
    for(let row=0;row<table.rows.length;row++)if(meta.heights?.[row])table.rows[row].style.height=clamp(Number(meta.heights[row])||56,44,500)+'px';
   });
   const active=visibleTables()[current.index];
   if(current.index>=0&&active){current.table=active;place();}
  }
  function schedulePlace(){clearTimeout(placeTimer);placeTimer=setTimeout(()=>{
   const hit=selectionCell();
   if(hit){if(selectionKind!=='cell')place();else choose(hit);return;}
   if(selectionDrag||dragging)return;
   current={index:-1,row:0,col:0,table:null};selectionKind='cell';toolbar.hidden=true;clearHandles();
  },40);}
  new MutationObserver(()=>{clearTimeout(layoutTimer);layoutTimer=setTimeout(updateLayout,100);}).observe(root,{childList:true,subtree:true,characterData:true});
  root.addEventListener('click',event=>{
   const hit=cellAt(event.target);
   if(hit){
    if(event.shiftKey&&anchor?.index===hit.index){selected={index:hit.index,r0:Math.min(anchor.row,hit.row),r1:Math.max(anchor.row,hit.row),c0:Math.min(anchor.col,hit.col),c1:Math.max(anchor.col,hit.col)};}
    else{anchor={index:hit.index,row:hit.row,col:hit.col};selected={index:hit.index,r0:hit.row,r1:hit.row,c0:hit.col,c1:hit.col};}
    selectionKind='cell';
    choose(hit);paintSelection(hit.table);
   }else{current={index:-1,row:0,col:0,table:null};anchor=null;selected={index:-1,r0:0,r1:0,c0:0,c1:0};selectionKind='cell';toolbar.hidden=true;clearHandles();}
  });
  root.addEventListener('focusin',event=>{const hit=cellAt(event.target);if(hit)choose(hit);});
  root.addEventListener('keyup',schedulePlace);
  document.addEventListener('pointerdown',event=>{
   if(!event.target.closest?.('.table-select-handle'))return;
   document.addEventListener('pointermove',selectionHandleAtPoint,true);document.addEventListener('pointerup',finishSelectionDrag,true);document.addEventListener('pointercancel',finishSelectionDrag,true);
  },true);
  root.addEventListener('keydown',event=>{
   if(event.key!=='Tab'||event.defaultPrevented||event.isComposing||isBusy())return;
   const hit=cellAt(event.target)||selectionCell();if(!hit)return;
   event.preventDefault();event.stopPropagation();
   const rowCount=hit.table.rows.length,colCount=hit.table.rows[0]?.cells.length||1;
   let index=hit.row*colCount+hit.col+(event.shiftKey?-1:1),total=rowCount*colCount;
   if(index<0)return;
   if(index>=total){writeTable(hit.index,data=>{data.rows.push(data.align.map(()=>''));data.heights.push(56);},{row:rowCount,col:0});return;}
   focusCell(hit.table,Math.floor(index/colCount),index%colCount);
  },true);
  root.addEventListener('paste',event=>{
   if(event.clipboardData?.files?.length)return;
   const hit=cellAt(event.target)||selectionCell(),text=event.clipboardData?.getData('text/plain')||'';
   if(!hit||!/[\t\n]/.test(text))return;
   event.preventDefault();
   const matrix=text.replace(/\r\n?/g,'\n').split('\n');if(matrix[matrix.length-1]==='')matrix.pop();
   const pasted=matrix.slice(0,200).map(line=>line.split('\t').slice(0,60));
   writeTable(hit.index,data=>{
    const maxCol=Math.min(60,Math.max(data.align.length,hit.col+Math.max(0,...pasted.map(row=>row.length))));
    while(data.align.length<maxCol){data.align.push('---');data.widths.push(160);data.rows.forEach(row=>row.push(''));}
    pasted.forEach((row,rowOffset)=>{
     const target=hit.row+rowOffset;while(data.rows.length<=target){data.rows.push(data.align.map(()=>''));data.heights.push(56);}
     row.forEach((value,colOffset)=>{if(hit.col+colOffset<data.align.length)data.rows[target][hit.col+colOffset]=value;});
    });
   },{row:Math.min(199,hit.row+pasted.length-1),col:Math.min(59,hit.col+Math.max(0,...pasted.map(row=>row.length))-1)});
  },true);
  document.addEventListener('selectionchange',schedulePlace);
  document.addEventListener('mousedown',event=>{if(toolbar.contains(event.target)||handles.contains(event.target)||root.contains(event.target))return;toolbar.hidden=true;clearHandles();});
  window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
  updateLayout();
 }};
})();
