// Interaction coverage for the compiled audit entry point, not a browser test.
// A deliberately small DOM double delegates the actual events, and the file picker
// and object-URL download are substituted at the boundary. No layout, focus,
// real picker/download, network, or cross-browser behavior is verified here.
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const a = require('node:assert/strict');

function buildScripts(changeFixtures) {
 const app = path.resolve(__dirname, '..');
 const work = fs.mkdtempSync(path.join(os.tmpdir(), 'secondpass-audit-test-'));
 try {
  for (const name of ['build.py', 'web']) {
   fs.cpSync(path.join(app, name), path.join(work, name), { recursive: true });
  }
  fs.mkdirSync(path.join(work, 'benchmark'));
  for (const file of ['results.json', 'hybrid-replay.json', 'robust-ensemble-results.json', 'audit-frozen-mass-results.json', 'capture-omission-display.json', 'measurement-uncertainty-display.json', 'local-glare-display.json', 'tray-boundary-display.json', 'field-generated-examples.json', 'paid-attempt-blindness-display.json']) {
   fs.copyFileSync(path.join(app, 'benchmark', file), path.join(work, 'benchmark', file));
  }
  if (changeFixtures) changeFixtures(path.join(work, 'benchmark'));
  execFileSync(process.env.PYTHON || 'python3', [path.join(work, 'build.py')], {stdio:'pipe'});
  const html = fs.readFileSync(path.join(work, 'site', 'index.html'), 'utf8');
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, script]) => script);
 } finally {
  fs.rmSync(work, { recursive: true, force: true });
 }
}
function buildAuditCode() {
 const script = buildScripts().find(code => code.includes('secondpass-lot-audit-v1'));
 a.ok(script, 'compiled audit entry point missing');
 return script;
}
class E{
 constructor(p){Object.assign(this,{p,children:[],listeners:{},attrs:{},value:'',hidden:false,dataset:{},textContent:''});}
 addEventListener(k,f){this.listeners[k]=f;} focus(){this.focused=true;} scrollIntoView(options){this.scroll=options;} setAttribute(k,v){this.attrs[k]=String(v);} getAttribute(k){return this.attrs[k]??null;} removeAttribute(k){delete this.attrs[k];}
 append(e){e.p=this;this.children.push(e);}
 get firstChild(){return this.children[0]??null;}
 removeChild(e){if(!this.children.includes(e))throw Error("not a child");this.children=this.children.filter(c=>c!==e);e.p=null;return e;}
 remove(){if(this.p)this.p.removeChild(this);}
 get firstElementChild(){return this.children[0];}
 get nextElementSibling(){return this.p.children[this.p.children.indexOf(this)+1];} get previousElementSibling(){return this.p.children[this.p.children.indexOf(this)-1];}
 dispatchEvent(e){this.listeners[e.type]?.(e);} click(){this.capture?.(this);}
 set innerHTML(markup){this.markup=markup;this.nodes={};
  const check=markup.match(/data-action="practice-check"( disabled)?>/);
  if(check){const e=new E(this);e.disabled=!!check[1];this.nodes['[data-action="practice-check"]']=e;}
  for(const token of markup.matchAll(/(?:id|data-key|data-audit)="([^"]+)"/g)){
   const item=new E(this); let [x,key]=token;
   if(x.startsWith('id'))this.nodes['#'+key]=item;
   if(x.startsWith('data-key')){item.dataset.key=key;item.matches=q=>q.includes('[data-key]');this.nodes['[data-key="'+key+'"]']=item;}
   if(x.startsWith('data-audit')){item.dataset.audit=key;this.nodes['[data-audit="'+key+'"]']=item;item.closest=q=>q==='.audit-row'?this:item;}
  }
  if(markup.includes('<h1'))this.nodes.h1=new E(this);
 }
 get innerHTML(){return this.markup||'';} querySelector(q){if(q==='input')return this.querySelectorAll('[data-key]')[0];return this.nodes?.[q]||null;}
 querySelectorAll(q){a.equal(q,'[data-key]');return Object.entries(this.nodes||{}).filter(([k])=>k.startsWith('[data-key')).map(([,v])=>v);}
}
function world(code,{hash=""}={}){
 const audit=new E(),study=new E(),body=new E(),tabs=[new E(),new E()], downloads=[], blobs=new Map();
 study.innerHTML='<h1>study</h1><section id="secondpass-replay"></section>';audit.hidden=true;
 ["study","audit"].forEach((n,i)=>tabs[i].dataset.workspace=n);
 let confirm=false, asks=0, leftStudy=0;
 study.addEventListener("secondpass:leave-study",()=>leftStudy++);
 const location=new URL("file:///local/index.html"+hash);
 const NativeURL=class extends URL {};
 NativeURL.createObjectURL=b=>{const u='testblob:'+blobs.size;blobs.set(u,b);return u;};
 NativeURL.revokeObjectURL=u=>blobs.delete(u);
 const win=Object.create(null);
 const document={body,querySelector:q=>q==='#audit'?audit:q==='#study'?study:null,querySelectorAll:()=>tabs,
 createElement:n=>{const el=new E();if(n==='a')el.capture=(link)=>downloads.push({name:link.download,blob:blobs.get(link.href)});return el;}};
 const c={document,Blob,Event,TextDecoder,URL:NativeURL,location,
  history:{state:null,replaceState(_s,_t,next){location.href=next.href;}},
  setTimeout:f=>{},confirm:()=>{asks++;return confirm;}};
 c.addEventListener=(name,fn)=>{a.equal(win[name],undefined);win[name]=fn;};
 c.removeEventListener=(name,fn)=>{a.equal(win[name],fn);delete win[name];};
 c.window=c;vm.runInNewContext(code,c);
 const select=q=>audit.querySelector(q), rows=select('#audit-rows'), note=select('#audit-status'), m=select('#audit-message'), stats=select('#audit-stats');
 const action=(type,i)=>{const k='[data-audit="'+type+'"]';return i===undefined?select(k):rows.children[i].querySelector(k);};
 const inputEvent=t=>audit.listeners.input({target:t}); const click=(type,i,force=false)=>{const e=action(type,i);a(e);if(force || (!e.disabled && !e.hidden))audit.listeners.click({target:e});};
 return {audit,study,tabs,location,get leftStudy(){return leftStudy;},hash(next){location.hash=next;win.hashchange();},
 rows,note,fileStatus:select('#audit-save-status'),m,stats,downloads,setActive(el){document.activeElement=el;},planStatus:select('#audit-plan-status'),labelWarning:select('#audit-duplicate-labels'),getAction:action,tab:n=>tabs[n].listeners.click(),click,input(i,v){for(const [key,val] of Object.entries(v)){const t=rows.children[i].querySelector('[data-key="'+key+'"]');a(t);t.value=val;inputEvent(t);}},
 setName(n){const el=select('#audit-name');el.value=n;el.matches=q=>q.includes('#audit-name');inputEvent(el);},
 getName:()=>select('#audit-name').value, getField:(i,k)=>rows.children[i].querySelector('[data-key="'+k+'"]'),
 acceptConfirm(v){confirm=v}, get asks(){return asks},
 beforeLeave(){let prevented=false;const event={preventDefault(){prevented=true;}};
  win.beforeunload?.(event);return [prevented,event.returnValue];},
 load(file,{csv=false}={}){const input=select(csv?'#audit-csv-file':'#audit-file');input.files=[file];return input.listeners.change({currentTarget:input});}
 };
}
const assertNoTotals=w=>{a.equal((w.stats.innerHTML.match(/Not ready/g)||[]).length,3);a.doesNotMatch(w.stats.innerHTML, /\d+(?:\.\d+)?%/);};
const bytes=s=>Buffer.from(s);
const file=s=>({size:bytes(s).length,arrayBuffer:async()=>bytes(s)});
test('compiled own-lot audit preserves verified and unfinished rows across export/import', async () => {
 const code = buildAuditCode();
 const w=world(code);w.tab(1);a.equal(w.audit.hidden,false);assertNoTotals(w);
 w.setName('QA own lot');w.input(0,{label:'copper offcut',g:'1e2',type:'unknown',baseline:'discarded',actual:'kept'});
 assertNoTotals(w);a.equal(w.getField(0,'g').attrs['aria-invalid'],'true');a.match(w.m.textContent,/1 row\(s\) need a positive mass.*1 row\(s\) need a material check/);
 w.input(0,{g:'18.125',type:'target'});
 w.click('add');w.input(1,{label:'connector',g:'7.1',type:'target',baseline:'discarded',actual:'discarded'});
 w.click('add');w.input(2,{label:'retainer',g:'2.025',type:'target',baseline:'kept',actual:'discarded'});
 w.click('add');w.input(3,{label:'non-target',g:'42',type:'other'});
 a.match(w.stats.innerHTML,/<dd>25.225 g<\/dd>.*<dd>9.125 g<\/dd>.*<dd>63.8% less<\/dd>/);
 a.match(w.m.textContent,/18.125 g kept.*2.025 g newly discarded.*16.1 g less/);
 w.click('save');a.equal(w.downloads[0].name,'secondpass-lot-audit.json');
 const json=await w.downloads[0].blob.text(), data=JSON.parse(json);
 a.deepEqual([data.source,data.lot,data.rows.length],['own','QA own lot',4]);
 const fresh=world(code);fresh.tab(1);await fresh.load(file(json));
 a.equal(fresh.note.textContent,'Saved audit opened.');a.equal(fresh.getField(1,'g').value,'7.1');
 a.equal(fresh.stats.innerHTML,w.stats.innerHTML); a.equal(fresh.m.textContent,w.m.textContent);
 fresh.click('save');a.equal(await fresh.downloads[0].blob.text(),json);
 await fresh.load(file(JSON.stringify({...data,rows:[{...data.rows[0],type:'unverified-but-shiny'}]})));
 a.match(fresh.note.textContent,/current audit is unchanged/);a.equal(fresh.getName(),'QA own lot');a.equal(fresh.stats.innerHTML,w.stats.innerHTML);
 const huge={size:1280*1024+1,arrayBuffer:()=>{a.fail('Over-limit content should not be read');}};await fresh.load(huge);a.match(fresh.note.textContent,/unchanged/);
 fresh.input(2,{actual:'unknown'});assertNoTotals(fresh);await fresh.load(file(json));a.equal(fresh.asks,1);assertNoTotals(fresh);
 let finish;const reading=fresh.load({size:100,arrayBuffer:()=>new Promise(resolve=>finish=resolve)});fresh.setName('Newer local edit');finish(bytes(json));await reading;a.equal(fresh.getName(),'Newer local edit');a.equal(fresh.asks,1);
 fresh.click('save');const draft=await fresh.downloads[1].blob.text();
 const third=world(code);await third.load(file(draft));assertNoTotals(third);a.equal(third.getName(),'Newer local edit');
 fresh.acceptConfirm(true);fresh.click('clear');assertNoTotals(fresh);a.equal(fresh.rows.children.length,1);a.equal(fresh.getName(),'');
 fresh.click('example');a.match(fresh.m.textContent,/Illustrative example. Not measured savings/);a.match(fresh.stats.innerHTML,/40.0% less/);
 fresh.click('save');const example=JSON.parse(await fresh.downloads[2].blob.text());a.equal(example.source,'example');a.equal(example.rows[0].label,'Wire bundle');
});
test('maximum own locked JSON reopens even with the longest escaped fields', async () => {
 const app=world(buildAuditCode());
 const lot='\u0001'.repeat(80), rows=Array.from({length:1000},(_,i)=>({
  id:1_000_000_000-i,label:'\u0001'.repeat(76)+String(i).padStart(4,'0'),g:'\u0002'.repeat(10),
  type:'unknown',baseline:'discarded',actual:'discarded'
 }));
 const draft={schema:'secondpass-lot-audit-v1',source:'example',lot,rows,firstPass:{revisions:1_000_000_000,snapshot:null}};
 await app.load(file(JSON.stringify(draft)));
 a.equal(app.note.textContent,'Saved audit opened.');a.equal(app.rows.children.length,1000);
 app.click('lock');app.click('save');
 const json=await app.downloads[0].blob.text();
 a.ok(bytes(json).length>1024*1024&&bytes(json).length<=1280*1024);
 // Overestimate every ID as ten digits and every variable text unit as
 // six JSON-escaped bytes; fixed schema/key/indent bytes are serialized exactly.
 const worstRow={...rows[0],label:lot};
 const worstRows=Array(1000).fill(worstRow);
 const worst={...draft,rows:worstRows,firstPass:{...draft.firstPass,
  snapshot:{lot,hadFinalOutcome:false,rows:worstRows.map(({id,label,baseline})=>({id,label,baseline}))}}};
 a.ok(bytes(JSON.stringify(worst,null,2)).length<=1280*1024);
 const fresh=world(buildAuditCode());await fresh.load(file(json));
 a.equal(fresh.note.textContent,'Saved audit opened.');a.equal(fresh.rows.children.length,1000);
 a.equal(fresh.getField(999,'label').value,rows[999].label);
 a.equal(fresh.getField(999,'g').value,rows[999].g);
 a.equal(fresh.getField(999,'baseline').disabled,true);
 fresh.click('save');
 a.equal(await fresh.downloads[0].blob.text(),json);
});
test('compiled optional lock survives reopen, protects the baseline and marks revisions', async () => {
 const code=buildAuditCode(), w=world(code);
 w.tab(1);w.setName('Lot 31');
 w.input(0,{g:'18.125',baseline:'discarded'});
 a.equal(w.getAction('lock').disabled,true);
 w.input(0,{label:'copper offcut'});
 w.click('add');
 w.input(1,{label:'retainer',g:'2.025'});
 a.equal(w.getAction('lock').disabled,true);
 w.input(1,{baseline:'kept'});
 w.click('add'); // unused placeholder must not become a phantom locked row
 w.click('lock');a.equal(w.rows.children.length,2);assertNoTotals(w);
 a.match(w.planStatus.textContent,/First-pass plan locked.*does not prove when/);
 a.equal(w.getAction('add').disabled,true);a.equal(w.getAction('remove',0).disabled,true);
 a.equal(w.getField(0,'label').readOnly,true);a.equal(w.getField(0,'baseline').disabled,true);
 a.ok(!w.getField(0,'g').disabled && !w.getField(0,'type').disabled && !w.getField(0,'actual').disabled);
 w.click('add',undefined,true);w.click('remove',0,true);
 w.setName('erroneous change');w.input(0,{label:'wrong identity',baseline:'kept'});
 a.equal(w.getName(),'Lot 31');a.equal(w.getField(0,'label').value,'copper offcut');
 a.equal(w.getField(0,'baseline').value,'discarded');a.equal(w.rows.children.length,2);
 w.input(0,{type:'target',actual:'kept'});w.input(1,{type:'target',actual:'discarded',g:'3.125'});
 a.match(w.stats.innerHTML,/18.125 g.*3.125 g.*82.8% less/);
 w.click('save');const initial=await w.downloads[0].blob.text();
 const data=JSON.parse(initial);
 a.deepEqual(data.rows.map(r=>r.id),[1,2]);a.deepEqual(data.firstPass,{revisions:0,snapshot:{
  lot:'Lot 31',hadFinalOutcome:false,
  rows:[{id:1,label:'copper offcut',baseline:'discarded'},{id:2,label:'retainer',baseline:'kept'}]
 }});
 const fresh=world(code);await fresh.load(file(initial));
 a.equal(fresh.getField(0,'baseline').disabled,true);a.equal(fresh.stats.innerHTML,w.stats.innerHTML);
 fresh.click('save');a.equal(await fresh.downloads[0].blob.text(),initial);
 const wrong=JSON.parse(initial);wrong.rows[0].baseline='kept';
 await fresh.load(file(JSON.stringify(wrong)));a.match(fresh.note.textContent,/current audit is unchanged/);
 wrong.rows[0].baseline='discarded';wrong.rows[0].id=2;
 await fresh.load(file(JSON.stringify(wrong)));a.match(fresh.note.textContent,/current audit is unchanged/);
 fresh.click('revise');a.equal(fresh.getField(0,'baseline').disabled,true);a.equal(fresh.asks,1);
 fresh.acceptConfirm(true);fresh.click('revise');a.equal(fresh.getField(0,'baseline').disabled,false);
 a.match(fresh.planStatus.textContent,/Baseline revised.*Unlocked/);
 fresh.input(0,{baseline:'kept'});fresh.click('remove',1);fresh.click('add');
 fresh.input(1,{label:'replacement',g:'1',type:'other',baseline:'discarded',actual:'discarded'});
 fresh.click('lock');a.match(fresh.planStatus.textContent,/Baseline revised.*Locked after final outcomes/);
 fresh.click('save');const revised=JSON.parse(await fresh.downloads[1].blob.text());
 a.deepEqual(revised.rows.map(r=>r.id),[1,3]);a.equal(revised.firstPass.revisions,1);
 const reopened=world(code);await reopened.load(file(JSON.stringify(revised)));
 a.match(reopened.planStatus.textContent,/Baseline revised.*Locked after final outcomes/);
 const legacy=world(code);
 const prior={schema:data.schema,lot:data.lot,source:data.source,rows:data.rows.map(({id,...r})=>r)};
 await legacy.load(file(JSON.stringify(prior)));a.match(legacy.note.textContent,/opened/);
 a.equal(legacy.getField(0,'baseline').disabled,false);a.equal(legacy.stats.innerHTML,w.stats.innerHTML);
 legacy.click('save');const upgraded=JSON.parse(await legacy.downloads[0].blob.text());
 a.deepEqual(upgraded.firstPass,{revisions:0,snapshot:null});a.deepEqual(upgraded.rows.map(r=>r.id),[1,2]);
});
test('compiled benchmark keeps equal-budget replay figures distinct from live sorting and own-lot evidence', () => {
 const scripts=buildScripts();
 const host=new E(), sandbox={document:{querySelector:q=>q==='#study'?host:null,addEventListener(){}},scrollTo(){}};
 sandbox.window=sandbox;
 vm.createContext(sandbox);
 for (const script of scripts.filter(script=>!script.includes("secondpass-lot-audit-v1")&&!script.includes("secondpass-digital-capture-v1"))) vm.runInContext(script,sandbox);
 const markup=host.innerHTML;
 a.match(markup,/Inspect the benchmark/);
 a.match(markup,/The hybrid-area method left 20\.4% less target mass/);
 const visibleEvidence=markup.slice(markup.indexOf('aria-label="Replay outcome"'),markup.indexOf('<details class="replay-deeper">'));
 a.match(visibleEvidence,/FIXED-BUDGET REPLAY \/ TWO FAMILIAR DATASET LOTS.*35\.4% less target mass left/);
 a.match(visibleEvidence,/Weight-aware baseline.*<strong>43\.00 g<\/strong>.*Experimental ranking.*<strong>27\.78 g<\/strong>/);
 a.match(visibleEvidence,/1,060 items per ranking.*Assumes every inspected piece is identified correctly\. Not measured waste diversion\./);
 a.equal([...visibleEvidence.matchAll(/<meter aria-hidden="true" min="0" max="42\.9961" value="/g)].length,2);
 a.ok(markup.indexOf('aria-label="Replay outcome"')<markup.indexOf('earlier area cues test'));
 const comparisonLabels=/<span class="replay-cell-label" aria-hidden="true">(Target left|Non-target inspected)<\/span>/g;
 a.equal([...markup.matchAll(comparisonLabels)].length,12);
 a.equal([...markup.matchAll(/class="replay-table" role="table"/g)].length,2);
 a.equal([...markup.matchAll(/<th role="columnheader" scope="col">/g)].length,6);
 const compactAgnosticMarkup=markup.replace(comparisonLabels,"").replaceAll('<td role="cell">',"<td>");
 a.match(compactAgnosticMarkup,/440 inspection slots out of 2,201.*13\.11 g<\/td><td>37\.45 g.*10\.23 g<\/td><td>28\.23 g.*22\.0% less.*19\.2% less; after two: 16\.6% less/);
 a.match(compactAgnosticMarkup,/620 inspection slots out of 3,101.*29\.89 g<\/td><td>65\.04 g.*17\.55 g<\/td><td>56\.69 g.*41\.3% less.*19\.0% less; after two: 15\.1% less/);

 a.match(markup,/6\.70 g<\/b>.*0\.03 g of target mass.*One miss and replacement: <b>24\.22 g left.*Two misses and replacements: <b>25\.38 g left/);
 a.match(markup,/without backfill.*6\.70 g.*2\.5% more/);
 a.match(markup,/same two known lots.*separate from your own-lot audit.*does not establish independent validation, operator benefit, equal-time performance, or waste diverted/);
 a.match(markup,/What if some photos are missing\?/);
 a.match(markup,/largest 1% of pieces by photographed area, but kept the same inspection count/);
 a.match(markup,/Phone fragments<\/b> \(620 inspections; 31 photos absent\): 17\.55 g left with complete photos; <b>38\.95 g left with missing photos<\/b>.*8\.2% less/);
 a.match(markup,/deliberate replay stress, not an estimate of failure rates/);
 a.match(markup,/How sensitive is the replay to measurement and labels/);
 a.match(markup,/Phone fragments<\/b>: 15\.08% less target left after two misses with replacements; lower bound 14\.92%/);
 a.match(markup,/433 of 3,101 possible individual label changes/);
 a.match(markup,/This check does not measure real labeling or instrument error/);
 a.match(markup,/What if glare hides part of a fragment\?/);
 a.match(markup,/26\.2% more with broad glare/);
 a.match(markup,/What if the same lot is ranked in smaller trays\?/);
 a.match(markup,/1\.2% more to 13\.3% less/);
 a.match(markup,/Checking every way to miss up to two extra targets gave a worst-case range of 1\.2% more to 13\.3% less/);
 a.match(markup,/not separate physical trials/);
 a.match(markup,/Pick one photo to see the answer/);
 assertNoTotals(world(scripts.find(script=>script.includes("secondpass-lot-audit-v1"))));
});
test('replay build refuses inconsistent baseline or sensitivity inputs', () => {
 for (const [field,variant] of [['left_g','baseline'],['missed_with_backfill_pct','blend-all-four']]) {
  a.throws(()=>buildScripts(dir=>{
   const p=path.join(dir, 'robust-ensemble-results.json');
   const raw=JSON.parse(fs.readFileSync(p,'utf8'));
   raw.lots.appliance[variant][field] += 0.5;
   fs.writeFileSync(p,JSON.stringify(raw));
  }), /Replay data inconsistent/);
 }
});
test('missing-photo evidence rejects changes to inspection count or percentage', () => {
 for (const key of ['k', 'pct']) {
  a.throws(()=>buildScripts(dir=>{
   const p=path.join(dir, 'capture-omission-display.json');
   const raw=JSON.parse(fs.readFileSync(p,'utf8'));
   raw.lots.phone.stress[key]+=1;
   fs.writeFileSync(p,JSON.stringify(raw));
  }), /Replay data inconsistent: phone missing-photo/);
 }
});
test('measurement sensitivity is anchored to the original two-miss replay',()=>{
 for (const [key,delta] of [["point_two_miss_pct",1],["lower_two_miss_pct",10],["label_scan_rows",1]]) {
  a.throws(()=>buildScripts(dir=>{
   const p=path.join(dir,"measurement-uncertainty-display.json");
   const f=JSON.parse(fs.readFileSync(p,"utf8"));
   f.lots.phone[key]+=delta;
   fs.writeFileSync(p,JSON.stringify(f));
  }),/Replay data inconsistent/);
 }
 const data=buildScripts().find(x=>x.includes("uncertaintyGrams"));
 a.match(data,/14\.924/);
});
test('local glare disclosure refuses a changed comparator, missed-pick sum or unreported fallback',()=>{
 for (const field of ["baseline_left_g","two_miss_left_g","invalid"]) {
  a.throws(()=>buildScripts(dir=>{
   const p=path.join(dir,"local-glare-display.json");
   const f=JSON.parse(fs.readFileSync(p,"utf8"));
   const lot=f.lots.phone;
   const row=field==="baseline_left_g"?lot:lot.conditions.glare_broad;
   row[field]+=1;
   fs.writeFileSync(p,JSON.stringify(f));
  }),/Replay data inconsistent: phone glare/);
 }
});
test('batch split disclosure requires all predefined partitions and fixed reviewed total',()=>{
 for (let mode of ['picks','anchor','incomplete']) {
  a.throws(()=>buildScripts(dir=>{
   const p=path.join(dir,"tray-boundary-display.json");
   const f=JSON.parse(fs.readFileSync(p,"utf8"));
   const lot=f.lots.phone;
   if(mode==='picks') lot.trials[0].picks--;
   if(mode==='anchor') lot.whole_lot_two_miss_pct++;
   if(mode==='incomplete') lot.trials.pop();
   fs.writeFileSync(p,JSON.stringify(f));
  }), /Replay data inconsistent: phone batch split/);
 }
});
test('legacy migration reserves explicit IDs even before their rows are appended', async () => {
 const code = buildAuditCode(), max = 1_000_000_000;
 for (const [ids,expected] of [
  [[undefined,1,max,undefined,2],[3,1,max,4,2]],
  [[max-1,undefined,undefined,1,2],[max-1,max,3,1,2]]
 ]) {
  const legacy = {schema:'secondpass-lot-audit-v1',source:'own',lot:'Legacy lot',
   rows:ids.map((id,i)=>({id,label:'Piece '+(i+1),g:'1',type:'target',baseline:'discarded',actual:'kept'}))};
  const original = world(code);await original.load(file(JSON.stringify(legacy)));
  a.match(original.note.textContent,/opened/);original.click('save');
  const exported = await original.downloads[0].blob.text();
  a.deepEqual(JSON.parse(exported).rows.map(r=>r.id),expected);
  const reopened = world(code);await reopened.load(file(exported));
  a.match(reopened.note.textContent,/opened/);a.equal(reopened.stats.innerHTML,original.stats.innerHTML);
  reopened.click('add');reopened.input(expected.length,{label:'Extra',g:'1',type:'other'});reopened.click('save');
  const extra = JSON.parse(await reopened.downloads[0].blob.text()).rows;
  a.deepEqual(extra.slice(0,-1).map(r=>r.id),expected);
  a.equal(new Set(extra.map(r=>r.id)).size,expected.length+1);
 }
});
test('versioned locked audit reopens with 1,000 rows and rejects 1,001 without replacement', async () => {
 const code = buildAuditCode();
 const rows = Array.from({length:1001},(_,i)=>({id:i+1,label:'Piece '+(i+1),g:'1',type:'target',baseline:'discarded',actual:'kept'}));
 const make = n=>{
  const kept=rows.slice(0,n);
  return {schema:'secondpass-lot-audit-v1',source:'own',lot:'Capacity check',rows:kept,
    firstPass:{revisions:0,snapshot:{lot:'Capacity check',hadFinalOutcome:false,
      rows:kept.map(({id,label,baseline})=>({id,label,baseline}))}}};
 };
 const w=world(code);await w.load(file(JSON.stringify(make(1000))));
 a.match(w.note.textContent,/opened/);a.equal(w.rows.children.length,1000);
 a.match(w.stats.innerHTML,/1,000 g.*0 g.*100\.0% less/);
 a.equal(w.getField(999,'baseline').disabled,true);a.equal(w.getAction('add').disabled,true);
 w.click('save');const saved=await w.downloads[0].blob.text();
 const reopened = world(code);await reopened.load(file(saved));a.match(reopened.note.textContent,/opened/);
 await reopened.load(file(JSON.stringify(make(1001))));
 a.match(reopened.note.textContent,/current audit is unchanged/);a.equal(reopened.rows.children.length,1000);
 reopened.click('save');a.equal(await reopened.downloads[0].blob.text(),saved);
});
test('repeated group labels warn without merging, blocking verification, or rendering imported text', async () => {
 const code = buildAuditCode(), w=world(code);
 w.click('add');w.input(0,{label:'   '});w.input(1,{label:'\t'});
 a.equal(w.labelWarning.textContent,'');
 w.input(0,{label:'  Wire bundle ',g:'12',type:'target',baseline:'discarded',actual:'kept'});
 w.input(1,{label:'wire BUNDLE',g:'8',type:'target',baseline:'discarded',actual:'discarded'});
 a.match(w.labelWarning.textContent,/Repeated group labels on rows 1, 2.*distinct labels.*remove.*Totals still count every row/);
 a.equal(w.getField(0,'label').attrs['aria-describedby'],'audit-duplicate-labels');
 a.equal(w.getAction('save').disabled,false);a.equal(w.getAction('lock').disabled,true);
 a.match(w.stats.innerHTML,/<dd>20 g<\/dd>.*<dd>8 g<\/dd>.*<dd>60\.0% less<\/dd>/);
 w.click('save');
 const draft=await w.downloads[0].blob.text(), reopened=world(code);
 await reopened.load(file(draft));a.equal(reopened.labelWarning.textContent,w.labelWarning.textContent);
 a.equal(reopened.stats.innerHTML,w.stats.innerHTML);
 reopened.input(1,{label:'Wire bundle from second tray'});
 a.equal(reopened.labelWarning.textContent,'');a.equal(reopened.getField(0,'label').attrs['aria-describedby'],undefined);
 a.equal(reopened.stats.innerHTML,w.stats.innerHTML); // renaming does not change weights

 const suspicious=JSON.parse(draft);
 suspicious.rows[0].label='<STRONG>Markup-lookalike</STRONG>';
 suspicious.rows[1].label=' <strong>markup-lookalike</strong> ';
 const isolated=world(code);await isolated.load(file(JSON.stringify(suspicious)));
 a.match(isolated.note.textContent,/opened/);
 a.equal(isolated.getField(0,'label').value,suspicious.rows[0].label);
 a.match(isolated.labelWarning.textContent,/Repeated group labels on rows 1, 2/);
 a.doesNotMatch(isolated.labelWarning.textContent,/strong|markup-lookalike/i);
 a.doesNotMatch(isolated.rows.children[0].innerHTML,/markup-lookalike/i);
 a.equal(isolated.getAction('lock').disabled,true);
 const past={...suspicious,lot:'Previously locked example',rows:suspicious.rows.map(r=>({...r,label:r.label.trim()}))};
 past.firstPass={revisions:0,snapshot:{lot:past.lot,hadFinalOutcome:true,rows:past.rows.map(({id,label,baseline})=>({id,label,baseline}))}};
 const locked=world(code);await locked.load(file(JSON.stringify(past)));
 a.match(locked.labelWarning.textContent,/Revise the first-pass plan/);
 a.equal(locked.stats.innerHTML,w.stats.innerHTML);
 locked.acceptConfirm(true);locked.click('revise');locked.click('remove',1);
 a.equal(locked.labelWarning.textContent,'');
});
test('CSV intake imports only labels and optional masses into an unchecked, reopenable draft', async () => {
 const code=buildAuditCode(), w=world(code);
 const csv=file('\uFEFFlabel,grams\r\n"Wire, tray ""A""",12.500\r\n"wire, tray ""A""",7\r\nUnweighed,\r\n');
 await w.load(csv,{csv:true});a.match(w.note.textContent,/Imported 3 rows.*unlocked.*not checked/);
 a.equal(w.rows.children.length,3);a.equal(w.getField(0,'label').value,'Wire, tray "A"');
 a.equal(w.getField(0,'g').value,'12.500');a.equal(w.getField(2,'g').value,'');
 a.match(w.labelWarning.textContent,/rows 1, 2/);assertNoTotals(w);
 a.equal(w.getAction('lock').disabled,true);
 w.click('example');a.equal(w.asks,1);a.equal(w.rows.children.length,3); // CSV draft is unsaved
 w.setName('Imported CSV lot');w.click('save');
 const saved=await w.downloads[0].blob.text(), audit=JSON.parse(saved);
 a.equal(audit.source,'own');a.equal(audit.lot,'Imported CSV lot');a.equal(audit.firstPass.snapshot,null);
 a.ok(audit.rows.every(r=>r.type==='unknown'&&r.baseline==='unknown'&&r.actual==='unknown'));
 const reopened=world(code);await reopened.load(file(saved));
 a.equal(reopened.getField(0,'label').value,'Wire, tray "A"');assertNoTotals(reopened);
 a.equal(reopened.labelWarning.textContent,w.labelWarning.textContent);
 reopened.click('save');a.equal(await reopened.downloads[0].blob.text(),saved);
});
test('invalid, oversized and stale CSV cannot replace the current or locked audit', async () => {
 const code=buildAuditCode(), w=world(code);
 w.setName('Keep my locked lot');w.input(0,{label:'Copper',g:'2',type:'target',baseline:'discarded'});
 w.click('lock');w.input(0,{actual:'kept'});
 for (const csv of [
  'label,grams\n',
  'label,grams,actual\nWire,2,kept',
  'label,grams\nWire,2,target',
  'label,grams\nGood,2\n"bad,3',
  'label,grams\n"multi\nline",2',
  'label,grams\n"closed"x,2',
  'label,grams\n,3',
  'label,grams\nWire',
  'label,grams\nExponent,1e3',
  'label,grams\nNegative,-1',
  'label,grams\nNo precision,1.2222',
  'label,grams\n'+ 'x'.repeat(81)+',1',
 ]) {
  await w.load(file(csv),{csv:true});a.match(w.note.textContent,/Couldn’t import CSV.*current audit is unchanged/);
  a.equal(w.getName(),'Keep my locked lot');a.equal(w.getField(0,'baseline').disabled,true);
 }
 await w.load({size:1024*1024+1,arrayBuffer:()=>a.fail('oversize file read')},{csv:true});
 a.match(w.note.textContent,/no larger than 1 MB/);a.equal(w.asks,0);
 await w.load(file('label,grams\nNew group,1'),{csv:true});
 a.equal(w.asks,1);a.equal(w.getName(),'Keep my locked lot');
 let finish;
 const late=w.load({size:40,arrayBuffer:()=>new Promise(resolve=>finish=resolve)},{csv:true});
 w.input(0,{g:'3'});finish(bytes('label,grams\nStale,1'));await late;
 a.equal(w.getField(0,'g').value,'3');a.equal(w.asks,1);
 w.acceptConfirm(true);
 await w.load(file('label,grams\nNew group,1'),{csv:true});
 a.equal(w.getName(),'');a.equal(w.getField(0,'label').value,'New group');
 a.equal(w.getField(0,'baseline').disabled,false);assertNoTotals(w);
});
test('CSV accepts precisely 1,000 data rows and refuses 1,001 with no partial import', async () => {
 const code=buildAuditCode(), w=world(code);
 const csv=n=>file('label,grams\n'+Array.from({length:n},(_,i)=>'Piece '+(i+1)+',1').join('\n'));
 await w.load(csv(1000),{csv:true});a.equal(w.rows.children.length,1000);a.match(w.note.textContent,/Imported 1000 rows/);
 a.equal(w.getField(999,'label').value,'Piece 1000');assertNoTotals(w);
 await w.load(csv(1001),{csv:true});a.match(w.note.textContent,/at most 1000 data rows.*current audit is unchanged/);
 a.equal(w.rows.children.length,1000);a.equal(w.asks,0);
});

test('exact missed-pick grams cannot drift from benchmark percentages', () => {
 a.throws(()=>buildScripts(dir=>{
  const p=path.join(dir,'audit-frozen-mass-results.json');
  const raw=JSON.parse(fs.readFileSync(p,'utf8'));
  raw.lots.phone.metrics.two_miss_left_g='24.0';
  fs.writeFileSync(p,JSON.stringify(raw));
 }), /Replay data inconsistent/);
});
test('touch preview compiles wider tray columns and preserves native card controls', () => {
 const app = path.resolve(__dirname, '..');
 const html = fs.readFileSync(path.join(app, 'site', 'index.html'), 'utf8');
 a.match(html, /#study \.piece\{min-height:86px/);
 a.match(html, /repeat\(3,minmax\(0,1fr\)\)/);
 a.match(html, /repeat\(2,minmax\(0,1fr\)\)/);
 a.match(html, /#audit \.audit-import\{min-height:52px\}/);
 a.match(html, /<button type="button" class="piece.*data-piece/);
 a.match(html, /event\.target\.closest\("button"\)/);
});
test('compiled guide offers optional untimed practice without changing the three scored clocks', async () => {
 const host=new E(), timeouts=[], intervals=[];
 let now=100;
 const sandbox={
  document:{hidden:false,querySelector:q=>q==='#study'?host:host.querySelector(q),addEventListener(){},createElement:()=>new E()},
  scrollTo(){}, performance:{now:()=>now}, Image: class {complete=true;naturalWidth=160;naturalHeight=100;async decode(){}},
  setTimeout(fn,ms){timeouts.push({fn,ms}); return timeouts.length;},
  setInterval(fn,ms){intervals.push({fn,ms}); return intervals.length;},
  clearTimeout(id){if(timeouts[id-1])timeouts[id-1].cancelled=true;}, clearInterval(){}
 };
 sandbox.window=sandbox;
 vm.createContext(sandbox);
 for (const script of buildScripts().filter(script=>!script.includes("secondpass-lot-audit-v1")&&!script.includes("secondpass-digital-capture-v1"))) vm.runInContext(script,sandbox);
 const click=(dataset, button={dataset})=>host.listeners.click({target:{closest:()=>button}});
 const prep=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
 a.match(host.innerHTML,/Untimed photo example/);
 a.doesNotMatch(host.innerHTML,/role="timer"/);
 a.match(host.innerHTML,/What if a sorter misses a piece/);
 a.match(host.innerHTML,/data-stress-panel="0"><p><b>No misses/);
 a.match(host.innerHTML,/data-stress-panel="2" hidden><p><b>Two misses.*Appliance.*10\.93 g left.*Phone.*25\.38 g left/);
 const stressControls=[0,1,2].map(i=>Object.assign(new E(),{dataset:{action:'replay-stress',count:String(i)}}));
 const stressSections=[0,1,2].map(i=>Object.assign(new E(),{dataset:{stressPanel:String(i)}}));
 const stress=new E();
 stress.querySelectorAll=q=>q==='[data-stress-panel]'?stressSections:stressControls;
 host.nodes['.replay-quick-stress']=stress;
 const startMarkup=host.innerHTML;
 click(stressControls[2].dataset,stressControls[2]);
 a.deepEqual(stressSections.map(e=>e.hidden),[true,true,false]);
 a.deepEqual(stressControls.map(e=>e.getAttribute('aria-pressed')),['false','false','true']);
 a.equal(host.innerHTML,startMarkup);
 a.match(host.innerHTML,/aria-controls="example-photos" aria-pressed="false">Larger photos/);
 const toggle=new E();toggle.dataset.action='example-size';
 const grid=host.querySelector('#example-photos');
 click(toggle.dataset,toggle);
 a.equal(host.querySelector('#example-photos'),grid);
 a.equal(grid.attrs['data-large'],'true');
 a.equal(toggle.attrs['aria-pressed'],'true');
 click(toggle.dataset,toggle);
 a.equal(grid.attrs['data-large'],'false');
 click(toggle.dataset,toggle);
 click({action:'answer',example:'0'});
 a.match(host.innerHTML,/id="example-photos" data-large="true"/);
 click(toggle.dataset,toggle);
 a.equal(host.querySelector('#example-photos').attrs['data-large'],'false');
 a.match(host.innerHTML,/Start timed demo.*Practice without a timer.*three 20-second rounds/s);
 click({action:'demo-practice'});
 a.match(host.innerHTML,/Practice at your own pace/); await prep();
 click({action:'start'});
 a.match(host.innerHTML,/NO TIMER/);
 a.doesNotMatch(host.innerHTML,/aria-label="Replay outcome"/);
 a.doesNotMatch(host.innerHTML,/Larger photos/);
 a.doesNotMatch(host.innerHTML,/role="timer"/);
 a.equal(timeouts.filter(t=>!t.cancelled).length,0); a.equal(intervals.length,0);
 const pieces=sandbox.SecondPassPhotoPractice;
 a.equal(pieces.length,3);
 a.equal(pieces.filter(p=>p.target).length,1);
 a.ok(pieces.every(p=>p.photo.startsWith('data:image/jpeg;base64,') && p.photoWidthMm>0));
 const timed=new Set(sandbox.SecondPassDemoLot.trays.flatMap(t=>t.pieces.map(p=>p.id)));
 a.ok(pieces.every(p=>!timed.has(p.id)));
 a.doesNotMatch(host.innerHTML,/practice-suggested|Practice answer/);
 const check=host.querySelector('[data-action="practice-check"]');
 a.equal(check.disabled,true);
 click({action:'practice-check'});
 a.doesNotMatch(host.innerHTML,/Practice answer/);
 const piece=new E();piece.dataset.piece=pieces[1].id;
 now+=30000;
 click(piece.dataset,piece);
 a.equal(piece.attrs['aria-pressed'],'true');
 a.equal(host.querySelector('#pick-count').textContent,1);
 a.equal(check.disabled,false);
 click(piece.dataset,piece);
 a.equal(piece.attrs['aria-pressed'],'false');
 a.equal(host.querySelector('#pick-count').textContent,0);
 a.equal(check.disabled,true);
 click(piece.dataset,piece);
 click({action:'practice-check'});
 a.match(host.innerHTML,/Piece 03 is the loose metal/);
 a.match(host.innerHTML,/practice-suggested.*Suggested/);
 a.match(host.innerHTML,/Piece 2, photo frame [^"]*, suggested" aria-pressed="false"/);
 a.match(host.innerHTML,/id="pick-count">0/);
 a.equal(host.querySelector('#practice-answer').focused,true);
 click(piece.dataset,piece);
 a.equal(piece.attrs['aria-pressed'],'true');
 click(piece.dataset,piece);
 a.equal(piece.attrs['aria-pressed'],'false');
 a.match(host.innerHTML,/practice-suggested.*Suggested/);
 click({action:'finish'});
 a.match(host.innerHTML,/Practice complete/);
 const firstPlan=sandbox.SecondPassProtocol.assignment(1,1)[0];
 const firstTray=sandbox.SecondPassDemoLot.trays.find(t=>t.id===firstPlan.tray);
 const firstPieces=sandbox.SecondPassCore.shuffle(firstTray.pieces,7331+firstTray.id*389);
 const targetIndex=firstPieces.findIndex(p=>p.target),otherIndex=firstPieces.findIndex(p=>!p.target);
 const display=i=>String(i+1).padStart(2,"0");
 for(let round=1;round<=3;round++){
  click({action:'next'});await prep();
  a.match(host.innerHTML,new RegExp('Start 20-second round '+round));
  click({action:'start'});
  a.match(host.innerHTML,/role="timer".*00:20/);
  a.doesNotMatch(host.innerHTML,/aria-label="Replay outcome"/);
  a.equal(timeouts.at(-1).ms,20000);
  a.equal(intervals.at(-1).ms,125);
  a.doesNotMatch(host.innerHTML,/Target missed|piece-review|Larger review photos|What if a sorter misses/);
  if(round===1){
    for(const i of [targetIndex,otherIndex]){
      const p=new E();p.dataset.piece=firstPieces[i].id;
      click(p.dataset,p);a.equal(p.attrs['aria-pressed'],'true');
    }
  }
  for(let elapsed=125;elapsed<20000;elapsed+=125){now+=125;intervals.at(-1).fn();}
  now+=125;timeouts.at(-1).fn();
 }
 const raw=host.innerHTML;
 a.equal([...raw.matchAll(/class="example-board piece-review"/g)].length,3);
 const review=raw.slice(raw.indexOf('Review the pieces from round 1'),raw.indexOf('Review the pieces from round 2'));
 const groups=review.split('class="review-group"');
 a.match(groups[1],new RegExp('Target picked <span>1<.*Piece '+display(targetIndex)));
 a.match(groups[2],/Target missed <span>2</);
 a.match(groups[3],new RegExp('Other picked <span>1<.*Piece '+display(otherIndex)));
 a.match(groups[1],new RegExp(firstPieces[targetIndex].mass.toFixed(4)+' g'));
 a.match(review,/aria-controls="review-photos-1" aria-pressed="false">Larger review photos/);
 const reviewToggle=new E();
 reviewToggle.dataset={action:'review-size',round:'1'};
 const firstPhotos=host.querySelector('#review-photos-1'), secondPhotos=host.querySelector('#review-photos-2');
 secondPhotos.setAttribute('data-large','false');
 click(reviewToggle.dataset,reviewToggle);
 a.equal(reviewToggle.getAttribute('aria-pressed'),'true');
 a.equal(firstPhotos.getAttribute('data-large'),'true');
 a.equal(secondPhotos.getAttribute('data-large'),'false');
 a.equal(host.innerHTML,raw);
 click(reviewToggle.dataset,reviewToggle);
 a.equal(firstPhotos.getAttribute('data-large'),'false');
 a.equal(reviewToggle.getAttribute('aria-pressed'),'false');
 a.equal(timeouts.filter(t=>t.ms===20000).length,3);
 a.equal(timeouts.filter(t=>!t.cancelled).length,0);
 a.match(host.innerHTML,/See what you found/);
 a.equal([...host.innerHTML.matchAll(/20\.00 s/g)].length,3);
 a.doesNotMatch(host.innerHTML,/interrupted or ended early/);
});

test('readable report is gated on complete distinct named rows and snapshots checked totals without saving the draft', async () => {
 const w=world(buildAuditCode());
 a.equal(w.getAction('report').disabled,true);
 w.click('report',undefined,true);
 a.equal(w.downloads.length,0);
 w.setName('<script>alert(1)</script>');
 w.input(0,{label:'<img src=x onerror=1>& Wire',g:'18.125',type:'target',baseline:'discarded',actual:'kept'});
 w.click('add');
 w.input(1,{label:'<IMG SRC=X ONERROR=1>& WIRE',g:'2.025',type:'target',baseline:'kept',actual:'discarded'});
 a.equal(w.getAction('report').disabled,true);
 w.click('report',undefined,true);
 a.equal(w.downloads.length,0);
 w.input(1,{label:'Retainer',actual:'unknown'});
 a.equal(w.getAction('report').disabled,true);
 w.input(1,{actual:'discarded'});
 a.equal(w.getAction('report').disabled,false);
 w.click('lock');
 w.click('report');
 a.equal(w.downloads[0].name,'secondpass-lot-report.html');
 a.equal(w.downloads[0].blob.type,'text/html;charset=utf-8');
 const html=await w.downloads[0].blob.text();
 a.match(html,/<strong>Lot:<\/strong> &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
 a.match(html,/&lt;img src=x onerror=1&gt;&amp; Wire/);
 a.doesNotMatch(html,/<(?:script|img|link)\b/i);
 a.match(html,/<table role="table"><thead role="rowgroup">/);
 a.match(html,/<th scope="col" role="columnheader">First pass<\/th>/);
 a.match(html,/<th scope="row" role="rowheader">Retainer<\/th>/);
 a.match(html,/<span class="report-cell-label" aria-hidden="true">First pass<\/span>Discarded/);
 a.match(html,/@media screen and \(max-width:540px\)/);
 a.match(html,/First-pass discard<\/dt><dd>18\.125 g<\/dd><dt>Final discard<\/dt><dd>2\.025 g<\/dd><dt>Target discard change<\/dt><dd>88\.8% less/);
 a.match(html,/locked after at least one final outcome.*Recorded revisions: 0/);
 a.match(html,/does not independently verify waste diversion.*read-only snapshot/);
 w.click('clear');
 a.equal(w.asks,1);
 a.ok(w.rows.children.length===2);
 w.click('save');
 a.equal(w.downloads[1].name,'secondpass-lot-audit.json');
});

test('readable reports distinguish practice examples and never invent a zero-baseline percentage', async () => {
 const w=world(buildAuditCode());
 w.click('example');w.click('report');
 let html=await w.downloads[0].blob.text();
 a.match(html,/Illustrative example\. Not measured savings\./);
 a.match(html,/Target discard change<\/dt><dd>40\.0% less/);
 w.acceptConfirm(true);
 w.click('clear');
 w.setName('No starting discard');
 w.input(0,{label:'Piece 1',g:'1',type:'target',baseline:'kept',actual:'discarded'});
 w.click('report');
 html=await w.downloads[1].blob.text();
 a.match(html,/Target discard change<\/dt><dd>No discard baseline/);
 a.doesNotMatch(html,/Illustrative example|Infinity|NaN/);
});

test('jump to first correction reaches the actionable field without changing the draft or lock', async () => {
 const w=world(buildAuditCode());
 a.equal(w.getAction('jump-fix').hidden,true);
 await w.load(file('label,grams\nFirst,4\nSecond,\n'),{csv:true});
 const hint=w.audit.querySelector('#audit-next-fix');
 a.equal(w.getAction('jump-fix').hidden,false);
 a.match(hint.textContent,/Row 1: check the material/);
 w.click('jump-fix');a.equal(w.getField(0,'type').focused,true);
 w.input(0,{type:'target',baseline:'discarded'});
 a.match(hint.textContent,/Row 1: set the final outcome/);
 w.click('jump-fix');a.equal(w.getField(0,'actual').focused,true);
 w.input(0,{actual:'kept'});
 a.match(hint.textContent,/Row 2: enter or correct the mass/);
 w.click('jump-fix');a.equal(w.getField(1,'g').focused,true);
 w.input(1,{g:'2',type:'other',baseline:'discarded'});
 a.match(hint.textContent,/Name this lot/);
 w.click('jump-fix');a.equal(w.audit.querySelector('#audit-name').focused,true);
 w.setName('Trial A');
 w.input(1,{label:'FIRST'});
 a.equal(w.getAction('lock').disabled,true);
 a.match(hint.textContent,/distinct label/);
 w.click('jump-fix');a.equal(w.getField(0,'label').focused,true);
 a.equal(w.getField(1,'label').readOnly,false);
 a.equal(w.asks,0);
 w.input(1,{label:'Second'});w.click('lock');
 a.equal(w.getAction('report').disabled,false);
 a.equal(w.getAction('jump-fix').hidden,true);
});
test('compiled split audit refuses a worst net effect better than the heaviest pair',()=>{
 a.throws(()=>buildScripts(dir=>{
   const p=path.join(dir,'tray-boundary-display.json'),o=JSON.parse(fs.readFileSync(p,'utf8'));
   o.lots.phone.trials[0].exact_worst_up_to_two_pct=o.lots.phone.trials[0].two_miss_pct+0.1;
   fs.writeFileSync(p,JSON.stringify(o));
 }), /exact batch split bound/);
});
test('compiler rejects altered generated method sample before reuse',()=>{
 a.throws(()=>buildScripts(dir=>{
   const p=path.join(dir,'field-generated-examples.json'),s=JSON.parse(fs.readFileSync(p,'utf8'));
   s['aligned'].report_ascii+=' ';
   fs.writeFileSync(p,JSON.stringify(s));
 }),/Generated method example hash mismatch/);
});

test('a name-only draft cannot be erased without consent and arms unload protection',()=>{
 const w=world(buildAuditCode());
 a.deepEqual(w.beforeLeave(),[false,undefined]);
 w.setName('Friday sorter baseline');
 a.deepEqual(w.beforeLeave(),[true,'']);
 w.click('clear');
 a.equal(w.asks,1);
 a.equal(w.getName(),'Friday sorter baseline');
 w.acceptConfirm(true);
 w.click('clear');
 a.equal(w.asks,2);
 a.equal(w.getName(),'');
 a.deepEqual(w.beforeLeave(),[false,undefined]);
});
test('imported CSV and edits arm unload until confirmed save or unchanged reopen',async()=>{
 const w=world(buildAuditCode());
 w.click('example');
 a.deepEqual(w.beforeLeave(),[false,undefined]);
 await w.load(file('label,grams\nWire,12'),{csv:true});
 a.deepEqual(w.beforeLeave(),[true,'']);
 w.click('save');
 a.deepEqual(w.beforeLeave(),[true,'']);
 a.equal(w.getAction('confirm-save').hidden,false);
 w.click('confirm-save');
 a.deepEqual(w.beforeLeave(),[false,undefined]);
 const saved=await w.downloads[0].blob.text();
 w.input(0,{g:'13'});
 a.deepEqual(w.beforeLeave(),[true,'']);
 w.acceptConfirm(true);
 await w.load(file(saved));
 a.equal(w.getField(0,'g').value,'12');
 a.deepEqual(w.beforeLeave(),[false,undefined]);
});

test('confirmed save returns focus only when its disappearing control held it',()=>{
 const code=buildAuditCode();
 for(const focused of [true,false]){
  const w=world(code);
  w.setName('Keyboard save snapshot');w.input(0,{label:'Wire',g:'1.2'});
  w.click('save');
  w.setActive(focused?w.getAction('confirm-save'):w.getField(0,'g'));
  w.click('confirm-save');
  a.equal(w.getAction('confirm-save').hidden,true);
  a.equal(Boolean(w.getAction('save').focused),focused);
  a.deepEqual(w.beforeLeave(),[false,undefined]);
 }
});

test('save feedback is local and cannot mistake a newer edit for the confirmed bytes',()=>{
 const w=world(buildAuditCode());
 w.setName('Keyboard save');w.input(0,{label:'Wire',g:'1.25'});
 w.click('save');w.click('confirm-save');
 a.match(w.fileStatus.textContent,/You confirmed/);
 w.input(0,{g:'1.26'});
 a.match(w.fileStatus.textContent,/changed since you confirmed/);
 a.deepEqual(w.beforeLeave(),[true,'']);
 w.input(0,{g:'1.25'});
 a.match(w.fileStatus.textContent,/You confirmed/);
 a.deepEqual(w.beforeLeave(),[false,undefined]);
 w.click('example');
 a.equal(w.fileStatus.textContent,'');
 a.match(w.note.textContent,/Worked example loaded/);
});

test('a requested download without completion confirmation cannot erase a dirty audit',()=>{
 const w=world(buildAuditCode());
 w.setName('Unsaved lab snapshot');w.input(0,{label:'Sliver',g:'14'});
 w.click('save');
 a.deepEqual(w.beforeLeave(),[true,'']);
 a.match(w.fileStatus.textContent,/download requested/i);
 a.doesNotMatch(w.note.textContent,/download requested/i);
 w.click('example');
 a.equal(w.asks,1);
 a.equal(w.getName(),'Unsaved lab snapshot');
 a.equal(w.getField(0,'g').value,'14');
 w.input(0,{g:'16'});
 a.match(w.fileStatus.textContent,/does not include your latest edits/);
 a.equal(w.getAction('confirm-save').hidden,true);
 w.click('confirm-save',undefined,true);
 a.deepEqual(w.beforeLeave(),[true,'']);
});
test('reopening the exactly downloaded snapshot confirms it without a destructive prompt',async()=>{
 const w=world(buildAuditCode());
 w.setName('Bench case');w.input(0,{label:'Sliver',g:'12.345'});
 w.click('save');
 a.deepEqual(w.beforeLeave(),[true,'']);
 await w.load(file(await w.downloads[0].blob.text()));
 a.equal(w.getName(),'Bench case');a.equal(w.asks,0);
 a.match(w.note.textContent,/opened/);
 a.deepEqual(w.beforeLeave(),[false,undefined]);
});

test('rejects invalid UTF-8 in both CSV and JSON while preserving the current unsaved audit', async () => {
 const code=buildAuditCode(), w=world(code);
 w.setName('Keep this lot');
 w.input(0,{label:'Café wire',g:'12.500',type:'target',baseline:'discarded',actual:'kept'});
 w.acceptConfirm(true);
 const badCSV=Buffer.from('label,grams\r\nCaf\xe9 wire,12.500\r\n','latin1');
 const data={schema:'secondpass-lot-audit-v1',source:'own',lot:'Bad \xe9',rows:[]};
 const badJSON=Buffer.from(JSON.stringify(data),'latin1');
 await w.load(file(badCSV),{csv:true});
 a.match(w.note.textContent,/not valid UTF-8.*unchanged/);
 await w.load(file(badJSON));a.match(w.note.textContent,/not valid UTF-8.*unchanged/);
 a.equal(w.getName(),'Keep this lot');a.equal(w.asks,0);
 a.equal(w.getField(0,'label').value,'Café wire');a.ok(w.beforeLeave()[0]);
 await w.load(file('\uFEFFlabel,grams\r\nCafé wire,12.500\r\n'),{csv:true});
 a.match(w.note.textContent,/Imported 1 row/);a.equal(w.asks,1);
 a.equal(w.getField(0,'label').value,'Café wire');a.equal(w.getField(0,'g').value,'12.500');
 a.equal(w.getField(0,'type').value,'unknown');a.ok(w.beforeLeave()[0]);
});

test('JSON import rejects line breaks before replacing the current unsaved draft', async () => {
 const w=world(buildAuditCode());
 w.setName('Existing unsaved lot');
 w.input(0,{label:'Existing blue wire',g:'8.125'});
 const base={schema:'secondpass-lot-audit-v1',source:'own',lot:'New café lot',rows:[
   {id:7,label:'New wire',g:'1.025',type:'target',baseline:'discarded',actual:'kept'}]};
 const changes=[
   x=>x.lot='tray A\nB',
   x=>x.rows[0].label='Blue\rwire',
   x=>x.rows[0].g='1\n.025',
   x=>{
     x.rows[0].label='Blue\nwire';
     x.firstPass={revisions:0,snapshot:{lot:x.lot,hadFinalOutcome:false,
       rows:[{id:7,label:x.rows[0].label,baseline:'discarded'}]}};
   }
 ];
 for(const change of changes){
  const json=structuredClone(base);change(json);
  await w.load(file(JSON.stringify(json)));
  a.match(w.note.textContent,/Remove line breaks.*current audit is unchanged/);
  a.equal(w.asks,0);
  a.equal(w.getName(),'Existing unsaved lot');
  a.equal(w.getField(0,'g').value,'8.125');
  a.equal(w.beforeLeave()[0],true);
 }
 w.acceptConfirm(true);await w.load(file(JSON.stringify(base)));
 a.equal(w.note.textContent,'Saved audit opened.');
 a.equal(w.getName(),'New café lot');
 a.equal(w.getField(0,'g').value,'1.025');
 a.equal(w.asks,1);
});

test('rejects repeated JSON field names, including escaped equivalents, before replacing a draft', async () => {
 const w=world(buildAuditCode());
 w.setName('Draft to preserve');
 w.input(0,{label:'Verified sample',g:'8.125'});
 w.acceptConfirm(true);
 const base = {schema:'secondpass-lot-audit-v1',source:'own',lot:'Shelf A',rows:[
   {id:7,label:'Quote " and } ] :',g:'1.025',type:'target',baseline:'discarded',actual:'kept'},
   {id:8,label:'Shelf B',g:'2.000',type:'other',baseline:'discarded',actual:'kept'}],
   firstPass:{revisions:0,snapshot:null}};
 const good=JSON.stringify(base);
 for (const payload of [
   good.replace('"lot":"Shelf A"', '"lot":"Wrong lot","lot":"Shelf A"'),
   good.replace('"g":"1.025"', '"g":"900","g":"1.025"'),
   good.replace('"g":"1.025"', '"g":"900","\\u0067":"1.025"'),
   good.replace('"revisions":0', '"revisions":42,"revisions":0'),
 ]) {
   a.doesNotThrow(()=>JSON.parse(payload));
   await w.load(file(payload));
   a.match(w.note.textContent,/repeated field names.*current audit is unchanged/i);
   a.equal(w.asks,0);
   a.equal(w.getName(),'Draft to preserve');
   a.equal(w.getField(0,'g').value,'8.125');
   a.ok(w.beforeLeave()[0]);
 }
 const distinct=good.replace('"g":"1.025"', '"\\u0067" : "1.025"');
 await w.load(file(distinct));
 a.equal(w.asks,1);
 a.equal(w.getName(),'Shelf A');
 a.equal(w.getField(0,'label').value,'Quote " and } ] :');
 a.equal(w.getField(0,'g').value,'1.025');
 a.equal(w.getField(1,'g').value,'2.000');
});

test('a delayed audit import may not take over after switching away from audit',async()=>{
 const w=world(buildAuditCode());
 w.tab(1);w.setName('active draft');w.acceptConfirm(true);
 const contents={schema:'secondpass-lot-audit-v1',source:'own',lot:'normal offline retry',
   rows:[{id:1,label:'Wire',g:'2',type:'target',baseline:'discarded',actual:'kept'}],
   firstPass:{revisions:0,snapshot:null}};
 const bytes=new TextEncoder().encode(JSON.stringify(contents)).buffer;
 let finish;
 const pending=w.load({size:bytes.byteLength,arrayBuffer:()=>new Promise(resolve=>{finish=resolve})});
 w.tab(0);w.tab(1);
 finish(bytes);await pending;
 a.equal(w.getName(),'active draft');a.equal(w.asks,0);
 await w.load({size:bytes.byteLength,arrayBuffer:async()=>bytes});
 a.equal(w.getName(),'normal offline retry');a.equal(w.asks,1);
});

test('nonzero audit changes that round to 0.0% show their direction live and in the saved report',async()=>{
 const w=world(buildAuditCode());w.tab(1);w.setName('Small differences');
 w.input(0,{label:'Same material',g:'1000',type:'target',baseline:'discarded',actual:'discarded'});
 const add=(name,g,baseline,actual)=>{const i=w.rows.children.length;w.click('add');w.input(i,{label:name,g,type:'target',baseline,actual});};
 add('Recovered small mass','0.001','discarded','kept');
 async function verify(word){
  a.match(w.stats.innerHTML,word);w.click('report');
  a.match(await w.downloads.at(-1).blob.text(),word);
 }
 await verify(/Under 0\.1% reduction/);
 add('Additional discard','0.001','kept','discarded');
 await verify(/No change/);
 w.input(2,{g:'0.002'});
 await verify(/Under 0\.1% increase/);
 w.input(2,{g:'1.001'});
 await verify(/0\.1% more/);
});

test('compiled audit starts with lot controls and links to optional file checks after results', () => {
 const html = fs.readFileSync(path.join(__dirname,"../site/index.html"),"utf8");
 const link = html.indexOf('href="#audit-supporting-title"');
 const audit = html.indexOf('<section class="audit-controls"');
 const result = html.indexOf('<section class="audit-result"');
 const support = html.indexOf('<section class="audit-support" aria-labelledby="audit-supporting-title">');
 const heading = html.indexOf('<h2 id="audit-supporting-title" tabindex="-1">');
 const panels = ['capture-review','repeat-photo-review','neutral-sample-review','reference-order-review',
   'blind-screen-review','measured-review','cohort-review','field-check-review'];
 a.ok(link>=0 && link<audit && audit<result && result<support && support<heading);
 const back=html.indexOf('href="#audit-name">Back to lot controls</a>');
 a.ok(back>heading && back<html.indexOf('<details id="capture-review"'));
 for(const id of panels) {
   const marker='<details id="'+id+'"';
   a.equal(html.indexOf(marker),html.lastIndexOf(marker));
   a.ok(html.indexOf(marker)>heading);
 }
});


test('compiled audit uses only explicit fragments, keeps drafts and clears an old audit route on exit', () => {
 const script=buildAuditCode();
 for (const id of ['audit-name','audit-supporting-title']) {
   const w=world(script,{hash:'#'+id});
   a.equal(w.audit.hidden,false);
   a.equal(w.study.hidden,true);
   a.equal(w.audit.querySelector('#'+id).focused,true);
   a.equal(w.audit.querySelector('#'+id).scroll.block,'start');
   a.equal(w.tabs[1].getAttribute('aria-pressed'),'true');
   a.equal(w.getName(),'');
 }
 const w=world(script,{hash:'#custom-owner-fragment'});
 a.equal(w.audit.hidden,true);
 a.equal(w.leftStudy,0);
 w.hash('#audit-supporting-title'); a.equal(w.audit.hidden,false);
 a.equal(w.leftStudy,1);
 w.setName('Keep this audit');
 w.hash('#unknown'); a.equal(w.audit.hidden,false);
 w.hash('#secondpass-replay'); a.equal(w.study.hidden,false);
 a.equal(w.study.querySelector('#secondpass-replay').focused,true);
 a.equal(w.getName(),'Keep this audit');
 w.hash('#audit-name'); a.equal(w.audit.hidden,false);
 w.tab(0);a.equal(w.location.hash,'');
 a.deepEqual(w.beforeLeave(),[true,'']);
 a.equal(w.getName(),'Keep this audit');
});

test('paid-attempt display fails closed on an altered adverse ratio or incompatible budget', () => {
 for (const edit of [o=>o.lots.pooled.bounds[0][2]=31, o=>o.lots.phone.slots++, o=>o.lots.appliance.bounds[1][3]--,
                    o=>o.exact_replay_receipt_sha256='f'.repeat(64)]) {
   a.throws(()=>buildScripts(dir=>{
     const f=path.join(dir,'paid-attempt-blindness-display.json');
     const o=JSON.parse(fs.readFileSync(f,'utf8'));edit(o);fs.writeFileSync(f,JSON.stringify(o));
   }),/paid-attempt|paid attempts/);
 }
});

test('new locks require a named lot and distinct groups before preserving an otherwise ready baseline', async () => {
 const code=buildAuditCode(), w=world(code);
 w.input(0,{label:'Cafe\u0301 wire',baseline:'discarded'});
 a.equal(w.getAction('lock').disabled,true);
 a.match(w.planStatus.textContent,/Name the lot/);
 w.click('lock',undefined,true);
 a.equal(w.getField(0,'label').readOnly,false);
 w.setName('Named before the second pass');
 w.click('add');w.input(1,{label:'CAFÉ wire',baseline:'kept'});
 a.equal(w.getAction('lock').disabled,true);
 a.match(w.planStatus.textContent,/distinct group label/);
 w.click('lock',undefined,true);
 a.equal(w.getField(1,'label').readOnly,false);
 w.input(1,{label:'Connector'});
 a.equal(w.getAction('lock').disabled,false);
 w.click('lock');
 a.equal(w.getField(1,'label').readOnly,true);
 a.match(w.planStatus.textContent,/First-pass plan locked/);
 w.input(0,{g:'12',type:'target',actual:'kept'});
 w.input(1,{g:'18',type:'target',actual:'kept'});
 a.equal(w.getAction('report').disabled,false);
 w.click('save');
 const current=JSON.parse(await w.downloads[0].blob.text());
 a.equal(current.firstPass.snapshot.hadFinalOutcome,false);
 a.equal(current.firstPass.revisions,0);
 const legacy={...current,lot:'',firstPass:{...current.firstPass,snapshot:{...current.firstPass.snapshot,lot:''}}};
 const fresh=world(code);await fresh.load(file(JSON.stringify(legacy)));
 a.equal(fresh.note.textContent,'Saved audit opened.');
 a.equal(fresh.getField(1,'label').readOnly,true);
 a.match(fresh.audit.querySelector('#audit-next-fix').textContent,/Revise.*before naming/);
 fresh.getAction('revise').focused=false;
 fresh.click('jump-fix');a.equal(fresh.getAction('revise').focused,true);
});

test('report and onscreen statistics never round positive final discard to complete reduction',async ()=>{
 const w=world(buildAuditCode());
 w.setName('Target remains');
 w.input(0,{label:'Recovered',g:'100',type:'target',baseline:'discarded',actual:'kept'});
 w.click('add');w.input(1,{label:'Still discarded',g:'0.001',type:'target',baseline:'discarded',actual:'discarded'});
 a.match(w.stats.innerHTML,/<dd>100.001 g<\/dd>.*<dd>0.001 g<\/dd>.*Over 99.9% less/);
 w.click('report');
 a.match(await w.downloads[0].blob.text(),/<dd>100.001 g<\/dd>.*<dd>0.001 g<\/dd>.*Over 99.9% less/);
 w.input(1,{g:'0.1'});
 a.match(w.stats.innerHTML,/<dd>0.1 g<\/dd>.*<dd>99.9% less<\/dd>/);
 w.input(1,{actual:'kept'});
 a.match(w.stats.innerHTML,/<dd>0 g<\/dd>.*<dd>100.0% less<\/dd>/);
 w.click('report');
 a.match(await w.downloads[1].blob.text(),/<dd>0 g<\/dd>.*<dd>100.0% less<\/dd>/);
});

test('nonprinting sheet separators cannot name a lot or evade group label distinctness',async ()=>{
 const code=buildAuditCode(), w=world(code);
 const first={id:1,label:'Copper wire',g:'2',type:'target',baseline:'discarded',actual:'kept'};
 const second={id:2,label:'copper\u200b  wire',g:'3',type:'target',baseline:'discarded',actual:'discarded'};
 w.setName('\u200b\u2060');w.input(0,{label:first.label,g:first.g,type:first.type,baseline:first.baseline,actual:first.actual});
 a.equal(w.getAction('lock').disabled,true);a.equal(w.getAction('report').disabled,true);
 a.match(w.planStatus.textContent,/Name the lot/);
 w.setName('Two groups');w.click('add');w.input(1,{label:second.label,g:second.g,type:second.type,baseline:second.baseline,actual:second.actual});
 a.equal(w.getAction('lock').disabled,true);a.equal(w.getAction('report').disabled,true);
 a.match(w.labelWarning.textContent,/Repeated group labels on rows 1, 2/);
 w.input(1,{label:'\u200B\u2060'});
 a.equal(w.getAction('lock').disabled,true);a.equal(w.getAction('report').disabled,true);
 w.input(1,{label:'سیم\u200cمسی'});
 a.equal(w.getAction('lock').disabled,false);a.equal(w.getAction('report').disabled,false);
 w.click('lock');w.click('save');
 const saved=JSON.parse(await w.downloads[0].blob.text());
 a.equal(saved.rows[1].label,'سیم\u200cمسی');
 const old={...saved,rows:[first,second]};
 old.firstPass.snapshot.rows=old.rows.map(({id,label,baseline})=>({id,label,baseline}));
 const legacy=world(code);await legacy.load(file(JSON.stringify(old)));
 a.equal(legacy.note.textContent,'Saved audit opened.');
 a.equal(legacy.getField(1,'label').readOnly,true);
 a.equal(legacy.getAction('report').disabled,true);
 a.match(legacy.audit.querySelector('#audit-next-fix').textContent,/Revise the first-pass plan/);
});

test('name comparison remains correct after the bounded cache is replaced',async ()=>{
 const w=world(buildAuditCode());
 w.setName('Balance record');
 w.input(0,{label:'ọ\u0301 wire',g:'2',type:'target',baseline:'discarded',actual:'kept'});
 w.click('add');
 w.input(1,{label:'o\u200b\u0301\u0323 wire',g:'3',type:'target',baseline:'discarded',actual:'discarded'});
 a.equal(w.getAction('lock').disabled,true);
 a.equal(w.getAction('report').disabled,true);
 for(let i=0;i<2025;i++) w.input(1,{label:'Recorded group '+i});
 a.equal(w.getAction('lock').disabled,false);
 w.input(1,{label:'o\u2060\u0301\u0323 wire'});
 a.equal(w.getAction('lock').disabled,true);
 a.equal(w.getAction('report').disabled,true);
 w.input(1,{label:'o\u0323\u0300 wire'});
 a.equal(w.getAction('lock').disabled,false);
 w.click('lock');w.click('save');
 const rows=JSON.parse(await w.downloads[0].blob.text()).rows;
 a.deepEqual(rows.map(r=>r.label),['ọ\u0301 wire','o\u0323\u0300 wire']);
});
