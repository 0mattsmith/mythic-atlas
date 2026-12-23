#!/usr/bin/env python3
"""Packs the CC0 MakeHuman body, shape targets, rig, hair and skins into one offline file: figures-data.js
usage: build-data.py <mpfb2 data folder> <ara3d-data assets folder> <out.js>"""
import sys, os, json, gzip, zlib, base64, io, struct, glob
import numpy as np
from PIL import Image, ImageFilter
MP, ARA, OUT = sys.argv[1:4]
NV = 19158
blobs = []; pos = 0; man = {'arrays': {}, 'morphs': {}, 'proxies': {}, 'images': {}}
def put(a):
    """append an array, multi-byte values split into byte planes so they squeeze better"""
    global pos
    a = np.ascontiguousarray(a); b = a.tobytes(); w = a.dtype.itemsize
    if w > 1: b = np.frombuffer(b, np.uint8).reshape(-1, w).T.tobytes()
    blobs.append(b); r = [pos, len(a.reshape(-1)), a.dtype.str[1:]]; pos += len(b); return r
def arr(name, a): man['arrays'][name] = put(a)

# ---- base mesh
V, VT, F, FT, G, cubes = [], [], [], [], [], {}
grp = None
for l in open(f'{MP}/3dobjs/base.obj'):
    t = l.split()
    if not t: continue
    if t[0] == 'v': V.append([float(x) for x in t[1:4]])
    elif t[0] == 'vt': VT.append([float(x) for x in t[1:3]])
    elif t[0] == 'g': grp = t[1]
    elif t[0] == 'f':
        vi = [int(x.split('/')[0]) - 1 for x in t[1:]]
        if grp.startswith('joint'): cubes.setdefault(grp, set()).update(vi); continue
        ti = [int(x.split('/')[1]) - 1 for x in t[1:]]
        if len(vi) == 3: vi.append(vi[2]); ti.append(ti[2])
        F.append(vi); FT.append(ti); G.append(grp)
V = np.array(V); assert len(V) == NV
S = 0.002  # 0.2 mm steps
arr('base', np.round(V / S).astype('<i2')); arr('uv', np.round(np.array(VT) * 32767).astype('<i2'))
KEEP = ['body', 'helper-tights', 'helper-skirt', 'helper-l-eye', 'helper-r-eye', 'helper-l-eyelashes-1', 'helper-l-eyelashes-2', 'helper-r-eyelashes-1', 'helper-r-eyelashes-2', 'helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue']
man['groups'] = {}; fv, ft = [], []
for k in KEEP:
    ix = [i for i, g in enumerate(G) if g == k]; man['groups'][k] = [len(fv), len(ix)]
    fv += [F[i] for i in ix]; ft += [FT[i] for i in ix]
arr('faces', np.array(fv, '<u2')); arr('faceUV', np.array(ft, '<u2')); man['step'] = S

# ---- rig
rig = json.load(open(f'{MP}/rigs/standard/rig.game_engine.json')); rig = rig.get('bones', rig)
W = json.load(open(f'{MP}/rigs/standard/weights.game_engine.json'))['weights']
names = [];
def add(n):
    if n in names: return
    p = rig[n]['parent']
    if p: add(p)
    names.append(n)
for n in rig: add(n)
def cube(d):
    s = d.get('strategy'); 
    if s == 'CUBE': return sorted(cubes[d['cube_name']])
    if s == 'VERTEX': return [d['vertex_index']]
    if s == 'MEAN': return d['vertex_indices']
    raise SystemExit(d)
man['bones'] = [{'name': n, 'parent': rig[n]['parent'], 'head': cube(rig[n]['head']), 'tail': cube(rig[n]['tail'])} for n in names]
wt = np.zeros((NV, len(names)))
for b, l in W.items():
    for i, x in l: wt[int(i), names.index(b)] += x
top = np.argsort(-wt, axis=1)[:, :4]; tw = np.take_along_axis(wt, top, 1); tw = np.round(tw / tw.sum(1, keepdims=True) * 255)
arr('skinIndex', top.astype('u1')); arr('skinWeight', tw.astype('u1'))

# ---- shape targets
def target(p):
    d = np.zeros((NV, 3))
    with gzip.open(p, 'rt') as f:
        for l in f:
            if l.startswith('#') or not l.strip(): continue
            t = l.split(); d[int(t[0])] = [float(x) for x in t[1:4]]
    return d
def morph(name, d):
    q = np.round(d / S).astype('<i2'); ix = np.nonzero(np.any(q != 0, axis=1))[0]
    if not len(ix): return
    man['morphs'][name] = [put(np.diff(ix, prepend=0).astype('<u2')), put(q[ix].T.copy())]
