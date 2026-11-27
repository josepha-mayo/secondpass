const test=require("node:test"),assert=require("node:assert/strict");
const verify=require("../web/repeat-photo-review.js").summarizeBlindCaptureScreen;
const h="a".repeat(64);
function real(){return {schema:"secondpass-blind-capture-screen-report-v1",capture_manifest_sha256:h,draw_sha256:h,
 outcome_ledger_sha256:h,review_packet_sha256:h,rank_roster_or_labels_changed:false,field_capture_clearance:false,
 planned_population:3101,booked_reviews:62,outcomes:{confirmed_issue:0,no_clear_issue:49,ambiguous:9,unavailable:4}};}
test("zero findings cannot clear the lot; ambiguous and unavailable stay separate",()=>{
 const x=real();x.scope="<unsafe supplied markup>";
 const r=verify(x);
 assert.match(r.message,/No confirmed findings.*does not clear/);
 assert.match(r.notes.join(" "),/62 photos booked from 3101.*58 available.*9 ambiguous.*4 unavailable/);
 assert.doesNotMatch(JSON.stringify(r),/unsafe|aaaaaa/);
});
test("no results for malformed pins, incomplete counts or clearance assertions",()=>{
 for(const [k,v] of Object.entries({review_packet_sha256:"wrong",field_capture_clearance:true,
   booked_reviews:63,outcomes:{confirmed_issue:0,no_clear_issue:52,ambiguous:9}})){
 const x=real();x[k]=v;assert.throws(()=>verify(x),/original complete/);
 }
});

test("recompute the exact two-review cross-tab, not an approval",()=>{
 const f=require("../web/repeat-photo-review.js").summarizeBlindCaptureAgreement;
 const k=["confirmed_issue","no_clear_issue","ambiguous","unavailable"];
 const m=Object.fromEntries(k.map(a=>[a,Object.fromEntries(k.map(b=>[b,0]))]));
 m.confirmed_issue.confirmed_issue=1;m.no_clear_issue.ambiguous=1;m.unavailable.no_clear_issue=1;m.ambiguous.ambiguous=1;
 const x={schema:"secondpass-blind-capture-review-agreement-v1",capture_manifest_sha256:h,draw_sha256:h,review_packet_sha256:h,
 left_ledger_sha256:h,right_ledger_sha256:"9".repeat(64),booked_reviews:4,
 rank_roster_or_labels_changed:false,field_capture_clearance:false,ledgers_have_identical_bytes:false,
 photos_needing_separate_confirmation:3,both_reported_confirmed_issue:1,both_reported_no_clear_issue:0,
 different_recorded_outcomes:2,at_least_one_unavailable:1,at_least_one_ambiguous:2,review_outcome_matrix:m};
 assert.match(f(x).message,/3 photos.*unresolved/);
 assert.match(f(x).notes.join(" "),/2 different outcomes.*do not establish independent.*No field clearance/);
 x.at_least_one_ambiguous=3;
 assert.throws(()=>f(x),/original complete/);
});
