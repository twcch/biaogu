import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {mkdtemp, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, sep} from 'node:path';
import {publicFiles, preparePages} from '../tools/pages.mjs';
import {analyze,rankGroups} from '../analysis.js';
import {sampleMarket} from '../tools/screenshots/sample.mjs';
import {validateMarket, importPrefs} from '../storage.js';
import {marketSummary,matching,stockTable,groupsView,heatmap,detail} from '../views.js';

const site = new URL('../',import.meta.url);
const read = path => readFileSync(new URL(path,site),'utf8');
const sample = sampleMarket();
const rows = analyze(validateMarket(sample).stocks);
const prefs = {watchlist:['2330','2317'],groups:[]};
const state = {tab:0,query:'',page:1,selected:'2330',sort:'amount',direction:-1,range:65};

test('all public resources can be hosted at a project subpath without Node',()=>{
  const html = read('index.html');
  assert.match(html,/<title>BiaoGu/);
  for (const [,url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert.ok(url.startsWith('./') && publicFiles.includes(url.slice(2) || 'index.html'),url);
  }
  for (const name of publicFiles) {
    assert.ok(existsSync(new URL(name,site)),name);
    assert.doesNotMatch(name,/(?:\.local|\.env|node_modules|\.secret)/);
    if (!name.endsWith('.js')) continue;
    const js = read(name);
    assert.doesNotMatch(js,/(?:node:|\/m\/api\/|['"\x60]\/api\/)/);
    for (const [,url] of js.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      assert.ok(url.startsWith('./') && publicFiles.includes(url.slice(2)),name+' '+url);
    }
  }
  assert.equal(JSON.parse(read('manifest.webmanifest')).start_url,'./');
});

test('Pages serves the root entry, worker, locale and quotes without private or development files',async t=>{
  const parent = await mkdtemp(join(tmpdir(),'biaogu-deploy-'));
  t.after(()=>rm(parent,{recursive:true,force:true}));
  const output = join(parent,'pages');
  await preparePages(output);
  const files = (await readdir(output,{recursive:true,withFileTypes:false})).map(p=>p.split(sep).join('/'));
  assert.deepEqual(files.sort(),[...publicFiles,'data','locales'].sort());
  for (const name of ['index.html','worker.js','locales/en.json','data/market.json']) {
    assert.equal(readFileSync(join(output,name),'utf8'), read(name));
  }
  assert.ok(!files.some(path=>/^(site|tests|tools|docs|research-groups|\.|package)/.test(path)));
});

test('the public seed contains current quotes from both markets and attribution',()=>{
  const market = validateMarket(JSON.parse(read('data/market.json')));
  const latest = market.stocks.filter(s=>s.bars.at(-1).date === market.asOf);
  for (const venue of ['上市','上櫃']) assert.ok(latest.filter(s=>s.market===venue).length >= 600);
  assert.equal(market.attribution.datasets.length,5);
  assert.equal(market.attribution.url,'https://data.gov.tw/license');
  assert.ok(importPrefs(read('research-groups/groups.json'),prefs).groups.length > 0);
});

test('search combines market, pattern, name variants, watchlist and missing-score ordering',()=>{
  const find = changes => matching(rows,prefs,{...state,...changes});
  assert.equal(find({query:'臺積'})[0].id,'2330');
  assert.equal(find({query:'聯發科',tab:1}).length,0);
  assert.equal(find({tab:1}).length,2);
  assert.ok(find({market:'上櫃'}).every(s=>s.market==='上櫃'));
  const stock = rows.find(s=>s.patterns.length);
  assert.ok(find({pattern:stock.patterns[0],group:{ids:[stock.id]}}).length===1);
  for (const direction of [1,-1]) {
    assert.equal(matching([{...stock,score:null},stock],prefs,{...state,sort:'score',direction}).at(-1).score,null);
  }
});

test('table is paginated and user-provided names are rendered as text',()=>{
  const ranked = matching(rows,prefs,state);
  const table = stockTable(ranked,prefs,state);
  assert.equal(table.match(/<tr data-stock/g).length,8);
  assert.match(table,/data-stock="2330" class="active"/);
  const sectors = rankGroups(rows,[{name:'A&B',ids:['2330','2454']}]);
  for (const html of [marketSummary(rows,sectors),heatmap(sectors),groupsView(rows,sectors,prefs)]) {
    assert.match(html,/A&amp;B/);
    assert.doesNotMatch(html,/NaN|undefined/);
  }
  assert.match(detail(ranked[0],prefs,state),/130 筆日 K/);
  assert.doesNotMatch(detail(ranked[0],prefs,state),/id="history"/);
});