T = f'{MP}/targets'
for r in ('african', 'asian', 'caucasian'):
    for g in ('female', 'male'):
        for a in ('young', 'old'): morph(f'{r}-{g}-{a}', target(f'{T}/macrodetails/{r}-{g}-{a}.target.gz'))
for g in ('female', 'male'):
    for a in ('young', 'old'):
        for m in ('min', 'average', 'max'):
            for w in ('min', 'average', 'max'):
                morph(f'{g}-{a}-{m}muscle-{w}weight', target(f'{T}/macrodetails/universal-{g}-{a}-{m}muscle-{w}weight.target.gz'))
SKIP = ('trans-in', 'trans-out', 'nose-trans', 'neck-trans', 'torso-trans', 'eye-push', 'head-trans')
for d in ('head', 'nose', 'chin', 'cheek', 'ears', 'eyes', 'mouth', 'forehead', 'neck', 'eyebrows', 'torso', 'hands', 'feet', 'stomach', 'arms'):
    for p in sorted(glob.glob(f'{T}/{d}/*.target.gz')):
        n = os.path.basename(p)[:-10]
        if n.startswith('r-') or any(s in n for s in SKIP): continue
        if d in ('hands', 'feet') and 'scale' not in n: continue
        if d in ('hands', 'feet') and any(s in n for s in ('depth', 'horiz', 'vert')): continue
        if d == 'torso' and not any(s in n for s in ('vshape', 'shoulder-dist', 'waist-circ', 'scale-horiz', 'scale-depth')): continue
        if d == 'arms' and 'muscle' not in n: continue
        if d == 'stomach' and 'tone' not in n: continue
        if n.startswith('l-'): morph(n[2:], target(p) + target(os.path.join(os.path.dirname(p), 'r-' + n[2:] + '.target.gz')))
        else: morph(n, target(p))
# expressions: the same units for everyone (averaged over the three sets)
ex = sorted({os.path.basename(p) for p in glob.glob(f'{T}/expression/units/caucasian/*.target.gz')})
for n in ex:
    ps = [q for q in (f'{T}/expression/units/{r}/{n}' for r in ('caucasian', 'african', 'asian')) if os.path.exists(q)]
    morph('x:' + n[:-10], sum(target(q) for q in ps) / len(ps))

# ---- hair, brows and lashes (fitted to the body by reference points)
def pack(p):
    b = gzip.open(p).read(); n = struct.unpack('<I', b[4:8])[0]; h = json.loads(b[8:8 + n]); o = 8 + n; o += -o % 4; A = {}
    for a in h['arrays']:
        t = {'Uint32Array': '<u4', 'Float32Array': '<f4', 'Uint8Array': 'u1', 'Uint16Array': '<u2', 'Int16Array': '<i2'}[a['type']]
        A[a['name']] = np.frombuffer(b, t, a['length'], o + a['offset'])
    return h['meta'], A
def image(name, im, fmt, q):
    f = io.BytesIO(); im.save(f, fmt, quality=q, method=6) if fmt == 'WEBP' else im.save(f, fmt, quality=q)
    b = f.getvalue(); man['images'][name] = [put(np.frombuffer(b, 'u1')), 'image/' + fmt.lower()]
def proxy(name, file, tex=None, size=1024, gray=True):
    m, A = pack(f'{ARA}/proxies/{file}.pack'); n = m['vertexCount']
    off = A['offsets'].reshape(n, 3); wgt = A['weights'].reshape(n, 3); fs = A['faceSizes']; assert set(fs) <= {3, 4}, set(fs)
    man['proxies'][name] = {'n': n, 'scale': m['scale'], 'image': tex and name,
        'refs': put(A['refs'].astype('<u2')), 'w': put(np.round(np.clip(wgt, -3, 3) * 10000).astype('<i2')), 'off': put(np.round(np.clip(off, -3, 3) * 10000).astype('<i2')),
        'faces': put(quads(A['faceVerts'], fs)), 'fuv': put(quads(A['faceUVs'], fs)), 'uv': put(np.round(A['uvs'] * 16000).astype('<i2'))}
    if tex:
        im = Image.open(f'{ARA}/textures/{tex}').convert('RGBA'); im.thumbnail((size, size), Image.LANCZOS)
        if gray:
            a = np.asarray(im).astype(float); al = a[..., 3]; L = a[..., :3] @ [.3, .59, .11]; on = al > 100
            lo, md, hi = np.percentile(L[on], [2, 50, 98]); L = np.clip((L - lo) / max(hi - lo, 1), 0, 1); k = np.log(.42) / np.log(np.clip((md - lo) / max(hi - lo, 1), .05, .9)); L = L ** k * 255
            im = Image.fromarray(np.dstack([L, L, L, al]).clip(0, 255).astype('u1'), 'RGBA')
        image(name, im, 'WEBP', 82)
