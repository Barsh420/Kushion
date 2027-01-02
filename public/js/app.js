import {state,api,esc,$,$$,icon,fmtTime,modal,toast} from './core.js';
import {webDialog} from './addweb.js';
import {cleanupFeed,loadFeed,remoteSearch} from './discovery.js';
import {tour,closeGuide,playerGuide} from './tour.js';
import {ICON,WORDMARK} from './brand.js';
import {KushionPlayer} from './player.js';
import {dock,docked,takeBack,closeMini} from './mini.js';
import {kcard,krow,resumeList,freePage,videosPage,videoDialog,serversDialog,openOnline,kushionMatches,favourite} from './kushion.js';

const app=$('#app');
const TIO_SORTS=[['qualityseeders','By quality then seeders'],['qualitysize','By quality then size'],['seeders','By seeders'],['size','By size']];
const TIO_EXCLUDE=[['remux','BluRay REMUX'],['hdr','HDR / HDR10+ / Dolby Vision'],['3d','3D / non-3D'],['4k','4K'],['1080p','1080p'],['720p','720p'],['480p','480p'],['other','Other'],['scr','Screener'],['cam','CAM'],['unknown','Unknown']];
const TIO_PROVIDERS=[['yts','YTS'],['eztv','EZTV'],['rarbg','RARBG'],['1337x','1337x'],['ext','EXT'],['thepiratebay','ThePirateBay'],['kickasstorrents','KickassTorrents'],['torrentgalaxy','TorrentGalaxy'],['uindex','UIndex'],['knaben','Knaben'],['magnetdl','MagnetDL'],['horriblesubs','HorribleSubs'],['nyaasi','NyaaSi'],['animetosho','AnimeTosho'],['tokyotosho','TokyoTosho'],['anidex','AniDex'],['nekobt','nekoBT'],['rutor','Rutor'],['rutracker','Rutracker'],['comando','Comando'],['bludv','BluDV'],['micoleaodublado','MicoLeaoDublado'],['torrent9','Torrent9'],['ilcorsaronero','ilCorSaRoNeRo'],['mejortorrent','MejorTorrent'],['wolfmax4k','Wolfmax4k'],['cinecalidad','Cinecalidad'],['besttorrents','BestTorrents']];
const TIO_LANGS=[['Japanese','Japanese','🇯🇵'],['Russian','Russian','🇷🇺'],['Italian','Italian','🇮🇹'],['Portuguese','Portuguese','🇵🇹'],['Spanish','Spanish','🇪🇸'],['Latino','Latino','🌎'],['Korean','Korean','🇰🇷'],['Chinese','Chinese','🇨🇳'],['Taiwanese','Taiwanese','🇹🇼'],['French','French','🇫🇷'],['German','German','🇩🇪'],['Dutch','Dutch','🇳🇱'],['Hindi','Hindi','🇮🇳'],['Telugu','Telugu','🇮🇳'],['Tamil','Tamil','🇮🇳'],['Polish','Polish','🇵🇱'],['Lithuanian','Lithuanian','🇱🇹'],['Latvian','Latvian','🇱🇻'],['Estonian','Estonian','🇪🇪'],['Czech','Czech','🇨🇿'],['Slovakian','Slovakian','🇸🇰'],['Slovenian','Slovenian','🇸🇮'],['Hungarian','Hungarian','🇭🇺'],['Romanian','Romanian','🇷🇴'],['Bulgarian','Bulgarian','🇧🇬'],['Serbian','Serbian','🇷🇸'],['Croatian','Croatian','🇭🇷'],['Ukrainian','Ukrainian','🇺🇦'],['Greek','Greek','🇬🇷'],['Danish','Danish','🇩🇰'],['Finnish','Finnish','🇫🇮'],['Swedish','Swedish','🇸🇪'],['Norwegian','Norwegian','🇳🇴'],['Turkish','Turkish','🇹🇷'],['Arabic','Arabic','🇸🇦'],['Persian','Persian','🇮🇷'],['Hebrew','Hebrew','🇮🇱'],['Vietnamese','Vietnamese','🇻🇳'],['Indonesian','Indonesian','🇮🇩'],['Malay','Malay','🇲🇾'],['Thai','Thai','🇹🇭']];
const TIO_DEBRID=[['none','None'],['realdebrid','Real-Debrid'],['premiumize','Premiumize'],['alldebrid','AllDebrid'],['debridlink','DebridLink'],['easydebrid','EasyDebrid'],['offcloud','Offcloud'],['torbox','TorBox'],['putio','Put.io'],['highway','HighWay']];

