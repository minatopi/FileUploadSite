import { generateKey, generateSignedURL } from "@uploadthing/shared";
import { runPromise } from "effect/Micro";
import { make } from "effect/Redacted";

function credentials(raw) {
  const value = raw.trim().replace(/^UPLOADTHING_TOKEN\s*=\s*/, "").replace(/^["']|["']$/g, "");
  const decoded = value.startsWith("{") ? value : atob(value.replace(/-/g,"+").replace(/_/g,"/"));
  const {appId,apiKey,regions,ingestHost="ingest.uploadthing.com"} = JSON.parse(decoded);
  if (typeof appId !== "string" || !appId || typeof apiKey !== "string" || !apiKey.startsWith("sk_") ||
      !Array.isArray(regions) || typeof regions[0] !== "string" || !/^[a-z0-9-]+$/i.test(regions[0]) ||
      typeof ingestHost !== "string" || !/^[a-z0-9.-]+$/i.test(ingestHost)) throw Error();
  return {appId,apiKey,regions,ingestHost};
}

export default {
  async fetch(req, env) {
    const audio = new URL(req.url).pathname.match(/^\/audio\/([a-zA-Z0-9_-]{10,256})$/);
    if (audio) return serveAudio(req,env,audio[1]);
    const origin = req.headers.get("Origin");
    if (!origin || origin === "null" || !(env.ALLOWED_ORIGINS ?? "https://minatopi.github.io/").split(",").map(s=>s.trim().replace(/\/+$/, "")).includes(origin))
      return new Response(null,{status:403});
    const headers = {
      "Access-Control-Allow-Origin":origin, "Vary":"Origin",
      "Access-Control-Allow-Headers":"Content-Type",
      "Access-Control-Allow-Methods":"POST", "Cache-Control":"no-store"
    };
    const reply = (status, data={}) => Response.json(data,{status,headers});
    const path = new URL(req.url).pathname;
    if (!["/sign","/delete"].includes(path)) return reply(404);
    if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
    if (req.method !== "POST") return reply(405);
    const fail = code => {
      console.error("sign", code);
      return reply(503,{code});
    };
    if (Number(req.headers.get("Content-Length")) > 4096) return reply(413);
    const input = await req.json().catch(()=>null) ?? {};
    const ip = req.headers.get("CF-Connecting-IP");
    if (!ip || !env.FILES) return fail("STORAGE_UNAVAILABLE");
    if (path === "/delete") {
      if (!req.headers.get("Content-Type")?.startsWith("application/json")) return reply(415);
      const key = input.key;
      if (typeof key !== "string" || !/^[a-zA-Z0-9_-]{10,256}$/.test(key)) return reply(400);
      try {
        const result = await manage(env,key,ip,"remove");
        return reply(result.status,await result.json());
      } catch { return fail("DELETE_FAILED"); }
    }
    const {name,size,type:provided,hours=0} = input;
    if (![0,1,24,168,720].includes(hours)) return reply(400,{code:"INVALID_EXPIRY"});
    if (typeof name !== "string" || !name.trim() || name.length > 255 ||
        /[\\/\x00-\x1f]/.test(name) || !Number.isSafeInteger(size) || size < 1 || size > 1024 ** 3)
      return reply(400,{code:"INVALID_FILE"});
    const type = /\.mp3$/i.test(name) ? "audio/mpeg" : typeof provided === "string" && /^[\w.+-]+\/[\w.+-]+$/.test(provided)
      ? provided : "application/octet-stream";
    if (!env.UPLOADTHING_TOKEN?.trim()) return fail("TOKEN_MISSING");
    let config;
    try { config = credentials(env.UPLOADTHING_TOKEN); }
    catch { return fail("TOKEN_INVALID"); }
    try {
      const {appId,apiKey,regions,ingestHost} = config;
      const key = await runPromise(generateKey({name,size,type},appId,()=>[name,size,type,crypto.randomUUID()]));
      const url = await runPromise(generateSignedURL(
        `https://${regions[0]}.${ingestHost}/${key}`,make(apiKey),{
          ttlInSeconds:300, data:{
            "x-ut-identifier":appId, "x-ut-file-name":name, "x-ut-file-size":size,
            "x-ut-file-type":type, "x-ut-content-disposition":type === "audio/mpeg" ? "inline" : "attachment"
          }
        }));
      const expiresAt = hours ? Date.now() + hours * 3600000 : null;
      const saved = await manage(env,key,ip,"register",expiresAt,type);
      if (!saved.ok) return fail("STORAGE_UNAVAILABLE");
      const audioPath = type === "audio/mpeg" ? "/audio/"+key : null;
      return reply(200,{url,key,expiresAt,audioPath});
    } catch { return fail("SIGN_FAILED"); }
  }
};

async function manage(env,key,ip,action,expiresAt,type) {
  const id = env.FILES.idFromName(key);
  const bytes = new TextEncoder().encode(JSON.stringify([key,ip]));
  const owner = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))));
  return env.FILES.get(id).fetch("https://internal/"+action,{
    method:"POST",body:JSON.stringify({key,owner,expiresAt,type})
  });
}

