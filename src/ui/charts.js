// 결과 통계 시각화 (F-14) — 라이브러리 없이 SVG 직접 생성
const NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, text) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}

function nice(n) {
  if (n <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(n)));
  const f = n / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

const fmt = (n) => (n >= 10000 ? `${(n / 1000).toFixed(1)}k` : Math.round(n).toLocaleString('ko-KR'));

/** 가로 막대 차트: data = [{label, value, color}] */
export function barChart(data, { width = 320, title = '' } = {}) {
  const rowH = 30;
  const left = 86, right = 52, top = 6;
  const h = top + data.length * rowH + 6;
  const max = Math.max(1, ...data.map((d) => d.value));
  const svg = el('svg', { viewBox: `0 0 ${width} ${h}`, role: 'img', 'aria-label': title });
  svg.appendChild(el('title', {}, `${title}: ${data.map((d) => `${d.label} ${fmt(d.value)}`).join(', ')}`));
  const w = width - left - right;
  data.forEach((d, i) => {
    const y = top + i * rowH;
    svg.appendChild(el('text', { x: left - 8, y: y + 18, 'text-anchor': 'end' }, d.label));
    svg.appendChild(el('rect', { x: left, y: y + 6, width: w, height: 16, rx: 3, fill: 'rgba(255,255,255,0.05)' }));
    const bw = Math.max(d.value > 0 ? 2 : 0, (d.value / max) * w);
    const bar = el('rect', { x: left, y: y + 6, width: 0, height: 16, rx: 3, fill: d.color });
    bar.appendChild(el('animate', { attributeName: 'width', from: 0, to: bw, dur: '0.6s', fill: 'freeze' }));
    bar.setAttribute('width', bw);
    svg.appendChild(bar);
    svg.appendChild(el('text', { x: left + bw + 6, y: y + 18, style: 'fill: var(--text); font-weight:700' }, fmt(d.value)));
  });
  return svg;
}

/** 꺾은선(면) 차트: values = 구간별 값, step = 구간 길이(초) */
export function lineChart(values, { width = 440, height = 170, step = 10, color = '#ffc94a', title = '', markers = [] } = {}) {
  const pad = { l: 34, r: 10, t: 10, b: 24 };
  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': title });
  const vals = values.length ? values : [0];
  svg.appendChild(el('title', {}, `${title}: 최대 ${Math.max(...vals)}회 (${vals.length * step}초 동안)`));
  const max = nice(Math.max(1, ...vals));
  const W = width - pad.l - pad.r;
  const H = height - pad.t - pad.b;
  const x = (i) => pad.l + (vals.length === 1 ? W / 2 : (i / (vals.length - 1)) * W);
  const y = (v) => pad.t + H - (v / max) * H;
  // 격자
  for (let k = 0; k <= 4; k++) {
    const v = (max / 4) * k;
    svg.appendChild(el('line', { x1: pad.l, x2: width - pad.r, y1: y(v), y2: y(v), stroke: 'rgba(255,255,255,0.08)' }));
    svg.appendChild(el('text', { x: pad.l - 6, y: y(v) + 4, 'text-anchor': 'end' }, fmt(v)));
  }
  // x축 레이블 (분 단위)
  const total = vals.length * step;
  for (let s = 0; s <= total; s += 60) {
    const i = s / step;
    const xx = pad.l + (vals.length === 1 ? W / 2 : Math.min(1, i / (vals.length - 1)) * W);
    svg.appendChild(el('text', { x: xx, y: height - 6, 'text-anchor': 'middle' }, `${s / 60}분`));
  }
  // 이벤트 마커 (보스 등장 등)
  for (const m of markers) {
    const i = m.time / step;
    if (i > vals.length - 1) continue;
    const xx = x(i);
    svg.appendChild(el('line', { x1: xx, x2: xx, y1: pad.t, y2: pad.t + H, stroke: 'rgba(255,255,255,0.35)', 'stroke-dasharray': '3 3' }));
    svg.appendChild(el('text', { x: xx - 4, y: pad.t + H - 6, 'text-anchor': 'end' }, m.label));
  }
  const pts = vals.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  svg.appendChild(el('polygon', { points: `${x(0)},${y(0)} ${pts} ${x(vals.length - 1)},${y(0)}`, fill: color, opacity: 0.18 }));
  svg.appendChild(el('polyline', { points: pts, fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
  // 최고점 표시
  const mi = vals.indexOf(Math.max(...vals));
  svg.appendChild(el('circle', { cx: x(mi), cy: y(vals[mi]), r: 4, fill: color }));
  svg.appendChild(el('text', { x: Math.min(x(mi) + 6, width - 40), y: y(vals[mi]) - 6, style: 'fill: var(--text); font-weight:700' }, `${vals[mi]}`));
  return svg;
}
