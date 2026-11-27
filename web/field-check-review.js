(function(host){
 "use strict";
 const SHA=/^[a-f0-9]{64}$/;
 const prefix=["plan_sha256","run_order_sha256","scale_error_record_sha256","ledger_sha256","segments_sha256"];
 const SHOWN=/^-?\d{1,260}\.\d{6}$/;
 const boundary=20000000n;
 function summarizeMethodCheck(r){
   if(r?.schema!=="secondpass-ordered-scale-review-v2"||r.scale_arithmetic!=="pooled-signed-residuals-v2"||r.field_diversion_verified!==false||
      !prefix.every(x=>typeof r[x]==="string"&&SHA.test(r[x]))||
      !["rehearsal","declared-field"].includes(r.declared_purpose)||
      !["recorded_instrument_reference","rehearsal_assumption"].includes(r.bound_basis_as_declared)||
      r.bound_basis_as_declared==="rehearsal_assumption"&&r.declared_purpose!=="rehearsal"||
      !Array.isArray(r.review_blockers)||r.review_blockers.length>128||
      r.review_blockers.some(x=>typeof x!=="string"||!x||x.length>1024)||
      typeof r.strict_20_pct_supported_as_arithmetic_only!=="boolean"||
      typeof r.aggregate_error_kg_per_record!=="string"||
      !SHOWN.test(r.aggregate_error_kg_per_record)||r.aggregate_error_kg_per_record.startsWith("-"))
     throw new Error("Use a matching ordered SecondPass method-check report.");
   const notes=[r.declared_purpose==="rehearsal"?"Generated rehearsal. No physical trial was measured.":
             "Declared field records. Neither the records nor the outcome have been independently verified."];
   const a=r.adjusted_scale_case;
   if(a===null){
     if(r.strict_20_pct_supported_as_arithmetic_only||!r.review_blockers.length)
       throw new Error("The status disagrees with the missing arithmetic result.");
     notes.push("Review run order, operator time or mass accounting in the original report.");
     return {message:"Pooled result withheld.",notes};
   }
   if(!a||typeof a.strictly_exceeds_20_pct!=="boolean"||
      a.strictly_exceeds_20_pct!==r.strict_20_pct_supported_as_arithmetic_only||
      a.aggregate_kg_error_per_reading!==r.aggregate_error_kg_per_record)
      throw new Error("The scale allowance or threshold status is inconsistent.");
   if(a.indeterminate_reason!==null){
     if(typeof a.indeterminate_reason!=="string"||!a.indeterminate_reason||a.indeterminate_reason.length>1024||
        a.strictly_exceeds_20_pct||a.lower_supported_diversion_pct!==null||!r.review_blockers.length)
       throw new Error("The indeterminate scale result is inconsistent.");
     notes.push("The recorded scale allowance prevents a numerical lower bound.");
     return {message:"Pooled result withheld.",notes};
   }
   const x=a.lower_supported_diversion_pct;
   if(typeof x!=="string"||!SHOWN.test(x))throw new Error("The reported scale-adjusted value is invalid.");
   const shown=BigInt(x.replace(".",""));
   if(shown>100000000n||a.strictly_exceeds_20_pct&&(shown<boundary||r.review_blockers.length>0)||
      !a.strictly_exceeds_20_pct&&(shown>boundary||!r.review_blockers.length))
     throw new Error("The displayed value and threshold status disagree.");
   const v=x.replace(/0+$/,"").replace(/\.$/,"");
   notes.push("Scale-adjusted lower bound from these records: "+v+"%.");
   if(shown===boundary)notes.push("The displayed value was rounded; the threshold status uses the original arithmetic.");
   return {message:a.strictly_exceeds_20_pct?"Recorded arithmetic clears the 20% threshold.":
                        "Recorded arithmetic does not clear the 20% threshold.",notes};
 }
 function wireGeneratedExamples(){
   const demo=host?.document?.querySelector("#field-check-practice");
   const examples=host?.SecondPassFieldGeneratedExamples;
   if(!demo||!examples)return;
   const select=["aligned","below-threshold","wrong-order"];
   const detail=demo.querySelector("#field-example-status");
   const notes=demo.querySelector("#field-example-notes");
   if(!detail||!notes)return;
   const exportPanel=demo.querySelector("#field-example-retry");
   const hashField=demo.querySelector("#field-example-pin-display");
   const save=demo.querySelector("#field-example-save");
   const files=host?.SecondPassFieldPracticeProofs;
   let selected=null;
   if(save)save.addEventListener("click",()=>{
     const page=host.document?.body,urls=host.URL,builder=host.Blob;
     if(!selected||!page||typeof urls?.createObjectURL!=="function"||typeof builder!=="function"){
       detail.textContent="This view could not save a local file.";
       return;
     }
     const href=urls.createObjectURL(new builder([files[selected].report_ascii],{type:"application/json"}));
     try{
       const a=host.document.createElement("a");
       a.href=href;a.download="SecondPass-generated-"+selected+".json";
       page.appendChild(a);
       try{a.click();} finally{a.remove();}
     } finally{
       if(typeof host.setTimeout==="function")host.setTimeout(()=>urls.revokeObjectURL(href),1000);
       else urls.revokeObjectURL(href);
     }
   });
   for(const name of select){
     const button=demo.querySelector("#field-example-"+name);
     if(!button) continue;
     button.addEventListener("click",()=>{
       while(notes.firstChild)notes.removeChild(notes.firstChild);
       selected=null;
       if(exportPanel)exportPanel.hidden=true;
       if(hashField)hashField.value="";
       try{
         const sample=examples[name];
         if(sample?.declared_purpose!=="rehearsal")throw new Error("Expected a generated example.");
         const result=summarizeMethodCheck(sample);
         detail.textContent="Generated example: "+result.message;
         const f=files?.[name];
         if(f?.scope==="synthetic"&&typeof f.report_ascii==="string"&&SHA.test(f.report_sha256)&&exportPanel&&hashField){
           selected=name;hashField.value=f.report_sha256;exportPanel.hidden=false;
         }
         for(const message of result.notes){
           const item=host.document.createElement("li");
           item.textContent=message;
           notes.appendChild(item);
         }
       }catch{detail.textContent="This generated example could not be checked.";}
     });
   }
 }
 if(typeof module==="object"&&module.exports)module.exports={summarizeMethodCheck};
 if(host?.SecondPassWireVerifiedReport)host.SecondPassWireVerifiedReport("#field-check-review",summarizeMethodCheck,
    "Choose the matching method-check report after entering the hash.",
    " Not independently measured field performance.");
 wireGeneratedExamples();
})(typeof globalThis!=="undefined"?globalThis:null);
