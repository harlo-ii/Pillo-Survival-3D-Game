// 무기 3종 (F-02 자동 공격, F-09 무기 추가)
import * as THREE from 'three';
import { WEAPONS } from '../config/balance.js';

export class Weapons {
  constructor(game) {
    this.game = game;
    const scene = game.scene;
    // 회전 오브 시각화
    this.orbMat = new THREE.MeshBasicMaterial({ color: game.palette.orb });
    this.orbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 14, 10), this.orbMat, 8);
    this.orbMesh.count = 0;
    this.orbMesh.frustumCulled = false;
    scene.add(this.orbMesh);
    // 범위 폭발 링 (풀 4개)
    this.rings = [];
    for (let k = 0; k < 4; k++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.85, 1, 48),
        new THREE.MeshBasicMaterial({ color: game.palette.nova, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.1;
      ring.visible = false;
      ring.userData = { t: 0, max: 1 };
      scene.add(ring);
      this.rings.push(ring);
    }
    this._m = new THREE.Matrix4();
    this.reset();
  }

  setPalette(p) {
    this.orbMat.color.set(p.orb);
    for (const r of this.rings) r.material.color.set(p.nova);
  }

  reset() {
    this.owned = { bolt: 1 }; // 무기 id → 레벨(1~3)
    this.cd = { bolt: 0, nova: 1 };
    this.orbAngle = 0;
    this.bossOrbCd = 0;
    this.orbPositions = [];
    for (const r of this.rings) r.visible = false;
  }

  level(id) {
    return this.owned[id] || 0;
  }

  stats(id) {
    return WEAPONS[id].levels[this.owned[id] - 1];
  }

  update(dt) {
    const g = this.game;
    const p = g.player;
    const mods = g.mods;
    if (p.dead) return;

    // 1) 에너지 볼트
    if (this.owned.bolt) {
      const s = this.stats('bolt');
      this.cd.bolt -= dt;
      if (this.cd.bolt <= 0) {
        const target = g.nearestTarget(p.pos.x, p.pos.z, s.range);
        if (target) {
          // 사거리 안 적이 없으면 발사하지 않는다 (F-02)
          const base = Math.atan2(target.x - p.pos.x, target.z - p.pos.z);
          for (let k = 0; k < s.count; k++) {
            const a = base + (k - (s.count - 1) / 2) * 0.14;
            g.bolts.fire(p.pos.x, p.pos.z, Math.sin(a), Math.cos(a), s.speed, s.damage * mods.damage, s.range / s.speed + 0.15, s.pierce);
          }
          p.facing = base;
          this.cd.bolt = s.cooldown * mods.cooldown;
          g.audio.play('shoot', { volume: 0.35 });
        } else {
          this.cd.bolt = 0.05;
        }
      }
    }

    // 2) 회전 오브
    this.orbPositions.length = 0;
    if (this.owned.orb) {
      const s = this.stats('orb');
      this.orbAngle += dt * s.speed;
      if (this.bossOrbCd > 0) this.bossOrbCd -= dt;
      for (let k = 0; k < s.count; k++) {
        const a = this.orbAngle + (k / s.count) * Math.PI * 2;
        const ox = p.pos.x + Math.sin(a) * s.radius;
        const oz = p.pos.z + Math.cos(a) * s.radius;
        this.orbPositions.push(ox, oz);
        g.enemies.forEachNear(ox, oz, 1.2, (i) => {
          const e = g.enemies;
          if (e.orbHit[i] > 0) return false;
          const rr = 0.35 + e.r[i];
          if ((e.x[i] - ox) ** 2 + (e.z[i] - oz) ** 2 < rr * rr) {
            e.orbHit[i] = s.hitCd;
            const dx = e.x[i] - p.pos.x, dz = e.z[i] - p.pos.z;
            const d = Math.hypot(dx, dz) || 1;
            g.hitEnemy(i, s.damage * mods.damage, 'orb', (dx / d) * 3, (dz / d) * 3);
          }
          return false;
        });
        if (g.boss.active && this.bossOrbCd <= 0 && g.boss.overlaps(ox, oz, 0.35)) {
          this.bossOrbCd = s.hitCd;
          g.hitBoss(s.damage * mods.damage, 'orb');
        }
      }
    }

    // 3) 범위 폭발
    if (this.owned.nova) {
      const s = this.stats('nova');
      this.cd.nova -= dt;
      if (this.cd.nova <= 0) {
        this.cd.nova = s.cooldown * mods.cooldown;
        const r = s.radius;
        let hitAny = false;
        g.enemies.forEachNear(p.pos.x, p.pos.z, r + 1, (i) => {
          const e = g.enemies;
          const dx = e.x[i] - p.pos.x, dz = e.z[i] - p.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < r + e.r[i]) {
            const n = d || 1;
            g.hitEnemy(i, s.damage * mods.damage, 'nova', (dx / n) * s.knock, (dz / n) * s.knock);
            hitAny = true;
          }
          return false;
        });
        if (g.boss.active && g.boss.overlaps(p.pos.x, p.pos.z, r)) g.hitBoss(s.damage * mods.damage, 'nova');
        this._ring(p.pos.x, p.pos.z, r);
        g.audio.play('boom', { volume: hitAny ? 0.6 : 0.35 });
        g.shake(0.15);
      }
    }

    for (const ring of this.rings) {
      if (!ring.visible) continue;
      ring.userData.t += dt;
      const k = ring.userData.t / 0.35;
      if (k >= 1) { ring.visible = false; continue; }
      ring.scale.setScalar(ring.userData.max * (0.2 + 0.8 * k));
      ring.material.opacity = 1 - k;
      ring.position.x = p.pos.x;
      ring.position.z = p.pos.z;
    }
  }

  _ring(x, z, r) {
    const ring = this.rings.find((o) => !o.visible) || this.rings[0];
    ring.visible = true;
    ring.userData.t = 0;
    ring.userData.max = r;
    ring.position.set(x, 0.1, z);
  }

  render(t) {
    let n = 0;
    for (let k = 0; k < this.orbPositions.length; k += 2) {
      this._m.makeTranslation(this.orbPositions[k], 0.9 + Math.sin(t * 6 + k) * 0.1, this.orbPositions[k + 1]);
      this.orbMesh.setMatrixAt(n++, this._m);
    }
    this.orbMesh.count = n;
    this.orbMesh.instanceMatrix.needsUpdate = true;
  }
}
