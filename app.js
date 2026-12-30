import {analyze, rankGroups} from './analysis.js';
import {loadPrefs, savePrefs, importPrefs, exportPrefs, readCache, writeCache, validateMarket} from './storage.js';
import {fetchHistory} from './history.js';
import {drawChart} from './chart.js';
import {$, t, esc, icon, setLanguage} from './ui.js';
import {nav, pageSize, marketSummary, matching, stockTable, detail, groupsView, heatmap, select} from './views.js';

let prefs = loadPrefs();
const initial = () => ({tab:0, page:1, group:null, query:'', market:'', pattern:'', sort:'amount', direction:-1});
const state = {...initial(), range:65, selected:null, pending:null};
let snapshot, rows = [], sectors = [], historyRequest, stopDrawing, toastTimer;
const dialog = $('dialog'), search = $('#search');

function toast(message) {
  const parent = dialog.open ? dialog : document.body;
  if ($('#toast').parentElement !== parent) parent.append($('#toast'));
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 3800);
}
function persist(changes) {
  try {
    prefs = savePrefs({...prefs, ...changes});
    return true;
  } catch {
    toast(t('無法儲存，請檢查輸入內容及瀏覽器儲存權限。'));
    return false;
  }
}

async function chrome() {
  $('#toast').textContent = '';
  try { await setLanguage(prefs.language); }
  catch { await setLanguage('zh-TW'); toast(t('無法載入英文翻譯。')); }
  document.documentElement.dataset.up = prefs.upColor;
  document.title = 'BiaoGu · '+t('台股盤後');
  search.placeholder = t('股票代號或名稱');
  search.setAttribute('aria-label', search.placeholder);
  $('#settings').innerHTML = icon('gear',24);
  $('#settings').setAttribute('aria-label',t('設定'));
  $('#refresh').innerHTML = icon('refresh');
  $('#refresh').title = t('重新讀取網站行情');
  $('#refresh').setAttribute('aria-label',$('#refresh').title);
}
function attribution() {
  const a = snapshot.attribution;
  const datasets = Array.isArray(a?.datasets) ? a.datasets.map(({name,url}) =>
    /^https:\/\/data\.gov\.tw\/dataset\/\d+$/.test(url) ? `<a href="${url}">${esc(name)}</a>` : '').join(' · ') : '';
  return `<details><summary>BiaoGu · ${t('資料來源與授權')}</summary>
    ${a ? `<p>${esc(a.provider)} ${esc(a.years)} · ${datasets}</p>
      <p>${esc(a.notice)} <a href="https://data.gov.tw/license">${esc(a.license)}</a></p>` : ''}
    <p>${t('上市股歷史日 K 由瀏覽器向臺灣證券交易所查詢。價格未還原權息。')}</p>
    </details>`;
}
function render() {
  stopDrawing?.();
  const {tab} = state;
  $('nav').innerHTML = nav().map((name,i) => `<button data-tab="${i}" ${tab===i?'aria-current="page"':''}>${name}</button>`).join('');
  $('h1').textContent = tab === 0 ? t('台股盤後') : nav()[tab];
  if (!snapshot) return;
  $('#date').innerHTML = icon('calendar',19) + snapshot.asOf.replaceAll('-','/');
  $('#summary').innerHTML = tab===0 ? marketSummary(rows,sectors) : '';
  $('footer').innerHTML = attribution();
  const workspace = $('#workspace');
  workspace.className = tab<2 ? 'quotes' : '';
  if (tab>=2) {
    workspace.innerHTML = tab===2 ? groupsView(rows,sectors,prefs) : heatmap(sectors);
    return;
  }
  const list = matching(rows,prefs,state);
  state.page = Math.max(1, Math.min(state.page, Math.ceil(list.length/pageSize)));
  const pageRows = list.slice((state.page-1)*pageSize,state.page*pageSize);
  const current = pageRows.find(s=>s.id===state.selected) || pageRows[0];
  state.selected = current?.id;
  if (!current) workspace.className = '';
  workspace.innerHTML = stockTable(list,prefs,state) + (current ? detail(current,prefs,state) : '');
  if (current) stopDrawing = drawChart($('#chart'),current,state.range);
}

function navigate(tab, group=null) {
  Object.assign(state,initial(),{tab,group,selected:null});
  search.value = '';
  render();
  window.scrollTo(0,0);
}
function handleSearch() {
  if (state.tab>1 || state.group) Object.assign(state, initial());
  state.query = search.value.trim();
  state.page = 1;
  state.selected = null;
  render();
}
function setFilter(change) {
  Object.assign(state,{page:1,selected:null},change);
  render();
}

