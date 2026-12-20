import worker from "./worker.js";
import assert from "node:assert/strict";
const token = "a".repeat(64);
const env = {ALLOWED_ORIGINS:"https://example.org",USER_TOKENS:JSON.stringify({alice:token}),
  UPLOADTHING_TOKEN:btoa(JSON.stringify({appId:"abcdefgh",apiKey:"sk_test",regions:["sea1"]}))};
const sign = (size,auth=token,origin=env.ALLOWED_ORIGINS,name="test.png") =>
  worker.fetch(new Request("https://worker.example/sign",{method:"POST",
    headers:{origin,authorization:"Bearer "+auth},body:JSON.stringify({name,type:"image/png",size})}),env);
assert.equal((await sign(1,"")).status,401);
assert.equal((await sign(1,token,"https://other.example")).status,403);
assert.equal((await sign(1,token,undefined,"test.pdf")).status,400);
assert.equal((await sign(8388609)).status,400);
const res = await sign(8388608);
assert.equal(res.status,200);
const url = new URL((await res.json()).url);
assert.equal(url.hostname,"sea1.ingest.uploadthing.com");
assert.ok(url.searchParams.has("signature"));
assert.equal(url.searchParams.get("x-ut-file-size"),"8388608");

const original = env.ALLOWED_ORIGINS;
delete env.ALLOWED_ORIGINS;
delete env.USER_TOKENS;
env.SECRET_KEY = "example-key";
const github = "https://minatopi.github.io";
assert.equal((await sign(1,env.SECRET_KEY,github)).status,200);
assert.equal((await sign(1,token,github)).status,401);
assert.equal((await sign(1,env.SECRET_KEY,original)).status,403);
env.ALLOWED_ORIGINS = original + "/";
assert.equal((await sign(1,env.SECRET_KEY,original)).status,200);
assert.equal((await sign(1,env.SECRET_KEY,github)).status,403);
