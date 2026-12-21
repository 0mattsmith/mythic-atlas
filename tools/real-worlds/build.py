import json, math, sys, os, base64, numpy as np
from shapely.geometry import shape, Polygon, MultiPolygon, LineString, MultiLineString, box, mapping
from shapely.ops import unary_union, transform, linemerge, polylabel
from shapely import prepared
import shapely
from pyproj import Transformer
from PIL import Image, ImageDraw
from scipy import ndimage
import dem
NE=os.path.expanduser('~/ne')
_cache={}
def load(name):
    if name not in _cache: _cache[name]=json.load(open(f'{NE}/{name}.geojson'))['features']
    return _cache[name]

def rle(arr):
    out=bytearray(); a=arr.tolist(); i=0; n=len(a)
    while i<n:
        v=a[i]; j=i
        while j<n and a[j]==v and j-i<255: j+=1
        out+=bytes([j-i, v & 255]); i=j
    return base64.b64encode(bytes(out)).decode()

class Proj:
    def __init__(s,lon0,lat0,bbox,maxdim):
        s.t=Transformer.from_crs('EPSG:4326',f'+proj=laea +lat_0={lat0} +lon_0={lon0} +datum=WGS84 +units=m',always_xy=True)
        s.ti=Transformer.from_crs(f'+proj=laea +lat_0={lat0} +lon_0={lon0} +datum=WGS84 +units=m','EPSG:4326',always_xy=True)
        lo0,la0,lo1,la1=bbox
        xs=[];ys=[]
        for k in range(41):
            for lo,la in [(lo0+(lo1-lo0)*k/40,la0),(lo0+(lo1-lo0)*k/40,la1),(lo0,la0+(la1-la0)*k/40),(lo1,la0+(la1-la0)*k/40)]:
                x,y=s.t.transform(lo,la); xs.append(x); ys.append(y)
        s.x0,s.x1,s.y0,s.y1=min(xs),max(xs),min(ys),max(ys)
        span=max(s.x1-s.x0,s.y1-s.y0); s.m=span/maxdim  # metres per cell
        s.W=int(round((s.x1-s.x0)/s.m)); s.H=int(round((s.y1-s.y0)/s.m))
    def fwd(s,lon,lat):
        x,y=s.t.transform(lon,lat); return ((np.asarray(x)-s.x0)/s.m,(s.y1-np.asarray(y))/s.m)
    def geom(s,g):
        return transform(lambda x,y,z=None: s.fwd(x,y), g)
    def inv(s,cx,cy):
        return s.ti.transform(s.x0+np.asarray(cx)*s.m, s.y1-np.asarray(cy)*s.m)

def raster(geoms,W,H,ss=1):
    im=Image.new('L',(W*ss,H*ss),0); d=ImageDraw.Draw(im)
    def poly(p):
        if p.is_empty: return
        d.polygon([(x*ss,y*ss) for x,y in p.exterior.coords],fill=255)
        for r in p.interiors: d.polygon([(x*ss,y*ss) for x,y in r.coords],fill=0)
    for g in geoms:
        if g.is_empty: continue
        for p in (g.geoms if hasattr(g,'geoms') else [g]):
            if isinstance(p,Polygon): poly(p)
    a=np.asarray(im).astype(np.float32)/255
    if ss>1: a=a.reshape(H,ss,W,ss).mean(axis=(1,3))
    return a

def clipgeoms(feats,bb,P,filt=None):
    out=[]
    for f in feats:
        if filt and not filt(f['properties']): continue
        if not f.get('geometry'): continue
        g=shapely.make_valid(shape(f['geometry']))
        if not g.intersects(bb): continue
        g=g.intersection(bb)
        if g.is_empty: continue
        out.append((f['properties'],P.geom(g)))
    return out

def rnd(v): return round(float(v),1)
def flat(line):
    return [int(round(c*10)) for xy in line.coords for c in xy]

