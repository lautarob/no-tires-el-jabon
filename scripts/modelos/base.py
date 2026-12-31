import bpy,importlib,math,sys
P='bl_ext.user_default.mpfb'
H=importlib.import_module(P+'.services.humanservice').HumanService
T=importlib.import_module(P+'.services.targetservice').TargetService
def macro(**k):
    d=dict(gender=1.0,age=.55,muscle=1.0,weight=.6,proportions=.8,height=.6,cupsize=.5,firmness=.5,race=dict(asian=.33,caucasian=.34,african=.33)); d.update(k); return d
def targets(o,ts):
    for n,v in ts.items():
        p=T.target_full_path(n)
        assert p,n
        T.load_target(o,p,weight=v,name=n)
def lr(n,v): return {'l-'+n:v,'r-'+n:v}
MUSC={'torso-vshape-incr':1,'torso-muscle-pectoral-incr':1,'torso-muscle-dorsi-incr':1,'measure-shoulder-dist-incr':.8,'measure-bust-circ-incr':.5,'neck-scale-horiz-incr':.8,'chin-width-incr':.8,'chin-prominent-incr':.5,'chin-cleft-incr':1,'head-scale-horiz-decr':.3,'head-scale-vert-decr':.4,'head-scale-depth-decr':.3,
 **lr('upperarm-muscle-incr',1),**lr('upperarm-shoulder-muscle-incr',1),**lr('lowerarm-muscle-incr',1),**lr('upperarm-scale-depth-incr',.6),**lr('upperarm-scale-horiz-incr',.6),**lr('lowerarm-scale-horiz-incr',.4),**lr('lowerleg-muscle-incr',.8)}
