from build import load, clipgeoms
from shapely.ops import unary_union
from shapely.geometry import shape
import numpy as np

def admin1(countries, key=lambda p:p['name'], merge=None, extra=None, filt=None):
    def f(P,bb):
        groups={}
        for p,g in clipgeoms(load('ne_10m_admin_1_states_provinces'),bb,P,lambda p:p['adm0_a3'] in countries and (not filt or filt(p))):
            k=key(p)
            if merge: k=merge.get(k,k)
            if k is None: continue
            groups.setdefault(k,[]).append(g)
        return [(k,unary_union(v),extra(k) if extra else None) for k,v in groups.items()]
    return f

def group_units(base, mapping):
    """base: units fn; mapping name->group"""
    def f(P,bb):
        groups={}
        for nm,g,_ in base(P,bb):
            k=mapping.get(nm)
            if k is None: continue
            groups.setdefault(k,[]).append(g)
        return [(k,unary_union(v),None) for k,v in groups.items()]
    return f

IRL_MERGE={'Fingal':'Dublin','South Dublin':'Dublin','Dún Laoghaire–Rathdown':'Dublin','Cork City':'Cork','Galway City':'Galway','North Tipperary':'Tipperary','South Tipperary':'Tipperary','Waterford City':'Waterford','Limerick City':'Limerick','Laoighis':'Laois'}
NI_TO_COUNTY={'Fermanagh':'Fermanagh','Derry':'Londonderry','Limavady':'Londonderry','Coleraine':'Londonderry','Magherafelt':'Londonderry','Strabane':'Tyrone','Omagh':'Tyrone','Cookstown':'Tyrone','Dungannon':'Tyrone','Armagh':'Armagh','Craigavon':'Armagh','Newry and Mourne':'Down','Down':'Down','Banbridge':'Down','Ards':'Down','North Down':'Down','Castlereagh':'Down','Belfast':'Antrim','Lisburn':'Antrim','Antrim':'Antrim','Ballymena':'Antrim','Ballymoney':'Antrim','Moyle':'Antrim','Larne':'Antrim','Carrickfergus':'Antrim','Newtownabbey':'Antrim'}
def ireland32(P,bb):
    groups={}
    for p,g in clipgeoms(load('ne_10m_admin_1_states_provinces'),bb,P,lambda p:p['adm0_a3']=='IRL' or (p['adm0_a3']=='GBR' and p['geonunit']=='Northern Ireland')):
        n=p['name']
        k=IRL_MERGE.get(n,n) if p['adm0_a3']=='IRL' else NI_TO_COUNTY.get(n)
        if k is None: print('NI?',n); continue
        groups.setdefault(k,[]).append(g)
    return [(k,unary_union(v),None) for k,v in groups.items()]
PROV={'Ulster':['Antrim','Armagh','Down','Fermanagh','Londonderry','Tyrone','Donegal','Cavan','Monaghan'],'Leinster':['Dublin','Wicklow','Wexford','Kilkenny','Carlow','Kildare','Laois','Offaly','Westmeath','Longford','Meath','Louth'],'Munster':['Cork','Kerry','Limerick','Clare','Tipperary','Waterford'],'Connacht':['Galway','Mayo','Sligo','Leitrim','Roscommon']}
C2P={c:p for p,cs in PROV.items() for c in cs}
FIFTHS=dict(C2P); FIFTHS.update({'Meath':'Mide','Westmeath':'Mide','Longford':'Mide'})

CFG={}
CFG['ireland']=dict(id='ireland',bbox=[-10.9,51.3,-5.3,55.5],lon0=-8,lat0=53.4,max=420,z=7,focus=['IRL','GBR'],forest=0.12,farm=0.45,hill_relief=180,hill_elev=250,mtn_relief=450,mtn_min=350,mtn_elev=700,relief_km=10,marsh_m=0,eu_lakes=True,rivers_extra=['ne_10m_rivers_europe'],
    subs={'counties':{'label':'The 32 counties','units':ireland32},
          'provinces':{'label':'The four provinces','kind':'province','units':group_units(ireland32,C2P)},
          'fifths':{'label':'Ancient kingdoms (five fifths)','kind':'kingdom','units':group_units(ireland32,FIFTHS)}})

# ---------------- Historic counties (Historic County Borders Project, UK Definition A) ----------------
import shapefile
from shapely.geometry import shape as _shape
_HCT=None
def hct_raw():
    global _HCT
    if _HCT is None:
        r=shapefile.Reader('/root/hct/a/UKDefinitionA'); _HCT=[(rec['NAME'],_shape(s.__geo_interface__).buffer(0)) for s,rec in zip(r.shapes(),r.records())]
    return _HCT
