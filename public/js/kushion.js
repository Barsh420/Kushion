// Kushion player library: your servers, free films and public libraries.
import {state,api,esc,$,icon,modal,toast,fmtTime} from './core.js';

const G='#7cf05a';
// Cover art is drawn from the title, so each video keeps the same look.
export function cover(title){
 let h=2166136261;for(const c of String(title))h=Math.imul(h^c.codePointAt(0),16777619)>>>0;
 h=Math.imul(h^h>>>15,2246822507)>>>0;h=(h^h>>>13)>>>0;
 const n=k=>(h>>>k&255)/255;
 const [bg,a,b,hot]=[['#3b1a66','#7a47b5','#1f0c38',G],['#1d4a3a','#2f7a52','#0f2a22','#ffd166'],['#5b2b8f','#b58be8','#2c1450','#ffffff'],
  ['#241046','#51317a','#130826','#ff8fb8'],['#2a5c2e','#4f9b3f','#143018','#e9dcff'],['#451d5e','#8a3f8f','#220d33','#5fd9d2']][h%6];
 const x=45+n(4)*110,y=95+n(12)*70,r=32+n(20)*26;
 const art=[
  ()=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${hot}"/><path d="M0 ${y+30}c40-40 70 36 110 0s60-34 90 0V300H0z" fill="${a}"/><path d="M0 ${y+90}c50 34 80-40 200-6V300H0z" fill="${b}"/>`,
  ()=>[4,3,2,1].map(k=>`<circle cx="${x}" cy="${y+40}" r="${r*k*.85}" fill="${[hot,b,a,b][k-1]}"/>`).join(''),
  ()=>`<path d="M0 300L${x} ${y}L200 300z" fill="${a}"/><path d="M${x} ${y}L200 300H${x+10}z" fill="${b}"/><circle cx="${200-x}" cy="${y-25}" r="${r*.55}" fill="${hot}"/>`,
  ()=>[0,1,2,3,4].map(k=>`<rect x="${k*40}" y="${70+(h>>>k*5&15)*10}" width="40" height="300" fill="${[a,b,hot,b,a][(k+h%5)%5]}"/>`).join(''),
  ()=>`<path d="M${x} -10L${x-95} 310H${x+95}z" fill="${a}"/><ellipse cx="${x}" cy="262" rx="78" ry="17" fill="${hot}"/><circle cx="${x}" cy="${y+70}" r="22" fill="${b}"/><path d="M${x-32} 262c0-90 64-90 64 0z" fill="${b}"/>`
 ][(h>>>9)%5]();
 return `<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="300" fill="${bg}"/>${art}</svg>`;
}
const K=()=>state.kushion;
export const favourite=id=>state.library?.myList.includes(id)||K()?.favourites.some(v=>v.id===id);
// A card for a video that plays in Kushion's own player.
export function kcard(v){
 const pr=K()?.progress[v.id],meta=v.from||(v.free?String(v.year||''):v.servers+(v.servers===1?' server':' servers'));
 const href=v.from&&!v.ready&&!K()?.found.some(f=>f.id===v.id)?'':'#/play/'+v.id;
 return `<article class="card kcard"><a ${href?`href="${href}"`:`href="#/free" data-action="open-online" data-id="${esc(v.id)}"`} aria-label="${esc(v.title)}">
  <div class="pic">${cover(v.title)}<span class="hover-play">${icon('play')}</span>${pr?.done?`<span class="done">${icon('check')}</span>`:''}
  ${pr?.dur&&!pr.done?`<span class="meter"><i style="width:${Math.min(pr.pos/pr.dur*100,100)}%"></i></span>`:''}</div>
  <b>${esc(v.title)}</b><small>${esc(pr?.pos&&!pr.done?meta+' · '+fmtTime(pr.pos):meta)}</small></a>
  <button class="corner fav" data-action="kfav" data-id="${esc(v.id)}" aria-pressed="${!!favourite(v.id)}" aria-label="Favourite ${esc(v.title)}">${icon('heart')}</button></article>`;
}
export function krow(title,items,empty=''){
 if(!items.length)return empty?`<section class="row"><div class="rowhead"><h2>${esc(title)}</h2></div><p class="muted">${esc(empty)}</p></section>`:'';
 return `<section class="row"><div class="rowhead"><h2>${esc(title)}</h2><div class="arrows"><button class="tool" data-action="left" aria-label="Scroll left">${icon('left')}</button><button class="tool" data-action="right" aria-label="Scroll right">${icon('right')}</button></div></div>
 <div class="strip">${items.map(kcard).join('')}</div></section>`;
}
export const resumeList=()=>K().going.filter(v=>{const p=K().progress[v.id];return p&&!p.done&&!p.hidden&&p.pos>=30}).sort((a,b)=>K().progress[b.id].at-K().progress[a.id].at);

