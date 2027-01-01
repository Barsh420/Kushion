'use strict';
// Measures the app's browser cache and clears it when it passes 2 GB.
// Only cached files go: sign-ins, profiles, lists and saved positions are kept.
const fs=require('node:fs/promises'),path=require('node:path'),options=require('./options');
const LIMIT=2*1024**3,DIRS=['Cache','Code Cache','GPUCache','GPUPersistentCache','DawnGraphiteCache','DawnWebGPUCache','GrShaderCache','ShaderCache','Service Worker'];
let ses=null,root='',busy=false;
async function dirSize(d){
 let n=0,list=[];
 try{list=await fs.readdir(d,{withFileTypes:true})}catch{return 0}
 for(const e of list){const p=path.join(d,e.name);if(e.isDirectory())n+=await dirSize(p);else try{n+=(await fs.stat(p)).size}catch{}}
 return n;
}
const size=async()=>{let n=0;for(const d of DIRS)n+=await dirSize(path.join(root,d));return n};
async function clear(){
 await ses.clearCache();
 await ses.clearCodeCaches({});
 await ses.clearStorageData({storages:['cachestorage','shadercache']});
}
const auto=()=>options.get('autoClearCache',true);
async function check(limit=LIMIT){
 if(busy||!auto())return false;
 busy=true;
 try{if(await size()<limit)return false;await clear();return true}catch{return false}finally{busy=false}
}
function start(session,dir){
 ses=session;root=dir;
 setTimeout(check,20000).unref?.();setInterval(check,5*60000).unref?.();
}
module.exports={start,check,clear,info:async()=>({size:await size(),limit:LIMIT,auto:auto()}),setAuto:v=>options.set('autoClearCache',!!v)};
