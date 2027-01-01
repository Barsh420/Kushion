'use strict';
// Kushion's own player library: videos on your servers, free films from the
// Internet Archive, and public libraries (NASA, Prelinger Archives).
// Only these sources are played. Catalogue titles from TMDB use Where to watch.
const crypto=require('node:crypto');
const {JsonDoc}=require('./store');
const users=require('./users');

const lib=new JsonDoc('kushion-library.json',{videos:[],servers:[],hidden:[]});
const found=new JsonDoc('kushion-found.json',{});
const KINDS=['Movies','TV Shows'];
const VIDEO=/\.(m3u8|mp4|m4v|webm)$/i, RESCAN=10*60000;

/* ---------- Free films ----------
   Streamed from the Internet Archive. Two kinds only: films released under Creative
   Commons, and films from 1928 or earlier. */
const CC='Blender Foundation, Creative Commons Attribution', OLD='Public domain';
const FREE=[
 ['BigBuckBunny_124','Content/big_buck_bunny_720p_surround.mp4','Big Buck Bunny',2008,'Family,Animation',CC],
 ['Caminandes1LlamaDrama','01_llama_drama_1080p.mp4','Caminandes: Llama Drama',2013,'Family,Animation',CC],
 ['Caminandes2GranDillama','02_gran_dillama_1080p.mp4','Caminandes: Gran Dillama',2013,'Family,Animation',CC],
 ['CaminandesLlamigos','Caminandes_ Llamigos-1080p.mp4','Caminandes: Llamigos',2016,'Family,Animation',CC],
 ['spring_blenderopenmovie','Spring - Blender Open Movie - YouTube.mp4','Spring',2019,'Family,Animation',CC],
 ['silent-gertie-the-dinosaur','Gertie the Dinosaur.mp4','Gertie the Dinosaur',1914,'Family,Animation',OLD],
 ['Sintel','sintel-2048-stereo.mp4','Sintel',2010,'Animation,Adventure',CC],
 ['ElephantsDream','ed_1024.mp4','Elephants Dream',2006,'Animation',CC],
 ['silent-sherlock-jr-','Sherlock Jr..mp4','Sherlock Jr.',1924,'Comedy,Family',OLD],
 ['silent-one-week','One Week.mp4','One Week',1920,'Comedy,Family',OLD],
 ['The_General_Buster_Keaton','The_General.mp4','The General',1926,'Comedy,Adventure',OLD],
 ['steamboat-bill-jr_1928','steamboat-bill-jr_1928.ia.mp4','Steamboat Bill, Jr.',1928,'Comedy',OLD],
 ['le-voyage-dans-la-lune-1902-georges-melies','Le Voyage Dans La Lune - (1902) - Georges Méliès.ia.mp4','A Trip to the Moon',1902,'Family,Adventure',OLD],
 ['lost_world','lost_world.mp4','The Lost World',1925,'Adventure',OLD],
 ['Tears-of-Steel','tears_of_steel_720p.mp4','Tears of Steel',2012,'Adventure',CC],
 ['silent-the-great-train-robbery','The Great Train Robbery.mp4','The Great Train Robbery',1903,'Adventure',OLD],
 ['silent-the-phantom-of-the-opera','The Phantom of the Opera.mp4','The Phantom of the Opera',1925,'Spooky classics',OLD],
 ['silent-the-cabinet-of-dr-caligari','The Cabinet of Dr. Caligari.mp4','The Cabinet of Dr. Caligari',1920,'Spooky classics',OLD],
 ['silent-the-phantom-carriage','The Phantom Carriage.mp4','The Phantom Carriage',1921,'Spooky classics',OLD],
 ['silent-dr-jekyll-and-mr-hyde','Dr. Jekyll and Mr. Hyde.mp4','Dr. Jekyll and Mr. Hyde',1920,'Spooky classics',OLD]
].map(([item,file,title,year,rows,credit])=>({
 id:'free-'+item,free:true,title,year,rows:rows.split(','),credit:year+' · '+credit+' · Internet Archive',
 source:'https://archive.org/details/'+item,
 servers:[{name:'Internet Archive',url:'https://archive.org/download/'+item+'/'+file.split('/').map(encodeURIComponent).join('/')}]
}));
const FREE_ROWS={Family:'Family favourites',Comedy:'Silent comedy',Animation:'Animation',Adventure:'Adventure and sci-fi','Spooky classics':'Spooky classics'};