let player,seq=0,query='',genre='',profiles=[],busy=false,scanned=false,activeEmbed=null,selectedEpisodeKey=null,embedSeq=0,activeParty=null,partyRefreshTimer=null,autoNextTimer=null;
const timelineKey=k=>'kushion_watch_position_'+k;
function savedTimeline(k){const n=Number(localStorage.getItem(timelineKey(k)));return Number.isFinite(n)?Math.max(0,Math.min(86400,n)):0;}
function storeTimeline(k,n){if(!Number.isFinite(n))return;const v=Math.max(0,Math.min(86400,n));localStorage.setItem(timelineKey(k),String(v));if(activeEmbed?.key===k)activeEmbed.lastPosition=v;}
function providerCommand(embed,action,position){if(!embed?.frame?.contentWindow)return false;if(embed.provider==='vsembed'){embed.frame.contentWindow.postMessage({player:true,action:action==='seek'?'seek'+Math.max(0,Math.floor(position||0)):action},'*');return true;}return false;}
let partyProgressTimer=null;
function broadcastEmbedProgress(embed,status){if(!activeParty||!embed)return;const now=Date.now();if(status&&status!=='playing'&&status!=='paused')status=undefined;if(!status&&now-(embed.lastPartySync||0)<2800)return;embed.lastPartySync=now;const body={code:activeParty.code,key:activeParty.hostKey,position:Math.floor(embed.lastPosition||0),...(status?{status}:{}),episode:embed.key,media:{title:embed.title||'Now playing',kind:embed.kind||'movie',tmdbId:embed.tmdbId,provider:embed.provider,season:embed.season,episode:embed.episode}};api('/api/party/command',{body}).catch(()=>{});}
const route=()=>(location.hash.split('?')[0].slice(2)||'home').split('/');
const goto=x=>location.hash==='#/'+x?render():location.hash='#/'+x;
const me=()=>profiles.find(p=>p.id===state.profile);
const brand=`<a class="brand" href="#/home" aria-label="Kushion home">${ICON}${WORDMARK}</a>`;
const action=(a,label,ic,css='')=>`<button class="btn ${css}" data-action="${a}">${icon(ic)}${label}</button>`;
const avatar=p=>`<span class="avatar" style="--tint:${/^#[0-9a-f]{6}$/i.test(p.color)?p.color:'#7cf05a'}">${esc(p.name.trim()[0]?.toUpperCase())}</span>`;
const nav=[['home','Home','home'],['movies','Movies','film'],['tv','TV Shows','tv'],['free','Free films','play'],['videos','My videos','folder'],['list','My List','bookmark']];
const ico=(a,label,ic)=>`<button class="tool" data-action="${a}" title="${label}" aria-label="${label}">${icon(ic)}</button>`;
const badge=t=>t.section==='tv'?'TV show':'Movie';
const byId=id=>state.byId.get(id);
const itemIds=t=>t.section==='tv'?t.ranges.flatMap(r=>Array.from({length:r.last-r.first+1},(_,i)=>t.id+'_s'+r.season+'e'+(r.first+i))):[t.id];
const progress=id=>state.library.progress[id];
const saved=t=>state.library.myList.includes(t.id);
function savedButton(t){
 return `<button id="save-title" aria-pressed="${saved(t)}" class="btn glass" data-action="save" data-id="${t.id}">${icon(saved(t)?'check':'plus')}${saved(t)?'In My List':'My List'}</button>`;
}
const region=()=>state.library?.region||'NZ';
function watchedButton(t){
 const done=progress(t.id)?.done;
 return t.section==='tv'?'':`<button class="btn small ghost" data-action="watched" data-id="${t.id}" aria-pressed="${!!done}">${icon(done?'check':'eye')}${done?'Watched':'Mark watched'}</button>`;
}
// Ad blockers exist only in the installed app, which can block requests. A normal browser tab cannot.
const desktop=window.kushionDesktop,device=window.kushionPlatform||''; // device: 'android', 'webos' or empty on a PC
let blockers=null;
function blockerBadge(){
 if(!desktop||!blockers)return '';
 const on=blockers.items.filter(b=>b.on),title=on.length?'Ad blockers on: '+on.map(b=>b.name).join(', ')+'. '+blockers.blocked+' ads blocked since Kushion opened.':'Ad blockers are off';
 return `<a class="blockers ${on.length?'on':''}" href="#/settings/extensions" title="${esc(title)}" aria-label="${esc(title)}">${icon('shield')}<span>${on.length?on.map(b=>`<i>${esc(b.tag)}</i>`).join(''):'Off'}</span></a>`;
}
function showBlockers(info){
 if(info)blockers=info;
 const old=$('.blockers');if(old)old.outerHTML=blockerBadge();
 for(const b of blockers?.items||[]){const box=$('[data-blocker="'+b.id+'"]');if(box)box.checked=b.on}
}
desktop?.onBlockers(showBlockers);
if(desktop)setInterval(()=>{if(!document.hidden)desktop.blockers().then(showBlockers).catch(()=>{})},15000);
function header(page){
 return `<header class="top"><div class="frame bar">${brand}
  <nav>${nav.map(([key,title,ic])=>`<a ${page===key?'aria-current="page"':''} href="#/${key}">${icon(ic)}${title}</a>`).join('')}</nav>
  <div class="tools">${ico('search','Search titles','search')}${blockerBadge()}
  <button class="btn small add" data-action="add" aria-label="Add title">${icon('plus')}<span>Add title</span></button>
  ${ico('guide','Quick tour','help')}<a class="tool" href="#/settings" title="Settings" aria-label="Settings">${icon('gear')}</a>
  <button class="profile" data-action="account" aria-label="Profile menu">${avatar(me())}${icon('down')}</button></div>
  </div></header><main class="frame" id="main"></main>`;
}
const footer=`<footer class="frame"><span>Kushion &nbsp; · &nbsp; Made for the couch</span><button data-action="guide">Quick tour</button><button data-action="about">About &amp; credits</button></footer>`;
function metadata(t){
 const len=t.section==='tv'?t.ranges.length+(t.ranges.length===1?' season':' seasons'):t.runtime;
 return `<div class="facts">${t.score?`<strong title="TMDB user score">${icon('star')}${(Number(t.score)/10).toFixed(1)}</strong>`:''}${[t.year,len,t.genres?.slice(0,2).join(' · ')].filter(Boolean).map(v=>`<span>${esc(v)}</span>`).join('')}</div>`;
}
function art(src,alt='',cls='',lazy=true){return src?`<img src="${esc(src)}" class="${cls}" alt="${esc(alt)}" ${lazy?'loading="lazy"':''} decoding="async" referrerpolicy="no-referrer">`:''}
function card(t){
 const done=progress(t.id)?.done;
 return `<article class="card"><a href="#/title/${t.id}" aria-label="${esc(t.title)}">
  <div class="pic"><span class="ph">${icon(t.section==='tv'?'tv':'film')}${esc(t.title)}</span>${art(t.poster||t.artwork,t.title)}
  <span class="hover-play">${icon('info')}</span>${done?`<span class="done">${icon('check')}</span>`:''}</div>
  <b>${esc(t.title)}</b><small>${[t.year,t.genres?.[0]||badge(t)].filter(Boolean).map(esc).join(' · ')}</small>
  </a></article>`;
}
function row(title,items,link){
 if(!items.length)return '';
 return `<section class="row"><div class="rowhead"><h2>${esc(title)}</h2>${link?`<a href="#/${link}">View all ${icon('right')}</a>`:''}<div class="arrows">${ico('left','Scroll left','left')}${ico('right','Scroll right','right')}</div></div>
 <div class="strip">${items.map(t=>card(t)).join('')}</div></section>`;
}
function resumeRow(){
 const items=resumeList();
 if(!items.length)return '';
 return `<section class="row"><div class="rowhead"><h2>Continue watching</h2><div class="arrows">${ico('left','Scroll left','left')}${ico('right','Scroll right','right')}</div></div>
 <div class="strip">${items.map(v=>kcard(v).replace('</article>',`<button class="corner hide" data-action="hide" aria-label="Remove from Continue watching" data-id="${esc(v.id)}">${icon('close')}</button></article>`)).join('')}</div></section>`;
}
function home(){
 const {items,myList}=state.library,k=state.kushion;
 return resumeRow()+
  krow('My videos',k.videos.slice(0,14))+
  row('Recently added',items.filter(t=>!t.starter&&!t.discovered))+
  row('My List',myList.map(byId).filter(Boolean),'list')+
  '<div id="shelf-movie">'+row('Movies',items.filter(t=>t.section==='movies'&&t.starter),'movies')+'</div>'+
  '<div id="shelf-tv">'+row('TV shows',items.filter(t=>t.section==='tv'&&t.starter),'tv')+'</div>'+
  // Above the catalogue, which keeps loading as you scroll, so this row stays reachable.
  krow('Free films to watch now',k.free.slice(0,12))+'<section id="catalogue"></section>';
}
function showHome(){
 $('#main').innerHTML=home();
 loadFeed($('#catalogue'),'all',card,row,true);
}
function title(t){
 if(!t)return empty('Title unavailable','It may have been removed or saved under a different profile.');
 const season=t.ranges?.[0]?.season;
 const tio=window.kushionTorrentio||{installed:false,debrid:false};
 const tioOpts=tio.installed?`<option value="torrentio">TorrentIO</option>${tio.debrid?'<option value="torrentio-debrid">TorrentIO*</option>':''}`:'';
 return (t.tmdbId?`<section class="box embed-box"><div id="embed-frame" class="embed-frame" aria-label="Video player" ${device==='webos'||window.kushionTV?'tabindex="0"':''}><p class="muted">Loading player…</p></div><div class="now-title"><h1>${esc(t.title)}</h1>${metadata(t)}</div><section class="playback-selection" aria-label="Playback selection"><div class="embed-controls"><label class="field"><span>Provider</span><select class="input" id="embed-provider" aria-label="Streaming provider"><option value="vidy">Vidy</option><option value="vidup">VidUp (unverified format)</option><option value="vsembed" selected>VSEmbed (recommended)</option><option value="vidfast">VidFast</option><option value="vidcore">VidCore</option><option value="vidnext">VidNext (unverified format)</option><option value="vidnest">VidNest</option><option value="vidrock">VidRock</option>${tioOpts}</select></label>${t.section==='tv'?`<label class="field"><span>Season</span><select class="input" id="embed-season" aria-label="Season">${t.ranges.map(r=>`<option value="${r.season}" ${r.season===season?'selected':''}>${r.season?'Season '+r.season:'Specials'}</option>`).join('')}</select></label>`:''}${savedButton(t)}</div><div class="player-tools"><button class="btn small" type="button" data-action="embed-full">${icon('expand')}Full screen</button>${t.section==='tv'?'':watchedButton(t)}<button class="btn small ghost" type="button" data-action="provider-fallback">No video? Switch to VSEmbed</button>${t.editable?action('edit','Edit title','edit','small ghost')+action('remove','Remove','trash','small ghost'):''}</div><p id="provider-status" class="muted provider-status" role="status">Loading player…</p>${t.section==='tv'?`<h3 class="episode-heading">Episode watch history &amp; selection</h3><label class="switch"><input id="auto-next-episode" type="checkbox" ${localStorage.getItem('kushion.autoNextEpisode')!=='0'?'checked':''}><i></i> Auto-play next episode</label><p class="muted">When an episode finishes, Kushion can automatically start the next episode. If this is the last episode of a season, it continues into the next available season.</p><div id="episodes" aria-label="Episode watch history and episode selection"></div>`:''}</section></section>`:'')+
 row('More to explore',state.library.items.filter(x=>x.id!==t.id&&x.section===t.section&&x.genres?.some(v=>t.genres?.includes(v))).slice(0,10),t.section);
}
function seasonEpisodes(t,season){
 return itemIds(t).filter(id=>id.startsWith(t.id+'_s'+season+'e')).map(id=>({id,number:Number(id.split('e').at(-1))}));
}
function showEpisodes(t){
 if(t?.section!=='tv')return;
 const episodeContainer=$('#episodes');
 if(!episodeContainer)return;
 const season=$('#embed-season')?.value||t.ranges?.[0]?.season;
 const list=seasonEpisodes(t,season);
 episodeContainer.innerHTML=list.map(({id,number})=>{
  const pr=progress(id),selected=selectedEpisodeKey===id;
  const status=pr?.done?'Watched':selected?'Now playing':pr?.pos?'In progress':'Not watched';
  return `<button class="episode${pr?.done?' is-watched':''}" data-action="play-episode" data-id="${id}" aria-pressed="${selected}" title="${pr?.done?'Watched · click to replay':'Play episode '+number}">${icon(pr?.done?'check':selected?'play':'circle')}<span class="episode-name">Episode ${number}</span><small class="episode-status">${status}</small>${pr?.pos&&!pr.done?`<small class="episode-progress">${fmtTime(pr.pos)}</small>`:''}</button>`;
 }).join('');
}
// The server chosen in Settings: the Watch Party one while a party is running, otherwise the main one.
const preferredServer=()=>(activeParty?state.library?.partyProvider:state.library?.mainProvider)||'vsembed';
// ---- Mini player ----
// Clicking inside an embedded player is the only sign of use a plain browser can see.
window.addEventListener('blur',()=>setTimeout(()=>{if(activeEmbed&&document.activeElement===activeEmbed.frame)activeEmbed.used=true}));
// Before a page is replaced, move a playing video to the corner. A paused or untouched one just closes.
async function keepPlaying(){
 if(player){
  const p=player;player=null;closeGuide();
  const home=p.video.parentNode,next=p.video.nextSibling;
  if(p.active&&!p.video.paused&&dock({kind:'own',id:p.info.id,title:p.info.title,hash:'#/play/'+encodeURIComponent(p.info.id),media:p.video,player:p,home,next,onClose:()=>p.destroy()})){p.root.hidden=true;document.title='Kushion'}
  else p.destroy();
  return;
 }
 if(docked())return;
 const a=activeEmbed;if(!a?.frame.isConnected)return;
 let on=null;if(desktop)try{on=await desktop.mediaPlaying()}catch{}
 if(a!==activeEmbed||docked()||!a.frame.isConnected)return;
 if(!(on??a.used)||!dock({kind:'embed',id:a.titleId,title:a.title+(a.kind==='tv'?' · S'+a.season+' E'+a.episode:''),hash:'#/title/'+a.titleId,media:a.frame,onClose:()=>{a.frame.remove();if(activeEmbed===a)activeEmbed=null}}))activeEmbed=null;
}
function playOrResume(t){
 const box=$('#embed-frame'),item=docked(),status=$('#provider-status');
 if(item?.kind==='embed'&&item.id===t.id){
  const a=activeEmbed;box.replaceChildren();takeBack(box);
  selectedEpisodeKey=a.key;$('#embed-provider').value=a.provider;if($('#embed-season'))$('#embed-season').value=a.season;
  if(status)status.textContent='Still playing from where you were.';showEpisodes(t);return;
 }
 const season=Number($('#embed-season')?.value||t.ranges?.[0]?.season||1),first=n=>t.section==='tv'?seasonEpisodes(t,n)[0]?.number||1:1;
 if(t.section==='tv')showEpisodes(t);
 if(!item)return loadEmbed(t,season,first(season));
 box.innerHTML=`<div class="still-playing"><p class="muted">${esc(item.title)} is playing in the mini player.</p><button class="btn red" type="button">${icon('play')}Play this instead</button></div>`;
 if(status)status.textContent='';
 $('button',box).onclick=()=>{const n=Number($('#embed-season')?.value||season);loadEmbed(t,n,first(n))};
}

