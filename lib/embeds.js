'use strict';
// Provider bridge: constructs only HTTPS iframe URLs on the explicitly allowlisted hosts.
const providers=[
 {id:'vidy',name:'Vidy',host:'vidy.st',movie:(id)=>`/movie/${id}`,tv:(id,s,e)=>`/tv/${id}/${s}/${e}`,verified:true},
 {id:'vidup',name:'VidUp',host:'vidup.to',movie:(id)=>`/movie/${id}`,tv:(id,s,e)=>`/tv/${id}/${s}/${e}`,verified:false},
 {id:'vsembed',name:'VSEmbed',host:'vsembed.ru',movie:(id)=>`/embed/movie/${id}`,tv:(id,s,e)=>`/embed/tv/${id}/${s}/${e}`,verified:true},
 {id:'vidfast',name:'VidFast',host:'player.vidfast.vc',movie:(id)=>`/movie/${id}`,tv:(id,s,e)=>`/tv/${id}/${s}/${e}`,verified:true},
 {id:'vidcore',name:'VidCore',host:'vidcore.io',movie:(id)=>`/embed/movie/${id}`,tv:(id,s,e)=>`/embed/tv/${id}/${s}/${e}`,verified:true},
 {id:'vidnext',name:'VidNext',host:'vidnext.pro',movie:(id)=>`/movie/${id}`,tv:(id,s,e)=>`/tv/${id}/${s}/${e}`,verified:false},
 {id:'vidnest',name:'VidNest',host:'vidnest.fun',movie:(id)=>`/movie/${id}`,tv:(id,s,e)=>`/tv/${id}/${s}/${e}`,verified:true},
 {id:'vidrock',name:'VidRock',host:'vidrock.to',movie:(id)=>`/movie/${id}`,tv:(id,s,e)=>`/tv/${id}/${s}/${e}`,verified:true}
];
function list(){return providers.map(({id,name,verified})=>({id,name,verified}));}
async function scanMovie(tmdbId,timeoutMs=5500){
 if(!/^\d{1,10}$/.test(String(tmdbId)))throw Error('A numeric TMDB ID is required.');
 const checks=providers.map(async p=>{const c=new AbortController(),timer=setTimeout(()=>c.abort(),timeoutMs);try{const r=await fetch(`https://${p.host}${p.movie(tmdbId)}`,{method:'GET',headers:{Range:'bytes=0-0'},redirect:'follow',signal:c.signal});return (r.ok||r.status===206)?p.id:null;}catch{return null;}finally{clearTimeout(timer);}});
 const result=await Promise.race([...checks.map(x=>x.then(id=>id?{provider:id}:new Promise(()=>{}))),Promise.all(checks).then(()=>({provider:null}))]);
 return {...result,checked:providers.length};
}
function url(id,kind,tmdbId,season=1,episode=1){
 const p=providers.find(x=>x.id===id);if(!p)throw Error('Unknown streaming provider.');
 if(!/^\d{1,10}$/.test(String(tmdbId)))throw Error('A numeric TMDB ID is required.');
 if(kind==='tv'&&(!Number.isInteger(+season)||+season<0||+season>99||!Number.isInteger(+episode)||+episode<1||+episode>999))throw Error('Choose a valid season and episode.');
 return `https://${p.host}${kind==='tv'?p.tv(tmdbId,+season,+episode):p.movie(tmdbId)}`;
}
module.exports={list,url,scanMovie};
