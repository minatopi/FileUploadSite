import worker, {FileOwner} from "./worker.js";
import assert from "node:assert/strict";
const github = "https://minatopi.github.io";
const env = {
  UPLOADTHING_TOKEN:btoa(JSON.stringify({appId:"abcdefgh",apiKey:"sk_test",regions:["sea1"]}))};
const objects = new Map();
env.FILES = {
  idFromName:key=>key,
  get(key) {
    if (!objects.has(key)) {
      const storage = {get(){return this.file},put(k,v){this.file=v},setAlarm(t){this.time=t},
        deleteAlarm(){this.time=null},deleteAll(){delete this.file}};
      objects.set(key,new FileOwner({storage},env));
    }
    return {fetch:(url,init)=>objects.get(key).fetch(new Request(url,init))};
  }
};
const sign = (size,origin=github,name="test.png") =>
  worker.fetch(new Request("https://worker.example/sign",{method:"POST",
    headers:{origin,"CF-Connecting-IP":"192.0.2.1"},body:JSON.stringify({name,type:"image/png",size})}),env);
assert.equal((await sign(1,"https://other.example")).status,403);
assert.equal((await sign(1,github,"../test.pdf")).status,400);
assert.equal((await sign(0)).status,400);
assert.equal((await sign(1024 ** 3,github,"archive.zip")).status,200);
const good = env.UPLOADTHING_TOKEN;
delete env.UPLOADTHING_TOKEN;
assert.equal((await (await sign(1)).json()).code,"TOKEN_MISSING");
env.UPLOADTHING_TOKEN = "sk_wrong";
assert.equal((await (await sign(1)).json()).code,"TOKEN_INVALID");
env.UPLOADTHING_TOKEN = 'UPLOADTHING_TOKEN="' + good + '"';
const batch = await Promise.all(Array.from({length:100},async()=>new URL((await (await sign(1)).json()).url).pathname));
assert.equal(new Set(batch).size,100);
assert.equal((await sign(1024 ** 3 + 1)).status,400);
const res = await sign(8388608);
assert.equal(res.status,200);
const url = new URL((await res.json()).url);
assert.equal(url.hostname,"sea1.ingest.uploadthing.com");
assert.ok(url.searchParams.has("signature"));
assert.equal(url.searchParams.get("x-ut-file-size"),"8388608");

env.ALLOWED_ORIGINS = "https://example.org/";
assert.equal((await sign(1,"https://example.org")).status,200);
assert.equal((await sign(1,github)).status,403);

delete env.ALLOWED_ORIGINS;
const post = (path,body,ip="192.0.2.1")=>worker.fetch(new Request("https://worker.example/"+path,{
  method:"POST",headers:{origin:github,"CF-Connecting-IP":ip,"Content-Type":"application/json"},
  body:JSON.stringify(body)}),env);
const audio = async()=> (await post("sign",{name:"track.MP3",size:123,hours:1})).json();
const track = await audio();
assert.equal(decodeURIComponent(new URL(track.url).searchParams.get("x-ut-file-type")),"audio/mpeg");
assert.equal(new URL(track.url).searchParams.get("x-ut-content-disposition"),"inline");
assert.equal(objects.get(track.key).storage.time,track.expiresAt);
let deletes=0;
globalThis.fetch = async (url,options)=>{
  assert.equal(url,"https://api.uploadthing.com/v6/deleteFiles");
  assert.ok(objects.has(JSON.parse(options.body).fileKeys[0]));
  deletes++;
  return Response.json({success:true,deletedCount:1});
};
assert.equal((await post("delete",{key:track.key},"192.0.2.2")).status,403);
assert.equal(deletes,0);
assert.equal((await post("delete",{key:track.key})).status,200);
assert.equal(deletes,1);
const expired = objects.get((await audio()).key);
expired.storage.file.expiresAt=1;
await expired.alarm();
assert.equal(deletes,2);
assert.equal(expired.storage.file,undefined);


const mp3 = await audio();
const play = (method,headers)=>worker.fetch(new Request("https://worker.example"+mp3.audioPath,{method,headers}),env);
globalThis.fetch = async (url,init)=>{
  assert.equal(url,"https://abcdefgh.ufs.sh/f/"+mp3.key);
  const partial = init.headers.get("Range")==="bytes=0-1";
  return new Response(init.method==="HEAD"?null:partial?"ID":"ID3",{
    status:partial?206:200,headers:{"Content-Type":"application/octet-stream",
      "Content-Disposition":"attachment",...(partial?{"Content-Range":"bytes 0-1/3"}:{})}
  });
};
for(const method of ["GET","HEAD"]) {
  const r=await play(method);
  assert.equal(r.status,200);
  assert.equal(r.headers.get("Content-Type"),"audio/mpeg");
  assert.equal(r.headers.get("Content-Disposition"),"inline");
  assert.equal(await r.text(),method==="HEAD"?"":"ID3");
}
const part=await play("GET",{Range:"bytes=0-1"});
assert.equal(part.status,206);
assert.equal(part.headers.get("Content-Range"),"bytes 0-1/3");
assert.equal(await part.text(),"ID");
objects.get(mp3.key).storage.file.expiresAt=1;
assert.equal((await play("GET")).status,404);