/* ---------- Free films and public libraries ---------- */
const online=new Map();
function onlineRows(node,q){
 const token=Symbol();node.dataset.token='';node._token=token;
 node.innerHTML=K().providers.map(p=>`<section class="row" data-provider="${p.key}"><div class="rowhead"><h2>From ${esc(p.name)}</h2></div><p class="muted" role="status">Searching…</p></section>`).join('');
 for(const p of K().providers){
  const key=p.key+'|'+q;
  const job=online.get(key)||api('/api/kushion/online?'+new URLSearchParams({provider:p.key,q}));
  online.set(key,job);
  job.then(r=>{
   if(node._token!==token||!node.isConnected)return;
   const box=$(`[data-provider="${p.key}"]`,node);
   box.outerHTML=krow('From '+r.name,r.items,'Nothing found there.');
  }).catch(()=>{
   online.delete(key);
   if(node._token!==token||!node.isConnected)return;
   const s=$(`[data-provider="${p.key}"] [role=status]`,node);if(s)s.textContent='Couldn’t reach '+p.name+' just now.';
  });
 }
}
export function freePage(main){
 const rows=Object.entries(K().freeRows).map(([k,t])=>krow(t,K().free.filter(v=>v.rows.includes(k)))).join('');
 main.innerHTML=`<div class="listing kushion-page"><div class="rowhead"><h1>Free films</h1></div>
  <p class="muted lead">Creative Commons films and films from 1928 or earlier, streamed from the Internet Archive, plus videos from NASA and the Prelinger Archives. They play right here in Kushion.</p>
  <div class="filter"><label>${icon('search')}<input type="search" id="free-q" placeholder="Search NASA and the Prelinger Archives" aria-label="Search public libraries"></label></div>
  <div id="free-online"></div>${rows}</div>`;
 let timer;const input=$('#free-q'),node=$('#free-online');
 input.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>onlineRows(node,input.value.trim().toLowerCase()),500)};
 onlineRows(node,'');
}
export async function openOnline(id,go){
 toast('Getting the video…');
 const r=await api('/api/kushion/open',{body:{id}});
 state.kushion=null;go('play/'+r.id);
}

