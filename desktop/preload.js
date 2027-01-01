'use strict';
// Small bridge for Kushion's own page. Embedded players never receive it.
const {contextBridge,ipcRenderer}=require('electron');
if(process.isMainFrame){
 contextBridge.exposeInMainWorld('kushionDesktop',{
  eventSound:name=>ipcRenderer.invoke('event-sound',String(name)),
  blockers:list=>ipcRenderer.invoke('blockers',list),
  onBlockers:fn=>{ipcRenderer.on('blockers-changed',(e,info)=>fn(info))},
  tray:on=>ipcRenderer.invoke('tray',on),
  mediaPlaying:()=>ipcRenderer.invoke('media-playing'),
  cache:(what,value)=>ipcRenderer.invoke('cache',what,value)
 });
 window.addEventListener('click',e=>{
  const a=e.target instanceof Element&&e.target.closest('a[target="_blank"][href]');
  if(!a||!e.isTrusted||!/^https?:$/.test(a.protocol))return;
  e.preventDefault();ipcRenderer.send('open-link',a.href);
 },true);
}
