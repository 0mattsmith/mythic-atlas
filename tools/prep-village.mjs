// Packs selected modules of the Quaternius Medieval Village MegaKit (CC0) into assets/3d/village.glb. Usage: node tools/prep-village.mjs <Module> <Module> ...
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, quantize, weld, mergeDocuments, unpartition, textureCompress, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs'; import path from 'path';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const ROOT = process.env.MK || "/tmp/qdl/mk/glTF/";
const all = {}; (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.endsWith('.gltf')) all[f.slice(0, -5)] = p; } })(ROOT);
const want = process.argv.slice(2);
const out = new Document(); out.createBuffer();
for (const name of want) {
  if (!all[name]) { console.log('missing', name); continue; }
  const d = await io.read(all[name]);
  const scene = d.getRoot().getDefaultScene() || d.getRoot().listScenes()[0];
  // Quaternius Medieval Village MegaKit (CC0). wrap scene roots in a group node named after the asset
  const g = d.createNode(name); for (const n of scene.listChildren()) { scene.removeChild(n); g.addChild(n); } scene.addChild(g);
  mergeDocuments(out, d);
}
const scenes = out.getRoot().listScenes(); const main = scenes[0];
for (const s of scenes.slice(1)) { for (const n of s.listChildren()) { s.removeChild(n); main.addChild(n); } s.dispose(); }
out.getRoot().setDefaultScene(main);
// drop roughness / ORM maps (the explore renderer uses Lambert: colour + normal only)
for (const m of out.getRoot().listMaterials()) { m.setMetallicRoughnessTexture(null); m.setOcclusionTexture(null); m.setEmissiveTexture(null); }
await MeshoptSimplifier.ready;
// roofs and stone corners are very detailed: simplify for a whole town of them (keeps the silhouette)
await out.transform(unpartition(), dedup(), prune(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.25, error: 0.008 }), textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [512, 512], quality: 80 }), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 14 }));
const OUT = process.env.OUT || '/tmp/assets/village.glb'; await io.write(OUT, out);
console.log('village', fs.statSync(OUT).size, main.listChildren().map(n => n.getName()).join(','));
