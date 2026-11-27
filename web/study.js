(function () {
  "use strict";
  const C = window.SecondPassCore, P = window.SecondPassProtocol;
  const lots = window.SecondPassStudyLots;
  const examples = window.SecondPassDemoExamples;
  const demoEvidence = window.SecondPassDemoEvidence;
  const photoPractice = window.SecondPassPhotoPractice;
  const host = document.querySelector("#study");
  const windowMs = 20000;
  // More than a tenth of a round without an opportunity to update is
  // material to a matched-time comparison, even while the tab is visible.
  const maxRoundGapMs = 2000;
  const shapes = ["▰","◆","◒","⬟","▱","◈","◉","◩"];
  const state = {phase:examples?"guide":"intro", exampleChoice:null, largeExamples:false, step:0, lot:null, slot:1, block:1, purpose:"dry-run",
    picked:new Set(), results:[], clock:null, ticker:null, armed:null, sequence:[],
    duration:windowMs, started:0, observedThrough:0, interrupted:false, media:[], token:0, actions:0, practiceAnswer:null};
  const practice = () => state.step===0;
  const visitorPractice = () => Boolean(examples) && practice();
  const controls = () => state.sequence[state.step-1];
  const fmt = n => n.toFixed(4)+" g";
  const practiceItems = shapes.concat(shapes,shapes).map((shape,i)=>({id:"practice-"+i,shape,
    color:["warm","green",""][i%3]}));
  const esc = v => String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const title = (tag,name,about) => '<div class="kicker"><span></span>'+tag+'</div><h1 tabindex="-1">'+name+'</h1><p class="lede">'+about+'</p>';
  const attribution = '<p class="pilot-attribution">Screen images and measurements: <a href="https://zenodo.org/records/12759617" rel="noreferrer">Barthet et al. (2024), WPCB Database</a>. Photos resized and re-encoded under <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="noreferrer">CC BY-SA 4.0</a>. The source marks a visually metallic class, not a chemical assay.</p>';
  function progress() {
    return '<ol class="pilot-progress" aria-label="Pilot progress">'+[examples?"Example":"Practice","Round 1","Round 2","Round 3",examples?"Results":"Export"].map((label,i)=>
      '<li'+(state.step===i?' aria-current="step"':'')+'>'+label+'</li>').join("")+'</ol>';
  }
  function evidencePanel() {
    if (!demoEvidence) return "";
    const labels=["Estimated weight only","Visual likelihood × area","Visual likelihood × estimated weight"];
    return '<details class="example-board evidence"><summary>Inspect the benchmark: earlier area cues test</summary>'+
      '<p>We ranked real, weighed fragments and gave each method the same inspection budget: 20% of the lot. Lower is better. This is a replay with perfect review assumed, not measured human or plant performance.</p>'+
      demoEvidence.map(l=>{
        const name=l.lot==="phone"?"Phone fragments":"Appliance fragments";
        const changes=l.grams.slice(0,1).concat(l.grams[2]).map(g=>(100*(1-l.grams[1]/g)));
        return '<section><h2>'+name+'</h2><p>'+l.slots.toLocaleString('en-US')+' inspection slots / '+l.n.toLocaleString('en-US')+' fragments</p>'+
          '<dl>'+l.grams.map((v,i)=>'<div><dt>'+labels[i]+'</dt><dd><meter aria-hidden="true" min="0" max="'+Math.max(...l.grams)+'" value="'+v+'"></meter><b>'+v.toFixed(2)+' g left</b></dd></div>').join('')+'</dl>'+
          '<p>Area cues left '+Math.abs(changes[0]).toFixed(1)+'% less than estimated weight alone and '+Math.abs(changes[1]).toFixed(1)+'% '+(changes[1]>=0?"less":"more")+' than the weight-aware ranking.</p></section>';
      }).join('')+'<p>Each lot was scored by a model trained on the other lot. We measure the weighed mass of visually labelled metal fragments left, not elemental metal or material diverted from disposal.</p></details>';
  }
  function replayEvidencePanel() {
    const replay = window.SecondPassReplayComparison;
    if (!replay) return "";
    const grams = value => value.toFixed(2) + " g";
    const pct = value => value.toFixed(1) + "%";
    const signedGain = value => pct(Math.abs(value)) + (value < 0 ? " more" : " less");
    const stressKeys=[["No misses","ensembleLeft","ensembleGain"],["One miss","oneMissLeft","oneMiss"],["Two misses","twoMissLeft","twoMiss"]];
    const stressSummary = '<details class="replay-quick-stress"><summary>What if a sorter misses a piece?</summary>'+
      '<p>Compare the same inspection count. Each simulated miss is replaced with the next piece on the list.</p>'+
      '<div class="stress-options" role="group" aria-label="Missed target pieces">'+stressKeys.map(([label],i)=>
        '<button class="flat" type="button" data-action="replay-stress" data-count="'+i+'" aria-pressed="'+(i===0)+
        '" aria-controls="stress-display">'+label+'</button>').join("")+'</div>'+
      '<div id="stress-display" aria-live="polite">'+stressKeys.map(([label,left,gain],i)=>
        '<div data-stress-panel="'+i+'"'+(i?' hidden':'')+'><p><b>'+label+':</b></p><ul>'+replay.lots.map(l=>
          '<li><b>'+esc(l.name)+'</b>: '+grams(l[left])+' left vs. '+grams(l.before)+' for the baseline ('+
          signedGain(l[gain])+').</li>').join("")+'</ul></div>').join("")+
      '</div><p>This replay above fills the open slots with the next-ranked pieces.</p>'+
      '<details class="miss-breakdown"><summary>What if a missed piece still uses its slot?</summary>'+
      '<p>Both rankings still attempt '+replay.pooledSlots.toLocaleString('en-US')+' pieces. If a target is not identified, its slot is spent; no replacement is checked. The same physical pieces are treated as unidentifiable for both rankings.</p>'+
      '<ul>'+replay.paidAttemptBlindness.pooled.map((r,i)=>
        '<li><b>Up to '+(i+1)+' missed '+(i?'pieces':'piece')+', worst case:</b> '+signedGain(r.gain)+
        ' target mass left across both lots ('+grams(r.left)+' vs. '+grams(r.baselineLeft)+' for the affected baseline).</li>').join("")+
      '</ul><p>After up to two misses, the worst cases by lot are '+
      signedGain(replay.paidAttemptBlindness.appliance[1].gain)+' for appliances and '+
      signedGain(replay.paidAttemptBlindness.phone[1].gain)+' for phones. These are separate worst cases, not a combined result.</p>'+
      '</details><p>This is a replay. It does not include time spent searching or measure waste diverted.</p></details>';
    const coverage = '<details class="replay-quick-stress"><summary>What if some photos are missing?</summary>'+
      '<p>In this replay both methods lost the photos of the largest 1% of pieces by photographed area, but kept the same inspection count. The missing pieces still count toward material left.</p>'+
      '<ul>'+replay.lots.map(l=>'<li><b>'+esc(l.name)+'</b> ('+l.slots.toLocaleString("en-US")+
        ' inspections; '+l.missingCapture.omitted.toLocaleString("en-US")+' photos absent): '+grams(l.ensembleLeft)+
        ' left with complete photos; <b>'+grams(l.missingCapture.challengerLeft)+
        ' left with missing photos</b>, vs. '+grams(l.missingCapture.baseLeft)+' for the equally affected baseline ('+
        signedGain(l.missingCapture.gain)+').</li>').join("")+'</ul>'+
      '<p>This is a deliberate replay stress, not an estimate of failure rates. Check capture against the enrolled IDs before ranking.</p></details>';
    const measurement = '<details class="replay-quick-stress"><summary>How sensitive is the replay to measurement and labels?</summary>'+
      '<p>Using the same archive and the same picks, we allowed each fragment’s recorded mass to vary by ±'+
      replay.uncertaintyGrams.toFixed(4)+' g in a mathematical stress test. Both methods share the same mass for each piece.</p>'+
      '<ul>'+replay.lots.map(l=>'<li><b>'+esc(l.name)+'</b>: '+l.uncertainty.point_two_miss_pct.toFixed(2)+
      '% less target left after two misses with replacements; lower bound '+l.uncertainty.lower_two_miss_pct.toFixed(2)+
      '% under that hypothetical mass tolerance. Separately, '+l.uncertainty.one_flip_cases_failing_gate.toLocaleString("en-US")+
      ' of '+l.uncertainty.label_scan_rows.toLocaleString("en-US")+
      ' possible individual label changes would break at least one review rule.</li>').join("")+'</ul>'+
      '<p>This check does not measure real labeling or instrument error, prescribe a scale, or establish a field result.</p></details>';
    const glare = '<details class="replay-quick-stress"><summary>What if glare hides part of a fragment?</summary>'+
      '<p>We added small or broad patches of simulated glare to the same photos. The baseline keeps its original photos and ranks. All lists keep their original inspection count.</p>'+
      '<ul>'+replay.lots.map(l=>'<li><b>'+esc(l.name)+'</b>, after two simulated missed pieces and replacements: '+
      signedGain(l.twoMiss)+' target mass left with original photos; '+
      signedGain(l.localGlare.glare_small.two_miss_pct)+' with small glare; '+
      signedGain(l.localGlare.glare_broad.two_miss_pct)+' with broad glare.</li>').join("")+'</ul>'+
      '<p>This is a software stress test on familiar photos, not camera calibration or expected performance in a facility.</p></details>';
    const splits = '<details class="replay-quick-stress"><summary>What if the same lot is ranked in smaller trays?</summary>'+
      '<p>We split the same archived pieces into smaller groups in '+replay.lots[0].localBatch.variants+
      ' different ways. Within each split, both methods reranked every tray and kept the same total inspection count as the full lot.</p>'+
      '<ul>'+replay.lots.map(l=>'<li><b>'+esc(l.name)+'</b>: whole-lot replay '+signedGain(l.twoMiss)+
      ' target mass left after two simulated misses. In the smaller trays, missing the two heaviest extra targets gave a range of '+signedGain(l.localBatch.worst)+
      ' to '+signedGain(l.localBatch.best)+' against the matching tray-by-tray baseline.'+
      (l.localBatch.exactWorst==null?'':' Checking every way to miss up to two extra targets gave a worst-case range of '+
        signedGain(l.localBatch.exactWorst)+' to '+signedGain(l.localBatch.exactBest)+'.')+'</li>').join("")+'</ul>'+
      '<p>Missed target pieces draw their replacements only from their own trays. These splits reuse the same archive; they are not separate physical trials.</p></details>';
    const section = l => {
      const explained = '<details class="miss-breakdown"><summary>See the grams behind the missed picks</summary>'+
        '<p>Largest extra target: <b>'+grams(l.largestAddition)+'</b>. The next-ranked replacement recovers '+
        grams(l.backfillTarget)+' of target mass in this replay.</p>'+
        '<ul><li>No misses: <b>'+grams(l.ensembleLeft)+' left</b></li>'+
        '<li>One miss and replacement: <b>'+grams(l.oneMissLeft)+' left</b></li>'+
        '<li>Two misses and replacements: <b>'+grams(l.twoMissLeft)+' left</b></li></ul>'+
        '<p>Compare each with '+grams(l.before)+' left for the untouched baseline. The number of completed inspections stays the same; neither elapsed time nor human decisions were measured.</p></details>';
      const rows = [
        ["Weight-aware baseline",l.before,l.otherBefore],
        ["Hybrid-area",l.hybridLeft,l.hybridOther],
        ["Four-head blend",l.ensembleLeft,l.ensembleOther]
      ].map(([method,left,other])=>'<tr role="row"><th role="rowheader" scope="row">'+method+'</th>'+
        '<td role="cell"><span class="replay-cell-label" aria-hidden="true">Target left</span>'+grams(left)+'</td>'+
        '<td role="cell"><span class="replay-cell-label" aria-hidden="true">Non-target inspected</span>'+grams(other)+'</td></tr>').join("");
      return '<section><h2>'+esc(l.name)+'</h2><p>'+l.slots.toLocaleString("en-US")+
        ' inspection slots out of '+l.n.toLocaleString("en-US")+' fragments per method.</p>'+
        '<table class="replay-table" role="table" aria-label="'+esc(l.name)+' comparison"><thead role="rowgroup"><tr role="row">'+
        '<th role="columnheader" scope="col">Ranking</th><th role="columnheader" scope="col">Target left</th>'+
        '<th role="columnheader" scope="col">Non-target inspected</th></tr></thead><tbody role="rowgroup">'+rows+'</tbody></table>'+
        '<p><b>Four-head vs. baseline:</b> '+signedGain(l.ensembleGain)+' target mass left. With backfill after one missed addition: '+
        signedGain(l.oneMiss)+'; after two: '+signedGain(l.twoMiss)+'.</p>'+explained+'</section>';
    };
    const pooled = [["Weight-aware baseline",replay.pooledBaselineLeft],["Experimental ranking",replay.pooledEnsembleLeft]];
    const chart = '<dl class="replay-headline">'+pooled.map(([name,value])=>
      '<div><dt>'+name+'</dt><dd><strong>'+grams(value)+'</strong><span> target left</span>'+
      '<meter aria-hidden="true" min="0" max="'+Math.max(...pooled.map(([,v])=>v))+'" value="'+value+'"></meter></dd></div>').join("")+'</dl>';
    return '<section id="secondpass-replay" tabindex="-1" class="example-board evidence replay-overview" aria-label="Replay outcome">'+
      '<p class="replay-tag">FIXED-BUDGET REPLAY / TWO FAMILIAR DATASET LOTS</p><h2>'+signedGain(replay.ensembleGain)+' target mass left</h2>'+chart+
      '<p>Same inspection budget: '+replay.pooledSlots.toLocaleString('en-US')+
      ' items per ranking (20% of each lot). Assumes every inspected piece is identified correctly. Not measured waste diversion.</p>'+
      '<p class="replay-workbench-note"><b>What changed:</b> the order for a second look. <b>What stayed fixed:</b> the same number of inspection slots and the same set of test pieces.</p>'+stressSummary+coverage+measurement+glare+splits+
      '<details class="replay-deeper"><summary>Compare experimental replay rankings</summary>'+
      '<p>The hybrid-area method left '+signedGain(replay.hybridGain)+
      ' target mass than the same weight-aware baseline (visual likelihood × estimated target weight). The experimental ranking combines four model scores.</p>'+
      replay.lots.map(section).join("")+
      '<p>Four-head stress checks skip the one or two heaviest target pieces it added over the baseline and fill those slots with the next ranks. In a separate check <b>without backfill</b>, missing the hybrid’s '+
      grams(replay.hybridLargestPhonePiece)+' phone fragment left '+signedGain(replay.hybridPhoneWithoutLargest)+' target mass than the baseline.</p>'+
      '<p>Exploratory replay on the same two known lots, assuming perfect review of the shortlist. These are grams of visually labelled target fragments, not elemental metal. This is separate from your own-lot audit and does not establish independent validation, operator benefit, equal-time performance, or waste diverted.</p></details></section>';
  }
  function guide() {
    const answered = Number.isInteger(state.exampleChoice);
    const cards = examples.map((p,i)=>'<button type="button" class="example-card" data-action="answer" data-example="'+i+
      '" aria-pressed="'+(state.exampleChoice===i)+'" data-revealed="'+(answered?(p.target?"target":"other"):"no")+
      '"><img src="'+p.photo+'" alt="'+esc(p.alt)+'" width="180" height="118"><span>'+esc(p.label)+
      '</span>'+(answered?'<small>'+(p.target?'Target':'Not the target')+'</small>':'')+'</button>').join("");
    const feedback = answered ? '<div class="example-answer"><h2 tabindex="-1" id="example-result">'+
      (examples[state.exampleChoice].target?"Yes, the wire counts.":"The wire is the target here.")+
      '</h2><p>'+esc(examples[state.exampleChoice].description)+
      (examples[state.exampleChoice].target?' A circuit board or shiny plastic can look metallic without being a target in this task.':'')+
      '</p><div class="guide-choices"><button class="primary" type="button" data-action="demo-start">Start timed demo <span aria-hidden="true">↗︎</span></button>'+
      '<button class="flat" type="button" data-action="demo-practice">Practice without a timer</button>'+
      '<p class="pilot-note">Timed demo: three 20-second rounds. Practice does not affect your results.</p></div></div>':
      '<p class="pilot-note">Pick one photo to see the answer. There’s no timer yet.</p>';
    return title("SECOND-PASS SORTING","Which piece would you pull out?","SecondPass is built to help sorters spot loose metal in shredded electronics. Try one example before comparing three ways to sort.")+
      '<p class="replay-jump"><a href="#secondpass-replay">See the equal-budget benchmark</a><span>Offline replay, not a facility result</span></p>'+
      '<section class="example-board" aria-label="Untimed photo example"><button class="flat example-size" type="button" data-action="example-size" aria-controls="example-photos" aria-pressed="'+state.largeExamples+'">Larger photos</button>'+
      '<div class="example-grid" id="example-photos" data-large="'+state.largeExamples+'">'+cards+'</div>'+feedback+'</section>'+replayEvidencePanel()+evidencePanel()+attribution;
  }
  function intro() {
    return title("MATCHED PHOTO PILOT","Sort three trays.","Make a quick visual call on each piece. The three scored rounds are 20 seconds each. You can select or undo any choice.")+
      '<form class="study-form"><div class="study-fields"><label>Photo lot<select name="lot">'+lots.map((lot,i)=>'<option value="'+i+'">'+esc(lot.name)+'</option>').join("")+'</select></label>'+
      '<label>Block<select name="block">'+[1,2,3].map(i=>'<option value="'+i+'">'+i+'</option>').join("")+'</select></label>'+
      '<label>Assigned slot<select name="slot">'+[1,2,3,4,5,6].map(i=>'<option value="'+i+'">'+i+'</option>').join("")+'</select></label></div>'+
      '<label class="check"><input type="checkbox" name="pilot"> Use this as a pilot run, only if a facilitator assigned this block and slot.</label>'+
      '<p class="pilot-note">Default is a dry run. No sign-in, names, or upload. An export stays on this device unless you choose to share it.</p>'+
      '<button class="primary" type="submit">Set up practice <span aria-hidden="true">↗︎</span></button></form>'+attribution;
  }
  function ready() {
    const name = practice()?"Practice first.":"Get ready for round "+state.step+".";
    return progress()+title("TRAY SETUP",name,practice()?
      visitorPractice()?"Try the same controls on three new photos. Practice does not affect your results.":"Learn to select and undo on illustrated pieces. Practice does not count and can end early.":
      "Pick the pieces you think look metallic. Photos are zoomed to fit; the mm label is the width of the full photo, not the fragment. Outlines are suggestions.")+
      '<div class="bench"><div class="ready pilot-ready"><span class="ready-code">'+(state.phase==="loading"?"PREPARING TRAY":state.phase==="error"?"TRAY NOT READY":"TRAY READY")+
      '</span><h2>'+ (state.phase==="error"?"The photos did not finish loading.":visitorPractice()?"Practice at your own pace.":"20 seconds. Select what looks metallic.")+'</h2><p>'+
      (state.phase==="error"?"Your current run is paused; no timer was started.":visitorPractice()?"Tap a card to select it. Tap it again to undo. End practice when you are ready.":"You will not see the tray before the clock starts. Scores stay hidden until all rounds are complete.")+'</p>'+
      (state.phase==="loading"?'<span role="status">Preparing the pieces…</span>':state.phase==="error"?
      '<button type="button" data-action="retry" class="primary">Try loading again</button>':
      '<button type="button" class="primary" data-action="start">Start '+(visitorPractice()?"untimed practice":practice()?"practice":"20-second round "+state.step)+' <span aria-hidden="true">↗︎</span></button>')+
      '</div></div><div class="pilot-actions"><button type="button" class="flat" data-action="cancel">Cancel this run</button></div>';
  }
  function pieceMarkup(p,i,hints) {
    const hint = hints.has(p.id);
    const img = p.photo ? '<img alt="" aria-hidden="true" draggable="false" src="'+p.photo+'">' :
      '<span aria-hidden="true" class="practice-icon '+p.color+'">'+p.shape+'</span>';
    const photoWidth = p.photo ? p.photoWidthMm.toFixed(1) : null;
    return '<button type="button" class="piece'+(p.photo?" has-photo":"")+(hint?" suggested":"")+'" data-piece="'+esc(p.id)+'" aria-label="Piece '+(i+1)+(photoWidth?", photo frame "+photoWidth+" millimeters wide":"")+(hint?", suggested":"")+'" aria-pressed="'+state.picked.has(p.id)+'">'+img+
      (photoWidth?'<span class="photo-scale" aria-hidden="true">'+photoWidth+' mm</span>':"")+(visitorPractice() && hint?'<span class="practice-suggested" aria-hidden="true">Suggested</span>':"")+
      '<span class="piece-number">'+String(i+1).padStart(2,"0")+'</span><span class="pick-indicator" aria-hidden="true"></span></button>';
  }
  function photoPracticeLive() {
    const response = state.practiceAnswer;
    const hasAnswer = response !== null;
    // Hint on the non-target board demonstrates what a suggestion does (not a model result).
    const hints = new Set(hasAnswer ? [state.armed[1].id] : []);
    const cards = state.armed.map((p,i)=>pieceMarkup(p,i,hints)).join("");
    const feedback = hasAnswer ? '<section class="photo-feedback" aria-label="Practice answer"><h2 id="practice-answer" tabindex="-1">'+
      (response.correct?"You found the loose metal.":"Piece 03 is the loose metal.")+'</h2><ol>'+
      state.armed.map(p=>'<li>'+esc(p.feedback)+'</li>').join("")+'</ol>'+
      '<p>Try tapping <b>Piece 02</b> twice. The dashed <b>Suggested</b> label stays; the checkmark appears only when you pick it. This example deliberately hints at a non-target.</p></section>' : '';
    return progress()+title("PHOTO PRACTICE / NOT SCORED","Pick the loose metal.",
      "Tap a whole card to pick it, then tap it again to undo. Look for loose metal, not just a shiny surface.")+
      '<div class="bench"><div class="benchbar"><span>3 NEW PHOTOS</span><span><b id="pick-count">'+state.picked.size+
      '</b> SELECTED</span><span class="untimed-marker">NO TIMER</span></div><div class="pieces photo-practice" aria-label="Practice photos">'+cards+'</div></div>'+
      feedback+'<div class="pilot-actions">'+(hasAnswer?
      '<button type="button" class="primary" data-action="finish">Finish practice</button>':
      '<button type="button" class="primary" data-action="practice-check"'+(state.picked.size?'':' disabled')+'>Check my pick</button>'+
      '<button type="button" class="flat" data-action="finish">Skip practice</button>')+
      '</div><span class="sr-only" id="pick-announcement" aria-live="polite"></span>';
  }
  function live() {
    if (visitorPractice()) return photoPracticeLive();
    const assisted = practice() || controls().arm!=="A";
    const cueText = examples && !practice() ? { A:"No hints", B:"Hints favor larger-looking metal candidates", C:"Hints favor potentially heavier metal candidates" }[controls().arm] : assisted?"Outlined pieces: suggested":"No outlines this round";
    const hits = new Set(practice()?[1,4,7,12,20].map(i=>practiceItems[i].id):
      P.shortlist(state.armed,controls().arm,examples?3:5));
    return progress()+title(practice()?"WARM-UP / NOT SCORED":"SORTING / ROUND "+state.step+" OF 3",
      "Pick the metallic pieces.","Tap or click a whole card to pick it. Use the same card again to undo. An outline is only a suggestion; a checkmark means you picked it.")+
      '<div class="bench"><div class="benchbar"><span>TRAY / '+state.armed.length+' PIECES</span><span><b id="pick-count">0</b> SELECTED</span>'+
      (visitorPractice()?'<span class="untimed-marker">NO TIMER</span>':'<span id="clock" role="timer" aria-label="Time remaining">00:20</span>')+
      '</div><div class="pieces" aria-label="Fragment tray">'+state.armed.map((p,i)=>pieceMarkup(p,i,hits)).join("")+
      '</div></div><div class="pilot-actions"><span class="field-note">'+cueText+
      '</span><button type="button" class="flat" data-action="finish">'+(practice()?"Finish practice":"Stop round early")+'</button></div>'+
      '<span class="sr-only" id="pick-announcement" aria-live="polite"></span>';
  }
  function breakPage() {
    const label=practice()?"Practice complete.":"Round "+state.step+" complete.";
    return progress()+title("BETWEEN TRAYS",label,"No scores are shown between rounds.")+
      '<button type="button" class="primary" data-action="next">Prepare round '+(state.step+1)+' <span aria-hidden="true">↗︎</span></button>';
  }
  function hasFlag() { return state.results.some(r=>r.early||r.interrupted); }
  function reviewPieces(name,r,i) {
    const groups=[
      ["Target picked",p=>p.selected && p.target],
      ["Target missed",p=>!p.selected && p.target],
      ["Other picked",p=>p.selected && !p.target]
    ].map(([label, inGroup])=>{
      const matches=r.review.filter(inGroup);
      return '<section class="review-group"><h3>'+label+' <span>'+matches.length+'</span></h3>'+
        (!matches.length ? '<p>None in this round.</p>' : '<ul>'+matches.map(p=>
          '<li><img src="'+p.photo+'" width="100" height="72" loading="lazy" alt="Fragment photo for piece '+p.number+
          '"><strong>Piece '+p.number+'</strong><span>'+fmt(p.mass)+'</span></li>').join("")+'</ul>')+'</section>';
    }).join("");
    const photosId="review-photos-"+(i+1);
    return '<details class="example-board piece-review"><summary>Review the pieces from round '+(i+1)+
      ' <span>· '+name+'</span></summary><p>Piece numbers match the tray you saw. These labels describe what the source classified visually, not what would be accepted by a recycler.</p>'+
      '<button type="button" class="flat review-size" data-action="review-size" data-round="'+(i+1)+'" aria-controls="'+photosId+'" aria-pressed="false">Larger review photos</button>'+
      '<div id="'+photosId+'" class="review-photos" data-large="false">'+groups+'</div></details>';
  }
  function result() {
    const names={A:"Unaided",B:"Area-based cues",C:"Weight-based cues"};
    const cell=(label,value)=>'<td role="cell"><span class="compact-label" aria-hidden="true">'+label+'</span>'+value+'</td>';
    const roundTime=r=>{
      const note=r.interrupted ? (r.early ? "Interrupted and ended early" : "Interrupted") :
        r.early ? "Ended early" : "";
      return '<span class="pilot-time-value">'+(r.elapsedMs/1000).toFixed(2)+' s</span>'+
        (note ? '<span class="pilot-time-note">'+note+'</span>' : "");
    };
    const rows=state.results.map(r=>'<tr role="row"><th scope="row" role="rowheader">'+names[r.arm]+'</th>'+
      cell(examples?"Target picked":"Starting target",fmt(examples?r.metrics.recovered:r.metrics.available))+cell("Target left",fmt(r.metrics.residue))+
      cell("Other picked",fmt(r.metrics.nonTarget))+cell("Time",roundTime(r))+'</tr>').join("");
    return '<div class="pilot-results">'+progress()+title("RUN COMPLETE",examples?"See what you found.":state.purpose==="pilot"?"Pilot export ready.":"Dry run complete.",examples?"Target left is what you missed on that tray. The trays differ, so these rounds do not tell us which hint works better.":"One run cannot establish effectiveness. This is a photo-selection result, not material recovered or diverted from disposal.")+
      (hasFlag()?'<p class="pilot-warning" role="status">At least one round was interrupted or ended early. '+(examples?'These rounds did not all run under the same conditions.':'Keep the export, but exclude the run from matched-time comparisons.')+'</p>':"")+
      '<div class="table-wrap" role="region" aria-label="Result per condition" tabindex="0"><table role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader">Condition</th><th role="columnheader">'+(examples?"Target picked":"Starting target")+'</th><th role="columnheader">Target left</th><th role="columnheader">Other picked</th><th role="columnheader">Time</th></tr></thead><tbody role="rowgroup">'+rows+
      '</tbody></table></div>'+(examples?state.results.map((r,i)=>reviewPieces(names[r.arm],r,i)).join(""):"")+'<div class="hero-actions">'+(examples?"":'<button type="button" class="primary" data-action="download">Download run JSON <span aria-hidden="true">↓︎</span></button>')+
      '<button type="button" class="flat" data-action="cancel">'+(examples?"Start over":"Return to setup")+'</button></div><p class="pilot-note" id="export-status" role="status"></p>'+replayEvidencePanel()+evidencePanel()+attribution+'</div>';
  }
  function draw() {
    host.innerHTML = state.phase==="guide" ? guide() : state.phase==="intro" ? intro() : state.phase==="live" ? live() :
      state.phase==="break" ? breakPage() : state.phase==="done" ? result() : ready();
    const focus = state.phase==="live" ? host.querySelector(state.practiceAnswer && visitorPractice() ? "#practice-answer" : "[data-piece]") : host.querySelector("h1");
    if (!host.hidden) {
      focus?.focus({preventScroll:true});
      if (state.phase!=="live") window.scrollTo(0,0);
      else if (focus?.dataset.piece && !visitorPractice()) {
        const piece = focus.getBoundingClientRect();
        const strip = host.querySelector(".benchbar").getBoundingClientRect();
        const obscuredTop = strip.top <= 1 && strip.bottom > 0 ? strip.bottom : 0;
        if (piece.top < obscuredTop || piece.bottom > window.innerHeight) {
          focus.scrollIntoView({block:"center",inline:"nearest",behavior:"auto"});
        }
      }
    }
  }
  async function load(items) {
    const photos=items.filter(x=>x.photo);
    state.media=photos.map(()=>new Image());
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=1;
    const verify=image=>{
      const ctx=canvas.getContext("2d");
      if (!ctx) return false;
      ctx.clearRect(0,0,1,1);
      ctx.drawImage(image,0,0,1,1);
      return ctx.getImageData(0,0,1,1).data[3]>0;
    };
    await Promise.all(state.media.map((image,i)=>C.preparePhoto(image,photos[i].photo,verify)));
  }
  async function prepare() {
    const token=++state.token;
    if (practice() && !visitorPractice()) {
      state.armed=practiceItems;
      state.phase="ready"; draw(); return;
    }
    state.phase="loading"; draw();
    const tray = visitorPractice() ? null : state.lot.trays.find(t=>t.id===controls().tray);
    const pieces = tray ? C.shuffle(tray.pieces, 7331+tray.id*389) : photoPractice;
    try { await load(pieces); }
    catch (_) { if (token===state.token) {state.phase="error"; draw();} return; }
    if (token!==state.token) return;
    state.armed=pieces; state.phase="ready"; draw();
  }
  function observeClock() {
    const now = performance.now();
    if (!practice()) {
      // Only count the unobserved part inside the round's original deadline.
      const through = Math.min(now,state.started+windowMs);
      if (through-state.observedThrough>maxRoundGapMs) state.interrupted=true;
      state.observedThrough=through;
    }
    return now-state.started;
  }
  function tick() {
    if (state.phase!=="live" || visitorPractice()) return;
    const left=windowMs-observeClock();
    if (left<=0) {finish(false); return;}
    document.querySelector("#clock").textContent="00:"+String(Math.ceil(left/1000)).padStart(2,"0");
  }
  function finish(requestedEarly) {
    if (state.phase!=="live") return;
    clearTimeout(state.clock); clearInterval(state.ticker);
    const elapsedMs = Math.max(0,Math.floor(observeClock()));
    const early = requestedEarly && elapsedMs<windowMs;
    if (!practice()) {
      const metrics=C.score(state.armed,state.picked);
      state.results.push({...controls(), elapsedMs:early?elapsedMs:windowMs,
        interrupted:state.interrupted||document.hidden, early, actions:state.actions,
        metrics:{available:metrics.available,recovered:metrics.recovered,residue:metrics.residue,
          nonTarget:metrics.nonTarget,count:metrics.count},
        ...(examples ? {review:state.armed.map((p,i)=>({number:String(i+1).padStart(2,"0"),
            selected:state.picked.has(p.id),target:p.target,mass:p.mass,photo:p.photo}))} : {})
      });
    }
    state.media=[]; state.armed=null;
    if (state.step===3) {state.step=4; state.phase="done";}
    else state.phase="break";
    draw();
  }
  function exportRun() {
    const payload={protocol:"secondpass-screen-v1",fixture:window.SecondPassStudyFixture,
      purpose:state.purpose,lot:state.lot.id,slot:state.slot,block:state.block,rounds:state.results};
    const file="secondpass-"+payload.purpose+"-"+payload.lot+"-b"+payload.block+"-s"+payload.slot+".json";
    const href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)+"\n"],{type:"application/json"}));
    const link=document.createElement("a");
    link.href=href; link.download=file;
    host.append(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(href),10000);
    document.querySelector("#export-status").textContent="Download requested. No data was sent.";
  }
  host.addEventListener("submit",event=>{
    event.preventDefault();
    if (state.phase!=="intro") return;
    const form=event.target;
    const slot=Number(form.querySelector('[name="slot"]').value);
    const block=Number(form.querySelector('[name="block"]').value);
    const lot=lots[Number(form.querySelector('[name="lot"]').value)];
    if (!lot) return;
    state.lot=lot; state.slot=slot; state.block=block;
    state.purpose=form.querySelector('[name="pilot"]').checked?"pilot":"dry-run";
    state.sequence=P.assignment(slot,block);
    state.step=0; state.results=[]; prepare();
  });
  host.addEventListener("click",event=>{
    const button=event.target.closest("button");
    if (!button) return;
    if (button.dataset.piece && state.phase==="live") {
      if (!visitorPractice() && observeClock()>=windowMs) {finish(false);return;}
      const id=button.dataset.piece;
      if(state.picked.has(id)) state.picked.delete(id);else state.picked.add(id);
      state.actions++;
      button.setAttribute("aria-pressed",String(state.picked.has(id)));
      document.querySelector("#pick-count").textContent=state.picked.size;
      document.querySelector("#pick-announcement").textContent=state.picked.size+" selected";
      const check=host.querySelector('[data-action="practice-check"]');
      if (check) check.disabled=state.picked.size===0;
      return;
    }
    switch(button.dataset.action) {
      case "replay-stress": {
        const count=button.dataset.count;
        if (!examples || !["guide","done"].includes(state.phase) || !["0","1","2"].includes(count)) break;
        const panel=host.querySelector(".replay-quick-stress");
        if (!panel) break;
        for (const item of panel.querySelectorAll("[data-stress-panel]")) item.hidden=item.dataset.stressPanel!==count;
        for (const item of panel.querySelectorAll('[data-action="replay-stress"]')) item.setAttribute("aria-pressed",String(item.dataset.count===count));
        break;
      }
      case "review-size": {
        const round=Number(button.dataset.round);
        if (!examples || state.phase!=="done" || !Number.isInteger(round) || round<1 || round>state.results.length) break;
        const photos=host.querySelector("#review-photos-"+round);
        if (!photos) break;
        const next=photos.getAttribute("data-large")!=="true";
        photos.setAttribute("data-large",String(next));
        button.setAttribute("aria-pressed",String(next));
        break;
      }
      case "example-size":
        if (examples && state.phase==="guide") {
          state.largeExamples=!state.largeExamples;
          button.setAttribute("aria-pressed",String(state.largeExamples));
          host.querySelector("#example-photos").setAttribute("data-large",String(state.largeExamples));
        }
        break;
      case "answer":
        if (examples && state.phase==="guide") {
          const choice=Number(button.dataset.example);
          if (!Number.isInteger(choice)||!examples[choice]) break;
          state.exampleChoice=choice; draw(); host.querySelector("#example-result").focus();
        }
        break;
      case "demo-practice":
      case "demo-start":
        if (examples && state.phase==="guide" && Number.isInteger(state.exampleChoice)) {
          state.lot=window.SecondPassDemoLot; state.slot=1; state.block=1;
          state.purpose="dry-run"; state.sequence=P.assignment(state.slot,state.block);
          state.step=button.dataset.action==="demo-practice"?0:1;state.results=[];prepare();
        }
        break;
      case "practice-check":
        if (state.phase==="live" && visitorPractice() && state.practiceAnswer===null && state.picked.size) {
          state.practiceAnswer={correct:state.picked.size===1 && state.armed.some(p=>p.target && state.picked.has(p.id))};
          state.picked.clear(); draw();
          host.querySelector("#practice-answer").focus();
        }
        break;
      case "retry": if (state.phase==="error") prepare(); break;
      case "cancel":
        if (state.phase!=="live" && (state.phase==="done" || !state.results.length || window.confirm("Discard the unfinished run?"))) {
          state.token++; state.media=[]; state.results=[]; state.exampleChoice=null; state.step=0; state.phase=examples?"guide":"intro"; draw();
        }
        break;
      case "next": if (state.phase==="break") {state.step++;prepare();} break;
      case "start":
        if (state.phase!=="ready" || document.hidden) break;
        state.picked=new Set();state.practiceAnswer=null;state.actions=0;state.interrupted=false;state.phase="live";draw();
        state.observedThrough=state.started=performance.now();
        if (!visitorPractice()) {
          state.clock=setTimeout(()=>finish(false),windowMs);state.ticker=setInterval(tick,125);
        }
        break;
      case "finish":finish(true);break;
      case "download":if(!examples && state.phase==="done")exportRun();break;
    }
  });
  host.addEventListener("secondpass:leave-study",()=>{if (state.phase==="live") state.interrupted=true;});
  document.addEventListener("visibilitychange",()=>{
    if (state.phase==="live" && document.hidden) state.interrupted=true;
    tick();
  });
  draw();
})();
