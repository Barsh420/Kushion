'use strict';
// Small settings file for things that belong to the Windows app rather than to a Kushion profile.
const fs=require('node:fs');
let file='',data={};
module.exports={
 open(f){file=f;try{data=JSON.parse(fs.readFileSync(f,'utf8'))||{}}catch{data={}}},
 get:(k,fallback)=>data[k]===undefined?fallback:data[k],
 set(k,v){data[k]=v;try{fs.writeFileSync(file,JSON.stringify(data,null,1))}catch{}}
};
