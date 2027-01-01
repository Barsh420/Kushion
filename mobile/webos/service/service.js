// Fetches a web page for Kushion when the TV does not let the app do it directly. Written for the old Node on LG TVs.
var Service=require('webos-service'),http=require('http'),https=require('https'),url=require('url'),zlib=require('zlib');
var service=new Service('com.kushion.app.service'),MAX=6*1024*1024;
function get(address,headers,follow,hop,done){
 var u=url.parse(address),lib=u.protocol==='https:'?https:u.protocol==='http:'?http:null,over=false;
 function end(e,r){if(!over){over=true;done(e,r)}}
 if(!lib)return end(Error('Unsupported address'));
 var head={'accept-encoding':'gzip'};Object.keys(headers||{}).forEach(function(k){head[k]=String(headers[k])});
 var req=lib.get({protocol:u.protocol,hostname:u.hostname,port:u.port,path:u.path,headers:head},function(res){
  var to=res.headers.location;
  if(follow&&res.statusCode>=300&&res.statusCode<400&&to&&hop<6){res.resume();over=true;return get(url.resolve(address,to),headers,follow,hop+1,done)}
  var src=res,parts=[],size=0;
  if(res.headers['content-encoding']==='gzip'){src=zlib.createGunzip();res.pipe(src)}
  src.on('data',function(d){size+=d.length;if(size>MAX){req.abort();return end(Error('The answer was too large.'))}parts.push(d)});
  src.on('error',end);
  src.on('end',function(){end(null,{status:res.statusCode,url:address,headers:res.headers,body:Buffer.concat(parts).toString('base64')})});
 });
 req.on('error',end);req.setTimeout(20000,function(){req.abort();end(Error('The request took too long.'))});
}
service.register('fetch',function(m){
 get(String(m.payload.url),m.payload.headers,m.payload.redirect!=='manual',0,function(e,r){
  if(e)return m.respond({returnValue:false,errorText:'This site could not be reached.'});
  r.returnValue=true;m.respond(r);
 });
});
if(module.exports)module.exports.get=get;
