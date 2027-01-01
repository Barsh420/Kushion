// What differs between Android and webOS: fetching other sites, opening links, ad blocking and cache.
import './polyfills.js';
import {Buffer} from 'buffer';
const android=window.KushionNative,token=window.kushionToken||'';
export const platform=window.kushionPlatform=android?'android':'webos';
document.documentElement.classList.add('on-'+platform);
const reply=r=>{
 const body=Buffer.from(r.body||'','base64'),h=r.headers||{};
 return {ok:r.status>=200&&r.status<300,status:r.status,url:r.url,headers:{get:k=>h[k.toLowerCase()]??null},
  text:async()=>body.toString('utf8'),json:async()=>JSON.parse(body.toString('utf8')),arrayBuffer:async()=>body.buffer.slice(body.byteOffset,body.byteOffset+body.length),
  body:{cancel(){},async *[Symbol.asyncIterator](){yield body}}};
};
const waiting=new Map();let n=0;
function call(send,signal){
 return new Promise((ok,no)=>{
  const id=++n,stop=()=>{waiting.delete(id);no(Error('The request took too long.'))};
  if(signal?.aborted)return stop();
  signal?.addEventListener('abort',stop,{once:true});
  waiting.set(id,r=>{signal?.removeEventListener('abort',stop);r.error?no(Error(r.error)):ok(reply(r))});
  send(id);
 });
}
window.kushionReply=(id,r)=>{const f=waiting.get(id);waiting.delete(id);f?.(r)};
// TMDB pictures are shown straight from TMDB, so only their address is remembered.
const PICTURE=/^https:\/\/image\.tmdb\.org\/t\/p\//;
async function viaService(req,signal){
 return call(id=>{
  const Bridge=window.WebOSServiceBridge||window.PalmServiceBridge;
  if(!Bridge)return window.kushionReply(id,{error:'This site could not be reached.'});
  const b=new Bridge();b.onservicecallback=m=>{const r=JSON.parse(m);window.kushionReply(id,r.returnValue===false?{error:r.errorText||'Request failed.'}:r)};
  b.call('luna://com.kushion.app.service/fetch',JSON.stringify(req));
 },signal);
}
export async function platformFetch(url,o={}){
 url=String(url);const req={url,headers:Object.assign({},o.headers),redirect:o.redirect||'follow'};
 if(PICTURE.test(url))return reply({status:200,url,body:''});
 if(android)return call(id=>android.fetch(token,id,JSON.stringify(req)),o.signal);
 // Installed webOS apps may usually fetch other sites directly. The bundled service covers the rest.
 try{const r=await window.fetch(url,{headers:req.headers,signal:o.signal});return reply({status:r.status,url:r.url||url,headers:{location:r.headers.get('location'),'content-type':r.headers.get('content-type')},body:Buffer.from(await r.arrayBuffer()).toString('base64')})}
 catch(e){if(o.signal?.aborted)throw e;return viaService(req,o.signal)}
}
const LINKS='a[target="_blank"][href^="http"]';
document.addEventListener('click',e=>{
 const a=e.target.closest?.(LINKS);if(!a)return;e.preventDefault();
 if(android)return android.openLink(token,a.href);
 const Bridge=window.WebOSServiceBridge||window.PalmServiceBridge;
 if(Bridge)new Bridge().call('luna://com.webos.applicationManager/launch',JSON.stringify({id:'com.webos.app.browser',params:{target:a.href}}));
},true);
if(android){
 const LIST=[
  {id:'builtin',name:'HotBox Built-in Ad-block',tag:'HB',works:true,about:'Blocks the ad sites on EasyList and EasyPrivacy.'},
  {id:'ubo',name:'uBlock Origin + filters',tag:'uBO',works:true,about:'Blocks the ad sites on uBlock Origin\u2019s filter lists.'},
  {id:'adguard',name:'AdGuard',tag:'AG',works:true,about:'Blocks the ad sites on AdGuard\u2019s Base filter.'},
  {id:'pie',name:'Pie Adblock',tag:'Pie',works:false,about:'Pie is a browser extension and cannot run in this app.'}];
 const info=()=>{const s=JSON.parse(android.blockers(token,''));return {blocked:s.blocked,items:LIST.map(b=>Object.assign({status:b.works?'Working':'Not working currently',on:s.on.includes(b.id)},b))}};
 window.kushionDesktop={eventSound:async()=>null,onBlockers(){},mediaPlaying:async()=>null,
  blockers:async list=>{if(list)android.blockers(token,JSON.stringify(list));return info()},
  cache:async(what,v)=>JSON.parse(android.cache(token,what||'',!!v))};
}
