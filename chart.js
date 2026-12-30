import {unit, currencyDigits, fmt, signed, pct, tone, t} from './ui.js';

const periods = [5, 20, 60];
const axisDate = s => s.slice(5).replace('-', '/');

const average = (bars, i, count) => i + 1 < count ? null :
  bars.slice(i + 1 - count, i + 1).reduce((n, b) => n + b.close, 0) / count;

function stats(bar) {
  const {open, high, low, close, change, volume, amount} = bar;
  const items = [
    [t('開盤'), fmt(open)], [t('最高'), fmt(high)], [t('最低'), fmt(low)], [t('收盤'), fmt(close)],
    [t('漲跌'), signed(change), tone(change)], [t('漲跌幅'), pct(change == null || close <= change ? null : 100 * change / (close-change)), tone(change)],
    [t('成交量'), fmt(volume/1000, 0) + ' ' + t('張')], [t('成交額'), fmt(amount/unit(),currencyDigits()) + ' ' + t('億')],
  ];
  return items.map(([key, value, color='']) => `<div>${key}<b class="${color}">${value}</b></div>`).join('');
}

// Keep the axes sharp at any device pixel ratio. The crosshair maps to the
// original rows so that historical MA labels include days before the viewport.
export function drawChart(host, stock, range) {
  const {bars} = stock, rows = bars.slice(-range), n = rows.length;
  const info = document.querySelector('#ohlc'), legend = document.querySelector('#averages');
  const canvas = host.querySelector('canvas'), ctx = canvas.getContext('2d');
  let selected = -1;
  function paint() {
    const width = host.clientWidth, height = host.clientHeight, dpr = window.devicePixelRatio || 1;
    if (width < 100 || height < 100) return;
    const compact = width < 520;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
    const css = getComputedStyle(host);
    const up = css.getPropertyValue('--up'), down = css.getPropertyValue('--down');
    const color = b => b.close === b.open ? '#899797' : b.close > b.open ? up : down;
    const avgs = periods.map(p => rows.map((_, i) => average(bars, bars.length - n + i, p)));
    const values = [...rows.flatMap(b => [b.low, b.high]), ...avgs.flat().filter(Number.isFinite)];
    const min = Math.min(...values), max = Math.max(...values);
    const pad = Math.max((max-min)*.08, min*.002);
    const hi = max + pad, lo = min - pad;
    const right = width - (compact ? 58 : 68), bottom = height - 26, top = 14;
    const volH = bottom * .19, base = bottom - volH - 33, vmax = Math.max(1,...rows.map(b=>b.volume));
    const x = i => (i + .5) * right/n;
    const y = v => top + (hi - v) * (base - top) / (hi - lo);
    const labels = compact ? 4 : 6;
    const label = (str, a, b, align='left') => {
      ctx.fillStyle = '#526260';
      ctx.font = (compact ? 10 : 12) + 'px system-ui';
      ctx.textAlign = align;
      ctx.fillText(str, a, b);
    };
    function line(x1,y1,x2,y2,stroke, dashed = false) {
      ctx.beginPath();
      ctx.setLineDash(dashed ? [3,3] : []);
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke();
    }
    const repaint = () => {
      ctx.clearRect(0, 0, width, height);
      for (let j=0; j<=labels; j++) {
        const value = hi - (hi-lo)*j/labels;
        line(0,y(value),right,y(value),'#d6dddd',true);
        label(fmt(value, hi-lo > 80 ? 0 : 2), right+6,y(value)+4);
      }
      for (let j=0; j<=2; j++) {
        const ly = bottom-volH*j/2;
        line(0,ly,right,ly,'#dce2e2',true);
        label(fmt(vmax*j/2000, vmax < 3000 ? 1 : 0), right+6,ly+3);
      }
      label(t('成交量 (張)'),right+3,bottom-volH-10);
      const count = Math.min(n, Math.max(2, Math.floor(right/78)));
      for (let j=0; j<count; j++) {
        const i = Math.round((n-1)*j/Math.max(count-1,1));
        line(x(i),top,x(i),bottom,'#dce2e2',true);
        label(axisDate(rows[i].date),x(i),height-6,n===1?'center':j===0?'left':j===count-1?'right':'center');
      }
      line(right, top, right, bottom, '#bccaca');
      const w = Math.max(1, Math.min(right/n*.72, 28));
      rows.forEach((b,i) => {
        line(x(i),y(b.high),x(i),y(b.low),color(b));
        ctx.fillStyle = color(b);
        ctx.fillRect(x(i)-w/2, y(Math.max(b.open,b.close)), w, Math.max(1,Math.abs(y(b.open)-y(b.close))));
        const vol = b.volume/vmax*volH;
        ctx.globalAlpha = .77;
        ctx.fillRect(x(i)-w/2,bottom-vol,w,vol);
        ctx.globalAlpha = 1;
      });
      if (n === 1) {
        const day = rows[0];
        label(t('開盤') + ' ' + fmt(day.open),x(0)-23,y(day.open)+4,'right');
        label(t('收盤') + ' ' + fmt(day.close),x(0)+23,y(day.close)+4);
      }
      avgs.forEach((series,j) => {
        ctx.beginPath();
        series.forEach((v,i) => { if (v !== null) ctx.lineTo(x(i), y(v)); });
        ctx.strokeStyle = css.getPropertyValue('--ma'+periods[j]);
        ctx.lineWidth = 1.45; ctx.stroke();
      });
      const i = selected < 0 ? n-1 : selected;
      if (selected >= 0) {
        line(x(i),top,x(i),bottom,'#50665f',true);
        line(0,y(rows[i].close),right,y(rows[i].close),'#50665f',true);
        ctx.fillStyle = '#fff'; ctx.fillRect(0,bottom+2,right,24);
        label(rows[i].date, Math.max(45,Math.min(right-45,x(i))),height-6,'center');
      }
      legend.innerHTML = periods.map((p,j) => `<span style="--line:var(--ma${p})">MA${p} ${fmt(avgs[j][i])}</span>`).join('');
      info.innerHTML = stats(rows[i]);
      canvas.setAttribute('aria-label', rows[i].date + ' ' + t('收盤') + ' ' + rows[i].close);
    };
    canvas.onpointermove = canvas.onpointerdown = e => {
      selected = Math.max(0,Math.min(n-1,Math.floor(e.offsetX/right*n)));
      repaint();
    };
    canvas.onpointerleave = () => {selected=-1;repaint();};
    canvas.onkeydown = e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      selected = Math.min(n-1, Math.max(0,(selected < 0 ? n-1 : selected) + (e.key === 'ArrowLeft' ? -1 : 1)));
      repaint();
    };
    repaint();
  }
  const observer = new ResizeObserver(paint);
  observer.observe(host);
  return () => observer.disconnect();
}
