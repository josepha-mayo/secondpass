const fs=require("node:fs"), vm=require("node:vm"), path=require("node:path");
const assert=require("node:assert/strict"), {test}=require("node:test");

function element(){
 const events={};return {value:"",textContent:"",children:[],addEventListener(k,f){events[k]=f;},
   run(k){return events[k]()},appendChild(a){this.children.push(a)}, removeChild(a){this.children=this.children.filter(x=>x!==a)},
   get firstChild(){return this.children[0];}};
}
test("offline generated method examples show pass, threshold failure and withholding without altering imported reports",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../site/index.html"),"utf8");
 const a=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
 const practice={},real={};
 for(const k of ["aligned","below-threshold","wrong-order","status","notes"])practice["#field-example-"+k]=element();
 for(const k of ["pin","file","status","results"])real["#field-check-review-"+k]=element();
 const demo={querySelector:k=>practice[k]}, own={querySelector:k=>real[k]};
 const cx=vm.createContext({document:{querySelector(k){return k==="#field-check-practice"?demo:k==="#field-check-review"?own:null;},createElement(){return element();}}});
 for(const k of ["function summarizeMeasured","function summarizeMethodCheck"])vm.runInContext(a.find(s=>s.includes(k)),cx);
 real["#field-check-review-pin"].value="existing hash";
 real["#field-check-review-status"].textContent="existing review";
 for(const [tag,message,note] of [["aligned",/clears the 20%/,/28\.901408%/],
   ["below-threshold",/does not clear/,/lower bound/],["wrong-order",/withheld/,/Review run order/]]){
    practice["#field-example-"+tag].run("click");
    assert.match(practice["#field-example-status"].textContent,message);
    const result=practice["#field-example-notes"].children.map(n=>n.textContent).join(" ");
    assert.match(result,note);
    assert.match(result,/No physical trial was measured/);
    assert.doesNotMatch(result,/MockWorker|MockPair/);
    if(tag==="wrong-order")assert.doesNotMatch(result,/28\.901408%/);
    assert.equal(real["#field-check-review-pin"].value,"existing hash");
    assert.equal(real["#field-check-review-status"].textContent,"existing review");
 }
});
test("each generated report download supplies exact pinned bytes to the unchanged file checker",async()=>{
 const {createHash,webcrypto}=require("node:crypto");
 const source=fs.readFileSync(path.join(__dirname,"../site/index.html"),"utf8");
 const scripts=[...source.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
 const p={},f={};let pending=null,saved=null;
 for(const k of ["aligned","below-threshold","wrong-order","status","notes","retry","pin-display","save"])p["#field-example-"+k]=element();
 for(const k of ["pin","file","status","results"])f["#field-check-review-"+k]=element();
 const demo={querySelector:k=>p[k]},own={querySelector:k=>f[k]};
 const root={
   Blob,TextDecoder,SecondPassAuditMath:require("../web/audit-math.js"),crypto:webcrypto,URL:{createObjectURL(blob){pending=blob;return "blob:mock-local";},revokeObjectURL(){}},
   document:{body:{appendChild(){}},querySelector(k){return k==="#field-check-practice"?demo:k==="#field-check-review"?own:null;},
     createElement(k){return k!=="a"?element():{click(){saved={blob:pending,name:this.download}},remove(){}};}}
 };
 const cx=vm.createContext(root);
 for(const key of ["function summarizeMeasured","function summarizeMethodCheck"])vm.runInContext(scripts.find(s=>s.includes(key)),cx);
 for(const [tag,pattern] of [["aligned",/clears the 20%/],["wrong-order",/withheld/],["below-threshold",/does not clear/]]){
   p["#field-example-"+tag].run("click");
   assert.equal(p["#field-example-retry"].hidden,false);
   p["#field-example-save"].run("click");
   assert.equal(saved.name,"SecondPass-generated-"+tag+".json");
   const raw=Buffer.from(await saved.blob.arrayBuffer());
   const pin=createHash("sha256").update(raw).digest("hex");
   assert.equal(pin,p["#field-example-pin-display"].value);
   f["#field-check-review-pin"].value=pin;
   f["#field-check-review-pin"].run("input");
   f["#field-check-review-file"].value="same-report.json";
   f["#field-check-review-file"].files=[{size:raw.length,arrayBuffer:async()=>new Uint8Array(raw).buffer}];
   await f["#field-check-review-file"].run("change");
   assert.equal(f["#field-check-review-file"].value,"");
   assert.match(f["#field-check-review-status"].textContent,pattern);
   assert.match(f["#field-check-review-status"].textContent,/Not independently measured field performance/);
 }
});
