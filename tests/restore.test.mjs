import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {restore} from '../tools/restore.mjs';

const base = 'https://example.org/biaogu';
const day = date => ({date,open:100,low:99,high:105,close:104,change:4,volume:100,amount:10400});
const quotes = (...dates) => ({
  version:1,asOf:dates.at(-1),
  stocks:[{id:'2330',name:'測試',market:'上市',sector:'半導體業',bars:dates.map(day)}],
});
const seed = quotes('2026-12-28');
async function setup(t) {
  const folder = await mkdtemp(join(tmpdir(),'biaogu-pages-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const file = join(folder,'market.json');
  await writeFile(file,JSON.stringify(seed));
  return {file, current:async()=>JSON.parse(await readFile(file,'utf8'))};
}
test('first Pages deployment uses the seed, retaining the repository subpath',async t=>{
  const {file,current} = await setup(t);
  await restore(base,file,async url=>{
    assert.equal(url.pathname,'/biaogu/data/market.json');
    return new Response(null,{status:404});
  });
  assert.deepEqual(await current(),seed);
});
test('carry daily bars across deployments, even when re-running on the same day',async t=>{
  const {file,current} = await setup(t);
  const published = quotes('2026-12-25','2026-12-28');
  await restore(base+'/',file,async()=>Response.json(published));
  assert.deepEqual(await current(),published);
  await restore(base,file,async()=>Response.json(quotes('2026-12-24')));
  assert.deepEqual(await current(),published);
});
test('network failures, insecure origins and malformed quotes do not replace the local file',async t=>{
  const {file,current} = await setup(t);
  await assert.rejects(restore('http://example.org',file,()=>assert.fail('no network')));
  await assert.rejects(restore(base,file,async()=>new Response(null,{status:503})));
  await assert.rejects(restore(base,file,async()=>Response.json({})));
  await assert.rejects(restore(base,file,async()=>Response.json({...seed,asOf:'2026-12-29'})));
  assert.deepEqual(await current(),seed);
});
