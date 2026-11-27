const assert=require("node:assert/strict"),{test}=require("node:test");
const {summarizeRepeatPhoto:s}=require("../web/repeat-photo-review.js");
const sample=()=>({schema:"secondpass-tray-repeat-photo-advisory-v1",changed_rank:false,physical_identity_verified:false,
  capture_sha256:"b".repeat(64),count:24,candidate_pair_count:1,
  candidate_pairs:[{first:"MockA",second:"MockB",gradient_distance:7}],candidate_list_truncated:false});
test("repeat advisory never displays IDs or treats a candidate as physical proof",()=>{
 const r=sample(),a=s(r); assert.match(a.message,/1 candidate pair/);
 assert.match(a.notes.join(" "),/does not verify physical identity/);
 assert.doesNotMatch(JSON.stringify(a),/MockA|MockB/);
 r.candidate_pair_count=0;r.candidate_pairs=[];
 assert.match(s(r).message,/No candidate pairs reported/);
 assert.match(s(r).notes.join(" "),/does not rule out/);
});
test("advisory refuses invalid totals, impossible distance, identity proof and reversed duplicate pairs",()=>{
 for(const f of [
  r=>{r.candidate_pair_count=277},
  r=>{r.physical_identity_verified=true},
  r=>{r.candidate_pairs[0].gradient_distance=11},
  r=>{r.candidate_pairs.push({first:"MockB",second:"MockA",gradient_distance:4});r.candidate_pair_count=2},
  r=>{r.candidate_list_truncated=true},
 ]){const r=sample();f(r);assert.throws(()=>s(r),/report|pair/);}
});
const batch=()=>({schema:"secondpass-batch-repeat-photo-advisory-v1",rank_or_roster_changed:false,
   physical_identity_verified:false,plan_sha256:"b".repeat(64),tray_count:4,capture_records:24,
   cross_tray_pair_space:216,eligible_pairs_after_color_and_size:17,candidate_pair_count:1,
   candidate_pairs:[{first_tray:"PrivateA",second_tray:"PrivateB",first_id:"SecretX",second_id:"SecretY",gradient_distance:5}],
   candidate_list_truncated:false});
test("cross-tray viewer shows count and no identity or independence claim, or private aliases",()=>{
   const a=s(batch());assert.match(a.message,/1 cross-tray candidate pair/);
   assert.match(a.notes.join(" "),/24 photo records across 4 trays/);
   assert.match(a.notes.join(" "),/does not verify physical identity or tray independence/);
   assert.doesNotMatch(JSON.stringify(a),/Private|Secret/);
});
test("cross-tray viewer validates exact feasible bounds and malformed pair structure",()=>{
   for(const mutate of [
     r=>{r.cross_tray_pair_space=217},
     r=>{r.cross_tray_pair_space=0},
     r=>{r.eligible_pairs_after_color_and_size=0},
     r=>{r.candidate_pairs[0].second_tray="privatea"},
     r=>{r.candidate_pairs[0].second_id=[]},
     r=>{r.rank_or_roster_changed=true},
     r=>{r.candidate_list_truncated=true},
     r=>{r.candidate_pairs.push({first_tray:"PrivateB",first_id:"SecretY",second_tray:"PrivateA",second_id:"SecretX",gradient_distance:6});r.candidate_pair_count=2},
     r=>{r.tray_count=65},
   ]){const r=batch();mutate(r);assert.throws(()=>s(r),/report|pair/);}
});
test("cross-tray viewer accepts a reported maximum of 4096 and truncation of its display list",()=>{
   const r=batch();Object.assign(r,{tray_count:64,capture_records:4096,cross_tray_pair_space:8257536,
    eligible_pairs_after_color_and_size:3090442,candidate_pair_count:1152913,candidate_list_truncated:true,
    candidate_pairs:Array.from({length:160},(_,i)=>({first_tray:"PrivateA",second_tray:"PrivateB",
      first_id:"SecretX",second_id:"SecretY"+i,gradient_distance:5}))});
   assert.match(s(r).message,/1152913 cross-tray candidate pairs/);
   assert.match(s(r).notes.join(" "),/lists 160 pairs/);
});
test("distinct case-sensitive photo IDs are accepted in the same tray",()=>{
   const r=batch();
   r.candidate_pairs.push({...r.candidate_pairs[0],first_id:"secretx"});
   r.candidate_pair_count=2;
   assert.match(s(r).message,/2 cross-tray candidate pairs/);
});
const neutral=require("../web/repeat-photo-review.js").summarizeNeutralSamples;
const reference=()=>({schema:"secondpass-sampled-neutral-reference-advisory-v1",plan_sha256:"a".repeat(64),
   rank_roster_or_labels_changed:false,field_diversion_verified:false,trays_checked:64,declared_samples_per_tray:13,
   samples_checked:832,trays_needing_capture_review:39,declared_relative_channel_drift_limit:"1/20",
   flag_counts_can_overlap:{reference_too_dark_or_clipped:13,reference_not_uniform:13,samples_drift:26},
   scope:"UNTRUSTED_SCRIPT_AND_TRAY_ID"});
test("sampled reference does not treat other moments as measured or render supplied copy",()=>{
   const value=neutral(reference());
   assert.match(value.message,/39 of 64/);
   assert.match(value.notes.join(" "),/832 reference photo samples/);
   assert.match(value.notes.join(" "),/lighting can change between samples/);
   assert.doesNotMatch(JSON.stringify(value),/UNTRUSTED/);
});
test("sampled reference rejects inconsistent counts, mutation claims, and infeasible tolerance",()=>{
 for(const f of [r=>{r.samples_checked++},r=>{r.declared_samples_per_tray=4},r=>{r.rank_roster_or_labels_changed=true},
   r=>{r.declared_relative_channel_drift_limit="9/20"},r=>{r.field_diversion_verified=true},
   r=>{r.flag_counts_can_overlap.samples_drift=41},r=>{r.flag_counts_can_overlap={samples_drift:20}},
   r=>{r.trays_needing_capture_review=64}]){
  const v=reference();f(v);assert.throws(()=>neutral(v),/original/);
 }
});
