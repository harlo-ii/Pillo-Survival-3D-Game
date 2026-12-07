// 미니맵 + 목표 방향 화살표 (검토 의견 4)
// - 미니맵: 맵 전체를 위에서 본 그림. 내 위치(흰 삼각형), 목표(★ 제단 / 붉은 보스), 장애물·위험 지대·적
// - 방향 화살표: 목표가 화면 밖이면 화면 가장자리에 붙어 방향을 가리키고, 화면 안이면 목표 위에 표시
import * as THREE from 'three';
import { WORLD } from '../config/balance.js';

const _v = new THREE.Vector3();
const css = (hex) => '#' + hex.toString(16).padStart(6, '0');

export class Navigator {
  constructor(game) {
    this.game = game;
    this.canvas = document.getElementById('minimap');
    this.ctx = this.canvas.getContext('2d');
    this.nav = document.getElementById('nav');
    this.navLabel = document.getElementById('nav-label');
    this.acc = 0;
  }

  update(dt) {
    const g = this.game;
    if (g.state === 'menu') return;
    this.acc += dt;
    if (this.acc >= 0.1) {
      this.acc = 0;
      this._drawMinimap();
    }
    this._updateArrow();
  }

  _drawMinimap() {
    const g = this.game;
    const { ctx, canvas } = this;
    const S = canvas.width;
    // 플레이어 중심, 반경 VIEW 안을 보여준다 (맵 전체는 너무 작아 읽기 어려움)
    const VIEW = 34;
    const k = S / (VIEW * 2);
    const p = g.player;
    const X = (x) => S / 2 + (x - p.pos.x) * k;
    const Z = (z) => S / 2 + (z - p.pos.z) * k;
    const pal = g.palette;
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(16,18,12,0.82)';
    ctx.fillRect(0, 0, S, S);
    // 맵 바깥은 어둡게
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const l = X(-WORLD.half), r = X(WORLD.half), t0 = Z(-WORLD.half), b0 = Z(WORLD.half);
    if (l > 0) ctx.fillRect(0, 0, l, S);
    if (r < S) ctx.fillRect(r, 0, S - r, S);
    if (t0 > 0) ctx.fillRect(0, 0, S, t0);
    if (b0 < S) ctx.fillRect(0, b0, S, S - b0);

    // 시작점 → 제단 안내선
    const w = g.world;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(X(p.pos.x), Z(p.pos.z));
    ctx.lineTo(X(w.goal.x), Z(w.goal.z));
    ctx.stroke();
    ctx.setLineDash([]);

    // 위험 지대
    ctx.fillStyle = css(pal.hazard) + '66';
    for (const h of w.hazards) {
      ctx.beginPath();
      ctx.arc(X(h.x), Z(h.z), Math.max(2, h.r * k), 0, Math.PI * 2);
      ctx.fill();
    }
    // 장애물
    ctx.fillStyle = 'rgba(200,195,180,0.55)';
    for (const o of w.obstacles) ctx.fillRect(X(o.x) - 1.5, Z(o.z) - 1.5, 3, 3);
    // 적
    const e = g.enemies;
    ctx.fillStyle = css(pal.grunt) + 'bb';
    for (let n = 0; n < e.count; n++) {
      const i = e.ids[n];
      ctx.fillRect(X(e.x[i]) - 1, Z(e.z[i]) - 1, 2, 2);
    }

    // 목표
    const obj = g.objective();
    const t = performance.now() / 1000;
    if (obj.kind !== 'done') {
      // 범위 밖 목표는 미니맵 가장자리에 붙여 방향을 보여준다
      let ox = X(obj.x), oz = Z(obj.z);
      const dx = ox - S / 2, dz = oz - S / 2;
      const lim = S / 2 - 10;
      const m = Math.max(Math.abs(dx), Math.abs(dz));
      if (m > lim) { ox = S / 2 + (dx / m) * lim; oz = S / 2 + (dz / m) * lim; }
      obj.mx = ox; obj.mz = oz;
    }
    if (obj.kind === 'altar') {
      const r = 8 + Math.sin(t * 5) * 1.5;
      this._star(obj.mx, obj.mz, r, css(pal.objective));
    } else if (obj.kind === 'boss') {
      ctx.fillStyle = css(pal.telegraph);
      ctx.beginPath();
      ctx.arc(obj.mx, obj.mz, 7 + Math.sin(t * 8), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 나 (바라보는 방향 삼각형)
    ctx.save();
    ctx.translate(X(p.pos.x), Z(p.pos.z));
    ctx.rotate(-p.facing + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, S - 2, S - 2);
  }

  _star(cx, cy, r, color) {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.45 : r;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  _updateArrow() {
    const g = this.game;
    const obj = g.objective();
    const show = (g.state === 'playing' || g.state === 'levelup' || g.state === 'paused') && obj.kind !== 'done';
    this.nav.hidden = !show;
    if (!show) return;
    const W = window.innerWidth, H = window.innerHeight;
    _v.set(obj.x, obj.kind === 'boss' ? 4.6 : 1, obj.z).project(g.camera);
    let sx = (_v.x * 0.5 + 0.5) * W;
    let sy = (-_v.y * 0.5 + 0.5) * H;
    const behind = _v.z > 1;
    // 가장자리 여백: 위쪽은 HUD(체력·타이머·라운드 박스), 오른쪽 아래는 미니맵을 피한다
    const ins = { l: 60, r: 60, t: 170, b: 90 };
    const inside = !behind && sx > ins.l && sx < W - ins.r && sy > ins.t && sy < H - ins.b;
    const dist = Math.hypot(obj.x - g.player.pos.x, obj.z - g.player.pos.z);
    // 보스가 화면 안에 있으면 하단 체력 바로 충분하므로 화살표를 숨긴다
    if (inside && obj.kind === 'boss') { this.nav.hidden = true; return; }
    this.nav.classList.toggle('boss', obj.kind === 'boss');
    this.nav.classList.toggle('inside', inside);
    if (inside) {
      // 화면 안: 목표 바로 위에서 아래를 가리킴
      this.nav.style.transform = `translate(${sx}px, ${sy - 46}px)`;
      this.nav.style.setProperty('--rot', '180deg');
    } else {
      // 화면 밖: 화면 중심 → 목표 방향 반직선이 가장자리와 만나는 점
      const cx = (ins.l + W - ins.r) / 2, cy = (ins.t + H - ins.b) / 2;
      let dx = sx - cx, dy = sy - cy;
      if (behind) { dx = -dx; dy = -dy; }
      const hw = (W - ins.l - ins.r) / 2, hh = (H - ins.t - ins.b) / 2;
      const sc = Math.min(hw / Math.abs(dx || 1e-6), hh / Math.abs(dy || 1e-6));
      sx = cx + dx * sc;
      sy = cy + dy * sc;
      const ang = Math.atan2(dy, dx) * 180 / Math.PI + 90;
      this.nav.style.transform = `translate(${sx}px, ${sy}px)`;
      this.nav.style.setProperty('--rot', `${ang}deg`);
    }
    this.navLabel.textContent = `${obj.kind === 'boss' ? '보스' : '보스 제단'} ${Math.round(dist)}m`;
  }
}
