'use strict';
// Catalogue requests use fixed public origins. The browser receives data only, never external markup.
const meta=require('./metadata');
const {isId,readRanges}=require('./records');
const config=require('./config');
const site='https://www.themoviedb.org', image='https://image.tmdb.org/t/p/';
const cache=new Map(),pending=new Map(),cards=new Map();
const hour=3600000;
function keep(map,key,value,limit){
 map.delete(key);map.set(key,value);
 if(map.size>limit)map.delete(map.keys().next().value);
}
async function reuse(key,ttl,fn){
 const prior=cache.get(key);
 if(prior&&prior.until>Date.now())return prior.value;
 if(pending.has(key))return pending.get(key);
 if(pending.size>=16)throw Error('Please wait for the current searches to finish.');
 const job=Promise.resolve().then(fn).then(value=>{
   keep(cache,key,{until:Date.now()+ttl,value},200);return value;
 }).catch(e=>{if(prior)return prior.value;throw e;}).finally(()=>pending.delete(key));
 pending.set(key,job);return job;
}
async function get(url,format='html',ms=8500,depth=0){
 const u=new URL(url);
 if(u.protocol!=='https:'||!['www.themoviedb.org','v3-cinemeta.strem.io','api.tvmaze.com'].includes(u.hostname))throw Error('Unsupported provider.');
 const response=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(ms),headers:{
   accept:format==='html'?'text/html':'application/json','accept-language':'en-US,en;q=0.9'}});
 if(response.status>=300&&response.status<400&&depth<2&&response.headers.get('location')){
   const next=new URL(response.headers.get('location'),u);
   if(next.origin!==u.origin)throw Error('Unexpected redirect.');
   await response.body?.cancel();return get(next.href,format,ms,depth+1);
 }
 if(!response.ok)throw Error('Source unavailable.');
 let length=0;const parts=[];
 for await(const chunk of response.body){
  length+=chunk.length;if(length>3500000)throw Error('Unexpected response size.');
  parts.push(chunk);
 }
 const body=Buffer.concat(parts).toString('utf8');
 if(format==='json')return JSON.parse(body);
 if(/<html[^>]+\blang="(?!en\b)/i.test(body))throw Error('English listing unavailable.');
 return body;
}
function text(raw,limit=170){
 const entities={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ',ndash:'–',mdash:'—',hellip:'…'};
 return String(raw||'').slice(0,8000).replace(/<[^>]*>/g,' ').replace(/&(#\d+|#x[\da-f]+|\w+);/gi,(_,value)=>{
   if(value.startsWith('#')){
     const n=value[1]==='x'?parseInt(value.slice(2),16):Number(value.slice(1));
     return n>0&&n<=1114111?String.fromCodePoint(n):'';
   }
   return entities[value]||'';
 }).replace(/\s+/g,' ').trim().slice(0,limit);
}
const match=(s,re)=>re.exec(s)?.[1]||'';
const art=(path,size='w342')=>{const file=match(path||'',/\/([\w-]{5,90}\.(?:jpg|png|webp))$/);return file?image+size+'/'+file:''};
const code=(kind,num)=>(kind==='movie'?'dm':'ds')+num;
const year=value=>Number(match(String(value||''),/\b((?:18|19|20)\d{2})\b/))||null;
function card(kind,n,name,date,poster,summary){
 const title=text(name);
 if(!['movie','tv'].includes(kind)||!isId(n)||!title)return null;
 return {id:code(kind,n),tmdbId:Number(n),section:kind==='movie'?'movies':'tv',title,year:year(date),
         poster:art(poster),overview:text(summary,650),web:true,discovered:true,source:site+'/'+kind+'/'+n};
}
function parseList(body,wanted='all'){
 const rows=new Map();
 for(const chunk of body.split(/<div id="[0-9a-f]{24}" [^>]{0,600}data-object-id="[^"]+">/i).slice(1)){
   const [_,kind,n]=chunk.match(/href="\/(movie|tv)\/([1-9]\d{0,9})(?=[-"/?])/)||[];
   if(!n||wanted!=='all'&&wanted!==kind)continue;
   const scope=chunk.slice(0,8500);
   if(!scope.includes('data-media-type="'+kind+'"')||/data-media-adult="true"/i.test(scope))continue;
   const img=match(scope,/<img ([^>]+)>/);
   const name=match(img,/\balt="([^"]+)"/)||match(scope,/<h2[^>]*>([\s\S]{1,340}?)<\/h2>/);
   const row=card(kind,n,name,match(scope,/class="release_date[^"]*">([^<]+)/),match(img,/\bsrc="([^"]+)"/),match(scope,/<p>([^<]{1,2000})<\/p>/));
   if(row&&!rows.has(row.id))rows.set(row.id,row);
 }
 return [...rows.values()];
}
function seasons(body,n){
 if(!isId(n))return [];
 const parts=body.split(new RegExp('<h2[^>]*>\\s*<a[^>]*href="/tv/'+n+'(?:-[^/"]+)?/season/(\\d+)"','i'));
 const items=new Map();
 for(let j=1;j<parts.length;j+=2){
  const season=Number(parts[j]),last=Number(match(parts[j+1].slice(0,950),/\b(\d{1,4})\s+Episodes?\b/i));
  if(season>0&&last>0)items.set(season,{season,first:1,last});
 }
 return [...items.values()];
}
async function listing(kind,page=1,q=''){
 if(!['movie','tv','all'].includes(kind)||(!q&&kind==='all')||!Number.isInteger(page)||page<1||page>500)throw Error('Select a valid catalogue page.');
 const data=await reuse(JSON.stringify(['list',kind,page,q,meta.hasKey()]),q?10*60000:2*hour,async()=>{
  if(meta.hasKey())try{
    const r=await meta.tmdb(q?'/search/'+(kind==='all'?'multi':kind):'/discover/'+kind,
       {page,include_adult:'false',...(q?{query:q}:{sort_by:'popularity.desc'})});
    const items=(r.results||[]).filter(x=>!x.adult).map(x=>card(x.media_type||kind,x.id,x.title||x.name,x.release_date||x.first_air_date,x.poster_path,x.overview)).filter(Boolean);
    return {items,more:page<Math.min(r.total_pages||1,500),source:'TMDB API'};
  }catch{}
  const suffix=page===1?'':(q?'&':'?')+'page='+page;
  const path=q?'/search'+(kind==='all'?'':'/'+kind)+'?query='+encodeURIComponent(q):'/'+kind;
  const source=await get(site+path+suffix);
  const items=parseList(source,kind);
  if(!items.length&&(!q&&page===1||!/<title>[^<]+Movie Database/i.test(source)))throw Error('Listing unavailable.');
  return {items,more:page<500&&items.length>=20,source:'TMDB'};
 });
 for(const t of data.items)keep(cards,t.id,t,2500);
 return data;
}
function detailsFromPage(body,kind,n){
 const name=match(body,/property="og:title"\s+content="([^"]+)"/);
 const poster=match(body,/property="og:image"\s+content="([^"]+)"/);
 const v=card(kind,n,name,match(body,/class="tag release_date">\((\d{4})/),poster,match(body,/property="og:description"\s+content="([^"]+)/));
 if(!v||/data-media-adult="true"/.test(body.slice(0,2600)))throw Error('Title unavailable.');
 v.genres=[...new Set([...body.matchAll(/href="\/genre\/\d+[^"]*">([^<]+)<\/a>/g)].map(m=>text(m[1],48)))].slice(0,5);
 v.backdrop=art(match(body,/background-image:\s*url\(['"]([^'"]+)['"]\)/),'w1280');
 v.runtime=text(match(body,/<span class="runtime">\s*([^<]+)/),36);
 return v;
}
function parseId(id){
 const m=/^d(m|s)([1-9]\d{0,9})$/.exec(id);
 if(!m)throw Error('Invalid catalogue ID.');
 return [m[1]==='m'?'movie':'tv',Number(m[2])];
}
async function details(id){
 const [kind,n]=parseId(id);
 return reuse('item-'+id+'-'+meta.hasKey(),4*hour,async()=>{
  let data,ranges=[];
  if(meta.hasKey())try{
   const v=await meta.tmdb('/'+kind+'/'+n);
   if(v.adult||v.id!==n)throw Error('Title unavailable.');
   data=card(kind,n,v.title||v.name,v.release_date||v.first_air_date,v.poster_path,v.overview);
   if(data)Object.assign(data,{genres:(v.genres||[]).map(g=>text(g.name,48)),runtime:v.runtime?v.runtime+' min':'',backdrop:art(v.backdrop_path,'w1280')});
   ranges=(v.seasons||[]).filter(s=>s.season_number>0&&s.episode_count>0).map(s=>({season:s.season_number,first:1,last:s.episode_count}));
  }catch{}
  const path=site+'/'+kind+'/'+n;
  if(!data||kind==='tv'&&!ranges.length){
   const [info,episodes]=await Promise.allSettled([get(path),kind==='tv'?get(path+'/seasons'):Promise.resolve('')]);
   if(info.value)try{data=detailsFromPage(info.value,kind,n)}catch{}
   if(episodes.value)ranges=seasons(episodes.value,n);
  }
  data=data||cards.get(id);
  if(!data)throw Error('Could not load this title. Check your connection or add its TMDB ID.');
  if(kind==='tv'&&!ranges.length)throw Error('No verified episode list yet. Use Add title to enter the season and episodes.');
  return {...data,ranges:kind==='tv'?readRanges(ranges):[],refreshed:Date.now()};
 });
}
// Catalogue partners are separate from playback servers. Never infer a TMDB ID from a similar title.
async function partner(name,q){
 return reuse(JSON.stringify([name,q]),15*60000,async()=>{
  const movies=name==='Cinemeta';
  const url=movies?'https://v3-cinemeta.strem.io/catalog/movie/top/search='+encodeURIComponent(q)+'.json':'https://api.tvmaze.com/search/shows?q='+encodeURIComponent(q);
  const r=await get(url,'json',6500);
  const out=[];
  for(const x of (movies?r.metas:r)||[]){
   const v=movies?x:x.show;
   if(!v)continue;
   const title=text(v.name);
   let link;
   if(movies){
     if(!/^tt\d{5,12}$/.test(v.imdb_id))continue;
     link='https://www.imdb.com/title/'+v.imdb_id+'/';
   }else{
     if(!/^https:\/\/www\.tvmaze\.com\/shows\/\d+\//.test(v.url))continue;
     link=v.url;
   }
   if(title)out.push({title,year:year(movies?v.releaseInfo:v.premiered),url:link,provider:name,section:movies?'movies':'tv'});
  }
  return out.slice(0,8);
 });
}
async function search(q,kind,page,bridge){
 if(!q||q.length>120||!['movie','tv','all'].includes(kind))throw Error('Enter a movie or series name.');
 const jobs=[['TMDB',listing(kind,page,q)]];
 if(bridge&&page===1){
  if(kind!=='tv')jobs.push(['Cinemeta',partner('Cinemeta',q)]);
  if(kind!=='movie')jobs.push(['TVmaze',partner('TVmaze',q)]);
 }
 const results=await Promise.allSettled(jobs.map(x=>x[1]));
 const missing=jobs.filter((_,i)=>results[i].status==='rejected').map(x=>x[0]);
 return {...(results[0].value||{items:[],more:false}),partners:results.slice(1).flatMap(r=>r.value||[]),missing};
}
async function availability(id){
 const [kind,num]=parseId(id),region=config.get().region||'NZ';
 const url=site+'/'+kind+'/'+num+'/watch?locale='+region;
 return reuse('offers-'+region+'-'+id,6*hour,async()=>{
  const options=new Map();
  if(meta.hasKey())try{
   const local=(await meta.tmdb('/'+kind+'/'+num+'/watch/providers')).results?.[region];
   for(const [type,label] of Object.entries({flatrate:'Stream',free:'Free',ads:'Ads',rent:'Rent',buy:'Buy'}))
     for(const r of local?.[type]||[])options.set(label+' '+r.provider_id,{type:label,name:text(r.provider_name,80)});
   return {url,region,offers:[...options.values()]};
  }catch{}
  const body=await get(url),start=body.indexOf('ott_title');
  if(start>=0&&new RegExp('uct_country='+region,'i').test(body)){
   const section=body.slice(start,start+85000);let type='';
   for(const line of section.matchAll(/<h3>(Stream|Free|Ads|Rent|Buy)<\/h3>|aria-label="(?:Watch|Rent|Buy) [^"]{1,340} on ([^"]{1,95})"/g)){
    if(line[1])type=line[1];
    else if(type){const name=text(line[2],80);options.set(type+' '+name,{type,name});}
   }
  }
  return {url,region,offers:[...options.values()]};
 });
}
function clearCache(){cache.clear();pending.clear();cards.clear();}
module.exports={listing,search,availability,details,parseList,seasons,parseId,clearCache};

