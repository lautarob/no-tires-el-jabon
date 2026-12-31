import sys;sys.path.insert(0,__file__.rsplit('/',1)[0])
from base import *
from retarget import bake
import bmesh,random
from mathutils import Vector,Matrix,kdtree
from mathutils.bvhtree import BVHTree
MH='/tmp/jabon/mh/'
KIND=sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.preferences.addon_enable(module=P)
CACHO=KIND=='cacho'
if CACHO:
    a=H.create_human(macro_detail_dict=macro())
    U='expression/units/caucasian/'
    ts=dict(MUSC); ts.update({**lr('upperarm-scale-depth-incr',1),**lr('upperarm-scale-horiz-incr',1),**lr('lowerarm-scale-depth-incr',.5),'nose-scale-horiz-incr':.6,'nose-volume-incr':.4,'eyebrows-angle-down':.8})
    targets(a,ts)
else:
    a=H.create_human(macro_detail_dict=macro(muscle=.62,weight=.48,height=.5,age=.48))
def mat(n):
    m=bpy.data.materials.get(n) or bpy.data.materials.new(n); return m
if CACHO:
    import glob
    B0='/tmp/jabon/bl/user/extensions/user_default/mpfb/data/targets/expression/units/caucasian/'
    for f,w in (('eyebrows-left-down',.8),('eyebrows-right-down',.8),('mouth-corner-puller',.5),('eye-left-slit',.35),('eye-right-slit',.35)): T.load_target(a,B0+f+'.target.gz',weight=w,name=f)
T.bake_targets(a)
arm=H.add_builtin_rig(a,'cmu_mb'); arm.name=KIND
a.name='body'; a.data.materials.clear(); a.data.materials.append(mat('skin'))
def jc(n):
    g=a.vertex_groups.get(n); 
    if not g: return None
    v=[x.co for x in a.data.vertices if any(q.group==g.index for q in x.groups)]
    return sum(v,Vector())/len(v)
J={g.name:jc(g.name) for g in a.vertex_groups if g.name.startswith('joint-')}
wnames={b.name for b in arm.data.bones}
def weights(v): return v.w
gi={g.name:g.index for g in a.vertex_groups}
isbody=[any(x.group==gi['body'] for x in v.groups) for v in a.data.vertices]
class VV: pass
def snap(v):
    o=VV();o.co=v.co.copy();o.index=v.index;o.normal=v.normal.copy();o.groups=[(x.group,x.weight) for x in v.groups];o.w=[(a.vertex_groups[g].name,w) for g,w in o.groups if a.vertex_groups[g].name in wnames];return o
allv=[snap(v) for v in a.data.vertices]
bverts=[v for v in allv if isbody[v.index]]
kd=kdtree.KDTree(len(bverts))
for i,v in enumerate(bverts): kd.insert(v.co,i)
kd.balance()
class PP:
    def __init__(s,p): s.vertices=tuple(p.vertices)
bpolys=[PP(p) for p in a.data.polygons if all(isbody[i] for i in p.vertices)]
tree=BVHTree.FromPolygons([v.co.copy() for v in a.data.vertices],[tuple(p.vertices) for p in bpolys])
def mk(name,verts,faces,material,uv=None,w=None,smooth=True):
    me=bpy.data.meshes.new(name);me.from_pydata([tuple(v) for v in verts],[],faces);o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o)
    me.materials.append(mat(material))
    if uv:
        l=me.uv_layers.new()
        for lp in me.loops:l.data[lp.index].uv=uv(lp.vertex_index)
    for p in me.polygons:p.use_smooth=smooth
    if w:
        for i in range(len(verts)):
            for n,x in w(i):
                (o.vertex_groups.get(n) or o.vertex_groups.new(name=n)).add([i],x,'ADD')
    o.parent=arm; m=o.modifiers.new('Armature','ARMATURE');m.object=arm
    return o
def nearw(co):
    _,i,_=kd.find(co); return weights(bverts[i])