/* ---------- Helpers ---------- */
const str=(v,n)=>String(v??'').trim().slice(0,n);
const unesc=t=>{try{return decodeURIComponent(t)}catch{return t}};
const isUrl=u=>{try{const x=new URL(u);return ['http:','https:'].includes(x.protocol)&&!x.username&&!x.password}catch{return false}};
function folder(base){
 const u=new URL(str(base,500));
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Use an http:// or https:// folder address.');
 u.search='';u.hash='';if(!u.pathname.endsWith('/'))u.pathname+='/';
 return u.href;
}
const visible=(v,pid)=>!v.onlyMe||v.owner===pid;
const serversOf=v=>[...(v.servers||[]).map(({name,url})=>({name,url})),
 ...(v.path?lib.data.servers.filter(m=>!v.auto||m.files?.includes(v.path)).map(m=>({name:m.name,url:m.base+v.path.split('/').map(encodeURIComponent).join('/')})):[])];
function titleOf(path){
 const parts=path.split('/'),file=parts.pop().replace(VIDEO,'');
 const name=/^(master|index|playlist|manifest|video|stream)$/i.test(file)&&parts.length?parts.pop():file;
 return (/\s/.test(name)?name:name.replace(/[._]+/g,' ')).replace(/\s+/g,' ').trim().slice(0,80)||file;
}
const kindOf=path=>/(^|\/)(tv|tv shows|shows|series)\//i.test(path)||/\bS\d{1,2}[ ._-]?E\d{1,3}\b/i.test(path)?'TV Shows':'Movies';
function parseLinks(text){
 const out=[];
 for(const line of String(text||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean).slice(0,20)){
  const i=line.lastIndexOf('|'),name=i>=0?line.slice(0,i).trim():'',url=(i>=0?line.slice(i+1):line).trim();
  if(!isUrl(url))throw Error('Check this link: '+url.slice(0,80));
  out.push({name:str(name,40)||new URL(url).hostname,url:url.slice(0,1500)});
 }
 return out;
}

/* ---------- Automatic discovery on your servers ----------
   Reads the folder listings of the servers saved under My servers, and adds the
   video files it finds. It never looks outside those folders. */
