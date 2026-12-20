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
    const origin = req.headers.get("Origin");
    if (!origin || origin === "null" || !(env.ALLOWED_ORIGINS ?? "https://minatopi.github.io/").split(",").map(s=>s.trim().replace(/\/+$/, "")).includes(origin))
      return new Response(null,{status:403});
    const headers = {
      "Access-Control-Allow-Origin":origin, "Vary":"Origin",
      "Access-Control-Allow-Headers":"Content-Type",
      "Access-Control-Allow-Methods":"POST", "Cache-Control":"no-store"
    };
    const reply = (status, data={}) => Response.json(data,{status,headers});
    if (new URL(req.url).pathname !== "/sign") return reply(404);
    if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
    if (req.method !== "POST") return reply(405);
    const fail = code => {
      console.error("sign", code);
      return reply(503,{code});
    };
    if (Number(req.headers.get("Content-Length")) > 4096) return reply(413);
    const {name,size,type:provided} = await req.json().catch(()=>null) ?? {};
    if (typeof name !== "string" || !name.trim() || name.length > 255 ||
        /[\\/\x00-\x1f]/.test(name) || !Number.isSafeInteger(size) || size < 1 || size > 1024 ** 3)
      return reply(400,{code:"INVALID_FILE"});
    const type = typeof provided === "string" && /^[\w.+-]+\/[\w.+-]+$/.test(provided)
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
            "x-ut-file-type":type, "x-ut-content-disposition":"attachment"
          }
        }));
      return reply(200,{url});
    } catch { return fail("SIGN_FAILED"); }
  }
};
