'use strict';
// Kushion for Windows: runs the local Kushion server and shows it in Kushion's own window.
// Sound is played by Kushion.exe itself, so Windows lists it as "Kushion" in the Volume Mixer.
const {app,BrowserWindow,Menu,Tray,dialog,ipcMain,session,shell,utilityProcess}=require('electron');
const path=require('node:path'),fs=require('node:fs'),http=require('node:http'),net=require('node:net');
const sounds=require('./sounds'),adblock=require('./adblock'),cache=require('./cache'),options=require('./options');
const ROOT=path.resolve(__dirname,'..'),APP_ID='Kushion.Desktop', // also written to the shortcuts by installer\\Kushion.nsi
 args=process.argv.slice(1);

app.setName('Kushion');
const home=process.env.KUSHION_HOME||path.join(app.getPath('appData'),'Kushion');
const configFile=path.join(home,'config.json'),defaultData=path.join(home,'data');
app.setPath('userData',path.join(home,'browser'));
if(process.platform==='win32')app.setAppUserModelId(APP_ID);

let win=null,tray=null,server=null,port=8420,quitting=false,closed=false;
const readConfig=()=>{try{return JSON.parse(fs.readFileSync(configFile,'utf8').replace(/^\uFEFF/,''))}catch{return {}}};
const base=()=>'http://localhost:'+port;
const isKushion=u=>{try{return new URL(u).origin===base()}catch{return false}};
const isWeb=u=>{try{return ['https:','http:'].includes(new URL(u).protocol)}catch{return false}};
// Kushion's native provider links are web player pages, not raw media files. Open them in
// a dedicated in-app browser window so the main mpv/direct-stream path stays untouched.
const PROVIDER_HOSTS=new Set(['vidy.st','vidup.to','vsembed.ru','player.vidfast.vc','vidcore.io','vidnext.pro','vidnest.fun','vidrock.to']);
const isProvider=u=>{try{const h=new URL(u).hostname.toLowerCase();return [...PROVIDER_HOSTS].some(x=>h===x||h.endsWith('.'+x))}catch{return false}};
function openProviderWindow(url){
 try{
  const u=new URL(url); if(!isProvider(u.href))return false;
  const w=new BrowserWindow({width:1280,height:820,minWidth:720,minHeight:480,show:false,title:'Kushion Player',backgroundColor:'#160a27',autoHideMenuBar:true,
   webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false,spellcheck:false}});
  w.once('ready-to-show',()=>w.show());
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  w.webContents.on('will-navigate',e=>{try{const n=new URL(e.url);if(!['http:','https:'].includes(n.protocol)||!isProvider(n.href))e.preventDefault()}catch{e.preventDefault()}});
  w.loadURL(u.href).catch(()=>{});
  return true;
 }catch{return false}
}

const portBusy=()=>new Promise(done=>{
 const s=net.connect({port,host:'127.0.0.1'});
 s.once('connect',()=>{s.destroy();done(true)});
 s.once('error',()=>done(false));
});
const ready=()=>new Promise(done=>{
 const r=http.get({host:'127.0.0.1',port,path:'/api/info',headers:{host:'localhost:'+port},timeout:2000},res=>{res.resume();done(res.statusCode===200)});
 r.on('error',()=>done(false));r.on('timeout',()=>{r.destroy();done(false)});
});
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));

