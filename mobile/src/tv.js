// Remote control support: arrow keys move between things on screen, OK selects.
const PICK='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),#embed-frame,video[controls],[tabindex="0"]';
const KEYS={37:'left',38:'up',39:'right',40:'down'};
const seen=e=>{const r=e.getBoundingClientRect();return r.width>1&&r.height>1&&getComputedStyle(e).visibility!=='hidden'};
const scope=()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();return d||document};
const video=()=>document.querySelector('.kplayer video,.mini video');
function move(dir){
 const from=document.activeElement,all=[...scope().querySelectorAll(PICK)].filter(seen);
 if(!from||from===document.body||!all.includes(from)){const g=document.querySelector('.guide [data-tour=next]');(g||all.find(e=>e.closest('#main,dialog,.kplayer,.gate'))||all[0])?.focus();return}
 const a=from.getBoundingClientRect(),side=dir==='left'||dir==='right',sign=dir==='right'||dir==='down'?1:-1;let best=null,low=Infinity;
 for(const e of all){
  if(e===from)continue;const b=e.getBoundingClientRect();
  const gap=side?(sign>0?b.left-a.right:a.left-b.right):(sign>0?b.top-a.bottom:a.top-b.bottom);
  const mid=side?sign*((b.left+b.right)-(a.left+a.right)):sign*((b.top+b.bottom)-(a.top+a.bottom));
  if(gap<-Math.min(side?b.width:b.height,side?a.width:a.height)*.5||mid<=2)continue;
  const off=side?Math.max(0,b.top-a.bottom,a.top-b.bottom):Math.max(0,b.left-a.right,a.left-b.right);
  const shift=side?Math.abs(b.top-a.top):Math.abs(b.left-a.left);
  const score=Math.max(0,gap)+off*(side?30:3)+shift*.25;
  if(score<low){low=score;best=e}
 }
 if(best){best.focus({preventScroll:true});best.scrollIntoView({block:'center',inline:'center'})}
}
export function remote(){
 document.documentElement.classList.add('tv');
 window.addEventListener('popstate',()=>setTimeout(()=>{if(document.activeElement?.tagName==='IFRAME')document.querySelector('#embed-frame')?.focus()},50));
 document.addEventListener('keydown',e=>{
  const k=e.keyCode,at=document.activeElement,v=video();
  if(v&&[415,19,413,10252,179].includes(k)){if(k===413)v.pause();else if(k===415)v.play();else if(k===19)v.pause();else v.paused?v.play():v.pause();return e.preventDefault()}
  if(v&&(k===417||k===412)){v.currentTime+=k===417?30:-30;return e.preventDefault()}
  if(at?.tagName==='VIDEO'){
   if(k===13){at.paused?at.play():at.pause();return e.preventDefault()}
   if(k===37||k===39){at.currentTime+=k===39?10:-10;return e.preventDefault()}
  }
  if(k===13&&at?.tagName==='INPUT'&&at.type==='checkbox'){at.click();return e.preventDefault()}
  // Keys pressed inside a player page never come back here, so the player is entered only with OK, in full screen. Back leaves it.
  if(k===13&&at?.id==='embed-frame'){document.querySelector('[data-action=embed-full]')?.click();return e.preventDefault()}
  const dir=KEYS[k];if(!dir)return;
  if(at?.matches('input:not([type=checkbox]),textarea')&&at.value&&(dir==='left'||dir==='right'))return;
  e.preventDefault();e.stopPropagation();move(dir);
 },true);
}
