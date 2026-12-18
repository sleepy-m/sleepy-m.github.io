'use strict';
function kind(title, topics = []) {
  const text = topics.join(' ') + ' ' + title;
  if (/随笔|读书|旅行|生活|散步|感想/.test(text)) return 'essay';
  if (/学习|笔记|手册|入门|写作|教程|指南/.test(text)) return 'study';
  return 'tech';
}
function imageStyle(alt) {
  const m = alt.match(/ \{width=(\d{1,3})%,align=(left|right|center)\}$/);
  return m ? {alt:alt.slice(0,m.index),width:Math.min(100,Math.max(10,+m[1])),align:m[2]} : {alt};
}
function unique(docs, title) {
  const matches = docs.filter(d => d.title?.trim() === title.trim());
  return matches.length === 1 ? matches[0] : null;
}
// Only plain text can become a note reference. Leave code and existing links intact.
function references(html, replace) {
  return html.replace(/<(pre|code|a|script|style|textarea|math)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<[^>]*>|[^<]+/gi, part =>
    part.startsWith('<') ? part : part.replace(/\[\[([^\[\]\n]{1,180})\]\]/g, (match,title) => replace(title.trim()) || match));
}
function formatImages(html) {
  return html.replace(/<img\b[^>]*>/gi, tag => tag.replace(/\balt="([^"]*)"/i, (attr,alt) => {
    const meta = imageStyle(alt);
    if (!meta.width) return attr;
    return 'alt="'+meta.alt+'" data-align="'+meta.align+'" style="width:'+meta.width+'%"';
  }));
}
module.exports = {kind, imageStyle, unique, references, formatImages};
