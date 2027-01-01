import {state,api,esc,$,$$,icon} from './core.js';
const key=t=>t.section+'/'+t.tmdbId;
const remoteId=t=>(t.section==='tv'?'ds':'dm')+t.tmdbId;
const ext=(url,title)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(title)} ${icon('ext')}</a>`;
let watch,trigger;
export function cleanupFeed(){
 watch?.disconnect();clearTimeout(trigger);
}
export function loadFeed(node,kind,makeCard,makeRow,shelves=false){
 cleanupFeed();
 if(!node)return;
 const existing=state.library.items.filter(t=>kind==='all'||t.section===(kind==='tv'?'tv':'movies'));
 const lines=kind==='all'?['movie','tv']:[kind];
 const byTitle=new Map(existing.map(t=>[key(t),t]));
 const seen=new Set(existing.map(key));
 const upcoming=new Map(lines.map(k=>[k,1]));
 let busy=false;
 node.innerHTML=`<div class="rowhead catalog-head"><h2>${shelves?'All movies & TV shows':'More to discover'}</h2><small data-total></small></div>
  <div class="grid" data-feed></div><div class="load-online"><span role="status"></span><button class="btn small" data-more>Load more</button></div>`;
 const grid=$('[data-feed]',node),more=$('[data-more]',node),status=$('[role=status]',node),total=$('[data-total]',node);
 if(shelves)grid.innerHTML=existing.map(t=>makeCard(t)).join('');
 const count=()=>total.textContent=seen.size+' titles';
 count();
 let observer;
 async function page(){
  if(busy||!node.isConnected)return;
  busy=true;observer?.disconnect();more.disabled=true;
  status.textContent='Checking for titles…';const problems=[];
  const jobs=[...upcoming];
  const replies=await Promise.allSettled(jobs.map(([k,n])=>api('/api/discover?kind='+k+'&page='+n)));
  if(!node.isConnected)return;
  const buckets=[];
  replies.forEach((result,i)=>{
    const [k,n]=jobs[i];
    if(result.status==='rejected'){problems.push(k==='movie'?'Movies':'TV');return;}
    const data=result.value,add=[];
    for(const t of data.items){
      if(seen.has(key(t)))continue;
      seen.add(key(t));add.push(t);
    }
    if(shelves&&n===1&&data.items.length){
      const section=k==='tv'?'tv':'movies',el=$('#shelf-'+k);
      const list=data.items.map(t=>byTitle.get(key(t))||t);
      if(el&&!el.contains(document.activeElement)&&!el.querySelector('.strip')?.scrollLeft)
        el.innerHTML=makeRow(k==='tv'?'Popular TV shows':'Popular movies',list,section);
    }
    if(data.more&&(n===1||add.length))upcoming.set(k,n+1);else upcoming.delete(k);
    buckets.push(add);
  });
  const mixed=[];
  while(buckets.some(b=>b.length))for(const b of buckets)if(b.length)mixed.push(b.shift());
  grid.insertAdjacentHTML('beforeend',mixed.map(t=>makeCard(t)).join(''));
  count();busy=false;more.disabled=false;
  more.hidden=!upcoming.size;
  status.textContent=problems.length?problems.join(' and ')+' could not refresh. Your saved titles are still available.':upcoming.size?'':'You’ve reached the end of this feed. Search for a specific title to find more.';
  more.textContent=problems.length?'Try again':'Load more';
  if(!problems.length&&upcoming.size&&mixed.length&&observer)observer.observe(more);
 }
 more.onclick=()=>page();
 if('IntersectionObserver' in window){
  observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))page()},{rootMargin:'0px 0px 520px 0px'});
  watch=observer;
 }
 if(state.library.autoDiscover)page();
 else{
  status.textContent='Automatic discovery is off.';more.textContent='Discover titles';
  observer?.disconnect();observer=null;
 }
}
export function remoteSearch(node,query,kind,local,makeCard,region='NZ'){
 cleanupFeed();if(!node||!query)return;
 const q=query.trim().slice(0,120);
 const saved=new Map(state.library.items.map(t=>[key(t),t]));
 const shown=new Set(local.map(key));
 const link=q.match(/^https?:\/\/(?:www\.)?themoviedb\.org\/(movie|tv)\/(\d+)/i);
 const num=link?.[2]||(/^[1-9]\d{0,9}$/.test(q)?q:'');
 const direct=num?[...(link?[link[1]]:kind==='all'?['movie','tv']:[kind])].map(k=>({id:(k==='movie'?'dm':'ds')+num,section:k==='movie'?'movies':'tv',tmdbId:+num,title:(k==='movie'?'Movie':'TV show')+' #'+num})).filter(t=>!shown.has(key(t))):[];
 if(num){node.innerHTML=direct.length?`<div class="rowhead"><h2>Look up TMDB ID</h2></div><div class="grid">${direct.map(t=>makeCard(t)).join('')}</div>`:'';return}
 if(q.length<2){node.textContent='Enter at least two letters to search online.';return}
 node.innerHTML=`<div class="rowhead catalog-head"><h2>Online results</h2></div><div class="grid" data-hits></div>
 <div class="load-online"><span role="status">Searching…</span><button class="btn small" data-more hidden>More results</button></div>
 <div class="partners"></div>`;
 const grid=$('[data-hits]',node),more=$('[data-more]',node),status=$('[role=status]',node),partners=$('.partners',node);
 let n=1;
 async function request(){
  if(!grid.isConnected)return;
  more.disabled=true;status.textContent='Searching…';
  try{
   const data=await api('/api/bridge?'+new URLSearchParams({q,kind,page:n}));
   if(!grid.isConnected)return;
   const results=[];
   for(const t of data.items){
     if(!shown.has(key(t))){shown.add(key(t));results.push(saved.get(key(t))||t)}
   }
   grid.insertAdjacentHTML('beforeend',results.map(t=>makeCard(t)).join(''));
   more.hidden=!data.more||(!results.length&&n>1);
   status.textContent=data.missing.length?'Unavailable right now · '+data.missing.join(', '):grid.children.length?'':'No more matches on TMDB.';
   if(n===1&&state.library.providerSearch){
    const links=data.partners.map(t=>ext(t.url,t.provider+' · '+t.title+(t.year?' ('+t.year+')':'')));
    links.push(ext('https://tv.apple.com/'+region.toLowerCase()+'/search?term='+encodeURIComponent(q),'Search Apple TV '+region));
    partners.innerHTML=`<h2>Other providers</h2><p>Cinemeta matches open on IMDb. TVmaze links open show details.</p><div class="source-links">${links.join('')}</div>`;
   }
   if(data.missing.includes('TMDB')){more.hidden=false;more.textContent='Retry'}else{n++;more.textContent='More results'}
  }catch{
   if(grid.isConnected){status.textContent='Online search is unavailable.';more.hidden=false;more.textContent='Retry'}
  }finally{more.disabled=false}
 }
 more.onclick=request;trigger=setTimeout(request,420);
}
