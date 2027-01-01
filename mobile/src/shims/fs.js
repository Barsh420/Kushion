// The few file calls Kushion's server makes, kept in localStorage.
const P='kfs:',mem=new Map();
const missing=f=>Object.assign(Error('ENOENT: '+f),{code:'ENOENT'});
const read=f=>{if(mem.has(f))return mem.get(f);const v=localStorage.getItem(P+f);if(v===null)throw missing(f);return v};
export const existsSync=f=>{try{read(f);return true}catch{return false}};
export const readFileSync=f=>read(f);
export function writeFileSync(f,data){
 const s=typeof data==='string'?data:'1'; // pictures are linked from TMDB instead of stored
 if(/tmdb-cache/.test(f)&&s.length>1200000){mem.set(f,s);return}
 try{localStorage.setItem(P+f,s);mem.delete(f)}catch{mem.set(f,s)}
}
export const unlinkSync=f=>{mem.delete(f);localStorage.removeItem(P+f)};
export const copyFileSync=(a,b)=>writeFileSync(b,read(a));
export const renameSync=(a,b)=>{copyFileSync(a,b);unlinkSync(a)};
export const mkdirSync=()=>{};export const cpSync=()=>{};export const rmSync=()=>{};
export const promises={readFile:async f=>read(f)};
export default {existsSync,readFileSync,writeFileSync,unlinkSync,copyFileSync,renameSync,mkdirSync,cpSync,rmSync,promises};
