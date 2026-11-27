const {test}=require("node:test");
const assert=require("node:assert/strict");
const {summarizeCohort,pctMatches}=require("../web/cohort-review.js");
const D="1".repeat(64);
function q(){
 const ok=t=>({status:"scored",threshold_pct:t,target_gate:true,non_target_gate:true,pass:true});
 return {schema:"secondpass-checked-cohort-v1",independence_verified:false,field_diversion_verified:false,
  label_provenance_as_declared:"synthetic",plan_sha256:D,batch_receipt_sha256:D,independently_recorded_label_plan_sha256:D,
  cohort_size:1,trays:[{report_sha256:D,declared_tray:"A",n:50,picks:10,gates:{nominal:ok(20),miss_1:ok(15),miss_2:{status:"unavailable"}}}],
  paired_comparisons:{nominal:{status:"scored",baseline_target_left_g:"100",challenger_target_left_g:"70"}},
  cohort_two_total_misses:{status:"scored",chosen_total_misses:1,affected_tray_count:1,
   eligible_one_miss_trays:1,eligible_two_miss_trays:0,baseline_target_left_g:"100",
   worst_challenger_target_left_g:"110",pooled_target_left_reduction_pct:"-10.00000000"}};
}
test("cohort renderer separates unavailable tray checks and signed pooled value",()=>{
 const out=summarizeCohort(q());
 assert.match(out.message,/1 trays and 10/);
 assert.match(out.notes.join(" "),/0 of 1 trays passed.*at least one unavailable.*10% more/);
 assert.doesNotMatch(JSON.stringify(out),/111111|declared_tray/);
});
test("refuse impossible pick counts, changed pooled arithmetic and untruthful adjudication",()=>{
 for(const [edit,match] of [
   [x=>x.trays[0].picks=9,/tray data/],
   [x=>x.cohort_two_total_misses.pooled_target_left_reduction_pct="-9.99999999",/remainder/],
   [x=>x.all_members_adjudicated=true,/tray data/],
   [x=>x.cohort_two_total_misses.chosen_total_misses=2,/miss counts/],
   [x=>x.paired_comparisons.nominal.challenger_target_left_g="120",/stressed cohort remainders disagree/],
   [x=>x.trays[0].gates.nominal.non_target_gate=false,/inconsistent data/]
 ]){
  const a=q();edit(a);assert.throws(()=>summarizeCohort(a),match);
 }
});
test("cohort calculation reconciles a half-even tie and long decimals",()=>{
 assert.equal(pctMatches("20000000000","19999999999","0.00000000"),true);
 assert.equal(pctMatches("20000000000","19999999999","0.00000001"),false);
 assert.equal(pctMatches("20000000000","19999999997","0.00000002"),true);
 assert.equal(pctMatches("100000000000000.000000000000001","100000000000000.000000000000001","0.00000000"),true);
});
test("viewer follows collector limits for case-insensitive tray names and total pieces",()=>{
 const a=q();
 a.cohort_size=2;
 a.trays.push({...a.trays[0],report_sha256:"2".repeat(64),declared_tray:"a"});
 assert.throws(()=>summarizeCohort(a),/duplicate or inconsistent/);
 const many=q();many.cohort_size=11;
 many.trays=Array.from({length:11},(_,i)=>({...many.trays[0],n:10000,picks:2000,declared_tray:"T"+i,report_sha256:i.toString(16).repeat(64)}));
 assert.throws(()=>summarizeCohort(many),/piece limit/);
});
