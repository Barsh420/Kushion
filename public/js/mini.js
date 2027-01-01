// Mini player: keeps a video playing in the corner while you browse.
// It uses moveBefore(), which moves a player without reloading it. Without that (older browsers), there is no mini player.
import {$,el,esc,icon} from './core.js';
export const canDock=typeof Element.prototype.moveBefore==='function';
let box=null,now=null;
export const docked=()=>now;
export function dock(item){
 if(!canDock||!item.media?.isConnected)return false;
 undock();
 box=el(`<section class="mini" aria-label="Mini player"><div class="mini-view"></div><div class="mini-bar"><b>${esc(item.title)}</b>
  <button class="tool" data-mini="open" title="Back to the full player" aria-label="Back to the full player">${icon('expand')}</button>
  <button class="tool" data-mini="close" title="Stop and close" aria-label="Stop and close the mini player">${icon('close')}</button></div></section>`);
 document.body.append(box);
 try{$('.mini-view',box).moveBefore(item.media,null)}catch{box.remove();box=null;return false}
 now=item;
 box.onclick=e=>{const b=e.target.closest('[data-mini]')?.dataset.mini;if(b==='open')location.hash=item.hash;if(b==='close')closeMini()};
 return true;
}
function undock(){if(now)closeMini()}
// Hand the still-playing video back to a full page.
export function takeBack(parent,before=null){
 const item=now;if(!item)return null;
 parent.moveBefore(item.media,before);now=null;box?.remove();box=null;return item;
}
export function closeMini(){
 const item=now;now=null;
 item?.onClose?.();box?.remove();box=null;
}