async function startServer(){
 const cfg=readConfig();
 port=Number(cfg.port)||8420;
 while(await portBusy()){
  const {response}=await dialog.showMessageBox({type:'warning',title:'Kushion',message:'Port '+port+' is already in use.',
   detail:'An older copy of Kushion may still be running. Use its "Stop Kushion.bat" or close its window, then try again.\n\nIf another program needs this port, set a different "port" in '+configFile+'.',
   buttons:['Try again','Quit'],defaultId:0,cancelId:1});
  if(response===1)return false;
 }
 const dataDir=typeof cfg.dataDir==='string'&&path.isAbsolute(cfg.dataDir)?cfg.dataDir:defaultData;
 const env={...process.env,PORT:String(port),KUSHION_DATA:dataDir,KUSHION_CONFIG:configFile,KUSHION_NO_BROWSER:'1'};
 fs.mkdirSync(home,{recursive:true});
 const child=utilityProcess.fork(path.join(ROOT,'server.js'),['--no-browser'],{env,cwd:ROOT,stdio:'pipe',serviceName:'Kushion server'});
 let log='',gone=false;
 const keep=d=>{log=(log+d).slice(-4000)};
 child.stdout?.on('data',keep);child.stderr?.on('data',keep);
 server=child;
 child.once('exit',code=>{
  gone=true;if(server!==child)return;server=null;
  if(win&&!quitting){dialog.showErrorBox('Kushion','Kushion stopped unexpectedly (code '+code+').\n\n'+log.trim());app.quit()}
 });
 for(let i=0;i<150&&!gone;i++){if(await ready())return true;await wait(100)}
 dialog.showErrorBox('Kushion','Kushion could not start.\n\n'+(log.trim()||'The server did not answer.'));
 return false;
}
// Let the server save pending changes and close the Watch Party tunnel before it goes.
async function stopServer(){
 const child=server;if(!child)return;server=null;
 const exited=new Promise(ok=>child.once('exit',ok));
 child.postMessage('shutdown');
 if(await Promise.race([exited.then(()=>true),wait(4000)])!==true)child.kill();
}

// Bring profiles and lists over from an unzipped copy of Kushion.
async function importFolder(){
 const pick=await dialog.showOpenDialog(win||undefined,{title:'Choose your earlier Kushion folder',buttonLabel:'Import',properties:['openDirectory']});
 if(pick.canceled)return false;
 const from=pick.filePaths[0],data=path.join(from,'data');
 if(!fs.existsSync(path.join(data,'profiles.json'))){
  await dialog.showMessageBox({type:'info',title:'Kushion',message:'No Kushion profiles were found there.',detail:'Choose the folder that contains "Start Kushion.bat" and a "data" folder.'});
  return false;
 }
 const wasRunning=!!server;await stopServer();
 const stamp=new Date().toISOString().replace(/[:.]/g,'-'),backup=path.join(home,'backup-'+stamp);
 const old=readConfig(),target=typeof old.dataDir==='string'&&path.isAbsolute(old.dataDir)?old.dataDir:defaultData;
 try{
  if(fs.existsSync(target))fs.cpSync(target,path.join(backup,'data'),{recursive:true});
  if(fs.existsSync(configFile)){fs.mkdirSync(backup,{recursive:true});fs.copyFileSync(configFile,path.join(backup,'config.json'))}
  fs.mkdirSync(home,{recursive:true});
  fs.cpSync(data,defaultData,{recursive:true});
  let cfg=old;
  const src=path.join(from,'config.json');
  if(fs.existsSync(src))cfg=JSON.parse(fs.readFileSync(src,'utf8').replace(/^\uFEFF/,''));
  delete cfg.dataDir;
  fs.writeFileSync(configFile,JSON.stringify(cfg,null,2));
 }catch(e){dialog.showErrorBox('Kushion','The import did not finish: '+e.message+(fs.existsSync(backup)?'\n\nYour previous data is in '+backup:''))}
 if(wasRunning){if(await startServer())win.loadURL(base());else app.quit()}
 return true;
}