def quads(v, fs):
    if v.max() > 65535: raise SystemExit('big')
    if (fs == 4).all(): return v.astype('<u2')
    out = []; o = 0
    for s in fs: q = list(v[o:o + s]); out += q + [q[-1]] * (4 - s); o += s
    return np.array(out, '<u2')
for n, f, t in [('short', 'hair_short02', 'hair_short02_dye.png'), ('crop', 'hair_short04', 'hair_short04_dye.png'), ('swept', 'hair_short03', 'hair_short03_dye.png'), ('curls', 'hair_short01', 'hair_short01_dye.png'), ('long', 'hair_long01', 'hair_long01_dye.png'), ('bob', 'hair_bob01', 'hair_bob01_dye.png'), ('tail', 'hair_ponytail01', 'hair_ponytail01_dye.png'), ('braid', 'hair_braid01', 'hair_braid01_dye.png'), ('afro', 'hair_afro01', 'hair_afro01_dye.png'), ('twinbraid', 'hair_elvs_double_mh_braid', 'hair_elvs_double_mh_braid_dye.png'), ('bun', 'hair_elvs_reverse_french_braid_bun', 'hair_elvs_reverse_french_braid_bun_dye.png'), ('dreads', 'hair_culturalibre_hair_01', 'hair_culturalibre_hair_01_dye.png')]:
    proxy(n, f, t)
for i in (1, 3, 6, 9, 11): proxy(f'brow{i}', f'eyebrows_eyebrow{i:03d}', f'eyebrows_eyebrow{i:03d}.png', 512)
proxy('lashes', 'eyelashes_eyelashes02', 'eyelashes_eyelashes02.png', 512)
proxy('eyes', 'eyes_high-poly', None)

# ---- skins: the face part at full size, the rest small. Tinted by the app to any colour
def skin(name, file):
    im = Image.open(f'{ARA}/textures/{file}').convert('RGB'); W_, H_ = im.size
    im.crop((int(W_ * .625), int(H_ * .17), W_, int(H_ * .87))).save  # (kept whole below: one map keeps the seams clean)
    head = im.crop((int(W_ * .625), int(H_ * .17), W_, int(H_ * .87))).resize((768, 1434), Image.LANCZOS)
    b = im.resize((512, 512), Image.LANCZOS); image(name + '-head', head, 'WEBP', 86)
    a = np.asarray(b.filter(ImageFilter.GaussianBlur(14))).copy(); s = np.asarray(b); a[410:] = s[410:]  # plain skin on the body, detail kept on hands
    image(name + '-body', Image.fromarray(a), 'WEBP', 82)
man['headUV'] = [.625, 1.0, 1 - .87, 1 - .17]
for n, f in [('f-young', 'skin_young_caucasian_female_bare.jpg'), ('m-young', 'skin_young_caucasian_male_bare.jpg'), ('f-old', 'skin_old_caucasian_female_bare.jpg'), ('m-old', 'skin_old_caucasian_male_bare.jpg'), ('f-mid', 'skin_middleage_caucasian_female_bare.jpg'), ('m-mid', 'skin_middleage_caucasian_male_bare.jpg'), ('f-dark', 'skin_young_african_female_bare.jpg'), ('m-dark', 'skin_young_african_male_bare.jpg')]: skin(n, f)
im = Image.open(f'{ARA}/textures/eyes_brown.png').convert('RGB').resize((512, 512), Image.LANCZOS); image('eye', im, 'WEBP', 88)

raw = b''.join(blobs); z = zlib.compressobj(9, zlib.DEFLATED, -15); c = z.compress(raw) + z.flush()
with open(OUT, 'w') as f:
    f.write('/* Body, faces, hair and skins from MakeHuman (makehumancommunity.org), released CC0 1.0. Packed by tools/figures/build-data.py */\n')
    f.write('window.FIGURES_DATA={m:' + json.dumps(man, separators=(',', ':')) + ',z:"' + base64.b64encode(c).decode() + '"};\n')
print('raw', len(raw), 'packed', len(c), 'file', os.path.getsize(OUT), 'morphs', len(man['morphs']), 'images', sum(v[0][1] for v in man['images'].values()))
print([k for k in man['morphs'] if k.startswith('x:')])