async function page(url){
 const ctl=AbortSignal.timeout(10000);
 const r=await fetch(url,{signal:ctl,redirect:'follow',headers:{accept:'text/html'}});
 if(!r.ok)throw Error(r.status===403||r.status===404?'listing':'answer');
 if(!/html/i.test(r.headers.get('content-type')||''))throw Error('listing');
 let length=0;const parts=[];
 for await(const chunk of r.body){length+=chunk.length;if(length>4000000)throw Error('listing');parts.push(chunk)}
 return Buffer.concat(parts).toString('utf8');
}
async function listServer(base){
 const files=new Set(),seen=new Set([base]),queue=[[base,0]];
 while(queue.length&&seen.size<=300&&files.size<2000){
  const [dir,depth]=queue.shift();
  let html;
  try{html=await page(dir)}catch(e){if(depth)continue;throw e}
  const here=[];
  for(const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)){
   const raw=(m[1]??m[2]??m[3]??'').replace(/&amp;/g,'&');
   let u;try{u=new URL(raw,dir)}catch{continue}
   const link=u.origin+u.pathname;
   if(u.search||!link.startsWith(dir)||link===dir)continue;
   if(link.endsWith('/')){if(depth<5&&!seen.has(link)){seen.add(link);queue.push([link,depth+1])}}
   else if(VIDEO.test(link))here.push(link.slice(base.length).split('/').map(unesc).join('/'));
  }
  // A stream folder holds one playlist per quality. Keep only the main one.
  const lists=here.filter(p=>/\.m3u8$/i.test(p)),main=lists.find(p=>/(^|\/)(master|index|playlist|manifest)\.m3u8$/i.test(p));
  for(const p of here)if(!main||p===main||!lists.includes(p))files.add(p);
 }
 if(!files.size&&seen.size===1)throw Error('empty');
 return [...files].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
}
const busy=new Set();
async function scan(m){
 if(busy.has(m.id))return 0;busy.add(m.id);
 let added=0;
 try{
  const files=await listServer(m.base);m.files=files;m.problem='';
  const have=new Set([...lib.data.videos.map(v=>v.path).filter(Boolean),...lib.data.hidden]);
  const fresh=files.filter(p=>!have.has(p)).map(path=>({id:'k'+crypto.randomBytes(8).toString('hex'),title:titleOf(path),kind:kindOf(path),path,servers:[],auto:true,added:Date.now()}));
  added=fresh.length;lib.data.videos.push(...fresh);
 }catch(e){
  m.problem=e.message==='listing'?'This address doesn’t show a list of its files. Turn on folder listing, or add videos by file path.'
   :e.message==='empty'?'No video files found here.':'Couldn’t reach it. Check that it’s on and the address is right.';
 }finally{busy.delete(m.id)}
 m.at=Date.now();prune();lib.flush();
 return added;
}
// Drop discovered videos that are no longer on any saved server.
function prune(){lib.data.videos=lib.data.videos.filter(v=>!v.auto||lib.data.servers.some(m=>m.files?.includes(v.path)))}
async function scanAll(){let n=0;for(const m of [...lib.data.servers])if(Date.now()-(m.at||0)>RESCAN)n+=await scan(m);return n}

/* ---------- Public libraries ----------
   A fixed list. Results play in Kushion's own player. */
