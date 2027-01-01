import {state,esc,icon,el,$,$$} from './core.js';

let guide=null,step=0,key='';
function describe(){
 return [
  ['#shelf-movie .card a','Welcome to Kushion','Choose a film or show to open its player. Free films and your own videos play right here too.','play'],
  ['[data-action="search"]','Find your next watch','Scroll Home for more movies and shows. Press / to search by name or TMDB ID.','search'],
  ['nav a[href="#/free"]','Free films','Creative Commons and classic films from the Internet Archive, plus NASA and Prelinger videos. Press a poster to play.','play'],
  ['nav a[href="#/videos"]','Your own videos','Save a folder under My servers and Kushion finds the videos in it. Or add a video with its stream links.','folder'],
  ['nav a[href="#/list"]','Build your list','Press My List under the player, or the heart on a video, to save it to your profile. ‘?’ replays this tour.','bookmark']
 ];
}
function draw(){
 const steps=describe(), [target,title,text,ic]=steps[step];
 $$('.tour-hot').forEach(e=>e.classList.remove('tour-hot'));
 $(target)?.classList.add('tour-hot');
 guide.innerHTML=`<div class="guide-head"><span>${icon(ic)} Quick tour</span><small>${step+1} / ${steps.length}</small><button data-tour="skip" aria-label="Skip tour" title="Skip tour">${icon('close')}</button></div>
  <h2>${esc(title)}</h2><p>${esc(text)}</p>
  <div class="guide-foot"><button data-tour="${step?'back':'skip'}">${step?'Back':'Skip tour'}</button><div class="dots">${steps.map((_,i)=>`<i class="${i===step?'current':''}"></i>`).join('')}</div>
  <button class="btn red small" data-tour="next">${step===steps.length-1?'Done':'Next'}${icon(step===steps.length-1?'check':'right')}</button></div>`;
}
function guideKey(e){
 if($('dialog')||!guide)return;
 if(e.key==='Escape'){e.preventDefault();closeGuide(true)}
 else if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();advance(e.key==='ArrowLeft'?'back':'next')}
}
function advance(direction){
 if(direction==='skip'||direction==='next'&&step===describe().length-1){closeGuide(true);return}
 step=Math.max(0,step+(direction==='back'?-1:1));draw();
 $('[data-tour=next]',guide).focus({preventScroll:true});
}
export function closeGuide(remember=false){
 if(!guide)return;
 if(remember)localStorage.setItem(key,'done');
 guide.remove();guide=null;
 $$('.tour-hot').forEach(e=>e.classList.remove('tour-hot'));
 document.removeEventListener('keydown',guideKey);
}
export function tour(force){
 key='hr_walkthrough2_'+state.profile;
 if(!force&&localStorage.getItem(key)==='done')return;
 $$('.toast').forEach(t=>t.remove());
 window.scrollTo({top:0,behavior:'instant'});
 step=0;guide=el('<aside class="guide" aria-label="Quick tour" aria-live="polite"></aside>');
 document.body.appendChild(guide);draw();
 guide.onclick=e=>{const b=e.target.closest('[data-tour]');if(b)advance(b.dataset.tour)};
 document.addEventListener('keydown',guideKey);
 if(force)localStorage.removeItem(key+'_player');
}
export function playerGuide(player){
 const id='hr_walkthrough2_'+state.profile+'_player';
 if(localStorage.getItem(id))return;
 const help=el(`<aside class="first-player"><div><b>First time playing?</b><p>Kushion starts with the fastest server when a video has more than one, and switches if playback stalls. Pick a server under Servers to change it yourself.</p></div><button class="btn red small">Got it</button></aside>`);
 player.root.append(help);
 const hide=()=>{help.remove();localStorage.setItem(id,'1');player.root.removeEventListener('click',hide)};
 help.querySelector('button').onclick=hide;
 player.root.addEventListener('click',hide);
}
