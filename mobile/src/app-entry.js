// server.js has already loaded platform.js. Loading it here too would make a second copy that steals its replies.
const platform=window.kushionPlatform;
import {remote} from './tv.js';
if(platform==='webos'||window.kushionTV)remote();
if(!CSS.supports('aspect-ratio','1/1'))document.documentElement.classList.add('no-ratio');
{const t=document.createElement('div');t.style.cssText='display:flex;flex-direction:column;gap:1px;position:absolute;visibility:hidden';t.append(document.createElement('i'),document.createElement('i'));document.body.append(t);if(t.scrollHeight!==1)document.documentElement.classList.add('no-gap');t.remove()}
import('../../public/js/app.js');
