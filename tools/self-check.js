'use strict';
// Exercise the release with disposable preferences. No external requests or profile changes.
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),http=require('node:http');
const {spawn}=require('node:child_process'),net=require('node:net');
const {once}=require('node:events');
const delay=ms=>new Promise(ok=>setTimeout(ok,ms));
const root=path.resolve(__dirname,'..'),pkg=require('../package.json');
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'kushion-check-'));
const cfg=path.join(folder,'config.json');
process.env.KUSHION_DATA=folder;process.env.KUSHION_CONFIG=cfg;
let server,base,media,mediaBase;
const store=(f,x)=>fs.writeFileSync(path.join(folder,f),JSON.stringify(x));
async function freePort(){
 const socket=net.createServer();
 socket.listen(0,'127.0.0.1');await once(socket,'listening');
 const port=socket.address().port;
 socket.close();await once(socket,'close');return port;
}
async function start(envName='KUSHION'){
 const port=await freePort();
 base='http://127.0.0.1:'+port;
 const env={...process.env,PORT:String(port)};
 delete env.KUSHION_DATA;delete env.KUSHION_CONFIG;
 env[envName+'_DATA']=folder;env[envName+'_CONFIG']=cfg;
 server=spawn(process.execPath,[path.join(root,'server.js'),'--no-browser'],{cwd:root,env,stdio:['ignore','pipe','inherit'],windowsHide:true});
 for(let i=0;i<100;i++){
  if(server.exitCode!==null)throw Error('Startup failed');
  try{if((await fetch(base+'/api/info')).ok)return;}catch{}
  await delay(100);
 }
 throw Error('The test instance did not start.');
}
async function stop(){
 if(server&&server.exitCode===null&&server.signalCode===null){
   const quit=once(server,'exit');server.kill();await quit;
 }
}
async function call(address,body,expected=200,pid='p1',method,more={}){
 const r=await fetch(base+address,{method:method||(body?'POST':'GET'),headers:{'x-profile':pid,'content-type':'application/json',...more},body:body?JSON.stringify(body):undefined});
 const result=await r.text();
 assert.equal(r.status,expected,address+' returned '+r.status+' '+result.slice(0,155));
 return (r.headers.get('content-type')||'').includes('application/json')?JSON.parse(result):result;
}
// A small local folder listing, like a home media server with listing turned on.
async function mediaServer(){
 const pages={
  '/videos/':'<a href="../">Up</a><a href="films/">films/</a><a href="tv/">tv/</a><a href="notes.txt">notes</a>',
  '/videos/films/':'<a href="Holiday_2024.mp4">Holiday_2024.mp4</a><a href="/elsewhere/x.mp4">outside</a>',
  '/videos/tv/':'<a href="Show%20S01E02.webm">Show S01E02.webm</a><a href="stream/">stream/</a>',
  '/videos/tv/stream/':'<a href="master.m3u8">master.m3u8</a><a href="720p.m3u8">720p.m3u8</a>'
 };
 media=http.createServer((req,res)=>{
  const body=pages[req.url];
  if(!body){res.writeHead(404);return res.end()}
  res.writeHead(200,{'content-type':'text/html'});res.end('<html><body>'+body+'</body></html>');
 });
 media.listen(0,'127.0.0.1');await once(media,'listening');
 mediaBase='http://127.0.0.1:'+media.address().port+'/videos/';
}
async function main(){
 // No removed module may come back, and no embed host may appear anywhere.
 for(const f of ['lib/webplayers.js','lib/ci'+'pher.js','lib/check-mirrors.js','lib/playback-check.js','tools/mirrors','tools/playwright-core','public/webplayers.css','public/js/webplayer.js'])
  assert(!fs.existsSync(path.join(root,f)),f+' should not be present');
 const banned=new RegExp(['vid(rift|lux|zee|ora|src|link)','embed'+'heaven','play'+'api','stream'+'ex','chill'+'flix','ten'+'sor','ci'+'pher'].join('|'),'i');
 const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?(['runtime','images','fonts','data','vendor','adblock','cache','build','output'].includes(e.name)?[]:walk(path.join(d,e.name))):[path.join(d,e.name)]);
 for(const f of walk(root).filter(f=>/\.(js|html|css|json|txt|md|bat|ps1|webmanifest)$/i.test(f))){
  const m=fs.readFileSync(f,'utf8').match(banned);
  assert(!m,path.relative(root,f)+' mentions '+(m&&m[0]));
 }
 // Every button must have code behind it.
 const ui=fs.readdirSync(path.join(root,'public','js')).map(f=>fs.readFileSync(path.join(root,'public','js',f),'utf8')).join('');
 const all=re=>[...ui.matchAll(re)].map(m=>m[1]),done=new Set(all(/\ba===?'([a-z-]+)'/g));
 for(const a of [...all(/data-action="([a-z-]+)"/g),...all(/\b(?:action|ico)\('([a-z-]+)'/g)])assert(done.has(a),'The button "'+a+'" does nothing');
 const kushion=require('../lib/kushion');
 const stremio=require('../lib/stremio');
 assert.equal(stremio.normalizeUrl('stremio://torrentio.strem.fun/manifest.json'),'https://torrentio.strem.fun/manifest.json');
 assert.equal(stremio.normalizeUrl('https://example.com/addon'),'https://example.com/addon/manifest.json');
 assert.throws(()=>stremio.normalizeUrl('file:///C:/bad'));
 assert.throws(()=>stremio.normalizeFetchUrl('http://127.0.0.1:1234/test'));
 const seg=stremio.torrentioSegment({provider:'realdebrid',key:'abc',sort:'seeders',providers:['yts'],languages:['japanese'],exclude:['cam'],minseeders:5});
 assert.match(seg,/providers=yts/);assert.match(seg,/sort=seeders/);assert.match(seg,/realdebrid=abc/);assert.match(seg,/language=japanese/);assert.match(seg,/qualityfilter=cam/);assert.match(seg,/minseeders=5/);
 assert.equal(kushion.FREE.length,20);
 assert(kushion.FREE.every(v=>v.servers.every(s=>s.url.startsWith('https://archive.org/download/'))));
 assert.deepEqual(kushion.parseLinks('Home | https://example.com/a.m3u8\nhttps://b.example/b.mp4').map(s=>s.name),['Home','b.example']);
 assert.throws(()=>kushion.parseLinks('javascript:alert(1)'));
 assert.equal(kushion.titleOf('tv/Show/master.m3u8'),'Show');
 assert.equal(kushion.kindOf('films/Show S01E02.mp4'),'TV Shows');
 console.log('Passed Kushion core, free films and link checks');
 await mediaServer();
 await start();
 assert.equal((await call('/api/info')).version,pkg.version);
 const page=await call('/');
 assert.match(page,/<title>Kushion<\/title>/);assert.doesNotMatch(page,/HomeReel/);
 assert.match(await call('/manifest.webmanifest'),/"Kushion"/);
 for(const f of ['/icon.svg','/icon-192.png','/icon-512.png','/fonts/outfit.woff2','/js/app.js','/js/player.js','/js/kushion.js','/js/brand.js','/style.css'])
  assert((await fetch(base+f)).ok,f);
 const library=await call('/api/library');
 assert.equal(library.items.length,40);
 assert(library.items.every(t=>t.web&&t.starter));
 assert.equal(library.tmdb,false);assert.equal(library.region,'NZ');
 assert(library.autoDiscover&&library.providerSearch);
 assert(!('players' in library)&&!('webCount' in library));
 const bridge=require('../lib/discover');
 const list=bridge.parseList('<div id="012345678901234567891234" data-object-id="a"><a href="/movie/654-title" data-media-type="movie"><img alt="One &amp; Two" src="https://media.themoviedb.org/t/p/w220/testimage.jpg"></a><span class="release_date w-full">May 4, 2020</span>');
 assert.equal(list[0].id,'dm654');assert.equal(list[0].title,'One & Two');
 assert.equal(list[0].year,2020);
 assert.deepEqual(bridge.seasons('<h2><a href="/tv/222/season/2">Season 2</a></h2>2021 • 6 Episodes',222),[{season:2,first:1,last:6}]);
 await call('/api/discover?kind=film&page=-1',null,400);
 await call('/api/discover/open',{id:'file:///not-a-title'},400);
 await call('/api/bridge?q=test&kind=movie&page=501',null,400);
 await call('/api/providers?id=bad',null,400);
 assert.equal((await call('/api/discover/open',{id:'ds127529'})).id,'cs127529');
 await call('/api/settings',{autoDiscover:false,providerSearch:false});
 const prefs=await call('/api/library');assert(!prefs.autoDiscover&&!prefs.providerSearch);
 await call('/api/settings',{autoDiscover:true,providerSearch:true});
 await call('/api/settings',{region:'ca'});
 assert.equal((await call('/api/settings')).region,'CA');
 await call('/api/settings',{region:'Canada'},400);
 assert.equal(library.mainProvider,'vsembed');assert.equal(library.partyProvider,'vsembed');
 await call('/api/settings',{mainProvider:'vidnest'});
 const servers=await call('/api/library');assert.equal(servers.mainProvider,'vidnest');assert.equal(servers.partyProvider,'vsembed');
 await call('/api/settings',{partyProvider:'nowhere'},400);
 await call('/api/settings',{mainProvider:'vsembed'});
 console.log('Passed  Discovery, search settings, Where to watch country and catalogue validation');
 for(const row of library.items){
  for(const art of [row.poster,row.backdrop]){
   assert(/^\/images\/\w+\.jpg$/.test(art));
   const fp=path.join(root,'public',art); if(fs.existsSync(fp)) assert(fs.statSync(fp).size>1000); else console.warn('Warning: catalog artwork is missing from repository:',art);
  }
 }
 for(const url of ['/api/play/cm156022','/api/settings/check-mirrors','/api/settings/test-playback','/api/browse','/api/scan','/stream/test','/relay/test','/config.json','/data/auth.json','/webplayers.css'])
   await call(url,url.startsWith('/api/settings/')?{}:null,404);
 await call('/api/library',null,403,'p1','GET',{origin:'https://example.org'});
 await call('/api/videos',{web:false,title:'Ignored'},400);
 console.log('Passed  40 titles, artwork, removed player routes and request checks');
 // Kushion player library
 const k=await call('/api/kushion');
 assert.equal(k.free.length,20);assert.equal(k.videos.length,0);assert.deepEqual(k.providers.map(p=>p.key),['nasa','prelinger']);
 const free=await call('/api/kushion/play/free-Sintel');
 assert.equal(free.title,'Sintel');assert.equal(free.servers[0].url,'https://archive.org/download/Sintel/sintel-2048-stereo.mp4');
 assert(free.source.startsWith('https://archive.org/details/'));assert(!free.editable);
 await call('/api/kushion/play/free-nothing',null,404);
 await call('/api/kushion/online?provider=elsewhere',null,400);
 await call('/api/kushion/open',{id:'onffffffffffffffff'},400);
 const s1=await call('/api/kushion/servers',{name:'Living room NAS',base:mediaBase});
 assert.equal(s1.added,3,JSON.stringify(s1));
 const k2=await call('/api/kushion');
 assert.deepEqual(k2.videos.map(v=>v.title).sort(),['Holiday 2024','Show S01E02','stream']);
 assert.equal(k2.videos.find(v=>v.title==='Show S01E02').kind,'TV Shows');
 const holiday=k2.videos.find(v=>v.title==='Holiday 2024');
 const hp=await call('/api/kushion/play/'+holiday.id);
 assert.equal(hp.servers[0].url,mediaBase+'films/Holiday_2024.mp4');
 await call('/api/kushion/servers',{name:'Again',base:mediaBase},400);
 await call('/api/kushion/servers',{name:'Bad',base:'file:///c:/'},400);
 const own=await call('/api/kushion/videos',{title:'Home movie',kind:'Movies',path:'films/Holiday_2024.mp4',links:'Backup | https://example.com/home.m3u8',onlyMe:true});
 const ownPlay=await call('/api/kushion/play/'+own.id);
 assert.deepEqual(ownPlay.servers.map(s=>s.name),['Backup','Living room NAS']);
 assert(ownPlay.editable);
 await call('/api/kushion/videos',{title:'No source'},400);
 await call('/api/kushion/videos',{title:'Escape',path:'../secret.mp4'},400);
 const p2=(await call('/api/profiles',{name:'Second'})).id;
 await call('/api/kushion/play/'+own.id,null,404,p2);
 await call('/api/kushion/videos/'+own.id,{title:'Taken',links:'https://example.com/x.mp4'},400,p2);
 await call('/api/progress',{id:own.id,pos:302,dur:3698});
 await call('/api/mylist',{id:'free-Sintel',on:true});
 const k3=await call('/api/kushion');
 assert.equal(k3.progress[own.id].pos,302);assert.equal(k3.going[0].id,own.id);
 assert.equal(k3.favourites[0].id,'free-Sintel');
 assert(!(await call('/api/kushion',null,200,p2)).progress[own.id]);
 await call('/api/kushion/videos/'+holiday.id,null,200,'p1','DELETE');
 await call('/api/kushion/servers/'+(k2.servers[0].id)+'/scan',{});
 assert(!(await call('/api/kushion')).videos.some(v=>v.title==='Holiday 2024'),'a removed video stays removed after a rescan');
 console.log('Passed  My servers, free films, own videos, private videos, positions and favourites');
 // Catalogue titles: editing, lists and watched marks
 const body={web:true,section:'movies',title:'Private',tmdbId:987654321,onlyMe:true};
 const {id}=await call('/api/videos',body);
 assert.equal((await call('/api/videos',body)).id,id);
 await call('/api/videos/'+id,body,400,p2);
 await call('/api/videos/'+id,{...body,title:'Renamed'});
 assert.equal((await call('/api/library')).items.find(t=>t.id===id).title,'Renamed');
 await call('/api/videos/'+id,null,200,'p1','DELETE');
 await call('/api/mylist',{id:'cs127529',on:true});
 await call('/api/watched',{id:'cm156022',watched:true});
 assert((await call('/api/library')).progress.cm156022.done);
 await call('/api/watched',{id:'cm156022',watched:false});
 assert(!(await call('/api/library')).progress.cm156022);
 console.log('Passed  Catalogue editing, lists and watched marks');
 await delay(1750);await stop();
 // Data from HomeReel 2.0 must still load, with the old HOMEREEL_ names too.
 const oldCfg=JSON.parse(fs.readFileSync(cfg,'utf8'));
 delete oldCfg.region;
 store('config.json',{...oldCfg,folders:['unused'],webPlayers:{preferred:'old',disabled:[]}});
 store('added-videos.json',{list:[{id:'oldfile',web:false,title:'Old file'},{id:'legacy',owner:'p1',web:true,title:'Saved online',tmdbId:99999992,section:'movies',ranges:[],servers:[]}]});
 const progress=JSON.parse(fs.readFileSync(path.join(folder,'progress.json'),'utf8'));
 progress.p1.cs127529_s1e1={pos:302,dur:3698,at:Date.now(),done:false};store('progress.json',progress);
 const profiles=JSON.parse(fs.readFileSync(path.join(folder,'profiles.json'),'utf8'));
 profiles.list.push({id:'p9',name:'Child',kids:true});store('profiles.json',profiles);
 await start('HOMEREEL');
 const restored=await call('/api/library');
 assert(!restored.items.find(t=>t.id==='oldfile'));
 assert(restored.items.find(t=>t.id==='legacy'));
 assert(restored.myList.includes('cs127529'));
 assert.equal(restored.progress.cs127529_s1e1.pos,302);
 assert.equal(restored.region,'NZ');
 await call('/api/library',null,403,'p9');
 await call('/api/profiles',{id:'p1',name:'One',pin:'4567'});
 await call('/api/library',null,403);
 await call('/api/profiles/p1/unlock',{pin:'4567'});
 console.log('Passed  Restart, HomeReel data and settings, child restrictions and PIN checks');
 console.log('\nKushion '+pkg.version+' passed its offline checks.');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
 await stop();media?.close();fs.rmSync(folder,{recursive:true,force:true,maxRetries:4,retryDelay:100});
});
