import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const script = readFileSync("index.html","utf8").split("<script>")[1].split("</script>")[0];
const elements = {};
const document = {
  querySelector(key) { return elements[key] ??= {replaceChildren(){},append(){}}; },
  createElement() { return {replaceChildren(){}}; }
};
let active=0,peak=0,puts=0;
async function fetch(url,opts) {
  if(opts.method==="POST") {
    if(JSON.parse(opts.body).name==="3") return Response.json({code:"INVALID_FILE"},{status:400});
    return Response.json({url:"https://example.org/upload"});
  }
  peak=Math.max(peak,++active);
  await new Promise(resolve=>setTimeout(resolve,2));
  active--;
  puts++;
  return Response.json({ufsUrl:"https://example.org/file"});
}
new Function("document","fetch",script)(document,fetch);
document.querySelector("#file").files = Array.from({length:101},(_,i)=>new File(["x"],String(i)));
await elements.form.onsubmit({preventDefault(){}});
assert.equal(puts,100);
assert.equal(peak,4);
assert.equal(elements["#send"].disabled,false);
assert.equal(elements["#copy"].hidden,false);
