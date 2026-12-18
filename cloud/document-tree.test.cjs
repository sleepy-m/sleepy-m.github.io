const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const scope={window:{}};vm.runInNewContext(fs.readFileSync('source/studio/document-tree.js','utf8'),scope);const T=scope.window.StudioDocumentTree;
const doc=(id,parent=null)=>({id,title:id,body:T.stamp('正文',id,parent)});
test('parent relations survive body serialization and editor whitespace',()=>{const d=doc('child','parent');assert.equal(T.id(d),'child');assert.equal(T.parent(d),'parent');assert.equal(T.parent({...d,id:'different-api-id'}),'parent');assert.equal(T.stamp(d.body,'child',null).match(/studio-document/g).length,1);});
test('tree nests children and grandchildren',()=>{const tree=T.forest([doc('a'),doc('b','a'),doc('c','b')]);assert.equal(tree.length,1);assert.equal(tree[0].children[0].children[0].doc.id,'c');});
test('orphan and cyclic documents remain visible',()=>{assert.equal(T.forest([doc('x','missing')]).length,1);assert.equal(T.forest([doc('a','b'),doc('b','a')]).length,2);});
test('self and descendants cannot be chosen as parents',()=>{const a=doc('a'),b=doc('b','a'),c=doc('c','b');assert.deepEqual([...T.descendants(a,[a,b,c])].sort(),['a','b','c']);});
test('conflict backups with duplicated document IDs remain visible',()=>{const a=doc('a'),backup={...a,id:'backup',title:'备份'};assert.equal(T.forest([a,backup]).length,2);});
test('folders survive reparenting without treating a note with content as a folder',()=>{
 const folder={id:'f',body:T.stamp('','f',null,true)};
 folder.body=T.stamp(folder.body,'f','p');
 assert.equal(T.folder(folder),true);
 assert.equal(T.parent(folder),'p');
 assert.equal(T.folder({...folder,body:folder.body+'正文'}),false);
 assert.equal(T.folder({...folder,path:'source/_posts/note.md'}),false);
});
test('moves reject cycles and keep descendants attached to the moved root',()=>{
 const a=doc('a'),b=doc('b','a'),c=doc('c','b'),d=doc('d'),docs=[a,b,c,d];
 assert.equal(T.destination(a,a,'inside',docs),undefined);
 assert.equal(T.destination(a,c,'inside',docs),undefined);
 assert.equal(T.destination(a,b,'before',docs),undefined);
 assert.equal(T.destination(c,null,'inside',docs),null);
 assert.equal(T.destination(d,c,'after',docs),'b');
 a.body=T.stamp(a.body,'a',T.destination(a,d,'inside',docs));
 assert.equal(T.forest(docs)[0].children[0].children[0].children[0].doc,c);
 assert.equal(T.content(a.body),'正文');
});
test('manual placement works in both directions without changing the input',()=>{
 const order=['a','b','c','d'];
 assert.deepEqual([...T.orderAround(order,'a','c','before')],['b','a','c','d']);
 assert.deepEqual([...T.orderAround(order,'d','b','after')],['a','b','d','c']);
 assert.deepEqual(order,['a','b','c','d']);
});
