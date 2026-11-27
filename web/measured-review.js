(function(host){
 "use strict";
 const SHA=/^[a-f0-9]{64}$/;
 const LIMIT=1024*1024;
 const range=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
 function decimal(s){
   return typeof s==="string"&&s.length<=270&&/^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/.test(s);
 }
 function compareDecimal(a,b){
   let [x,y=""]=a.split("."),[z,t=""]=b.split(".");
   x=x.replace(/^0+/,"");z=z.replace(/^0+/,"");
   if(x.length!==z.length)return Math.sign(x.length-z.length);
   if(x!==z)return x<z?-1:1;
   const n=Math.max(y.length,t.length);
   y=y.padEnd(n,"0");t=t.padEnd(n,"0");
   return y===t?0:y<t?-1:1;
 }
 function summarizeMeasured(value){
   const r=value?.mass_repeat;
   if (!r||value.schema!=="secondpass-measured-adjudicated-replay-v1"||
       !SHA.test(typeof value.booked_plan_sha256==="string"?value.booked_plan_sha256:"")||
       value.weight_replacement!==false||value.independence_verified!==false||value.field_diversion_verified!==false||
       r.calibration_verified!==false||r.field_diversion_verified!==false||r.original_weights_replaced!==false||
       !range(r.enrolled,1,10000)||!range(r.sampled,1,r.enrolled)||!range(r.reference_readings,4,32)||
       r.reference_readings%2||!range(r.outside_repeat_tolerance,0,r.sampled)||
       !range(r.outside_reference_tolerance,0,r.reference_readings)||
       !["original_weights_sha256","blank_assignment_sha256","repeat_return_sha256","check_weights_sha256","check_readings_sha256"]
        .every(k=>typeof r[k]==="string"&&SHA.test(r[k]))||
       !["worst_repeat_difference_g","worst_reference_difference_g","piece_tolerance_g","reference_tolerance_g"]
        .every(k=>decimal(r[k]))) throw new Error("Use an original SecondPass measured replay report.");
   const piece=compareDecimal(r.worst_repeat_difference_g,r.piece_tolerance_g)>0;
   const ref=compareDecimal(r.worst_reference_difference_g,r.reference_tolerance_g)>0;
   const clear=!(piece||ref);
   if (piece!==!!r.outside_repeat_tolerance||ref!==!!r.outside_reference_tolerance||clear!==r.all_readings_within_declared_tolerances)
      throw new Error("The recorded tolerance results disagree.");
   const checked=value.checked_replay;
   if (!clear ? checked!==null :
       !checked || checked.adjudication_receipt_checked!==true || checked.blind_assignment_rebuilt_from_frozen_rank!==true ||
       checked.independence_verified!==false || checked.score?.n!==r.enrolled ||
       checked.score?.pick_budget!==Math.floor((r.enrolled+2)/5) ||
       !["synthetic","user-supplied"].includes(checked.score?.label_provenance_as_declared))
     throw new Error("The score does not agree with the weighing result.");
   const notes=[r.sampled+" of "+r.enrolled+" pieces checked against their first measurement.",
                r.reference_readings+" reference readings checked.",
                "Original weights were not changed."];
   if(piece)notes.push(r.outside_repeat_tolerance+" repeat measurements exceeded the booked tolerance.");
   if(ref)notes.push(r.outside_reference_tolerance+" reference readings exceeded the booked tolerance.");
   if(clear&&checked.score.label_provenance_as_declared==="synthetic")notes.push("Generated software rehearsal only.");
   return {message:clear?"Bookkeeping checks passed; replay available in the original report.":"Replay score withheld. Review the recorded readings.",notes};
 }
 async function verified(buffer,pin,digester,summarizer=summarizeMeasured){
   const p=typeof pin==="string"?pin.trim():"";
   if(!SHA.test(p)||!buffer||!range(buffer.byteLength,2,LIMIT))throw new Error("Choose one report under 1 MiB and enter its separately saved SHA-256.");
   if(typeof digester!=="function")throw new Error("This browser cannot verify file hashes. Review the original report locally.");
   const sum=Array.from(new Uint8Array(await digester("SHA-256",buffer)),b=>b.toString(16).padStart(2,"0")).join("");
   if(sum!==p)throw new Error("The file does not match the recorded report hash.");
   const text=new TextDecoder("utf-8",{fatal:true}).decode(buffer);
   const value=JSON.parse(text);
   const math=typeof module==="object"&&module.exports?require("./audit-math.js"):host.SecondPassAuditMath;
   if(math.hasRepeatedJsonFields(text))throw new Error("The matching report has repeated field names. Re-export the original report.");
   return summarizer(value);
 }
 function wireReport(root,summarizer,prompt,suffix){
 if(!host?.document)return;
 const panel=host.document.querySelector(root);
 if(!panel)return;
 const pin=panel.querySelector(root+"-pin");
 const file=panel.querySelector(root+"-file");
 const detail=panel.querySelector(root+"-status");
 const list=panel.querySelector(root+"-results");
 let latest=0;
 function reset(info){
   detail.textContent=info;
   while(list.firstChild)list.removeChild(list.firstChild);
 }
 pin.addEventListener("input",()=>{
    ++latest;file.value="";reset(prompt);
 });
 file.addEventListener("change",async()=>{
   const f=file.files?.[0], value=pin.value;
   file.value=""; // Retain the selected File object, not the file picker's path.
   if(!f)return;
   const turn=++latest;reset("Verifying the local report.");
   try{
      if(!f||!range(f.size,2,LIMIT))throw new Error("Choose a JSON report under 1 MiB.");
      const hash=host.crypto?.subtle;
      const show=await verified(await f.arrayBuffer(),value,hash?.digest?.bind(hash),summarizer);
      if(turn!==latest)return;
      detail.textContent=show.message+suffix;
      for(const note of show.notes){
        const row=host.document.createElement("li");row.textContent=note;list.appendChild(row);
      }
   }catch(e){
      if(turn!==latest)return;
      reset(e instanceof SyntaxError?"The matching file is not valid JSON.":(e.message||"Could not open this report."));
   }
 });
 }
 if(typeof module==="object"&&module.exports)module.exports={summarizeMeasured,verified,compareDecimal};
 if(host)host.SecondPassWireVerifiedReport=wireReport;
 wireReport("#measured-review",summarizeMeasured,"Choose the matching weighing report after entering the hash.",
            " Not instrument calibration or field evidence.");
})(typeof globalThis!=="undefined"?globalThis:null);
