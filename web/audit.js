(() => {
  "use strict";
  const audit = document.querySelector("#audit");
  const study = document.querySelector("#study");
  const tabs = [...document.querySelectorAll("[data-workspace]")];
  const MAX_ROWS = 1000;
  const MAX_CSV_IMPORT_BYTES = 1024 * 1024;
  // Formatted JSON can repeat 1,000 fully escaped labels in its lock snapshot.
  // Keep the app's own maximum-sized audit reopenable without raising the CSV cap.
  const MAX_AUDIT_IMPORT_BYTES = 1280 * 1024;
  const MAX_ID = 1_000_000_000;
  const typeOptions = [["unknown","Not checked"],["target","Loose metal"],["other","Other"]];
  const outcomeOptions = [["unknown","Not checked"],["kept","Kept"],["discarded","Discarded"]];
  const options = pairs => pairs.map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join("");
  const format = n => new Intl.NumberFormat("en",{maximumFractionDigits:3}).format(n/1000)+" g";
  const {milligrams: grams, summarize, used, hasRepeatedJsonFields} = window.SecondPassAuditMath;
  const esc = s => String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const finding = ({before,after,ready}) => {
    if (!ready) return "Not ready";
    if (!before) return "No discard baseline";
    if (before===after) return "No change";
    const rounded=(100*Math.abs(before-after)/before).toFixed(1);
    if (rounded==="0.0") return "Under 0.1% "+(before>after?"reduction":"increase");
    // Reserve a displayed complete reduction for genuinely zero final discard.
    if (before>after && after>0 && rounded==="100.0") return "Over 99.9% less";
    return rounded+"% "+(before>after?"less":"more");
  };

  const sample = [
    {label:"Wire bundle",g:"12",type:"target",baseline:"discarded",actual:"kept"},
    {label:"Connector shell",g:"18",type:"target",baseline:"discarded",actual:"discarded"},
    {label:"Loose fastener",g:"5",type:"target",baseline:"kept",actual:"kept"},
    {label:"Plastic housing",g:"65",type:"other",baseline:"discarded",actual:"discarded"}
  ];
  const blank = () => ({label:"",g:"",type:"unknown",baseline:"unknown",actual:"unknown"});
  const openPlan = () => ({revisions:0,snapshot:null});
  const keys = Object.keys(blank());
  const rowIds = new WeakMap();
  const rowControls = new WeakMap();
  let source = "own", sequence = 0, lastSaved = "", pendingSave = "", firstPass = openPlan();
  let fileStatusConfirmed = false;

  audit.innerHTML = `
    <div class="kicker"><span></span>LOT AUDIT / OFFLINE WORKBENCH</div>
    <h1 tabindex="-1">Weigh what the second pass saved.</h1>
    <p class="lede">Compare the planned discard with what actually happened, piece by piece, in the same lot.</p>
    <nav class="audit-support-link" aria-label="Audit shortcuts"><a href="#audit-name">Start the audit</a><a href="#audit-supporting-title">Review supporting files</a></nav>
    <details class="audit-how"><summary>How to run a fair audit</summary>
      <ol><li>Define one batch. Record each piece or non-overlapping weighed group, including pieces the first pass would keep. Use the optional first-pass lock before trying the second pass.</li>
      <li>Record the actual final disposition. Independently check whether it meets your loose-metal target definition. Leave uncertain material unchecked.</li>
      <li>Use the result only for the material you logged. A convenience sample does not establish a facility-wide saving, purity, or buyer acceptance.</li></ol>
    </details>
    <section class="audit-controls" aria-label="Audit controls">
      <label>Lot name <input id="audit-name" maxlength="80" placeholder="e.g. Tuesday reject sample"></label>
      <div class="audit-buttons">
        <button type="button" data-audit="example">Load a worked example</button>
        <label class="audit-import">Open saved audit <input type="file" accept=".json,application/json" id="audit-file"></label>
        <label class="audit-import">Import CSV draft <input type="file" accept=".csv,text/csv" id="audit-csv-file" aria-describedby="audit-csv-help"></label>
        <button type="button" data-audit="clear">Start fresh</button>
      </div>
      <p id="audit-status" role="status"></p>
      <p class="audit-help" id="audit-csv-help">CSV header: <code>label,grams</code>. Example row: <code>"Wire, tray 1",12.5</code>. Leave grams blank if not weighed. Imported rows start unchecked; save a JSON audit to keep them.</p>
      <p class="audit-help">Nothing leaves this browser. Save the audit file before closing or reloading.</p>
    </section>
    <section class="audit-ledger" aria-label="Logged material">
      <h2>Log each piece or group</h2>
      <p id="audit-duplicate-labels" class="audit-duplicate-labels" role="status"></p>
      <div id="audit-rows"></div>
      <div class="audit-buttons">
        <button type="button" data-audit="add">+ Add a row</button>
        <button type="button" data-audit="lock" aria-describedby="audit-plan-status">Lock first-pass plan</button>
        <button type="button" data-audit="revise" aria-describedby="audit-plan-status" hidden>Revise first-pass plan</button>
      </div>
      <p class="audit-help" id="audit-plan-status" role="status"></p>
    </section>
    <section class="audit-result" aria-label="Audit results">
      <h2>What changed?</h2>
      <div id="audit-stats"></div>
      <p id="audit-message" aria-live="polite"></p>
      <p id="audit-save-status" class="audit-help" role="status"></p>
      <div class="audit-buttons">
        <button type="button" class="primary" data-audit="save">Save audit file</button>
        <button type="button" data-audit="confirm-save" hidden>Confirm JSON saved</button>
        <button type="button" data-audit="jump-fix" aria-describedby="audit-next-fix" hidden>Jump to first item to fix</button>
        <button type="button" data-audit="report" aria-describedby="audit-report-help">Download readable report</button>
      </div>
      <p class="audit-help" id="audit-next-fix" hidden></p>
      <p class="audit-help" id="audit-report-help">Complete the checks, name the lot, and give each row a distinct label to download a report.</p>
    </section>
    <section class="audit-support" aria-labelledby="audit-supporting-title">
      <h2 id="audit-supporting-title" tabindex="-1">Review supporting files</h2>
      <p class="audit-support-link"><a href="#audit-name">Back to lot controls</a></p>
      <p class="audit-help">Optional. Check previously recorded files without changing your lot.</p>
    <details id="capture-review" class="audit-how">
      <summary>Review capture checks (optional)</summary>
      <p>Open a local digital review made by the offline kit. This does not modify your audit or certify the tray, the camera or field performance.</p>
      <div class="capture-review-controls">
        <label>Recorded capture SHA-256 <input id="capture-review-pin" type="text" maxlength="64" autocomplete="off" spellcheck="false" placeholder="Paste the independently saved hash"></label>
        <label>Digital review file <input id="capture-review-file" type="file" accept=".json,application/json"></label>
      </div>
      <p id="capture-review-status" role="status" aria-live="polite">No digital review opened.</p>
      <ul id="capture-review-results"></ul>
    </details>
    <details id="repeat-photo-review" class="audit-how">
      <summary>Check for repeat-looking photos</summary>
      <p>Open a single-tray or cross-tray advisory from the offline kit. It does not identify physical duplicates, establish tray independence, or change your audit. Enter the report file's own SHA-256, not the capture hash.</p>
      <div class="capture-review-controls">
        <label>Recorded advisory report SHA-256 <input id="repeat-photo-review-pin" type="text" maxlength="64" autocomplete="off" spellcheck="false" placeholder="Paste the separately saved hash"></label>
        <label>Repeat-photo advisory report <input id="repeat-photo-review-file" type="file" accept=".json,application/json"></label>
      </div>
      <p id="repeat-photo-review-status" role="status" aria-live="polite">No repeat-photo advisory opened.</p>
      <ul id="repeat-photo-review-results"></ul>
    </details>
    <details id="neutral-sample-review" class="audit-how">
      <summary>Review sampled reference photos</summary>
      <p>Open an optional capture advisory from your offline kit. It compares only the recorded reference samples. Zero flags does not establish stable lighting between samples.</p>
      <div class="capture-review-controls">
        <label>Recorded report SHA-256 <input id="neutral-sample-review-pin" type="text" maxlength="64" autocomplete="off" spellcheck="false" placeholder="Paste the separately saved hash"></label>
        <label>Sampled reference report <input id="neutral-sample-review-file" type="file" accept=".json,application/json"></label>
      </div>
      <p id="neutral-sample-review-status" role="status" aria-live="polite">No sampled reference advisory opened.</p>
      <ul id="neutral-sample-review-results"></ul>
    </details>
    <details id="reference-order-review" class="audit-how">
      <summary>Review recorded capture timing</summary>
      <p>Open a local timing report or combined timing and sample report. This does not verify capture times or lighting between photos.</p>
      <div class="capture-review-controls">
        <label>Recorded report SHA-256 <input id="reference-order-review-pin" type="text" maxlength="64" autocomplete="off" spellcheck="false" placeholder="Paste the separately saved hash"></label>
        <label>Capture timing report <input id="reference-order-review-file" type="file" accept=".json,application/json"></label>
      </div>
      <p id="reference-order-review-status" role="status" aria-live="polite">No capture timing report opened.</p>
      <ul id="reference-order-review-results"></ul>
    </details>
    <details id="blind-screen-review" class="audit-how">
      <summary>Open a random photo review</summary>
      <p>Read a local capture quality screen or a comparison of two review ledgers. Confirmed, ambiguous and unavailable photos stay separate. Zero findings does not clear this lot.</p>
      <div class="capture-review-controls">
        <label>Recorded report SHA-256 <input id="blind-screen-review-pin" type="text" maxlength="64" autocomplete="off" spellcheck="false" placeholder="Paste the separately saved hash"></label>
        <label>Blind capture screen report <input id="blind-screen-review-file" type="file" accept=".json,application/json"></label>
      </div>
      <p id="blind-screen-review-status" role="status" aria-live="polite">No random photo review opened.</p>
      <ul id="blind-screen-review-results"></ul>
    </details>
    <details id="measured-review" class="audit-how">
      <summary>Open a checked repeat-weighing report</summary>
      <p>Read a saved SecondPass repeat-weighing and label-review report without changing this lot. Use the report file’s SHA-256 saved separately. No file is uploaded.</p>
      <div class="capture-review-controls">
        <label>Recorded report SHA-256 <input id="measured-review-pin" type="text" maxlength="64" autocomplete="off" spellcheck="false" placeholder="Paste the separately saved hash"></label>
        <label>Repeat-weighing report <input id="measured-review-file" type="file" accept=".json,application/json"></label>
      </div>
      <p id="measured-review-status" role="status" aria-live="polite">No weighing report opened.</p>
      <ul id="measured-review-results"></ul>
    </details>
    <details id="cohort-review" class="audit-how">
      <summary>Open a checked multi-tray report</summary>
      <p>Compare the score across trays with the stricter checks on each tray. Enter the report file’s separately saved SHA-256. The viewer does not upload the file or write to your lot.</p>
      <div class="capture-review-controls">
        <label>Recorded batch report SHA-256 <input id="cohort-review-pin" type="text" maxlength="64" autocomplete="off" spellcheck="false" placeholder="Paste the separately saved hash"></label>
        <label>Multi-tray report <input id="cohort-review-file" type="file" accept=".json,application/json"></label>
      </div>
      <p id="cohort-review-status" role="status" aria-live="polite">No multi-tray report opened.</p>
      <ul id="cohort-review-results"></ul>
    </details>
    <details id="field-check-review" class="audit-how">
      <summary>Open an ordered method-check report</summary>
      <p>Read a matching offline kit report about run order, time, mass and the recorded scale-error allowance. This does not change your audit or verify results at a site.</p>
      <div class="capture-review-controls">
        <label>Recorded method-check report SHA-256 <input id="field-check-review-pin" type="text" maxlength="64" autocomplete="off" spellcheck="false" placeholder="Paste the separately saved hash"></label>
        <label>Ordered method-check report <input id="field-check-review-file" type="file" accept=".json,application/json"></label>
      </div>
      <p id="field-check-review-status" role="status" aria-live="polite">No method-check report opened.</p>
      <ul id="field-check-review-results"></ul>
      <section id="field-check-practice" aria-label="Generated method examples">
        <h3>Try a generated example</h3>
        <p>These are software rehearsals, not site results. They do not change your report or audit.</p>
        <div class="audit-buttons">
          <button type="button" id="field-example-aligned">Records and threshold pass</button>
          <button type="button" id="field-example-below-threshold">Threshold not met</button>
          <button type="button" id="field-example-wrong-order">Run order does not match</button>
        </div>
        <p id="field-example-status" role="status" aria-live="polite">No generated example selected.</p>
        <ul id="field-example-notes"></ul>
        <div id="field-example-retry" hidden>
          <p>To practice the file check, copy this hash, then save the matching generated report. Use both in the report checker above.</p>
          <label>Generated example SHA-256 <input id="field-example-pin-display" type="text" readonly></label>
          <button type="button" id="field-example-save">Save generated JSON</button>
        </div>
      </section>
    </details>
    </section>`;
  const rows = audit.querySelector("#audit-rows");
  const lotName = audit.querySelector("#audit-name");
  const note = audit.querySelector("#audit-status");
  const fileStatus = audit.querySelector("#audit-save-status");
  const stats = audit.querySelector("#audit-stats");
  const result = audit.querySelector("#audit-message");
  const save = audit.querySelector('[data-audit="save"]');
  const confirmSave = audit.querySelector('[data-audit="confirm-save"]');
  const jumpFix = audit.querySelector('[data-audit="jump-fix"]');
  const nextFix = audit.querySelector("#audit-next-fix");
  const report = audit.querySelector('[data-audit="report"]');
  const reportHelp = audit.querySelector("#audit-report-help");
  const add = audit.querySelector('[data-audit="add"]');
  const lock = audit.querySelector('[data-audit="lock"]');
  const revise = audit.querySelector('[data-audit="revise"]');
  const planStatus = audit.querySelector("#audit-plan-status");
  const labelWarning = audit.querySelector("#audit-duplicate-labels");

  function nextId(occupied) {
    if (sequence < MAX_ID) return ++sequence;
    if (occupied == null) occupied = new Set([...rows.children].map(el=>rowIds.get(el)));
    let id = 1;
    while (occupied.has(id)) id++;
    return id;
  }

  function row(values = blank()) {
    const el = document.createElement("fieldset");
    const n = values.id ?? nextId();
    rowIds.set(el,n);
    el.className = "audit-row";
    el.innerHTML = '<legend>Row '+n+'</legend><div class="audit-fields">'+
      '<label>Piece or group<input data-key="label" maxlength="80" placeholder="e.g. wire offcuts"></label>'+
      '<label>Mass (g)<input data-key="g" inputmode="decimal" maxlength="10" placeholder="0.000"></label>'+
      '<label>Verified material<select data-key="type">'+options(typeOptions)+'</select></label>'+
      '<label>First pass<select data-key="baseline">'+options(outcomeOptions)+'</select></label>'+
      '<label>Final outcome<select data-key="actual">'+options(outcomeOptions)+'</select></label>'+
      '<button type="button" class="audit-remove" data-audit="remove" aria-label="Remove row '+n+'">Remove</button></div>';
    const fields = Object.fromEntries([...el.querySelectorAll("[data-key]")].map(input=>[input.dataset.key,input]));
    for (const key of keys) fields[key].value = values[key];
    rowControls.set(el,{fields,remove:el.querySelector('[data-audit="remove"]')});
    rows.append(el);
    return el;
  }
  function state() {
    return {schema:"secondpass-lot-audit-v1",source,lot:lotName.value.trim(),
      rows:[...rows.children].map(el => {
        const {label,g,type,baseline,actual}=rowControls.get(el).fields;
        return {id:rowIds.get(el),label:label.value.trim(),g:g.value.trim(),type:type.value.trim(),
          baseline:baseline.value.trim(),actual:actual.value.trim()};
      }),firstPass};
  }
  function enforcePlan() {
    const snapshot = firstPass.snapshot;
    if (!snapshot) return;
    if (lotName.value!==snapshot.lot) lotName.value=snapshot.lot;
    [...rows.children].forEach((el,i)=>{
      const {label,baseline}=rowControls.get(el).fields;
      const saved=snapshot.rows[i];
      if (label.value!==saved.label) label.value=saved.label;
      if (baseline.value!==saved.baseline) baseline.value=saved.baseline;
    });
  }
  // Equality key only. Keep exact typed text in JSON and presentation, and
  // do not strip language-shaping zero-width joiners or non-joiners.
  const nameKeys = new Map();
  function visibleName(name) {
    // Editing a mass reruns the name checks on every row. Reuse equality keys
    // for labels unchanged by that edit, but never retain an unbounded history.
    const prior = nameKeys.get(name);
    if (prior !== undefined) return prior;
    const key = name.replace(/[\u200B\u2060]/g,"").normalize("NFC")
      .replace(/\s+/g," ").trim().toLowerCase();
    if (nameKeys.size >= MAX_ROWS * 2 + 4) nameKeys.clear();
    nameKeys.set(name,key);
    return key;
  }
  function lockIssue(data, repeated) {
    const active = data.rows.filter(used);
    if (!visibleName(data.lot)) return "Name the lot before locking the first-pass plan.";
    if (!active.length) return "Add a group and set its first-pass decision before locking.";
    if (repeated.size || active.some(r=>!visibleName(r.label))) return "Give each used row a distinct group label before locking.";
    if (active.some(r=>r.baseline==="unknown")) return "Set the first-pass decision for each used row before locking.";
    return "";
  }
  function repeatedLabelIds(dataRows) {
    const normalized = r => visibleName(r.label);
    const counts = new Map();
    for (const r of dataRows) {
      const key = normalized(r);
      if (key) counts.set(key,(counts.get(key) || 0)+1);
    }
    return new Set(dataRows.filter(r=>counts.get(normalized(r))>1).map(r=>r.id));
  }
  function canReport(data, outcome, repeated) {
    return outcome.ready && Boolean(visibleName(data.lot)) && repeated.size===0 && data.rows.filter(used).every(r=>visibleName(r.label));
  }
  function firstFix(data, repeated) {
    const lockBlocks = Boolean(data.firstPass.snapshot);
    const active = data.rows.map((r,i)=>({r,i})).filter(({r})=>used(r));
    const field = (i,key) => rows.children[i].querySelector('[data-key="'+key+'"]');
    for (const {r,i} of active) {
      if (grams(r.g)===null) return [field(i,"g"),"Row "+r.id+": enter or correct the mass."];
      if (r.type==="unknown") return [field(i,"type"),"Row "+r.id+": check the material."];
      if (r.type==="target" && r.baseline==="unknown") return [field(i,"baseline"),"Row "+r.id+": set the first-pass decision."];
      if (r.type==="target" && r.actual==="unknown") return [field(i,"actual"),"Row "+r.id+": set the final outcome."];
    }
    if (!active.length) return null;
    if (!visibleName(data.lot)) return lockBlocks ? [revise,"Revise the first-pass plan before naming this lot for a report."] :
      [lotName,"Name this lot to download a report."];
    for (const {r,i} of active) {
      if (!visibleName(r.label) || repeated.has(r.id)) return lockBlocks ?
        [revise,"Revise the first-pass plan before correcting row "+r.id+"'s group label."] :
        [field(i,"label"),"Row "+r.id+": give this group a distinct label for the report."];
    }
    return null;
  }
  function download(contents, mime, filename) {
    const url=URL.createObjectURL(new Blob([contents],{type:mime}));
    const link=Object.assign(document.createElement("a"),{href:url,download:filename});
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function reportPage(data, outcome) {
    const plan=data.firstPass;
    const first = !plan.snapshot ? "First-pass decisions were editable in this file." :
      plan.snapshot.hadFinalOutcome ? "The local first-pass plan was locked after at least one final outcome was entered." :
      "The local first-pass plan was locked with no final outcomes entered.";
    const field=(label,value)=>'<td role="cell"><span class="report-cell-label" aria-hidden="true">'+label+'</span>'+value+'</td>';
    const rowTable=data.rows.filter(used).map(r=>'<tr role="row"><th scope="row" role="rowheader">'+esc(r.label)+'</th>'+
      field("Mass",format(grams(r.g)))+field("Material",esc(typeOptions.find(([k])=>k===r.type)?.[1] || "Not checked"))+
      field("First pass",esc(outcomeOptions.find(([k])=>k===r.baseline)?.[1] || "Not checked"))+
      field("Final",esc(outcomeOptions.find(([k])=>k===r.actual)?.[1] || "Not checked"))+'</tr>').join("");
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
      '<title>SecondPass lot audit report</title><style>body{max-width:800px;margin:24px auto;padding:0 14px;font:16px/1.5 system-ui;color:#17261d}'+
      'h1{line-height:1.15}main p,dt,dd{overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;font-size:.9rem;table-layout:fixed}th,td{padding:.45em;text-align:left;vertical-align:top;overflow-wrap:anywhere;border-bottom:1px solid #a7b1a9}'+
      'thead th:first-child{width:30%}.note{border:1px solid #66746b;padding:10px}dl{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.4em}dd{margin:0;font-weight:700}.report-cell-label{display:none}'+
      '@media screen and (max-width:540px){table,tbody{display:block}thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}tbody tr{display:flex;flex-wrap:wrap;gap:.3em .8em;padding:.55em 0;border-bottom:1px solid #a7b1a9}'+
      'tbody th,tbody td{display:block;min-width:0;border:0;padding:.08em 0}tbody th{flex:0 0 100%}tbody td{flex:1 1 7rem}.report-cell-label{display:block;font-size:.8em;font-weight:600;color:#526356;letter-spacing:.018em}}'+
      '@media print{tr{break-inside:avoid}body{margin:0}}</style></head>'+
      '<body><main><h1>SecondPass lot audit</h1><p><strong>Lot:</strong> '+esc(data.lot)+'</p>'+
      '<p class="note">'+(data.source==="example" ? 'Illustrative example. Not measured savings. ' : '')+
      'This report covers only the logged lot and user-entered checks. It does not independently verify waste diversion, purity, or the timing of a local lock.</p>'+
      '<h2>Verified target mass by outcome</h2><dl><dt>First-pass discard</dt><dd>'+format(outcome.before)+
      '</dd><dt>Final discard</dt><dd>'+format(outcome.after)+'</dd><dt>Target discard change</dt><dd>'+finding(outcome)+
      '</dd><dt>Kept from first-pass discard</dt><dd>'+format(outcome.recovered)+'</dd><dt>Newly discarded</dt><dd>'+
      format(outcome.regress)+'</dd></dl><p>'+first+' Recorded revisions: '+plan.revisions+'.</p>'+
      '<h2>Logged material ('+outcome.count+' rows)</h2><table role="table"><thead role="rowgroup"><tr role="row">'+["Group","Mass","Material","First pass","Final"].map(h=>
      '<th scope="col" role="columnheader">'+h+'</th>').join("")+'</tr></thead><tbody role="rowgroup">'+rowTable+'</tbody></table>'+
      '<p>This is a read-only snapshot. Keep the separate JSON audit file to reopen or edit.</p></main></body></html>';
  }
  let unloadGuardArmed = false;
  function draftNeedsSaving(data) {
    return Boolean((data.lot || data.rows.some(used) || data.firstPass.revisions) &&
      lastSaved !== JSON.stringify(data));
  }
  function warnUnsavedOnLeave(event) {
    event.preventDefault();
    event.returnValue = "";
  }
  function syncUnloadGuard(data) {
    const dirty = draftNeedsSaving(data);
    if (dirty === unloadGuardArmed) return dirty;
    if (dirty) window.addEventListener("beforeunload", warnUnsavedOnLeave);
    else window.removeEventListener("beforeunload", warnUnsavedOnLeave);
    unloadGuardArmed = dirty;
    return dirty;
  }
  function refresh() {
    enforcePlan();
    const data = state();
    const locked = Boolean(firstPass.snapshot);
    const repeated = repeatedLabelIds(data.rows);
    const outcome = summarize(data.rows);
    const {count, invalid, unresolved, before, after, recovered, regress, ready} = outcome;
    [...rows.children].forEach((el,i)=>{
      const r=data.rows[i];
      const {fields:{g,label,baseline},remove}=rowControls.get(el);
      const invalidMass=String(Boolean(r.g) && grams(r.g)===null);
      if (g.getAttribute("aria-invalid")!==invalidMass) g.setAttribute("aria-invalid",invalidMass);
      if (label.readOnly!==locked) label.readOnly=locked;
      const described=label.getAttribute("aria-describedby");
      if (repeated.has(r.id)) {if(described!=="audit-duplicate-labels") label.setAttribute("aria-describedby","audit-duplicate-labels");}
      else if (described!==null) label.removeAttribute("aria-describedby");
      if (baseline.disabled!==locked) baseline.disabled=locked;
      if (remove.disabled!==locked) remove.disabled=locked;
    });
    lotName.readOnly = locked;
    const explanation = repeated.size
      ? "Repeated group labels on rows " + [...repeated].slice(0,6).join(", ") +
        (repeated.size>6 ? " and " + (repeated.size-6) + " more" : "") +
        ". Give separate groups distinct labels, or remove any row that repeats the same material. Totals still count every row." +
        (locked ? " Revise the first-pass plan before changing locked rows." : "")
      : "";
    if (labelWarning.textContent!==explanation) labelWarning.textContent=explanation;
    stats.innerHTML = '<dl>'+[
      ["First-pass discard",ready?format(before):"Not ready"],
      ["Final discard",ready?format(after):"Not ready"],
      ["Target discard change",finding(outcome)]
    ].map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join("")+'</dl>';
    result.textContent = data.source==="example" ? "Illustrative example. Not measured savings. " : "";
    if (ready) {
      result.textContent += format(recovered)+" kept from first-pass discard; "+format(regress)+" newly discarded. Net change: "+
        (before>=after ? format(before-after)+" less" : format(after-before)+" more")+" target mass discarded in the logged material.";
      if (before===0) result.textContent += " A percentage is undefined because first-pass discards contained no verified target mass.";
    } else result.textContent += !count ? "Add weighed material to start." :
      invalid+" row(s) need a positive mass with up to three decimals; "+unresolved+" row(s) need a material check or target disposition. No percentage until these are resolved.";
    save.disabled = !count;
    if (pendingSave && pendingSave!==JSON.stringify(data)) {
      pendingSave="";
      fileStatus.textContent="That download does not include your latest edits. Save the audit file again.";
    }
    confirmSave.hidden = !pendingSave;
    report.disabled = !canReport(data,outcome,repeated);
    const issue = report.disabled ? firstFix(data,repeated) : null;
    jumpFix.hidden = !issue;
    nextFix.hidden = !issue;
    if (nextFix.textContent !== (issue?.[1] || "")) nextFix.textContent = issue?.[1] || "";
    reportHelp.textContent = report.disabled ?
      "Complete the checks, name the lot, and give each row a distinct label to download a report." :
      "Readable HTML for sharing or printing. Save the separate audit file to reopen or edit.";

    add.disabled = locked || rows.children.length>=MAX_ROWS;
    const issueBeforeLock = locked ? "" : lockIssue(data,repeated);
    lock.disabled = Boolean(issueBeforeLock);
    lock.hidden = locked;
    revise.hidden = !locked;
    const planMessage = (firstPass.revisions ? "Baseline revised. " : "") +
      (locked
        ? (firstPass.snapshot.hadFinalOutcome ? "Locked after final outcomes were already entered. " : "First-pass plan locked in this file. ") +
          "Rows and first-pass decisions are fixed. You can still edit masses, material checks, and final outcomes. A local lock does not prove when the first pass happened."
        : (issueBeforeLock || "The first-pass plan is ready to lock.") + " Unlocked comparisons use editable first-pass decisions.");
    if (planStatus.textContent !== planMessage) planStatus.textContent = planMessage;
    const dirty = syncUnloadGuard(data);
    if (fileStatusConfirmed) {
      const message = dirty
        ? "This audit changed since you confirmed the save. Save again to include the latest edits."
        : "You confirmed the JSON file was saved.";
      if (fileStatus.textContent!==message) fileStatus.textContent=message;
    }
  }
  function replace(values, name, origin, plan = openPlan()) {
    while (rows.firstChild) rows.removeChild(rows.firstChild);
    // Reserve supplied IDs even when the legacy row carrying one comes later.
    const reserved=new Set(values.filter(r=>r.id!==undefined).map(r=>r.id));
    sequence=Math.max(0,...reserved);
    lotName.value=name;
    source=origin;
    firstPass=plan;
    for (const value of values) {
      const id=value.id ?? nextId(reserved);
      reserved.add(id);
      row({...value,id});
    }
    if (!rows.children.length) row();
    enforcePlan();
    pendingSave="";
    fileStatusConfirmed=false;
    fileStatus.textContent="";
    lastSaved=JSON.stringify(state());
    refresh();
  }
  function canReplace() {
    return !draftNeedsSaving(state()) || window.confirm("Replace this audit? Unsaved changes will be lost.");
  }
  function valid(data) {
    const rowsValid = data && data.schema==="secondpass-lot-audit-v1" && ["own","example"].includes(data.source) &&
      typeof data.lot==="string" && data.lot.length<=80 && Array.isArray(data.rows) && data.rows.length<=MAX_ROWS &&
      data.rows.every(r=>r && keys.every(k=>typeof r[k]==="string") &&
        r.label.length<=80 && r.g.length<=10 && typeOptions.some(([v])=>v===r.type) &&
        outcomeOptions.some(([v])=>v===r.baseline) && outcomeOptions.some(([v])=>v===r.actual));
    if (!rowsValid) return false;
    const plan=data.firstPass;
    const legacy=plan===undefined;
    const ids=data.rows.filter(r=>r.id!==undefined).map(r=>r.id);
    if ((!legacy && ids.length!==data.rows.length) || new Set(ids).size!==ids.length ||
        ids.some(id=>!Number.isInteger(id) || id<1 || id>MAX_ID)) return false;
    if (legacy) return true;
    if (!plan || !Number.isInteger(plan.revisions) || plan.revisions<0 || plan.revisions>MAX_ID) return false;
    const snap=plan.snapshot;
    if (snap===null) return true;
    return snap && snap.lot===data.lot.trim() && typeof snap.hadFinalOutcome==="boolean" &&
      Array.isArray(snap.rows) && snap.rows.length===data.rows.length && snap.rows.length>0 &&
      snap.rows.every((f,i)=>f && f.id===data.rows[i].id && f.label===data.rows[i].label.trim() &&
        f.label && f.baseline===data.rows[i].baseline && f.baseline!=="unknown");
  }
  class ImportProblem extends Error {}
  function csvDraft(text) {
    // Two-column CSV with commas, quoted fields and doubled quotes. App labels
    // are single-line, so reject rather than silently flatten multi-line fields.
    const data = text.replace(/^\uFEFF/,"");
    let fields=[], value="", quoted=false, closed=false, line=1, header=false;
    const draft=[];
    const problem = message => { throw new ImportProblem("Line " + line + ": " + message); };
    const finishField = () => {fields.push(value.trim());value="";closed=false;};
    const finishLine = () => {
      finishField();
      if (fields.length===1 && !fields[0]) { fields=[]; return; }
      if (!header) {
        if (fields.length!==2 || fields[0]!=="label" || fields[1]!=="grams") problem("Use the header label,grams.");
        header=true;
      } else {
        if (fields.length!==2) problem("Expected exactly a label and a grams field.");
        if (draft.length>=MAX_ROWS) problem("Use at most " + MAX_ROWS + " data rows.");
        const [label,g]=fields;
        if (!label || label.length>80 || /[\u0000-\u001f\u007f]/.test(label)) problem("Use a single-line label of 1 to 80 characters.");
        if (g!=="" && grams(g)===null) problem("Use positive grams with up to three decimals, or leave grams blank.");
        draft.push({...blank(),label,g});
      }
      fields=[];
    };
    for (let i=0; i<data.length; i++) {
      const c=data[i];
      if (quoted) {
        if (c==='"' && data[i+1]==='"') {value+='"';i++;}
        else if (c==='"') {quoted=false;closed=true;}
        else if (c==="\r" || c==="\n") problem("Quoted fields cannot span lines.");
        else value+=c;
      } else if (c===",") {
        finishField();
        if (fields.length>=2) problem("Use only two columns. Quote any comma inside a label.");
      } else if (c==="\n" || (c==="\r" && data[i+1]==="\n")) {
        if (c==="\r") i++;
        finishLine();line++;
      } else if (c==="\r") problem("Use LF or CRLF line breaks.");
      else if (closed) problem("Expected a comma or line break after closing quote.");
      else if (c==='"') {
        if (value) problem("A quote must begin a field.");
        quoted=true;
      } else value+=c;
    }
    if (quoted) problem("Close the quoted field.");
    finishLine();
    if (!header || !draft.length) throw new ImportProblem("Include the header label,grams and at least one data row.");
    return draft;
  }
  let readVersion = 0;
  function bindImport(selector, title, fallback, decode, apply) {
    const largeAudit = selector==="#audit-file";
    const maxBytes = largeAudit ? MAX_AUDIT_IMPORT_BYTES : MAX_CSV_IMPORT_BYTES;
    const limit = largeAudit ? "1.25 MiB" : "1 MB";
    audit.querySelector(selector).addEventListener("change", async event => {
      const input=event.currentTarget, file=input.files[0], version=++readVersion;
      input.value="";
      if (!file) return;
      try {
        if (file.size>maxBytes) throw new ImportProblem("Choose a file no larger than "+limit+".");
        const bytes=await file.arrayBuffer();
        if (version!==readVersion) return;
        let text;
        try {
          text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
        } catch {
          throw new ImportProblem("This file is not valid UTF-8. Export it as UTF-8 and try again.");
        }
        const data=decode(text);
        const exactReopen = largeAudit && JSON.stringify(data)===JSON.stringify(state());
        if (!exactReopen && !canReplace()) return;
        apply(data);
        (firstPass.snapshot ? revise : lotName).focus();
      } catch (error) {
        if (version===readVersion) note.textContent=title + " " +
          (error instanceof ImportProblem ? error.message : fallback) + " Your current audit is unchanged.";
      }
    });
  }
  bindImport("#audit-file","Couldn’t open that audit.","Choose a SecondPass audit JSON file.",text=>{
    const data=JSON.parse(text);
    if (hasRepeatedJsonFields(text)) {
      throw new ImportProblem("This JSON has repeated field names. Keep one value per field.");
    }
    if (!valid(data)) throw Error();
    // Single-line DOM inputs strip CR/LF. Reject the file before replacing
    // a draft rather than silently joining label text or digits in a mass.
    if ([data.lot, ...data.rows.flatMap(r=>[r.label,r.g])].some(s=>/[\r\n]/.test(s))) {
      throw new ImportProblem("Remove line breaks from the lot name, labels, and gram fields.");
    }
    return data;
  },data=>{
    const plan=data.firstPass;
    replace(data.rows,data.lot,data.source,plan && {
      revisions:plan.revisions,
      snapshot:plan.snapshot && {lot:plan.snapshot.lot,hadFinalOutcome:plan.snapshot.hadFinalOutcome,
        rows:plan.snapshot.rows.map(({id,label,baseline})=>({id,label,baseline}))}
    });
    note.textContent="Saved audit opened.";
  });
  bindImport("#audit-csv-file","Couldn’t import CSV.","Choose a CSV file with the header label,grams.",csvDraft,draft=>{
    replace(draft,"","own");
    lastSaved=""; // A CSV supplies rows, not a saved SecondPass audit.
    syncUnloadGuard(state());
    note.textContent="Imported " + draft.length + " row" + (draft.length===1 ? "" : "s") +
      " into an unlocked draft. Material and decisions are not checked.";
  });
  audit.addEventListener("input",event=>{
    if (event.target.matches("[data-key],#audit-name")) {readVersion++;refresh();}
  });
  audit.addEventListener("click",event=>{
    const btn=event.target.closest("[data-audit]");
    if (!btn) return;
    if (btn.dataset.audit==="jump-fix") {
      enforcePlan();
      const data=state();
      const issue=firstFix(data,repeatedLabelIds(data.rows));
      issue?.[0].focus();
      return;
    }
    readVersion++;
    if (btn.dataset.audit==="add") {
      if (firstPass.snapshot) return;
      if (rows.children.length<MAX_ROWS) row().querySelector("input").focus();
    } else if (btn.dataset.audit==="remove") {
      if (firstPass.snapshot) return;
      const fieldset=btn.closest(".audit-row");
      const next=fieldset.nextElementSibling || fieldset.previousElementSibling;
      fieldset.remove();
      if (!rows.children.length) row();
      (next || rows.firstElementChild).querySelector("input").focus();
    } else if (btn.dataset.audit==="lock") {
      const data=state();
      if (firstPass.snapshot || lockIssue(data,repeatedLabelIds(data.rows))) return;
      const active=data.rows.filter(used);
      [...rows.children].forEach((el,i)=>{if (!used(data.rows[i])) el.remove();});
      firstPass={revisions:firstPass.revisions,snapshot:{
        lot:data.lot,hadFinalOutcome:active.some(r=>r.actual!=="unknown"),
        rows:active.map(({id,label,baseline})=>({id,label,baseline}))
      }};
      refresh();
      revise.focus();
      return;
    } else if (btn.dataset.audit==="revise") {
      if (!firstPass.snapshot || !window.confirm("Revise this first-pass plan? This file will show that the baseline was revised.")) return;
      firstPass={revisions:Math.min(MAX_ID,firstPass.revisions+1),snapshot:null};
      refresh();
      lock.focus();
      return;
    } else if (btn.dataset.audit==="save") {
      enforcePlan();
      const data=state();
      const json=JSON.stringify(data,null,2);
      download(json,"application/json","secondpass-lot-audit.json");
      pendingSave=draftNeedsSaving(data)?JSON.stringify(data):"";
      fileStatusConfirmed=false;
      fileStatus.textContent=pendingSave
        ? "JSON download requested. After you check that the file downloaded, select Confirm JSON saved."
        : "Audit file download requested. Check your browser's downloads.";
    } else if (btn.dataset.audit==="confirm-save") {
      const now=JSON.stringify(state());
      if (!pendingSave || now!==pendingSave) return;
      lastSaved=pendingSave; pendingSave="";
      // Keep keyboard focus in the audit when confirmation hides its button.
      if (document.activeElement===confirmSave) save.focus({preventScroll:true});
      fileStatusConfirmed=true;
    } else if (btn.dataset.audit==="report") {
      enforcePlan();
      const data=state(), outcome=summarize(data.rows);
      if (!canReport(data,outcome,repeatedLabelIds(data.rows))) return;
      download(reportPage(data,outcome),"text/html;charset=utf-8","secondpass-lot-report.html");
      fileStatusConfirmed=false;
      fileStatus.textContent="Readable report download started. Save the separate audit file to reopen.";
    } else if (canReplace()) {
      const example=btn.dataset.audit==="example";
      replace(example?sample:[],example?"Worked example":"",example?"example":"own");
      note.textContent=example?"Worked example loaded. Start fresh for your own material.":"New audit started.";
      lotName.focus();
    }
    refresh();
  });
  const auditFragments = new Map([
    ["#audit-name", lotName],
    ["#audit-supporting-title", audit.querySelector("#audit-supporting-title")]
  ]);
  const fragment = () => window.location?.hash || "";
  function showWorkspace(btn, destination) {
    const open=btn.dataset.workspace==="audit";
    if (audit.hidden===!open) return false;
    if (open) study.dispatchEvent(new Event("secondpass:leave-study"));
    // A delayed local import must not replace the hidden audit or interrupt the demo.
    else readVersion++;
    study.hidden=open;
    audit.hidden=!open;
    tabs.forEach(t=>t.setAttribute("aria-pressed",String(t===btn)));
    (destination || (open?audit:study).querySelector("h1"))?.focus();
    return true;
  }
  for (const btn of tabs) btn.addEventListener("click",()=>{
    // If the user leaves the audit explicitly, do not keep an audit-only
    // shortcut in the current URL, which would reopen it on refresh.
    if (btn.dataset.workspace!=="audit" && auditFragments.has(fragment())) {
      try {
        const next=new URL(window.location.href);
        next.hash="";
        window.history.replaceState(window.history.state,"",next);
      } catch (_) {} // Some local file origins restrict history writes.
    }
    showWorkspace(btn);
  });
  function followWorkspaceShortcut() {
    const key=fragment();
    const focus=auditFragments.get(key);
    if (focus && audit.hidden) {
      const auditTab=tabs.find(b=>b.dataset.workspace==="audit");
      if (auditTab && showWorkspace(auditTab,focus)) focus.scrollIntoView({block:"start"});
    } else if (key==="#secondpass-replay" && study.hidden) {
      // A deliberate history link back to the replay must reveal its host.
      const replay=study.querySelector("#secondpass-replay");
      const studyTab=tabs.find(b=>b.dataset.workspace==="study");
      if (replay && studyTab && showWorkspace(studyTab,replay)) replay.scrollIntoView({block:"start"});
    }
  }
  replace([],"","own");
  followWorkspaceShortcut();
  window.addEventListener("hashchange",followWorkspaceShortcut);
})();
