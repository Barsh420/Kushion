// LG TVs run browsers that are several years old.
const def=(o,k,v)=>{if(!o[k])Object.defineProperty(o,k,{value:v,configurable:true,writable:true})};
if(typeof globalThis==='undefined')window.globalThis=window;
def(Element.prototype,'replaceChildren',function(...n){while(this.firstChild)this.firstChild.remove();this.append(...n)});
def(Array.prototype,'at',function(i){return this[i<0?this.length+i:i]});
def(Array.prototype,'flat',function(){return [].concat(...this)});
def(Array.prototype,'flatMap',function(f,t){return [].concat(...this.map(f,t))});
def(Object,'fromEntries',it=>{const o={};for(const [k,v] of it)o[k]=v;return o});
def(String.prototype,'replaceAll',function(a,b){return this.split(a).join(b)});
def(String.prototype,'matchAll',function*(re){const r=new RegExp(re.source,re.flags);let m;while((m=r.exec(this))){yield m;if(m[0]==='')r.lastIndex++}});
def(Promise,'allSettled',list=>Promise.all([...list].map(p=>Promise.resolve(p).then(value=>({status:'fulfilled',value}),reason=>({status:'rejected',reason})))));
def(AbortSignal,'timeout',ms=>{const c=new AbortController();setTimeout(()=>c.abort(),ms);return c.signal});
