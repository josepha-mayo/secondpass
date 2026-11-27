(() => {
  "use strict";
  const GRAMS = /^(?:0|[1-9][0-9]{0,5})(?:\.[0-9]{1,3})?$/;
  const milligrams = s => {
    if (typeof s !== "string" || !GRAMS.test(s)) return null;
    const [whole, fraction=""] = s.split(".");
    const mg = Number(whole)*1000 + Number(fraction.padEnd(3,"0"));
    return mg>0 ? mg : null;
  };
  const used = r => Boolean(r.label || r.g || r.type!=="unknown" || r.baseline!=="unknown" || r.actual!=="unknown");
  function summarize(rows) {
    let count = 0, invalid = 0, unresolved = 0, before = 0, after = 0, recovered = 0, regress = 0;
    for (const r of rows) {
      if (!used(r)) continue;
      count++;
      const mg=milligrams(r.g);
      if (mg===null) invalid++;
      const known = r.baseline!=="unknown" && r.actual!=="unknown";
      if (r.type==="unknown" || (r.type==="target" && !known)) unresolved++;
      if (mg===null || r.type!=="target" || !known) continue;
      if (r.baseline==="discarded") {before+=mg;if(r.actual==="kept") recovered+=mg;}
      if (r.actual==="discarded") {after+=mg;if(r.baseline==="kept") regress+=mg;}
    }
    return {count,invalid,unresolved,before,after,recovered,regress,ready:count>0 && invalid===0 && unresolved===0};
  }
  function hasRepeatedJsonFields(text) {
    // Call only after JSON.parse succeeds. Walk quoted tokens while tracking
    // the current container, so escaped names match their decoded spelling.
    const scopes=[];
    for (let i=0; i<text.length; i++) {
      const c=text[i];
      if (c==="{") scopes.push(new Set());
      else if (c==="[") scopes.push(null);
      else if (c==="}" || c==="]") scopes.pop();
      else if (c==='"') {
        const start=i++;
        while (text[i]!=='"') {
          if (text[i]==="\\") i++;
          i++;
        }
        const fields=scopes[scopes.length-1];
        if (!fields) continue;
        let j=i+1;
        while (/[\t\n\r ]/.test(text[j] || "")) j++;
        if (text[j]!==":") continue;
        const name=JSON.parse(text.slice(start,i+1));
        if (fields.has(name)) return true;
        fields.add(name);
      }
    }
    return false;
  }
  const api=Object.freeze({milligrams,summarize,used,hasRepeatedJsonFields});
  if (typeof module!=="undefined" && module.exports) module.exports=api;
  else window.SecondPassAuditMath=api;
})();
