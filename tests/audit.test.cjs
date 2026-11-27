const {test}=require('node:test');
const assert=require('node:assert/strict');
const {milligrams,summarize}=require('../web/audit-math.js');
const row=(g,baseline='discarded',actual='kept',type='target')=>({label:'piece',g,baseline,actual,type});
test('mass parser keeps exact milligrams and rejects negative, zero, exponent and ambiguous formats',()=>{
  assert.equal(milligrams('0.001'),1);
  assert.equal(milligrams('999999.999'),999999999);
  for(const x of ['0','-1','1e3','01','1.0001','NaN','1,000',null,'1000000']) assert.equal(milligrams(x),null);
});
test('same-lot worked audit measures verified target only',()=>{
  const r=summarize([row('12'),row('18','discarded','discarded'),row('5','kept','kept'),row('65','discarded','discarded','other')]);
  assert.deepEqual(r,{count:4,invalid:0,unresolved:0,before:30000,after:18000,recovered:12000,regress:0,ready:true});
});
test('new losses count against recovery',()=>{
  const r=summarize([row('2'),row('4','kept','discarded')]);
  assert.equal(r.before-r.after,-2000);
  assert.equal(r.regress,4000);
});
test('unresolved target rows, unknown material or missing mass block the result',()=>{
  const r=summarize([row('1','unknown'),row('2','discarded','kept','unknown'),row('')]);
  assert.equal(r.ready,false);
  assert.equal(r.unresolved,2);
  assert.equal(r.invalid,1);
});
test('empty inputs are ignored; no discard baseline is representable',()=>{
  const blank={label:'',g:'',type:'unknown',baseline:'unknown',actual:'unknown'};
  assert.equal(summarize([blank]).ready,false);
  const r=summarize([blank,row('2','kept','discarded')]);
  assert.equal(r.ready,true);
  assert.equal(r.before,0);
  assert.equal(r.after,2000);
});
