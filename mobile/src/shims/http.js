// Instead of opening a port, hand the request handler to the page (see server-entry.js).
export const handlers=[];
export const createServer=fn=>{handlers.push(fn);return {on(){return this},listen(p,h,cb){setTimeout(()=>cb&&cb());return this},address:()=>({port:0})}};
export default {createServer};