def lines_of(g):
    if g.is_empty: return []
    if isinstance(g,LineString): return [g]
    if hasattr(g,'geoms'):
        out=[]
        for k in g.geoms: out+=lines_of(k)
        return out
    return []

def label_pt(g):
    if isinstance(g,MultiPolygon): g=max(g.geoms,key=lambda p:p.area)
    try: p=polylabel(g,tolerance=0.5)
    except Exception: p=g.representative_point()
    return p

def build(cfg):
    bbox=cfg['bbox']; P=Proj(cfg['lon0'],cfg['lat0'],bbox,cfg.get('max',480)); W,H=P.W,P.H
    mg=max(3,(bbox[2]-bbox[0])*0.2); bb=box(bbox[0]-mg,max(-89,bbox[1]-mg*0.6),bbox[2]+mg,min(89,bbox[3]+mg*0.6))
    print(cfg['id'],W,H,'km/cell',round(P.m/1000,2))
    land=[g for _,g in clipgeoms(load('ne_10m_land'),bb,P)]+[g for _,g in clipgeoms(load('ne_10m_minor_islands'),bb,P)]
    landU=unary_union([shapely.make_valid(g) for g in land]).buffer(0)
    SS=4
    frac=raster([landU],W,H,SS)
    # signed distance in cells (positive on land)
    hi=raster([landU],W*2,H*2,1)  # not used
    landm=frac>=0.5
    din=ndimage.distance_transform_edt(landm); dout=ndimage.distance_transform_edt(~landm)
    sd=np.where(landm,din-0.5,-(dout-0.5))
    # sub-cell refinement from coverage fraction for coast cells
    sd=np.where(np.abs(sd)<1.0,(frac-0.5)*1.6,sd)
    lakes=[g for p,g in clipgeoms(load('ne_10m_lakes'),bb,P)]
    if cfg.get('eu_lakes'): lakes+=[g for p,g in clipgeoms(load('ne_10m_lakes_europe'),bb,P)]
    lakem=raster(lakes,W,H,2)>=0.5
    # elevation
    cx,cy=np.meshgrid(np.arange(W)+0.5,np.arange(H)+0.5)
    lon,lat=P.inv(cx.ravel(),cy.ravel()); lon=np.asarray(lon); lat=np.asarray(lat)
    z=cfg.get('z',6)
    em=dem.sample(lon,lat,z).reshape(H,W)
    lat=lat.reshape(H,W); lon=lon.reshape(H,W)
    # land elevation code 1..127
    landE=np.clip(em,0,None)
    eL=2+np.sqrt(landE/4800.0)*125
    eL=np.minimum(eL,2+np.maximum(sd,0)*7)
    eL=np.clip(np.round(eL),1,127)
    dep=np.clip(-em,0,None)
    eS=3+np.sqrt(dep/6000.0)*124
    eS=np.minimum(eS,2+np.maximum(-sd,0)*6)
    eS=-np.clip(np.round(eS),1,127)
    elev=np.where(landm,eL,eS).astype(np.int8)
    # terrain
    T={k:i for i,k in enumerate(['grass','plains','forest','ancient','hills','mountains','desert','dunes','swamp','marsh','snow','tundra','lake','cliffs','volcanic','farmland','beach','valley'])}
    cellkm=P.m/1000
    rad=max(1,int(round(cfg.get('relief_km',15)/cellkm)))
    lowmin=ndimage.minimum_filter(np.where(landm,em,0),size=2*rad+1)
    relief=em-lowmin
    rng=np.random.default_rng(cfg.get('seed',1))
    def noise(scale,seed):
        r=np.random.default_rng(seed); gw=int(W/scale)+3; gh=int(H/scale)+3
        g=r.random((gh,gw)).astype(np.float32)
        return ndimage.zoom(g,(H/ (gh-2), W/(gw-2)),order=3)[:H,:W] if True else g
    def fbm(seed,scale):
        a=np.zeros((H,W),np.float32); amp=1; tot=0
        for o in range(4):
            n=noise(max(2,scale/(2**o)),seed+o); n=np.pad(n,((0,max(0,H-n.shape[0])),(0,max(0,W-n.shape[1]))),mode='edge')[:H,:W]
            a+=n*amp; tot+=amp; amp*=0.5
        return a/tot
    km=lambda k: k/cellkm
    nf=fbm(11,km(cfg.get('forest_km',60))); nf2=fbm(23,km(25)); nc=fbm(37,km(20))
    ter=np.full((H,W),T['grass'],np.uint8)
    ft=cfg.get('forest',0.3); fa=cfg.get('farm',0.3)
    q=nf
    thrF=np.quantile(q[landm],1-ft) if landm.any() else 1
    ter[q>thrF]=T['forest']
    thrA=np.quantile(q[landm],1-ft*0.25) if landm.any() else 1
    ter[q>thrA]=T['ancient']
    thrFarm=np.quantile(nf2[landm],1-fa) if landm.any() else 1
    ter[(nf2>thrFarm)&(ter==T['grass'])&(em<cfg.get('farm_max',400))]=T['farmland']
    ter[(nf2<np.quantile(nf2[landm],0.2))&(ter==T['grass'])]=T['plains']
    # climate overrides via callback
    hills=(relief>cfg.get('hill_relief',200))|(em>cfg.get('hill_elev',350))
    mtn=(relief>cfg.get('mtn_relief',500))&(em>cfg.get('mtn_min',400))|(em>cfg.get('mtn_elev',1500))
    alat=np.abs(lat)
    snowline=np.clip(6000-100*(alat-20),900,5200)
    treeline=snowline-900
    # deserts from NE regions
    regs=clipgeoms(load('ne_10m_geography_regions_polys'),bb,P)
    des=[g for p,g in regs if p['FEATURECLA']=='Desert']
    desm=raster(des,W,H,1)>0.5 if des else np.zeros((H,W),bool)
    wet=[g for p,g in regs if p['FEATURECLA'] in('Wetlands','Delta')]
    wetm=raster(wet,W,H,1)>0.5 if wet else np.zeros((H,W),bool)
    arid=cfg.get('arid')
    if arid: aridm=arid(lon,lat,em,np.maximum(sd,0)*cellkm)
    else: aridm=np.zeros((H,W))
    ter[(aridm>0.33)&(ter!=T['farmland'])]=T['plains']
    ter[(aridm>0.33)&(ter==T['farmland'])&(nf2<thrFarm+0.04)]=T['plains']
    ter[aridm>0.66]=T['desert']
    ter[desm]=T['desert']
    ter[(desm|(aridm>0.8))&(nc>np.quantile(nc,0.6))]=T['dunes']
    ter[hills]=T['hills']
    ter[mtn]=T['mountains']
    ter[(em>treeline)&~mtn&(alat>40)]=T['tundra']
    if cfg.get('tundra_lat'): ter[(alat>cfg['tundra_lat'])&~mtn&(nf<np.quantile(nf,0.75))]=T['tundra']
    ter[em>snowline]=T['snow']
    ter[(em>snowline-250)&mtn]=T['snow'] if cfg.get('snowy') else ter[(em>snowline-250)&mtn]
    # marshes: low lying inland or wetlands
    low=(em<cfg.get('marsh_m',3))&(sd>1.5)&(nc>0.45)
    ter[low|wetm]=T['marsh']
    ter[wetm&(nc>0.6)]=T['swamp']
    if cfg.get('volcanic'):
        for (vlo,vla,vr) in cfg['volcanic']:
            vx,vy=P.fwd(vlo,vla); rr=vr/cellkm
            m=(cx-vx)**2+(cy-vy)**2<rr*rr; ter[m&landm]=T['volcanic']
    # coast
    coast=landm&(sd<1.2)
    ter[coast&(em>40)&(nc>0.55)]=T['cliffs']
    ter[coast&(em<15)&(nc<0.4)&(alat<cfg.get('beach_lat',58))]=T['beach']
    ter[lakem&landm]=T['lake']
    elev[lakem&~landm]=elev[lakem&~landm]  # lakes outside land ignored
    ter[~landm]=0
    # rivers
    rv=[]
    rfiles=['ne_10m_rivers_lake_centerlines']+cfg.get('rivers_extra',[])
    seen=set()
    for rf in rfiles:
        for p,g in clipgeoms(load(rf),bb,P):
            if (p.get('featurecla') or '').lower().startswith('lake'): continue
            sr=p.get('scalerank') or 8
            for ln in lines_of(g):
                ln=ln.simplify(0.35)
                if ln.length<cfg.get('river_min',6): continue
                key=(p.get('name'),round(ln.coords[0][0]),round(ln.coords[0][1]))
                if key in seen: continue
                seen.add(key)
                w=round(max(0.6,1.6-0.12*sr),2)
                rv.append({'n':p.get('name_en') or p.get('name') or '','w':w,'p':flat(ln)})
    # countries
    countries=clipgeoms(load('ne_10m_admin_0_countries'),bb,P)
    view=box(0,0,W,H)
    nat=[]
    natpolys={}
    for p,g in countries:
        g=g.intersection(view).intersection(landU.buffer(0.5))
        if g.is_empty or g.area<20: continue
        natpolys[p['ADM0_A3']]=g
        inner=g.intersection(landU).intersection(box(W*0.04,H*0.04,W*0.96,H*0.96))
        if inner.is_empty or inner.area<15: continue
        lp=label_pt(inner); g=inner
        nat.append({'n':p['NAME_EN'] if p.get('NAME_EN') else p['NAME'],'c':p['ADM0_A3'],'x':rnd(lp.x),'y':rnd(lp.y),'a':int(g.area),'f':1 if (cfg.get('focus_all') or p['ADM0_A3'] in cfg.get('focus',[])) else 0})
    clipB=P.geom(bb).boundary.buffer(0.6)
    def borders_of(polys,shrink=0.25,outer=None):
        polys=[g for g in polys if not g.is_empty]
        tree=shapely.STRtree(polys); segs=[]
        for i,g in enumerate(polys):
            nb=[polys[j] for j in tree.query(g.buffer(0.5)) if j>i]
            if not nb: continue
            part=g.boundary.intersection(unary_union(nb).buffer(0.35))
            segs+=lines_of(part)
        if not segs: return []
        bl=unary_union(segs)
        if not isinstance(bl,LineString): bl=linemerge(bl)
        bl=bl.difference(clipB).intersection(view)
        out=[]
        for ln in lines_of(bl):
            ln=ln.simplify(0.3)
            if ln.length<1.2: continue
            out.append(flat(ln))
        return out
    natB=borders_of(list(natpolys.values())) if len(natpolys)>1 else []
    # subdivisions
    subs={}
    for sk,sdef in cfg.get('subs',{}).items():
        units=sdef['units'](P,bb)  # list of (name, geom, group?)
        units=[(nm,g.buffer(0).simplify(0.15).buffer(0).intersection(view),ex) for nm,g,ex in units]
        cont=unary_union([g.buffer(2.5,resolution=2) for _,g,_ in units]).intersection(landU).intersection(view)
        fitted=[]
        for nm,g,ex in units:
            g=g.intersection(cont)
            prev=[u[1] for u in fitted if u[1].bounds[0]<=g.bounds[2] and g.bounds[0]<=u[1].bounds[2] and u[1].bounds[1]<=g.bounds[3] and g.bounds[1]<=u[1].bounds[3]]
            prev=[q for q in prev if q.intersects(g)]
            if prev: g=g.difference(unary_union(prev))
            g=g.buffer(0)
            if g.is_empty: continue
            fitted.append([nm,g,ex])
        taken=unary_union([u[1] for u in fitted])
        left=cont.difference(taken)
        bufs=[u[1].buffer(0.6,resolution=2) for u in fitted]
        tree=shapely.STRtree(bufs); adds={}
        for piece in (left.geoms if hasattr(left,'geoms') else [left]):
            if piece.is_empty or piece.area<0.05: continue
            cand=tree.query(piece)
            if len(cand)==0: continue
            best=max(cand,key=lambda k:bufs[k].intersection(piece).area)
            adds.setdefault(int(best),[]).append(piece)
        for k,ps in adds.items(): fitted[k][1]=unary_union([fitted[k][1]]+ps)
        polys=[]; U=[]
        for (nm,g,extra) in fitted:
            gl=g
            if gl.is_empty or gl.area<1: continue
            polys.append(g)
            lp=label_pt(gl)
            e={'n':nm,'x':rnd(lp.x),'y':rnd(lp.y),'a':int(gl.area)}
            if extra: e.update(extra)
            U.append(e)
        subs[sk]={'label':sdef['label'],'kind':sdef.get('kind','county'),'nat':1 if sdef.get('nat') else 0,'units':U,'b':borders_of(polys,outer=cont)}
        print('  sub',sk,len(U),'borders',len(subs[sk]['b']))
    # seas
    seas=[]
    for p,g in clipgeoms(load('ne_10m_geography_marine_polys'),bb,P):
        gg=g.intersection(view)
        if gg.is_empty or gg.area<60: continue
        wat=gg.difference(landU)
        if wat.is_empty: continue
        lp=label_pt(wat)
        seas.append({'n':p['name'],'x':rnd(lp.x),'y':rnd(lp.y),'a':int(wat.area),'k':p['featurecla']})
    feats=[]
    KIND={'Range/mtn':'mountains','Desert':'desert','Plateau':'hills','Tundra':'tundra','Wetlands':'swamp','Plain':'plains','Lowland':'plains','Basin':'plains','Valley':'plains','Foothills':'hills','Peninsula':'land','Pen/cape':'land','Island':'island','Island group':'island'}
    for p,g in regs:
        k=KIND.get(p['FEATURECLA'])
        if not k: continue
        gg=g.intersection(view)
        if gg.is_empty or gg.area<15: continue
        lp=label_pt(gg)
        feats.append({'n':p['NAME'],'k':k,'x':rnd(lp.x),'y':rnd(lp.y),'a':int(gg.area),'r':p['SCALERANK']})
    towns=[]
    focus=set(cfg.get('focus',[]))
    for f in load('ne_10m_populated_places_simple'):
        p=f['properties']
        if focus and p['adm0_a3'] not in focus and not cfg.get('all_towns'): continue
        x,y=P.fwd(p['longitude'],p['latitude']); x=float(x); y=float(y)
        if not(2<x<W-2 and 2<y<H-2): continue
        if p['scalerank']>cfg.get('town_rank',8): continue
        towns.append({'n':p['name'],'x':rnd(x),'y':rnd(y),'p':int(p['pop_max']),'c':1 if p['adm0cap'] else 0,'r':p['scalerank']})
    towns.sort(key=lambda t:-t['p'])
    data={'id':cfg['id'],'W':W,'H':H,'mpc':round(P.m/1609.34,2),'terrain':rle(ter.ravel()),'elev':base64.b64encode(elev.astype(np.int8).tobytes()).decode(),
          'rivers':rv,'nat':nat,'natB':natB,'subs':subs,'seas':seas,'feats':feats,'towns':towns[:cfg.get('max_towns',80)]}
    return data, ter, elev, P

def preview(ter,elev,path):
    cols=np.array([(152,178,96),(196,196,120),(60,120,60),(30,80,40),(150,130,80),(120,100,90),(230,210,140),(240,200,110),(80,100,70),(110,140,100),(250,250,250),(190,200,190),(80,120,200),(100,90,80),(160,40,30),(220,200,90),(240,230,170),(120,160,80)],np.uint8)
    img=cols[ter]; sea=elev<=0
    img[sea]=(40,70,140); Image.fromarray(img).save(path)
