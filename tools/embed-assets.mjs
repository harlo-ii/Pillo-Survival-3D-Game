// 아티팩트(단일 페이지) 빌드용: public/assets의 모든 에셋을 base64로 묶어 src/embedded-assets.js 생성.
// GLB가 참조하는 외부 텍스처(Textures/colormap.png)는 GLB 안에 포함시킨다.
import { NodeIO } from '@gltf-transform/core';
import fs from 'fs';
import path from 'path';

const root = 'public/assets';
const io = new NodeIO();
const out = {};
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

for (const f of walk(root)) {
  const rel = path.relative(root, f).split(path.sep).join('/');
  if (rel.includes('/Textures/')) continue;
  let buf;
  if (f.endsWith('.glb')) {
    const doc = await io.read(f);
    for (const t of doc.getRoot().listTextures()) t.setURI('');
    buf = Buffer.from(await io.writeBinary(doc));
  } else {
    buf = fs.readFileSync(f);
  }
  out[rel] = buf.toString('base64');
}
fs.writeFileSync('src/embedded-assets.js', `// 자동 생성 파일 — 수정 금지 (tools/embed-assets.mjs)\nexport default ${JSON.stringify(out)};\n`);
console.log('embedded', Object.keys(out).length, 'files,', (fs.statSync('src/embedded-assets.js').size / 1024 / 1024).toFixed(2), 'MB');
