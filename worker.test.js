import worker from "./worker.js";
import assert from "node:assert/strict";
const github = "https://minatopi.github.io";
const env = {
  UPLOADTHING_TOKEN:btoa(JSON.stringify({appId:"abcdefgh",apiKey:"sk_test",regions:["sea1"]}))};
const sign = (size,origin=github,name="test.png") =>
  worker.fetch(new Request("https://worker.example/sign",{method:"POST",
    headers:{origin},body:JSON.stringify({name,type:"image/png",size})}),env);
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
