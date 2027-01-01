'use strict';
// Built-in ad blocker with a choice of filter lists, and a click-to-remove tool for overlays that lists miss.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),options=require('./options');
const {FiltersEngine,Request}=require('./adblock/engine.js');
const UBO='https://raw.githubusercontent.com/uBlockOrigin/uAssetsCDN/main/',REFRESH=3*86400000;
const SOURCES={
 easylist:UBO+'thirdparties/easylist.txt',easyprivacy:UBO+'thirdparties/easyprivacy.txt',
 'ubo-filters':UBO+'filters/filters.min.txt','ubo-badware':UBO+'filters/badware.min.txt','ubo-privacy':UBO+'filters/privacy.min.txt',
 'ubo-quick-fixes':UBO+'filters/quick-fixes.min.txt','ubo-unbreak':UBO+'filters/unbreak.min.txt',
 'adguard-base':'https://raw.githubusercontent.com/AdguardTeam/FiltersRegistry/master/platforms/extension/ublock/filters/2.txt'
};
// The blockers in Settings > Extensions. Any mix can be on; their lists are merged and run by one engine.
// Tested with Electron 45: the real uBlock Origin 1.68 and AdGuard MV2 5.1 extensions load but block nothing,
// so their own published filters are used instead.
const BLOCKERS=[
 {id:'builtin',name:'HotBox Built-in Ad-block',tag:'HB',works:true,status:'Working',about:'Kushion\u2019s own blocker, the same kind as HotBox Shield, with EasyList and EasyPrivacy.',lists:['easylist','easyprivacy']},
 {id:'ubo',name:'uBlock Origin + filters',tag:'uBO',works:true,status:'Working',about:'Uses uBlock Origin\u2019s filters. The extension itself can\u2019t block ads in this app.',lists:['ubo-filters','ubo-badware','ubo-privacy','ubo-quick-fixes','ubo-unbreak','easylist','easyprivacy']},
 {id:'adguard',name:'AdGuard',tag:'AG',works:true,status:'Working',about:'Uses AdGuard\u2019s Base filter. The extension itself can\u2019t block ads in this app.',lists:['adguard-base']},
 {id:'pie',name:'Pie Adblock',tag:'Pie',works:false,status:'Not working currently',about:'Pie blocks with a Chrome feature this app doesn\u2019t have, and it has no public filter list to use instead.',lists:[]}
];
const TYPES={mainFrame:'main_frame',subFrame:'sub_frame',stylesheet:'stylesheet',script:'script',image:'image',font:'font',object:'object',xhr:'xmlhttprequest',ping:'ping',cspReport:'csp_report',media:'media',webSocket:'websocket'};
let engine=null,active=['builtin'],blocked=0,isKushion=()=>false,saved='';
const wanted=()=>[...new Set(BLOCKERS.filter(b=>active.includes(b.id)).flatMap(b=>b.lists))];

