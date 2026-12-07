// 적 스폰·추적 (F-03), 적끼리 충돌 (F-04), 성능 최적화 (F-18)
// 데이터는 SoA(Typed Array)로 보관하고 오브젝트 풀(free list)로 재사용한다.
// optimized=false면 비교용 "최적화 전" 경로(개별 Mesh + O(n²) 충돌 + 매번 생성/파괴)를 쓴다.
import * as THREE from 'three';
import { ENEMIES, MAX_ENEMIES, WORLD } from '../config/balance.js';
import { SpatialGrid } from './grid.js';

export const TYPES = ['grunt', 'bat', 'brute', 'spitter'];
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

export class Enemies {
  constructor(scene, assets, palette, optimized = true) {
    const N = MAX_ENEMIES;
    this.N = N;
    this.optimized = optimized;
    this.x = new Float32Array(N);
    this.z = new Float32Array(N);
    this.kx = new Float32Array(N); // 넉백 속도
    this.kz = new Float32Array(N);
    this.hp = new Float32Array(N);
    this.maxHp = new Float32Array(N);
    this.r = new Float32Array(N);
    this.speed = new Float32Array(N);
    this.dmg = new Float32Array(N);
    this.flash = new Float32Array(N);
    this.phase = new Float32Array(N);
    this.orbHit = new Float32Array(N); // 회전 오브 재타격 쿨타임
    this.type = new Uint8Array(N);
    this.alive = new Uint8Array(N);
    this.facing = new Float32Array(N);
    this.cd = new Float32Array(N);   // 원거리 발사·돌진 타이머
    this.st = new Uint8Array(N);     // 0 보통, 1 돌진 예고, 2 돌진 중
    this.free = [];
    for (let i = N - 1; i >= 0; i--) this.free.push(i);
    this.ids = new Int32Array(N); // 살아있는 인덱스 목록 (매 스텝 재구성)
    this.count = 0;
    this.grid = new SpatialGrid(WORLD.half, WORLD.cell, N);
    this.collisionChecks = 0;

    this.scene = scene;
    this.palette = palette;
    this.geo = { grunt: assets.baked.grunt, bat: assets.baked.bat, brute: assets.baked.grunt, spitter: assets.baked.bat };

    if (optimized) {
      this.meshes = {};
      for (const t of TYPES) {
        const { geometry, map } = this.geo[t];
        const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true });
        const mesh = new THREE.InstancedMesh(geometry, mat, N);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.frustumCulled = false;
        scene.add(mesh);
        this.meshes[t] = mesh;
      }
    } else {
      this.objs = new Array(N).fill(null);
    }
  }

  setPalette(p) {
    this.palette = p;
  }

  reset() {
    for (let i = 0; i < this.N; i++) if (this.alive[i]) this.kill(i);
    this.count = 0;
    if (this.optimized) for (const t of TYPES) this.meshes[t].count = 0;
  }

  spawn(typeName, x, z, hpScale, speedScale = 1) {
    if (!this.free.length) return -1;
    const i = this.free.pop();
    const def = ENEMIES[typeName];
    this.type[i] = TYPES.indexOf(typeName);
    this.x[i] = x;
    this.z[i] = z;
    this.kx[i] = this.kz[i] = 0;
    this.hp[i] = this.maxHp[i] = def.hp * hpScale;
    this.r[i] = def.radius;
    this.speed[i] = def.speed * speedScale * (0.9 + Math.random() * 0.2);
    this.cd[i] = 1 + Math.random() * (def.fireEvery || 3);
    this.st[i] = 0;
    this.dmg[i] = def.damage;
    this.flash[i] = 0;
    this.orbHit[i] = 0;
    this.phase[i] = Math.random() * 10;
    this.alive[i] = 1;
    if (!this.optimized) {
      // 최적화 전: 적마다 새 Mesh + 새 Material 생성
      const g = this.geo[typeName];
      const mesh = new THREE.Mesh(g.geometry, new THREE.MeshLambertMaterial({ map: g.map, vertexColors: true }));
      this.scene.add(mesh);
      this.objs[i] = mesh;
    }
    return i;
  }

  kill(i) {
    if (!this.alive[i]) return;
    this.alive[i] = 0;
    this.free.push(i);
    if (!this.optimized && this.objs[i]) {
      this.scene.remove(this.objs[i]);
      this.objs[i].material.dispose();
      this.objs[i] = null;
    }
  }

  typeName(i) {
    return TYPES[this.type[i]];
  }

  /** 살아있는 목록과 그리드 재구성 */
  rebuild() {
    let n = 0;
    for (let i = 0; i < this.N; i++) if (this.alive[i]) this.ids[n++] = i;
    this.count = n;
    if (this.optimized) this.grid.rebuild(this.ids, n, this.x, this.z);
  }

  /** 반경 안의 적 순회 — 최적화 여부에 따라 그리드/전수 검사 */
  forEachNear(x, z, r, fn) {
    if (this.optimized) {
      this.grid.query(x, z, r, fn);
    } else {
      for (let k = 0; k < this.count; k++) {
        if (fn(this.ids[k])) return;
      }
    }
  }

  nearest(x, z, range) {
    let best = -1;
    let bd = range * range;
    for (let k = 0; k < this.count; k++) {
      const i = this.ids[k];
      const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  /** opts: { onShoot(i, dx, dz), bruteDash } */
  update(dt, t, player, world, onTouch, opts = {}) {
    this.rebuild();
    const px = player.pos.x;
    const pz = player.pos.z;
    const pos = { x: 0, z: 0 };
    this.collisionChecks = 0;
    for (let k = 0; k < this.count; k++) {
      const i = this.ids[k];
      let dx = px - this.x[i];
      let dz = pz - this.z[i];
      const d = Math.hypot(dx, dz) || 1;
      dx /= d; dz /= d;
      let sp = this.speed[i];
      const ty = this.type[i];
      if (ty === 3) {
        // 원거리형: 사거리 근처에서 멈추고 옆으로 돌며 쏜다
        const keep = ENEMIES.spitter.keep;
        const side = Math.sin(t * 0.8 + this.phase[i]) > 0 ? 1 : -1;
        const toward = d > keep + 1.5 ? 1 : d < keep - 1.5 ? -0.8 : 0;
        const ox = -dz * side * 0.7, oz = dx * side * 0.7;
        dx = dx * toward + ox; dz = dz * toward + oz;
        this.cd[i] -= dt;
        if (this.cd[i] <= 0 && d < keep + 6 && opts.onShoot) {
          this.cd[i] = ENEMIES.spitter.fireEvery;
          opts.onShoot(i, (px - this.x[i]) / d, (pz - this.z[i]) / d);
        }
      } else if (ty === 2 && opts.bruteDash) {
        // 브루트 돌진: 0.7초 예고(노랗게 깜빡) → 0.45초 3배속
        this.cd[i] -= dt;
        if (this.st[i] === 0 && this.cd[i] <= 0 && d < 12) { this.st[i] = 1; this.cd[i] = 0.7; }
        else if (this.st[i] === 1) {
          sp = 0;
          if (this.cd[i] <= 0) { this.st[i] = 2; this.cd[i] = 0.45; this.facing[i] = Math.atan2(dx, dz); }
        } else if (this.st[i] === 2) {
          sp *= 3.4;
          if (this.cd[i] <= 0) { this.st[i] = 0; this.cd[i] = 3.5 + Math.random() * 2; }
        }
      }
      if (ty === 1) {
        // 박쥐: 옆으로 흔들리며 접근
        const w = Math.sin(t * 3 + this.phase[i]) * 0.6;
        const ox = -dz * w; const oz = dx * w;
        dx += ox; dz += oz;
      }
      if (this.st[i] !== 2) this.facing[i] = Math.atan2(dx, dz);
      else { dx = Math.sin(this.facing[i]); dz = Math.cos(this.facing[i]); }
      let vx = dx * sp + this.kx[i];
      let vz = dz * sp + this.kz[i];
      this.kx[i] *= 0.86; this.kz[i] *= 0.86;
      this.x[i] += vx * dt;
      this.z[i] += vz * dt;

      // 적끼리 분리 (겹침 방지 — F-04)
      const ri = this.r[i];
      const xi = this.x[i], zi = this.z[i];
      let sx = 0, sz = 0;
      this.forEachNear(xi, zi, ri + 0.7, (j) => {
        if (j === i) return false;
        this.collisionChecks++;
        const ex = xi - this.x[j];
        const ez = zi - this.z[j];
        const min = ri + this.r[j];
        const d2 = ex * ex + ez * ez;
        if (d2 < min * min && d2 > 1e-6) {
          const dd = Math.sqrt(d2);
          const push = (min - dd) / dd * 0.5;
          sx += ex * push; sz += ez * push;
        }
        return false;
      });
      pos.x = this.x[i] + sx;
      pos.z = this.z[i] + sz;
      world.resolve(pos, ri);
      this.x[i] = pos.x;
      this.z[i] = pos.z;

      // 플레이어 접촉
      const cx = px - pos.x, cz = pz - pos.z;
      const touch = ri + player.radius;
      if (cx * cx + cz * cz < touch * touch) onTouch(i);

      if (this.flash[i] > 0) this.flash[i] -= dt;
      if (this.orbHit[i] > 0) this.orbHit[i] -= dt;
    }
  }

  render(t) {
    const p = this.palette;
    const tints = [p.grunt, p.bat, p.brute, p.spitter];
    if (this.optimized) {
      const counters = [0, 0, 0, 0];
      const meshes = [this.meshes.grunt, this.meshes.bat, this.meshes.brute, this.meshes.spitter];
      for (let k = 0; k < this.count; k++) {
        const i = this.ids[k];
        const ty = this.type[i];
        this._compose(i, ty, t);
        const mesh = meshes[ty];
        const slot = counters[ty]++;
        mesh.setMatrixAt(slot, _m);
        if (this.flash[i] > 0) _c.setRGB(3, 3, 3);
        else if (this.st[i] === 1 && Math.floor(t * 16) % 2 === 0) _c.setRGB(3, 2.6, 0.4); // 돌진 예고
        else _c.set(tints[ty]);
        mesh.setColorAt(slot, _c);
      }
      for (let ty = 0; ty < 4; ty++) {
        meshes[ty].count = counters[ty];
        meshes[ty].instanceMatrix.needsUpdate = true;
        meshes[ty].instanceColor.needsUpdate = true;
      }
    } else {
      for (let k = 0; k < this.count; k++) {
        const i = this.ids[k];
        const ty = this.type[i];
        this._compose(i, ty, t);
        const o = this.objs[i];
        _m.decompose(o.position, o.quaternion, o.scale);
        o.material.color.set(this.flash[i] > 0 ? 0xffffff : tints[ty]);
      }
    }
  }

  _compose(i, ty, t) {
    const def = ENEMIES[TYPES[ty]];
    const ph = this.phase[i];
    let sc = def.scale;
    const y = ty === 1 ? 0.7 + Math.sin(t * 6 + ph) * 0.18 : ty === 3 ? 1.1 + Math.sin(t * 3 + ph) * 0.2 : Math.abs(Math.sin(t * 9 + ph)) * 0.12;
    if (this.flash[i] > 0) sc *= 1.12;
    _p.set(this.x[i], y, this.z[i]);
    _q.setFromAxisAngle(UP, this.facing[i]);
    _s.set(sc, sc * (1 + Math.sin(t * 9 + ph) * 0.04), sc);
    _m.compose(_p, _q, _s);
  }

  drawCalls() {
    return this.optimized ? 4 : this.count;
  }
}
