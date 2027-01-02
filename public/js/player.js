// Kushion's own player: plays your servers, free films and public libraries.
// With two or more servers it tests each one and starts with the fastest,
// and it switches server if playback stalls.
import {api,esc,$,icon,el} from './core.js';

const TEST_BYTES=1500000,TEST_MS=6000,STALL_MS=8000;
const HLS_SRC='https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.17/hls.min.js';
const isHls=u=>/\.m3u8($|\?)/i.test(u);
let hlsLoad=null;
// hls.js is only fetched when an .m3u8 stream needs it and the browser cannot play HLS itself.
function needHls(){
 if(window.Hls)return Promise.resolve(window.Hls);
 return hlsLoad??=new Promise((ok,no)=>{const s=document.createElement('script');s.src=HLS_SRC;s.onload=()=>ok(window.Hls);s.onerror=()=>{hlsLoad=null;no(Error('hls'))};document.head.append(s)});
}

export class KushionPlayer{
 constructor(info,{onBack,onEdit}){
  this.info=info;this.servers=info.servers.map(s=>({...s,state:'',mbps:0}));
  this.active=null;this.hls=null;this.run=0;this.tried=new Set();this.stallTimer=0;
  this.root=el(`<div class="kplayer"><main class="kwatch"><section>
   <div class="kvideo-wrap">
   <video playsinline></video>
   <div class="kcontrols" aria-label="Video controls">
    <div class="kseek-row"><span class="ktime" data-k-time>0:00</span><input class="kseek" data-k-seek type="range" min="0" max="1000" value="0" step="1" aria-label="Seek"><span class="ktime" data-k-dur>0:00</span></div>
    <div class="kcontrol-row">
     <button class="kctrl" data-k-play aria-label="Play">${icon('play')}</button>
     <button class="kctrl" data-k-rew aria-label="Back 10 seconds">${icon('rew')}</button>
     <button class="kctrl" data-k-fwd aria-label="Forward 10 seconds">${icon('fwd')}</button>
     <button class="kctrl" data-k-mute aria-label="Mute">${icon('vol')}</button>
     <input class="kvolume" data-k-volume type="range" min="0" max="1" step="0.01" value="1" aria-label="Volume">
     <button class="kctrl kfull" data-k-full aria-label="Fullscreen">${icon('full')}</button>
    </div>
   </div>
  </div>
   <div class="under"><button class="btn icon" data-k="back" aria-label="Back">${icon('back')}</button>
   <div><h1>${esc(info.title)}</h1><p class="kstatus" role="status"></p></div></div>
   <p class="kcredit muted"></p></section>
   <aside class="box"><h2>Servers</h2>
   <button class="btn small" data-k="race" ${this.servers.length<2?'hidden':''}>${icon('bolt')} Find fastest</button>
   <label class="switch"><input type="checkbox" data-k="auto" checked><i></i> Switch if playback stalls</label>
   <ul class="kservers"></ul>
   ${info.editable?`<button class="btn small ghost" data-k="edit">${icon('edit')} Edit video</button>`:''}
   </aside></main></div>`);
  this.video=$('video',this.root);
  this.kcontrols=$('.kcontrols',this.root); this.seek=$('[data-k-seek]',this.root); this.kvol=$('[data-k-volume]',this.root);
  this.kplay=$('[data-k-play]',this.root); this.kmute=$('[data-k-mute]',this.root);
  const ktime=$('[data-k-time]',this.root), kdur=$('[data-k-dur]',this.root);
  const paintRange=(input,active=false)=>{ if(!input)return; const max=+input.max||1, val=Math.max(0,Math.min(max,+input.value||0)); input.style.setProperty('--pct',(val/max*100)+'%'); input.classList.toggle('held',active); };
  const fmt=s=>{s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),x=s%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(x).padStart(2,'0')};
  const syncControls=()=>{const v=this.video,d=Number.isFinite(v.duration)?v.duration:0;this.seek.max=1000;this.seek.value=d?Math.round((v.currentTime/d)*1000):0;ktime.textContent=fmt(v.currentTime);kdur.textContent=fmt(d);paintRange(this.seek);this.kplay.innerHTML=icon(v.paused?'play':'pause');this.kplay.setAttribute('aria-label',v.paused?'Play':'Pause');this.kmute.innerHTML=icon(v.muted||v.volume===0?'mute':'vol');this.kvol.value=v.muted?0:v.volume;paintRange(this.kvol);};
  const hold=(input,on)=>{input.addEventListener('pointerdown',()=>paintRange(input,true));input.addEventListener('pointerup',()=>paintRange(input,false));input.addEventListener('pointercancel',()=>paintRange(input,false));};
  hold(this.seek,true); hold(this.kvol,false);
  this.kplay.onclick=()=>this.video.paused?this.video.play().catch(()=>{}):this.video.pause();
  $('[data-k-rew]',this.root).onclick=()=>{this.video.currentTime=Math.max(0,this.video.currentTime-10)};
  $('[data-k-fwd]',this.root).onclick=()=>{this.video.currentTime=Math.min(this.video.duration||Infinity,this.video.currentTime+10)};
  this.seek.oninput=()=>{const d=Number.isFinite(this.video.duration)?this.video.duration:0;if(d)this.video.currentTime=(+this.seek.value/1000)*d;paintRange(this.seek,true)};
  this.kvol.oninput=()=>{this.video.muted=false;this.video.volume=+this.kvol.value;paintRange(this.kvol,true);syncControls()};
  this.kmute.onclick=()=>{this.video.muted=!this.video.muted;syncControls()};
  $('[data-k-full]',this.root).onclick=()=>{const r=this.root.closest('.kplayer')||this.root;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});else r.requestFullscreen?.().catch(()=>{})};
  for(const ev of ['loadedmetadata','durationchange','timeupdate','play','pause','volumechange','progress'])this.video.addEventListener(ev,syncControls);
  syncControls();
  const credit=$('.kcredit',this.root);credit.append(info.credit||'');
  if(info.source&&/^https:\/\//.test(info.source)){const a=el(`<a class="accent" target="_blank" rel="noopener noreferrer">Source and licence</a>`);a.href=info.source;if(info.credit)credit.append(' · ');credit.append(a)}
  this.root.addEventListener('click',e=>{
   const b=e.target.closest('[data-k]');if(!b)return;
   if(b.dataset.k==='back')onBack();
   if(b.dataset.k==='edit')onEdit(info.video);
   if(b.dataset.k==='race')this.race();
  });
  this.list=$('.kservers',this.root);
  this.list.onclick=e=>{const b=e.target.closest('[data-i]');if(!b)return;const at=this.active?this.video.currentTime:this.resumeAt();this.run++;this.tried.clear();this.play(this.servers[+b.dataset.i],at)};
  const v=this.video;
  v.addEventListener('waiting',()=>{if(this.active&&!v.paused)this.watchStall()});
  v.addEventListener('playing',()=>{clearTimeout(this.stallTimer);if(this.active)this.say('Playing from '+this.active.name)});
  for(const ev of ['pause','canplay'])v.addEventListener(ev,()=>clearTimeout(this.stallTimer));
  v.addEventListener('error',()=>{if(this.active&&!this.hls&&v.getAttribute('src'))this.failover('could not play')});
  v.addEventListener('pause',()=>this.remember());
  this.timer=setInterval(()=>{if(!v.paused)this.remember()},5000);
  this.hide=()=>this.remember();addEventListener('pagehide',this.hide);
  document.body.append(this.root);document.title=info.title+' · Kushion';
  if(!this.servers.length){this.render();this.say(info.editable?'No servers yet. Use Edit video to add a link or a server.':'No servers yet.');return}
  this.servers.length>1?this.race():this.play(this.servers[0],this.resumeAt());
 }
 say(t){$('.kstatus',this.root).textContent=t}
 resumeAt(){const p=this.info.progress;return p&&!p.done?p.pos||0:0}
 remember(){
  const v=this.video;
  if(!this.active||!isFinite(v.duration)||v.currentTime<5)return;
  api('/api/progress',{body:{id:this.info.id,pos:Math.floor(v.currentTime),dur:Math.floor(v.duration)}}).catch(()=>{});
 }
 render(){
  this.list.replaceChildren(...this.servers.map((s,i)=>{
   const li=el(`<li><button class="srv-btn ${s===this.active?'on':''} ${s.state==='fail'?'fail':''}" data-i="${i}">${icon('server')}<b>${esc(s.name)}</b><span class="speed">${s.state==='testing'?'Testing…':s.state==='fail'?'Unavailable':s.mbps?s.mbps.toFixed(1)+' Mbps':''}</span></button></li>`);
   return li;
  }));
 }
 // Walk an HLS playlist down to a real segment, so the test measures video delivery.
 async findSegment(url,signal,depth=0){
  const r=await fetch(url,{signal,cache:'no-store'});
  if(!r.ok)throw Error('HTTP '+r.status);
  const line=(await r.text()).split(/\r?\n/).map(l=>l.trim()).find(l=>l&&!l.startsWith('#'));
  if(!line)throw Error('Empty playlist');
  const next=new URL(line,r.url||url).href;
  return isHls(next)&&depth<3?this.findSegment(next,signal,depth+1):next;
 }
 async measure(s){
  s.state='testing';s.mbps=0;this.render();
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),TEST_MS);
  let bytes=0,start=0;
  try{
   const target=isHls(s.url)?await this.findSegment(s.url,ctl.signal):s.url;
   start=performance.now();
   const r=await fetch(target,{signal:ctl.signal,cache:'no-store'});
   if(!r.ok)throw Error('HTTP '+r.status);
   const reader=r.body.getReader();
   while(bytes<TEST_BYTES){const {done,value}=await reader.read();if(done)break;bytes+=value.length}
  }catch{if(!ctl.signal.aborted)bytes=0}
  const secs=(performance.now()-start)/1000;
  clearTimeout(timer);ctl.abort();
  s.state=bytes?'ok':'fail';s.mbps=bytes?bytes*8/1e6/Math.max(secs,.001):0;
  this.render();
 }
 async race(){
  const mine=++this.run,at=this.active?this.video.currentTime:this.resumeAt(),btn=$('[data-k=race]',this.root);
  btn.disabled=true;this.stop();this.tried.clear();
  // One at a time: parallel tests would compete for your bandwidth.
  for(const s of this.servers){this.say('Testing '+s.name+'…');await this.measure(s);if(mine!==this.run)return}
  btn.disabled=false;
  const best=this.ranked()[0];
  // A server that blocks the speed test (no CORS) may still play, so fall back to the first one.
  best?this.play(best,at):this.play(this.servers[0],at);
 }
 ranked(){return this.servers.filter(s=>s.state!=='fail'&&!this.tried.has(s)).sort((a,b)=>(b.mbps||0)-(a.mbps||0))}
 stop(){
  clearTimeout(this.stallTimer);
  if(this.hls){this.hls.destroy();this.hls=null}
  this.active=null;this.video.removeAttribute('src');this.video.load();this.render();
 }
 async play(s,at=0){
  this.stop();this.active=s;this.render();this.say('Connecting to '+s.name+'…');
  const v=this.video,mine=this.run;
  const go=()=>v.play().catch(()=>{if(this.active===s)this.say('Press play to start.')});
  if(isHls(s.url)&&!v.canPlayType('application/vnd.apple.mpegurl')){
   let Hls;
   try{Hls=await needHls()}catch{return this.say('This stream needs an internet connection to load the HLS player.')}
   if(mine!==this.run||this.active!==s||!this.root.isConnected)return;
   if(Hls.isSupported()){
    this.hls=new Hls({startPosition:at||-1});
    this.hls.on(Hls.Events.MANIFEST_PARSED,go);
    this.hls.on(Hls.Events.ERROR,(_,d)=>{if(d.fatal)this.failover('stopped responding')});
    this.hls.loadSource(s.url);this.hls.attachMedia(v);this.watchStall();return;
   }
  }
  v.onloadedmetadata=()=>{v.onloadedmetadata=null;if(at)v.currentTime=at;go()};
  v.src=s.url;this.watchStall();
 }
 watchStall(){clearTimeout(this.stallTimer);this.stallTimer=setTimeout(()=>this.failover('stalled'),STALL_MS)}
 failover(why){
  if(!this.active)return;
  clearTimeout(this.stallTimer);
  const old=this.active,at=this.video.currentTime||this.resumeAt();
  if(!$('[data-k=auto]',this.root).checked)return this.say(old.name+' '+why+'. Pick another server.');
  this.tried.add(old);
  const next=this.ranked()[0];
  if(!next&&why==='stalled'){this.tried.delete(old);this.say(old.name+' is slow. Still trying…');return this.watchStall()}
  if(!next){this.stop();return this.say(old.name+' '+why+', and no other server is available.')}
  this.play(next,at);this.say(old.name+' '+why+'. Switching to '+next.name+'…');
 }
 destroy(){
  this.remember();this.run++;clearInterval(this.timer);removeEventListener('pagehide',this.hide);
  this.stop();this.root.remove();document.title='Kushion';
 }
}
