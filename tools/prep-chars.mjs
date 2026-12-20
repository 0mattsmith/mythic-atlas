import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, quantize, resample, weld } from '@gltf-transform/functions';
import fs from 'fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const SRC = '/tmp/dl/kk/adv/addons/kaykit_character_pack_adventures/Characters/gltf/';
const OUT = '/tmp/assets/'; fs.mkdirSync(OUT, { recursive: true });
const KEEP = ['Idle','Walking_A','Walking_Backwards','Running_A','Jump_Start','Jump_Idle','Jump_Land','1H_Melee_Attack_Chop','1H_Melee_Attack_Slice_Horizontal','2H_Melee_Attack_Slice','2H_Melee_Attack_Spin','Spellcast_Shoot','Spellcast_Raise','1H_Ranged_Shoot','Dodge_Forward','Interact','Cheer','Sit_Floor_Idle','Unarmed_Idle','PickUp','Hit_A','Block','Walking_C','Running_B','Throw','Dualwield_Melee_Attack_Chop'];
for (const name of ['Knight','Barbarian','Mage','Rogue','Rogue_Hooded']) {
  const doc = await io.read(SRC + name + '.glb');
  for (const a of doc.getRoot().listAnimations()) { for (const sm of a.listSamplers()) { sm.getInput()?.dispose(); sm.getOutput()?.dispose(); } a.dispose(); }
  for (const ac of doc.getRoot().listAccessors()) if (ac.listParents().filter(p => p.propertyType !== 'Root').length === 0) ac.dispose();
  await doc.transform(prune(), dedup(), weld(), quantize({ quantizeTexcoord: 12, quantizePosition: 14, quantizeNormal: 8 }));
  await io.write(OUT + name + '.glb', doc);
  console.log(name, fs.statSync(OUT + name + '.glb').size);
}
const doc = await io.read(SRC + 'Knight.glb');
for (const a of doc.getRoot().listAnimations()) if (!KEEP.includes(a.getName())) { for (const sm of a.listSamplers()) sm.dispose(); for (const c of a.listChannels()) c.dispose(); a.dispose(); }
for (const m of doc.getRoot().listMeshes()) m.dispose();
for (const n of doc.getRoot().listNodes()) { n.setSkin(null); }
for (const s of doc.getRoot().listSkins()) s.dispose();
for (const t of doc.getRoot().listTextures()) t.dispose();
for (const ac of doc.getRoot().listAccessors()) if (ac.listParents().filter(p => p.propertyType !== 'Root').length === 0) ac.dispose();
for (let k=0;k<3;k++) for (const ac of doc.getRoot().listAccessors()) if (ac.listParents().filter(p => p.propertyType !== 'Root').length === 0) ac.dispose();
await doc.transform(resample({ tolerance: 2e-4 }), prune({ keepLeaves: true }), dedup(), quantize({ quantizeWeight: 8 }));
await io.write(OUT + 'anims.glb', doc);
console.log('anims', fs.statSync(OUT + 'anims.glb').size, doc.getRoot().listAnimations().length);
