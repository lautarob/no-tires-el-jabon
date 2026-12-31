import sys;sys.path.insert(0,__file__.rsplit('/',1)[0])
try: from base import *
except ImportError: from prev import *
from mathutils import Vector,Matrix,Quaternion
import bmesh
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.preferences.addon_enable(module=P)
a=H.create_human(macro_detail_dict=macro(muscle=.62,weight=.48,height=.5,age=.48));T.bake_targets(a)
arm=H.add_builtin_rig(a,'default')
B=arm.pose.bones
print([b.name for b in B if b.name.endswith('.L') and ('finger' in b.name or 'wrist' in b.name or 'lowerarm' in b.name or 'meta' in b.name)])
rest={b.name:b.bone.matrix_local.copy() for b in B}
def h(n): return arm.data.bones[n].head_local.copy()
def t(n): return arm.data.bones[n].tail_local.copy()
wrist=h('wrist.L'); f=(h('finger3-1.L')-wrist).normalized()
side=(h('finger2-1.L')-h('finger5-1.L')).normalized() # del menique al indice
nrm=f.cross(side).normalized() # normal de la palma o del dorso
thumb=t('finger1-3.L')
if (thumb-wrist).dot(nrm)<0: nrm=-nrm # el pulgar cae hacia el lado de la palma
side=(side-f*side.dot(f)).normalized()
def turn(n,axis,ang): # gira en ejes de la armadura alrededor de la cabeza del hueso
    b=B[n]; b.rotation_mode='QUATERNION'
    R=rest[n].to_quaternion(); b.rotation_quaternion=(R.inverted()@Quaternion(axis,ang)@R)@b.rotation_quaternion
curlax=f.cross(nrm).normalized() # lleva los dedos hacia la palma
def pose(c,spread,thumbc):
    for b in B:b.rotation_mode='QUATERNION';b.rotation_quaternion=(1,0,0,0)
    for i,(k,s) in enumerate(((2,.55),(3,.1),(4,-.35),(5,-.9))):
        for j,w in((1,.55),(2,1.0),(3,.8)): turn(f'finger{k}-{j}.L',curlax,c*w*(1+.10*i))
        turn(f'finger{k}-1.L',nrm,spread*s)
    turn('finger1-1.L',curlax,-thumbc*.2);turn('finger1-2.L',side,-thumbc*.35);turn('finger1-3.L',side,-thumbc*.4)
    bpy.context.view_layer.update()
def evalv():
    d=bpy.context.evaluated_depsgraph_get();e=a.evaluated_get(d);m=e.to_mesh();v=[x.co.copy() for x in m.vertices];e.to_mesh_clear();return v
for m in a.modifiers:
    if m.type=='MASK': m.show_viewport=False
pose(.30,.12,.3);v0=evalv();pose(.75,.02,1.0);v1=evalv()
# marco de la mano: -x hacia el pulgar, y palma arriba, z hacia atras (three: -z adelante)
gi={g.index:g.name for g in a.vertex_groups}
def wt(v,keys): return sum(x.weight for x in v.groups if gi[x.group].endswith('.L') and any(k in gi[x.group] for k in keys))
isb={g.name:g.index for g in a.vertex_groups}['body']
keep={v.index for v in a.data.vertices if any(x.group==isb for x in v.groups) and wt(v,('finger','wrist','metacarpal','lowerarm'))>.5}
org=wrist+f*.05
def fr(p):
    q=p-org; return Vector((-q.dot(side),q.dot(nrm),-q.dot(f)))
def bend(p): # el antebrazo baja y se abre desde la muneca
    c=Vector((0,-.012,.05)); q=p-c; k=max(0,min(1,(p.z-.035)/.05)); k=k*k*(3-2*k)
    R=Quaternion((1,0,0),math.radians(30)*k)@Quaternion((0,1,0),math.radians(-9)*k)
    return c+R@q if k>0 else p
bm=bmesh.new();bm.from_mesh(a.data);bm.verts.ensure_lookup_table()
for l in list(bm.verts.layers.shape): bm.verts.layers.shape.remove(l)
bm.verts.ensure_lookup_table()
pid=bm.verts.layers.int.new('pid')
for v in bm.verts:
    v[pid]=v.index
    if v.index in keep: v.co=bend(fr(v0[v.index]))
bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index not in keep],context='VERTS')
order=[v[pid] for v in bm.verts];curl=[bend(fr(v1[i])) for i in order]
me=bpy.data.meshes.new('hand');bm.to_mesh(me);bm.free()
o=bpy.data.objects.new('hand',me);bpy.context.scene.collection.objects.link(o)
def sub(src,name):
    x=src.copy();x.data=src.data.copy();bpy.context.scene.collection.objects.link(x)
    if x.data.shape_keys:x.shape_key_clear()
    m=x.modifiers.new('s','SUBSURF');m.levels=m.render_levels=1;bpy.context.view_layer.update()
    d=bpy.context.evaluated_depsgraph_get();r=bpy.data.meshes.new_from_object(x.evaluated_get(d));bpy.data.objects.remove(x);return r
A=sub(o,'A')
o2=o.copy();o2.data=o.data.copy();bpy.context.scene.collection.objects.link(o2);o2.shape_key_clear()
for i,c in enumerate(curl): o2.data.vertices[i].co=c
C=sub(o2,'C')
F=bpy.data.objects.new('hand',A);bpy.context.scene.collection.objects.link(F)
F.shape_key_add(name='Basis');k=F.shape_key_add(name='curl')
for i,v in enumerate(C.vertices):k.data[i].co=v.co
uv=[l.uv.copy() for l in A.uv_layers[0].data]
print('UV',min(u.x for u in uv),max(u.x for u in uv),min(u.y for u in uv),max(u.y for u in uv))
A.materials.clear();mt=bpy.data.materials.new('hand');A.materials.append(mt)
for p in A.polygons:p.use_smooth=True
for x in list(bpy.data.objects):
    if x is not F: bpy.data.objects.remove(x)
# de ejes three (y arriba) a blender (z arriba) para que el exportador los devuelva
R=Matrix(((1,0,0),(0,0,-1),(0,1,0)))
for v in A.vertices:v.co=R@v.co
for kb in A.shape_keys.key_blocks:
    for d in kb.data:d.co=R@d.co
F.name='hand';print('MANO',len(A.polygons),F.dimensions)
bpy.ops.wm.save_as_mainfile(filepath='/tmp/jabon/bl/hand.blend')
bpy.ops.export_scene.gltf(filepath='/tmp/jabon/work/hand.glb',export_format='GLB',export_yup=True,export_morph=True,export_morph_normal=False,export_image_format='NONE',export_animations=False)
# vista previa
mt.use_nodes=True;t_=mt.node_tree;pp=t_.nodes['Principled BSDF'];im=t_.nodes.new('ShaderNodeTexImage');im.image=bpy.data.images.load('/tmp/jabon/work/player.png');t_.links.new(im.outputs[0],pp.inputs['Base Color']);pp.inputs['Roughness'].default_value=.45
s=bpy.context.scene;w=bpy.data.worlds.new('w');s.world=w;w.use_nodes=True;n=w.node_tree.nodes.new('ShaderNodeTexEnvironment');n.image=bpy.data.images.load('/tmp/jabon/tex/locker.hdr');w.node_tree.links.new(n.outputs[0],w.node_tree.nodes['Background'].inputs[0])
g=F.copy();s.collection.objects.link(g);g.scale.x=-1;F.location=(-.055,0,0);g.location=(.055,0,0);F.rotation_euler.y=.18;g.rotation_euler.y=-.18
s.render.engine='BLENDER_EEVEE';s.render.resolution_x=600;s.render.resolution_y=600
c=bpy.data.objects.new('c',bpy.data.cameras.new('c'));s.collection.objects.link(c);s.camera=c;c.data.lens=40;c.data.clip_start=.01
for i,cv in enumerate((0,1)):
    k.value=cv
    c.location=(0,-.36,.36);c.rotation_euler=(Vector((0,.05,0))-c.location).to_track_quat('-Z','Y').to_euler();s.render.filepath=f'/tmp/jabon/bl/h{i}.png';bpy.ops.render.render(write_still=True)