function runAnalysis(data) {
  return new Promise((resolve,reject)=>{
    const worker = new Worker(new URL('./worker.js',import.meta.url), {type:'module'});
    worker.onmessage = e => { worker.terminate(); resolve(e.data); };
    worker.onerror = () => { worker.terminate(); reject(new Error('Worker')); };
    worker.postMessage(data);
  }).catch(()=>analyze(data));
}
function updateSectors() {
  const map = new Map();
  for (const {sector,id} of rows) {
    if (!map.has(sector)) map.set(sector,[]);
    map.get(sector).push(id);
  }
  sectors = rankGroups(rows, Array.from(map, ([name,ids]) => ({name,ids})));
}
function mergeLocal(market, cache) {
  if (!cache || market.asOf < cache.asOf) return cache || market;
  const old = new Map(cache.stocks.map(s=>[s.id,s]));
  for (const s of market.stocks) {
    const saved = old.get(s.id);
    if (saved && s.market === saved.market) {
      const byDate = new Map([...saved.bars,...s.bars].map(b=>[b.date,b]));
      s.bars = [...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-130);
    }
  }
  return market;
}
async function cacheMarket() {
  try { await writeCache(snapshot); }
  catch { toast(t('無法寫入行情快取，本次仍可使用。')); }
}
async function refresh(first=false) {
  if ($('#refresh').disabled) return;
  $('#refresh').disabled = true;
  historyRequest?.abort();
  $('#status').textContent = t('正在載入盤後行情…');
  try {
    const cached = snapshot || await readCache().catch(()=>null);
    let next, warning='';
    try {
      const response = await fetch('./data/market.json',{cache:'no-store',signal:AbortSignal.timeout(30000)});
      if (!response.ok) throw new Error('HTTP '+response.status);
      next = validateMarket(await response.json());
      if (!next.stocks.some(s=>s.bars.at(-1).date === next.asOf)) throw new Error('No quotes');
      if (cached && next.asOf < cached.asOf) warning = t('網站行情較舊，顯示本機快取。');
      next = mergeLocal(next,cached);
    } catch {
      if (!cached) throw new Error('No data');
      next = cached;
      warning = t('行情更新失敗，顯示本機快取。');
    }
    rows = await runAnalysis(next.stocks.filter(s=>s.bars.at(-1).date===next.asOf));
    snapshot = next;
    updateSectors();
    $('#status').textContent = warning;
    render();
    await cacheMarket();
    if (!first && !warning) toast(t('已讀取網站最新行情。'));
    // Only the public market leader is fetched automatically, never a personal list.
    const leader = rows.reduce((best,s)=>s.amount > best.amount ? s : best,rows[0]);
    if (first && !warning && state.tab===0 && !state.query && !state.group && leader && leader.id===state.selected && leader.market==='上市' && leader.bars.length<21) {
      void supplement(leader);
    }
  } catch (error) {
    $('#status').textContent = t('無法讀取行情，請稍後按重新整理。');
  } finally { $('#refresh').disabled = false; }
}

async function supplement(stock) {
  historyRequest?.abort();
  const request = new AbortController();
  historyRequest = request;
  state.pending = stock.id;
  render();
  const original = snapshot.stocks.find(s=>s.id===stock.id);
  try {
    await fetchHistory(stock,{
      signal:request.signal,
      onProgress(bars) {
        if (request.signal.aborted) return;
        original.bars = bars;
        // Refresh the affected industry only. Peers may now have enough coverage.
        const affected = snapshot.stocks.filter(s=>s.sector===stock.sector && s.bars.at(-1).date===snapshot.asOf);
        const updated = new Map(analyze(affected).map(s=>[s.id,s]));
        rows = rows.map(s=>updated.get(s.id)||s);
        if (state.tab < 2) render();
      },
    });
  } catch {
    if (!request.signal.aborted) toast(t('沒有更多可用的日 K，已保留現有資料。'));
  } finally {
    if (request === historyRequest) {
      historyRequest = null;
      state.pending = null;
      render();
      await cacheMarket();
    }
  }
}