NI6={'Antrim','Armagh','Down','Fermanagh','Londonderry','Tyrone'}
def hct(which='all'):
    def f(P,bb):
        out=[]
        for n,g in hct_raw():
            if which=='gb' and n in NI6: continue
            if which=='ni' and n not in NI6: continue
            if not g.intersects(bb): continue
            out.append((n,P.geom(g.intersection(bb)),None))
        return out
    return f
def roi26(P,bb):
    groups={}
    for p,g in clipgeoms(load('ne_10m_admin_1_states_provinces'),bb,P,lambda p:p['adm0_a3']=='IRL'):
        k=IRL_MERGE.get(p['name'],p['name']); groups.setdefault(k,[]).append(g)
    return [(k,unary_union(v),None) for k,v in groups.items()]
def combine(*fns):
    def f(P,bb):
        out=[]
        for fn in fns: out+=fn(P,bb)
        return out
    return f
ireland32=combine(roi26,hct('ni'))
KINGDOMS800={
 'Northumbria':['Northumberland','Durham','Yorkshire','Westmorland','Lancashire','Cumberland','Berwickshire','Roxburghshire','East Lothian','Midlothian','West Lothian','Peeblesshire','Selkirkshire','Dumfriesshire','Kirkcudbrightshire','Wigtownshire'],
 'Mercia':['Cheshire','Derbyshire','Nottinghamshire','Lincolnshire','Leicestershire','Rutland','Staffordshire','Shropshire','Herefordshire','Worcestershire','Warwickshire','Northamptonshire','Huntingdonshire','Bedfordshire','Buckinghamshire','Oxfordshire','Gloucestershire','Hertfordshire','Middlesex'],
 'East Anglia':['Norfolk','Suffolk','Cambridgeshire'],'Essex':['Essex'],'Kent':['Kent'],'Sussex':['Sussex'],
 'Wessex':['Hampshire','Wiltshire','Dorset','Somerset','Berkshire','Devon','Surrey'],'Kernow':['Cornwall'],
 'Gwynedd':['Anglesey','Caernarfonshire','Merionethshire','Denbighshire','Flintshire'],'Powys':['Montgomeryshire','Radnorshire'],'Brycheiniog':['Brecknockshire'],'Ceredigion':['Cardiganshire'],'Dyfed':['Pembrokeshire','Carmarthenshire'],'Glywysing':['Glamorgan','Monmouthshire'],
 'Strathclyde':['Dunbartonshire','Renfrewshire','Lanarkshire','Ayrshire','Stirlingshire'],'Dál Riata':['Argyllshire','Buteshire'],
 'Pictland':['Perthshire','Angus','Kincardineshire','Aberdeenshire','Banffshire','Morayshire','Nairnshire','Inverness-shire','Ross-shire','Cromartyshire','Sutherland','Caithness','Fife','Kinross-shire','Clackmannanshire','Orkney','Shetland'],
 'Ulaid':['Antrim','Down'],'Airgialla':['Armagh','Fermanagh','Tyrone','Londonderry','Monaghan'],'Northern Uí Néill':['Donegal'],
 'Mide':['Meath','Westmeath','Longford'],'Leinster':['Dublin','Wicklow','Wexford','Kilkenny','Carlow','Kildare','Laois','Offaly','Louth'],'Munster':['Cork','Kerry','Limerick','Clare','Tipperary','Waterford'],'Connacht':['Galway','Mayo','Sligo','Leitrim','Roscommon','Cavan'],
}
K800={c:k for k,cs in KINGDOMS800.items() for c in cs}
NATIONS={}
for n,cs in {'Scotland':['Aberdeenshire','Angus','Argyllshire','Ayrshire','Banffshire','Berwickshire','Buteshire','Caithness','Clackmannanshire','Cromartyshire','Dumfriesshire','Dunbartonshire','East Lothian','Fife','Inverness-shire','Kincardineshire','Kinross-shire','Kirkcudbrightshire','Lanarkshire','Midlothian','Morayshire','Nairnshire','Orkney','Peeblesshire','Perthshire','Renfrewshire','Ross-shire','Roxburghshire','Selkirkshire','Shetland','Stirlingshire','Sutherland','West Lothian','Wigtownshire'],
 'Wales':['Anglesey','Brecknockshire','Caernarfonshire','Cardiganshire','Carmarthenshire','Denbighshire','Flintshire','Glamorgan','Merionethshire','Monmouthshire','Montgomeryshire','Pembrokeshire','Radnorshire'],
 'Northern Ireland':list(NI6)}.items():
    for c in cs: NATIONS[c]=n
def nations(P,bb):
    out={}
    for n,g,_ in combine(hct('all'),roi26)(P,bb):
        k=NATIONS.get(n,'Ireland' if n in C2P and n not in NI6 else 'England'); out.setdefault(k,[]).append(g)
    return [(k,unary_union(v),None) for k,v in out.items()]