export class FileOwner {
  constructor(state,env) {
    this.storage = state.storage;
    this.env = env;
  }
  async fetch(request) {
    const entry = await request.json();
    const current = await this.storage.get("file");
    if (new URL(request.url).pathname === "/audio") {
      const valid = current?.type === "audio/mpeg" && current.key === entry.key &&
        (!current.expiresAt || current.expiresAt > Date.now());
      return new Response(null,{status:valid ? 204 : 404});
    }
    if (new URL(request.url).pathname === "/register") {
      if (current) return Response.json({}, {status:409});
      if (entry.expiresAt) await this.storage.setAlarm(entry.expiresAt);
      await this.storage.put("file",entry);
      return Response.json({});
    }
    if (!current || current.owner !== entry.owner || current.key !== entry.key)
      return Response.json({code:"NOT_OWNER"},{status:403});
    try {
      await this.remove(current);
      return Response.json({success:true});
    } catch { return Response.json({code:"DELETE_FAILED"},{status:502}); }
  }
  async remove(entry) {
    const {apiKey} = credentials(this.env.UPLOADTHING_TOKEN);
    const response = await fetch("https://api.uploadthing.com/v6/deleteFiles",{
      method:"POST",headers:{"Content-Type":"application/json","x-uploadthing-api-key":apiKey,
        "x-uploadthing-version":"7.7.4","x-uploadthing-be-adapter":"server-sdk"},
      body:JSON.stringify({fileKeys:[entry.key]}),signal:AbortSignal.timeout(20000)
    });
    if (!response.ok) throw Error("DELETE_FAILED");
    const result = await response.json();
    if (!result.success || ![0,1].includes(result.deletedCount)) throw Error("DELETE_FAILED");
    await this.storage.deleteAlarm();
    await this.storage.deleteAll();
  }
  async alarm() {
    const entry = await this.storage.get("file");
    if (!entry?.expiresAt) return;
    if (entry.expiresAt > Date.now()) return this.storage.setAlarm(entry.expiresAt);
    try { await this.remove(entry); }
    catch {
      console.error("EXPIRY_DELETE_FAILED");
      await this.storage.setAlarm(Date.now()+900000);
    }
  }
}

async function serveAudio(req,env,key) {
  if (!["GET","HEAD"].includes(req.method))
    return new Response(null,{status:405,headers:{Allow:"GET, HEAD"}});
  try {
    const file = env.FILES.get(env.FILES.idFromName(key));
    const check = await file.fetch("https://internal/audio",{
      method:"POST",body:JSON.stringify({key})
    });
    if (!check.ok) return new Response(null,{status:404});
    const {appId} = credentials(env.UPLOADTHING_TOKEN);
    const headers = new Headers({"Accept-Encoding":"identity"});
    for (const name of ["Range","If-Range"]) {
      if (req.headers.has(name)) headers.set(name,req.headers.get(name));
    }
    const source = await fetch("https://"+appId+".ufs.sh/f/"+key,{
      method:req.method,headers,redirect:"error"
    });
    const out = new Headers({
      "Cache-Control":"private, no-store","Access-Control-Allow-Origin":"*",
      "Access-Control-Expose-Headers":"Content-Disposition, Content-Range, Accept-Ranges",
      "X-Content-Type-Options":"nosniff"
    });
    if (source.status===416) {
      if (source.headers.has("Content-Range")) out.set("Content-Range",source.headers.get("Content-Range"));
      return new Response(null,{status:416,headers:out});
    }
    if (![200,206].includes(source.status)) return new Response(null,{status:source.ok ? 502 : source.status});
    for (const name of ["Content-Length","Content-Range","Accept-Ranges","ETag","Last-Modified"]) {
      if (source.headers.has(name)) out.set(name,source.headers.get(name));
    }
    out.set("Content-Type","audio/mpeg");
    out.set("Content-Disposition","inline");
    return new Response(req.method==="HEAD" ? null : source.body,{status:source.status,headers:out});
  } catch { return new Response(null,{status:502}); }
}
