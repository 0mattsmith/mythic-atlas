import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, quantize, weld, mergeDocuments, unpartition, flatten, join } from '@gltf-transform/functions';
import fs from 'fs'; import path from 'path';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const ROOT = '/tmp/dl/kk/hex/addons/kaykit_medieval_hexagon_pack/Assets/gltf/';
const all = {}; (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.endsWith('.gltf')) all[f.slice(0, -5)] = p; } })(ROOT);
const want = process.argv.slice(2);
const out = new Document(); out.createBuffer();
for (const name of want) {
  if (!all[name]) { console.log('missing', name); continue; }
  const d = await io.read(all[name]);
  const scene = d.getRoot().getDefaultScene() || d.getRoot().listScenes()[0];
  // wrap scene roots in a group node named after the asset
  const g = d.createNode(name); for (const n of scene.listChildren()) { scene.removeChild(n); g.addChild(n); } scene.addChild(g);
  mergeDocuments(out, d);
}
const scenes = out.getRoot().listScenes(); const main = scenes[0];
for (const s of scenes.slice(1)) { for (const n of s.listChildren()) { s.removeChild(n); main.addChild(n); } s.dispose(); }
out.getRoot().setDefaultScene(main);
await out.transform(unpartition(), dedup(), prune(), weld(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }));
await io.write('/tmp/assets/kit.glb', out);
console.log('kit', fs.statSync('/tmp/assets/kit.glb').size, main.listChildren().map(n => n.getName()).join(','));
