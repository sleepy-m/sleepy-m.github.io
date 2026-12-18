'use strict';
(() => {
 const pattern=/^<!-- studio-document (\{[^\n]*\}) -->\s*(?:\n|$)/;
 function metadata(d){try{const value=JSON.parse((d.body||'').match(pattern)?.[1]||'{}');if(!value||typeof value!=='object'||Array.isArray(value))return {};return {id:typeof value.id==='string'&&value.id.length<=200?value.id:undefined,parent:typeof value.parent==='string'&&value.parent.length<=200?value.parent:null};}catch{return {};}}
 function id(d){return metadata(d).id||d.id;}
 function parent(d){return metadata(d).parent||null;}
 function stamp(body,docId,parentId){return '<!-- studio-document '+JSON.stringify({id:docId,parent:parentId||null})+' -->\n\n'+body.replace(pattern,'');}
 function descendants(doc,docs){const result=new Set([id(doc)]);let changed=true;while(changed){changed=false;for(const d of docs)if(result.has(parent(d))&&!result.has(id(d))){result.add(id(d));changed=true;}}return result;}
 function forest(docs){const nodes=new Map(),duplicates=[];for(const d of docs){if(!nodes.has(id(d)))nodes.set(id(d),{doc:d,children:[]});else duplicates.push({doc:d,children:[]});}const roots=[...duplicates];
  for(const n of nodes.values()){const seen=new Set([id(n.doc)]);let key=parent(n.doc),cycle=false;while(key&&nodes.has(key)){if(seen.has(key)){cycle=true;break;}seen.add(key);key=parent(nodes.get(key).doc);}const p=nodes.get(parent(n.doc));if(p&&!cycle)p.children.push(n);else roots.push(n);}return roots;
 }
 window.StudioDocumentTree={metadata,id,parent,stamp,forest,descendants};
})();
