'use strict';
// Run user-supplied regexes off-thread so the editor can terminate a slow match.
onmessage = ({data:{find,replace,regex,exact,bodies}}) => {
  try {
    if (!find) throw Error('请填写查找内容');
    const pattern=new RegExp(regex?find:find.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&'),exact?'gu':'giu');
    let total=0;
    const changes=[];
    for (const [i,before] of bodies.entries()){
      const parts=before.split(/(<!-- studio-(?:document|table-layout) .*? -->|data:image\/[\w+.-]+;base64,[a-z0-9+/=]+)/gi);
      let count=0,example;
      for(let j=0;j<parts.length;j+=2){
        const part=parts[j];
        for(const m of part.matchAll(pattern)){
          if(!m[0].length)throw Error('不支持匹配空字符串');
          if(++total>5000)throw Error('匹配超过 5000 处，请缩小范围');
          count++;
          example??=part.slice(Math.max(0,m.index-14),m.index+m[0].length+16);
        }
        if(regex && /\$[&\x60']/.test(replace))throw Error('请使用数字捕获组替换');
        parts[j]=part.replace(pattern,regex?replace:()=>replace);
        if(parts[j].length>2500000)throw Error('替换结果过长');
      }
      if(count)changes.push({i,count,example,after:parts.join('')});
    }
    postMessage({changes,total});
  }catch(e){postMessage({error:e.message});}
};
