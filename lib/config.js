'use strict';
const path=require('node:path');
const {ROOT,readJSON,writeJSON}=require('./store');
const embeds=require('./embeds');
// KUSHION_* settings win; the older HOMEREEL_* names still work so existing shortcuts keep their settings.
const env=name=>process.env['KUSHION_'+name]??process.env['HOMEREEL_'+name];
const filename=env('CONFIG')||path.join(ROOT,'config.json');
const old=readJSON(filename,{});
const region=v=>/^[A-Z]{2}$/.test(String(v||'').toUpperCase())?String(v).toUpperCase():'';
const provider=v=>embeds.list().some(p=>p.id===v)?v:'';
// Settings from HomeReel (port, TMDB key, discovery switches) are read as they are.
// Old player settings are dropped the next time settings are saved.
let conf={port:Number(process.env.PORT||old.port)||8420,tmdbApiKey:old.tmdbApiKey||'',tmdbLanguage:'en-US',autoDiscover:old.autoDiscover!==false,providerSearch:old.providerSearch!==false,
  openBrowserOnStart:old.openBrowserOnStart!==false,region:region(old.region)||'NZ',mainProvider:provider(old.mainProvider)||'vsembed',partyProvider:provider(old.partyProvider)||'vsembed',dataDir:typeof old.dataDir==='string'?old.dataDir:'',cacheDir:typeof old.cacheDir==='string'?old.cacheDir:''};
if(!Number.isInteger(conf.port)||conf.port<1||conf.port>65535)throw Error('Check port in config.json');
function update(patch){
 const next={...conf};
 for(const option of ['autoDiscover','providerSearch'])if(typeof patch[option]==='boolean')next[option]=patch[option];
 for(const option of ['dataDir','cacheDir'])if(typeof patch[option]==='string')next[option]=patch[option].trim().slice(0,1000);
 if(typeof patch.tmdbApiKey==='string')next.tmdbApiKey=patch.tmdbApiKey.trim().slice(0,1000);
 if(patch.region!==undefined){if(!region(patch.region))throw Error('Use a two-letter country code, such as CA or NZ.');next.region=region(patch.region);}
 for(const option of ['mainProvider','partyProvider'])if(patch[option]!==undefined){if(!provider(patch[option]))throw Error('Choose a server from the list.');next[option]=patch[option];}
 writeJSON(filename,next);conf=next;
}
module.exports={get:()=>conf,update,env};
