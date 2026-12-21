import math, os, io, urllib.request, numpy as np
from PIL import Image
CACHE=os.path.expanduser('~/tiles')
def tile(z,x,y):
    p=f'{CACHE}/{z}_{x}_{y}.png'
    if not os.path.exists(p):
        u=f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
        for t in range(3):
            try:
                d=urllib.request.urlopen(u,timeout=60).read(); open(p,'wb').write(d); break
            except Exception as e: print('retry',u,e)
    a=np.asarray(Image.open(p).convert('RGB')).astype(np.float32)
    return a[...,0]*256+a[...,1]+a[...,2]/256-32768
def sample(lon,lat,z):
    """lon,lat arrays -> elevation metres (bilinear) using terrarium tiles at zoom z"""
    n=2**z
    X=(lon+180)/360*n*256
    lr=np.radians(np.clip(lat,-85,85))
    Y=(1-np.log(np.tan(lr)+1/np.cos(lr))/math.pi)/2*n*256
    x0,x1=int(np.floor(X.min()))-1,int(np.ceil(X.max()))+2
    y0,y1=int(np.floor(Y.min()))-1,int(np.ceil(Y.max()))+2
    tx0,tx1,ty0,ty1=x0//256,x1//256,y0//256,y1//256
    mos=np.zeros(((ty1-ty0+1)*256,(tx1-tx0+1)*256),np.float32)
    for ty in range(ty0,ty1+1):
        for tx in range(tx0,tx1+1):
            mos[(ty-ty0)*256:(ty-ty0+1)*256,(tx-tx0)*256:(tx-tx0+1)*256]=tile(z,tx%n,ty)
    X=X-tx0*256-0.5; Y=Y-ty0*256-0.5
    xi=np.clip(np.floor(X).astype(int),0,mos.shape[1]-2); yi=np.clip(np.floor(Y).astype(int),0,mos.shape[0]-2)
    fx=X-xi; fy=Y-yi
    return (mos[yi,xi]*(1-fx)*(1-fy)+mos[yi,xi+1]*fx*(1-fy)+mos[yi+1,xi]*(1-fx)*fy+mos[yi+1,xi+1]*fx*fy)
