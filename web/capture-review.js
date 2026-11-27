(function (host) {
  "use strict";
  const SHA=/^[a-f0-9]{64}$/;
  const MAX_BYTES=1024*1024;
  const MAX_ITEMS=10000;
  function display(value,pin) {
    const compact=value?.schema==="secondpass-digital-capture-summary-v1";
    if (!value || (!compact && value.schema!=="secondpass-digital-capture-v1") ||
        (compact && (typeof value.source_advisory_sha256!=="string" || !SHA.test(value.source_advisory_sha256))) ||
        typeof pin!=="string" || !SHA.test(pin.trim()) || value.capture_sha256!==pin.trim() ||
        !Number.isSafeInteger(value.rows) || value.rows<1 || value.rows>MAX_ITEMS ||
        value.physical_readiness_verified!==false || value.rank_saved!==false ||
        typeof value.digital_checks_clear!=="boolean" ||
        typeof value.multiple_encoding_profiles_advisory!=="boolean"
    ) throw new Error("Use a matching SecondPass digital review and recorded capture SHA-256.");
    const focus=value.reference_focus_review;
    const axes=value.two_direction_review;
    if (!focus || focus.both_pins_matched!==true ||
        typeof focus.review_needed!=="boolean" ||
        (focus.review_needed ? !["reference_not_measurable","edge_spread_increased"].includes(focus.review_reason) : focus.review_reason!==null) ||
        !axes || typeof axes.ready_for_separate_capture_checks!=="boolean")
      throw new Error("The review is missing a required focus or scale result.");
    const count=k=>{
      if (compact) {
        const n=value.counts?.[k];
        if (!Number.isSafeInteger(n)||n<0||n>value.rows)
          throw new Error("The compact review has invalid piece counts.");
        return n;
      }
      const a=value[k];
      if (!Array.isArray(a) || a.length>value.rows || !a.every(x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(x)) ||
          new Set(a).size!==a.length)
        throw new Error("The review has invalid piece references.");
      return a.length;
    };
    const scale=count("single_marker_flagged_ids"), cross=count("cross_record_applied_scale_disagreement_ids");
    const rotation=count("non_upright_advisory_ids");
    const found=!!(scale||cross||rotation||focus.review_needed||!axes.ready_for_separate_capture_checks);
    if (value.digital_checks_clear!==!found) throw new Error("The review outcomes disagree; reopen the original report.");
    const tips=[];
    if (scale) tips.push(scale+" piece(s) need single-marker review.");
    if (!axes.ready_for_separate_capture_checks) tips.push("Review the two-direction marker results.");
    if (cross) tips.push(cross+" piece(s) have a different applied scale in the two records.");
    if (rotation) tips.push(rotation+" piece(s) need a photo orientation review.");
    if (focus.review_reason==="reference_not_measurable") tips.push("The edge reference was not measurable.");
    if (focus.review_reason==="edge_spread_increased") tips.push("The reference edge widened past the selected bound.");
    if (value.multiple_encoding_profiles_advisory) tips.push("Different photo encoding profiles are present. This may be intentional.");
    return {status:found?"Digital review needs attention":"Digital checks clear",tips,rows:value.rows};
  }
  if (typeof module==="object" && module.exports) module.exports={display,MAX_BYTES};
  if (!host || !host.document) return;
  const section=host.document.querySelector("#capture-review");
  if (!section) return;
  const pin=section.querySelector("#capture-review-pin");
  const input=section.querySelector("#capture-review-file");
  const summary=section.querySelector("#capture-review-status");
  const list=section.querySelector("#capture-review-results");
  let seq=0;
  const reset=msg=>{
    summary.textContent=msg;
    while (list.firstChild) list.removeChild(list.firstChild);
  };
  pin.addEventListener("input",()=>{
    ++seq; input.value="";
    reset("Choose the matching review file after entering the recorded hash.");
  });
  input.addEventListener("change",async ()=>{
    const f=input.files && input.files[0], expected=pin.value;
    input.value=""; // Let the same named file be picked after it is corrected.
    if (!f) return;
    const task=++seq;
    reset("Reading the local review file.");
    try {
      if (!f || !Number.isSafeInteger(f.size) || f.size<2 || f.size>MAX_BYTES)
        throw new Error("Choose one JSON review smaller than 1 MiB.");
      const bytes=await f.arrayBuffer();
      if (task!==seq) return;
      let text;
      try {
        text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
      } catch {
        throw new Error("The review file is not valid UTF-8. Re-export the original review.");
      }
      const value=JSON.parse(text);
      if(host.SecondPassAuditMath.hasRepeatedJsonFields(text))throw new Error("The review file has repeated field names. Re-export the original review.");
      const report=display(value,expected);
      if (task!==seq) return;
      summary.textContent=report.status+" for "+report.rows+" recorded piece(s). Not a physical clearance.";
      for (const tip of report.tips) {
        const p=host.document.createElement("li");p.textContent=tip;list.appendChild(p);
      }
    } catch (e) {
      if (task!==seq) return;
      reset(e instanceof SyntaxError ? "The file was not valid JSON." : e.message||"Could not read this review.");
    }
  });
})(typeof globalThis!=="undefined"?globalThis:null);