def nations_gb(P,bb): return [u for u in nations(P,bb) if u[0] in('England','Scotland','Wales')]

UKBASE=dict(z=6,focus=['GBR','IRL','IMN'],forest=0.13,farm=0.45,hill_relief=170,hill_elev=260,mtn_relief=420,mtn_min=330,mtn_elev=700,relief_km=12,marsh_m=3,eu_lakes=True,rivers_extra=['ne_10m_rivers_europe'],beach_lat=56,tundra_lat=0)
CFG['ireland'].update(subs={'counties':{'label':'The 32 counties','units':ireland32},
          'provinces':{'label':'The four provinces','kind':'province','units':group_units(ireland32,C2P)},
          'kingdoms':{'label':'Early medieval kingdoms (c. 800)','kind':'kingdom','units':group_units(ireland32,K800)}})
CFG['british-isles']=dict(UKBASE,id='british-isles',bbox=[-10.9,49.8,2.1,60.95],lon0=-4,lat0=55,max=560,
    subs={'counties':{'label':'Historic counties','units':combine(hct('all'),roi26)},
          'kingdoms':{'label':'Early medieval kingdoms (c. 800)','kind':'kingdom','units':group_units(combine(hct('all'),roi26),K800)},
          'nations':{'label':'The nations (England, Scotland, Wales, Ireland)','kind':'nation','units':nations}})
CFG['britain']=dict(UKBASE,id='britain',bbox=[-7.9,49.85,2.0,60.9],lon0=-3,lat0=55,max=560,focus=['GBR','IMN'],
    subs={'counties':{'label':'Historic counties','units':hct('gb')},
          'kingdoms':{'label':'Early medieval kingdoms (c. 800)','kind':'kingdom','units':group_units(hct('gb'),K800)},
          'nations':{'label':'England, Scotland and Wales','kind':'nation','units':nations_gb}})

CFG['ireland'].update(farm=0.3,mtn_relief=330,mtn_min=280,mtn_elev=600,hill_relief=150,hill_elev=200)
def a1(cs,**kw): return admin1(cs,**kw)
EUR=dict(z=6,eu_lakes=True,rivers_extra=['ne_10m_rivers_europe'],forest=0.3,farm=0.35,hill_relief=300,hill_elev=450,mtn_relief=800,mtn_min=700,mtn_elev=1600,relief_km=15)
FRA_X={'Guyane française','Martinique','Guadeloupe','Réunion','Mayotte'}
CFG['france']=dict(EUR,id='france',bbox=[-5.4,41.3,9.7,51.2],lon0=2.5,lat0=46.5,max=500,focus=['FRA'],
    subs={'regions':{'label':'Regions','kind':'province','units':a1(['FRA'],key=lambda p:p['region'],filt=lambda p:p['region'] not in FRA_X)},
          'departments':{'label':'Departments','units':a1(['FRA'],filt=lambda p:p['region'] not in FRA_X)}})
CFG['iberia']=dict(EUR,id='iberia',bbox=[-9.8,35.9,4.4,43.9],lon0=-3.5,lat0=40,max=500,focus=['ESP','PRT','AND'],forest=0.2,farm=0.3,
    arid=lambda lon,lat,em,dk: np.clip((41.5-lat)/4,0,1)*0.55+np.clip((em-600)/600,0,1)*0.2,
    subs={'regions':{'label':'Spanish regions and Portuguese districts','kind':'province','units':combine(a1(['ESP'],key=lambda p:p['region'],filt=lambda p:p['region'] not in('Canary Is.','Ceuta','Melilla')),a1(['PRT']))},
          'provinces':{'label':'Provinces and districts','units':a1(['ESP','PRT'],filt=lambda p:p['region'] not in('Canary Is.','Ceuta','Melilla'))}})
CFG['italy']=dict(EUR,id='italy',bbox=[6.4,36.4,18.8,47.2],lon0=12.5,lat0=42,max=520,focus=['ITA','SMR','VAT'],forest=0.25,
    subs={'regions':{'label':'Regions','kind':'province','units':a1(['ITA'],key=lambda p:p['region'])},
          'provinces':{'label':'Provinces','units':a1(['ITA'])}})
CFG['germany']=dict(EUR,id='germany',bbox=[2.4,47.1,15.4,55.2],lon0=9,lat0=51,max=500,focus=['DEU','NLD','BEL','LUX'],forest=0.32,
    subs={'states':{'label':'German states and Low Countries provinces','kind':'state','units':a1(['DEU','NLD','BEL','LUX'])}})
CFG['scandinavia']=dict(EUR,id='scandinavia',bbox=[4.2,54.4,31.8,71.3],lon0=17,lat0=63,max=560,z=5,focus=['NOR','SWE','DNK','FIN'],forest=0.55,farm=0.12,farm_max=150,hill_relief=250,hill_elev=400,mtn_relief=600,mtn_min=500,mtn_elev=1100,tundra_lat=67,snowy=True,beach_lat=60,
    subs={'counties':{'label':'Counties and regions','units':a1(['NOR','SWE','DNK','FIN'])}})
