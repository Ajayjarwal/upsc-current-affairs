import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { MAX_IMPORT_BYTES, MAX_IMPORT_ENTRIES, splitImport } from '../app/import-batches.ts';

const bundle=await build({entryPoints:['app/recall-storage.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {loadRecallProgress,saveRecallItem}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));

test('a full backup splits into ordered, byte-safe requests for both collections',()=>{
 const entries=Array.from({length:205},(_,index)=>({
  id:'entry-'+index,contentHtml:index<9?'<p>'+'₹'.repeat(140000)+'</p>':'<p>Text</p>',
 }));
 for(const collection of ['articles','examples']){
  const sourceName='A backup with "quotes" and ₹';
  const batches=splitImport(entries,collection,sourceName);
  assert.deepEqual(batches.flat(),entries);
  assert.ok(batches.length>=3);
  for(const batch of batches){
   assert.ok(batch.length>0&&batch.length<=MAX_IMPORT_ENTRIES);
   assert.ok(Buffer.byteLength(JSON.stringify({[collection]:batch,import:{sourceName}}))<=MAX_IMPORT_BYTES);
  }
 }
});

test('independent recall writes from two tabs preserve both entries and legacy progress',()=>{
 const old={fingerprint:'a',grade:'remembered',streak:1,reviewedAt:1,dueAt:2};
 const later={...old,grade:'forgot',streak:0,reviewedAt:2};
 const key='legacy',values=new Map([[key,JSON.stringify({a:old,b:old})]]);
 const storage={getItem:id=>values.get(id)??null,setItem:(id,value)=>values.set(id,value)};
 assert.deepEqual(loadRecallProgress(storage,key,['a','b']),{a:old,b:old});
 saveRecallItem(storage,key,'a',later);
 saveRecallItem(storage,key,'b',later);
 saveRecallItem(storage,'other-account','a',old);
 assert.deepEqual(loadRecallProgress(storage,key,['a','b']),{a:later,b:later});
 assert.deepEqual(loadRecallProgress(storage,'other-account',['a','b']),{a:old});
 assert.equal(values.get(key),JSON.stringify({a:old,b:old}));
});
