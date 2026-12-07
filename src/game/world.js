// 맵: 바닥, 조명, 장애물(F-07), 위험 지대(F-07), 라운드별 배치와 보스 제단(검토 의견 4)
import * as THREE from 'three';
import { WORLD, roundConfig } from '../config/balance.js';
import { StaticGrid } from './grid.js';

export function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function groundTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#5d6b4a';
  g.fillRect(0, 0, 256, 256);
  const rnd = mulberry32(7);
  for (let i = 0; i < 1400; i++) {
    const v = 70 + rnd() * 40;
    g.fillStyle = `rgba(${v + 10},${v + 30},${v - 10},${0.25 + rnd() * 0.3})`;
    g.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 3, 2 + rnd() * 3);
  }
  g.strokeStyle = 'rgba(0,0,0,0.12)';
  g.lineWidth = 2;
  g.strokeRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(WORLD.half / 4, WORLD.half / 4);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function hazardTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(0,0,0,0.45)';
  for (let i = -128; i < 256; i += 24) {
    g.beginPath();
    g.moveTo(i, 0); g.lineTo(i + 12, 0); g.lineTo(i + 12 + 128, 128); g.lineTo(i + 128, 128);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const OBSTACLE_TYPES = [
  { key: 'column', height: 3.2, r: 0.95 },
  { key: 'columnDamaged', height: 2.2, r: 0.95 },
  { key: 'statue', height: 3.6, r: 1.1 },
  { key: 'tree', height: 4.6, r: 0.9 },
];

export class World {
  constructor(scene, assets, palette) {
    this.scene = scene;
    this.obstacles = []; // {x,z,r}
    this.hazards = [];   // {x,z,r}
    this.grid = new StaticGrid(WORLD.half, 4);
    this.group = new THREE.Group();
    scene.add(this.group);

    // 조명
    const hemi = new THREE.HemisphereLight(0xdfe9ff, 0x3a3326, 1.6);
    this.group.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
    sun.position.set(18, 30, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const s = 26;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 80 });
    sun.shadow.bias = -0.0008;
    this.sun = sun;
    this.group.add(sun, sun.target);

    // 바닥 + 맵 바깥
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD.half * 2, WORLD.half * 2),
      new THREE.MeshLambertMaterial({ map: groundTexture() }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);
    const outside = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD.half * 6, WORLD.half * 6),
      new THREE.MeshBasicMaterial({ color: 0x1b1f17 }),
    );
    outside.rotation.x = -Math.PI / 2;
    outside.position.y = -0.6; // 바닥과 깊이 충돌(z-fighting) 방지
    this.group.add(outside);

    // 경계 펜스 (낮은 벽)
    const wallMat = new THREE.MeshLambertMaterial({ color: 0x8a8070 });
    const h = WORLD.half;
    for (const [x, z, w, d] of [[0, -h - 0.5, h * 2 + 2, 1], [0, h + 0.5, h * 2 + 2, 1], [-h - 0.5, 0, 1, h * 2], [h + 0.5, 0, 1, h * 2]]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, d), wallMat);
      wall.position.set(x, 0.6, z);
      wall.castShadow = true;
      this.group.add(wall);
    }

    this.assets = assets;
    this.hazardTex = hazardTexture();
    this.hazardMat = new THREE.MeshBasicMaterial({
      color: palette.hazard, map: this.hazardTex, transparent: true, opacity: 0.55, depthWrite: false,
    });
    this.hazardRingMat = new THREE.MeshBasicMaterial({ color: palette.hazard, transparent: true, opacity: 0.9 });
    this.layoutGroup = new THREE.Group();
    this.group.add(this.layoutGroup);
    this._buildAltar(palette);
    this.layout(1);
  }

  /**
   * 라운드 배치: 시작점과 보스 제단을 맵 반대편에 두고, 장애물·위험 지대·경로 차단벽을 새로 깐다.
   * 같은 라운드 번호 + 판 번호(seed)면 같은 맵이 나온다.
   */
  layout(round, seed = 1) {
    const cfg = roundConfig(round);
    const rnd = mulberry32(round * 7919 + seed * 104729);
    // 기존 배치 정리
    for (const o of [...this.layoutGroup.children]) {
      this.layoutGroup.remove(o);
      if (o.isInstancedMesh) o.dispose();
      else o.geometry?.dispose();
    }
    this.obstacles = [];
    this.hazards = [];
    this.grid = new StaticGrid(WORLD.half, 4);

    // 시작점 ↔ 제단: 맵 중심을 지나는 직선의 양 끝
    const ang = rnd() * Math.PI * 2;
    const half = cfg.travel / 2;
    this.start = { x: Math.cos(ang) * half, z: Math.sin(ang) * half };
    this.goal = { x: -this.start.x, z: -this.start.z };
    const dir = { x: (this.goal.x - this.start.x) / cfg.travel, z: (this.goal.z - this.start.z) / cfg.travel };
    const nrm = { x: -dir.z, z: dir.x };
    const clearOf = (x, z, pad) =>
      Math.hypot(x - this.start.x, z - this.start.z) > 7 + pad && Math.hypot(x - this.goal.x, z - this.goal.z) > 9 + pad;

    const place = (t, x, z, rot) => {
      const o = { x, z, r: t.r, type: t.key, rot, height: t.height };
      this.grid.insert(this.obstacles.length, x, z, t.r + 1.5);
      this.obstacles.push(o);
    };

    // 1) 경로 차단벽: 경로를 가로지르는 기둥 줄, 틈 하나로만 통과 (2라운드부터)
    for (let b = 0; b < cfg.barriers; b++) {
      const along = cfg.travel * ((b + 1) / (cfg.barriers + 1)) - half;
      const cx = dir.x * along, cz = dir.z * along;
      const gap = (rnd() * 2 - 1) * 6;
      for (let s = -16; s <= 16; s += 2.2) {
        if (Math.abs(s - gap) < 3.2) continue; // 통과용 틈 (폭 약 5)
        const x = cx + nrm.x * s, z = cz + nrm.z * s;
        if (Math.abs(x) > WORLD.half - 3 || Math.abs(z) > WORLD.half - 3) continue;
        place(OBSTACLE_TYPES[0], x, z, rnd() * Math.PI * 2);
      }
    }

    // 2) 흩어진 장애물
    let tries = 0;
    let scattered = 0;
    while (scattered < cfg.obstacles && tries++ < 5000) {
      const t = OBSTACLE_TYPES[Math.floor(rnd() * OBSTACLE_TYPES.length)];
      const x = (rnd() * 2 - 1) * (WORLD.half - 4);
      const z = (rnd() * 2 - 1) * (WORLD.half - 4);
      if (!clearOf(x, z, t.r)) continue;
      if (this.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + t.r + 3.2)) continue;
      place(t, x, z, rnd() * Math.PI * 2);
      scattered++;
    }

    // 장애물 메시 (종류별 InstancedMesh 1개)
    const per = {};
    for (const o of this.obstacles) (per[o.type] ||= []).push(o);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const UP = new THREE.Vector3(0, 1, 0);
    for (const t of OBSTACLE_TYPES) {
      const list = per[t.key] || [];
      if (!list.length) continue;
      const { geometry, map } = this.assets.baked[t.key];
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ map, vertexColors: true }), list.length);
      list.forEach((o, i) => {
        q.setFromAxisAngle(UP, o.rot);
        m.compose(new THREE.Vector3(o.x, 0, o.z), q, new THREE.Vector3(t.height, t.height, t.height));
        mesh.setMatrixAt(i, m);
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.layoutGroup.add(mesh);
    }

    // 3) 위험 지대: 절반은 경로 근처에 두어 피해 가는 판단을 요구
    tries = 0;
    while (this.hazards.length < cfg.hazards && tries++ < 3000) {
      const r = 2.4 + rnd() * 1.8;
      let x, z;
      if (this.hazards.length % 2 === 0) {
        const along = (rnd() * 0.7 + 0.15) * cfg.travel - half;
        const side = (rnd() * 2 - 1) * 6;
        x = dir.x * along + nrm.x * side;
        z = dir.z * along + nrm.z * side;
      } else {
        x = (rnd() * 2 - 1) * (WORLD.half - 8);
        z = (rnd() * 2 - 1) * (WORLD.half - 8);
      }
      if (!clearOf(x, z, r)) continue;
      if (this.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 1)) continue;
      if (this.hazards.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 4)) continue;
      this.hazards.push({ x, z, r });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40), this.hazardMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(x, 0.03, z);
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.12, r, 48), this.hazardRingMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.04, z);
      this.layoutGroup.add(disc, ring);
    }

    this.altar.position.set(this.goal.x, 0, this.goal.z);
    this.setAltarActive(true);
    return { start: this.start, goal: this.goal };
  }

  // 보스 제단: 멀리서도 보이는 빛기둥 + 바닥 링
  _buildAltar(palette) {
    this.altar = new THREE.Group();
    const gold = palette.objective ?? 0xffc94a;
    this.altarMat = new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    this.beamMat = new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.4, 4, 56), this.altarMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    const inner = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.6, 6), this.altarMat);
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.05;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, 40, 24, 1, true), this.beamMat);
    beam.position.y = 20;
    this.altarInner = inner;
    this.altarBeam = beam;
    this.altar.add(ring, inner, beam);
    this.group.add(this.altar);
  }

  setAltarActive(on) {
    this.altar.visible = on;
  }

  setPalette(palette) {
    this.hazardMat.color.set(palette.hazard);
    this.hazardRingMat.color.set(palette.hazard);
    this.altarMat.color.set(palette.objective);
    this.beamMat.color.set(palette.objective);
  }

  update(dt, t) {
    this.hazardTex.offset.x = (t * 0.25) % 1;
    this.hazardMat.opacity = 0.45 + Math.sin(t * 4) * 0.12;
    this.altarInner.rotation.z = t * 1.5;
    this.beamMat.opacity = 0.16 + Math.sin(t * 3) * 0.06;
  }

  /** 원(x,z,r)을 장애물·맵 경계 밖으로 밀어낸다. 반환: 보정 여부 */
  resolve(pos, r) {
    let hit = false;
    const list = this.grid.at(pos.x, pos.z);
    for (let k = 0; k < list.length; k++) {
      const o = this.obstacles[list[k]];
      const dx = pos.x - o.x;
      const dz = pos.z - o.z;
      const min = o.r + r;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 0.0001;
        pos.x = o.x + (dx / d) * min;
        pos.z = o.z + (dz / d) * min;
        hit = true;
      }
    }
    const lim = WORLD.half - r;
    if (pos.x < -lim) pos.x = -lim; else if (pos.x > lim) pos.x = lim;
    if (pos.z < -lim) pos.z = -lim; else if (pos.z > lim) pos.z = lim;
    return hit;
  }

  inHazard(x, z) {
    for (const h of this.hazards) if ((x - h.x) ** 2 + (z - h.z) ** 2 < h.r * h.r) return true;
    return false;
  }

  blocked(x, z, r) {
    const list = this.grid.at(x, z);
    for (let k = 0; k < list.length; k++) {
      const o = this.obstacles[list[k]];
      if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + r) ** 2) return true;
    }
    return Math.abs(x) > WORLD.half - r || Math.abs(z) > WORLD.half - r;
  }
}