function menu(){
 const open=p=>()=>shell.openPath(p);
 Menu.setApplicationMenu(Menu.buildFromTemplate([
  {label:'Kushion',submenu:[
   {label:'Volume mixer…',click:()=>shell.openExternal('ms-settings:apps-volume')},
   {label:'Choose Kushion sounds…',click:()=>sounds.openPanel()},
   {type:'separator'},
   {label:'Ad blockers',submenu:adblock.info().items.map(b=>({label:b.name+(b.works?'':' ('+b.status.toLowerCase()+')'),type:'checkbox',checked:b.on,enabled:b.works,click:i=>setBlockers(adblock.info().items.filter(x=>x.id===b.id?i.checked:x.on).map(x=>x.id))}))},
   {label:'Remove an overlay: click it',accelerator:'CmdOrCtrl+Shift+X',click:()=>zapOverlay()},
   {type:'separator'},
   {label:'Import from an earlier Kushion folder…',click:()=>importFolder()},
   {label:'Open data folder',click:open(home)},
   {label:'Update Cloudflare Tunnel (for Watch Party)',click:open(path.join(ROOT,'Install Cloudflare Tunnel.bat'))},
   {type:'separator'},{role:'quit',label:'Quit Kushion'}]},
  {role:'editMenu'},
  {label:'View',submenu:[{label:'Back',accelerator:'Alt+Left',click:()=>win?.webContents.navigationHistory.goBack()},{role:'reload'},{type:'separator'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{type:'separator'},{role:'togglefullscreen'}]}
 ]));
}

function setBlockers(list){
 adblock.set(list);menu();
 win?.webContents.send('blockers-changed',adblock.info());
 return adblock.info();
}
// True or false when an embedded player has a video, null when none can be seen.
async function playing(wc){
 const looks=wc.mainFrame.framesInSubtree.filter(f=>f!==wc.mainFrame).map(f=>f.executeJavaScript("(v=>v.length?v.some(x=>!x.paused&&!x.ended):null)([...document.querySelectorAll('video')])").catch(()=>null));
 const seen=(await Promise.race([Promise.all(looks),wait(600).then(()=>[])])).filter(x=>x!==null);
 return seen.length?seen.some(Boolean):null;
}
function zapOverlay(){
 if(!win)return;
 const text=adblock.zap(win.webContents)?'Click the overlay to remove it. Esc stops. If the player breaks, reload with Ctrl+R.':'Open a video in the provider player first.';
 win.webContents.executeJavaScript(`import('/js/core.js').then(m=>m.toast(${JSON.stringify(text)},6000,''))`).catch(()=>{});
}

function showWindow(){if(!win)return;if(win.isMinimized())win.restore();win.show();win.focus()}
// Settings > Windows app > Keep running in the tray. The icon is there only while the setting is on.
function setTray(on){
 if(!on){options.set('tray',false);tray?.destroy();tray=null;return}
 if(tray)return;
 // Saved only once the icon exists, so a window can never be hidden without a way back.
 tray=new Tray(process.platform==='win32'?path.join(ROOT,'windows','Kushion.ico'):path.join(ROOT,'public','icon-192.png'));
 options.set('tray',true);
 tray.setToolTip('Kushion');
 tray.setContextMenu(Menu.buildFromTemplate([{label:'Open Kushion',click:showWindow},{type:'separator'},{label:'Quit Kushion',click:()=>app.quit()}]));
 tray.on('click',showWindow);tray.on('double-click',showWindow);
}
function hideToTray(){
 if(win.isFullScreen())win.setFullScreen(false);
 // Nothing should keep playing out of sight. A Watch Party link stays open.
 for(const f of win.webContents.mainFrame.framesInSubtree)f.executeJavaScript("for(const v of document.querySelectorAll('video,audio'))v.pause()").catch(()=>{});
 win.hide();
 if(!options.get('trayNote',false)){options.set('trayNote',true);if(process.platform==='win32')tray.displayBalloon({iconType:'info',title:'Kushion is still running',content:'Click its icon here to open it. Right-click it to quit.'})}
}

function createWindow(){
 win=new BrowserWindow({width:1320,height:860,minWidth:480,minHeight:480,show:false,title:'Kushion',backgroundColor:'#1a0b2e',autoHideMenuBar:true,
  icon:path.join(ROOT,'windows','Kushion.ico'),
  webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,sandbox:true,nodeIntegration:false,spellcheck:false,webviewTag:true}});
 win.once('ready-to-show',()=>win.show());
 win.on('closed',()=>{win=null});
 win.on('close',e=>{if(tray&&!quitting&&!closed){e.preventDefault();hideToTray()}});
 // Never hold up Windows when it is shutting down or signing out.
 win.on('query-session-end',()=>{quitting=true});win.on('session-end',()=>{quitting=true});
 win.on('page-title-updated',(e,title)=>{if(!title||!/Kushion/.test(title))e.preventDefault()});
 const wc=win.webContents;
 fs.mkdirSync(home,{recursive:true});options.open(path.join(home,'app-options.json'));
 if(options.get('tray',false))try{setTray(true)}catch{/* without the icon, closing simply quits */}
 adblock.setup(session.defaultSession,wc,home,isKushion);menu();
 cache.start(session.defaultSession,app.getPath('userData'));
 // Links on Kushion's own pages open in the normal browser (see preload.js).
 // Keep provider playback inside the main Kushion window. Popups are refused; the frontend
 // renders an Electron <webview> overlay for approved provider pages instead.
 wc.setWindowOpenHandler(()=>({action:'deny'}));
 const stay=e=>{if(e.isMainFrame!==false&&!isKushion(e.url))e.preventDefault()};
 wc.on('will-navigate',stay);wc.on('will-redirect',stay);
 const noAdJump=e=>{try{if(!e.isMainFrame&&e.frame?.parent&&/^http/.test(e.frame.url)&&adblock.adPage(e.url,e.frame.url))e.preventDefault()}catch{}};
 wc.on('will-frame-navigate',noAdJump);wc.on('will-redirect',noAdJump);
 win.loadURL(base());
}