const valid=t=>t.length>1500&&/^(!|\[)/.test(t)&&!/^<|<html/i.test(t.slice(0,300));
const host=u=>{try{return new URL(u).hostname}catch{return ''}};

const own=n=>path.join(__dirname,'adblock','lists',n+'.txt'),fresh=n=>path.join(saved,n+'.txt');
// Reading the lists takes a second or two, so the finished engine is kept and reused until a list changes.
function load(){
 const files=wanted().map(n=>{
  for(const f of [fresh(n),own(n)])try{const t=fs.readFileSync(f,'utf8');if(valid(t))return t}catch{}
  return '';
 }).filter(Boolean);
 if(!files.length){engine=null;return}
 const hash=crypto.createHash('sha256').update('2.20.7');for(const t of files)hash.update(t);
 const key=hash.digest('hex').slice(0,24),store=path.join(saved,'engine-'+key+'.bin');
 try{engine=FiltersEngine.deserialize(new Uint8Array(fs.readFileSync(store)));return}catch{}
 engine=FiltersEngine.parse(files.join('\n'),{enableCompression:true});
 try{
  fs.mkdirSync(saved,{recursive:true});
  for(const f of fs.readdirSync(saved))if(/^engine-.*\.bin$/.test(f))fs.unlinkSync(path.join(saved,f));
  fs.writeFileSync(store,engine.serialize());
 }catch{}
}
// Fetch newer copies of the chosen lists every few days. If that fails, keep using the ones we have.
async function refresh(){
 const want=active.join();let changed=false;
 for(const n of wanted()){
  try{if(Date.now()-fs.statSync(fresh(n)).mtimeMs<REFRESH)continue}catch{}
  try{
   const r=await fetch(SOURCES[n],{signal:AbortSignal.timeout(30000)}),t=r.ok?await r.text():'';
   if(!valid(t)||t.length<fs.statSync(own(n)).size/3)continue;
   fs.mkdirSync(saved,{recursive:true});fs.writeFileSync(fresh(n),t);changed=true;
  }catch{}
 }
 if(changed&&active.join()===want)load();
}
// Blocks a request unless it is Kushion's own page or the player the user chose.
function blocks(d){
 if(!engine||d.resourceType==='mainFrame'||!/^(https?|wss?):/.test(d.url))return false;
 const frame=d.frame,parent=d.resourceType==='subFrame'?frame?.parent:frame;
 if(!parent||isKushion(parent.url))return false;
 return engine.match(Request.fromRawDetails({url:d.url,sourceUrl:parent.url,type:TYPES[d.resourceType]||'other'})).match;
}
// A playing page that tries to jump to an ad must stay where it is. Blocking only the request would leave an empty frame.
function adPage(url,from){
 if(!engine||!/^https?:/.test(url))return false;
 const ad=engine.match(Request.fromRawDetails({url,sourceUrl:from||url,type:'sub_frame'})).match;if(ad)blocked++;return ad;
}
// Most hiding rules are keyed by class or id, so look up the ones this frame really uses.
const NAMES=`(()=>{const c=new Set(),i=new Set();for(const e of document.querySelectorAll('[class],[id]')){if(e.id)i.add(e.id);for(const n of e.classList)c.add(n)}return{classes:[...c].slice(0,3000),ids:[...i].slice(0,3000)}})()`;
async function hide(frame){
 if(!engine||!frame?.parent||frame.isDestroyed())return;
 const name=host(frame.url);if(!name||isKushion(frame.url))return;
 const used=await frame.executeJavaScript(NAMES);
 const {styles}=engine.getCosmeticsFilters({url:frame.url,hostname:name,domain:name.split('.').slice(-2).join('.'),classes:used.classes,ids:used.ids});
 if(styles)await frame.executeJavaScript(`{let s=document.getElementById('kushion-hide');if(!s){s=document.createElement('style');s.id='kushion-hide';(document.head||document.documentElement).append(s)}s.textContent=${JSON.stringify(styles)}}`);
}
const known=list=>BLOCKERS.filter(b=>b.works&&list.includes(b.id)).map(b=>b.id);
// Fake "I'm not a robot" pages copy a command and ask the user to paste it into Windows (Win+R). Player pages have no
// reason to touch the clipboard, so they may not, and a page that looks like this trick is replaced by a warning.
// This is always on, whichever ad blockers are chosen.
function guard(){
 if(window.__kushionGuard)return;window.__kushionGuard=true;
 const no=e=>{e.preventDefault();e.stopImmediatePropagation()};
 for(const t of ['copy','cut'])window.addEventListener(t,no,true);
 try{Object.defineProperty(Document.prototype,'execCommand',{value:()=>false,configurable:false,writable:false})}catch{}
 const fake=()=>{
  const t=(document.body?.innerText||'');if(!t||t.length>4000)return false;
  const cf=/(^|\.)cloudflare\.com$/i.test(location.hostname);
  return !cf&&/\bcloudflare\.com needs to review the security/i.test(t)||/(win(dows)?|\u229e)(\s*(key|button|logo))*\s*\+\s*[rx]\b/i.test(t)&&/ctrl\s*\+\s*v\b/i.test(t);
 };
 const look=()=>{
  if(!fake())return;clearInterval(timer);
  const box=document.createElement('div');box.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#1a0b2e;color:#fff;font:16px/1.5 system-ui,sans-serif;display:grid;place-content:center;text-align:center;padding:24px';
  const h=document.createElement('h2'),p=document.createElement('p');h.textContent='Kushion blocked a scam page';h.style.cssText='margin:0 0 8px;color:#7cf05a';
  p.textContent='This server showed a fake \u201cnot a robot\u201d check that tries to make you run malware. Never paste anything into Windows because a page tells you to. Choose another server below.';p.style.cssText='margin:0 auto;max-width:520px';
  box.append(h,p);document.body.replaceChildren(box);
 };
 const timer=setInterval(look,700);look();
}
function protect(frame){if(frame?.parent&&!frame.isDestroyed()&&!isKushion(frame.url))frame.executeJavaScript(`(${guard})()`).catch(()=>{})}
function setup(ses,wc,home,ownPage){
 isKushion=ownPage;saved=path.join(home,'adblock');
 const was=options.get('adBlock',['builtin']);
 // 2.1.20 to 2.1.22 stored one choice by name.
 active=known(Array.isArray(was)?was:was==='off'?[]:[was==='shield'?'builtin':was]);
 load();refresh();
 ses.webRequest.onBeforeRequest((d,done)=>{let cancel=false;try{cancel=blocks(d)}catch{}if(cancel)blocked++;done({cancel})});
 wc.on('frame-created',(e,{frame})=>frame?.on('dom-ready',()=>{protect(frame);for(const ms of [0,1500,5000])setTimeout(()=>hide(frame).catch(()=>{}),ms)}));
}
function set(list){active=known(Array.isArray(list)?list:[]);options.set('adBlock',active);load();refresh()}
const info=()=>({blocked,items:BLOCKERS.map(({id,name,tag,works,status,about})=>({id,name,tag,works,status,about,on:active.includes(id)}))});

// Runs inside every player frame. The next click removes what is under the pointer; Esc cancels.
// It never removes a video, or anything that contains one.
function zapper(token){
 const KEY='__kushionZap';window[KEY]?.();
 let mark=null;
 const clear=()=>{if(mark){mark.style.outline=mark.__o||'';mark=null}};
 const keep=e=>e.matches('video,html,body')||!!e.querySelector('video');
 const pick=(x,y)=>{
  for(let e of document.elementsFromPoint(x,y)){
   if(keep(e))continue;
   // Take the whole overlay, not just the button or text inside it.
   for(let p=e.parentElement;p&&!keep(p);p=p.parentElement){const q=p.getBoundingClientRect(),s=getComputedStyle(p).position;if((s==='fixed'||s==='absolute')&&q.width&&q.height)e=p}
   return e;
  }
  return null;
 };
 const stop=e=>{e.preventDefault();e.stopImmediatePropagation()};
 const move=e=>{const t=pick(e.clientX,e.clientY);if(t===mark)return;clear();if(t){mark=t;t.__o=t.style.outline;t.style.outline='3px solid #7bf25c'}};
 const click=e=>{
  stop(e);if(e.type!=='click')return;
  const t=pick(e.clientX,e.clientY);clear();
  if(t)t.remove();
  // Nothing left to remove and no video here: this frame is itself the overlay, so ask its parent to drop it.
  else if(!document.querySelector('video,iframe')&&parent!==window)parent.postMessage({kushionZap:token},'*');
 };
 const key=e=>{if(e.key==='Escape'){stop(e);off()}};
 const msg=e=>{if(e.data?.kushionZap!==token)return;e.stopImmediatePropagation();
  for(const f of document.querySelectorAll('iframe'))if(f.contentWindow===e.source)f.remove()};
 const types=['click','mousedown','mouseup','pointerdown','pointerup','auxclick'];
 const off=()=>{clear();types.forEach(t=>window.removeEventListener(t,click,true));window.removeEventListener('mousemove',move,true);window.removeEventListener('keydown',key,true);window.removeEventListener('message',msg,true);delete window[KEY]};
 window[KEY]=off;
 types.forEach(t=>window.addEventListener(t,click,true));window.addEventListener('mousemove',move,true);window.addEventListener('keydown',key,true);window.addEventListener('message',msg,true);
}
const frames=wc=>wc.mainFrame.framesInSubtree.filter(f=>f!==wc.mainFrame&&!isKushion(f.url));
let timer=null;
function zap(wc){
 const token=crypto.randomBytes(12).toString('hex'),list=frames(wc);
 for(const f of list)f.executeJavaScript(`(${zapper})(${JSON.stringify(token)})`).catch(()=>{});
 clearTimeout(timer);timer=setTimeout(()=>endZap(wc),20000);
 return list.length;
}
function endZap(wc){
 clearTimeout(timer);if(wc.isDestroyed())return;
 for(const f of frames(wc))f.executeJavaScript('window.__kushionZap?.()').catch(()=>{});
}
module.exports={setup,adPage,set,info,zap,endZap,ready:()=>!!engine};
