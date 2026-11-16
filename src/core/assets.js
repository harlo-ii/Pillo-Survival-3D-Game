// 에셋 로더 (WBS 4.3) — Kenney CC0 모델을 불러와 인스턴싱용 단일 지오메트리로 굽는다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BASE = import.meta.env.BASE_URL + 'assets/';

// 아티팩트 빌드(--mode artifact)에서는 에셋을 base64로 번들에 포함한다 (tools/embed-assets.mjs)
let EMBED = null;
const embedded = import.meta.glob('../embedded-assets.js');
async function ensureEmbed() {
  if (EMBED || import.meta.env.MODE !== 'artifact') return;
  const loader = embedded['../embedded-assets.js'];
  if (loader) EMBED = (await loader()).default;
}

function b64ToBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** 에셋 경로(assets/ 기준) → ArrayBuffer */
export async function assetBuffer(rel) {
  await ensureEmbed();
  if (EMBED?.[rel]) return b64ToBuffer(EMBED[rel]);
  const res = await fetch(BASE + rel);
  if (!res.ok) throw new Error(`${rel} (${res.status})`);
  return res.arrayBuffer();
}

/** 이미지용 URL (임베드 모드면 data URI) */
async function assetUrl(rel) {
  await ensureEmbed();
  if (EMBED?.[rel]) return `data:image/png;base64,${EMBED[rel]}`;
  return BASE + rel;
}

const MODELS = {
  soldier: 'models/arena/character-soldier.glb',
  robot: 'models/robot/RobotExpressive.glb',
  grunt: 'models/platformer/character.glb',
  bat: 'models/fps/enemy-flying.glb',
  column: 'models/arena/column.glb',
  columnDamaged: 'models/arena/column-damaged.glb',
  statue: 'models/arena/statue.glb',
  tree: 'models/arena/tree.glb',
};

const SPRITES = {
  particle: 'sprites/particle.png',
  shadow: 'sprites/blob_shadow.png',
};


/**
 * GLTF 씬을 하나의 BufferGeometry로 굽는다.
 * - 노드 변환을 정점에 적용하고, 재질 색상은 정점 색으로 옮긴다.
 * - 결과를 바닥(y=0)에 붙이고 키를 1로 정규화한다.
 */
function bake(scene) {
  scene.updateMatrixWorld(true);
  const parts = [];
  let map = null;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    let g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    const colors = new Float32Array(n * 3);
    const groups = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
    for (const gr of groups) {
      const m = mats[gr.materialIndex] || mats[0];
      if (m.map && !map) map = m.map;
      const c = m.color || new THREE.Color(1, 1, 1);
      for (let i = gr.start; i < gr.start + gr.count; i++) {
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      // 텍스처가 없는 재질은 컬러맵의 흰색 영역을 쓰도록 UV를 고정
      if (!m.map) for (let i = gr.start; i < gr.start + gr.count; i++) g.attributes.uv.setXY(i, 0.99, 0.01);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    g.clearGroups();
    parts.push(g);
  });
  const merged = mergeGeometries(parts, false);
  merged.computeBoundingBox();
  const bb = merged.boundingBox;
  const h = bb.max.y - bb.min.y || 1;
  const cx = (bb.max.x + bb.min.x) / 2;
  const cz = (bb.max.z + bb.min.z) / 2;
  merged.translate(-cx, -bb.min.y, -cz);
  merged.scale(1 / h, 1 / h, 1 / h);
  merged.computeBoundingSphere();
  if (map) map.colorSpace = THREE.SRGBColorSpace;
  return { geometry: merged, map };
}

export async function loadAssets(onProgress) {
  const gltfLoader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  const total = Object.keys(MODELS).length + Object.keys(SPRITES).length;
  let done = 0;
  const tick = () => onProgress?.(++done / total);

  const gltfs = {};
  const sprites = {};
  await Promise.all([
    ...Object.entries(MODELS).map(async ([k, p]) => {
      // 외부 텍스처(Textures/colormap.png)를 찾을 수 있도록 GLB 폴더를 리소스 경로로 지정
      const dir = BASE + p.slice(0, p.lastIndexOf('/') + 1);
      gltfs[k] = await gltfLoader.parseAsync(await assetBuffer(p), dir);
      tick();
    }),
    ...Object.entries(SPRITES).map(async ([k, p]) => {
      const t = await texLoader.loadAsync(await assetUrl(p));
      t.colorSpace = THREE.SRGBColorSpace;
      sprites[k] = t;
      tick();
    }),
  ]);

  const baked = {};
  for (const k of ['grunt', 'bat', 'column', 'columnDamaged', 'statue', 'tree']) baked[k] = bake(gltfs[k].scene);

  return { gltfs, baked, sprites };
}
