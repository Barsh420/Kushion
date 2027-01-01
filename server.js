'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {ROOT}=require('./lib/store'),config=require('./lib/config'),users=require('./lib/users');
const metadata=require('./lib/metadata'),titles=require('./lib/titles'),kushion=require('./lib/kushion'),{isId}=require('./lib/records');
const VERSION=require('./package.json').version,port=config.get().port,publicDir=path.join(ROOT,'public');
const access=new Map();
const discover=require('./lib/discover');
const embeds=require('./lib/embeds');
const watchParty=require('./lib/watch-party');
const stremio=require('./lib/stremio');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
function send(res, code, body, headers = {}) {
  if (res.headersSent) return;
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  const data = isObj ? JSON.stringify(body) : body;
  res.writeHead(code, Object.assign({
    'content-type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'cache-control': 'no-store'
  }, headers));
  res.end(data);
}
const ok = (res, body) => send(res, 200, body);
const fail = (res, code, msg) => send(res, code, { error: msg });

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('Too much data')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      const txt = Buffer.concat(chunks).toString('utf8');
      if (!txt) return resolve({});
      try { resolve(JSON.parse(txt)); } catch (e) { reject(new Error('Bad JSON')); }
    });
    req.on('error', reject);
  });
}

function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}


function cookie(k,v,age=0){return {'set-cookie':`${k}=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}`}}
function unlock(res,id){
 for(const [key,row] of access)if(row.until<Date.now()||row.id===id)access.delete(key);
 const key=crypto.randomBytes(24).toString('hex');
 access.set(key,{id,until:Date.now()+86400000});
 return send(res,200,{ok:true},cookie('hr_open',key,86400));
}
async function api(req,res,url){
 const p=url.pathname,method=req.method,post=method==='POST',get=method==='GET',auth=cookies(req);
 const pid=req.headers['x-profile'],prof=users.getProfile(pid),use=access.get(auth.hr_open);
 const authenticated=!users.hasPassword()||users.validSession(auth.hr_session);
 const current=!!(prof&&(!prof.pin||use?.id===pid&&use.until>Date.now()));
 if(p==='/api/party/create'&&post){const b=await readBody(req,2048);return ok(res,watchParty.create(b.title,b.kind));}
 if(p==='/api/party/tunnel'&&post)return ok(res,await watchParty.startTunnel());
 if(p==='/api/party/status'&&get)return ok(res,watchParty.status());
 if(p==='/api/party/room'&&post){const b=await readBody(req,2048);const r=watchParty.hostState(b.code,b.key);return r?ok(res,r):fail(res,404,'Party not found or host access expired.');}
 if(p==='/api/party/stop'&&post)return ok(res,watchParty.stopTunnel());
 if(p==='/api/party/state'&&get){const r=watchParty.hostState(url.searchParams.get('code'),url.searchParams.get('key'));return r?ok(res,r):fail(res,404,'Party not found.');}
 if(p==='/api/party/command'&&post){const b=await readBody(req,2048);return ok(res,watchParty.hostCommand(b.code,b.key,b));}
 if(p==='/api/party/transfer'&&post){const b=await readBody(req,2048);return ok(res,watchParty.hostTransfer(b.code,b.key,b.targetId));}
 if(p==='/api/party/end'&&post){const b=await readBody(req,2048);return ok(res,watchParty.hostEnd(b.code,b.key));}
 if(p==='/api/info'&&get)return ok(res,{version:VERSION,needLogin:!authenticated,hasPassword:users.hasPassword(),profile:authenticated&&current?pid:null});
 if(p==='/api/login'&&post){
  if(!users.allowAttempt('login'))return fail(res,429,'Wait a minute and try again.');
  const body=await readBody(req);
  if(!users.checkPassword(body.password)){users.recordFail('login');return fail(res,401,'Incorrect password.');}
  users.recordOk('login');return send(res,200,{ok:true},cookie('hr_session',users.newSession('Kushion'),5184000));
 }
 if(p==='/api/logout'&&post){
  access.delete(auth.hr_open);users.endSession(auth.hr_session);
  return send(res,200,{ok:true},cookie('hr_session',''));
 }
 if(!authenticated)return fail(res,401,'Please sign in.');
 if(p==='/api/profiles'&&get)return ok(res,users.listProfiles());
 if(p==='/api/switch'&&post){access.delete(auth.hr_open);return send(res,200,{ok:true},cookie('hr_open',''));}
 const unlockId=p.match(/^\/api\/profiles\/(\w+)\/unlock$/)?.[1];
 if(unlockId&&post){
  const b=await readBody(req);
  if(!users.allowAttempt('pin'))return fail(res,429,'Too many attempts. Wait a minute.');
  if(!users.getProfile(unlockId)||!users.checkPin(unlockId,b.pin)){users.recordFail('pin');return fail(res,403,'Incorrect PIN.');}
  users.recordOk('pin');return unlock(res,unlockId);
 }
 if(!current||prof.kids)return fail(res,403,'Choose an unlocked profile.');

 if(p==='/api/stremio/addons'&&get){
   return ok(res,{addons:users.getAddons(pid)});
 }
 if(p==='/api/stremio/addons'&&post){
   const b=await readBody(req,1024*1024), raw=String(b.url||'').trim();
   const replaceTorrentio=/torrentio/i.test(raw);
   const result=await stremio.install(prof,raw,replaceTorrentio);
   users.setAddons(pid,prof.addons);
   return ok(res,result);
 }
 if(p==='/api/stremio/addons'&&method==='DELETE'){
   const raw=url.searchParams.get('url')||'';
   const removed=stremio.remove(prof,raw);
   users.setAddons(pid,prof.addons);
   return ok(res,{ok:true,removed,addons:prof.addons});
 }
 if(p==='/api/stremio/fetch'&&get){
   const target=stremio.normalizeFetchUrl(url.searchParams.get('url')||'');
   return ok(res,await stremio.fetchJson(target));
 }
 if(p==='/api/torrentio/streams'&&get){
   const kind=url.searchParams.get('kind')||'movie';
   const tmdbId=String(url.searchParams.get('tmdbId')||url.searchParams.get('id')||'').trim();
   const season=Number(url.searchParams.get('season')||1),episode=Number(url.searchParams.get('episode')||1);
   if(!/^\d+$/.test(tmdbId))return fail(res,400,'A TMDB ID is required.');
   return ok(res,await stremio.streams(prof,metadata,kind,tmdbId,season,episode));
 }
 if(p==='/api/profiles'&&post){
  const body=await readBody(req);
  if(body.id&&(body.id!==pid||!users.checkPin(pid,body.currentPin)))return fail(res,403,'Enter your current PIN.');
  const saved=users.saveProfile({...body,kids:false});
  if(body.id&&body.pin!==undefined)return unlock(res,pid);
  return ok(res,saved);
 }
 if(p==='/api/profiles/'+pid&&method==='DELETE'){
  if(users.listProfiles().filter(p=>!p.kids).length<2)throw Error('Keep one adult profile.');
  users.deleteProfile(pid);access.delete(auth.hr_open);return ok(res,{ok:true});
 }
 if(p==='/api/settings'&&get)return ok(res,{tmdb:metadata.hasKey(),autoDiscover:config.get().autoDiscover,providerSearch:config.get().providerSearch,region:config.get().region,mainProvider:config.get().mainProvider,partyProvider:config.get().partyProvider,embedProviders:embeds.list(),dataDir:config.get().dataDir||require('./lib/store').DATA_DIR,cacheDir:config.get().cacheDir||require('./lib/store').DATA_DIR});
 if(p==='/api/embeds/scan'&&get){return ok(res,await embeds.scanMovie(url.searchParams.get('id')));}
  if(p==='/api/embeds'&&get){const id=url.searchParams.get('provider'),kind=url.searchParams.get('kind'),tmdbId=url.searchParams.get('id'),season=Number(url.searchParams.get('season')||1),episode=Number(url.searchParams.get('episode')||1);return ok(res,{url:embeds.url(id,kind,tmdbId,season,episode)});}
 if(p==='/api/cache/clear'&&post){discover.clearCache?.();metadata.clearCache?.();return ok(res,{ok:true});}
 if(p==='/api/settings'&&post){
  const patch=await readBody(req);
  for(const k of ['dataDir','cacheDir']) if(patch[k]!==undefined){
   const v=String(patch[k]).trim();
   if(v&&!path.isAbsolute(v))throw Error('Use a full absolute folder path.');
   if(v&&/[\"<>|?*]/.test(v))throw Error('That folder path contains an invalid character.');
  }
  if(patch.dataDir){const target=path.resolve(patch.dataDir),current=path.resolve(require('./lib/store').DATA_DIR);const rel=path.relative(current,target),back=path.relative(target,current);const nested=(rel!==''&&!rel.startsWith('..'+path.sep)&&rel!=='..')||(back!==''&&!back.startsWith('..'+path.sep)&&back!=='..');if(target!==current&&nested)throw Error('Choose a data folder outside the current data folder.');fs.mkdirSync(target,{recursive:true});if(target!==current)fs.cpSync(current,target,{recursive:true,errorOnExist:false});}
  if(patch.cacheDir)fs.mkdirSync(path.resolve(patch.cacheDir),{recursive:true});
  config.update(patch);return ok(res,{ok:true,restart:!!(patch.dataDir||patch.cacheDir)});
 }
 if(p==='/api/settings/test-tmdb'&&post){
  const body=await readBody(req);
  await metadata.testKey(String(body.key||'').trim()||config.get().tmdbApiKey);
  return ok(res,{ok:true});
 }
 if(p==='/api/settings/password'&&post){
  const b=await readBody(req);
  if(users.hasPassword()&&!users.checkPassword(b.current))throw Error('Incorrect current password.');
  if(b.password&&String(b.password).length<6)throw Error('Use at least six characters.');
  users.setPassword(b.password||'');
  return send(res,200,{ok:true},b.password?cookie('hr_session',users.newSession('Kushion'),5184000):cookie('hr_session',''));
 }
 if(p==='/api/library'&&get)return ok(res,titles.library(pid));
 const videoId=p.match(/^\/api\/videos\/([\w-]+)$/)?.[1];
 if((videoId||p==='/api/videos')&&(post||videoId&&method==='DELETE')){
   return ok(res,titles.modify(videoId,post?await readBody(req):{},pid,!post));
 }
 // Kushion player library: your servers, free films and public libraries.
 if(p==='/api/kushion'&&get)return ok(res,kushion.view(pid));
 if(p==='/api/kushion/scan'&&post)return ok(res,{added:await kushion.scanAll()});
 if(p==='/api/kushion/online'&&get)return ok(res,await kushion.online(url.searchParams.get('provider'),url.searchParams.get('q')||''));
 if(p==='/api/kushion/open'&&post)return ok(res,await kushion.open(String((await readBody(req,1024)).id||'')));
 const kid=p.match(/^\/api\/kushion\/videos(?:\/(k[0-9a-f]{16}))?$/);
 if(kid&&post)return ok(res,kushion.saveVideo(await readBody(req,64*1024),pid,kid[1]));
 if(kid?.[1]&&method==='DELETE')return ok(res,kushion.removeVideo(kid[1],pid));
 const sid=p.match(/^\/api\/kushion\/servers(?:\/(m[0-9a-f]{12}))?(\/scan)?$/);
 if(sid&&!sid[1]&&post)return ok(res,await kushion.addServer(await readBody(req,4096)));
 if(sid?.[1]&&sid[2]&&post)return ok(res,await kushion.rescan(sid[1]));
 if(sid?.[1]&&!sid[2]&&method==='DELETE')return ok(res,kushion.removeServer(sid[1]));
 const kplay=p.match(/^\/api\/kushion\/play\/([\w-]{1,200})$/)?.[1];
 if(kplay&&get){const info=kushion.play(kplay,pid);return info?ok(res,info):fail(res,404,'Video unavailable.');}
 if(p==='/api/discover'&&get){
  const kind=url.searchParams.get('kind'),page=Number(url.searchParams.get('page')||1);
  return ok(res,await discover.listing(kind,page));
 }
 if(p==='/api/bridge'&&get){
  const kind=url.searchParams.get('kind')||'all',page=Number(url.searchParams.get('page')||1);
  const q=(url.searchParams.get('q')||'').trim();
  if(!Number.isInteger(page)||page<1||page>500)throw Error('Invalid page.');
  return ok(res,await discover.search(q,kind,page,config.get().providerSearch));
 }
 if(p==='/api/discover/open'&&post){
  const b=await readBody(req,1024);
  return ok(res,await titles.activate(b.id,pid));
 }
 if(p==='/api/providers'&&get)return ok(res,await discover.availability(url.searchParams.get('id')));
  if (p === '/api/catalog/search' || p === '/api/catalog/details') {
    if(!metadata.hasKey())return fail(res,400,'Enter a TMDB ID or add your TMDB key in Settings.');
    const kind=url.searchParams.get('kind')==='tv'?'tv':'movie';
    try{
      if(p==='/api/catalog/search'){
        const q=(url.searchParams.get('q')||'').trim().slice(0,140);
        if(!q)return ok(res,[]);
        return ok(res,await metadata.searchChoices(kind,q));
      }
      const id=url.searchParams.get('id');
      if(!isId(id))return fail(res,400,'Enter a numeric TMDB ID.');
      const d=await metadata.details(kind,Number(id));
      return ok(res,{title:d.title,tmdbId:d.tmdbId,overview:d.overview,year:d.year,poster:d.poster?'/img/'+d.poster:'',
        ranges:(d.seasonsInfo||[]).filter(s=>s.n>0 && s.count>0).map(s=>({season:s.n,first:1,last:s.count}))});
    } catch(err){return fail(res,400,err.message);}
  }

 if(post&&['/api/progress','/api/watched','/api/continue/hide','/api/mylist'].includes(p)){
  const b=await readBody(req,2048);
  // Kushion player videos keep their own ids; catalogue titles use the TMDB title keys.
  const mine=kushion.resolve(b.id,pid),found=mine?null:titles.resolve(b.id,pid);
  if(!mine&&!found)return fail(res,404,'Title unavailable.');
  const k=mine?mine.id:titles.key(found.item,p==='/api/mylist'?found.item.id:b.id);
  if(p==='/api/mylist'){users.toggleList(pid,k,!!b.on);return ok(res,{ok:true});}
  if(p==='/api/continue/hide'){users.hideFromContinue(pid,k);return ok(res,{ok:true});}
  if(p==='/api/watched'){users.markWatched(pid,k,!!b.watched);return ok(res,{ok:true});}
  if(!Number.isFinite(b.pos)||!Number.isFinite(b.dur)||b.pos<0||b.dur<0||b.pos>86400||b.dur>86400)throw Error('Invalid position.');
  return ok(res,users.setProgress(pid,k,b.pos,b.dur,!!b.bookmark));
 }
 return fail(res,404,'Unknown endpoint.');
}
const server=http.createServer(async(req,res)=>{
 try{
  res.setHeader('x-content-type-options','nosniff');
  res.setHeader('referrer-policy','no-referrer');
  res.setHeader('x-frame-options','DENY');
  const host=req.headers.host||'';
  if(!new RegExp('^(localhost|127\\.0\\.0\\.1):'+port+'$','i').test(host))return fail(res,403,'Open Kushion from the launcher.');
  const url=new URL(req.url,'http://'+host);
  if(url.pathname.startsWith('/api/')){
    if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!=='http://'+host)||
       (req.method==='POST'&&!/^application\/json\b/i.test(req.headers['content-type']||'')))return fail(res,403,'Please use Kushion.');
    return await api(req,res,url);
  }
  if(req.method!=='GET'&&req.method!=='HEAD')return fail(res,405,'Read only.');
  const img=url.pathname.match(/^\/img\/(w\d+_[a-f0-9]{16}\.(?:jpg|png|webp))$/);
  const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
  if(!/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(name))return fail(res,404,'Not found.');
  const mime=MIME[path.extname(name)];
  if(!mime)return fail(res,404,'Not found.');
  const file=img?path.join(metadata.IMG_DIR,img[1]):path.join(publicDir,name);
  const data=await fs.promises.readFile(file);
  res.writeHead(200,{'content-type':mime,'cache-control':mime.startsWith('image/')?'private, max-age=86400':'no-cache'});
  res.end(data);
 }catch(e){
  if(res.headersSent){res.end();return;}
  if(e.code)return fail(res,e.code==='ENOENT'?404:500,'File unavailable.');
  fail(res,400,e.message||'Request failed.');
 }
});
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Kushion may already be open on port '+port:e.message);process.exit(1);});
server.listen(port,'127.0.0.1',()=>{
 console.log('\n  Kushion '+VERSION+'    http://localhost:'+port+'\n  Keep this window open while watching.\n');
 if(process.platform==='win32'&&config.get().openBrowserOnStart&&!process.argv.includes('--no-browser')&&config.env('NO_BROWSER')!=='1')
 require('node:child_process').exec('start "" "http://localhost:'+port+'"');
});
const shutdown=()=>{watchParty.stopTunnel();users.flushAll();process.exit(0);};
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,shutdown);
// The Kushion app window runs this file as a child process and asks it to close this way.
process.parentPort?.on('message',e=>{if(e.data==='shutdown')shutdown();});
