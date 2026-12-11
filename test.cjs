const test=require('node:test');
const assert=require('node:assert/strict');
const {analyze}=require('./engine.cjs');
test('resolves aliases and nested calls, preserves ambiguous references',async()=>{
  const graph=await analyze([{path:'index.ts',text:"import { sum as add } from './math';\nfunction main(){unknownFn();return add(2)}\nmain();"}, {path:'math.ts',text:'export function sum(x:number){return x+1}'}]);
  assert.deepEqual(graph.edges.map(e=>[e.kind,e.from.name,e.to.name,e.at.line]),[['imports','(module)',undefined,1],['calls','main','sum',2],['calls','(module)','main',3]]);
  assert.equal(graph.entries[0].line,3);
  assert.match(graph.types.find(t=>t.name==='sum').signature,/x: number/);
  assert.equal(graph.unresolved[0].name,'unknownFn');
});


test('Python scan locates tests, nested loops, and silent errors', async () => {
  const report = await require('./quality.cjs').inspect([
    {path:'tests/test_work.py',text:'def test_work():\n    assert True\n'},
    {path:'src/work.py',text:'def pairs(items):\n    for a in items:\n        for b in items:\n            print(a,b)\n    try:\n        pass\n    except Exception:\n        pass\n'}
  ]);
  assert.equal(report.tests[0].name, 'test_work');
  assert.match(report.algorithms[0].time, /O\(n²\)/);
  assert.equal(report.issues[0].issue, 'Error is silently ignored');
});

test('TypeScript scan identifies a costly breadth-first search queue', async () => {
  const sample = require('./ui/src/samples.json').find(project => project.id === 'path');
  const report = await require('./quality.cjs').inspect(sample.files);
  const search = report.algorithms.find(item => item.file === 'src/search.ts');
  assert.equal(search.name, 'shortestPath');
  assert.match(search.time, /O\(V² \+ E\)/);
  assert.match(search.suggestion, /read index/);
});
