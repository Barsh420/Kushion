import {state,api,esc,$,$$,icon,modal,toast,el} from './core.js';

function rangeHTML(r) {
  return `<div class="web-range">
    <label>Season<input class="input" required type="number" min="0" max="9999" value="${esc(r.season)}"></label>
    <label>First episode<input class="input" required type="number" min="1" max="9999" value="${esc(r.first)}"></label>
    <label>Last episode<input class="input" required type="number" min="1" max="9999" value="${esc(r.last)}"></label>
    <button type="button" data-drop aria-label="Remove season">${icon('trash')}</button></div>`;
}

export function webDialog(v,done,seed={}) {
  const key=state.library?.tmdb, tv=(v||seed).section==='tv';
  const initial=v||seed;
  modal(`<form id="web-add">
    <div class="web-kicker">${icon('globe')} TMDB catalogue</div>
    <h2>${v?'Edit title':'Add a title'}</h2>
    <div class="web-pair">
      <label class="field"><span>Type</span><select class="input" id="web-kind" ${v?'disabled':''}><option value="movies">Movie</option><option value="tv" ${tv?'selected':''}>TV show</option></select></label>
      <label class="field"><span>TMDB ID or link</span><input id="web-id" class="input" placeholder="${tv?'127529':'156022'}" required autocomplete="off" value="${esc(initial.tmdbId||'')}" ${v?'readonly':''}></label>
    </div>
    <label class="field"><span>Title ${key?'':'(optional)'}</span><input class="input" id="web-title" maxlength="150" placeholder="${key?'Search by title or enter an ID':'Name for your library'}" value="${esc(initial.title||'')}"></label>
    ${key?`<button class="btn small" id="web-find" type="button">${icon('search')} ${v?'Update details':'Find on TMDB'}</button><div id="web-results"></div>`:
       `<p class="web-help">Use the number from a <a target="_blank" rel="noopener noreferrer" href="https://www.themoviedb.org/">TMDB title page ${icon('ext')}</a>. A key is only needed for automatic details.</p>`}
    ${!v&&!key?`<button type="button" id="web-example" class="btn small ghost">${icon('tv')} Fill example · Bloodhounds</button>`:''}
    <section id="web-episodes" ${tv?'':'hidden'}><div class="web-line"><strong>Episodes</strong><button class="btn ghost small" type="button" id="web-more">+ Season</button></div><div id="web-ranges"></div><small class="muted">Use the same first and last number for one episode. Season 0 is for specials.</small></section>
    <details class="web-details" ${v?'open':''}><summary>Artwork &amp; description</summary>
      <div class="web-pair"><label class="field"><span>Year</span><input type="number" min="1881" max="2099" class="input" id="web-year" value="${esc(initial.year||'')}"></label>
      <label class="field"><span>Poster URL</span><input class="input" type="url" id="web-poster" value="${esc(initial.poster||'')}"></label></div>
      <label class="field"><span>Description</span><textarea class="input" id="web-plot" maxlength="2500">${esc(initial.overview||'')}</textarea></label>
    </details>
    <label class="switch"><input type="checkbox" id="web-private" ${v?.onlyMe?'checked':''}><i></i> Only show on my profile</label>
    <p class="web-help">Catalogue titles open in the provider player. To play your own copy, add it under My videos.</p>
    <div role="status" id="web-note" aria-live="polite"></div>
    <div class="foot"><button class="btn ghost" data-close type="button">Cancel</button><button class="btn red" type="submit" id="web-save">${icon('check')} ${v?'Save changes':'Add title'}</button></div></form>`,(root,close)=>{
      const f=s=>$(s,root), id=f('#web-id'), kind=f('#web-kind'), title=f('#web-title'), note=f('#web-note'), ranges=f('#web-ranges');
      const section=f('#web-episodes'), find=f('#web-find'), save=f('#web-save'), results=f('#web-results');
      function setKind(){
        section.hidden=kind.value!=='tv';
        id.placeholder=section.hidden?'156022':'127529';
        $$('input',section).forEach(i=>i.disabled=section.hidden);
      }
      function setRanges(rows){
        ranges.innerHTML=(rows?.length?rows:[{season:1,first:1,last:1}]).map(rangeHTML).join('');
        setKind();
      }
      setRanges(initial.ranges);
      let seq=0;
      function clearSearch(){seq++;if(results)results.replaceChildren();note.textContent='';save.disabled=false;if(find)find.disabled=false;}
      kind.onchange=()=>{clearSearch();setKind();};
      title.oninput=clearSearch;
      if(!v)id.oninput=()=>{
        clearSearch();
        const input=id.value.trim();
        if(!/^https?:/i.test(input))return;
        try{
          const u=new URL(input);
          const a=u.pathname.match(/^\/(?:embed\/)?(movie|tv)\/(\d+)(?:-[^/]*)?(?:\/(?:season\/)?(\d+)(?:\/(?:episode\/)?(\d+))?)?\/?$/);
          if(!a)return;
          if(!/(^|\.)themoviedb\.org$/i.test(u.hostname))return;
          id.value=a[2];kind.value=a[1]==='movie'?'movies':'tv';
          if(a[3])setRanges([{season:a[3],first:a[4]||1,last:a[4]||1}]);
          setKind();
        }catch{}
      };
      if(f('#web-example'))f('#web-example').onclick=()=>{
        kind.value='tv';id.value='127529';title.value='Bloodhounds';f('#web-year').value='2023';
        setRanges([{season:1,first:1,last:8},{season:2,first:1,last:7}]);
      };
      f('#web-more').onclick=()=>{
        const n=Math.max(0,...$$('.web-range',ranges).map(row=>+$('input',row).value))+1;
        ranges.append(el(rangeHTML({season:n,first:1,last:1})));
        $('input',ranges.lastElementChild).focus();
      };
      ranges.onclick=e=>{
        if(!e.target.closest('[data-drop]'))return;
        if(ranges.children.length===1){note.textContent='Keep at least one season.';return;}
        e.target.closest('.web-range').remove();note.textContent='';
      };
      const valid=()=>/^[1-9]\d{0,9}$/.test(id.value.trim());
      if(find){
        const lookup=async (chosen)=>{
          clearSearch(); const token=seq;
          const media=kind.value==='tv'?'tv':'movie';
          if(chosen)id.value=chosen;
          if(!id.value.trim()&&!title.value.trim()){note.textContent='Enter a title or a TMDB ID.';return;}
          if(id.value.trim()&&!valid()){note.textContent='Check the TMDB ID.';return;}
          save.disabled=find.disabled=true;note.textContent='Looking up details…';
          try{
            if(valid()){
              const d=await api('/api/catalog/details?kind='+media+'&id='+id.value.trim());
              if(token!==seq||!root.isConnected)return;
              title.value=d.title||title.value;
              f('#web-year').value=d.year||'';f('#web-plot').value=(d.overview||'').slice(0,2500);
              if(media==='tv'&&d.ranges.length)setRanges(d.ranges);
              results.innerHTML=`<div class="web-match">${d.poster?`<img alt="" src="${esc(d.poster)}">`:icon('film')} <strong>${esc(d.title)} · ${esc(d.year||media)}</strong></div>`;
              note.textContent='Details loaded. Review before saving.';
            }else{
              const rows=await api('/api/catalog/search?kind='+media+'&q='+encodeURIComponent(title.value.trim()));
              if(token!==seq||!root.isConnected)return;
              results.innerHTML=rows.map(r=>`<button class="web-match" type="button" data-choice="${esc(r.tmdbId)}">${r.poster?`<img alt="" src="${esc(r.poster)}">`:icon('film')} <span>${esc(r.title)} <small>${esc(r.year||'')}</small></span></button>`).join('');
              $$('[data-choice]',results).forEach(b=>b.onclick=()=>lookup(b.dataset.choice));
              note.textContent=rows.length?'Select the matching title.':'No results found. Try an ID instead.';
            }
          }catch(e){if(token===seq)note.textContent=e.message;}
          finally{if(token===seq)save.disabled=find.disabled=false;}
        };
        find.onclick=()=>lookup();
        title.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();lookup();}};
        if(seed.title&&!v)lookup();
      }
      f('#web-add').onsubmit=async e=>{
        e.preventDefault();
        if(!valid()){note.textContent='Enter a positive numeric TMDB ID.';id.focus();return;}
        const rows=$$('.web-range',ranges).map(row=>{
          const [season,first,last]=$$('input',row).map(i=>i.value);
          return {season,first,last};
        });
        const body={web:true,section:kind.value,tmdbId:id.value.trim(),ranges:rows,title:title.value,
          year:f('#web-year').value,poster:f('#web-poster').value,overview:f('#web-plot').value,onlyMe:f('#web-private').checked};
        save.disabled=true;
        try{
          const r=await api('/api/videos'+(v?'/'+v.id:''),{body});
          close();state.library=null;state.me=null;
          toast(v?'Changes saved':r.existing?'Already in your collection':'Title ready');done?.(v?v.id:r.id);
        }catch(err){note.textContent=err.message;save.disabled=false;}
      };
    });
}