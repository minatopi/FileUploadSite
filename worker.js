import { generateKey, generateSignedURL } from "@uploadthing/shared";
import { runPromise } from "effect/Effect";
import { make } from "effect/Redacted";

const types = { jpg:"image/jpeg", jpeg:"image/jpeg", png:"image/png", webp:"image/webp", pdf:"application/pdf" };

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin");
    if (!origin || origin === "null" || !(env.ALLOWED_ORIGINS ?? "https://minatopi.github.io/").split(",").map(s=>s.trim().replace(/\/+$/, "")).includes(origin))
      return new Response(null,{status:403});
    const headers = {
      "Access-Control-Allow-Origin":origin, "Vary":"Origin",
      "Access-Control-Allow-Headers":"Authorization, Content-Type",
      "Access-Control-Allow-Methods":"POST", "Cache-Control":"no-store"
    };
    const reply = (status, data={}) => Response.json(data,{status,headers});
    if (new URL(req.url).pathname !== "/sign") return reply(404);
    if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
    if (req.method !== "POST") return reply(405);
    try {
      const token = req.headers.get("Authorization")?.match(/^Bearer ([!-~]{1,512})$/)?.[1];
      if (!token) return reply(401);
      const valid = env.SECRET_KEY
        ? token === env.SECRET_KEY
        : Object.values(JSON.parse(env.USER_TOKENS || "{}")).includes(token);
      if (!valid) return reply(401);
      if (Number(req.headers.get("Content-Length")) > 4096) return reply(413);
      const {name,size,type} = await req.json().catch(()=>null) ?? {};
      const ext = typeof name === "string" && name.match(/\.([a-z]+)$/i)?.[1]?.toLowerCase();
      if (!Object.hasOwn(types,ext) || types[ext] !== type || name.length > 180 ||
          /[\\/\x00-\x1f]/.test(name) || !Number.isSafeInteger(size) || size < 1 || size > 8388608)
        return reply(400);
      const {appId,apiKey,regions,ingestHost="ingest.uploadthing.com"} = JSON.parse(atob(env.UPLOADTHING_TOKEN));
      const key = await runPromise(generateKey({name,size,type,lastModified:Date.now(),customId:crypto.randomUUID()},appId));
      const url = await runPromise(generateSignedURL(
        `https://${regions[0]}.${ingestHost}/${key}`,make(apiKey),{
          ttlInSeconds:300, data:{
            "x-ut-identifier":appId, "x-ut-file-name":name, "x-ut-file-size":size,
            "x-ut-file-type":type, "x-ut-content-disposition":"attachment"
          }
        }));
      return reply(200,{url});
    } catch { return reply(500); }
  }
};
