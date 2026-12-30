import {PATTERNS, rankGroups} from './analysis.js';
import {unit, currencyDigits, esc, fmt, signed, pct, tone, icon, t} from './ui.js';

export const pageSize = 8;
export const nav = () => [t('行情總覽'), t('自選股'), t('族群排行'), t('資金熱圖')];
const desc = (label, content) => `<div><span>${label}</span>${content}</div>`;
const count = n => fmt(n, 0);
const heading = (text, buttons) => `<div class="toolbar"><h2>${text}</h2>${buttons}</div>`;

export function marketSummary(rows, sectors) {
  const total = rows.reduce((sum,s) => sum + s.amount, 0);
  const nums = [1,0,-1].map(dir => rows.filter(s => s.pct != null && Math.sign(s.pct) === dir).length);
  const known = nums.reduce((x,y) => x+y,0), leader = sectors.find(g => g.pct != null);
  const breadth = nums.map((n,i) => {
    const ratio = 100*n/(known || 1);
    return `<div class="breadth-${i}" style="--weight:${ratio}"><b>${count(n)}</b>${fmt(ratio,1)}%</div>`;
  }).join('');
  return `<section class="panel summary">
    ${desc(t('股票家數'), `<strong>${count(rows.length)}</strong>`)}
    ${desc(t('成交金額'), `<strong>${fmt(total/unit(), currencyDigits() - 2)} <small>${t('億')}</small></strong>`)}
    ${desc(t('上漲 / 平盤 / 下跌'), `<div class="breadth">${breadth}</div>`)}
    ${desc(t('最強產業'), leader ? `<strong class="leader">${esc(leader.name)} <em class="${tone(leader.pct)}">${pct(leader.pct)}</em></strong>` : '—')}
  </section>`;
}

const star = (s, prefs, size=18) => {
  const saved = prefs.watchlist.includes(s.id), title = saved ? t('移出自選股') : t('加入自選股');
  return `<button type="button" class="plain star" data-star="${s.id}" aria-label="${title} ${s.id}" title="${title}" aria-pressed="${saved}">${icon('star',size)}</button>`;
};
export function select(id, value, map, label) {
  return `<select id="${id}" aria-label="${label}">${Object.entries(map).map(([v,text]) =>
    `<option value="${esc(v)}" ${value===v?'selected':''}>${esc(text)}</option>`).join('')}</select>`;
}
export function matching(rows, prefs, state) {
  const ids = state.tab === 1 ? prefs.watchlist : state.group?.ids;
  const query = state.query.toLowerCase().replaceAll('臺','台');
  return rows.filter(s => (!ids || ids.includes(s.id)) &&
    (!state.market || s.market === state.market) &&
    (!state.pattern || s.patterns.includes(state.pattern)) &&
    (s.id+s.name).toLowerCase().replaceAll('臺','台').includes(query)
  ).sort((a,b) => {
    const x = a[state.sort], y = b[state.sort];
    if (x == null || y == null) return Number(x==null)-Number(y==null);
    return state.direction * (state.sort === 'id' ? x.localeCompare(y) : x-y) || a.id.localeCompare(b.id);
  });
}

function pager(page, pages) {
  if (pages <= 1) return '';
  const btn = (p,text,desc) => `<button aria-label="${desc}" data-page="${p}" ${p < 1 || p > pages ? 'disabled' : ''} ${p===page?'aria-current="page"':''}>${text}</button>`;
  let html = '', last = 0;
  for (let i=1; i<=pages; i++) {
    if (i !== 1 && i !== pages && Math.abs(i-page)>1 && !(page<=3 && i<=5) && !(page>=pages-2 && i>pages-5)) continue;
    if (i > last+1) html += '<span>…</span>';
    html += btn(i,i,i);
    last = i;
  }
  return `<div class="pager">${btn(page-1,icon('prev',16),t('上一頁'))}${html}${btn(page+1,icon('next',16),t('下一頁'))}</div>`;
}

export function stockTable(matches, prefs, state) {
  const {tab,page,market,pattern,sort,direction,selected,group} = state;
  const title = tab === 1 ? t('自選股') : t('股票排行');
  const filters = select('market', market, {'':t('全部市場'),'上市':t('上市'),'上櫃':t('上櫃')},t('市場')) +
    select('pattern', pattern, {'':t('全部型態'), ...Object.fromEntries(Object.entries(PATTERNS).map(([k,v])=>[k,t(v)]))},t('型態'));
  const columns = {id:t('股票'), close:t('收盤'), pct:t('漲跌幅'), amount:t('成交額 (億)'), score:t('評分')};
  const labels = Object.entries(columns).map(([key,label]) =>
    `<th ${key===sort ? `aria-sort="${direction===1?'ascending':'descending'}"` : ''}>
    <button data-sort="${key}">${label}${key===sort ? icon('arrow',12) : ''}</button></th>`).join('');
  const content = matches.slice((page-1)*pageSize, page*pageSize).map(s => `
    <tr data-stock="${s.id}" class="${s.id===selected?'active':''}">
      <td>${star(s,prefs)}</td>
      <td><button data-stock="${s.id}"><span>${s.id}</span> ${esc(s.name)}</button></td>
      <td>${fmt(s.close)}</td><td class="${tone(s.pct)}">${pct(s.pct)}</td>
      <td>${fmt(s.amount/unit(),currencyDigits())}</td><td>${s.score ?? '—'}</td>
    </tr>`).join('');
  const blank = tab === 1 && !prefs.watchlist.length ? t('在行情總覽點選星號，就能加入自選股。') :
    pattern ? t('沒有符合型態的股票。型態分析至少需要 21 筆日 K。') : t('沒有符合條件的股票。');
  return `<section class="panel listing">
    ${heading(title,filters)}
    ${group?`<button id="clear-group">${esc(group.name)} ${icon('close',15)}</button>`:''}
    <table><thead><tr><th>${icon('star',16)}</th>${labels}</tr></thead><tbody>${content}</tbody></table>
    ${matches.length ? pager(page, Math.ceil(matches.length/pageSize)) : `<div class="empty">${blank}<button id="reset">${t('顯示全部股票')}</button></div>`}
  </section>`;
}

