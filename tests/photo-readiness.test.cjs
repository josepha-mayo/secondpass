const test=require('node:test'), assert=require('node:assert/strict');
const {preparePhoto}=require('../web/core.js');
const create=(decoder,result='load')=>{
  const i={complete:false,naturalWidth:0,naturalHeight:0,decode:decoder};
  Object.defineProperty(i,'src',{set(){
    if(result==='hang')return;
    setTimeout(()=>{
      i.complete=true;
      if(result==='load'){i.naturalWidth=160;i.naturalHeight=100;i.onload?.();}
      else i.onerror?.();
    },1);
  }});
  return i;
};
test('complete native decode does not use the drawing fallback',async()=>{
  const i=create(()=>new Promise(r=>setTimeout(r,8)));
  assert.equal(await preparePhoto(i,'sample',()=>{throw Error('unexpected drawing');},100,200),i);
  assert.equal(i.onload,null);
});
test('stalled decode uses raster verification once, never dimensional hints alone',async()=>{
  let draws=0;
  const i=create(()=>new Promise(()=>{}));
  assert.equal(await preparePhoto(i,'sample',()=>{draws++;return true;},15,100),i);
  assert.equal(draws,1);
  await assert.rejects(preparePhoto(create(()=>new Promise(()=>{})),'sample',()=>false,15,100),/rasterize/);
});
test('an explicit decode error cannot become ready through a fallback',async()=>{
  await assert.rejects(preparePhoto(create(()=>Promise.reject(Error('broken JPEG'))),
    'sample',()=>true,30,100),/broken JPEG/);
});
test('broken or hung images fail closed and remove handlers',async()=>{
  await assert.rejects(preparePhoto(create(undefined,'error'),'sample',()=>true,15,100),/could not load/);
  const i=create(()=>new Promise(()=>{}),'hang');
  await assert.rejects(preparePhoto(i,'sample',()=>true,10,25),/in time/);
  assert.equal(i.onload,null); assert.equal(i.onerror,null);
});
