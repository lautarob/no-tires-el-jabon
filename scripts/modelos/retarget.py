import bpy,math,numpy as np
from mathutils import Matrix,Quaternion,Vector,Euler
C=Matrix(((1,0,0),(0,0,-1),(0,1,0))) # bvh (y arriba, z frente) -> blender (z arriba, -y frente)
def parse(f):
    names=[];par={};off={};stack=[];end=None;inend=False
    head,mot=open(f).read().split('MOTION')
    for l in head.split('\n'):
        w=l.split()
        if not w: continue
        if w[0] in('ROOT','JOINT'): cur=w[1];names.append(cur);par[cur]=stack[-1] if stack else None
        elif w[0]=='End': cur='END_'+stack[-1];par[cur]=stack[-1]
        elif w[0]=='{': stack.append(cur)
        elif w[0]=='}': stack.pop()
        elif w[0]=='OFFSET': off[cur]=Vector(map(float,w[1:4]))
    L=mot.strip().split('\n'); m=np.array([list(map(float,x.split())) for x in L[2:]])
    return names,par,off,m
def globals_(names,par,row):
    G={};i=3
    for n in names:
        z,y,x=[math.radians(v) for v in row[i:i+3]];i+=3
        R=Matrix.Rotation(z,3,'Z')@Matrix.Rotation(y,3,'Y')@Matrix.Rotation(x,3,'X')
        G[n]=(G[par[n]]@R) if par[n] else R
    return {n:(C@g@C.transposed()).to_quaternion() for n,g in G.items()}
SKIP={'LHipJoint','RHipJoint','LThumb','RThumb','LeftFingerBase','RightFingerBase','LeftHandFinger1','RightHandFinger1','LeftHand','RightHand'}
def bake(arm,f,start,period,name,unit=.056,steps=24,blend=.22,arms=1.0):
    names,par,off,m=parse(f)
    child={}
    for n in list(off):
        p=par.get(n)
        if p and off[n].length>1e-4 and p not in child: child[p]=n
    child['Spine1']='Neck';child['Hips']='Spine' 
    rest={b.name:b.matrix_local.copy() for b in arm.data.bones}
    # yaw medio para que mire al frente
    act=bpy.data.actions.new(name); arm.animation_data_create(); arm.animation_data.action=act
    for pb in arm.pose.bones: pb.rotation_mode='QUATERNION'
    def frame(t):
        i=int(math.floor(t));k=t-i
        a=globals_(names,par,m[i]);b=globals_(names,par,m[min(i+1,len(m)-1)])
        return {n:a[n].slerp(b[n],k) for n in names}, Vector(m[i][:3]).lerp(Vector(m[min(i+1,len(m)-1)][:3]),k)
    f0=[frame(start+period*s/steps) for s in range(steps)]
    fwd=sum((q['Hips']@Vector((0,-1,0)) for q,_ in f0),Vector()); yaw=math.atan2(fwd.x,-fwd.y); Y=Quaternion((0,0,1),-yaw)
    ymean=sum(p.y for _,p in f0)/steps; prev={}
    keys=[]
    for s in range(steps+1):
        u=(s%steps)/steps
        q,p=frame(start+period*u)
        if u>1-blend: # funde el final con lo anterior al inicio para cerrar el ciclo
            k=(u-(1-blend))/blend;k=k*k*(3-2*k)
            q2,p2=frame(start+period*(u-1)); q={n:q[n].slerp(q2[n],k) for n in q}; p=p.lerp(p2,k)
        W={}
        for b in arm.data.bones: # padres primero
            R=rest[b.name].to_quaternion(); pr=b.parent
            if b.name in SKIP or b.name not in q:
                W[b.name]=(W[pr.name]@rest[pr.name].to_quaternion().inverted()@R) if pr else R; 
                continue
            A=Quaternion()
            if b.name in child:
                d=(C@off[child[b.name]]).normalized()
                c=[x for x in b.children if x.name==child[b.name]]
                e=((c[0].head_local if c else b.tail_local)-b.head_local).normalized()
                if any(k in b.name for k in('Arm','Leg','Foot','ForeArm')): A=e.rotation_difference(d)
                if 'Foot' in b.name: A=Quaternion()
            W[b.name]=Y@q[b.name]@A@R
        loc=Vector((0,0,(p.y-ymean)*unit))
        for b in arm.data.bones:
            pr=b.parent;R=rest[b.name].to_quaternion()
            base=(rest[pr.name].to_quaternion().inverted()@R) if pr else R
            wp=W[pr.name] if pr else Quaternion()
            L=base.inverted()@wp.inverted()@W[b.name]
            if b.name in prev and prev[b.name].dot(L)<0: L.negate()
            prev[b.name]=L.copy()
            pb=arm.pose.bones[b.name]; pb.rotation_quaternion=L; pb.keyframe_insert('rotation_quaternion',frame=s)
            if not pr: pb.location=R.inverted()@loc; pb.keyframe_insert('location',frame=s)
    act.use_fake_user=True
    return act
