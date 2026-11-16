// 아이템 수집 (F-06) — 경험치 젬 3단계, 회복, 자석
import * as THREE from 'three';

export const KIND = { GEM1: 0, GEM2: 1, GEM3: 2, HEAL: 3, MAGNET: 4 };
const GEM_VALUE = [1, 4, 12];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

function heartGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(-0.55, -0.05, -0.6, 0.45, -0.25, 0.5);
  s.bezierCurveTo(-0.1, 0.52, 0, 0.4, 0, 0.3);
  s.bezierCurveTo(0, 0.4, 0.1, 0.52, 0.25, 0.5);
  s.bezierCurveTo(0.6, 0.45, 0.55, -0.05, 0, -0.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
  g.center();
  return g;
}

function magnetGeometry() {
  const arc = new THREE.TorusGeometry(0.35, 0.13, 8, 16, Math.PI);
  arc.rotateZ(Math.PI);
  return arc;
}

export class Pickups {
  constructor(scene, palette, cap = 700) {
    this.cap = cap;
    this.x = new Float32Array(cap);
    this.z = new Float32Array(cap);
    this.kind = new Uint8Array(cap);
    this.value = new Float32Array(cap);
    this.alive = new Uint8Array(cap);
    this.pull = new Uint8Array(cap);
    this.vel = new Float32Array(cap);
    this.free = [];
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
    this.palette = palette;

    this.gems = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshLambertMaterial({ emissive: 0x222222 }),
      cap,
    );
    this.gems.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.hearts = new THREE.InstancedMesh(heartGeometry(), new THREE.MeshLambertMaterial({ color: palette.heal, emissive: 0x330000 }), 64);
    this.magnets = new THREE.InstancedMesh(magnetGeometry(), new THREE.MeshLambertMaterial({ color: palette.magnet, emissive: 0x220022 }), 32);
    for (const m of [this.gems, this.hearts, this.magnets]) {
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
    }
  }

  setPalette(p) {
    this.palette = p;
    this.hearts.material.color.set(p.heal);
    this.magnets.material.color.set(p.magnet);
  }

  reset() {
    this.alive.fill(0);
    this.free.length = 0;
    for (let i = this.cap - 1; i >= 0; i--) this.free.push(i);
  }

  dropGem(x, z, xp) {
    const kind = xp >= 12 ? KIND.GEM3 : xp >= 4 ? KIND.GEM2 : KIND.GEM1;
    if (!this.free.length) {
      // 풀이 가득 차면 아무 젬에 경험치를 합친다 (손실 없음)
      for (let i = 0; i < this.cap; i++) if (this.alive[i] && this.kind[i] <= KIND.GEM3) { this.value[i] += xp; return; }
      return;
    }
    this._add(x, z, kind, xp);
  }

  drop(x, z, kind) {
    if (!this.free.length) return;
    this._add(x, z, kind, 0);
  }

  _add(x, z, kind, value) {
    const i = this.free.pop();
    this.x[i] = x + (Math.random() - 0.5) * 0.4;
    this.z[i] = z + (Math.random() - 0.5) * 0.4;
    this.kind[i] = kind;
    this.value[i] = value || GEM_VALUE[kind] || 0;
    this.pull[i] = 0;
    this.vel[i] = 0;
    this.alive[i] = 1;
  }

  magnetAll() {
    for (let i = 0; i < this.cap; i++) if (this.alive[i] && this.kind[i] <= KIND.GEM3) this.pull[i] = 1;
  }

  /** onCollect(kind, value) */
  update(dt, player, onCollect) {
    const px = player.pos.x, pz = player.pos.z;
    const range2 = player.pickupRange * player.pickupRange;
    for (let i = 0; i < this.cap; i++) {
      if (!this.alive[i]) continue;
      const dx = px - this.x[i], dz = pz - this.z[i];
      const d2 = dx * dx + dz * dz;
      if (!this.pull[i] && d2 < range2) this.pull[i] = 1; // 획득 범위 안이면 끌려온다
      if (this.pull[i]) {
        this.vel[i] = Math.min(28, this.vel[i] + dt * 40);
        const d = Math.sqrt(d2) || 1;
        const step = Math.min(d, this.vel[i] * dt);
        this.x[i] += (dx / d) * step;
        this.z[i] += (dz / d) * step;
      }
      if (d2 < 0.55) {
        this.alive[i] = 0;
        this.free.push(i);
        onCollect(this.kind[i], this.value[i]);
      }
    }
  }

  render(t) {
    const p = this.palette;
    const gemColors = [p.gem1, p.gem2, p.gem3];
    let g = 0, h = 0, mg = 0;
    for (let i = 0; i < this.cap; i++) {
      if (!this.alive[i]) continue;
      const k = this.kind[i];
      const bob = 0.45 + Math.sin(t * 3 + i) * 0.1;
      _p.set(this.x[i], bob, this.z[i]);
      _q.setFromAxisAngle(UP, t * 2 + i);
      if (k <= KIND.GEM3) {
        const sc = k === 0 ? 1 : k === 1 ? 1.3 : 1.7;
        _s.set(sc, sc * 1.4, sc);
        _m.compose(_p, _q, _s);
        this.gems.setMatrixAt(g, _m);
        _c.set(gemColors[k]);
        this.gems.setColorAt(g++, _c);
      } else if (k === KIND.HEAL && h < 64) {
        _s.setScalar(0.9);
        _m.compose(_p.setY(bob + 0.2), _q, _s);
        this.hearts.setMatrixAt(h++, _m);
      } else if (k === KIND.MAGNET && mg < 32) {
        _s.setScalar(1.3);
        _m.compose(_p.setY(bob + 0.3), _q, _s);
        this.magnets.setMatrixAt(mg++, _m);
      }
    }
    this.gems.count = g;
    this.hearts.count = h;
    this.magnets.count = mg;
    for (const m of [this.gems, this.hearts, this.magnets]) m.instanceMatrix.needsUpdate = true;
    this.gems.instanceColor.needsUpdate = true;
  }

  activeCount() {
    return this.cap - this.free.length;
  }
}
