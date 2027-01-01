async function addonsSettings(){
 const d=await api('/api/stremio/addons'); if(route()[0]!=='settings'||route()[1]!=='addons')return;
 const ti=d.addons?.find(a=>/torrentio/i.test(a.url+' '+(a.manifest?.name||'')));let tioCfg=null;
 if(ti){const seg=(ti.url.match(/torrentio\.strem\.fun\/(.*?)\/manifest\.json/i)||[])[1]||'';const vals={providers:[],exclude:[],languages:[],sort:'qualityseeders',limit:0,minseeders:0,sizelimit:'',provider:'none'};for(const x of seg.split('|')){const [k,v='']=x.split('=');if(k==='providers')vals.providers=v.split(',').filter(Boolean);else if(k==='sort')vals.sort=v;else if(k==='limit')vals.limit=+v||0;else if(k==='minseeders')vals.minseeders=+v||0;else if(k==='language')vals.languages=v.split(',');else if(k==='qualityfilter')vals.exclude=v.split(',');else if(k==='size')vals.sizelimit=decodeURIComponent(v);else if(TIO_DEBRID.some(q=>q[0]===k)){vals.provider=k;vals.key=decodeURIComponent(v)}}tioCfg=vals;}
 $('#main').innerHTML=`<div class="settings"><div class="rowhead"><h1>Settings</h1></div>${settingsTabs('addons')}${torrentioPanelHtml(tioCfg)}<section class="box"><h2>StremIO Official & Community Add-ons</h2><p class="muted">Browse Stremio's official collection and community catalog, or install any manifest/configuration link directly. Installed add-ons stay with this Kushion profile.</p><div class="actions"><button class="btn red" id="st-dir">Browse official &amp; community add-ons</button></div><form id="st-install" class="actions" style="margin-top:12px"><input class="input" id="st-url" style="flex:1;min-width:260px" placeholder="https://.../manifest.json or stremio://..." required><button class="btn">Install</button></form></section><section class="box"><h2>Installed add-ons (${d.addons?.length||0})</h2><div id="installed-addons">${(d.addons||[]).map(a=>`<div class="addon"><div><b>${esc(a.manifest?.name||a.url)}</b><div class="muted">${esc((a.manifest?.description||'').slice(0,220))}</div><small>${esc(a.url)}</small></div><button class="btn small ghost" data-addon-remove="${esc(a.url)}">Remove</button></div>`).join('')||'<p class="muted">No add-ons installed yet.</p>'}</div></section></div>`;
 $('#tio-sort').value=tioCfg?.sort||'qualityseeders';
 const paintKey=()=>{const p=$('#tio-debrid').value,found=TIO_DEBRID.find(x=>x[0]===p);$('#tio-key').innerHTML=p==='none'?'<p class="web-help">No debrid service. TorrentIO will return raw torrent results where available.</p>':p==='putio'?`<div class="settings-grid"><label class="field"><span>Put.io Client ID</span><input class="input" id="tio-cid" value=""></label><label class="field"><span>Put.io Token</span><input class="input" id="tio-tok" type="password" value=""></label></div>`:`<label class="field"><span>${found?.[1]||'Debrid'} API key ${found?.[2]?`<a href="${found[2]}" target="_blank" rel="noopener">Find API key</a>`:''}</span><input class="input" id="tio-key-input" type="password" placeholder="Paste API key"></label>`};
 $('#tio-debrid').onchange=paintKey;paintKey();
 $('#tio-providers [data-p]').forEach(b=>b.onclick=()=>b.classList.toggle('on'));$('#tio-exclude [data-x]').forEach(b=>b.onclick=()=>b.classList.toggle('on'));
 $('#tio-all').onclick=()=>{const turnOn=$('#tio-providers [data-p].on').length!==$('#tio-providers [data-p]').length;$('#tio-providers [data-p]').forEach(b=>b.classList.toggle('on',turnOn));$('#tio-all').textContent=turnOn?'Clear all':'Select all'};
 $('#tio-open')?.onclick=()=>window.open('https://torrentio.strem.fun/configure','_blank','noopener');
 $('#tio-save').onclick=async()=>{const provider=$('#tio-debrid').value,c={provider,sort:$('#tio-sort').value,limit:+$('#tio-limit').value||0,minseeders:+$('#tio-seed').value||0,sizelimit:$('#tio-size').value.trim(),providers:$('#tio-providers [data-p].on').map(b=>b.dataset.p),languages:$$('.torrentio-langs input[data-l]').filter(x=>x.checked).map(x=>x.dataset.l),exclude:$('#tio-exclude [data-x].on').map(b=>b.dataset.x)};if(c.providers.length===TIO_PROVIDERS.length)c.providers=[];if(provider==='putio'){c.clientid=$('#tio-cid')?.value.trim();c.token=$('#tio-tok')?.value.trim()}else if(provider!=='none'){c.key=$('#tio-key-input')?.value.trim();if(!c.key&&!(tioCfg&&tioCfg.provider===provider&&tioCfg.key))return toast('Enter the debrid API key.');if(!c.key&&tioCfg)c.key=tioCfg.key;}const seg=tioSegment(c),u='https://torrentio.strem.fun/'+seg+'/manifest.json';try{await api('/api/stremio/addons',{body:{url:u}});toast('TorrentIO installed');await addonsSettings()}catch(e){toast(e.message)}};
 $('#st-install').onsubmit=async e=>{e.preventDefault();try{await api('/api/stremio/addons',{body:{url:$('#st-url').value.trim()}});toast('StremIO add-on installed');await addonsSettings()}catch(err){toast(err.message)}};
 $$('#installed-addons [data-addon-remove]').forEach(b=>b.onclick=async()=>{try{await api('/api/stremio/addons?url='+encodeURIComponent(b.dataset.addonRemove),{method:'DELETE'});toast('Add-on removed');await addonsSettings()}catch(e){toast(e.message)}});
 $('#st-dir').onclick=async()=>{const m=modal('<h2>Find StremIO add-ons</h2><div class="tabs"><button class="btn small red" data-dir="official">Official</button><button class="btn small" data-dir="community">Community</button></div><input class="input" id="addon-search" placeholder="Search add-ons" style="margin:10px 0"><div id="addon-dir" class="addon-dir"><span class="muted">Loading…</span></div>');let kind='official',list=[];const load=async()=>{const url=kind==='official'?'https://api.strem.io/addonsofficialcollection.json':'https://v3-cinemeta.strem.io/addon_catalog/all/community.json';try{const r=await api('/api/stremio/fetch?url='+encodeURIComponent(url));list=(Array.isArray(r)?r:r.addons||[]).map(x=>x.manifest?{...x.manifest,url:x.transportUrl||x.url}:x).filter(x=>x&&x.name&&x.url)}catch(e){$('#addon-dir',m).innerHTML='<p class="muted">'+esc(e.message)+'</p>';return}paint()};const paint=()=>{const q=$('#addon-search',m).value.toLowerCase();const f=list.filter(x=>(x.name+' '+(x.description||'')).toLowerCase().includes(q)).slice(0,60);$('#addon-dir',m).innerHTML=f.map((x,i)=>`<div class="addon"><div><b>${esc(x.name)}</b><div class="muted">${esc((x.description||'').slice(0,180))}</div></div><button class="btn small red" data-add-dir="${i}">Add</button></div>`).join('')||'<p class="muted">No matches.</p>';$$('[data-add-dir]',m).forEach(b=>b.onclick=async()=>{const x=f[+b.dataset.addDir];try{await api('/api/stremio/addons',{body:{url:x.url}});b.textContent='Installed';b.disabled=true;toast('Installed '+x.name)}catch(e){toast(e.message)}})};$$('[data-dir]',m).forEach(b=>b.onclick=()=>{kind=b.dataset.dir;$$('[data-dir]',m).forEach(x=>x.classList.toggle('red',x===b));load()});$('#addon-search',m).oninput=paint;load();}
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
async function addonsSettings(){
 const d=await api('/api/stremio/addons'); if(route()[0]!=='settings'||route()[1]!=='addons')return;
 const ti=d.addons?.find(a=>/torrentio/i.test(a.url+' '+(a.manifest?.name||'')));
 let tioCfg=null;
 if(ti){const seg=(ti.url.match(/torrentio\.strem\.fun\/([^/]+)\/manifest\.json/i)||[])[1]||'';const vals={providers:[],exclude:['scr','cam'],languages:[],sort:'qualityseeders',limit:0,minseeders:0,sizelimit:'',provider:'none'};for(const x of seg.split('|')){const i=x.indexOf('='),k=i<0?x:x.slice(0,i),v=i<0?'':decodeURIComponent(x.slice(i+1));if(k==='providers')vals.providers=v.split(',').filter(Boolean);else if(k==='sort')vals.sort=v;else if(k==='limit')vals.limit=+v||0;else if(k==='minseeders')vals.minseeders=+v||0;else if(k==='language')vals.languages=v.split(',').filter(Boolean);else if(k==='qualityfilter')vals.exclude=v.split(',').filter(Boolean);else if(k==='size')vals.sizelimit=v;else if(TIO_DEBRID.some(q=>q[0]===k)){vals.provider=k;if(k==='putio'){const [clientid='',token='']=v.split(':');vals.clientid=clientid;vals.token=token}else vals.key=v}}tioCfg=vals;}
 $('#main').innerHTML='<div class="settings"><div class="rowhead"><h1>Settings</h1></div>'+settingsTabs('addons')+torrentioPanel(tioCfg)+'<section class="panel"><h3>Find addons</h3><p class="muted" style="margin-top:0">Browse Stremio\'s official addons and the community addon list, then add them with one click.</p><button class="btn pri" id="dirbtn">Browse official &amp; community addons</button></section><section class="panel"><h3>Install any Stremio addon</h3><form class="row" id="af2"><input id="aurl" style="flex:1;min-width:240px" placeholder="Paste addon link (…/manifest.json or stremio://…)" required><button class="btn">Install</button></form></section><section class="panel"><h3>Installed on “'+esc(me().name)+'” <span class="muted" style="font-weight:400">('+((d.addons||[]).length)+')</span></h3><div id="installed-addons">'+((d.addons||[]).map((a,i)=>'<div class="addon">'+(a.manifest?.logo?'<img src="'+esc(a.manifest.logo)+'" referrerpolicy="no-referrer" alt="" onerror="this.style.visibility=\'hidden\'">':'<img alt="">')+'<div class="info"><div class="nm">'+esc(a.manifest?.name||a.url)+' <span class="muted" style="font-weight:400">v'+esc(a.manifest?.version||'')+'</span></div><div class="ds">'+esc((a.manifest?.description||'').slice(0,220))+'</div><div>'+[...new Set((a.manifest?.resources||[]).map(r=>typeof r==='string'?r:r.name).filter(Boolean))].map(x=>'<span class="chip">'+esc(x)+'</span>').join('')+'</div><div class="muted" style="font-size:12px;word-break:break-all;margin-top:4px">'+esc(a.url)+'</div></div><div class="stack"><button class="btn sm" data-rf="'+i+'">Refresh</button>'+(/torrentio/i.test(a.url)?'':'<button class="btn sm dng" data-rm="'+i+'">Remove</button>')+'</div></div>').join('')||'<div class="muted">No addons yet.</div>')+'</div></section></div>';
 $('#dprov').onchange=()=>{$('#dkeywrap').innerHTML=debridKeyArea($('#dprov').value,false)};
 $('#tprov .tchip').forEach(b=>b.onclick=()=>{b.classList.toggle('on');const n=$$('#tprov .tchip.on').length,a=$$('#tprov .tchip').length;$('#tall').textContent=n===a?'Clear all':'Select all'});
 $('#texcl .tchip').forEach(b=>b.onclick=()=>b.classList.toggle('on'));
 $('#tall').onclick=()=>{const all=$$('#tprov .tchip.on').length===$$('#tprov .tchip').length;$$('#tprov .tchip').forEach(b=>b.classList.toggle('on',!all));$('#tall').textContent=all?'Select all':'Clear all'};
 $('#tsave').onclick=async()=>{const provider=$('#dprov').value,body={provider,sort:$('#tsort').value,limit:+$('#tlimit').value||0,minseeders:+$('#tseed').value||0,sizelimit:$('#tsize').value.trim(),providers:$$('#tprov .tchip.on').map(b=>b.dataset.p),languages:$$('#tlang input[data-l]').filter(x=>x.checked).map(x=>x.dataset.l),exclude:$$('#texcl .tchip.on').map(b=>b.dataset.x)};if(body.providers.length===TIO_PROVIDERS.length)body.providers=[];if(provider==='putio'){body.clientid=$('#dcid')?.value.trim()||tioCfg?.clientid||'';body.token=$('#dtok')?.value.trim()||tioCfg?.token||'';if(!body.clientid||!body.token)return toast('Enter the Put.io Client ID and Token.')}else if(provider!=='none'){body.key=$('#dk')?.value.trim()||tioCfg?.key||'';if(!body.key)return toast('Enter the debrid API key.')}const u='https://torrentio.strem.fun/'+tioSegment(body)+'/manifest.json',b=$('#tsave');b.disabled=true;try{await api('/api/stremio/addons',{body:{url:u}});toast(ti?'Torrentio settings saved':'Torrentio installed');await addonsSettings()}catch(err){toast(err.message);b.disabled=false}};
 $('#rdoff')?.addEventListener('click',async()=>{if(!confirm('Disconnect debrid from this profile? Torrentio will be removed from this profile.'))return;try{await api('/api/stremio/addons?url='+encodeURIComponent(ti.url),{method:'DELETE'});toast('Disconnected');await addonsSettings()}catch(err){toast(err.message)}});
 $('#af2').onsubmit=async e=>{e.preventDefault();try{const r=await api('/api/stremio/addons',{body:{url:$('#aurl').value.trim()}});toast('Installed '+(r.manifest?.name||'add-on'));await addonsSettings()}catch(err){toast(err.message)}};
 $('#dirbtn').onclick=()=>{
  let kind='official',q='',limit=40,adult=false;
  modal('<div style="padding:18px"><h3 style="margin-top:0">Find addons</h3><div class="seasons"><button class="btn sm pri" data-k="official">Official</button><button class="btn sm" data-k="community">Community</button><button class="btn sm" data-k="archive">Community archive</button></div><input id="dq" type="search" placeholder="Search addons…" style="width:100%;margin:6px 0 8px"><label class="chk" style="margin-bottom:10px"><input type="checkbox" id="dadult"> Show 18+ addons (adults only)</label><div id="dl"><span class="spin"></span>Loading…</div></div>',async(m,close)=>{
   const norm=x=>{const man=x?.manifest||{},url=x?.transportUrl||x?.url||'';if(!/^https?:\/\//i.test(url)||/\/(127\.0\.0\.1|localhost|0\.0\.0\.0|::1)(?::\d+)?\//i.test(url))return null;const name=man.name||x.name||url,desc=man.description||x.description||'';return {name,desc,url,logo:man.logo||'',ver:man.version||'',res:[...new Set((man.resources||[]).map(z=>typeof z==='string'?z:z.name).filter(Boolean))],cfg:!!man.behaviorHints?.configurationRequired,adult:!!man.behaviorHints?.adult||/(\bporn\w*|\bxxx\b|\bnsfw\b|\bhentai\b|\berotic\w*|18\s?\+|\badult (content|only|videos?|movies?))/i.test(name+' '+desc)};};
   const load=async()=>{let list=[];if(kind==='archive'){for(let pg=1;pg<=8;pg+=4){const rs=await Promise.all([0,1,2,3].map(i=>api('/api/stremio/fetch?url='+encodeURIComponent('https://api.github.com/repos/danamag/stremio-addons-list/issues?state=open&per_page=100&page='+(pg+i))).catch(()=>null)));let any=false;for(const arr of rs){if(!Array.isArray(arr))continue;if(arr.length)any=true;for(const it of arr){if(it.pull_request)continue;const mm=(it.body||'').match(/Addon Manifest URL[\s\S]{0,40}?(https?:\/\/[^\s)<>"']+)/i);if(mm)list.push(norm({transportUrl:mm[1],manifest:{name:it.title,description:(it.body||'').match(/Addon Description\s*([\s\S]*?)(?:\n###|$)/i)?.[1]?.trim()||''}}));}}if(!any)break;}}else{const source=kind==='official'?'https://api.strem.io/addonsofficialcollection.json':'https://v3-cinemeta.strem.io/addon_catalog/all/community.json';const data=await api('/api/stremio/fetch?url='+encodeURIComponent(source));list=(Array.isArray(data)?data:data.addons||[]).map(norm).filter(Boolean)}const seen=new Set();return list.filter(x=>x&&!seen.has(x.url)&&seen.add(x.url))};
   const paint=async()=>{const box=$('#dl',m);try{const list=await load(),f=list.filter(x=>(adult||!x.adult)&&(!q||(x.name+' '+x.desc).toLowerCase().includes(q))),shown=f.slice(0,limit);box.innerHTML=f.length?shown.map((x,i)=>'<div class="addon">'+(x.logo?'<img src="'+esc(x.logo)+'" alt="" referrerpolicy="no-referrer">':'<img alt="">')+'<div class="info"><div class="nm">'+esc(x.name)+(x.ver?' <span class="muted">v'+esc(x.ver)+'</span>':'')+'</div><div class="ds">'+esc(x.desc.slice(0,200))+'</div><div>'+x.res.map(z=>'<span class="chip">'+esc(z)+'</span>').join('')+(x.adult?'<span class="chip">18+</span>':'')+'</div></div><div class="stack">'+(x.cfg?'<button class="btn sm" data-cfg="'+i+'">Configure ↗</button>':'<button class="btn sm pri" data-add="'+i+'">Add</button>')+'</div></div>').join('')+(f.length>limit?'<div class="row" style="justify-content:center"><button class="btn sm" id="dmore">Show more ('+(f.length-limit)+')</button></div>':''):'<div class="muted">No addons match.</div>';$$('[data-add]',box).forEach(b=>b.onclick=async()=>{const x=shown[+b.dataset.add];try{await api('/api/stremio/addons',{body:{url:x.url}});b.disabled=true;b.textContent='✓ Installed';toast('Installed '+x.name)}catch(err){toast(err.message)}});$$('[data-cfg]',box).forEach(b=>b.onclick=()=>window.open(shown[+b.dataset.cfg].url.replace(/\/manifest\.json(\?.*)?$/i,'/configure'),'_blank','noopener'));$('#dmore',box)?.addEventListener('click',()=>{limit+=40;paint()})}catch(err){box.innerHTML='<div class="err">'+esc(err.message)+'</div>'}};
   $$('[data-k]',m).forEach(b=>b.onclick=()=>{kind=b.dataset.k;limit=40;$$('[data-k]',m).forEach(x=>x.classList.toggle('pri',x===b));paint()});$('#dq',m).oninput=e=>{q=e.target.value.trim().toLowerCase();limit=40;paint()};$('#dadult',m).onchange=e=>{adult=e.target.checked;limit=40;paint()};paint();
  });
 };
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
