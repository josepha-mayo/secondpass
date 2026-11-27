const {test}=require("node:test");
const assert=require("node:assert/strict");
const {webcrypto}=require("node:crypto");
const {summarizeMeasured,verified,compareDecimal}=require("../web/measured-review.js");
const H="1".repeat(64);
function payload(){
 return {schema:"secondpass-measured-adjudicated-replay-v1",booked_plan_sha256:H,
  weight_replacement:false,independence_verified:false,field_diversion_verified:false,
  mass_repeat:{calibration_verified:false,field_diversion_verified:false,original_weights_replaced:false,
    enrolled:384,sampled:64,reference_readings:4,outside_repeat_tolerance:0,outside_reference_tolerance:0,
    original_weights_sha256:H,blank_assignment_sha256:H,repeat_return_sha256:H,check_weights_sha256:H,check_readings_sha256:H,
    worst_repeat_difference_g:"0.00010",worst_reference_difference_g:".00010",piece_tolerance_g:".0001",reference_tolerance_g:".0001",
    all_readings_within_declared_tolerances:true},
  checked_replay:{adjudication_receipt_checked:true,blind_assignment_rebuilt_from_frozen_rank:true,
    independence_verified:false,score:{n:384,pick_budget:77,label_provenance_as_declared:"synthetic"}}};
}
test("viewer accepts original hashed JSON byte sequence only",async()=>{
 const q=payload();q.scope="<script>unexpected()</script>";
 const b=new TextEncoder().encode(JSON.stringify(q));
 const hash=webcrypto.subtle.digest.bind(webcrypto.subtle);
 const sha=Buffer.from(await hash("SHA-256",b)).toString("hex");
 const v=await verified(b,sha,hash);
 assert.match(v.message,/Bookkeeping checks passed/);
 assert.match(v.notes.join(" "),/Generated software rehearsal/);
 assert.doesNotMatch(JSON.stringify(v),/unexpected|77/);
 await assert.rejects(verified(new TextEncoder().encode(JSON.stringify(q)+" "),sha,hash),/does not match/);
 await assert.rejects(verified(b,sha,null),/cannot verify file hashes/);
});
test("reference drift withholds the score and rejects an inconsistent green status",()=>{
 const a=payload(),r=a.mass_repeat;
 r.worst_reference_difference_g=".000100000000000000000000001";
 r.outside_reference_tolerance=1;
 r.all_readings_within_declared_tolerances=false;
 assert.throws(()=>summarizeMeasured(a),/score does not agree/);
 a.checked_replay=null;
 assert.match(summarizeMeasured(a).message,/score withheld/);
 r.all_readings_within_declared_tolerances=true;
 assert.throws(()=>summarizeMeasured(a),/tolerance results disagree/);
});
test("stored result uses exact decimal boundary and proper frozen count",()=>{
 assert.equal(compareDecimal("0001.23000","1.23"),0);
 assert.equal(compareDecimal(".00010000000000000000000000001","0.00010"),1);
 const q=payload();
 q.checked_replay.score.pick_budget++;
 assert.throws(()=>summarizeMeasured(q),/score does not agree/);
});

test("a matching byte hash does not make conflicting JSON fields valid", async ()=>{
 const source=JSON.stringify(payload());
 const duplicate=source.replace('"enrolled":384','"enrolled":100,"\\u0065nrolled":384');
 assert.notEqual(duplicate,source);
 assert.deepEqual(JSON.parse(duplicate),JSON.parse(source));
 const encode=s=>new TextEncoder().encode(s);
 const digest=webcrypto.subtle.digest.bind(webcrypto.subtle);
 const bytes=encode(duplicate);
 const pin=Buffer.from(await digest("SHA-256",bytes)).toString("hex");
 await assert.rejects(verified(bytes,pin,digest),/repeated field names/);
 await assert.rejects(verified(encode(source),pin,digest),/does not match/);
 const valid=encode(source),validPin=Buffer.from(await digest("SHA-256",valid)).toString("hex");
 assert.match((await verified(valid,validPin,digest)).message,/Bookkeeping checks passed/);
});
