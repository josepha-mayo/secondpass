const {test}=require("node:test");
const assert=require("node:assert/strict");
const {display}=require("../web/capture-review.js");
const pin="a".repeat(64);
const standard=()=>({schema:"secondpass-digital-capture-v1",capture_sha256:pin,rows:20,
  digital_checks_clear:true,physical_readiness_verified:false,rank_saved:false,multiple_encoding_profiles_advisory:false,
  reference_focus_review:{both_pins_matched:true,review_needed:false,review_reason:null},
  two_direction_review:{ready_for_separate_capture_checks:true},
  non_upright_advisory_ids:[],single_marker_flagged_ids:[],cross_record_applied_scale_disagreement_ids:[]});
test("display accepts only a pinned digital-only report",()=>{
  assert.equal(display(standard(),pin).status,"Digital checks clear");
  assert.throws(()=>display(standard(),"b".repeat(64)),/matching/);
  assert.throws(()=>display({...standard(),physical_readiness_verified:true},pin),/matching/);
  assert.throws(()=>display({...standard(),rank_saved:true},pin),/matching/);
});
test("advice preserves distinction between an unmeasurable reference and focus drift",()=>{
  const report=standard();report.digital_checks_clear=false;
  report.reference_focus_review={both_pins_matched:true,review_needed:true,review_reason:"reference_not_measurable"};
  report.cross_record_applied_scale_disagreement_ids=["B-001"];
  const visible=display(report,pin);
  assert.equal(visible.status,"Digital review needs attention");
  assert.match(visible.tips.join(" "),/not measurable/);
  assert.throws(()=>display({...report,digital_checks_clear:true},pin),/disagree/);
  report.single_marker_flagged_ids=["<untrusted>"];
  assert.throws(()=>display(report,pin),/invalid piece/);
});
test("compiled offline widget handles cancellation and discards untrusted fields",async()=>{
  const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
  const html=fs.readFileSync(path.resolve(__dirname,"../site/index.html"),"utf8");
  const source=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(a=>a[1]).find(x=>x.includes("function display(value,pin)"));
  assert.ok(source);
  const elem=()=>{
    const events={};
    return {value:"",textContent:"",children:[],files:[],addEventListener(k,f){events[k]=f;},
      fire(k){return events[k]();},appendChild(x){this.children.push(x);},
      removeChild(x){this.children=this.children.filter(p=>p!==x);},get firstChild(){return this.children[0];}};
  };
  const parts={};
  for(const k of ["pin","file","status","results"])parts["#capture-review-"+k]=elem();
  vm.runInNewContext(source,{TextDecoder, SecondPassAuditMath:require("../web/audit-math.js"),document:{querySelector(s){assert.equal(s,"#capture-review");return {querySelector:k=>parts[k]};},
    createElement(k){assert.equal(k,"li");return elem();}}});
  const p=parts["#capture-review-pin"],f=parts["#capture-review-file"],s=parts["#capture-review-status"],u=parts["#capture-review-results"];
  p.value=pin;p.fire("input");
  let completed;
  f.value="same-review.json";
  f.files=[{size:100,arrayBuffer:()=>new Promise(r=>{completed=r;})}];
  const stale=f.fire("change");
  assert.equal(f.value,"");
  const altered=standard();altered.multiple_encoding_profiles_advisory=true;altered.scope="<em>forged safety remark</em>";
  f.files=[{size:100,arrayBuffer:async()=>new TextEncoder().encode(JSON.stringify(altered)).buffer}];
  await f.fire("change");
  completed("wrong json");await stale;
  assert.match(s.textContent,/Digital checks clear.*Not a physical clearance/);
  assert.equal(u.children.length,1);
  assert.match(u.children[0].textContent,/encoding profiles/);
  assert.ok(!s.textContent.includes("forged"));
  const conflicting=JSON.stringify(altered).replace('"rows":20','"rows":3,"rows":20');
  f.files=[{size:100,arrayBuffer:async()=>new TextEncoder().encode(conflicting).buffer}];
  await f.fire("change");
  assert.match(s.textContent,/repeated field names/);
  assert.equal(u.children.length,0);
  f.files=[{size:100,arrayBuffer:async()=>Uint8Array.from([0x22,0xff,0x22]).buffer}];
  await f.fire("change");
  assert.match(s.textContent,/not valid UTF-8/);
  assert.equal(u.children.length,0);
  p.value="b".repeat(64);p.fire("input");
  assert.equal(u.children.length,0);
  f.files=[{size:100,arrayBuffer:async()=>new TextEncoder().encode(JSON.stringify(altered)).buffer}];
  await f.fire("change");
  assert.match(s.textContent,/matching SecondPass/);
});

test("compact counts work without IDs and reject impossible counts",()=>{
  const q={...standard(),schema:"secondpass-digital-capture-summary-v1",source_advisory_sha256:"0".repeat(64),counts:{
    single_marker_flagged_ids:2,cross_record_applied_scale_disagreement_ids:0,non_upright_advisory_ids:0},
    digital_checks_clear:false};
  assert.match(display(q,pin).tips[0],/2 piece/);
  assert.throws(()=>display({...q,counts:{...q.counts,single_marker_flagged_ids:21}},pin),/invalid piece counts/);
});