async function loadTorrentio(t,season,episode,wantDebrid){
 closeMini(); const box=$('#embed-frame'),status=$('#provider-status'); if(!box)return;
 const key=t.section==='tv'?`${t.id}_s${season}e${episode}`:t.id; const request=++embedSeq; selectedEpisodeKey=key; activeEmbed=null; showEpisodes(t);
 if(status)status.textContent='Searching TorrentIO'+(wantDebrid?'*':'')+'…';
 box.innerHTML='<p class="muted">Searching TorrentIO for playable sources…</p>';
 try{
  const qs=new URLSearchParams({kind:t.section,tmdbId:String(t.tmdbId||''),title:t.title,year:t.year||'',season:String(season),episode:String(episode)});
  const data=await api('/api/torrentio/streams?'+qs);
  if(request!==embedSeq||!box.isConnected)return;
  let streams=(data.streams||[]).filter(s=>s&&(/^(https?:\/\/)/i.test(s.url||'')||s.infoHash||s.magnet));
  if(wantDebrid)streams=streams.filter(s=>/^https?:\/\//i.test(s.url||''));
  if(!streams.length){box.innerHTML=`<div class="muted">${data.reason?esc(data.reason):wantDebrid?'No premium TorrentIO* links were returned. Check the debrid key/configuration.':'No TorrentIO streams were returned.'}</div>`;if(status)status.textContent='TorrentIO returned no playable sources.';return;}
  const list=streams.slice(0,80); box.innerHTML=`<div class="torrentio-results"><div class="torrentio-head"><b>${wantDebrid?'TorrentIO*':'TorrentIO'} sources</b><span class="muted">${list.length} result${list.length===1?'':'s'}</span></div><div class="torrentio-streams">${list.map((x,i)=>`<button class="torrentio-stream" data-ti="${i}"><b>${esc(x.name||'TorrentIO')}</b><span>${esc(x.title||x.description||'')}</span><i>${/^https?:\/\//i.test(x.url||'')?'Play':(x.infoHash||x.magnet)?'Needs debrid':'Open'}</i></button>`).join('')}</div></div>`;
  $$('.torrentio-stream',box).forEach(b=>b.onclick=()=>playTorrentioStream(t,list[+b.dataset.ti],key));
  if(status)status.textContent=wantDebrid?'TorrentIO* ready — debrid links only.':'TorrentIO ready — select a source.';
 }catch(e){box.innerHTML=`<p class="muted">Could not load TorrentIO: ${esc(e.message)}</p>`;if(status)status.textContent='TorrentIO failed.';}
}
function playTorrentioStream(t,s,key){
 const url=s&&s.url;if(!/^https?:\/\//i.test(url||'')){toast('This TorrentIO result is a raw torrent. Configure a premium debrid service in Settings → Addons to get a playable link.');return;}
 const box=$('#embed-frame'); if(!box)return; const request=++embedSeq; const resumeAt=savedTimeline(key);
 const v=document.createElement('video');v.controls=true;v.autoplay=true;v.playsInline=true;v.preload='metadata';v.style.cssText='width:100%;height:100%;background:#000;object-fit:contain';v.src=url;
 activeEmbed={titleId:t.id,key,season:Number($('#embed-season')?.value||1),episode:Number(key.match(/_s\d+e(\d+)$/)?.[1]||1),provider:'torrentio',frame:v,lastPosition:resumeAt,lastPartySync:0,title:t.title,kind:t.section,tmdbId:String(t.tmdbId)};
 box.replaceChildren(v); if(resumeAt>0)v.addEventListener('loadedmetadata',()=>{try{v.currentTime=resumeAt}catch{}},{once:true});
 v.addEventListener('timeupdate',()=>{storeTimeline(key,v.currentTime);broadcastEmbedProgress(activeEmbed)});v.addEventListener('play',()=>broadcastEmbedProgress(activeEmbed,'playing'));v.addEventListener('pause',()=>broadcastEmbedProgress(activeEmbed,'paused'));v.addEventListener('ended',()=>handleEpisodeEnded(t,key));
 v.play().catch(()=>{}); const status=$('#provider-status');if(status)status.textContent='Playing TorrentIO source.';
}
async function loadEmbed(t,season,episode){
 closeMini();
 const provider=$('#embed-provider'),box=$('#embed-frame');
 if(!provider||!box)return;
 const status=$('#provider-status');
 if(provider.value==='torrentio'||provider.value==='torrentio-debrid') return loadTorrentio(t,season,episode,provider.value==='torrentio-debrid');
 if(status)status.textContent=provider.value==='vsembed'?'Loading VSEmbed…':'Loading provider. If a full-screen ad appears with no video, use the VSEmbed fallback below.';
 const key=t.section==='tv'?`${t.id}_s${season}e${episode}`:t.id;
 const request=++embedSeq;selectedEpisodeKey=key;activeEmbed=null;
 showEpisodes(t);
 box.innerHTML='<p class="muted">Connecting to '+esc(provider.options[provider.selectedIndex]?.text||'provider')+'…</p>';
 try{
  const data=await api('/api/embeds?provider='+encodeURIComponent(provider.value)+'&kind='+t.section+'&id='+t.tmdbId+'&season='+season+'&episode='+episode);
  if(request!==embedSeq||!box.isConnected)return;
  const frame=document.createElement('iframe');frame.title=t.title+' player';/* The stars matter: without them a server that redirects to another site loses fullscreen. */frame.allow='autoplay *; fullscreen *; encrypted-media *; picture-in-picture *';frame.allowFullscreen=true;frame.referrerPolicy='no-referrer';frame.loading='eager';
  const resumeAt=savedTimeline(key);
  activeEmbed={titleId:t.id,key,season:Number(season),episode:Number(episode),provider:provider.value,frame,lastPosition:resumeAt,lastPartySync:0,title:t.title,kind:t.section,tmdbId:String(t.tmdbId)};
  if(activeParty){api('/api/party/command',{body:{code:activeParty.code,key:activeParty.hostKey,status:'paused',position:resumeAt,episode:key,media:{title:t.title,kind:t.section,tmdbId:t.tmdbId,provider:provider.value,season:Number(season),episode:Number(episode)}}}).catch(()=>{});}
  box.replaceChildren(frame);
  let settled=false;
  const loadTimer=setTimeout(()=>{
   if(request!==embedSeq||!box.isConnected||settled)return;
   settled=true;frame.remove();
   box.innerHTML='<p class="muted">The selected provider did not finish loading. Try another provider or select this provider again to retry.</p>';
   if(activeEmbed?.frame===frame)activeEmbed=null;if(status)status.textContent='Provider failed to finish loading. Try VSEmbed.';
  },25000);
  frame.addEventListener('load',()=>{if(request!==embedSeq)return;settled=true;clearTimeout(loadTimer);if(status)status.textContent=provider.value==='vsembed'?'VSEmbed player page loaded. Guests may need to click Play once before host controls work.':'Provider page loaded, but Kushion cannot verify video playback inside this cross-origin player. If an ad covers the whole player and no video appears, switch to VSEmbed.';},{once:true});
  frame.addEventListener('error',()=>{if(request!==embedSeq)return;settled=true;clearTimeout(loadTimer);frame.remove();box.innerHTML='<p class="muted">The selected provider could not be loaded. Try another provider.</p>';if(activeEmbed?.frame===frame)activeEmbed=null;if(status)status.textContent='Provider failed to load. Try VSEmbed.';},{once:true});
  // startAt is documented by VSEmbed; other servers may ignore this standard resume hint.
  const embedUrl=new URL(data.url);if(resumeAt>0)embedUrl.searchParams.set('startAt',String(Math.floor(resumeAt)));frame.src=embedUrl.toString();
  $$('.episode').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.id===key)));
 }catch(e){if(request!==embedSeq)return;box.innerHTML=`<p class="muted">Could not load this provider: ${esc(e.message)}</p>`;activeEmbed=null;if(status)status.textContent='Provider failed to load. Try VSEmbed.';}
}
async function markEpisodeWatched(key){
 if(!key||progress(key)?.done)return;
 await api('/api/watched',{body:{id:key,watched:true}});
 state.library.progress[key]={pos:0,dur:0,at:Date.now(),done:true};
 const t=byId(key.split('_s')[0]);if(t&&$('#episodes'))showEpisodes(t);
 toast('Episode marked watched',3200,'Complete');
}
function autoNextEnabled(){return localStorage.getItem('kushion.autoNextEpisode')!=='0'}
function nextEpisodeFor(t,key){
 if(!t||t.section!=='tv')return null;
 const m=String(key||'').match(/_s(\d+)e(\d+)$/);if(!m)return null;
 const season=Number(m[1]),episode=Number(m[2]);
 const same=seasonEpisodes(t,season).sort((a,b)=>a.number-b.number);
 const idx=same.findIndex(x=>x.number===episode);
 if(idx>=0&&same[idx+1])return {season,episode:same[idx+1].number};
 const seasons=(t.ranges||[]).map(r=>Number(r.season)).filter(Number.isFinite).sort((a,b)=>a-b);
 const nextSeason=seasons.find(x=>x>season);if(nextSeason!=null){const first=seasonEpisodes(t,nextSeason).sort((a,b)=>a.number-b.number)[0];if(first)return {season:nextSeason,episode:first.number};}
 return null;
}
function queueNextEpisode(t,key){
 if(!autoNextEnabled()||!t||t.section!=='tv')return;
 const next=nextEpisodeFor(t,key);if(!next)return;
 if(autoNextTimer)clearInterval(autoNextTimer);
 let left=5;const status=$('#provider-status');if(status)status.textContent=`Next episode starts in ${left}…`;
 const token=++embedSeq;
 autoNextTimer=setInterval(()=>{
  if(token!==embedSeq){clearInterval(autoNextTimer);autoNextTimer=null;return;}
  left--;if(status)status.textContent=left>0?`Next episode starts in ${left}…`:'Loading next episode…';
  if(left<=0){clearInterval(autoNextTimer);autoNextTimer=null;loadEmbed(t,next.season,next.episode);}
 },1000);
}
async function handleEpisodeEnded(t,key){
 try{await markEpisodeWatched(key)}catch(e){toast(e.message)}
 queueNextEpisode(t,key);
}
// Cross-origin providers may report progress through postMessage. We only trust messages
// from the active iframe and the provider host allowlist; unsupported providers remain manual.
const providerHosts=['vidy.st','vidup.to','vsembed.ru','vidfast.vc','vidcore.io','vidnext.pro','vidnest.fun','vidrock.to'];
window.addEventListener('message',e=>{
 const a=activeEmbed;if(!a||e.source!==a.frame.contentWindow)return;
 let host='';try{host=new URL(e.origin).hostname.toLowerCase()}catch{return}
 if(!providerHosts.some(h=>host===h||host.endsWith('.'+h)))return;
 let d=e.data;if(typeof d==='string'){try{d=JSON.parse(d)}catch{d={event:d}}}if(!d||typeof d!=='object')return;
 const payload=d.data&&typeof d.data==='object'?{...d,...d.data}:d;
 const rawType=String(payload.event||payload.player_status||payload.action||d.type||'').toLowerCase();
 const type=rawType.replace(/^player[_:-]?/,'').replace(/[_ ]/g,'-');
 const pos=Number(payload.player_progress??payload.currentTime??payload.current_time??payload.position??payload.time);
 if(Number.isFinite(pos)&&pos>=0&&pos<=86400){storeTimeline(a.key,pos);broadcastEmbedProgress(a);}
 if(['playing','play','started-playing','timeupdate'].includes(type))broadcastEmbedProgress(a,'playing');
 if(['paused','pause'].includes(type))broadcastEmbedProgress(a,'paused');
 if(['ended','video-ended','complete','completed','playback-ended'].includes(type)){const t=byId(a.titleId);handleEpisodeEnded(t,a.key);}
});
const empty=(h,txt,button='')=>`<div class="blank">${icon('bookmark')}<h2>${esc(h)}</h2><p>${esc(txt)}</p>${button||'<a class="btn red" href="#/home">Browse titles</a>'}</div>`;
function browse(page){
 const {items,myList}=state.library;
 const list=page==='list'?myList.map(byId).filter(Boolean):page==='search'?items:items.filter(t=>t.section===page);
 const genres=[...new Set(list.flatMap(t=>t.genres||[]))].sort();
 const name=page==='search'?'Search':nav.find(([k])=>k===page)[1];
 $('#main').innerHTML=`<div class="listing"><h1>${name}</h1>${page==='list'?'':`<p class="muted lead">Films and shows from TMDB. Choose a title to open its player.</p>`}
 <div class="filter"><label>${icon('search')}<input type="search" placeholder="Search titles or TMDB IDs" aria-label="Search titles" id="query" value="${esc(query)}"></label>
  <select aria-label="Genre" id="genre" class="input"><option value="">All genres</option>${genres.map(g=>`<option>${esc(g)}</option>`).join('')}</select></div>
 ${page==='list'?'':`<div class="bridge-controls"><p>${icon('globe')} ${state.library.providerSearch?(page==='movies'?'Search TMDB and Cinemeta':page==='tv'?'Search TMDB and TVmaze':'Search TMDB, Cinemeta and TVmaze'):'Search TMDB'}</p></div>`}
 <div id="kmine"></div><div id="results"></div><section id="online"></section></div>`;
 const update=()=>{
  query=$('#query').value;genre=$('#genre').value;
  const q=query.trim().toLowerCase();
  const filtered=list.filter(t=>(!genre||t.genres?.includes(genre))&&(!q||t.title.toLowerCase().includes(q)||String(t.tmdbId)===q));
  const more=q&&page!=='list'?`<div class="search-more">${action('add-query','Add by TMDB ID','plus','small')}</div>`:'';
  cleanupFeed();$('#online').replaceChildren();
  const favs=page==='list'?state.kushion.favourites.filter(v=>!q||v.title.toLowerCase().includes(q)):page==='search'?kushionMatches(q):[];
  $('#kmine').innerHTML=favs.length?krow(page==='list'?'Favourite videos':'Plays in Kushion',favs):'';
  const online=page!=='list'&&!genre,kind=page==='movies'?'movie':page==='tv'?'tv':'all';
  const grid=`<div class="grid">${filtered.map(t=>card(t)).join('')}</div>`;
  $('#results').innerHTML=filtered.length?grid:!myList.length&&!favs.length&&page==='list'?empty('Your list is empty','Select My List on a title, or the heart on a video, to find it here.'):online||favs.length?'':empty('No matches','Try another title or clear the genre filter.');
  if(online){
   if(q)remoteSearch($('#online'),query,kind,filtered,card,region());
   else loadFeed($('#online'),kind,card,row);
  }
  if(more)$('#online').insertAdjacentHTML('beforeend',more);
 };
 $('#query').oninput=update;$('#genre').onchange=update;update();if(page==='search')$('#query').focus();
}
function add(t,seed){
 webDialog(t,async id=>{state.library=null;goto('title/'+id)},seed);
}
// Settings is redrawn each time it opens, so the running party is put back from here.
function showParty(){
 const note=$('#party-status'),p=activeParty;if(!note||!p)return;
 if(!p.url){if(p.connecting)note.textContent='Connecting to Cloudflare. This can take up to a minute…';return}
 note.textContent='Party '+p.code+' is active. Share this invite link:';
 $('#party-link').innerHTML='<a href="'+esc(p.url)+'" target="_blank" rel="noopener">'+esc(p.url)+'</a> <button class="btn small ghost" id="copy-party">Copy link</button>';
 $('#copy-party').onclick=()=>navigator.clipboard.writeText(p.url).then(()=>toast('Invite link copied')).catch(()=>toast('Copy the link manually'));
}
async function refreshPartyHost(){if(!activeParty||!$('#party-people'))return;try{const r=await api('/api/party/room',{body:{code:activeParty.code,key:activeParty.hostKey}});$('#party-people').innerHTML='<h3>Participants</h3>'+r.people.map(x=>'<div class="party-person">'+esc(x.name)+(x.host?' · Host':'')+(!x.host?'<button class="btn small ghost" data-action="party-transfer" data-person="'+esc(x.id)+'">Make host</button>':'')+'</div>').join('');}catch(e){if($('#party-people'))$('#party-people').textContent=e.message;}}
const settingsTabs=on=>`<div class="tabs" role="tablist">${[['','General'],['addons','Addons'],['extensions','Extensions']].map(([k,label])=>`<a role="tab" aria-selected="${k===on}" href="#/settings${k?'/'+k:''}">${label}</a>`).join('')}</div>`;
async function extensions(){
 if(desktop)blockers=await desktop.blockers();
 if(route()[1]!=='extensions')return;
 $('#main').innerHTML=`<div class="settings"><div class="rowhead"><h1>Settings</h1></div>${settingsTabs('extensions')}
 <section class="box"><h2>Ad blockers</h2>${!desktop?`<p class="muted">${device?'LG TVs do not let apps block ads, so there are no ad blockers here. If a server shows too many, try another server.':'Ad blockers work in the installed Kushion app. They are not available when Kushion is open in a browser.'}</p>`:
 `<p class="muted">Turn on any mix. One is usually enough, and more can slow pages down. The ones that are on show next to the search button.</p>
 <div class="blocker-list">${blockers.items.map(b=>`<label class="switch blocker ${b.works?'':'off'}"><input type="checkbox" data-blocker="${b.id}" ${b.on?'checked':''} ${b.works?'':'disabled'}><i></i><span><b>${esc(b.name)}</b><small class="${b.works?'ok':'no'}">(${esc(b.status)})</small><small>${esc(b.about)}</small></span></label>`).join('')}</div>
 <p class="web-help">A change applies to the next video you open. ${device?'':'If an overlay still gets through, press Ctrl+Shift+X and click it to remove it. '}If a server refuses to play, try switching blockers off.</p>`}</section></div>`;
 $$('[data-blocker]').forEach(box=>box.onchange=async()=>{
  try{showBlockers(await desktop.blockers($$('[data-blocker]').filter(x=>x.checked).map(x=>x.dataset.blocker)));toast('Ad blockers saved. Applies to the next video you open.')}
  catch(e){toast(e.message);showBlockers()}
 });
}
const gb=n=>n>=1024**3?(n/1024**3).toFixed(2)+' GB':Math.round(n/1024**2)+' MB';
async function cacheBox(change,value){
 const node=$('#app-cache');if(!node||!desktop)return;
 const c=await desktop.cache(change,value);if(!node.isConnected)return;
 node.innerHTML=`<label class="switch"><input type="checkbox" ${c.auto?'checked':''}><i></i> Clear the cache automatically at 2 GB</label><p class="web-help">Using ${gb(c.size)} now. Clearing keeps your profiles, lists, settings and sign-ins.</p>`;
 $('input',node).onchange=e=>cacheBox('auto',e.target.checked).catch(err=>toast(err.message));
}