hipz=J['joint-pelvis'].z if J.get('joint-pelvis') else .95
# ---------- toalla: anillos alrededor de la cadera, hechos con rayos hacia el cuerpo ----------
top=hipz+(.10 if CACHO else .11); bot=top-(.44 if CACHO else .50)
NA=96;NZ=22; rnd=random.Random(3)
skirtg=gi['helper-skirt']; 
def section(z):
    c=Vector((0,sum(v.co.y for v in bverts if abs(v.co.z-z)<.03 and abs(v.co.x)<.3)/max(1,sum(1 for v in bverts if abs(v.co.z-z)<.03 and abs(v.co.x)<.3)),z)); out=[]
    pts=[v.co for v in bverts if abs(v.co.z-z)<.03 and abs(v.co.x)<.33]
    for i in range(NA): # soporte de la envolvente convexa por direccion
        t=2*math.pi*i/NA; d=Vector((math.sin(t),-math.cos(t),0)); out.append(max((p-c).dot(d) for p in pts))
    # radio de la envolvente: minimo sobre direcciones de h/cos
    r=[min(out[(i+k)%NA]/math.cos(2*math.pi*k/NA) for k in range(-18,19)) for i in range(NA)]
    return c,r
rows=[];cs=[]
for j in range(NZ+1):
    z=top+(bot-top)*j/NZ; c,r=section(z);rows.append(r);cs.append(c)
for j in range(1,NZ+1): # la tela cae: no vuelve hacia adentro
    rows[j]=[max(rows[j][i],rows[j-1][i]*.985) for i in range(NA)]; cs[j].y=cs[j-1].y*.7+cs[j].y*.3
V=[];UVv=[]
for j in range(NZ+1):
    f=j/NZ
    for i in range(NA+1):
        t=2*math.pi*(i%NA)/NA
        fold=(math.sin(t*9+1.3*math.sin(t*2))*.5+math.sin(t*17+2)*.25+math.sin(t*5+.7)*.4)*.013*f**1.1
        r=rows[j][i%NA]+.011+.018*f+fold
        seam=((i%NA)-30)/NA  # borde superpuesto
        if 0<=seam<.03: r+=.010*(1-seam/.03)
        z=cs[j].z+ (.012*math.sin(t*2+.6)*f)
        V.append(Vector((math.sin(t)*r,cs[j].y-math.cos(t)*r,z)));UVv.append((i/NA*1.25*2,(top-z)*2))
