import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, existsSync} from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path,root),'utf8');
const files = path => readdirSync(new URL(path,root)).filter(name=>name.endsWith('.md')).map(name=>path+'/'+name);
const guides = files('docs/features');
const index = 'docs/features/README.md';
const changelog = 'docs/CHANGELOG.zh-TW.md';
function links(path) {
  return [...read(path).matchAll(/\]\(([^)\s]+)\)/g)].map(m=>m[1])
    .filter(href=>!/^(https?:|mailto:|#)/.test(href))
    .map(href=>new URL(href.split('#')[0],new URL(path,root)).href);
}

test('every BiaoGu feature has its own indexed guide',()=>{
  const expected = ['data','overview','stock-detail','research-score','patterns','groups-watchlist','group-rank','heatmap','settings'];
  for (const name of expected) assert.ok(guides.includes('docs/features/'+name+'.md'),name);
  const listed = links(index);
  for (const path of guides.filter(file=>file!==index)) assert.ok(listed.includes(new URL(path,root).href),path);
});

test('both main guides link to features and dated release notes',()=>{
  assert.match(read(changelog),/^## \d{4}-\d{2}-\d{2} · /m);
  for (const page of ['README.md','README.zh-TW.md']) {
    assert.ok(links(page).includes(new URL(index,root).href));
    assert.ok(links(page).includes(new URL(changelog,root).href));
  }
});

test('titles and local references resolve throughout the documentation',()=>{
  for (const path of ['README.md','README.zh-TW.md',...guides,...files('docs'),'tools/screenshots/README.md']) {
    assert.match(read(path),/^# \S/,path);
    for (const url of links(path)) {
      assert.ok(url.startsWith(root.href) && existsSync(new URL(url)),path+' → '+url);
    }
  }
});