const TIO_PROVIDERS=[['yts','YTS',''],['eztv','EZTV',''],['rarbg','RARBG',''],['1337x','1337x',''],['ext','EXT',''],['thepiratebay','ThePirateBay',''],['kickasstorrents','KickassTorrents',''],['torrentgalaxy','TorrentGalaxy',''],['uindex','UIndex',''],['knaben','Knaben',''],['magnetdl','MagnetDL',''],['horriblesubs','HorribleSubs',''],['nyaasi','NyaaSi',''],['animetosho','AnimeTosho',''],['tokyotosho','TokyoTosho',''],['anidex','AniDex',''],['nekobt','nekoBT',''],['rutor','Rutor','🇷🇺'],['rutracker','Rutracker','🇷🇺'],['comando','Comando','🇵🇹'],['bludv','BluDV','🇵🇹'],['micoleaodublado','MicoLeaoDublado','🇵🇹'],['torrent9','Torrent9','🇫🇷'],['ilcorsaronero','ilCorSaRoNeRo','🇮🇹'],['mejortorrent','MejorTorrent','🇪🇸'],['wolfmax4k','Wolfmax4k','🇪🇸'],['cinecalidad','Cinecalidad','🇲🇽'],['besttorrents','BestTorrents','🇵🇱']];
const TIO_EXCLUDE=[['brremux','BluRay REMUX'],['hdrall','HDR/HDR10+/Dolby Vision'],['dolbyvision','Dolby Vision'],['dolbyvisionwithhdr','Dolby Vision + HDR'],['threed','3D'],['nonthreed','Non 3D (DO NOT SELECT IF NOT SURE)'],['4k','4k'],['1080p','1080p'],['720p','720p'],['480p','480p'],['other','Other (DVDRip/HDRip/BDRip…)'],['scr','Screener'],['cam','Cam'],['unknown','Unknown']];
const TIO_LANGS=[['japanese','Japanese','🇯🇵'],['russian','Russian','🇷🇺'],['italian','Italian','🇮🇹'],['portuguese','Portuguese','🇵🇹'],['spanish','Spanish','🇪🇸'],['latino','Latino','🇲🇽'],['korean','Korean','🇰🇷'],['chinese','Chinese','🇨🇳'],['taiwanese','Taiwanese','🇹🇼'],['french','French','🇫🇷'],['german','German','🇩🇪'],['dutch','Dutch','🇳🇱'],['hindi','Hindi','🇮🇳'],['telugu','Telugu','🇮🇳'],['tamil','Tamil','🇮🇳'],['polish','Polish','🇵🇱'],['lithuanian','Lithuanian','🇱🇹'],['latvian','Latvian','🇱🇻'],['estonian','Estonian','🇪🇪'],['czech','Czech','🇨🇿'],['slovakian','Slovakian','🇸🇰'],['slovenian','Slovenian','🇸🇮'],['hungarian','Hungarian','🇭🇺'],['romanian','Romanian','🇷🇴'],['bulgarian','Bulgarian','🇧🇬'],['serbian','Serbian','🇷🇸'],['croatian','Croatian','🇭🇷'],['ukrainian','Ukrainian','🇺🇦'],['greek','Greek','🇬🇷'],['danish','Danish','🇩🇰'],['finnish','Finnish','🇫🇮'],['swedish','Swedish','🇸🇪'],['norwegian','Norwegian','🇳🇴'],['turkish','Turkish','🇹🇷'],['arabic','Arabic','🇸🇦'],['persian','Persian','🇮🇷'],['hebrew','Hebrew','🇮🇱'],['vietnamese','Vietnamese','🇻🇳'],['indonesian','Indonesian','🇮🇩'],['malay','Malay','🇲🇾'],['thai','Thai','🇹🇭']];
const TIO_DEBRID=[['none','None',''],['realdebrid','RealDebrid','https://real-debrid.com/apitoken'],['premiumize','Premiumize','https://www.premiumize.me/account'],['alldebrid','AllDebrid','https://alldebrid.com/apikeys'],['debridlink','DebridLink','https://debrid-link.fr/webapp/apikey'],['easydebrid','EasyDebrid',''],['offcloud','Offcloud','https://offcloud.com/#/account'],['torbox','TorBox','https://torbox.app/settings'],['putio','Put.io',''],['highway','HighWay','https://cloud.high-way.me/#sessions']];
function tioSegment(c){
 const parts=[];const p=(c.providers||[]);if(p.length&&p.length<TIO_PROVIDERS.length)parts.push('providers='+p.join(','));
 parts.push('sort='+(c.sort||'qualityseeders'));if(c.limit)parts.push('limit='+Math.max(0,Math.min(50,+c.limit||0)));if(c.minseeders)parts.push('minseeders='+Math.max(0,Math.min(1000,+c.minseeders||0)));if(c.languages?.length)parts.push('language='+c.languages.join(','));if(c.exclude?.length)parts.push('qualityfilter='+c.exclude.join(','));if(c.sizelimit)parts.push('size='+encodeURIComponent(c.sizelimit));if(c.provider&&c.provider!=='none'){if(c.provider==='putio'&&c.clientid&&c.token)parts.push('putio='+encodeURIComponent(c.clientid+':'+c.token));else if(c.key)parts.push(c.provider+'='+encodeURIComponent(c.key));}return parts.join('|');
}
function debridKeyArea(provider,connected){
 const d=TIO_DEBRID.find(x=>x[0]===provider)||TIO_DEBRID[1];
 if(provider==='none')return '<p class="muted" style="margin:0">No debrid — Torrentio returns direct torrents (Minimum seeders applies). Playback works best with a debrid provider.</p>';
 const find=d[2]?' · <a href="'+esc(d[2])+'" target="_blank" rel="noopener noreferrer">Find API key →</a>':'';
 if(provider==='putio')return '<div class="tsec-h"><span>'+esc(d[1])+' Client ID &amp; Token</span></div><div class="stack"><input id="dcid" placeholder="'+(connected?'Replace Client ID':'Client ID')+'" autocomplete="off"><input id="dtok" type="password" placeholder="'+(connected?'Replace Token':'Token')+'" autocomplete="off"></div>';
 return '<div class="tsec-h"><span>'+esc(d[1])+' API key'+find+'</span></div><input id="dk" type="password" placeholder="'+(connected?'Paste a new API key to replace it':esc(d[1])+' API key')+'" autocomplete="off">';
}
function torrentioPanelHtml(cfg){
 const rd=cfg||{provider:'none',exclude:['scr','cam'],providers:[],languages:[],sort:'qualityseeders',limit:0,minseeders:0,sizelimit:''};
 const provider=rd.provider||'none',connected=!!cfg&&provider!=='none',sel=new Set(rd.providers||[]),allOn=sel.size===0,ex=new Set(rd.exclude||[]),langs=new Set(rd.languages||[]);
 const provChips=TIO_PROVIDERS.map(([c,n,f])=>'<button type="button" class="tchip'+(allOn||sel.has(c)?' on':'')+'" data-p="'+esc(c)+'">'+(f?f+' ':'')+esc(n)+'</button>').join('');
 const exChips=TIO_EXCLUDE.map(([c,n])=>'<button type="button" class="tchip'+(ex.has(c)?' on':'')+'" data-x="'+esc(c)+'">'+esc(n)+'</button>').join('');
 const langList=TIO_LANGS.map(([c,n,f])=>'<label class="chk"><input type="checkbox" data-l="'+esc(c)+'"'+(langs.has(c)?' checked':'')+'> '+f+' '+esc(n)+'</label>').join('');
 const sorts=TIO_SORTS.map(([c,n])=>'<option value="'+c+'"'+((rd.sort||'qualityseeders')===c?' selected':'')+'>'+esc(n)+'</option>').join('');
 const debridOpts=TIO_DEBRID.map(([c,n])=>'<option value="'+c+'"'+(provider===c?' selected':'')+'>'+esc(n)+'</option>').join('');
 const status=connected?'<b style="color:#5ef08f">Configured</b>. <span class="muted">Torrentio is installed for this profile.</span>':'<span class="muted">Pick a debrid provider, enter your API key, set your options, then Connect. Torrentio installs for this profile automatically.</span>';
 return '<div class="panel hl" id="tio"><h3>Torrentio</h3><p style="margin-top:0">'+status+'</p><div class="tgrid"><label class="tfield"><span>Debrid provider</span><select id="dprov">'+debridOpts+'</select></label></div><div id="dkeywrap" style="margin-top:12px">'+debridKeyArea(provider,connected)+'</div><div class="tgrid" style="margin-top:16px"><label class="tfield"><span>Sorting</span><select id="tsort">'+sorts+'</select></label><label class="tfield"><span>Max results per quality</span><input id="tlimit" type="number" min="0" max="50" placeholder="All results" value="'+(rd.limit||'')+'"></label></div><div class="tgrid"><label class="tfield"><span>Minimum seeders</span><input id="tseed" type="number" min="0" max="1000" placeholder="0 (show all)" value="'+(rd.minseeders||'')+'"></label><label class="tfield"><span>Video size limit</span><input id="tsize" type="text" placeholder="e.g. 2GB or 2GB,500MB" value="'+esc(rd.sizelimit||'')+'"></label></div><div class="tsec"><div class="tsec-h"><span>Providers</span><button type="button" class="tlink" id="tall">'+(allOn?'Clear all':'Select all')+'</button></div><div class="tchips" id="tprov">'+provChips+'</div></div><div class="tsec"><div class="tsec-h"><span>Priority language</span></div><div class="tlang" id="tlang">'+langList+'</div></div><div class="tsec"><div class="tsec-h"><span>Exclude resolutions</span></div><div class="tchips" id="texcl">'+exChips+'</div></div><div class="row" style="margin-top:16px"><button class="btn pri" id="tsave">'+(connected?'Save Torrentio settings':'Connect & install Torrentio')+'</button>'+(connected?'<button type="button" class="btn dng" id="rdoff">Disconnect</button>':'')+'</div><p class="muted" style="margin:10px 0 0;font-size:13px">Your key is stored with your Kushion profile. Use content you have the right to watch.</p></div>';
}
async function addonsSettings(){
 const d=await api('/api/stremio/addons'); if(route()[0]!=='settings'||route()[1]!=='addons')return;
 const ti=d.addons?.find(a=>/torrentio/i.test(a.url+' '+(a.manifest?.name||''))); let tioCfg=null;
 if(ti){const seg=(ti.url.match(/torrentio\.strem\.fun\/(.*?)\/manifest\.json/i)||[])[1]||'';const vals={providers:[],exclude:['scr','cam'],languages:[],sort:'qualityseeders',limit:0,minseeders:0,sizelimit:'',provider:'none'};for(const x of seg.split('|')){const i=x.indexOf('='),k=i<0?x:x.slice(0,i),v=i<0?'':decodeURIComponent(x.slice(i+1));if(k==='providers')vals.providers=v.split(',').filter(Boolean);else if(k==='sort')vals.sort=v;else if(k==='limit')vals.limit=+v||0;else if(k==='minseeders')vals.minseeders=+v||0;else if(k==='language')vals.languages=v.split(',').filter(Boolean);else if(k==='qualityfilter')vals.exclude=v.split(',').filter(Boolean);else if(k==='size')vals.sizelimit=v;else if(TIO_DEBRID.some(q=>q[0]===k)){vals.provider=k;if(k==='putio'){const z=v.split(':');vals.clientid=z.shift()||'';vals.token=z.join(':')}else vals.key=v}}tioCfg=vals;}
 $('#main').innerHTML='<div class="settings"><div class="rowhead"><h1>Settings</h1></div>'+settingsTabs('addons')+torrentioPanelHtml(tioCfg)+'<section class="panel"><h3>Find addons</h3><p class="muted" style="margin-top:0">Browse Stremio\'s official addons and the community addon list, then add them with one click.</p><button class="btn pri" id="dirbtn">Browse official &amp; community addons</button></section><section class="panel"><h3>Install any Stremio addon</h3><form class="row" id="af2"><input id="aurl" style="flex:1;min-width:240px" placeholder="Paste addon link (…/manifest.json or stremio://…)" required><button class="btn">Install</button></form></section><section class="panel"><h3>Installed on “'+esc(me().name)+'” <span class="muted" style="font-weight:400">('+((d.addons||[]).length)+')</span></h3><div id="installed-addons">'+((d.addons||[]).map((a,i)=>'<div class="addon">'+(a.manifest?.logo?'<img src="'+esc(a.manifest.logo)+'" referrerpolicy="no-referrer" alt="">':'<img alt="">')+'<div class="info"><div class="nm">'+esc(a.manifest?.name||a.url)+' <span class="muted" style="font-weight:400">v'+esc(a.manifest?.version||'')+'</span></div><div class="ds">'+esc((a.manifest?.description||'').slice(0,220))+'</div><div>'+[...new Set((a.manifest?.resources||[]).map(r=>typeof r==='string'?r:r.name).filter(Boolean))].map(x=>'<span class="chip">'+esc(x)+'</span>').join('')+'</div><div class="muted" style="font-size:12px;word-break:break-all;margin-top:4px">'+esc(a.url)+'</div></div><div class="stack"><button class="btn sm" data-rf="'+i+'">Refresh</button>'+(/torrentio/i.test(a.url)?'':'<button class="btn sm dng" data-rm="'+i+'">Remove</button>')+'</div></div>').join('')||'<div class="muted">No addons yet.</div>')+'</div></section></div>';
 $('#dprov').onchange=()=>{$('#dkeywrap').innerHTML=debridKeyArea($('#dprov').value,false)};
 const updateProviderButton=()=>{const n=$$('#tprov .tchip.on').length,a=$$('#tprov .tchip').length;$('#tall').textContent=n===a?'Clear all':'Select all'};
 $$('#tprov .tchip').forEach(b=>b.onclick=()=>{b.classList.toggle('on');updateProviderButton()});
 $$('#texcl .tchip').forEach(b=>b.onclick=()=>b.classList.toggle('on'));
 $('#tall').onclick=()=>{const all=$$('#tprov .tchip.on').length===$$('#tprov .tchip').length;$$('#tprov .tchip').forEach(b=>b.classList.toggle('on',!all));updateProviderButton()};
 $('#tsave').onclick=async()=>{const provider=$('#dprov').value,body={provider,sort:$('#tsort').value,limit:+$('#tlimit').value||0,minseeders:+$('#tseed').value||0,sizelimit:$('#tsize').value.trim(),providers:$$('#tprov .tchip.on').map(b=>b.dataset.p),languages:$$('#tlang input[data-l]').filter(x=>x.checked).map(x=>x.dataset.l),exclude:$$('#texcl .tchip.on').map(b=>b.dataset.x)};if(body.providers.length===TIO_PROVIDERS.length)body.providers=[];if(provider==='putio'){body.clientid=$('#dcid')?.value.trim()||tioCfg?.clientid||'';body.token=$('#dtok')?.value.trim()||tioCfg?.token||'';if(!body.clientid||!body.token)return toast('Enter the Put.io Client ID and Token.')}else if(provider!=='none'){body.key=$('#dk')?.value.trim()||tioCfg?.key||'';if(!body.key)return toast('Enter the debrid API key.')}const u='https://torrentio.strem.fun/'+tioSegment(body)+'/manifest.json',b=$('#tsave');b.disabled=true;try{await api('/api/stremio/addons',{body:{url:u}});toast(ti?'Torrentio settings saved':'Torrentio installed');await addonsSettings()}catch(err){toast(err.message);b.disabled=false}};
 $('#rdoff')?.addEventListener('click',async()=>{if(!confirm('Disconnect debrid from this profile? Torrentio will be removed from this profile.'))return;try{await api('/api/stremio/addons?url='+encodeURIComponent(ti.url),{method:'DELETE'});toast('Disconnected');await addonsSettings()}catch(err){toast(err.message)}});
 $('#af2').onsubmit=async e=>{e.preventDefault();try{const r=await api('/api/stremio/addons',{body:{url:$('#aurl').value.trim()}});toast('Installed '+(r.manifest?.name||'add-on'));await addonsSettings()}catch(err){toast(err.message)}};
 $('#dirbtn').onclick=()=>modal('<div style="padding:18px"><h3 style="margin-top:0">Find addons</h3><div class="seasons"><button class="btn sm pri" data-k="official">Official</button><button class="btn sm" data-k="community">Community</button><button class="btn sm" data-k="archive">Community archive</button></div><input id="dq" type="search" placeholder="Search addons…" style="width:100%;margin:6px 0 8px"><label class="chk" style="margin-bottom:10px"><input type="checkbox" id="dadult"> Show 18+ addons (adults only)</label><div id="dl"><span class="spin"></span>Loading…</div></div>',async(m,close)=>{
  let kind='official',q='',list=[],adult=false;
  const load=async()=>{if(kind==='archive'){list=[];for(let pg=1;pg<=8;pg+=4){const rs=await Promise.all([0,1,2,3].map(i=>api('/api/stremio/fetch?url='+encodeURIComponent('https://api.github.com/repos/danamag/stremio-addons-list/issues?state=open&per_page=100&page='+(pg+i))).catch(()=>null)));let any=false;for(const arr of rs){if(!Array.isArray(arr))continue;if(arr.length)any=true;for(const it of arr){if(it.pull_request)continue;const mm=(it.body||'').match(/Addon Manifest URL[\s\S]{0,40}?(https?:\/\/[^\s)<>"']+)/i);if(!mm)continue;const dm=(it.body||'').match(/Addon Description\s*([\s\S]*?)(?:\n###|$)/i);list.push({name:it.title||mm[1],description:dm?dm[1].trim():'',logo:'',url:mm[1],cfg:false})}}if(!any)break}return}const source=kind==='official'?'https://api.strem.io/addonsofficialcollection.json':'https://v3-cinemeta.strem.io/addon_catalog/all/community.json';const data=await api('/api/stremio/fetch?url='+encodeURIComponent(source));const arr=Array.isArray(data)?data:data.addons||[];list=arr.map(x=>{const man=x.manifest||{},url=x.transportUrl||x.url||'';return {name:man.name||x.name||url,description:man.description||x.description||'',logo:man.logo||'',url,cfg:!!man.behaviorHints?.configurationRequired,adult:!!man.behaviorHints?.adult}}).filter(x=>/^https?:\/\//i.test(x.url));};
  const paint=async()=>{const box=$('#dl',m);try{await load();const f=list.filter(x=>(adult||!x.adult)&& (x.name+' '+x.description).toLowerCase().includes(q)).slice(0,60);box.innerHTML=f.map((x,i)=>'<div class="addon">'+(x.logo?'<img src="'+esc(x.logo)+'" alt="" referrerpolicy="no-referrer">':'<img alt="">')+'<div class="info"><div class="nm">'+esc(x.name)+'</div><div class="ds">'+esc(x.description.slice(0,180))+'</div></div><div class="stack">'+(x.cfg?'<button class="btn sm" data-cfg="'+i+'">Configure ↗</button>':'<button class="btn sm pri" data-add="'+i+'">Add</button>')+'</div></div>').join('')||'<div class="muted">No addons match.</div>';$$('[data-add]',box).forEach(b=>b.onclick=async()=>{const x=f[+b.dataset.add];try{await api('/api/stremio/addons',{body:{url:x.url}});b.textContent='✓ Installed';b.disabled=true;toast('Installed '+x.name)}catch(err){toast(err.message)}});$$('[data-cfg]',box).forEach(b=>b.onclick=()=>window.open(f[+b.dataset.cfg].url.replace(/\/manifest\.json(\?.*)?$/i,'/configure'),'_blank','noopener'))}catch(err){box.innerHTML='<div class="err">'+esc(err.message)+'</div>'}};
  $('[data-k]',m).forEach(b=>b.onclick=()=>{kind=b.dataset.k;$('[data-k]',m).forEach(x=>x.classList.toggle('pri',x===b));paint()});$('#dq',m).oninput=e=>{q=e.target.value.trim().toLowerCase();paint()};$('#dadult',m).onchange=e=>{adult=e.target.checked;paint()};paint();
 });
 $$('#installed-addons [data-rm]').forEach(b=>b.onclick=async()=>{const a=(d.addons||[])[+b.dataset.rm];try{await api('/api/stremio/addons?url='+encodeURIComponent(a.url),{method:'DELETE'});toast('Removed');await addonsSettings()}catch(err){toast(err.message)}});
 $$('#installed-addons [data-rf]').forEach(b=>b.onclick=async()=>{const a=(d.addons||[])[+b.dataset.rf];try{const m=await api('/api/stremio/fetch?url='+encodeURIComponent(a.url));await api('/api/stremio/addons',{body:{url:a.url}});toast('Refreshed '+(m.name||a.manifest?.name||'add-on'));await addonsSettings()}catch(err){toast(err.message)}});
}
async function settings(){
 if(route()[1]==='extensions')return extensions();
 if(route()[1]==='addons')return addonsSettings();
 const d=await api('/api/settings');
 if(route()[0]!=='settings'||route()[1])return;
 $('#main').innerHTML=`<div class="settings"><div class="rowhead"><h1>Settings</h1>${action('guide','Replay tour','help','small')}</div>${settingsTabs('')}<div class="settings-grid"><div class="settings-main">
 <section class="box"><h2>Kushion player</h2><p class="muted">Kushion plays videos from your own servers, free films from the Internet Archive, and videos from NASA and the Prelinger Archives. </p>
 <div class="actions">${action('kservers','My servers','server','small')}<a class="btn small ghost" href="#/videos">${icon('folder')}My videos</a><a class="btn small ghost" href="#/free">${icon('play')}Free films</a></div></section>
 ${device?'<section class="box"><h2>Watch Party</h2><p class="muted">Hosting a Watch Party needs Kushion for Windows. To join one, open the invite link in a web browser.</p></section>':`<section class="box" id="watch-party-settings"><h2>Watch Party</h2><p class="muted">Host a private watch room from this PC and invite friends over the internet. Your PC and Kushion must stay running while guests are connected.</p>
 <label class="field"><span>Party name</span><input class="input" id="party-title" maxlength="120" value="Kushion Watch Party" placeholder="Movie night"></label>
 <div class="actions"><button class="btn small red" type="button" data-action="party-start">${icon('users')}Start Watch Party</button><button class="btn small ghost" type="button" data-action="party-stop">Stop public tunnel</button></div>
 <p class="muted" id="party-status" role="status">No public Watch Party is currently active.</p><div id="party-link"></div><div id="party-people"></div><div class="actions"><button class="btn small ghost" type="button" data-action="party-play">Broadcast Play</button><button class="btn small ghost" type="button" data-action="party-pause">Broadcast Pause</button><label class="field"><span>Shared position (seconds)</span><input class="input narrow" id="party-position" type="number" min="0" max="86400" value="0"></label><button class="btn small ghost" type="button" data-action="party-seek">Broadcast position</button></div><p class="web-help">Playback is best-effort. Kushion shares the latest reported timeline and tries a startAt resume hint when a provider is changed or a guest joins. Live play/pause/seek commands are available for VSEmbed; other providers may require manual controls.</p>
 <p class="web-help">Internet invitations use a temporary Cloudflare HTTPS tunnel. The installed app includes Cloudflare Tunnel, so there is nothing else to install. Invite links are temporary and change when the tunnel restarts.</p></section>`}
 <section class="box" id="server-prefs"><h2>Preferred servers</h2><p class="muted">Kushion opens titles with these servers. You can still switch server under the player at any time.</p>
 ${[['main-provider','Main server',d.mainProvider],['party-provider','Watch Party server',d.partyProvider]].slice(0,device?1:2).map(([id,label,value])=>`<label class="field"><span>${label}</span><select class="input" id="${id}">${d.embedProviders.map(p=>`<option value="${p.id}" ${p.id===value?'selected':''}>${esc(p.name)}${p.verified?'':' (unverified format)'}</option>`).join('')}</select></label>`).join('')}
 ${device?'':`<p class="web-help">The Watch Party server is used while a party you started is running. Only VSEmbed lets the host control play, pause and seek for guests. With other servers, guests may need to do that themselves.</p>`}</section>
 ${desktop?.tray?`<section class="box"><h2>Windows app</h2><label class="switch"><input id="keep-tray" type="checkbox"><i></i> Keep running in the tray when closed</label><p class="web-help">Closing the window hides Kushion next to the clock and pauses any video. Click its icon to open it again, or right-click it and choose Quit Kushion to close it fully. A Watch Party link stays open while Kushion is running.</p></section>`:''}
 <form class="box" id="region-form"><h2>Country</h2><p class="muted">Used for the Apple TV link in search and for age ratings. Use the two-letter code, such as CA for Canada or NZ for New Zealand.</p>
 <label class="field"><span>Country code</span><input class="input narrow" id="region" maxlength="2" autocomplete="off" value="${esc(d.region)}"></label>
 <div class="actions"><button class="btn small red">Save country</button></div><div role="status" class="err"></div></form>
 <section class="box" id="online-prefs"><h2>Discovery & search</h2>
 <label class="switch"><input id="auto-discover" type="checkbox" ${d.autoDiscover?'checked':''}><i></i> Discover movies and TV shows automatically</label>
 <label class="switch"><input id="providers-on" type="checkbox" ${d.providerSearch?'checked':''}><i></i> Search other providers</label>
 <p class="web-help">Home loads popular titles from TMDB. Search sends title queries to TMDB. Provider search adds Cinemeta and TVmaze.</p></section></div>
 <aside><form class="box" id="tmdb"><h2>TMDB access</h2><p class="muted">Search and discovery work without a key when TMDB’s public pages are available. Add a key to use the API and fill in details in Add title.</p>
 <label class="field"><span>TMDB key or read token</span><input type="password" class="input" autocomplete="off" placeholder="${d.tmdb?'Key saved':'Optional'}" id="key"></label>
 <div class="actions"><button class="btn small red">Save key</button>${d.tmdb?'<button class="btn small ghost" type="button" data-action="forget">Remove key</button>':''}</div><div role="status" class="err"></div></form>
 ${device?`<section class="box"><h2>Storage &amp; cache</h2><p class="muted">Profiles, lists and settings are kept in this app. Removing the app removes them.</p><div class="actions"><button class="btn small ghost" type="button" id="clear-cache">Clear cache</button></div><div id="app-cache"></div></section>`:`<form class="box" id="storage-form"><h2>Storage & cache</h2><p class="muted">Choose where Kushion keeps its profiles, watch history and settings, and where catalogue cache files are stored. Changing either location requires a restart.</p><label class="field"><span>App data folder</span><input class="input" id="data-dir" value="${esc(d.dataDir)}" placeholder="C:\Users\You\AppData\Roaming\Kushion"></label><label class="field"><span>Cache folder</span><input class="input" id="cache-dir" value="${esc(d.cacheDir)}" placeholder="C:\Users\You\AppData\Local\Kushion\Cache"></label><div class="actions"><button class="btn small red">Save locations</button><button class="btn small ghost" type="button" id="clear-cache">Clear cache</button></div><p class="muted">After saving, close Kushion and launch it again. Existing app data is copied to the new folder.</p><div id="app-cache"></div><div role="status" class="err"></div></form>`}
 <div class="box"><h2>Account</h2><p class="muted">Manage profiles, PINs and the password for this app.</p><div class="actions">${action('account','Profiles','users','small')}${action('password','Password','lock','small')}</div></div>
 <div class="box"><h2>About Kushion</h2><p class="muted">Version ${esc(state.info.version)}</p>${action('about','Credits & privacy','info','small ghost')}</div></aside></div></div>`;
 for(const [sel,option] of [['#auto-discover','autoDiscover'],['#providers-on','providerSearch']]){
  const box=$(sel);
  box.onchange=async()=>{box.disabled=true;try{await api('/api/settings',{body:{[option]:box.checked}});toast('Search settings saved')}catch(e){box.checked=!box.checked;toast(e.message)}finally{box.disabled=false}};
 }
 for(const [sel,option] of [['#main-provider','mainProvider'],['#party-provider','partyProvider']]){
  const pick=$(sel);if(!pick)continue;let last=pick.value;
  pick.onchange=async()=>{pick.disabled=true;try{await api('/api/settings',{body:{[option]:pick.value}});last=pick.value;if(state.library)state.library[option]=last;toast('Preferred server saved')}catch(e){pick.value=last;toast(e.message)}finally{pick.disabled=false}};
 }
 $('#storage-form')?.addEventListener('submit',async e=>{e.preventDefault();const f=e.target;try{const r=await api('/api/settings',{body:{dataDir:$('#data-dir').value.trim(),cacheDir:$('#cache-dir').value.trim()}});$('.err',f).textContent=r.restart?'Saved. Restart Kushion to apply the new locations.':'Locations saved.';toast('Storage locations saved')}catch(ex){$('.err',f).textContent=ex.message}});
 $('#clear-cache')?.addEventListener('click',async()=>{const b=$('#clear-cache');b.disabled=true;try{await api('/api/cache/clear',{body:{}});await cacheBox('clear');toast('Kushion cache cleared')}catch(e){toast(e.message)}finally{b.disabled=false}});
 if($('#keep-tray')){const box=$('#keep-tray');desktop.tray().then(on=>{box.checked=on});box.onchange=async()=>{try{box.checked=await desktop.tray(box.checked);toast(box.checked?'Kushion will stay in the tray when closed':'Closing the window will quit Kushion')}catch(e){box.checked=!box.checked;toast(e.message)}}}
 cacheBox().catch(()=>{});
 showParty();refreshPartyHost();
 $('#region-form').onsubmit=async e=>{
  e.preventDefault();const f=e.target;
  try{await api('/api/settings',{body:{region:$('#region').value.trim()}});state.library=null;toast('Country saved');$('.err',f).textContent=''}catch(ex){$('.err',f).textContent=ex.message}
 };
 $('#tmdb').onsubmit=async e=>{
  e.preventDefault();const f=e.target,key=$('#key').value.trim();if(!key)return;
  $('button',f).disabled=true;$('.err',f).textContent='Checking key…';
  try{await api('/api/settings/test-tmdb',{body:{key}});await api('/api/settings',{body:{tmdbApiKey:key}});toast('Key saved');render()}catch(ex){$('.err',f).textContent=ex.message}finally{$('button',f).disabled=false}
 };
}

function form(title,fields,submit,save){
 modal(`<form><h2>${esc(title)}</h2>${fields}<p class="err" role="alert"></p><div class="foot"><button type="button" data-close class="btn ghost">Cancel</button><button class="btn red">${esc(submit)}</button></div></form>`,(m,close)=>{
  $('form',m).onsubmit=async e=>{
   e.preventDefault();const b=$('.red',m);b.disabled=true;
   try{await save(Object.fromEntries(new FormData(e.target)));close()}catch(err){$('.err',m).textContent=err.message;b.disabled=false}
  };
 });
}
const field=(title,name,type='text',value='',attrs='')=>`<label class="field"><span>${esc(title)}</span><input class="input" name="${name}" type="${type}" value="${esc(value)}" autocomplete="off" ${attrs}></label>`;
function account(){
 const user=me();
 modal(`<h2>Profiles</h2>${profiles.map(p=>`<button class="person" data-person="${p.id}">${avatar(p)}${esc(p.name)}${p.kids?' · Kids':p.hasPin?icon('lock'):''}${p.id===state.profile?icon('check'):''}</button>`).join('')}
 <div class="foot wrap">${action('new-profile','Create profile','plus','small')}${action('edit-profile','Edit mine','edit','small')}${action('switch','Switch','users','small ghost')}${state.info.hasPassword?action('logout','Sign out','logout','small ghost'):''}</div><button class="end" data-close aria-label="Close">${icon('close')}</button>`,(m,close)=>{
  $$('button',m).forEach(b=>b.addEventListener('click',()=>{close();if(b.dataset.person&&b.dataset.person!==user.id)choose(b.dataset.person)}));
 });
}
async function choose(id){
 const p=profiles.find(p=>p.id===id);if(!p)return;
 if(p.kids)return toast('Kids profiles can’t be opened in this version.');
 async function open(pin){
  await api('/api/profiles/'+p.id+'/unlock',{body:{pin}});
  localStorage.setItem('hr_profile',p.id);state.profile=p.id;state.library=null;state.kushion=null;goto('home');
 }
 if(p.hasPin)form('Open '+p.name,field('Profile PIN','pin','password','','inputmode="numeric" required maxlength="6"'),'Open',b=>open(b.pin));
 else await open('');
}
function editProfile(edit){
 const p=edit?me():null;
 form(p?'Edit profile':'Create a profile',field('Name','name','text',p?.name||'','required maxlength="24"')+(p?.hasPin?field('Current PIN','currentPin','password','','inputmode="numeric" required'):'')+field(p?'New PIN (optional)':'PIN (optional)','pin','password','','inputmode="numeric" pattern="[0-9]{4,6}" placeholder="4 to 6 digits"')+
 (p?.hasPin?'<label class="switch"><input name="remove" type="checkbox"><i></i>Remove PIN</label>':'')+
 (p&&profiles.filter(p=>!p.kids).length>1?'<button type="button" data-action="delete-profile" class="danger">Delete this profile</button>':''),'Save profile',async values=>{
   if(!values.pin&&!values.remove)delete values.pin;
   if(values.remove)values.pin='';
   await api('/api/profiles',{body:{...values,id:p?.id}});
   toast('Profile saved');await render();if(!edit)account();
 });
}
const about=()=>modal(`<h2>About Kushion</h2>
 <p>Kushion plays videos from your own servers, free films from the <a class="accent" target="_blank" rel="noopener noreferrer" href="https://archive.org/">Internet Archive</a> (Creative Commons films and films from 1928 or earlier), and videos from the <a class="accent" target="_blank" rel="noopener noreferrer" href="https://images.nasa.gov/">NASA Image and Video Library</a> and the Prelinger Archives. Each film links to its source and licence.</p>
 <p>Discovery loads TMDB listings. Provider searches can also send search terms to Cinemeta and <a class="accent" target="_blank" rel="noopener noreferrer" href="https://www.tvmaze.com/">TVmaze</a>. TVmaze data is available under <a class="accent" target="_blank" rel="noopener noreferrer" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA</a>.</p>
 <p>Profiles, your list, settings and saved positions stay on this PC. Kushion downloads no video files; it streams them in your browser.</p>
 <p>Catalogue information and artwork come from <a class="accent" rel="noopener noreferrer" href="https://www.themoviedb.org/" target="_blank">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
 <div class="foot"><button class="btn red" data-close>Done</button></div>`);
function chooser(login){
 closeMini();
 app.innerHTML=`<main class="gate"><div class="gate-logo">${ICON}${WORDMARK}</div>${login?`<form id="login" class="box"><h2>Welcome back</h2>${field('Password','password','password','','required')}<div role="alert" class="err"></div><button class="btn red">Sign in</button></form>`:`<h1>Who’s on the couch?</h1><div class="people">${profiles.map(p=>`<button data-action="pick" data-id="${p.id}">${avatar(p)}${esc(p.name)} ${p.hasPin?icon('lock'):p.kids?' · Kids':''}</button>`).join('')}</div>`}</main>`;
 if(login)$('#login').onsubmit=async e=>{e.preventDefault();try{await api('/api/login',{body:{password:e.target.password.value}});goto('home')}catch(err){$('.err',e.target).textContent=err.message}};
}
let replay=false;
async function rescan(){
 if(scanned)return;scanned=true;
 try{const r=await api('/api/kushion/scan',{body:{}});if(r.added){state.kushion=null;toast('Found '+r.added+(r.added===1?' new video':' new videos')+' on your servers.');if(['home','videos'].includes(route()[0]))render()}}catch{}
}
async function render(){
 const token=++seq;closeGuide();
 await keepPlaying();if(token!==seq)return;
 if(desktop&&!blockers)blockers=await desktop.blockers().catch(()=>null);
 $$('.modal-bg').forEach(m=>m.remove());
 const [page='home',id]=route();
 if(page!=='search')query='';genre='';cleanupFeed();
 try{
  state.info=await api('/api/info');if(token!==seq)return;
  if(state.info.needLogin)return chooser(true);
  profiles=await api('/api/profiles');if(token!==seq)return;
  if(!state.info.profile||!me()||me().kids||page==='profiles'){
    if(page!=='profiles'&&profiles.length===1&&!profiles[0].hasPin&&!profiles[0].kids){
      state.profile=profiles[0].id;localStorage.setItem('hr_profile',state.profile);
    }else return chooser(false);
  }
  // Older links to the removed web player open the title's page instead.
  if(page==='watch'&&id){location.replace('#/title/'+id.split('_')[0]);return}
  if(page==='title'&&/^d[ms]\d+$/.test(id)){
    app.innerHTML=header('title')+footer;
    $('#main').innerHTML=`<div class="blank"><div class="spinner"></div><h2>Loading ${id[1]==='s'?'seasons and episodes':'movie details'}…</h2><button data-action="back">Back to Home</button></div>`;
    try{
     const opened=await api('/api/discover/open',{body:{id}});
     if(token!==seq)return;
     if(opened.id!==id){location.replace('#/title/'+opened.id);return}
    }catch(err){
     if(token!==seq)return;
     $('#main').innerHTML=empty('Title unavailable',esc(err.message),action('manual-discovery','Add by TMDB ID','plus','red')+action('retry','Try again','refresh','small'));
     return;
    }
  }
  const [lib,k]=await Promise.all([api('/api/library'),api('/api/kushion')]);if(token!==seq)return;
  state.library=lib;state.kushion=k;state.byId=new Map(lib.items.map(t=>[t.id,t]));
  try{const ad=await api('/api/stremio/addons');const a=(ad.addons||[]).find(x=>/torrentio/i.test(x.url+' '+(x.manifest?.name||'')));window.kushionTorrentio={installed:!!a,debrid:!!a&&/(realdebrid|premiumize|alldebrid|debridlink|easydebrid|offcloud|torbox|putio|highway)=/i.test(a.url)};}catch{window.kushionTorrentio={installed:false,debrid:false};}
  rescan();
  if(page==='play'){
    const mini=docked();
    if(mini?.kind==='own'&&mini.id===decodeURIComponent(id||'')){
     app.innerHTML='';player=mini.player;player.root.hidden=false;takeBack(mini.home,mini.next);document.title=mini.title+' · Kushion';return;
    }
    closeMini();
    const info=await api('/api/kushion/play/'+encodeURIComponent(id||''));if(token!==seq)return;
    app.innerHTML='';
    player=new KushionPlayer(info,{onBack:()=>history.length>1?history.back():goto('home'),onEdit:v=>videoDialog(v,nid=>{if(!nid)return goto('videos');player?.destroy();player=null;render()})});
    playerGuide(player);return;
  }
  app.innerHTML=header(page)+footer;
  window.scrollTo(0,0);
  const main=$('#main');
  if(page==='settings'){await settings();return}
  if(page==='title'){
    const t=byId(id);
    main.innerHTML=title(t);
    if($('#embed-provider')){
      $('#auto-next-episode')?.addEventListener('change',e=>{localStorage.setItem('kushion.autoNextEpisode',e.target.checked?'1':'0');if(!e.target.checked&&autoNextTimer){clearInterval(autoNextTimer);autoNextTimer=null;}});
      $('#embed-provider').value=preferredServer();
      if($('#embed-season'))$('#embed-season').onchange=()=>{const v=$('#embed-season').value;const first=seasonEpisodes(t,v)[0]?.number||1;loadEmbed(t,v,first)};
      $('#embed-provider').onchange=()=>{if(activeEmbed&&Number.isFinite(activeEmbed.lastPosition))storeTimeline(activeEmbed.key,activeEmbed.lastPosition);const v=$('#embed-season')?.value||1;const match=selectedEpisodeKey?.match(/_s\d+e(\d+)$/);const ep=match?Number(match[1]):(seasonEpisodes(t,v)[0]?.number||1);loadEmbed(t,v,ep)};
      playOrResume(t);
    }
  }else if(page==='free')freePage(main);
  else if(page==='videos')videosPage(main);
  else if(['movies','tv','list','search'].includes(page))browse(page);
  else{showHome();tour(replay);replay=false}
 }catch(e){
  if(token!==seq)return;
  app.innerHTML=`<div class="gate"><div class="gate-logo">${ICON}${WORDMARK}</div><h2>${esc(e.message)}</h2>${action('retry','Try again','refresh','red')}</div>`;
 }
}
// On a TV the app already covers the screen, so the player just fills the app. Back on the remote leaves it.
function fillScreen(){history.pushState({fill:true},'',location.href);document.documentElement.classList.add('fill-player');}
window.addEventListener('popstate',()=>document.documentElement.classList.remove('fill-player'));
async function handle(a,b){
 const [page,id]=route(),t=byId(b.dataset.id?.split('_')[0]||id);
 if(a==='party-start'){
  b.disabled=true;try{const partyServer=state.library?.partyProvider||'vsembed';const a=docked()?.kind==='embed'?activeEmbed:null;if(a&&a.provider!==partyServer){const moved=await api('/api/embeds?provider='+encodeURIComponent(partyServer)+'&kind='+a.kind+'&id='+a.tmdbId+'&season='+a.season+'&episode='+a.episode),u=new URL(moved.url);if(a.lastPosition>0)u.searchParams.set('startAt',String(Math.floor(a.lastPosition)));storeTimeline(a.key,a.lastPosition||0);a.provider=partyServer;a.frame.src=u.toString();}const made=await api('/api/party/create',{body:{title:$('#party-title')?.value||'Kushion Watch Party',kind:'movie'}});activeParty=made;if(a)broadcastEmbedProgress(a);if(partyRefreshTimer)clearInterval(partyRefreshTimer);partyRefreshTimer=setInterval(refreshPartyHost,3000);const tun=await api('/api/party/tunnel',{body:{}});if(tun.needsInstall)throw Error(tun.error);made.connecting=true;showParty();let link='',why='';for(let i=0;i<90&&!link;i++){await new Promise(r=>setTimeout(r,700));const st=await api('/api/party/status');link=st.url;why=st.error;if(!st.running)break;}if(!link)throw Error('The invite link could not be created. '+(why?'Reason: '+why.replace(/\.$/,'')+'.':'Cloudflare did not answer in time.')+' Check your internet connection, VPN or firewall, then start the party again.');const url=link+'/party.html?code='+encodeURIComponent(made.code)+'&key='+encodeURIComponent(made.inviteKey);made.url=url;showParty();await refreshPartyHost();toast('Watch Party created');}catch(e){const note=$('#party-status');if(note)note.textContent=e.message;else toast(e.message);if(activeParty&&!activeParty.url){api('/api/party/end',{body:{code:activeParty.code,key:activeParty.hostKey}}).catch(()=>{});api('/api/party/stop',{body:{}}).catch(()=>{});activeParty=null;clearInterval(partyRefreshTimer);if($('#party-people'))$('#party-people').textContent=''}}finally{b.disabled=false;}return;
 }
 // Makes the whole player fill the screen from Kushion's side, so it works even if the server's own button does not.
 if(a==='embed-full'){const frame=$('#embed-frame iframe, #embed-frame video');if(!frame)return toast('Start a video first.');if(device==='webos'){fillScreen();frame.focus();return}await frame.requestFullscreen();frame.focus();return;}
 if(a==='provider-fallback'&&t){if(activeEmbed&&Number.isFinite(activeEmbed.lastPosition))storeTimeline(activeEmbed.key,activeEmbed.lastPosition);const select=$('#embed-provider');if(!select)return;select.value='vsembed';const season=$('#embed-season')?.value||activeEmbed?.season||1;const match=selectedEpisodeKey?.match(/_s\d+e(\d+)$/);const episode=match?Number(match[1]):((activeEmbed?.titleId===t.id&&activeEmbed.episode)||seasonEpisodes(t,season)[0]?.number||1);await loadEmbed(t,season,episode);toast('Switched to VSEmbed');return;}
 if(a==='party-play'||a==='party-pause'||a==='party-seek'){if(!activeParty)return toast('Start a Watch Party first.');try{const status=a==='party-play'?'playing':a==='party-pause'?'paused':undefined;const pos=a==='party-seek'?Number($('#party-position')?.value||0):Number(activeEmbed?.lastPosition||$('#party-position')?.value||0);if(a==='party-play')providerCommand(activeEmbed,'play');if(a==='party-pause')providerCommand(activeEmbed,'pause');if(a==='party-seek'){storeTimeline(activeEmbed?.key||selectedEpisodeKey,pos);providerCommand(activeEmbed,'seek',pos);}await api('/api/party/command',{body:{code:activeParty.code,key:activeParty.hostKey,...(status?{status}:{}),position:pos,...(activeEmbed?{episode:activeEmbed.key,media:{title:activeEmbed.title,kind:activeEmbed.kind,tmdbId:activeEmbed.tmdbId,provider:activeEmbed.provider,season:activeEmbed.season,episode:activeEmbed.episode}}:{})}});toast(a==='party-seek'?'Shared position broadcast':a==='party-play'?'Play state broadcast':'Pause state broadcast');}catch(e){toast(e.message)}return;}
 if(a==='party-transfer'){if(!activeParty)return toast('Host session is no longer active.');try{await api('/api/party/transfer',{body:{code:activeParty.code,key:activeParty.hostKey,targetId:b.dataset.person}});activeParty=null;$('#party-status').textContent='Host privileges transferred. The new host now controls the party.';$('#party-people').textContent='Host control has moved to the selected participant.';toast('Host privileges transferred');}catch(e){toast(e.message)}return;}
 if(a==='party-stop'){try{await api('/api/party/stop',{body:{}});activeParty=null;if(partyRefreshTimer)clearInterval(partyRefreshTimer);$('#party-people').textContent='';$('#party-status').textContent='Public tunnel stopped.';$('#party-link').textContent='';toast('Watch Party tunnel stopped');}catch(e){toast(e.message)}return;}
 if(a==='left'||a==='right'){const row=$('.strip',b.closest('.row'));row.scrollBy({left:row.clientWidth*.9*(a==='left'?-1:1),behavior:'smooth'});return}
 if(a==='play-episode'&&t){
   if(autoNextTimer){clearInterval(autoNextTimer);autoNextTimer=null;}
   const match=b.dataset.id.match(/_s(\d+)e(\d+)$/);if(!match)return;
   const [,season,episode]=match;$('#embed-season').value=season;
   await loadEmbed(t,season,episode);return;
 }
 if(a==='watched'&&t){
   const key=b.dataset.id,on=!progress(key)?.done;
   await api('/api/watched',{body:{id:key,watched:on}});
   if(on)state.library.progress[key]={pos:0,dur:0,at:Date.now(),done:true};else delete state.library.progress[key];
   if(key.includes('_'))showEpisodes(t);else b.outerHTML=watchedButton(t);
   toast(on?'Marked as watched':'Marked as not watched');return;
 }
 if(a==='open-online')return openOnline(b.dataset.id,goto);
 if(a==='kadd')return videoDialog(null,nid=>goto('play/'+nid));
 if(a==='kservers')return serversDialog(()=>{if(page==='videos')videosPage($('#main'))});
 if(a==='kfav'){
   if(busy)return;busy=true;
   try{
    const on=!favourite(b.dataset.id);
    await api('/api/mylist',{body:{id:b.dataset.id,on}});
    state.kushion=await api('/api/kushion');
    $$(`[data-action="kfav"][data-id="${CSS.escape(b.dataset.id)}"]`).forEach(x=>x.setAttribute('aria-pressed',on));
    toast(on?'Added to My List':'Removed from My List');
   }finally{busy=false}return;
 }
 if(a==='manual-discovery')return add(null,{section:id[1]==='s'?'tv':'movies',tmdbId:id.slice(2)});
 if(a==='back')return goto('home');
 if(a==='retry')return render();
 if(a==='guide'){replay=true;return goto('home')}
 if(a==='about')return about();
 if(a==='search'){if(page==='search')$('#query').focus();else goto('search');return}
 if(a==='add'||a==='add-query'){
   const seed={section:page==='tv'?'tv':'movies'};
   if(a==='add-query'){
     const q=query.trim(),m=q.match(/^https?:\/\/(?:www\.)?themoviedb\.org\/(movie|tv)\/(\d+)/i);
     if(m){seed.tmdbId=m[2];seed.section=m[1]==='movie'?'movies':'tv'}
     else if(/^\d+$/.test(q))seed.tmdbId=q;else seed.title=q;
   }
   add(null,seed);return;
 }
 if(a==='edit')return add(t);
 if(a==='remove')return form('Remove '+t.title+'?','<p>This removes the title from your added titles.</p>','Remove',async()=>{await api('/api/videos/'+id,{method:'DELETE'});goto('home')});
 if(a==='save'){
   if(busy)return;busy=true;
   try{
    const on=!saved(t);await api('/api/mylist',{body:{id:t.id,on}});
    state.library.myList=state.library.myList.filter(x=>x!==t.id);if(on)state.library.myList.unshift(t.id);
    b.outerHTML=savedButton(t);toast(on?'Added to My List':'Removed from My List');
   }finally{busy=false}return;
 }
 if(a==='hide'){await api('/api/continue/hide',{body:{id:b.dataset.id}});return render()}
 if(a==='account')return account();
 if(a==='pick')return choose(b.dataset.id);
 if(a==='new-profile'||a==='edit-profile')return editProfile(a==='edit-profile');
 if(a==='switch'||a==='logout'){
   await api('/api/'+a,{body:{}});state.profile='';localStorage.removeItem('hr_profile');goto('profiles');return;
 }
 if(a==='delete-profile'){
  b.closest('dialog').remove();
  return form('Delete your profile?','<p>Your list and viewing history will be removed.</p>','Delete profile',async()=>{await api('/api/profiles/'+state.profile,{method:'DELETE'});state.profile='';localStorage.removeItem('hr_profile');goto('profiles')});
 }
 if(a==='forget'){await api('/api/settings',{body:{tmdbApiKey:''}});return render()}
 if(a==='password'){
  form('App password',(state.info.hasPassword?field('Current password','current','password','','required'):'')+field('New password','password','password','','minlength="6"')+'<p>Leave the new password blank to remove it.</p>','Save',async body=>{await api('/api/settings/password',{body});toast('Password updated');render()});
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-action]');
 if(b||e.target.closest('a[href]'))closeGuide(true);
 if(!b)return;
 if(b.tagName==='A')e.preventDefault();
 handle(b.dataset.action,b).catch(err=>toast(err.message));
});
document.addEventListener('keydown',e=>{
 if(player||$('dialog')||/input|textarea|select/i.test(e.target.tagName))return;
 if(e.key==='/'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();closeGuide(true);goto('search')}
 if(e.key==='Escape'&&!$('.guide')&&['title','search'].includes(route()[0]))goto('home');
});
document.addEventListener('error',e=>{if(e.target.tagName==='IMG')e.target.hidden=true},true);
window.addEventListener('hashchange',render);render();