export function detail(s,prefs,state) {
  const last = s.bars.at(-1);
  const more = s.market === '上市' && s.bars.length < 130;
  const details = [t(s.market), esc(s.sector), s.bars.length+' '+(s.bars.length===1?t('根日 K'):t('筆日 K'))];
  if (last.net != null) details.push(t('三大法人')+' '+signed(last.net/1000)+' '+t('張'));
  const rating = [[t('技術'),s.factors.technical],[t('籌碼'),s.factors.chips],[t('產業'),s.factors.industry]];
  const ranges = [[22,t('月')],[65,t('季')],[130,t('半年')]];
  return `<section class="panel detail" id="detail">
    <div class="stock-name"><h2>${esc(s.name)} <small>${s.id}</small></h2>${star(s,prefs,25)}</div>
    <div class="price">${fmt(s.close)} <span class="${tone(s.pct)}">${signed(s.change)} (${pct(s.pct)})</span></div>
    <div class="chart-tools"><div id="averages"></div><div class="switch">${ranges.map(([d,name]) =>
      `<button data-range="${d}" aria-pressed="${d===state.range}">${name}</button>`).join('')}</div></div>
    <div id="chart"><canvas tabindex="0"></canvas></div>
    <div id="ohlc"></div>
    <div class="bar-info"><span>${details.join(' · ')}</span>
      ${state.pending===s.id ? `<button id="abort">${t('停止載入')}</button>` :
        more ? `<button id="history">${t('向證交所補日 K')}</button>` : ''}</div>
    <div class="rating">${s.score == null ? t('資料累積中，至少 20 筆日 K 才能開始評分。') :
      rating.map(([name,n])=>`<span>${name} <b>${n??'—'}</b></span>`).join('')}
      ${s.patterns.map(key => `<b class="pattern">${t(PATTERNS[key])}</b>`).join('')}
    </div>
  </section>`;
}

export function groupsView(rows, sectors, prefs) {
  function list(groups, custom) {
    return groups.map((g,i) => `<div class="group">
      <button data-${custom?'custom':'sector'}="${i}">
        <b>${esc(g.name)}</b><span>${g.ids.length} ${g.ids.length===1?t('檔股票'):t('檔')}</span>
        <span>${fmt(g.amount/unit(),currencyDigits())} ${t('億')}</span>
        <strong class="${tone(g.pct)}">${pct(g.pct)}</strong>
      </button>${custom ? `<button data-edit="${i}">${t('編輯')}</button>` : ''}</div>`).join('');
  }
  return `<div class="groups">
    <section class="panel">${heading(t('研究族群'), `<button class="primary" id="new-group">${icon('plus',16)}${t('新增族群')}</button>`)}
    ${list(rankGroups(rows,prefs.groups),true)||`<div class="empty">${t('輸入股票代號或帶入自選股，建立自己的研究族群。')}</div>`}</section>
    <section class="panel">${heading(t('產業排行'),`<span>${t('成交額加權漲跌幅')}</span>`)}${list(sectors,false)}</section></div>`;
}

// Recursive bisection creates a treemap whose leaf areas match turnover.
function tiles(items, x, y, w, h) {
  if (!items.length) return '';
  if (items.length === 1) {
    const {g,i} = items[0];
    const strength = Math.min(95, 25+Math.abs(g.pct)*12);
    return `<button data-sector="${i}" aria-label="${esc(g.name)} ${pct(g.pct)}" class="tile ${tone(g.pct)} ${strength>65?'strong':''}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;--level:${strength}%">
      <b>${esc(g.name)}</b><strong>${pct(g.pct)}</strong><span>${fmt(g.amount/unit(),currencyDigits())} ${t('億')}</span></button>`;
  }
  const sum = items.reduce((a,b) => a+b.g.amount,0);
  let left = items[0].g.amount, k=1;
  while (k < items.length - 1 && left+items[k].g.amount/2 < sum/2) left+=items[k++].g.amount;
  const split = left/sum, a = items.slice(0,k), b = items.slice(k);
  return w*1.65 > h ? tiles(a,x,y,w*split,h)+tiles(b,x+w*split,y,w*(1-split),h) :
    tiles(a,x,y,w,h*split)+tiles(b,x,y+h*split,w,h*(1-split));
}
export function heatmap(sectors) {
  const top = sectors.map((g,i)=>({g,i})).filter(x => x.g.amount>0).sort((a,b)=>b.g.amount-a.g.amount).slice(0,16);
  return `<section class="panel heat">
    ${heading(t('產業成交額前 16 名'),`<span>${t('面積代表成交額，顏色代表漲跌幅。')}</span>`)}
    <div class="treemap">${tiles(top,0,0,100,100)}</div>
    <div class="heat-list">${top.map(({g,i})=>`<button data-sector="${i}">${esc(g.name)} <b class="${tone(g.pct)}">${pct(g.pct)}</b></button>`).join('')}</div>
  </section>`;
}