const HOSTS=['images-api.nasa.gov','images-assets.nasa.gov','archive.org'];
async function getJson(url){
 const u=new URL(url);
 if(u.protocol!=='https:'||!HOSTS.includes(u.hostname))throw Error('Unsupported library.');
 const r=await fetch(u,{signal:AbortSignal.timeout(12000),headers:{accept:'application/json'}});
 if(!r.ok)throw Error('HTTP '+r.status);
 const end=new URL(r.url||u.href);
 if(end.protocol!=='https:'||!(HOSTS.includes(end.hostname)||end.hostname.endsWith('.archive.org')))throw Error('Unexpected redirect.');
 return r.json();
}
const https=u=>{const x=new URL(u);x.protocol='https:';return x.href};
const PROVIDERS=[
 {key:'nasa',name:'NASA',start:'earth from space',
  async search(q){
   const j=await getJson('https://images-api.nasa.gov/search?media_type=video&page_size=12&q='+encodeURIComponent(q));
   return (j.collection?.items||[]).slice(0,12).filter(x=>x.data?.[0]?.nasa_id).map(x=>({ref:str(x.data[0].nasa_id,160),title:str(x.data[0].title,80),list:x.href,
    source:'https://images.nasa.gov/details/'+encodeURIComponent(x.data[0].nasa_id),credit:'NASA Image and Video Library'}));
  },
  async file(v){
   const u=new URL(https(v.list));
   if(u.hostname!=='images-assets.nasa.gov')throw Error('Unexpected address');
   const files=await getJson(u.href);
   const hit=['~medium.mp4','~large.mp4','~mobile.mp4','~small.mp4','~orig.mp4'].map(end=>files.find(f=>String(f).endsWith(end))).find(Boolean);
   if(!hit)throw Error('No playable file');
   const out=new URL(https(hit));
   if(out.hostname!=='images-assets.nasa.gov')throw Error('Unexpected address');
   return out.href;
  }},
 {key:'prelinger',name:'Prelinger Archives',start:'travel',
  async search(q){
   const words=q.replace(/[^\p{L}\p{N}]+/gu,' ').trim().toLowerCase();
   if(!words)return [];
   const j=await getJson('https://archive.org/advancedsearch.php?output=json&rows=12&fl[]=identifier&fl[]=title&q='+
    encodeURIComponent('collection:prelinger AND mediatype:movies AND title:('+words+')'));
   return (j.response?.docs||[]).filter(d=>/^[\w.-]{1,160}$/.test(d.identifier)).map(d=>({ref:d.identifier,title:str(d.title,80),
    source:'https://archive.org/details/'+encodeURIComponent(d.identifier),credit:'Prelinger Archives, via Internet Archive'}));
  },
  async file(v){
   const j=await getJson('https://archive.org/metadata/'+encodeURIComponent(v.ref));
   const mp4=(j.files||[]).filter(f=>/\.mp4$/i.test(f.name)&&f.private!=='true');
   const hit=mp4.find(f=>/h\.264/i.test(f.format))||mp4[0];
   if(!hit)throw Error('No playable file');
   return 'https://archive.org/download/'+encodeURIComponent(v.ref)+'/'+hit.name.split('/').map(encodeURIComponent).join('/');
  }}
];
const onlineId=(p,ref)=>'o'+p[0]+crypto.createHash('sha1').update(p+':'+ref).digest('hex').slice(0,16);
const searches=new Map(),pendingItems=new Map();
async function online(provider,q){
 const p=PROVIDERS.find(p=>p.key===provider);
 if(!p)throw Error('Choose NASA or Prelinger Archives.');
 const words=str(q,120).toLowerCase()||p.start,key=p.key+'|'+words,hit=searches.get(key);
 if(hit&&hit.until>Date.now())return hit.value;
 const items=(await p.search(words)).map(x=>{
  const id=onlineId(p.key,x.ref);
  pendingItems.set(id,{...x,id,provider:p.key,from:p.name});
  if(pendingItems.size>600)pendingItems.delete(pendingItems.keys().next().value);
  const kept=found.data[id];
  return {id,title:x.title,from:p.name,credit:x.credit,source:x.source,free:true,ready:!!kept};
 });
 const value={provider:p.key,name:p.name,items};
 searches.set(key,{until:Date.now()+15*60000,value});
 if(searches.size>100)searches.delete(searches.keys().next().value);
 return value;
}
async function open(id){
 if(found.data[id])return {id};
 const v=pendingItems.get(id);
 if(!v)throw Error('Search again, then choose the video.');
 const p=PROVIDERS.find(p=>p.key===v.provider),url=await p.file(v);
 found.data[id]={id,title:v.title,from:v.from,credit:v.credit,source:v.source,free:true,servers:[{name:p.name,url}],at:Date.now()};
 found.flush();return {id};
}

/* ---------- Library ---------- */
function resolve(id,pid){
 if(typeof id!=='string'||id.length>200)return;
 if(id.startsWith('free-'))return FREE.find(v=>v.id===id);
 if(/^o[np][0-9a-f]{16}$/.test(id))return found.data[id];
 if(/^k[0-9a-f]{16}$/.test(id)){const v=lib.data.videos.find(v=>v.id===id);return v&&visible(v,pid)?v:undefined}
}
const card=v=>({id:v.id,title:v.title,kind:v.kind,year:v.year,free:!!v.free,from:v.from,rows:v.rows,credit:v.credit,
 servers:serversOf(v).length,mine:!v.free&&!v.from});
