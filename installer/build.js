'use strict';
// Builds installer/output/Kushion-Setup-<version>-x64.exe on Windows or Linux.
// Needs internet access the first time (Electron download) and NSIS 3 (https://nsis.sourceforge.io).
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const here=__dirname,root=path.resolve(here,'..'),{version}=require('../package.json');
const ELECTRON='45.8.3',SHA256='ecd177071a451c969516cc945187ea1c9dcd5c95804c852081e8d36a994c7600';
// Cloudflare Tunnel, for Watch Party invite links. Apache License 2.0.
const CLOUDFLARED='2026.12.2',CF_SHA256='6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264';
const win=process.platform==='win32',cache=path.join(here,'cache'),build=path.join(here,'build'),output=path.join(here,'output');
const zip=path.join(cache,`electron-v${ELECTRON}-win32-x64.zip`);
const run=(cmd,args,opts={})=>{const r=spawnSync(cmd,args,{stdio:'inherit',...opts});if(r.error)throw r.error;if(r.status)throw Error(path.basename(cmd)+' failed with code '+r.status)};
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

async function ensureBuildDependencies(){
 const pe=path.join(here,'node_modules','pe-library','package.json');
 if(fs.existsSync(pe))return;
 console.log('Installing installer build dependencies: resedit@3.1.1 + pe-library@2.0.3');
 const npm=process.platform==='win32'?'npm.cmd':'npm';
 const r=spawnSync(npm,['install','--prefix',here,'--no-save','--no-package-lock','resedit@3.1.1','pe-library@2.0.3'],{stdio:'inherit',shell:process.platform==='win32'});
 if(r.error)throw r.error;
 if(r.status)throw Error('npm install pe-library failed with code '+r.status);
 if(!fs.existsSync(pe)||!fs.existsSync(path.join(here,'node_modules','resedit','dist','index.js')))throw Error('Installer build dependencies did not complete.');
}
async function download(file,url,sha){
 if(fs.existsSync(file)&&hash(file)===sha)return;
 console.log('Downloading '+url);
 const r=await fetch(url);if(!r.ok)throw Error('Download failed: HTTP '+r.status);
 fs.writeFileSync(file,Buffer.from(await r.arrayBuffer()));
 if(hash(file)!==sha){fs.rmSync(file);throw Error(path.basename(file)+' did not match its checksum.')}
}
const cloudflared=path.join(cache,'cloudflared-'+CLOUDFLARED+'.exe');
async function runtime(){
 fs.mkdirSync(cache,{recursive:true});
 await download(zip,`https://github.com/electron/electron/releases/download/v${ELECTRON}/${path.basename(zip)}`,SHA256);
 await download(cloudflared,`https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED}/cloudflared-windows-amd64.exe`,CF_SHA256);
 fs.rmSync(build,{recursive:true,force:true});fs.mkdirSync(build,{recursive:true});
 if(win)run(path.join(process.env.SystemRoot,'System32','tar.exe'),['-xf',zip,'-C',build]);else run('unzip',['-q',zip,'-d',build]);
}
function appFiles(){
 const app=path.join(build,'resources','app');
 for(const item of ['desktop','lib','public','windows/Kushion.ico','server.js','catalog.json','package.json','Install Cloudflare Tunnel.bat'])
  fs.cpSync(path.join(root,item),path.join(app,item),{recursive:true});
 fs.mkdirSync(path.join(app,'runtime'),{recursive:true});
 fs.copyFileSync(cloudflared,path.join(app,'runtime','cloudflared.exe'));
 fs.copyFileSync(path.join(here,'cloudflared-LICENSE.txt'),path.join(app,'runtime','cloudflared-LICENSE.txt'));
 fs.rmSync(path.join(build,'resources','default_app.asar'),{force:true});
 const locales=path.join(build,'locales');
 for(const f of fs.readdirSync(locales))if(!/^en-(US|GB)\.pak$/.test(f))fs.rmSync(path.join(locales,f));
}
// The name and icon here are what Windows shows in the Volume Mixer and Task Manager.
async function brand(){
 await ensureBuildDependencies();
 const R=await import('./node_modules/resedit/dist/index.js');
 const exe=R.NtExecutable.from(fs.readFileSync(path.join(build,'electron.exe')),{ignoreCert:true}),res=R.NtExecutableResource.from(exe);
 const icon=R.Data.IconFile.from(fs.readFileSync(path.join(root,'windows','Kushion.ico')));
 for(const g of R.Resource.IconGroupEntry.fromEntries(res.entries))
  R.Resource.IconGroupEntry.replaceIconsForResource(res.entries,g.id,g.lang,icon.icons.map(i=>i.data));
 const [v]=R.Resource.VersionInfo.fromEntries(res.entries),[lang]=v.getAllLanguagesForStringValues();
 v.removeStringValue(lang,'SquirrelAwareVersion');
 v.setStringValues(lang,{FileDescription:'Kushion',ProductName:'Kushion',CompanyName:'Kushion',InternalName:'Kushion',OriginalFilename:'Kushion.exe',LegalCopyright:'Kushion'});
 const n=version.split('.').map(Number);v.setFileVersion(n[0],n[1],n[2],0,lang.lang);v.setProductVersion(n[0],n[1],n[2],0,lang.lang);v.outputToResourceEntries(res.entries);
 res.outputResource(exe);
 fs.writeFileSync(path.join(build,'Kushion.exe'),Buffer.from(exe.generate()));
 fs.rmSync(path.join(build,'electron.exe'));
}
function nsis(){
 if(!win)return 'makensis';
 const found=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean).map(d=>path.join(d,'NSIS','makensis.exe')).find(f=>fs.existsSync(f));
 if(!found)throw Error('NSIS 3 was not found. Install it from https://nsis.sourceforge.io and run this again.');
 return found;
}
// Exact list of installed files, so uninstalling never touches anything else in the folder.
function fileList(){
 const files=[],dirs=[];
 (function walk(d,rel){for(const e of fs.readdirSync(d,{withFileTypes:true})){const r=rel?rel+'\\'+e.name:e.name;if(e.isDirectory()){walk(path.join(d,e.name),r);dirs.push(r)}else files.push(r)}})(build,'');
 const list=path.join(cache,'uninstall-files.nsh');
 fs.writeFileSync(list,[...files.map(f=>`Delete "$INSTDIR\\${f}"`),...dirs.map(d=>`RMDir "$INSTDIR\\${d}"`)].join('\n')+'\n');
 return list;
}
const size=d=>fs.readdirSync(d,{withFileTypes:true}).reduce((n,e)=>n+(e.isDirectory()?size(path.join(d,e.name)):fs.statSync(path.join(d,e.name)).size),0);
(async()=>{
 const makensis=nsis();
 await runtime();appFiles();await brand();
 fs.mkdirSync(output,{recursive:true});
 const out=path.join(output,`Kushion-Setup-${version}-x64.exe`);
 run(makensis,['-V2','-INPUTCHARSET','UTF8',`-DVERSION=${version}`,`-DSIZE_KB=${Math.round(size(build)/1024)}`,`-DBUILD=${build}`,`-DOUT=${out}`,`-DFILELIST=${fileList()}`,`-DICON=${path.join(root,'windows','Kushion.ico')}`,path.join(here,'Kushion.nsi')]);
 console.log(`\nCreated ${out}\n${(fs.statSync(out).size/1048576).toFixed(0)} MB, SHA-256 ${hash(out)}`);
})().catch(e=>{console.error('\n'+e.message);process.exitCode=1});