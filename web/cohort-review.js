(function(host){
 "use strict";
 const SHA=/^[a-f0-9]{64}$/;
 const within=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
 const hash=s=>typeof s==="string"&&SHA.test(s);
 function mass(s){
   if(typeof s!=="string"||s.length>270||!/^\d+(?:\.\d+)?$/.test(s))throw new Error("The cohort has invalid mass arithmetic.");
   const [a,b=""]=s.split(".");
   return [BigInt(a+b),b.length];
 }
 function combine(x,y){
   const a=mass(x),b=mass(y),u=Math.max(a[1],b[1]);
   return [a[0]*10n**BigInt(u-a[1]),b[0]*10n**BigInt(u-b[1])];
 }
 function pctMatches(l,r,p){
   if(typeof p!=="string"||p.length>260||!/^-?\d+\.\d{8}$/.test(p))return false;
   const [base,left]=combine(l,r);
   if(base<=0n)return false;
   const units=BigInt(p.replace(".",""));
   const numerator=10000000000n*(base-left);
   const pos=(units*base-numerator);
   const error=2n*(pos<0n?-pos:pos);
   return error<base||error===base&&units%2n===0n;
 }
 function gate(q,threshold){
   if(q?.status==="unavailable")return {pass:false,available:false};
   if(q?.status!=="scored"||q.threshold_pct!==threshold||typeof q.target_gate!=="boolean"||
      typeof q.non_target_gate!=="boolean"||q.pass!==(q.target_gate&&q.non_target_gate))
     throw new Error("The per-tray gate report has inconsistent data.");
   return {pass:q.pass,available:true};
 }
 function summarizeCohort(value){
   if(value?.schema!=="secondpass-checked-cohort-v1"||
      value.independence_verified!==false||value.field_diversion_verified!==false||
      !["synthetic","user-supplied"].includes(value.label_provenance_as_declared)||
      !["plan_sha256","batch_receipt_sha256","independently_recorded_label_plan_sha256"].every(k=>hash(value[k]))||
      !within(value.cohort_size,1,64)||!Array.isArray(value.trays)||value.trays.length!==value.cohort_size||
      (value.all_members_adjudicated!==undefined&&value.all_members_adjudicated!==true))
     throw new Error("Use a complete, checked SecondPass multi-tray report.");
   let picks=0,pieces=0,passing=0,unavailable=0;
   const seen=new Set();
   const ids=new Set();
   const review=value.all_members_adjudicated===true;
   for(const t of value.trays){
     if(!t||!hash(t.report_sha256)||seen.has(t.report_sha256)||
        typeof t.declared_tray!=="string"||!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(t.declared_tray)||ids.has(t.declared_tray.toLowerCase())||
        !within(t.n,1,10000)||t.picks!==Math.floor((t.n+2)/5)||
        review&&(!hash(t.adjudication_receipt_sha256)||t.blind_assignment_rebuilt_from_frozen_rank!==true))
       throw new Error("The report has missing, duplicate or inconsistent tray data.");
     seen.add(t.report_sha256);ids.add(t.declared_tray.toLowerCase());
     picks+=t.picks;pieces+=t.n;
     const combined=[gate(t.gates?.nominal,20),gate(t.gates?.miss_1,15),gate(t.gates?.miss_2,15)];
     if(combined.every(x=>x.pass))passing++;
     if(combined.some(x=>!x.available))unavailable++;
   }
   if(pieces>100000)throw new Error("The multi-tray report exceeds its checked piece limit.");
   const stress=value.cohort_two_total_misses;
   if(!stress||!["scored","unavailable"].includes(stress.status)||
      !within(stress.chosen_total_misses,0,2)||!within(stress.affected_tray_count,0,2)||
      stress.affected_tray_count>stress.chosen_total_misses||
      Boolean(stress.affected_tray_count)!==Boolean(stress.chosen_total_misses)||
      !within(stress.eligible_one_miss_trays,0,value.cohort_size)||
      !within(stress.eligible_two_miss_trays,0,stress.eligible_one_miss_trays)||
      stress.affected_tray_count>stress.eligible_one_miss_trays||
      (stress.chosen_total_misses===2&&stress.affected_tray_count===1&&stress.eligible_two_miss_trays===0))
     throw new Error("The report has inconsistent cohort miss counts.");
   const [base]=combine(stress.baseline_target_left_g,stress.worst_challenger_target_left_g);
   if(stress.status==="scored"? !pctMatches(stress.baseline_target_left_g,stress.worst_challenger_target_left_g,stress.pooled_target_left_reduction_pct):
      base!==0n||stress.pooled_target_left_reduction_pct!==null)
     throw new Error("The cohort remainder and reported reduction disagree.");
   const nominal=value.paired_comparisons?.nominal;
   if(!nominal||!["scored","unavailable"].includes(nominal.status))
     throw new Error("The checked nominal comparison is missing.");
   if(nominal.status==="scored"){
     const [x,z]=combine(nominal.baseline_target_left_g,stress.baseline_target_left_g);
     const [n,w]=combine(nominal.challenger_target_left_g,stress.worst_challenger_target_left_g);
     if(stress.status!=="scored"||x!==z||w<n||stress.chosen_total_misses===0&&w!==n)
       throw new Error("The nominal and stressed cohort remainders disagree.");
   }
   const msg="Checked "+value.cohort_size+" trays and "+picks+" fixed inspection picks.";
   const notes=[passing+" of "+value.cohort_size+" trays passed all per-tray checks."];
   if(unavailable)notes.push(unavailable+" trays had at least one unavailable check.");
   if(stress.status==="scored"){
     const pct=stress.pooled_target_left_reduction_pct;
     notes.push("Across the batch, the worst result with at most two missed pieces was "+
                pct.replace(/^-/,"").replace(/0+$/,"").replace(/\.$/,"")+"% "+(pct[0]==="-"?"more":"less")+" target mass left.");
     notes.push("This batch-wide figure does not replace the per-tray checks.");
   }else notes.push("The batch-wide reduction is unavailable: its baseline remainder is zero.");
   if(review)notes.push("Every tray’s blind label recheck was confirmed against the original ranking.");
   if(value.label_provenance_as_declared==="synthetic")notes.push("Generated software rehearsal only.");
   return {message:msg,notes};
 }
 if(typeof module==="object"&&module.exports)module.exports={summarizeCohort,pctMatches};
 if(host?.SecondPassWireVerifiedReport)host.SecondPassWireVerifiedReport("#cohort-review",summarizeCohort,
    "Choose the matching multi-tray report after entering the hash.",
    " Not an independent or field result.");
})(typeof globalThis!=="undefined"?globalThis:null);
