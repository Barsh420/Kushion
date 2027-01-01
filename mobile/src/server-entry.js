// Runs Kushion's own server code inside the app and answers the page's /api/ calls with it.
import {Buffer} from 'buffer';
import {handlers} from './shims/http.js';
import {createHash} from './shims/crypto.js';
import '../../server.js';
const HOST='localhost:8420',JAR='kushion_cookies';
const jar=()=>{try{return JSON.parse(localStorage.getItem(JAR))||{}}catch{return {}}};
function keep(c){
 if(!c)return;const [pair,...rest]=String(c).split(';'),i=pair.indexOf('='),all=jar(),age=Number((/max-age=(\d+)/i.exec(rest.join(';'))||[])[1]);
 if(age)all[pair.slice(0,i)]=pair.slice(i+1);else delete all[pair.slice(0,i)];
 localStorage.setItem(JAR,JSON.stringify(all));
}
// Saved TMDB picture names are a hash of their address; note which is which.
const PICS='kushion_pictures',pics=(()=>{try{return JSON.parse(localStorage.getItem(PICS))||{}}catch{return {}}})();
window.kushionPicture=(size,p)=>{const name=size+'_'+createHash('sha1').update(p).digest('hex').slice(0,16)+p.slice(p.lastIndexOf('.'));pics[name]=size+p;try{localStorage.setItem(PICS,JSON.stringify(pics))}catch{}};
const local=s=>s.replace(/"\/images\//g,'"images/').replace(/"\/img\/(w\d+_[a-f0-9]{16}\.\w+)"/g,(m,f)=>pics[f]?'"https://image.tmdb.org/t/p/'+pics[f]+'"':'""');
function ask(url,o={}){
 return new Promise(ok=>{
  const head={host:HOST,cookie:Object.entries(jar()).map(([k,v])=>k+'='+v).join('; ')},on={};
  for(const [k,v] of Object.entries(o.headers||{}))head[k.toLowerCase()]=v;
  const req={url,method:o.method||'GET',headers:head,on(k,f){on[k]=f;if(k==='end')setTimeout(()=>{if(o.body)on.data?.(Buffer.from(o.body));on.end()})},destroy(){}};
  const out={};let status=200;
  const res={headersSent:false,setHeader(k,v){out[k]=v},writeHead(c,h){status=c;Object.assign(out,h);this.headersSent=true},end(d){
   keep(out['set-cookie']);ok(new Response(local(d==null?'':String(d)),{status,headers:{'content-type':out['content-type']||'application/json'}}))}};
  handlers[0](req,res);
 });
}
const real=window.fetch.bind(window);
window.fetch=(u,o)=>typeof u==='string'&&u.startsWith('/api/')?ask(u,o):real(u,o);