function view(pid){
 const progress=users.getProgress(pid),list=users.getList(pid);
 const mineProgress=Object.fromEntries(Object.entries(progress).filter(([id])=>resolve(id,pid)));
 const favourites=list.map(id=>resolve(id,pid)).filter(Boolean).map(card);
 const going=Object.keys(mineProgress).map(id=>resolve(id,pid)).filter(Boolean).map(card);
 return {videos:lib.data.videos.filter(v=>visible(v,pid)).map(card),free:FREE.map(card),freeRows:FREE_ROWS,
  found:Object.values(found.data).map(card),progress:mineProgress,favourites,going,
  servers:lib.data.servers.map(({id,name,base,files,problem,at})=>({id,name,base,count:files?.length||0,problem,at})),
  providers:PROVIDERS.map(({key,name})=>({key,name}))};
}
function play(id,pid){
 const v=resolve(id,pid);
 if(!v)return;
 const editable=!v.free&&!v.from&&(!v.owner||v.owner===pid);
 return {id:v.id,title:v.title,credit:v.credit||'',source:v.source||'',servers:serversOf(v),progress:users.getProgress(pid)[v.id],
  editable,video:editable?{id:v.id,title:v.title,kind:v.kind,path:v.path||'',links:(v.servers||[]).map(s=>(s.name?s.name+' | ':'')+s.url).join('\n'),onlyMe:!!v.onlyMe,auto:!!v.auto}:null};
}
function saveVideo(body,pid,id){
 const v=id?lib.data.videos.find(v=>v.id===id):null;
 if(id&&(!v||!visible(v,pid)||v.owner&&v.owner!==pid))throw Error('This video belongs to another profile.');
 const title=str(body.title,80);if(!title)throw Error('Give the video a title.');
 const path=str(body.path,500).replace(/^\/+/,'');
 if(path&&(/(^|\/)\.\.(\/|$)/.test(path)||/^[a-z]+:/i.test(path)))throw Error('Enter a file path inside your servers, such as films/holiday.mp4.');
 const servers=parseLinks(body.links);
 if(!path&&!servers.length)throw Error('Add a file path on your servers, or at least one stream link.');
 const row=v||{id:'k'+crypto.randomBytes(8).toString('hex'),owner:pid,added:Date.now()};
 Object.assign(row,{title,kind:KINDS.includes(body.kind)?body.kind:'Movies',path,servers,onlyMe:!!body.onlyMe});
 if(v?.auto&&path!==v.path)row.auto=false;
 if(!v)lib.data.videos.unshift(row);
 lib.flush();return {id:row.id};
}
function removeVideo(id,pid){
 const v=lib.data.videos.find(v=>v.id===id);
 if(!v||!visible(v,pid)||v.owner&&v.owner!==pid)throw Error('This video belongs to another profile.');
 if(v.auto&&v.path&&!lib.data.hidden.includes(v.path))lib.data.hidden.push(v.path);
 lib.data.videos=lib.data.videos.filter(x=>x!==v);lib.flush();return {ok:true};
}
async function addServer(body){
 const name=str(body.name,40);if(!name)throw Error('Give the server a name.');
 const base=folder(body.base);
 if(lib.data.servers.some(m=>m.base===base))throw Error('That folder is already saved.');
 if(lib.data.servers.length>=20)throw Error('You can save up to 20 servers.');
 const m={id:'m'+crypto.randomBytes(6).toString('hex'),name,base,files:[],problem:'',at:0};
 lib.data.servers.push(m);lib.flush();
 const added=await scan(m);
 return {id:m.id,added,problem:m.problem};
}
async function rescan(id){
 const m=lib.data.servers.find(m=>m.id===id);if(!m)throw Error('Server not found.');
 const added=await scan(m);return {added,problem:m.problem};
}
function removeServer(id){
 lib.data.servers=lib.data.servers.filter(m=>m.id!==id);prune();lib.flush();return {ok:true};
}
module.exports={FREE,view,play,resolve,saveVideo,removeVideo,addServer,removeServer,rescan,scanAll,online,open,parseLinks,listServer,titleOf,kindOf};
