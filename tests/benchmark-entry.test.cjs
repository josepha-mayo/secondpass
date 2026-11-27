const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
test("cold entry offers a real keyboard-visible jump to a clearly scoped benchmark",()=>{
 const page=fs.readFileSync(path.join(__dirname,"..","site","index.html"),"utf8");
 for(const q of [/href="#secondpass-replay">See the equal-budget benchmark/,/id="secondpass-replay" tabindex="-1"/,
   /FIXED-BUDGET REPLAY \/ TWO FAMILIAR DATASET LOTS/,/Not measured waste diversion\.<\/p>/,
   /What stayed fixed:<\/b> the same number of inspection slots and the same set of test pieces/]) assert.match(page,q);
 const p=JSON.parse(page.match(/^window\.SecondPassReplayComparison = (.+);<\/script>/m)[1]);
 assert.equal(p.pooledSlots,1060);
 assert.deepEqual(p.lots.map(x=>x.slots),[440,620]);
 assert.equal(p.pooledBaselineLeft.toFixed(2),"43.00");
 assert.equal(p.pooledEnsembleLeft.toFixed(2),"27.78");
});

test("offline page policy pins every exact inline script and denies remote app resources",()=>{
 const fs=require("node:fs"), path=require("node:path"), crypto=require("node:crypto"), verify=require("node:assert/strict");
 const page=fs.readFileSync(path.join(__dirname,"../site/index.html"),"utf8");
 const policy=page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)[1];
 const scripts=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
 const sha=txt=>"'sha256-"+crypto.createHash("sha256").update(txt).digest("base64")+"'";
 const map=Object.fromEntries(policy.split(";").map(x=>x.trim().split(/ (.+)/)).filter(x=>x.length>1));
 verify.equal(scripts.length,10);
 verify.deepEqual(map["script-src"].split(" "),scripts.map(sha));
 for(const key of ["default-src","connect-src","base-uri","object-src","form-action","frame-src","worker-src"])
   verify.equal(map[key],"'none'");
 verify.equal(map["img-src"],"data: blob:");
 const before=page.split("<script>")[0];
 verify.ok(before.includes("Content-Security-Policy"));
});

test("report pickers retain a large native file button in addition to the narrow-screen controls",()=>{
 const html=fs.readFileSync(path.join(__dirname,"..","site","index.html"),"utf8");
 const ss=".capture-review-controls input[type=file]";
 assert.ok(html.includes(ss+"{min-height:52px"));
 assert.ok(html.includes(ss+"::-webkit-file-upload-button{\n  min-height:52px"));
 assert.ok(html.includes(ss+"::file-selector-button{\n  min-height:52px"));
});