function openDialog(title,body) {
  document.body.append($('#toast'));
  dialog.innerHTML = `<div class="toolbar"><h2 id="dialog-title">${title}</h2>
    <button class="plain" id="dismiss" aria-label="${t('關閉')}">${icon('close')}</button></div>${body}`;
  dialog.setAttribute('aria-labelledby','dialog-title');
  if (!dialog.open) dialog.showModal();
}
function settings() {
  openDialog(t('設定'),`<label>${t('語言')} ${select('language',prefs.language,{'zh-TW':'繁體中文',en:'English'},t('語言'))}</label>
    <label>${t('漲跌顏色')} ${select('color',prefs.upColor,{red:t('紅漲綠跌'),green:t('綠漲紅跌')},t('漲跌顏色'))}</label>
    <h3>${t('備份與還原')}</h3><p>${t('自選股、研究族群與偏好只存於此瀏覽器。匯入設定檔會取代現有設定。')}</p>
    <div class="actions"><button id="export">${t('匯出設定')}</button><button id="import">${t('匯入設定')}</button>
    <input type="file" accept=".json,application/json" id="file" hidden></div>
    <p>${t('首頁可能向證交所補查成交額第一名的上市股。其他股票由你手動補查，每檔最多 7 次請求。')}</p>`);
}
function groupEditor(index=-1) {
  const g = prefs.groups[index];
  openDialog(g ? t('編輯族群') : t('新增族群'),`<form id="group-form">
    <label>${t('族群名稱')}<input name="name" maxlength="40" required value="${esc(g?.name||'')}"></label>
    <label>${t('股票代號')}<textarea name="ids" rows="4" required placeholder="2330, 2317, 2454">${g?.ids.join(', ')||''}</textarea></label>
    <p>${t('用逗號或空格分隔，最多 500 檔。')}</p>
    <div class="actions">${g?`<button class="danger" type="button" id="delete">${t('刪除')}</button>`:''}
    <button type="button" id="use-watch" ${prefs.watchlist.length?'':'disabled'}>${t('帶入自選股')}</button>
    <button class="primary" type="submit">${t('儲存')}</button></div></form>`);
  const form = $('#group-form');
  $('#use-watch').onclick = ()=>{ form.elements.ids.value = prefs.watchlist.join(', '); };
  if (g) $('#delete').onclick = ()=>{
    if (confirm(t('確定刪除這個族群？')) && persist({groups:prefs.groups.filter(x=>x!==g)})) {
      dialog.close(); render();
    }
  };
  form.onsubmit = e=>{
    e.preventDefault();
    const ids = [...new Set(form.elements.ids.value.trim().split(/[,，、\s]+/).filter(Boolean))];
    const name = form.elements.name.value.trim();
    if (!name || /[<>]/.test(name) || prefs.groups.some(x=> x!==g && x.name===name)) return toast(t('請使用不重複的有效名稱。'));
    if (!ids.length || ids.length>500 || ids.some(id=>!snapshot.stocks.some(s=>s.id===id) && !g?.ids.includes(id))) {
      return toast(t('請檢查代號，僅接受行情檔內的股票。'));
    }
    const groups = prefs.groups.slice();
    groups[g ? index : groups.length] = {name,ids};
    if (persist({groups})) { dialog.close(); render(); }
  };
}
function backup() {
  const url = URL.createObjectURL(new Blob([exportPrefs(prefs)],{type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'BiaoGu-settings.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function restore(file) {
  if (!file) return;
  try {
    if (file.size>2_000_000) throw new Error('Size');
    const next = importPrefs(await file.text(),prefs);
    if (confirm(t('確認匯入並取代對應設定？')) && persist(next)) {
      dialog.close();
      await chrome();
      navigate(0);
      toast(t('設定已匯入。'));
    }
  } catch { toast(t('無效的設定檔，請確認格式與大小。')); }
}
function bind() {
  search.insertAdjacentHTML('beforebegin',icon('search',19));
  search.oninput = handleSearch;
  document.addEventListener('change', async e=>{
    const {id,value,files} = e.target;
    if (id==='market' || id==='pattern') setFilter({[id]:value});
    if (id==='file') { const file = files[0]; e.target.value = ''; await restore(file); }
    if (id==='language'||id==='color') {
      if (persist({[id==='language'?'language':'upColor']:value})) { await chrome(); render(); }
      settings();
    }
  });
  document.addEventListener('click',e=>{
    const button = e.target.closest('button, tr[data-stock]');
    if (!button) return;
    const {id,dataset:d} = button;
    if (id==='settings') return settings();
    if (id==='dismiss') return dialog.close();
    if (id==='refresh') return void refresh();
    if (id==='export') return backup();
    if (id==='import') return $('#file').click();
    if (d.tab) return navigate(Number(d.tab));
    if (id==='reset') return navigate(0);
    if (id==='clear-group') return navigate(state.group.source || 2);
    if (id==='new-group') return groupEditor();
    if (d.sector) return navigate(0,{...sectors[d.sector],source:state.tab});
    if (d.custom || d.edit) {
      const g = rankGroups(rows,prefs.groups)[d.custom??d.edit];
      return d.edit ? groupEditor(prefs.groups.findIndex(x=>x.name===g.name)) : navigate(0,g);
    }
    if (id==='abort') return historyRequest?.abort();
    if (id==='history') return void supplement(rows.find(s=>s.id===state.selected));
    if (d.star) {
      const list = prefs.watchlist;
      if (persist({watchlist:list.includes(d.star) ? list.filter(x=>x!==d.star) : [...list,d.star]})) render();
    }
    if (d.sort) return setFilter({sort:d.sort,direction:state.sort===d.sort ? -state.direction : d.sort==='id' ? 1 : -1});
    if (d.page) { state.page = Number(d.page); render(); }
    if (d.range) { state.range = Number(d.range); render(); }
    if (d.stock) {
      state.selected = d.stock;
      render();
      if (matchMedia('(max-width: 980px)').matches) $('#detail').scrollIntoView({block:'start'});
    }
  });
}
await chrome();
bind();
render();
await refresh(true);
