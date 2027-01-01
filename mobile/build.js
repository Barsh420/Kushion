'use strict';
// Builds the Android APK and the LG webOS IPK into mobile/output.
// Needs: npm install (in this folder). For the APK also the Android build tools and a JDK:
//   Ubuntu/Debian: apt install aapt apksigner dalvik-exchange zipalign libandroid-23-java openjdk-17-jdk-headless
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process'),{createRequire}=require('node:module');
const here=__dirname,root=path.resolve(here,'..'),need=createRequire(process.env.KUSHION_MODULES?path.join(process.env.KUSHION_MODULES,'x.js'):path.join(here,'x.js'));
const esbuild=need('esbuild'),{version}=require('../package.json'),build=path.join(here,'build'),out=path.join(here,'output');
const code=version.split('.').reduce((n,v)=>n*100+Number(v),0);
const run=(c,a,o={})=>{const r=spawnSync(c,a,{stdio:['ignore','pipe','pipe'],encoding:'utf8',...o});if(r.error)throw r.error;if(r.status)throw Error(c+' failed:\n'+r.stdout+r.stderr);return r.stdout};
const shim=n=>path.join(here,'src','shims',n+'.js');
// Older LG TVs do not know clamp(), min(), max() or dvh. The TV layout is always 1280x720, so work them out here.
function tvCss(css){
 const px=v=>{const m=/^(-?[\d.]+)(px|vw|vh)$/.exec(v.trim());return m?m[1]*({px:1,vw:12.8,vh:7.2})[m[2]]:null},parts=a=>{const o=[];let d=0,c='';for(const ch of a){if(ch==='(')d++;if(ch===')')d--;if(ch===','&&!d){o.push(c);c=''}else c+=ch}o.push(c);return o};
 const swap=(name,fn)=>{let i=0;const re=new RegExp('(^|[^a-z-])'+name+'\\(');for(;;){const m=re.exec(css.slice(i));if(!m)return;const st=i+m.index+m[1].length,a=st+name.length+1;let d=1,e=a;while(d){if(css[e]==='(')d++;if(css[e]===')')d--;e++}const r=fn(parts(css.slice(a,e-1)).map(x=>x.trim()));css=css.slice(0,st)+r+css.slice(e);i=st+r.length}};
 swap('clamp',([a,b,c])=>Math.round(Math.min(Math.max(px(b),px(a)),px(c))*10)/10+'px');
 swap('min',a=>{const fixed=a.find(x=>px(x)!==null&&px(x)<1280);return fixed||a.find(x=>px(x)===null)});
 swap('max',a=>a.find(x=>px(x)!==null)||a[0]);
 return css.replace(/(\d)dvh/g,'$1vh').replace(/(margin|padding)-inline:([^;}\s]+)/g,'$1-left:$2;$1-right:$2').replace(/([^-\w])inset:([^;}]+)/g,(m,b,v)=>{const [t,r=t,o=t,l=r]=v.trim().split(/\s+/);return b+'top:'+t+';right:'+r+';bottom:'+o+';left:'+l});
}
async function web(dir,target){
 fs.mkdirSync(dir,{recursive:true});
 const mods={fs:shim('fs'),'node:fs':shim('fs'),crypto:shim('crypto'),'node:crypto':shim('crypto'),'node:http':shim('http'),'node:os':shim('none'),'node:child_process':shim('none'),path:need.resolve('path-browserify'),'node:path':need.resolve('path-browserify')};
 const base={bundle:true,format:'iife',target,minify:true,legalComments:'eof',logLevel:'error',nodePaths:[path.dirname(path.dirname(need.resolve('esbuild/package.json')))]};
 await esbuild.build({...base,entryPoints:[path.join(here,'src','server-entry.js')],outfile:path.join(dir,'server.js'),define:{__dirname:'"/app/lib"',global:'globalThis'},
  plugins:[{name:'node-parts',setup(b){b.onResolve({filter:/^(node:)?(fs|crypto|http|os|child_process|path)$/},a=>({path:mods[a.path]}));
   // Only Kushion's own server files get Node's globals.
   b.onLoad({filter:/\.js$/},a=>{if(a.path.startsWith(here)||a.path.includes('node_modules'))return;return {contents:`const {Buffer,process,fetch}=require(${JSON.stringify(shim('globals'))});`+fs.readFileSync(a.path,'utf8'),loader:'js'}})}}]});
 await esbuild.build({...base,entryPoints:[path.join(here,'src','app-entry.js')],outfile:path.join(dir,'app.js')});
 const css=(fs.readFileSync(path.join(root,'public','style.css'),'utf8')+fs.readFileSync(path.join(here,'src','device.css'),'utf8')).replace(/url\((['"]?)\//g,'url($1');
 fs.writeFileSync(path.join(dir,'style.css'),(await esbuild.transform(target[0]==='chrome68'?tvCss(css):css,{loader:'css',target,minify:true,logLevel:'error'})).code);
 fs.chmodSync(dir,0o755);
 for(const d of ['images','fonts'])fs.cpSync(path.join(root,'public',d),path.join(dir,d),{recursive:true});
 fs.copyFileSync(path.join(root,'public','icon.svg'),path.join(dir,'icon.svg'));
 fs.writeFileSync(path.join(dir,'index.html'),`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#1a0b2e"><meta name="referrer" content="no-referrer"><title>Kushion</title>
<link rel="icon" href="icon.svg"><link rel="stylesheet" href="style.css"><script>window.kushionToken="__TOKEN__";window.kushionTV="__TV__"==="true";</script></head>
<body><div class="haze" aria-hidden="true"><i></i><i></i><i></i></div><div id="app"><div class="center-load"><div class="spinner"></div></div></div><script src="server.js"></script><script src="app.js"></script></body></html>
`);
 open(dir);
}
// The TV runs the app as another user, so every file must be readable by all.
function open(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);fs.chmodSync(p,e.isDirectory()?0o755:0o644);if(e.isDirectory())open(p)}}
// Whole-site rules (||example.com^) from the same lists the Windows app uses, minus the sites those lists say to allow.
function hosts(dir){
 const L=path.join(root,'desktop','adblock','lists'),sets={builtin:['easylist','easyprivacy'],ubo:['ubo-filters','ubo-badware','ubo-privacy','ubo-quick-fixes','easylist','easyprivacy'],adguard:['adguard-base']};
 fs.mkdirSync(dir,{recursive:true});
 for(const [id,files] of Object.entries(sets)){
  const on=new Set(),off=new Set();
  for(const f of [...files,...(id==='ubo'?['ubo-unbreak']:[])])for(const line of fs.readFileSync(path.join(L,f+'.txt'),'utf8').split(/\r?\n/)){
   const m=/^(@@)?\|\|([a-z0-9.-]+\.[a-z]{2,})\^(\$(third-party|3p|all|document|doc|important|,)*)?$/.exec(line);if(m)(m[1]?off:on).add(m[2]);
  }
  for(const h of off)on.delete(h);
  fs.writeFileSync(path.join(dir,id+'.txt'),[...on].sort().join('\n'));console.log(id,on.size,'ad sites');
 }
}
async function android(){
 const A=path.join(here,'android'),B=path.join(build,'android'),jar='/usr/lib/android-sdk/platforms/android-23/android.jar';
 await web(path.join(B,'assets','www'),['chrome90']);hosts(path.join(B,'assets','hosts'));
 const cls=path.join(B,'classes');fs.mkdirSync(cls,{recursive:true});
 const src=[];(function w(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);e.isDirectory()?w(p):src.push(p)}})(path.join(A,'src'));
 run(fs.existsSync('/usr/lib/jvm/java-17-openjdk-amd64/bin/javac')?'/usr/lib/jvm/java-17-openjdk-amd64/bin/javac':'javac',['-source','8','-target','8','-Xlint:-options','-bootclasspath',jar,'-d',cls,...src]);
 run('dalvik-exchange',['--dex','--min-sdk-version=24','--output='+path.join(B,'classes.dex'),cls]);
 const raw=path.join(B,'raw.apk'),flat=path.join(B,'aligned.apk'),apk=path.join(out,`Kushion-${version}-Android.apk`);
 run('aapt',['package','-f','-M',path.join(A,'AndroidManifest.xml'),'-S',path.join(A,'res'),'-A',path.join(B,'assets'),'-I',jar,'--min-sdk-version','24','--target-sdk-version','34','--version-code',String(code),'--version-name',version,'-0','arsc','-F',raw]);
 run('aapt',['add',raw,'classes.dex'],{cwd:B});
 run('zipalign',['-f','4',raw,flat]);
 // Android only accepts updates signed with the same key, so keep this file.
 const key=path.join(A,'kushion.keystore');
 if(!fs.existsSync(key))run('keytool',['-genkeypair','-keystore',key,'-storepass','kushion','-keypass','kushion','-alias','kushion','-keyalg','RSA','-keysize','2048','-validity','12000','-dname','CN=Kushion']);
 run('apksigner',['sign','--ks',key,'--ks-pass','pass:kushion','--ks-key-alias','kushion','--min-sdk-version','24','--v4-signing-enabled','false','--out',apk,flat]);
 run('apksigner',['verify','--min-sdk-version','24',apk]);console.log('Created '+apk);
}
async function webos(){
 const B=path.join(build,'webos'),app=path.join(B,'app'),svc=path.join(B,'service');
 await web(app,['chrome68']);
 const info=JSON.parse(fs.readFileSync(path.join(here,'webos','appinfo.json'),'utf8'));info.version=version;
 fs.writeFileSync(path.join(app,'appinfo.json'),JSON.stringify(info,null,2));
 for(const f of ['icon.png','largeIcon.png'])fs.copyFileSync(path.join(here,'webos',f),path.join(app,f));
 fs.cpSync(path.join(here,'webos','service'),svc,{recursive:true});
 open(B);
 run(process.execPath,[need.resolve('@webos-tools/cli/bin/ares-package.js'),'--no-minify',app,svc,'-o',out]);
 const made=fs.readdirSync(out).find(f=>f.startsWith('com.kushion.app_'+version)&&f.endsWith('.ipk')),to=path.join(out,`Kushion-${version}-LG-webOS.ipk`);
 fs.renameSync(path.join(out,made),to);console.log('Created '+to);
}
(async()=>{
 fs.rmSync(build,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
 const only=process.argv[2];
 if(only!=='webos')await android();if(only!=='android')await webos();
})().catch(e=>{console.error(e.message);process.exitCode=1});
