'use strict';
const crypto=require('node:crypto');
const {JsonDoc}=require('./store');
const config=require('./config'), records=require('./records');
const users=require('./users');
const originals=require('../catalog.json');
const saved=new JsonDoc('added-videos.json',{list:[]});
// Only opened catalogue titles are saved. Browsing a feed never imports the entire feed.
const opened=new JsonDoc('web-discoveries.json',{});
const builtins=originals.map(v=>({...v,id:'c'+(v.section==='tv'?'s':'m')+v.tmdbId,web:true,starter:true}));
function titles(pid){
 const custom=saved.data.list.filter(v=>v.web===true&&(!v.onlyMe||v.owner===pid));
 const seen=new Set(custom.map(v=>v.section+v.tmdbId));
 const available=[...custom,...builtins.filter(v=>!seen.has(v.section+v.tmdbId))];
 const index=new Set(available.map(v=>v.section+v.tmdbId));
 return [...available,...Object.values(opened.data[pid]||{}).filter(v=>!index.has(v.section+v.tmdbId))];
}
async function activate(id,pid){
 const provider=require('./discover');
 const [kind,num]=provider.parseId(id),section=kind==='movie'?'movies':'tv';
 const old=titles(pid).find(t=>t.tmdbId===num&&t.section===section);
 if(old&&(!old.discovered||Date.now()-old.refreshed<4*3600000))return {id:old.id};
 let data;
 try{data=await provider.details(id)}catch(e){if(old)return {id:old.id};throw e}
 const group=opened.data[pid]??={};
 group[id]=data;opened.flush();return {id};
}
function modify(id,body,pid,remove=false){
 const v=id?saved.data.list.find(v=>v.web===true&&v.id===id):null;
 if(id&&(!v||v.owner&&v.owner!==pid))throw Error('This title belongs to another profile.');
 if(remove){saved.data.list=saved.data.list.filter(row=>row!==v);saved.flush();return {ok:true};}
 if(body.web!==true)throw Error('A TMDB title is required.');
 const clean=records.cleanRecord(body);
 if(v&&(clean.section!==v.section||clean.tmdbId!==v.tmdbId))throw Error('Add a new title to change the TMDB ID.');
 if(!v){
   const match=titles(pid).find(t=>t.tmdbId===clean.tmdbId&&t.section===clean.section&&
     (!t.starter||clean.ranges.every(r=>t.ranges.some(old=>old.season===r.season&&old.first<=r.first&&old.last>=r.last))));
   if(match)return {id:match.id,existing:true};
 }
 const base=builtins.find(t=>t.tmdbId===clean.tmdbId&&t.section===clean.section);
 if(!v&&base&&clean.section==='tv'){
   for(const old of base.ranges){
     const row=clean.ranges.find(r=>r.season===old.season);
     if(!row)clean.ranges.push({...old});
     else {row.first=Math.min(row.first,old.first);row.last=Math.max(row.last,old.last);}
   }
   clean.ranges=records.cleanRecord(clean).ranges;
   if(!body.title)clean.title=base.title;
   clean.baseKey=base.id;clean.overview ||= base.overview;clean.year ||= base.year;
 }
 const row=v||{id:'a'+crypto.randomBytes(8).toString('hex'),owner:pid,added:Date.now()};
 Object.assign(row,clean);
 if(!v)saved.data.list.unshift(row);
 saved.flush();return {id:row.id};
}
function parts(t){
 const episodes=[];
 if(t.section==='tv')for(const {season,first,last} of t.ranges)for(let n=first;n<=last;n++)
  episodes.push({id:t.id+'_s'+season+'e'+n,season,episode:n,label:'S'+season+' E'+n,title:'Episode '+n});
 return episodes;
}
function resolve(id,pid){
 if(typeof id!=='string'||!/^[a-zA-Z0-9-]+(?:_s\d+e\d+)?$/.test(id))return;
 const item=titles(pid).find(t=>t.id===id.split('_')[0]);
 if(!item)return;
 const episodes=parts(item),idx=episodes.findIndex(e=>e.id===id);
 if(id!==item.id&&idx<0)return;
 return {item,episodes,episode:episodes[idx],next:idx>=0?episodes[idx+1]:undefined};
}
// Extended starter series reuse the same bookmarks, even after reverting to the bundled seasons.
function key(item,id){return item.baseKey?item.baseKey+id.slice(item.id.length):id;}
function library(pid){
 const items=titles(pid),ids=new Set(items.map(t=>t.id));
 const progress=Object.fromEntries(Object.entries(users.getProgress(pid)).filter(([id])=>ids.has(id.split('_')[0])));
 const aliases=new Map(items.filter(t=>t.baseKey).map(t=>[t.baseKey,t.id]));
 const myList=users.getList(pid).map(id=>aliases.get(id)||id).filter(id=>ids.has(id));
 for(const [id,pr] of Object.entries(users.getProgress(pid))){
   const base=id.split('_')[0];
   if(aliases.has(base))progress[aliases.get(base)+id.slice(base.length)]=pr;
 }
 const cards=items.map(({servers,owner,...t})=>{
   const base=!t.starter&&builtins.find(b=>t.section===b.section&&t.tmdbId===b.tmdbId);
   return {...(base?{backdrop:base.backdrop,genres:base.genres,artwork:base.poster}:{}),...t,editable:!t.starter&&!t.discovered&&(!owner||owner===pid)};
 });
 const cfg=config.get();
 return {items:cards,progress,autoDiscover:cfg.autoDiscover,providerSearch:cfg.providerSearch,region:cfg.region,mainProvider:cfg.mainProvider,partyProvider:cfg.partyProvider,myList,tmdb:!!cfg.tmdbApiKey};
}
module.exports={activate,modify,library,resolve,key};

