'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {kind, unique, references, imageStyle, formatImages} = require('../lib/notes');
const {readFileSync} = require('node:fs');
const {runInNewContext} = require('node:vm');

test('bulk replacement preserves structural metadata and embedded images', () => {
  const ctx={onmessage:null,postMessage:data=>{ctx.result=data;}};
  runInNewContext(readFileSync('source/studio/replace-worker.js','utf8'),ctx);
  const bodies=['<!-- studio-document {"id":"A"} -->\nA ![A](data:image/png;base64,AAA=)','a'];
  ctx.onmessage({data:{bodies,find:'A',replace:'$1',exact:true}});
  assert.equal(ctx.result.total,2);
  assert.equal(ctx.result.changes[0].after,'<!-- studio-document {"id":"A"} -->\n$1 ![$1](data:image/png;base64,AAA=)');
  ctx.onmessage({data:{bodies,find:'(A)',replace:'$1!',regex:true}});
  assert.equal(ctx.result.changes[1].after,'a!');
  ctx.onmessage({data:{bodies,find:'(',replace:'',regex:true}});
  assert.ok(ctx.result.error);
});

test('only unique note titles resolve; ambiguous or missing references remain text', () => {
  const docs=[{title:'随笔'},{title:'项目'},{title:'项目'}];
  const html='<p>[[ 随笔 ]] / [[项目]] / [[未发布]]</p>';
  assert.equal(references(html,s=>unique(docs,s)?.title),'<p>随笔 / [[项目]] / [[未发布]]</p>');
});

test('notes in code, links, attributes and comments are never rewritten', () => {
  const html='<pre><code>[[示例]]</code></pre><a href="[[网址]]">[[标题]]</a><!--[[标题]]--><img alt="[[图]]">';
  assert.equal(references(html,()=> 'bad'),html);
});

test('image metadata preserves Markdown alt text and limits CSS values', () => {
  assert.deepEqual(imageStyle('截图 {width=77%,align=right}'),{width:77,align:'right',alt:'截图'});
  assert.equal(formatImages('<img alt="图 {width=999%,align=center}">'),'<img alt="图" data-align="center" style="width:100%">');
  assert.equal(formatImages('<img alt="图 {width=10%,align=bad}">'),'<img alt="图 {width=10%,align=bad}">');
});

test('use the article topic for the reading layout', () => {
  assert.equal(kind('周末',['生活随笔']),'essay');
  assert.equal(kind('公式',['学习笔记']),'study');
  assert.equal(kind('C++'),'tech');
});
