'use strict';
// Kushion's entries in Windows Sound > Sounds > Program Events.
// The installer creates them; this reads the .wav the user picked there.
const {execFile,spawn}=require('node:child_process'),fs=require('node:fs/promises'),path=require('node:path');
const EVENTS=new Set(['Notification','Complete']),KEY='HKCU\\AppEvents\\Schemes\\Apps\\Kushion\\Kushion.';
const MAX=10*1024*1024;
const sys=name=>path.join(process.env.SystemRoot||'C:\\Windows','System32',name);

function parse(text){
 const m=/\sREG_(?:EXPAND_)?SZ[ \t]+([^\r\n]+)/.exec(text);
 return m?m[1].trim().replace(/%([^%]+)%/g,(all,n)=>process.env[n]??all):'';
}
function chosen(name){
 // chcp makes reg.exe print UTF-8, so paths with accents survive.
 return new Promise(done=>execFile(sys('cmd.exe'),['/d','/s','/c',`"chcp 65001>nul & reg query "${KEY}${name}\\.Current" /ve"`],
  {windowsHide:true,windowsVerbatimArguments:true,timeout:3000,encoding:'utf8'},(err,out)=>done(err?'':parse(out))));
}
async function load(name){
 if(process.platform!=='win32'||!EVENTS.has(name))return null;
 const file=await chosen(name);
 if(!file||!path.isAbsolute(file)||!/\.wav$/i.test(file))return null;
 try{if((await fs.stat(file)).size>MAX)return null;return await fs.readFile(file)}catch{return null}
}
function openPanel(){
 const p=spawn(sys('control.exe'),['mmsys.cpl,,2'],{detached:true,stdio:'ignore'});
 p.on('error',()=>{});p.unref();
}
module.exports={load,openPanel,parse};
