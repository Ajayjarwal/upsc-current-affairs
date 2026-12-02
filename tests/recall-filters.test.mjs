import assert from 'node:assert/strict';
import test from 'node:test';
import { matchingRecallEntries } from '../app/recall-filters.ts';

const entries=[
  {id:'magazine',subjects:['Ethics'],newsDate:'2026-08'},
  {id:'today',subjects:['Ethics','History'],newsDate:'2026-08-15'},
  {id:'yesterday',subjects:['History'],newsDate:'2026-08-14'},
  {id:'other-year',subjects:['Ethics'],newsDate:'2025-08-15'},
];

test('recall dates preserve issue precision and combine with subject selection',()=>{
  const ids=(dates,date,month,from,to,subjects=[])=>matchingRecallEntries(entries,subjects,dates,date,month,from,to).map(entry=>entry.id);
  assert.deepEqual(ids('month','','2026-08','','',['Ethics']),['magazine','today']);
  assert.deepEqual(ids('today','2026-08-15','','',''),['today']);
  assert.deepEqual(ids('yesterday','2026-08-14','','',''),['yesterday']);
  assert.deepEqual(ids('custom','','','2026-08-14','2026-08-15'),['today','yesterday']);
  assert.deepEqual(ids('custom','','','2026-08-01','2026-08-31'),['magazine','today','yesterday']);
  assert.deepEqual(ids('custom','','','2026-08-31','2026-08-01'),[]);
});
