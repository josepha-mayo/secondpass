const assert=require("node:assert/strict"),{test}=require("node:test");
const {summarizeMethodCheck}=require("../web/field-check-review.js");
function fixture(){
 const pin="1".repeat(64);
 return {schema:"secondpass-ordered-scale-review-v2",scale_arithmetic:"pooled-signed-residuals-v2",declared_purpose:"rehearsal",field_diversion_verified:false,
  plan_sha256:pin,run_order_sha256:pin,scale_error_record_sha256:pin,ledger_sha256:pin,segments_sha256:pin,
  bound_basis_as_declared:"rehearsal_assumption",aggregate_error_kg_per_record:"0.000000",
  review_blockers:[],adjusted_scale_case:{aggregate_kg_error_per_reading:"0.000000",lower_supported_diversion_pct:"30.000000",
  strictly_exceeds_20_pct:true,indeterminate_reason:null},strict_20_pct_supported_as_arithmetic_only:true};
}
test("report distinguishes arithmetic, declared input and independent proof",()=>{
 const r=fixture();
 assert.match(summarizeMethodCheck(r).notes.join(" "),/Generated rehearsal.*30%/);
 r.declared_purpose="declared-field";
 assert.throws(()=>summarizeMethodCheck(r),/matching ordered/);
 r.bound_basis_as_declared="recorded_instrument_reference";
 assert.match(summarizeMethodCheck(r).notes.join(" "),/not|Neither/);
 r.field_diversion_verified=true;
 assert.throws(()=>summarizeMethodCheck(r),/matching ordered/);
});
test("order failure and unbounded scale suppress all numerical fields in the viewer",()=>{
 const f=fixture();f.strict_20_pct_supported_as_arithmetic_only=false;
 f.review_blockers=["private shift code not shown"];
 f.adjusted_scale_case=null;
 const a=summarizeMethodCheck(f);
 assert.equal(a.message,"Pooled result withheld.");
 assert.doesNotMatch(JSON.stringify(a),/private shift/);
 f.adjusted_scale_case={aggregate_kg_error_per_reading:"0.000000",lower_supported_diversion_pct:null,
  strictly_exceeds_20_pct:false,indeterminate_reason:"unknown"};
 assert.match(summarizeMethodCheck(f).notes.join(" "),/prevents a numerical lower bound/);
});
test("rounded threshold uses exact declared status without false contradictions",()=>{
 const r=fixture();r.adjusted_scale_case.lower_supported_diversion_pct="20.000000";
 assert.match(summarizeMethodCheck(r).notes.join(" "),/rounded/);
 r.strict_20_pct_supported_as_arithmetic_only=false;r.adjusted_scale_case.strictly_exceeds_20_pct=false;
 r.review_blockers=["below"];assert.match(summarizeMethodCheck(r).message,/does not clear/);
 r.adjusted_scale_case.lower_supported_diversion_pct="20.000001";
 assert.throws(()=>summarizeMethodCheck(r),/status disagree/);
});
test("superseded scale math cannot render even with a consistent declared status",()=>{
 const current=fixture(),old={...current,schema:"secondpass-ordered-scale-review-v1"};
 assert.throws(()=>summarizeMethodCheck(old),/matching ordered/);
 delete current.scale_arithmetic;
 assert.throws(()=>summarizeMethodCheck(current),/matching ordered/);
});
