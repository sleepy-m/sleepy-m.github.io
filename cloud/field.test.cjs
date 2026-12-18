'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {kind, unique, references, imageStyle, formatImages} = require('../lib/notes');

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
