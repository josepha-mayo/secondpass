const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const assert=require("node:assert/strict");
const {test}=require("node:test");
const source=fs.readFileSync(path.join(__dirname,"../web/study.js"),"utf8");
function setup(){
  const handlers={},docEvents={},child={focus(){},scrollIntoView(){},getBoundingClientRect:()=>({top:20,bottom:90})};
  const host={hidden:true,querySelector:()=>child,addEventListener(k,f){handlers[k]=f;},append(){}};
  const document={hidden:false,querySelector:k=>k==="#study"?host:child,
    addEventListener(k,f){docEvents[k]=f;},createElement:()=>({click(){},remove(){}})};
  const pieces=[{id:"a",target:true,mass:1},{id:"b",target:false,mass:2}];
  let now=100, tick, timeout, saved, created=0;
  const ctx={document,performance:{now:()=>now},setInterval(f){tick=f;return ++created;},
    setTimeout(f){timeout=f;return ++created;},clearTimeout(){timeout=null;},clearInterval(){tick=null;},
    Blob,URL:{createObjectURL(blob){saved=blob;return "blob:local";}},window:{
      SecondPassCore:{shuffle:items=>items,score:(items,picks)=>({available:1,recovered:+picks.has("a"),residue:+!picks.has("a"),nonTarget:2*(+picks.has("b")),count:picks.size})},
      SecondPassProtocol:{assignment(){return [1,2,3].map(tray=>({period:tray,tray,arm:"A"}));},shortlist:()=>[]},
      SecondPassStudyLots:[{id:"test",name:"Test",trays:[1,2,3].map(id=>({id,pieces}))}]
    }};
  vm.runInNewContext(source,ctx);
  const click=dataset=>handlers.click({target:{closest:()=>({dataset,setAttribute(){}})}});
  const action=k=>click({action:k});
  const elapse=ms=>{now+=ms;};
  const ticks=(ms,interval=125)=>{assert.equal(ms%interval,0);for(let i=0;i<ms/interval;i++){elapse(interval);tick();}};
  const ready=()=>new Promise(resolve=>setImmediate(resolve));
  // Use actual slot 1 and the zero-based lot selector, then leave practice.
  async function roundOne(){
    handlers.submit({preventDefault(){},target:{querySelector(k){return {value:k.includes('"lot"')?"0":"1",checked:true};}}});
    action("start");action("finish");action("next");await ready();action("start");
    assert.match(host.innerHTML,/ROUND 1 OF 3/);
  }
  async function readThree(){
    for(let i=0;i<2;i++){action("next");await ready();action("start");ticks(20000);}
    action("download");return JSON.parse(await saved.text()).rounds;
  }
  return {document,docEvents,elapse,ticks,action,click,roundOne,readThree,fireTimeout:()=>timeout(),markup:()=>host.innerHTML};
}
test("a visible timing stall is flagged in the exported round, with normal rounds unchanged",async()=>{
 const h=setup();await h.roundOne();h.click({piece:"a"});h.ticks(1000);
 h.elapse(20250);h.fireTimeout();
 const [a,b,c]=await h.readThree();
 assert.deepEqual([a,b,c].map(r=>[r.interrupted,r.early,r.elapsedMs]),[[true,false,20000],[false,false,20000],[false,false,20000]]);
 assert.equal(a.metrics.recovered,1);assert.equal(a.actions,1);
 assert.match(h.markup(),/exclude the run from matched-time comparisons/);
 assert.match(h.markup(),/class="pilot-time-value">20\.00 s<\/span><span class="pilot-time-note">Interrupted<\/span>/);
 assert.equal((h.markup().match(/class="pilot-time-note"/g)||[]).length,1);
});
test("deadline caps the observed gap and rejects post-deadline picks",async()=>{
 const h=setup();await h.roundOne();h.ticks(19000);h.elapse(4500);h.click({piece:"a"});
 const [a]=await h.readThree();
 assert.deepEqual([a.interrupted,a.early,a.elapsedMs,a.actions,a.metrics.recovered],[false,false,20000,0,0]);
 assert.doesNotMatch(h.markup(),/exclude the run|pilot-time-note/);
});
test("an early end following a gap and a visibility interruption are both preserved",async()=>{
 const h=setup();await h.roundOne();h.ticks(1000);h.elapse(2001);h.action("finish");
 const [gap]=await h.readThree();
 assert.deepEqual([gap.interrupted,gap.early,gap.elapsedMs],[true,true,3001]);
 assert.match(h.markup(),/class="pilot-time-note">Interrupted and ended early<\/span>/);
 const other=setup();await other.roundOne();other.ticks(1000);
 other.document.hidden=true;other.docEvents.visibilitychange();
 other.document.hidden=false;other.docEvents.visibilitychange();
 other.ticks(19000);
 const [hidden]=await other.readThree();
 assert.deepEqual([hidden.interrupted,hidden.early,hidden.elapsedMs],[true,false,20000]);
});


test("an early-only round is described separately from one that was interrupted",async()=>{
 const h=setup();await h.roundOne();h.ticks(1000);h.action("finish");
 const [a]=await h.readThree();
 assert.deepEqual([a.interrupted,a.early,a.elapsedMs],[false,true,1000]);
 assert.match(h.markup(),/class="pilot-time-value">1\.00 s<\/span><span class="pilot-time-note">Ended early<\/span>/);
});
