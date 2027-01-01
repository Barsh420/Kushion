import {scrypt} from '@noble/hashes/scrypt.js';
import {sha1} from '@noble/hashes/legacy.js';
import {Buffer} from 'buffer';
const bytes=v=>typeof v==='string'?new TextEncoder().encode(v):v;
export const randomBytes=n=>Buffer.from(crypto.getRandomValues(new Uint8Array(n)));
export const createHash=()=>{const parts=[];return {update(v){parts.push(Buffer.from(bytes(v)));return this},digest:f=>{const b=Buffer.from(sha1(new Uint8Array(Buffer.concat(parts))));return f?b.toString(f):b}}};
export const scryptSync=(pw,salt,len)=>Buffer.from(scrypt(bytes(pw),bytes(salt),{N:16384,r:8,p:1,dkLen:len}));
export const timingSafeEqual=(a,b)=>{let d=a.length^b.length;for(let i=0;i<a.length;i++)d|=a[i]^b[i];return d===0};
export default {randomBytes,createHash,scryptSync,timingSafeEqual};