F=[(j*(NA+1)+i,j*(NA+1)+i+1,(j+1)*(NA+1)+i+1,(j+1)*(NA+1)+i) for j in range(NZ) for i in range(NA)]
F=[tuple(reversed(f)) for f in F]
def tw(i):
    f=(i//(NA+1))/NZ; co=V[i]; t=max(0,min(1,(f-.15)/.6)); x=co.x
    s=max(0,min(1,.5+x/.36)); s=s*s*(3-2*s); q=.74; return [('Hips',1-t*q),('LeftUpLeg',t*q*s),('RightUpLeg',t*q*(1-s))]
tow=mk('towel',V,F,'towel',lambda i:UVv[i],tw)
m=tow.modifiers.new('S','SOLIDIFY');m.thickness=.007;m.offset=1
# rollo de la cintura
V2=[];U2=[];NB=9
for i in range(NA+1):
    t=2*math.pi*(i%NA)/NA; r=rows[0][i%NA]+.012
    for k in range(NB):
        q=2*math.pi*k/NB; rr=.014+.0016*math.sin(t*7)+.0008*math.sin(t*19)
        V2.append(Vector((math.sin(t)*(r+math.cos(q)*rr),cs[0].y-math.cos(t)*(r+math.cos(q)*rr),top-.012+math.sin(q)*rr*1.5)));U2.append((i/NA*2.5,k/NB*.2))
F2=[(i*NB+k,(i+1)*NB+k,(i+1)*NB+(k+1)%NB,i*NB+(k+1)%NB) for i in range(NA) for k in range(NB)]
mk('roll',V2,F2,'towel',lambda i:U2[i],lambda i:[('Hips',1.0)])
# ---------- ojotas ----------
import mathutils.geometry as geo
for S,sg in(('Left','l'),('Right','r')):
    an=J[f'joint-{sg}-ankle']; pts=[v.co for v in bverts if v.co.z<.055 and (v.co.x>0)==(an.x>0)]
    hull=[pts[i].to_2d() for i in geo.convex_hull_2d([p.to_2d() for p in pts])]
    c=sum(hull,Vector((0,0)))/len(hull)
    # remuestreo suave del contorno
    n=28; ring=[]
    for i in range(n):
        t=2*math.pi*i/n;d=Vector((math.cos(t),math.sin(t)));h=max(p.dot(d)-c.dot(d) for p in hull);ring.append((t,h))
    out=[]
    for i in range(n):
        d=Vector((math.cos(ring[i][0]),math.sin(ring[i][0])));r=min(ring[(i+k)%n][1]/math.cos(2*math.pi*k/n) for k in range(-6,7));out.append(c+d*(r+.006))
    zs=min(p.z for p in pts); V3=[];
    for z,g in((zs+.003,0),(zs-.004,.003),(zs-.020,.003),(zs-.026,0)): V3+=[Vector((*(p+(p-c).normalized()*g),z)) for p in out]
    F3=[(j*n+i,(j+1)*n+i,(j+1)*n+(i+1)%n,j*n+(i+1)%n) for j in range(3) for i in range(n)]+[tuple(range(n)),tuple(reversed(range(3*n,4*n)))]
    ym=J[f'joint-{sg}-toe-1-1'].y if J.get(f'joint-{sg}-toe-1-1') else c.y-.05
    def fw(co,ym=ym,S=S):
        t=max(0,min(1,(ym+.02-co.y)/.04)); return [(S+'Foot',1-t),(S+'ToeBase',t)]
    mk('sole'+S,V3,F3,'sole',lambda i,V3=V3:(V3[i].x*4,V3[i].y*4),lambda i,V3=V3:fw(V3[i]),smooth=False)
    a1,a2=J[f'joint-{sg}-toe-1-2'],J[f'joint-{sg}-toe-2-2']; tip=(a1+a2)/2; tip.z=zs+.012
    for side in(-1,1):
        yy=an.y-.045; xs=[p.x for p in pts if abs(p.y-yy)<.02]; st=Vector((min(xs)-.001 if side<0 else max(xs)+.001,yy,zs))
        path=[]
        for k in range(13):
            u=k/12; p=st.lerp(tip,u); hit=tree.ray_cast(Vector((p.x,p.y,.25)),Vector((0,0,-1)))
            z=(hit[0].z if hit[0] else zs); path.append(Vector((p.x,p.y,max(z+.004,zs) if 0<k<12 else zs)))
        for _ in range(2): path=[path[0]]+[Vector((path[k].x,path[k].y,max(path[k].z,(path[k-1].z+path[k+1].z)/2))) for k in range(1,12)]+[path[12]]
        V4=[]
        for k,p in enumerate(path):
            tn=(path[min(k+1,12)]-path[max(k-1,0)]).normalized(); sd=tn.cross(Vector((0,0,1))).normalized(); up=sd.cross(tn)
            w=.009*(1-.45*k/12)
            for q in range(6): V4.append(p+sd*math.cos(q*math.pi/3)*w+up*math.sin(q*math.pi/3)*.0035)
        F4=[(k*6+q,k*6+(q+1)%6,(k+1)*6+(q+1)%6,(k+1)*6+q) for k in range(12) for q in range(6)]
        mk('strap'+S+str(side),V4,F4,'strap',lambda i:(0,0),lambda i,V4=V4:fw(V4[i]))
# ---------- vinchas y muñequeras de toalla (copiando la piel) ----------
def band(name,test,off,material):
    fs=[p for p in bpolys if all(test(allv[i].co) for i in p.vertices)]
    ids=sorted({i for p in fs for i in p.vertices});mp={i:k for k,i in enumerate(ids)}
    vs=[allv[i].co+allv[i].normal*off for i in ids]
    o=mk(name,vs,[tuple(mp[i] for i in p.vertices) for p in fs],material,lambda i:(vs[i].x*3+vs[i].y*3,vs[i].z*3),lambda i:weights(allv[ids[i]]))
    m=o.modifiers.new('S','SOLIDIFY');m.thickness=off+.001;m.offset=-1
    m=o.modifiers.new('D','SUBSURF');m.levels=m.render_levels=1
ztop=max(v.co.z for v in bverts)
HB=bpy.data.objects
if CACHO:
    n=56;cy=J['joint-head'].y if J.get('joint-head') else -.03; hc=[v.co for v in bverts if ztop-.09<v.co.z<ztop-.03]; cy=(min(c.y for c in hc)+max(c.y for c in hc))/2; V6=[];rows6=((-.079,.003),(-.077,.009),(-.064,.011),(-.05,.011),(-.036,.009),(-.034,.003))
    for dz,o6 in rows6:
        for i in range(n):
            t=2*math.pi*i/n;d=Vector((math.sin(t),-math.cos(t),0));z=ztop+dz-.012*math.cos(t)*-1*.6
            h=tree.ray_cast(Vector((0,cy,z)),d); r=(h[0]-Vector((0,cy,z))).length if h[0] else .08
            V6.append(Vector((d.x*(r+o6),cy+d.y*(r+o6),z)))
    F6=[(k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i) for k in range(5) for i in range(n)]
    mk('sweat',V6,F6,'band',lambda i:(i%n/n*2,(i//n)*.03),lambda i:[('Head',1.0)])
    for sg in 'lr':
        w=J[f'joint-{sg}-hand']; e=J[f'joint-{sg}-elbow']; d=(e-w).normalized()
        band('wrist'+sg,lambda c:.01<(c-w).dot(d)<.085 and ((c-w)-d*(c-w).dot(d)).length<.08,.006,'band')
# ---------- bigote de pelos ----------
if CACHO:
    mo=J['joint-mouth']; hd=[v.co for v in bverts if abs(v.co.x)<.012 and v.co.z>mo.z]; ez=J['joint-l-eye'].z; hd=[v.co for v in bverts if abs(v.co.x)<.012 and ez-.065<v.co.z<ez-.015]; nose=min(hd,key=lambda c:c.y)
    def surf(x,z):
        h=tree.ray_cast(Vector((x,nose.y-.2,z)),Vector((0,1,0))); return h[0]
    # labio superior: punto mas saliente apenas arriba de la boca; subnasal: el mas hundido debajo de la nariz
    prof=[(nose.z-k*.001,surf(0,nose.z-k*.001).y) for k in range(6,34)]
    sub=max(prof[:16],key=lambda p:p[1]); lip=min((p for p in prof if p[0]<sub[0]-.004),key=lambda p:p[1]); print('NARIZ',nose,'SUB',sub,'LABIO',lip)
    zc=(lip[0]+sub[0])/2+.001; rnd=random.Random(7); V5=[];F5=[]
    for s in(-1,1):
        for h in range(760):
            u=rnd.random()**.9; x0=.003+u*.026; z0=zc+rnd.uniform(-.007,.006)*(1-u*.25)-u*.003
            b=surf(s*x0,z0); 
            if b is None: continue
            L=.030+.018*u+rnd.uniform(-.004,.004); steps=6; p=Vector((s*x0,b.y+.001,z0)); prev=None
            lift=rnd.uniform(.002,.010)
            for k in range(steps+1):
                f=k/steps; X=x0+L*f*(.97); curl=max(0,X-.040)
                Z=z0-.010*math.sin(min(1,X/.05)*math.pi)*f+curl*curl*26+ (zc-z0)*f*.55
                sf=surf(s*min(X,.05),z0-.004*f); Y=(sf.y if sf else b.y)-lift*math.sin(math.pi*min(1,f*.8+.12))-.001-curl*.08
                q=Vector((s*X,Y,Z)); w=.0011*(1-f*.75); n=Vector((0,0,1))
                i=len(V5);V5+=[q+n*w,q-n*w]
                if k: F5.append((i-2,i-1,i+1,i))
    mk('moustache',V5,F5,'hair',lambda i:(i/len(V5),0),lambda i:[('Head',1.0)])
# ---------- ojos, cejas, pelo ----------
def asset(path,typ,name,material,dec=None):
    o=H.add_mhclo_asset(MH+path,a,asset_type=typ,subdiv_levels=0,material_type='NONE'); o.name=name; o.data.materials.clear(); o.data.materials.append(mat(material))
    if dec: 
        m=o.modifiers.new('dec','DECIMATE');m.ratio=dec
    print(name,len(o.data.polygons),[m.type for m in o.modifiers],o.parent)
    return o
asset('eyes/low-poly/low-poly.mhclo','Eyes','eyes','eye')
asset('eyebrows/eyebrow0%s/eyebrow0%s.mhclo'%(('10','10') if CACHO else ('01','01')),'Eyebrows','brows','brow')
print('TEETH');
if CACHO: asset('teeth/teeth_base/teeth_base.mhclo','Teeth','teeth','teeth',.16)
else: asset('hair/short02/short02.mhclo','Hair','hair','hairmesh')
# ---------- gestos (morphs) ----------
E='expression/units/caucasian/'
B='/tmp/jabon/bl/user/extensions/user_default/mpfb/data/targets/'
import glob,gzip
def morph(name,parts):
    base=a.data.shape_keys
    if not base: a.shape_key_add(name='Basis',from_mix=False)
    k=a.shape_key_add(name=name,from_mix=False)
    for f,w in parts:
        for l in gzip.open(B+E+f+'.target.gz','rt'):
            q=l.split()
            if len(q)==4 and q[0][0]!='#':
                x,y,z=[float(v)*.1*w for v in q[1:]]; k.data[int(q[0])].co+=Vector((x,-z,y))
    k.value=0
if KIND!='extra':
    morph('blink',[('eye-left-closure',1),('eye-right-closure',1)])
    morph('open',[('mouth-open',1)] if CACHO else [('mouth-open',.6)])
    morph('smile',[('mouth-corner-puller',1)])
    morph('angry',[('eyebrows-left-down',1),('eyebrows-right-down',1)])
# ---------- quitar lo auxiliar y lo que tapa la toalla ----------
for m in list(a.modifiers):
    if m.type=='MASK': a.modifiers.remove(m)
bm=bmesh.new();bm.from_mesh(a.data)
bm.verts.ensure_lookup_table()
lo,hi=bot+.045,top-.03
kill=[v for v in bm.verts if not isbody[v.index] or (lo<v.co.z<hi and abs(v.co.x)<.34 and not(abs(v.co.x)>.26 and v.co.z>.7 and False))]
hand={v.index for v in bverts if any(('Hand' in n or 'ForeArm' in n or 'Finger' in n or 'Thumb' in n) and w>.2 for n,w in weights(v))}
kill=[v for v in kill if v.index not in hand or not isbody[v.index]]
bmesh.ops.delete(bm,geom=kill,context='VERTS');bm.to_mesh(a.data);bm.free()
for g in list(a.vertex_groups):
    if g.name not in wnames:a.vertex_groups.remove(g)
# ---------- animaciones ----------
M='/tmp/jabon/mocap/'
acts=[]
if CACHO: acts=[bake(arm,M+'09_06.bvh',41,88,'run')]
elif KIND=='player': acts=[bake(arm,M+'35_17.bvh',61,90,'run'),bake(arm,M+'07_01.bvh',169,128,'walk')]
else: acts=[bake(arm,M+'07_01.bvh',169,128,'walk')]
arm.animation_data.action=None
for x in acts:
    t=arm.animation_data.nla_tracks.new();t.name=x.name;s=t.strips.new(x.name,0,x);
for pb in arm.pose.bones: pb.rotation_quaternion=(1,0,0,0);pb.location=(0,0,0)
if KIND=='extra':
    for o in list(bpy.data.objects):
        if o.type=='MESH' and o.name in('body','hair','towel'): 
            m=o.modifiers.new('dec','DECIMATE');m.ratio=.3 if o.name!='towel' else .4
        if o.name in('eyes','brows'): bpy.data.objects.remove(o)
# aplicar modificadores que no sean el esqueleto
for o in [o for o in bpy.data.objects if o.type=='MESH']:
    bpy.context.view_layer.objects.active=o
    for m in list(o.modifiers):
        if m.type in('SOLIDIFY','SUBSURF','DECIMATE') and not o.data.shape_keys: 
            while o.modifiers[0].name!=m.name: bpy.ops.object.modifier_move_up(modifier=m.name)
            bpy.ops.object.modifier_apply(modifier=m.name)
        elif m.type not in('ARMATURE',): o.modifiers.remove(m)
# unir por material
bpy.ops.object.select_all(action='DESELECT')
groups={}
for o in [o for o in bpy.data.objects if o.type=='MESH' and o.name!='body']: groups.setdefault(o.data.materials[0].name,[]).append(o)
for n,os_ in groups.items():
    for o in os_:
        for l in o.data.uv_layers: l.name='UVMap'
        if not o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
    with bpy.context.temp_override(active_object=os_[0],selected_editable_objects=os_,selected_objects=os_):
        if len(os_)>1: bpy.ops.object.join()
    os_[0].name=n
print('MESHES',[(o.name,sum(len(p.vertices)-2 for p in o.data.polygons)) for o in bpy.data.objects if o.type=='MESH'])
bpy.ops.wm.save_as_mainfile(filepath=f'/tmp/jabon/bl/{KIND}.blend')
bpy.ops.export_scene.gltf(filepath=f'/tmp/jabon/work/{KIND}.glb',export_format='GLB',export_yup=True,export_skins=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_morph=True,export_morph_normal=False,export_image_format='NONE',export_all_influences=False,export_force_sampling=False)