CFG['greece']=dict(EUR,id='greece',bbox=[19.2,34.7,28.6,42.0],lon0=23.5,lat0=38.5,max=500,focus=['GRC'],forest=0.2,farm=0.25,
    arid=lambda lon,lat,em,dk: np.where(em<500,0.4,0.0),
    subs={'regions':{'label':'Regions','kind':'province','units':a1(['GRC'])}})
CFG['europe']=dict(EUR,id='europe',bbox=[-24.5,34.5,42,71.2],lon0=10,lat0=52,max=600,z=5,focus=[],forest=0.35,farm=0.3,river_min=14,hill_relief=350,mtn_relief=900,mtn_elev=1800,tundra_lat=67,relief_km=25,town_rank=3,all_towns=True,
    arid=lambda lon,lat,em,dk: np.clip((38-lat)/4,0,1)*0.5,
    subs={})
def countries_units(P,bb):
    out=[]
    for p,g in clipgeoms(load('ne_10m_admin_0_countries'),bb,P):
        out.append((p['NAME_EN'] or p['NAME'],g,None))
    return out
CFG['europe']['subs']={'countries':{'label':'Countries','kind':'nation','nat':True,'units':countries_units}}
CFG['europe']['focus_all']=True
CFG['usa']=dict(id='usa',bbox=[-125,24.4,-66.8,49.5],lon0=-96,lat0=38,max=620,z=5,focus=['USA'],forest=0.35,farm=0.3,farm_max=900,hill_relief=350,hill_elev=2200,mtn_relief=800,mtn_min=900,mtn_elev=2800,relief_km=25,river_min=10,town_rank=5,max_towns=100,snowy=True,
    arid=lambda lon,lat,em,dk: np.clip((-lon-98)/6,0,1)*0.5+np.where((lon<-103)&(lon>-121)&(lat<42.5),0.35,0)-np.where((lon<-121)&(lat>40),0.9,0)+np.where((lon<-109)&(lon>-118)&(lat<37),0.25,0),
    subs={'states':{'label':'States','kind':'state','units':a1(['USA'],filt=lambda p:p['name'] not in('Alaska','Hawaii'))}})
CFG['australia']=dict(id='australia',bbox=[112.6,-43.8,154,-10.3],lon0=134,lat0=-26,max=580,z=5,focus=['AUS'],forest=0.3,farm=0.2,farm_max=700,hill_relief=300,hill_elev=700,mtn_relief=700,mtn_min=700,mtn_elev=1500,relief_km=25,rivers_extra=['ne_10m_rivers_australia'],river_min=6,town_rank=7,
    arid=lambda lon,lat,em,dk: np.clip((dk-120)/450,0,1)*np.where(lat<-39.5,0,1)*np.where((lon>145)&(lat<-26),0.5,1)*np.where(lat>-17,0.6,1)+np.where((lon<120)&(lat<-24)&(lat>-33),0.35,0),
    subs={'states':{'label':'States and territories','kind':'state','units':a1(['AUS'],filt=lambda p:p['name'] not in('Jervis Bay Territory','Lord Howe Island','Macquarie Island'))}})
CFG['new-zealand']=dict(id='new-zealand',bbox=[166.2,-47.4,178.8,-34.2],lon0=172.5,lat0=-41,max=520,z=6,focus=['NZL'],forest=0.3,farm=0.35,hill_relief=250,hill_elev=400,mtn_relief=700,mtn_min=600,mtn_elev=1300,relief_km=15,snowy=True,
    volcanic=[(175.57,-39.28,10),(174.06,-39.3,7),(176.5,-38.3,6)],
    subs={'regions':{'label':'Regions','kind':'province','units':a1(['NZL'],filt=lambda p:p['region'] in('North Island','South Island'))}})
CFG['japan']=dict(id='japan',bbox=[128.6,30.9,146.0,45.6],lon0=137.5,lat0=38,max=560,z=5,focus=['JPN'],forest=0.55,farm=0.2,farm_max=250,hill_relief=250,hill_elev=400,mtn_relief=700,mtn_min=500,mtn_elev=1500,relief_km=15,snowy=True,
    volcanic=[(138.73,35.36,9),(130.66,31.59,6),(131.1,32.88,7)],
    subs={'prefectures':{'label':'Prefectures','units':a1(['JPN'],filt=lambda p:p['region']!='Okinawa')},
          'regions':{'label':'Regions','kind':'province','units':a1(['JPN'],key=lambda p:p['region'],filt=lambda p:p['region'] not in('Okinawa',None))}})
