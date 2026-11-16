// 맵: 바닥, 조명, 장애물(F-07), 위험 지대(F-07)
import * as THREE from 'three';
import { WORLD } from '../config/balance.js';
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

    this._buildObstacles(assets);
    this._buildHazards(palette);
  }

  _buildObstacles(assets) {
    const rnd = mulberry32(20261026);
    const per = {};
    let tries = 0;
    while (this.obstacles.length < WORLD.obstacleCount && tries++ < 4000) {
      const t = OBSTACLE_TYPES[Math.floor(rnd() * OBSTACLE_TYPES.length)];
      const x = (rnd() * 2 - 1) * (WORLD.half - 4);
      const z = (rnd() * 2 - 1) * (WORLD.half - 4);
      if (Math.hypot(x, z) < 8) continue; // 시작 지점은 비워둔다
      if (this.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + t.r + 3.5)) continue;
      const o = { x, z, r: t.r, type: t.key, rot: rnd() * Math.PI * 2, height: t.height };
      this.grid.insert(this.obstacles.length, x, z, t.r + 1.5);
      this.obstacles.push(o);
      (per[t.key] ||= []).push(o);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (const t of OBSTACLE_TYPES) {
      const list = per[t.key] || [];
      if (!list.length) continue;
      const { geometry, map } = assets.baked[t.key];
      const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true });
      const mesh = new THREE.InstancedMesh(geometry, mat, list.length);
      list.forEach((o, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.rot);
        m.compose(new THREE.Vector3(o.x, 0, o.z), q, new THREE.Vector3(t.height, t.height, t.height));
        mesh.setMatrixAt(i, m);
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  _buildHazards(palette) {
    const rnd = mulberry32(1122);
    this.hazardTex = hazardTexture();
    this.hazardMat = new THREE.MeshBasicMaterial({
      color: palette.hazard, map: this.hazardTex, transparent: true, opacity: 0.55, depthWrite: false,
    });
    const ringMat = new THREE.MeshBasicMaterial({ color: palette.hazard, transparent: true, opacity: 0.9 });
    this.hazardRingMat = ringMat;
    let tries = 0;
    while (this.hazards.length < WORLD.hazardCount && tries++ < 2000) {
      const r = 2.6 + rnd() * 1.8;
      const x = (rnd() * 2 - 1) * (WORLD.half - 8);
      const z = (rnd() * 2 - 1) * (WORLD.half - 8);
      if (Math.hypot(x, z) < 12) continue;
      if (this.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 1)) continue;
      if (this.hazards.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 6)) continue;
      this.hazards.push({ x, z, r });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40), this.hazardMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(x, 0.03, z);
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.12, r, 48), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.04, z);
      this.group.add(disc, ring);
    }
  }

  setPalette(palette) {
    this.hazardMat.color.set(palette.hazard);
    this.hazardRingMat.color.set(palette.hazard);
  }

  update(dt, t) {
    this.hazardTex.offset.x = (t * 0.25) % 1;
    this.hazardMat.opacity = 0.45 + Math.sin(t * 4) * 0.12;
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
