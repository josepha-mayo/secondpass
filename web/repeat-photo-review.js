(function(host){
 "use strict";
 const id=/^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
 const hash=/^[a-f0-9]{64}$/;
 const whole=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
 const token=v=>typeof v==="string"&&id.test(v);
 const pairs=n=>n*(n-1)/2;
 function crossBounds(n,k){
    const remainder=n-k,full=Math.floor(remainder/1023),last=remainder%1023;
    const equal=Math.floor(n/k),extra=n%k;
    return [pairs(n)-full*pairs(1024)-pairs(last+1),
            pairs(n)-extra*pairs(equal+1)-(k-extra)*pairs(equal)];
 }
 function summarizeBatchRepeatPhoto(x){
    if(x.rank_or_roster_changed!==false||x.physical_identity_verified!==false||
       typeof x.plan_sha256!=="string"||!hash.test(x.plan_sha256)||
       !whole(x.tray_count,2,64)||!whole(x.capture_records,x.tray_count,Math.min(4096,1024*x.tray_count))||
       !whole(x.cross_tray_pair_space,...crossBounds(x.capture_records,x.tray_count))||
       !whole(x.eligible_pairs_after_color_and_size,0,x.cross_tray_pair_space)||
       !whole(x.candidate_pair_count,0,x.eligible_pairs_after_color_and_size)||!Array.isArray(x.candidate_pairs)||
       x.candidate_list_truncated!==(x.candidate_pair_count>160)||x.candidate_pairs.length!==Math.min(160,x.candidate_pair_count))
      throw new Error("Use an original SecondPass cross-tray repeat-photo advisory report.");
    const seen=new Set(), trays=new Map();
    const endpoint=(name,photo)=>{
       const key=name.toLowerCase(), prior=trays.get(key);
       if(prior&&prior.name!==name)throw new Error("The candidate pair tray names are inconsistent.");
       const entry=prior||{name,photos:new Set()};
       entry.photos.add(photo);
       trays.set(key,entry);
       return key+":"+photo;
    };
    for(const p of x.candidate_pairs){
       if(!p||![p.first_tray,p.second_tray,p.first_id,p.second_id].every(token)||
          p.first_tray.toLowerCase()===p.second_tray.toLowerCase()||!whole(p.gradient_distance,0,10))
         throw new Error("The cross-tray candidate pair is inconsistent.");
       const one=endpoint(p.first_tray,p.first_id),two=endpoint(p.second_tray,p.second_id);
       const key=[one,two].sort().join("/");
       if(seen.has(key))throw new Error("The report contains repeated cross-tray candidate pairs.");
       seen.add(key);
    }
    const listedPhotoCount=Array.from(trays.values()).reduce((a,t)=>a+t.photos.size,0);
    if(trays.size>x.tray_count||[...trays.values()].some(t=>t.photos.size>1024)||
       listedPhotoCount+x.tray_count-trays.size>x.capture_records)
      throw new Error("The cross-tray report lists more trays or photos than were checked.");
    const n=x.candidate_pair_count;
    const notes=[
      x.capture_records+" photo records across "+x.tray_count+" trays checked for close visual matches. This does not verify physical identity or tray independence.",
      "Different fragments can look alike. No match does not rule out repeat records.",
      "No labels, ranks or booked rows were changed."
    ];
    if(n)notes.push("Use the original local report for candidate IDs. This viewer does not display them.");
    if(x.candidate_list_truncated)notes.push("The local report lists 160 pairs and counts the rest.");
    return {message:n ? n+" cross-tray candidate pair"+(n===1?"":"s")+" to review." : "No cross-tray candidate pairs reported.",notes};
 }
 function summarizeRepeatPhoto(x){
    if(x?.schema==="secondpass-batch-repeat-photo-advisory-v1")return summarizeBatchRepeatPhoto(x);
    if(x?.schema!=="secondpass-tray-repeat-photo-advisory-v1"||x.changed_rank!==false||x.physical_identity_verified!==false||
       typeof x.capture_sha256!=="string"||!hash.test(x.capture_sha256)||!whole(x.count,1,1024)||
       !whole(x.candidate_pair_count,0,x.count*(x.count-1)/2)||!Array.isArray(x.candidate_pairs)||
       x.candidate_list_truncated!==(x.candidate_pair_count>160)||x.candidate_pairs.length!==Math.min(160,x.candidate_pair_count))
      throw new Error("Use an original SecondPass repeat-photo advisory report.");
    const seen=new Set();
    for(const p of x.candidate_pairs){
      if(!p||typeof p.first!=="string"||typeof p.second!=="string"||!id.test(p.first)||!id.test(p.second)||
         p.first===p.second||!whole(p.gradient_distance,0,10))
        throw new Error("The candidate-pair summary is inconsistent.");
      const k=p.first<p.second?p.first+":"+p.second:p.second+":"+p.first;
      if(seen.has(k))throw new Error("The candidate-pair summary contains repeated pairs.");
      seen.add(k);
    }
    const n=x.candidate_pair_count;
    const notes=[x.count+" photo records checked for close visual matches. This does not verify physical identity.",
      "Different fragments can look alike. No match does not rule out repeat records.",
      "No labels, ranks or booked rows were changed."];
    if(n)notes.push("Use the original local report for candidate IDs. This viewer does not display them.");
    if(x.candidate_list_truncated)notes.push("The local report lists 160 pairs and counts the rest.");
    return {message:n ? n+" candidate pair"+(n===1?"":"s")+" to review." : "No candidate pairs reported.",notes};
 }
 function summarizeNeutralSamples(x){
    const fail=()=>{throw new Error("Use an original, complete SecondPass sampled reference advisory.");};
    if(x?.schema!=="secondpass-sampled-neutral-reference-advisory-v1"||
       typeof x.plan_sha256!=="string"||!hash.test(x.plan_sha256)||
       x.rank_roster_or_labels_changed!==false||x.field_diversion_verified!==false||
       !whole(x.trays_checked,1,64)||![3,5,9,13].includes(x.declared_samples_per_tray)||
       x.samples_checked!==x.trays_checked*x.declared_samples_per_tray||
       !whole(x.trays_needing_capture_review,0,x.trays_checked))fail();
    const counts=x.flag_counts_can_overlap,n=x.trays_needing_capture_review;
    const keys=["reference_too_dark_or_clipped","reference_not_uniform","samples_drift"];
    if(!counts||Array.isArray(counts)||typeof counts!=="object"||Object.keys(counts).length!==3||
       !keys.every(k=>whole(counts[k],0,n))||keys.reduce((a,k)=>a+counts[k],0)<n)fail();
    const t=x.declared_relative_channel_drift_limit;
    if(typeof t!=="string"||!(/^[1-9][0-9]{0,5}\/[1-9][0-9]{0,6}$/).test(t))fail();
    const [a,b]=t.split("/").map(Number);
    if(a*4>b||b>1000000)fail();
    return {message:n ? n+" of "+x.trays_checked+" trays had reference sample flags." :
                        "No flags in the recorded reference samples.",
            notes:[x.samples_checked+" reference photo samples across "+x.trays_checked+" trays.",
                   counts.reference_too_dark_or_clipped+" trays with dark or clipped sample; "+
                   counts.reference_not_uniform+" with uneven sample; "+counts.samples_drift+" with relative channel drift. Counts can overlap.",
                   "Important: lighting can change between samples. This does not verify sensor calibration, capture time, or field results.",
                   "No ranks, rosters, labels or weights were changed."]};
 }
 function summarizeReferenceOrder(x){
    const fail=()=>{throw new Error("Use an original, complete SecondPass capture timing report.");};
    if(x?.schema!=="secondpass-reference-work-order-conformance-v1"||
       ![x.work_order_sha256,x.reported_capture_ledger_sha256].every(v=>typeof v==="string"&&hash.test(v))||
       x.rank_roster_or_labels_changed!==false||x.field_diversion_verified!==false||
       !whole(x.trays_checked,1,64)||!whole(x.reported_capture_events,3,832)||
       !whole(x.max_reported_gap_ms,1,86400000)||!whole(x.declared_max_reported_gap_ms,1,86400000))fail();
    const n=x.trays_checked,q=x.reported_capture_events/n;
    const all=x.trays_with_any_reported_deviation,long=x.trays_with_reported_gap_over_limit;
    const start=x.trays_with_reported_start_count_deviation,end=x.trays_with_reported_end_count_deviation;
    const mid=x.trays_with_reported_interior_count_deviation,t=x.reported_capture_events_at_unplanned_counts;
    const gaps=x.reported_gaps_over_declared_limit;
    if(![3,5,9,13].includes(q)||![long,start,end,mid,all].every(v=>whole(v,0,n))||
       !whole(all,Math.max(long,start,end,mid),long+start+end+mid)||
       !whole(t,start+end+mid,start+end+(q-2)*mid)||
       !whole(gaps,long,long*(q-1))||(gaps>0)!==(x.max_reported_gap_ms>x.declared_max_reported_gap_ms))fail();
    return {message:all ? all+" of "+n+" trays had a reported schedule deviation." :
                        "No deviations in the recorded schedule.",
            notes:[x.reported_capture_events+" recorded capture points across "+n+" trays.",
                   t+" recorded photos taken at unplanned piece counts; "+gaps+" reported gaps over the declared limit.",
                   "Longest reported gap: "+x.max_reported_gap_ms+" ms. Declared limit: "+x.declared_max_reported_gap_ms+" ms.",
                   "This checks supplied records against the work order. It does not verify a clock, chronology, lighting, or any field outcome. No ranks or records were changed."]};
 }
 function summarizeReferenceTimingOrPair(x){
    if(x?.schema!=="secondpass-reference-capture-audit-pair-v1")return summarizeReferenceOrder(x);
    const p=x.recorded_sample_review,t=x.reported_timing_review;
    if(!p||!t||typeof x.work_order_sha256!=="string"||!hash.test(x.work_order_sha256)||
       [p.matched_work_order_sha256,t.work_order_sha256].some(h=>h!==x.work_order_sha256)||
       p.trays_checked!==t.trays_checked||p.samples_checked!==t.reported_capture_events||
       x.rank_roster_or_labels_changed!==false||x.field_diversion_verified!==false||
       (Object.prototype.hasOwnProperty.call(x,"practice_data_generated")&&x.practice_data_generated!==true))
       throw new Error("The combined report does not match one booked capture plan.");
    const sample=summarizeNeutralSamples(p),timing=summarizeReferenceOrder(t);
    return {message:(x.practice_data_generated?"Synthetic software practice only. ":"")+timing.message+" "+sample.message,
            notes:[...timing.notes.slice(0,3),...sample.notes.slice(1,3),
             "Reports share a booked roster only. A matched roster does not link an image to an actual time or identify the cause of a flag.",
             "No ranks or records were changed."]};
 }
 function summarizeBlindCaptureScreen(x){
    const finish=()=>{throw new Error("Use an original complete SecondPass random capture review.");};
    if(x?.schema!=="secondpass-blind-capture-screen-report-v1"||
       ![x.capture_manifest_sha256,x.draw_sha256,x.outcome_ledger_sha256].every(v=>typeof v==="string"&&hash.test(v))||
       (Object.prototype.hasOwnProperty.call(x,"review_packet_sha256")&&(typeof x.review_packet_sha256!=="string"||!hash.test(x.review_packet_sha256)))||
       x.rank_roster_or_labels_changed!==false||x.field_capture_clearance!==false||
       !whole(x.planned_population,1,10000)||!whole(x.booked_reviews,1,x.planned_population))finish();
    const o=x.outcomes, k=["confirmed_issue","no_clear_issue","ambiguous","unavailable"];
    if(!o||Array.isArray(o)||typeof o!=="object"||Object.keys(o).length!==4||
       !k.every(j=>whole(o[j],0,x.booked_reviews))||k.reduce((a,j)=>a+o[j],0)!==x.booked_reviews)finish();
    return {message:o.confirmed_issue ? o.confirmed_issue+" confirmed finding(s) in the recorded review." :
                      "No confirmed findings recorded. This does not clear the lot.",
            notes:[x.booked_reviews+" photos booked from "+x.planned_population+" files; "+
                (x.booked_reviews-o.unavailable)+" available for review.",
                o.no_clear_issue+" with no clear issue; "+o.ambiguous+" ambiguous; "+o.unavailable+" unavailable.",
                "Supplied reviewer records do not estimate defect prevalence or establish that unreviewed photos are usable.",
                "No ranks or records were changed."]};
 }
 function summarizeBlindCaptureAgreement(x){
    const fail=()=>{throw new Error("Use an original complete SecondPass capture review comparison.");};
    if(x?.schema!=="secondpass-blind-capture-review-agreement-v1"||
       ![x.capture_manifest_sha256,x.draw_sha256,x.review_packet_sha256,x.left_ledger_sha256,x.right_ledger_sha256].every(v=>typeof v==="string"&&hash.test(v))||
       x.ledgers_have_identical_bytes!==(x.left_ledger_sha256===x.right_ledger_sha256)||
       !whole(x.booked_reviews,1,10000)||x.rank_roster_or_labels_changed!==false||x.field_capture_clearance!==false)fail();
    const k=["confirmed_issue","no_clear_issue","ambiguous","unavailable"],m=x.review_outcome_matrix;
    let total=0,conflict=0,missing=0,ambiguity=0;
    if(!m||typeof m!=="object"||Object.keys(m).length!==k.length)fail();
    for(const a of k){
      if(!m[a]||typeof m[a]!=="object"||Object.keys(m[a]).length!==k.length)fail();
      for(const b of k){
        const z=m[a][b];if(!whole(z,0,x.booked_reviews))fail();
        total+=z;if(a!==b)conflict+=z;
        if(a==="ambiguous"||b==="ambiguous")ambiguity+=z;
        if(a==="unavailable"||b==="unavailable")missing+=z;
      }
    }
    const issues=m.confirmed_issue.confirmed_issue,no=m.no_clear_issue.no_clear_issue,both=total-issues-no;
    if(total!==x.booked_reviews||x.photos_needing_separate_confirmation!==both||
       x.both_reported_confirmed_issue!==issues||x.both_reported_no_clear_issue!==no||
       x.different_recorded_outcomes!==conflict||x.at_least_one_unavailable!==missing||
       x.at_least_one_ambiguous!==ambiguity||(x.ledgers_have_identical_bytes&&conflict))fail();
    return {message:both+" photos have unresolved or unavailable review records.",
            notes:[issues+" issue(s) reported in both ledgers; "+no+" with no clear issue in both.",
              conflict+" different outcomes, "+ambiguity+" with an ambiguous response, "+missing+" unavailable to one or both. Counts can overlap.",
              x.ledgers_have_identical_bytes?"The ledgers have identical bytes. This cannot establish separate reviews.":"Different recorded bytes do not establish independent reviewers.",
              "No field clearance and no rank changes."]};
 }
 function summarizeBlindCaptureAny(x){
    return x?.schema==="secondpass-blind-capture-review-agreement-v1"?summarizeBlindCaptureAgreement(x):summarizeBlindCaptureScreen(x);
 }
 if(typeof module==="object"&&module.exports)module.exports={summarizeRepeatPhoto,summarizeNeutralSamples,summarizeReferenceOrder,summarizeReferenceTimingOrPair,summarizeBlindCaptureScreen,summarizeBlindCaptureAgreement,summarizeBlindCaptureAny};
 if(host?.SecondPassWireVerifiedReport)host.SecondPassWireVerifiedReport("#blind-screen-review",summarizeBlindCaptureAny,
    "Choose the random review report after entering its recorded file hash."," Advisory only.");
 if(host?.SecondPassWireVerifiedReport)host.SecondPassWireVerifiedReport("#reference-order-review",summarizeReferenceTimingOrPair,
    "Choose the capture timing report after entering its recorded file hash."," Advisory only.");
 if(host?.SecondPassWireVerifiedReport)host.SecondPassWireVerifiedReport("#neutral-sample-review",summarizeNeutralSamples,
    "Choose the sampled reference report after entering its recorded file hash."," Advisory only.");
 if(host?.SecondPassWireVerifiedReport)host.SecondPassWireVerifiedReport("#repeat-photo-review",summarizeRepeatPhoto,
    "Choose the repeat-photo report after entering its recorded file hash."," Advisory only.");
})(typeof globalThis!=="undefined"?globalThis:null);
