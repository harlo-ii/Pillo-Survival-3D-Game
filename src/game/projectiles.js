// 투사체 (F-02) — 오브젝트 풀 + InstancedMesh.
// 빠른 투사체가 적을 건너뛰지 않도록 이전 위치→현재 위치 선분과 원의 거리로 판정한다.
import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Projectiles {
  constructor(scene, cap, color, size, stretch = 2.2) {
    this.cap = cap;
    this.x = new Float32Array(cap);
    this.z = new Float32Array(cap);
    this.dx = new Float32Array(cap);
    this.dz = new Float32Array(cap);
    this.speed = new Float32Array(cap);
    this.damage = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.pierce = new Int8Array(cap);
    this.alive = new Uint8Array(cap);
    this.hits = Array.from({ length: cap }, () => []); // 관통 시 같은 적 중복 타격 방지
    this.free = [];
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
    this.size = size;
    this.stretch = stretch;
    this.mat = new THREE.MeshBasicMaterial({ color });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6), this.mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  setColor(c) {
    this.mat.color.set(c);
  }

  reset() {
    this.alive.fill(0);
    this.free.length = 0;
    for (let i = this.cap - 1; i >= 0; i--) this.free.push(i);
    this.mesh.count = 0;
  }

  fire(x, z, dx, dz, speed, damage, life, pierce = 0) {
    if (!this.free.length) return;
    const i = this.free.pop();
    this.x[i] = x; this.z[i] = z;
    this.dx[i] = dx; this.dz[i] = dz;
    this.speed[i] = speed;
    this.damage[i] = damage;
    this.life[i] = life;
    this.pierce[i] = pierce;
    this.hits[i].length = 0;
    this.alive[i] = 1;
  }

  remove(i) {
    if (!this.alive[i]) return;
    this.alive[i] = 0;
    this.free.push(i);
  }

  /**
   * hitTest(x0,z0,x1,z1,i) → 맞으면 대상 id, 아니면 -1
   * world.blocked로 장애물에 막히면 소멸
   */
  update(dt, world, hitTest) {
    for (let i = 0; i < this.cap; i++) {
      if (!this.alive[i]) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.remove(i); continue; }
      const x0 = this.x[i], z0 = this.z[i];
      const x1 = x0 + this.dx[i] * this.speed[i] * dt;
      const z1 = z0 + this.dz[i] * this.speed[i] * dt;
      this.x[i] = x1; this.z[i] = z1;
      if (world.blocked(x1, z1, 0.1)) { this.remove(i); continue; }
      const hit = hitTest(x0, z0, x1, z1, i);
      if (hit !== -1) {
        if (this.pierce[i] > 0) {
          this.pierce[i]--;
          this.hits[i].push(hit);
        } else {
          this.remove(i);
        }
      }
    }
  }

  render() {
    let n = 0;
    for (let i = 0; i < this.cap; i++) {
      if (!this.alive[i]) continue;
      _p.set(this.x[i], 0.9, this.z[i]);
      _q.setFromAxisAngle(UP, Math.atan2(this.dx[i], this.dz[i]));
      _s.set(this.size, this.size, this.size * this.stretch);
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(n++, _m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  activeCount() {
    return this.cap - this.free.length;
  }
}

/** 선분 (x0,z0)-(x1,z1)과 점(cx,cz) 사이 최소 거리² */
export function segDist2(x0, z0, x1, z1, cx, cz) {
  const vx = x1 - x0, vz = z1 - z0;
  const wx = cx - x0, wz = cz - z0;
  const l2 = vx * vx + vz * vz;
  let t = l2 > 0 ? (wx * vx + wz * vz) / l2 : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const px = x0 + vx * t - cx;
  const pz = z0 + vz * t - cz;
  return px * px + pz * pz;
}
