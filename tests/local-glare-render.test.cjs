const test=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");

test("bundled glare figures match tested archive with original comparator and no recapture",()=>{
  const root=path.resolve(__dirname,"..");
  const html=fs.readFileSync(path.join(root,"site/index.html"),"utf8");
  const source=JSON.parse(fs.readFileSync(path.join(root,"benchmark/local-glare-display.json"),"utf8"));
  const baked=JSON.parse(html.match(/^window\.SecondPassReplayComparison = (.+);<\/script>/m)[1]);
  for(const [i,lot] of ["appliance","phone"].entries()){
    const q=baked.lots[i],l=source.lots[lot];
    assert.equal(q.slots,l.picks);
    assert.equal(q.n,l.rows);
    assert.deepEqual(q.localGlare,l.conditions);
    for(const v of Object.values(q.localGlare)){
      assert.equal(v.invalid,0);
      assert.ok(Math.abs(100*(1-v.two_miss_left_g/q.before)-v.two_miss_pct)<1e-8);
    }
  }
  assert.ok(baked.lots[1].localGlare.glare_broad.two_miss_pct<0);
  assert.match(html,/The baseline keeps its original photos and ranks/);
  assert.match(html,/not camera calibration or expected performance in a facility/);
  assert.match(html,/measurement.*glare\+/);
});
