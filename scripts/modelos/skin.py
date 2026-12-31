# normales de piel: poros sacados del color + musculos abdominales pintados a mano para el fisicoculturista
import bpy,sys,numpy as np
name,abs_=sys.argv[-2],float(sys.argv[-1])
im=bpy.data.images.load(f'/tmp/jabon/work/{name}.png');im.colorspace_settings.name='Non-Color'
W,Hh=im.size;px=np.empty(W*Hh*4,np.float32);im.pixels.foreach_get(px);px=px.reshape(Hh,W,4)[::-1].copy()
L=px[...,:3].mean(-1)
def blur(a,r):
    k=np.exp(-np.arange(-3*r,3*r+1)**2/(2*r*r));k/=k.sum()
    p=len(k)//2
    f=lambda x:np.apply_along_axis(lambda v:np.convolve(np.pad(v,p,mode='edge'),k,'valid'),1,x)
    return f(f(a).T).T
hp=blur(L,1)-blur(L,7)
h=np.clip(hp,-.06,.06)*22
if abs_>0:
    y,x=np.mgrid[0:Hh,0:W].astype(np.float32); m=np.zeros_like(L); cx=782
    def pad(px_,py,rx,ry,a,rot=0):
        c,s=np.cos(rot),np.sin(rot);u=((x-px_)*c+(y-py)*s)/rx;v=(-(x-px_)*s+(y-py)*c)/ry
        q=(np.abs(u)**2.6+np.abs(v)**2.6); return a*np.sqrt(np.clip(1-q,0,1))
    for s in(-1,1):
        for py,rx,ry in((706,48,34),(780,50,36),(854,48,34),(945,44,50)): m+=pad(cx+s*52,py,rx,ry,1)
        for k in range(5): m+=pad(cx+s*(150+k*7),700+k*42,34,15,.55,s*.5)
        m+=pad(cx+s*185,905,55,70,.5,s*.5)
    m=blur(m,5); h+=m*26*abs_
    sh=np.clip(blur(m,16)-m,0,1)*.38+ .0
    px[...,:3]*=(1-sh*abs_)[...,None]
gx=np.gradient(h,axis=1);gy=np.gradient(h,axis=0)
n=np.dstack([-gx,gy,np.ones_like(h)*2.2]);n/=np.linalg.norm(n,axis=-1,keepdims=True)
def save(a,f):
    o=bpy.data.images.new('o',W,Hh);o.colorspace_settings.name='Non-Color';b=np.ones((Hh,W,4),np.float32);b[...,:3]=a[::-1];o.pixels.foreach_set(b.ravel());o.filepath_raw=f;o.file_format='PNG';o.save()
save(n*.5+.5,f'/tmp/jabon/work/{name}_n.png');save(px[...,:3],f'/tmp/jabon/work/{name}_d.png')