/* ---------- My videos ---------- */
export function videosPage(main,tab='Movies'){
 const mine=K().videos;
 const problems=K().servers.filter(m=>m.problem);
 main.innerHTML=`<div class="listing kushion-page"><div class="rowhead"><h1>My videos</h1>
  <button class="btn small" data-action="kservers">${icon('server')} My servers</button><button class="btn small red" data-action="kadd">${icon('plus')} Add video</button></div>
  <p class="muted lead">Videos on your own servers. Save a folder under My servers and Kushion adds the videos it finds, or add a video with its stream links.</p>
  ${problems.map(m=>`<p class="notice">${icon('info')} <b>${esc(m.name)}:</b> ${esc(m.problem)}</p>`).join('')}
  ${krow('Movies',mine.filter(v=>v.kind!=='TV Shows'),'Nothing here yet. Add a video, or save a server and Kushion will find its videos.')}
  ${krow('TV Shows',mine.filter(v=>v.kind==='TV Shows'))}</div>`;
}
export function videoDialog(v,done){
 const servers=K().servers;
 modal(`<form id="kv"><div class="web-kicker">${icon('film')} Kushion player</div><h2>${v?'Edit video':'Add a video'}</h2>
  <label class="field"><span>Title</span><input class="input" name="title" required maxlength="80" value="${esc(v?.title||'')}"></label>
  <label class="field"><span>Section</span><select class="input" name="kind"><option>Movies</option><option ${v?.kind==='TV Shows'?'selected':''}>TV Shows</option></select></label>
  <label class="field"><span>File on my servers</span><input class="input" name="path" placeholder="films/holiday.mp4" autocomplete="off" spellcheck="false" value="${esc(v?.path||'')}"></label>
  <p class="web-help">${servers.length?'Kushion looks for this path on '+esc(servers.map(m=>m.name).join(', '))+'.':'Save a server under My servers to use file paths.'}</p>
  <label class="field"><span>Or stream links, one per line</span><textarea class="input" name="links" placeholder="Home server | https://example.com/film.m3u8">${esc(v?.links||'')}</textarea></label>
  <p class="web-help">Use .m3u8 or .mp4 links to the same video on different servers. A name before the | is optional. Only add videos you own or have permission to stream.</p>
  <label class="switch"><input type="checkbox" name="onlyMe" ${v?.onlyMe?'checked':''}><i></i> Only show on my profile</label>
  <p class="err" role="alert"></p>
  <div class="foot">${v?`<button type="button" class="btn ghost danger-btn" data-kremove>${icon('trash')} Remove</button>`:''}<button type="button" class="btn ghost" data-close>Cancel</button><button class="btn red">${icon('check')} ${v?'Save changes':'Add video'}</button></div></form>`,(m,close)=>{
  $('form',m).onsubmit=async e=>{
   e.preventDefault();const b=$('.red',m);b.disabled=true;
   const body=Object.fromEntries(new FormData(e.target));body.onlyMe=!!body.onlyMe;
   try{const r=await api('/api/kushion/videos'+(v?'/'+v.id:''),{body});close();state.kushion=null;toast(v?'Changes saved':'Video added');done?.(r.id)}
   catch(err){$('.err',m).textContent=err.message;b.disabled=false}
  };
  const rm=$('[data-kremove]',m);
  if(rm)rm.onclick=async()=>{
   if(!confirm('Remove '+v.title+' from Kushion? The file on your server is not touched.'))return;
   try{await api('/api/kushion/videos/'+v.id,{method:'DELETE'});close();state.kushion=null;toast('Video removed');done?.(null)}catch(err){$('.err',m).textContent=err.message}
  };
 });
}
export function serversDialog(refresh){
 modal(`<h2>My servers</h2><p>Add each place that holds your video files. Kushion looks through its folders, adds the videos it finds and checks again when you come back. A file at the same path on two servers becomes a mirror.</p>
  <div id="srv-list"></div>
  <form id="srv-form"><label class="field"><span>Name</span><input class="input" name="name" required maxlength="40" placeholder="Living room NAS" autocomplete="off"></label>
  <label class="field"><span>Folder address</span><input class="input" name="base" required type="url" placeholder="https://media.example.com/videos/" autocomplete="off"></label>
  <p class="err" role="status"></p><button class="btn small red">${icon('plus')} Add server</button></form>
  <div class="foot"><button class="btn" data-close>Done</button></div>`,(m)=>{
  const list=$('#srv-list',m),msg=$('.err',m);
  const draw=()=>{list.innerHTML=K().servers.map(s=>`<div class="srv"><div><b>${esc(s.name)}</b><small>${esc(s.base)}</small>
   <small class="${s.problem?'err':''}">${s.problem?esc(s.problem):s.at?s.count+(s.count===1?' video':' videos'):'Not checked yet'}</small></div>
   <button class="tool" data-scan="${s.id}" title="Check again" aria-label="Check ${esc(s.name)} again">${icon('refresh')}</button>
   <button class="tool" data-drop="${s.id}" title="Remove" aria-label="Remove ${esc(s.name)}">${icon('trash')}</button></div>`).join('')||'<p class="muted">No servers yet.</p>'};
  const reload=async()=>{state.kushion=await api('/api/kushion');draw();refresh?.()};
  draw();
  list.onclick=async e=>{
   const scan=e.target.closest('[data-scan]'),drop=e.target.closest('[data-drop]');
   try{
    if(scan){scan.disabled=true;msg.textContent='Checking…';const r=await api('/api/kushion/servers/'+scan.dataset.scan+'/scan',{body:{}});msg.textContent=r.problem||(r.added?'Found '+r.added+' new videos.':'No new videos.');await reload()}
    if(drop){await api('/api/kushion/servers/'+drop.dataset.drop,{method:'DELETE'});msg.textContent='';await reload()}
   }catch(err){msg.textContent=err.message}
  };
  $('#srv-form',m).onsubmit=async e=>{
   e.preventDefault();const b=$('button',e.target);b.disabled=true;msg.textContent='Reading the folder…';
   try{const r=await api('/api/kushion/servers',{body:Object.fromEntries(new FormData(e.target))});e.target.reset();msg.textContent=r.problem||('Found '+r.added+(r.added===1?' video.':' videos.'));await reload()}
   catch(err){msg.textContent=err.message}finally{b.disabled=false}
  };
 });
}
// Titles in Kushion's player that match a search.
export function kushionMatches(q){
 q=q.trim().toLowerCase();if(!q)return [];
 return [...K().videos,...K().free,...K().found].filter(v=>v.title.toLowerCase().includes(q));
}
