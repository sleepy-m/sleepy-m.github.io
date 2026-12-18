'use strict';
(() => {
 const pattern=/^<!-- studio-document (\{[^\n]*\}) -->\s*(?:\n|$)/;
 function metadata(d){try{const value=JSON.parse((d.body||'').match(pattern)?.[1]||'{}');if(!value||typeof value!=='object'||Array.isArray(value))return {};return {folder:value.folder===true,id:typeof value.id==='string'&&value.id.length<=200?value.id:undefined,parent:typeof value.parent==='string'&&value.parent.length<=200?value.parent:null};}catch{return {};}}
 function id(d){return metadata(d).id||d.id;}
 function parent(d){return metadata(d).parent||null;}
 function folder(d){return !!d && !d.path && metadata(d).folder===true && !content(d.body).trim();}
 function content(body){return body.replace(pattern,'');}
 function stamp(body,docId,parentId,isFolder=metadata({body}).folder){
  const data={id:docId,parent:parentId||null};
  if(isFolder)data.folder=true;
  return '<!-- studio-document '+JSON.stringify(data)+' -->\n\n'+content(body);
 }
 // The order is global; hierarchy is determined exclusively by each item's parent.
 function orderAround(order,source,target,side){
  const result=order.filter(k=>k!==source);
  const at=result.indexOf(target);
  result.splice(at===-1||side==='inside'?result.length:at+Number(side==='after'),0,source);
  return result;
 }
 function destination(doc,target,side,docs){
  if(doc===target)return undefined;
  const next=target?(side==='inside'?id(target):parent(target)):null;
  if(next && descendants(doc,docs).has(next))return undefined;
  return next;
 }
 function descendants(doc,docs){const result=new Set([id(doc)]);let changed=true;while(changed){changed=false;for(const d of docs)if(result.has(parent(d))&&!result.has(id(d))){result.add(id(d));changed=true;}}return result;}
 function forest(docs){const nodes=new Map(),duplicates=[];for(const d of docs){if(!nodes.has(id(d)))nodes.set(id(d),{doc:d,children:[]});else duplicates.push({doc:d,children:[]});}const roots=[...duplicates];
  for(const n of nodes.values()){const seen=new Set([id(n.doc)]);let key=parent(n.doc),cycle=false;while(key&&nodes.has(key)){if(seen.has(key)){cycle=true;break;}seen.add(key);key=parent(nodes.get(key).doc);}const p=nodes.get(parent(n.doc));if(p&&!cycle)p.children.push(n);else roots.push(n);}return roots;
 }
 window.StudioDocumentTree={metadata,id,parent,stamp,forest,descendants,folder,content,orderAround,destination};
})();
