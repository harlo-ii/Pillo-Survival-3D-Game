// 디버그 성능 패널 (F-19) — FPS, draw call, 개체 수, 충돌 검사 수 + 최적화 전/후 벤치마크
import { load, save } from '../core/storage.js';

const $ = (id) => document.getElementById(id);

export class DebugPanel {
  constructor(game, input) {
    this.game = game;
    this.el = $('debug');
    this.visible = new URLSearchParams(location.search).has('debug');
    this.el.hidden = !this.visible;
    this.frames = [];
    this.acc = 0;
    this.results = load('perf', {});
    this.mode = game.optimized ? 'optimized' : 'naive';
    $('dbg-mode').textContent = game.optimized ? '최적화 ON (InstancedMesh·풀·그리드)' : '최적화 OFF (개별 Mesh·O(n²))';
    $('dbg-switch').textContent = game.optimized ? '최적화 끄고 재시작' : '최적화 켜고 재시작';
    $('dbg-switch').addEventListener('click', () => {
      const u = new URL(location.href);
      if (game.optimized) u.searchParams.set('naive', '1');
      else u.searchParams.delete('naive');
      u.searchParams.set('debug', '1');
      location.href = u.toString();
    });
    $('dbg-bench').addEventListener('click', () => this.runBenchmark());
    input.onKey((e) => {
      if (e.code === 'F3' || e.code === 'Backquote') {
        this.visible = !this.visible;
        this.el.hidden = !this.visible;
      }
    });
    this._table();
  }

  step(ms) {
    this.stepMs = this.stepMs == null ? ms : this.stepMs * 0.95 + ms * 0.05;
  }

  frame(dt) {
    this.frames.push(dt);
    if (this.bench) this.bench.samples.push({ dt, calls: this.game.renderer.info.render.calls, n: this.game.enemies.count, upd: this.stepMs || 0, chk: this.game.enemies.collisionChecks });
    this.acc += dt;
    if (this.acc < 0.5) return;
    const avg = this.frames.reduce((a, b) => a + b, 0) / this.frames.length;
    this.frames.length = 0;
    this.acc = 0;
    if (!this.visible) return;
    const g = this.game;
    const info = g.renderer.info;
    $('dbg-stats').textContent =
      `FPS        ${(1 / avg).toFixed(1)}  (${(avg * 1000).toFixed(1)} ms)\n` +
      `draw call  ${info.render.calls}\n` +
      `triangles  ${info.render.triangles.toLocaleString()}\n` +
      `적         ${g.enemies.count}\n` +
      `투사체     ${g.bolts.activeCount() + g.bossBullets.activeCount()}\n` +
      `아이템     ${g.pickups.activeCount()}\n` +
      `충돌 검사  ${g.enemies.collisionChecks.toLocaleString()} / step\n` +
      `update     ${(this.stepMs || 0).toFixed(2)} ms / step` +
      (this.bench ? `\n\n벤치마크 진행 중… ${Math.max(0, this.bench.end - performance.now()) / 1000 | 0}s` : '');
  }

  runBenchmark(seconds = 10) {
    const g = this.game;
    if (this.bench) return;
    if (g.state !== 'playing') g.start('survive');
    g.benchmark = { count: 300, mixT: 300 };
    g.invincible = true;
    this.bench = { samples: [], end: performance.now() + seconds * 1000, warm: performance.now() + 1500 };
    this.visible = true;
    this.el.hidden = false;
    clearTimeout(this._t);
    this._t = setTimeout(() => this._finish(), seconds * 1000);
  }

  _finish() {
    const g = this.game;
    // 워밍업(개체 채우기) 구간은 제외
    const s = this.bench.samples.slice(Math.floor(this.bench.samples.length * 0.15));
    this.bench = null;
    g.benchmark = null;
    g.invincible = false;
    if (!s.length) return;
    const dts = s.map((x) => x.dt).sort((a, b) => a - b);
    const avg = dts.reduce((a, b) => a + b, 0) / dts.length;
    const p99 = dts[Math.floor(dts.length * 0.99)] || dts[dts.length - 1];
    const res = {
      fps: +(1 / avg).toFixed(1),
      low1: +(1 / p99).toFixed(1),
      ms: +(avg * 1000).toFixed(2),
      calls: Math.round(s.reduce((a, b) => a + b.calls, 0) / s.length),
      enemies: Math.round(s.reduce((a, b) => a + b.n, 0) / s.length),
      updateMs: +(s.reduce((a, b) => a + b.upd, 0) / s.length).toFixed(3),
      checks: Math.round(s.reduce((a, b) => a + b.chk, 0) / s.length),
      at: new Date().toLocaleString('ko-KR'),
      ua: navigator.userAgent.match(/(Chrome|Firefox|Safari)\/[\d.]+/)?.[0] || '',
    };
    this.results[this.mode] = res;
    save('perf', this.results);
    this._table();
    console.info('[benchmark]', this.mode, res);
    window.__benchResult = res;
    g.toMenu();
  }

  _table() {
    const r = this.results;
    const row = (k, l) => {
      const v = r[k];
      return `<tr><td>${l}</td><td>${v ? v.fps : '—'}</td><td>${v ? v.low1 : '—'}</td><td>${v ? v.calls : '—'}</td><td>${v ? (v.checks ?? '—').toLocaleString() : '—'}</td><td>${v ? v.updateMs ?? '—' : '—'}</td></tr>`;
    };
    $('dbg-table').innerHTML = `<tr><th>측정</th><th>FPS</th><th>1%low</th><th>draw</th><th>충돌검사</th><th>upd ms</th></tr>${row('naive', '최적화 전')}${row('optimized', '최적화 후')}`;
  }
}
