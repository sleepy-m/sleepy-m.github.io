'use strict';
const {kind, unique, formatImages, references} = require('../lib/notes');
const {buildSync} = require('esbuild');
const {readdirSync}=require('node:fs');
const {join}=require('node:path');
const helpers = hexo.extend.helper;
const date = new Intl.DateTimeFormat('sv-SE', {timeZone:hexo.config.timezone});
const clean = html => String(html || '').replace(/<!--[\s\S]*?-->|<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
function summary(post) {
  const topics = post.categories.map(c=>c.name);
  const image = post.cover || post.index_img || post.content.match(/<img\b[^>]*\bsrc="([^"]+)"/i)?.[1];
  return {title:post.title, topics, path:post.path, source:'source/'+post.source,
    kind:kind(post.title,topics), date:date.format(post.date.valueOf()),
    image:typeof image==='string' && /^(https:\/\/|\/(?!\/))/.test(image) ? image : '',
    desc:clean(post.description || post.excerpt || post.content).slice(0,92)};
}
let catalog, backlinks, articles;
hexo.extend.generator.register('field-assets',function(locals){
  const posts = locals.posts.toArray().sort((a,b)=>b.date-a.date || a.path.localeCompare(b.path,'en'));
  catalog=posts.map(summary); backlinks=new Map(); articles=new Map();
  for (const [i,post] of posts.entries()) {
    catalog[i].links=[];
    const content = references(formatImages(post.content), title=>{
      const target=unique(catalog,title);
      if(!target)return;
      catalog[i].links.push(target.title);
      if(target.path!==post.path) {
        if(!backlinks.has(target.path))backlinks.set(target.path,new Set());
        backlinks.get(target.path).add(post.path);
      }
      return '<a class="reference" href="/'+encodeURI(target.path)+'">'+title+'</a>';
    });
    articles.set(post.path,content);
  }
  const library=catalog.map((note,i)=>({...note,html:articles.get(note.path),text:clean(posts[i].content)}));
  const uploads=readdirSync(join(hexo.source_dir,'uploads'),{recursive:true,withFileTypes:true})
    .filter(file=>file.isFile() && /\.(png|jpe?g|webp|gif)$/i.test(file.name))
    .map(file=>'/uploads/'+join(file.parentPath,file.name).slice(join(hexo.source_dir,'uploads').length+1).split(/[\\/]/).map(encodeURIComponent).join('/'));
  const bundle=buildSync({entryPoints:['lib/browser.js'],bundle:true,minify:true,write:false,platform:'browser',target:'es2020'});
  return [{path:'vendor/field.js',data:bundle.outputFiles[0].text},
    {path:'studio/library.json',data:JSON.stringify({library,uploads})},
    {path:'studio/catalog.json',data:JSON.stringify(catalog)},
    {path:'notes.json',data:JSON.stringify(catalog.map((d,i)=>({...d,text:clean(posts[i].content)})))}];
});
helpers.register('fieldNotes',()=>catalog);
helpers.register('fieldSummary',summary);
helpers.register('fieldArticle',post=>articles.get(post.path)||formatImages(post.content));
helpers.register('fieldBacklinks',post=>catalog.filter(d=>backlinks.get(post.path)?.has(d.path)));
