import { NodeIO } from '@gltf-transform/core';
import fs from 'fs';
const io = new NodeIO();
for (const f of fs.readdirSync('public/assets/models',{recursive:true}).filter(f=>f.endsWith('.glb'))) {
  const doc = await io.read('public/assets/models/'+f).catch(e=>{console.log(f,'ERR',e.message);return null});
  if(!doc) continue;
  const r = doc.getRoot();
  const imgs = r.listTextures().map(t=>t.getURI()||('embedded '+t.getMimeType()));
  const anims = r.listAnimations().map(a=>a.getName());
  let min=[1e9,1e9,1e9],max=[-1e9,-1e9,-1e9],tris=0;
  for (const m of r.listMeshes()) for (const p of m.listPrimitives()) { const pos=p.getAttribute('POSITION'); const mn=pos.getMin([]),mx=pos.getMax([]); for(let i=0;i<3;i++){min[i]=Math.min(min[i],mn[i]);max[i]=Math.max(max[i],mx[i]);} tris+=(p.getIndices()?p.getIndices().getCount():pos.getCount())/3;}
  console.log(f, 'tex:',imgs.join(','),'anims:',anims.join(','),'meshes:',r.listMeshes().length,'tris:',tris,'size:',max.map((v,i)=>(v-min[i]).toFixed(2)).join('x'), 'skins:', r.listSkins().length);
}
