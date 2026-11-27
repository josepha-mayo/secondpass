const assert=require("node:assert/strict"),test=require("node:test");
const read=require("../web/repeat-photo-review.js").summarizeReferenceOrder;
function record(){return {schema:"secondpass-reference-work-order-conformance-v1",work_order_sha256:"a".repeat(64),
 reported_capture_ledger_sha256:"c".repeat(64),rank_roster_or_labels_changed:false,field_diversion_verified:false,
 trays_checked:64,reported_capture_events:832,max_reported_gap_ms:15001,declared_max_reported_gap_ms:15000,
 reported_capture_events_at_unplanned_counts:4,reported_gaps_over_declared_limit:5,
 trays_with_reported_gap_over_limit:3,trays_with_reported_start_count_deviation:1,
 trays_with_reported_end_count_deviation:0,trays_with_reported_interior_count_deviation:2,trays_with_any_reported_deviation:4};}
test("timing counts display only after consistency validation",()=>{
 const a=record();a.malicious_markup="<b>ignored</b>";
 const out=read(a);
 assert.match(out.message,/4 of 64 trays/);
 assert.match(out.notes.join(" "),/832 recorded.*5 reported gaps.*15001 ms.*does not verify/);
 assert.doesNotMatch(JSON.stringify(out),/<b>|aaaaaa/);
});
test("reject contradictory coverage, schedule or outcome metadata",()=>{
 for(const [k,v] of Object.entries({reported_capture_events:831,max_reported_gap_ms:15000,
  trays_with_any_reported_deviation:2,reported_capture_events_at_unplanned_counts:2,
  reported_gaps_over_declared_limit:2,work_order_sha256:"bad",field_diversion_verified:true})){
  const x=record();x[k]=v;
  assert.throws(()=>read(x),/complete SecondPass/);
 }
});

test("paired report keeps sample and timing evidence separate",()=>{
 const pair=require("../web/repeat-photo-review.js").summarizeReferenceTimingOrPair;
 const t=record();
 const samples={schema:"secondpass-sampled-neutral-reference-advisory-v1",plan_sha256:"b".repeat(64),
  matched_work_order_sha256:t.work_order_sha256,rank_roster_or_labels_changed:false,field_diversion_verified:false,
  trays_checked:64,declared_samples_per_tray:13,samples_checked:832,trays_needing_capture_review:3,
  flag_counts_can_overlap:{reference_too_dark_or_clipped:1,reference_not_uniform:0,samples_drift:2},
  declared_relative_channel_drift_limit:"1/20"};
 const data={schema:"secondpass-reference-capture-audit-pair-v1",work_order_sha256:t.work_order_sha256,
  recorded_sample_review:samples,reported_timing_review:t,rank_roster_or_labels_changed:false,field_diversion_verified:false};
 assert.match(pair(data).message,/4 of 64 trays.*3 of 64 trays/);
 assert.match(pair(data).notes.join(" "),/does not link an image to an actual time/);
 data.practice_data_generated=true;
 assert.match(pair(data).message,/^Synthetic software practice only/);
 data.practice_data_generated=false;
 assert.throws(()=>pair(data),/one booked capture plan/);
 data.practice_data_generated=true;
 samples.matched_work_order_sha256="d".repeat(64);
 assert.throws(()=>pair(data),/one booked capture plan/);
});