function secure(){
 const s=session.defaultSession,allowed=(name,url)=>name==='fullscreen'||name==='clipboard-sanitized-write'&&isKushion(url);
 s.setPermissionRequestHandler((wc,name,done,d)=>done(allowed(name,d.requestingUrl)));
 s.setPermissionCheckHandler((wc,name,origin)=>allowed(name,origin));
 // Kushion has no downloads of its own, so refuse files pushed by embedded pages.
 s.on('will-download',e=>e.preventDefault());
}
const fromPage=e=>e.senderFrame===e.sender.mainFrame&&isKushion(e.senderFrame.url);
ipcMain.on('open-link',(e,url)=>{if(fromPage(e)&&isWeb(url))shell.openExternal(url)});
ipcMain.handle('blockers',(e,list)=>!fromPage(e)?null:list===undefined?adblock.info():setBlockers(list));
ipcMain.handle('tray',(e,on)=>{if(!fromPage(e))return null;if(on!==undefined)setTray(on);return !!tray});
ipcMain.handle('media-playing',e=>fromPage(e)?playing(e.sender):null);
ipcMain.handle('cache',async(e,what,value)=>{
 if(!fromPage(e))return null;
 if(what==='clear')await cache.clear();
 if(what==='auto')cache.setAuto(value);
 return cache.info();
});
ipcMain.handle('event-sound',(e,name)=>fromPage(e)?sounds.load(name):null);

if(!app.requestSingleInstanceLock()||args.includes('--quit')){
 // --quit is used by the installer. A running copy receives it through second-instance.
 app.exit(0);
}else{
 app.on('second-instance',(e,argv)=>{
  if(argv.includes('--quit'))return app.quit();
  showWindow();
 });
 app.on('window-all-closed',()=>app.quit());
 app.on('before-quit',e=>{
  if(closed)return;
  e.preventDefault();if(quitting)return;quitting=true;
  stopServer().finally(()=>{closed=true;app.quit()});
 });
 app.whenReady().then(async()=>{
  menu();secure();
  if(!fs.existsSync(home)||!fs.existsSync(configFile)&&!fs.existsSync(defaultData)){
   if(!args.includes('--no-welcome')){
    const {response}=await dialog.showMessageBox({type:'question',title:'Welcome to Kushion',message:'Have you used Kushion on this PC before?',
     detail:'If you ran Kushion from an unzipped folder, you can bring over your profiles, lists and settings. The old folder is not changed.',
     buttons:['Start fresh','Import from a folder…'],defaultId:0,cancelId:0});
    if(response===1)await importFolder();
   }
  }
  if(quitting)return;
  if(await startServer())createWindow();else{closed=true;await stopServer();app.quit()}
 });
}
