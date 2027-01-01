'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..'),os=require('node:os'),PORT=8421;
const rooms=new Map();let publicServer=null,publicPort=0,tunnel=null,publicUrl='',tunnelError='';
const rand=n=>crypto.randomBytes(n).toString('hex');
const clean=s=>String(s||'').replace(/[<>\u0000-\u001f]/g,'').slice(0,120);
function create(title,kind){const code=crypto.randomBytes(4).toString('hex').toUpperCase().slice(0,6),hostKey=rand(24),inviteKey=rand(20),hostId=rand(8);const room={code,hostKey,inviteKey,hostId,title:clean(title)||'Kushion Watch Party',kind:kind==='tv'?'tv':'movie',created:Date.now(),updated:Date.now(),state:{status:'paused',position:0,episode:null,media:null,revision:1},people:[{id:hostId,name:'Host',joined:Date.now(),host:true}],ended:false};rooms.set(code,room);return {code,hostKey,inviteKey,hostId,title:room.title,kind:room.kind};}
function livePosition(state,now=Date.now()){
 const base=Math.max(0,Number(state.position)||0);
 return state.status==='playing'&&Number.isFinite(state.positionAt)?Math.min(86400,base+Math.max(0,now-state.positionAt)/1000):base;
}
function view(r){
 const state={...r.state,position:livePosition(r.state)};
 delete state.positionAt;
 return {code:r.code,title:r.title,kind:r.kind,hostId:r.hostId,people:r.people.map(x=>({id:x.id,name:x.name,host:x.host})),state,ended:r.ended,updated:r.updated};
}
function get(code,key){const r=rooms.get(String(code||'').toUpperCase());return r&&!r.ended&&r.inviteKey===key?r:null;}
function local(code,key){const r=rooms.get(String(code||'').toUpperCase());return r&&!r.ended&&r.hostKey===key?r:null;}
function update(r,patch){
 const now=Date.now(),current=livePosition(r.state,now);
 if(Number.isFinite(patch.position))r.state.position=Math.max(0,Math.min(86400,patch.position));
 else r.state.position=current;
 if(patch.status&&['playing','paused'].includes(patch.status))r.state.status=patch.status;
 r.state.positionAt=now;
 if(patch.episode!==undefined)r.state.episode=clean(patch.episode);
 if(patch.media&&typeof patch.media==='object'){
  const m=patch.media,provider=String(m.provider||''),kind=m.kind==='tv'?'tv':'movie',tmdbId=String(m.tmdbId||'');
  if(/^[a-z0-9_-]{1,24}$/i.test(provider)&&/^\d{1,10}$/.test(tmdbId)){const season=Math.max(0,Math.min(99,Number(m.season)||1)),episode=Math.max(1,Math.min(999,Number(m.episode)||1)),old=r.state.media,changed=!old||old.provider!==provider||old.kind!==kind||old.tmdbId!==tmdbId||old.season!==season||old.episode!==episode;r.state.media={title:clean(m.title)||'Now playing',kind,tmdbId,provider,season,episode,updated:changed?now:old.updated};}
 }
 r.state.revision++;r.updated=now;
}
function publicStart(){if(publicServer&&publicPort>0)return Promise.resolve();publicServer=http.createServer((req,res)=>{res.setHeader('cache-control','no-store');res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','no-referrer');const u=new URL(req.url,'http://127.0.0.1:'+PORT);const send=(n,b)=>{res.writeHead(n,{'content-type':'application/json; charset=utf-8','access-control-allow-origin':'*'});res.end(JSON.stringify(b));};
 if(req.method==='OPTIONS'){res.writeHead(204,{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type'});return res.end();}
 if(u.pathname==='/party.html'&&req.method==='GET'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return fs.createReadStream(path.join(ROOT,'public','party.html')).pipe(res);}
 const m=u.pathname.match(/^\/api\/party\/(join|state|command|transfer|leave)$/);if(!m)return send(404,{error:'Not found'});
 const body=()=>new Promise((resolve,reject)=>{let s='';req.on('data',c=>{s+=c;if(s.length>8192)reject(Error('Too large'));});req.on('end',()=>{try{resolve(s?JSON.parse(s):{});}catch(e){reject(e);}});});
 (async()=>{try{const b=req.method==='POST'?await body():{};const code=u.searchParams.get('code')||b.code,key=u.searchParams.get('key')||b.key;const r=get(code,key);if(!r)return send(404,{error:'Party not found or invite expired.'});
 if(m[1]==='join'){const name=clean(b.name)||'Guest';let person=r.people.find(x=>x.id===b.personId);if(!person){person={id:rand(8),name,joined:Date.now(),host:false};r.people.push(person);r.updated=Date.now();}return send(200,{personId:person.id,room:view(r)});}
 const person=r.people.find(x=>x.id===(b.personId||u.searchParams.get('personId')));if(!person)return send(403,{error:'Join this party first.'});
 if(m[1]==='state'){const room=view(r);if(room.state.media){try{room.state.media.url=require('./embeds').url(room.state.media.provider,room.state.media.kind,room.state.media.tmdbId,room.state.media.season,room.state.media.episode);}catch{room.state.media=null;}}return send(200,{room});}
 if(m[1]==='command'){if(!person.host)return send(403,{error:'Only the host can control playback.'});update(r,b);return send(200,{room:view(r)});}
 if(m[1]==='transfer'){if(!person.host)return send(403,{error:'Only the host can transfer host privileges.'});const next=r.people.find(x=>x.id===b.targetId);if(!next)return send(404,{error:'Participant not found.'});r.people.forEach(x=>x.host=x.id===next.id);r.hostId=next.id;r.updated=Date.now();return send(200,{room:view(r)});}
 if(m[1]==='leave'){r.people=r.people.filter(x=>x.id!==person.id);if(person.host){const next=r.people[0];if(next){next.host=true;r.hostId=next.id;}else r.ended=true;}r.updated=Date.now();return send(200,{room:view(r)});}
 }catch(e){send(400,{error:e.message||'Request failed'});}})();
 });return new Promise((ok,no)=>{
  // Another copy of Kushion may hold the usual port. Any free port works, because only the tunnel uses it.
  publicServer.on('error',e=>{if(e.code==='EADDRINUSE'&&!publicPort){publicPort=-1;publicServer.listen(0,'127.0.0.1');return}publicServer=null;publicPort=0;no(e)});
  publicServer.on('listening',()=>{publicPort=publicServer.address().port;ok()});
  publicServer.listen(PORT,'127.0.0.1');
 });}
const NOT_FOUND='Cloudflare Tunnel is missing from this copy of Kushion. Run the newest Kushion installer again. If you use the unzipped version, run Install Cloudflare Tunnel.bat in the same folder as the Start Kushion.bat you use.';
const plain=s=>s.replace(/^\S+Z\s+(ERR|WRN|INF|FTL)\s+/,'').trim();
async function startTunnel(){
 if(tunnel)return {running:true,url:publicUrl,error:tunnelError};
 const exe=path.join(ROOT,'runtime','cloudflared.exe');
 if(!fs.existsSync(exe))return {running:false,needsInstall:true,error:NOT_FOUND};
 await publicStart();
 if(tunnel)return {running:true,url:publicUrl,error:tunnelError};
 tunnelError='';publicUrl='';
 // An empty config file keeps a cloudflared setup the user has for other things from changing this tunnel.
 const config=path.join(os.tmpdir(),'kushion-cloudflared.yml');fs.writeFileSync(config,'');
 const child=tunnel=spawn(exe,['tunnel','--config',config,'--url','http://127.0.0.1:'+publicPort,'--no-autoupdate'],{cwd:path.dirname(exe),windowsHide:true,stdio:['ignore','pipe','pipe']});
 let rest='',found='',slow=null;
 const show=()=>{clearTimeout(slow);if(tunnel===child)publicUrl=found};
 const line=l=>{
  // The api address shows up in error messages and is never an invite link.
  const m=l.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/i);
  // The address is announced before it works, so wait for the connection, but not for ever.
  if(m&&!found){found=m[0];slow=setTimeout(show,20000)}
  if(/Registered tunnel connection/i.test(l)&&found){tunnelError='';show()}
  else if(/\b(ERR|FTL)\b|failed|error/i.test(l))tunnelError=plain(l).slice(0,400);
 };
 const read=d=>{rest+=d;const all=rest.split(/\r?\n/);rest=all.pop().slice(-4000);all.forEach(line)};
 child.stdout.on('data',read);child.stderr.on('data',read);
 const ended=why=>{clearTimeout(slow);if(rest)line(rest);rest='';if(tunnel!==child)return;tunnel=null;publicUrl='';if(!tunnelError)tunnelError=why};
 child.on('error',e=>ended('Windows could not start Cloudflare Tunnel ('+e.code+'). Your antivirus may have blocked cloudflared.exe.'));
 child.on('close',code=>ended('Cloudflare Tunnel closed by itself (code '+code+').'));
 return {running:true,url:'',error:''};
}
function stopTunnel(){const child=tunnel;tunnel=null;publicUrl='';tunnelError='';child?.kill();return {running:false};}
function status(){return {running:!!tunnel,url:publicUrl,error:tunnelError,rooms:[...rooms.values()].filter(r=>!r.ended).map(r=>({code:r.code,title:r.title,people:r.people.length}))};}
function hostState(code,key){const r=local(code,key);return r?view(r):null;}
function hostCommand(code,key,b){const r=local(code,key);if(!r)throw Error('Party not found.');update(r,b);return view(r);}
function hostTransfer(code,key,targetId){const r=local(code,key);if(!r)throw Error('Party not found.');const n=r.people.find(x=>x.id===targetId);if(!n)throw Error('Participant not found.');r.people.forEach(x=>x.host=x.id===n.id);r.hostId=n.id;r.hostKey=rand(24);r.updated=Date.now();return view(r);}
function hostEnd(code,key){const r=local(code,key);if(!r)throw Error('Party not found.');r.ended=true;r.people=[];r.updated=Date.now();return {ok:true};}
module.exports={create,startTunnel,stopTunnel,status,hostState,hostCommand,hostTransfer,hostEnd};
