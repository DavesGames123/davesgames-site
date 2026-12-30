# Blender: the embankment scene from measured numbers. x right, y up, z toward the camera -> Blender (x,-z,y)
import bpy,json,math,sys,os
import numpy as np
D=os.path.dirname(os.path.abspath(__file__)); J=json.load(open(D+'/cams.json')); F=J['f']; CAM={q['i']:(np.array(q['R']),np.array(q['C'])) for q in J['frames']}
def ray(i,u,v,z):
    R,C=CAM[i]; q=np.array([(u-960)/F,-(v-540)/F,-1])@R; return C+q*((z-C[2])/q[2])
def rayw(i,u,v,y):
    R,C=CAM[i]; q=np.array([(u-960)/F,-(v-540)/F,-1])@R; return C+q*((y-C[1])/q[1])
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; COL=S.collection
MATS={}
def mat(n,c,rough=.8,rust=None,noise=.06,metal=0):
    if n in MATS: return MATS[n]
    m=bpy.data.materials.new(n); m.use_nodes=True; t=m.node_tree; b=t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    N=t.nodes.new; L=t.links.new; g=N('ShaderNodeNewGeometry'); ns=N('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value=.7; ns.inputs['Detail'].default_value=6; L(g.outputs['Position'],ns.inputs['Vector'])
    mr=N('ShaderNodeMapRange'); mr.inputs['To Min'].default_value=1-noise*2; mr.inputs['To Max'].default_value=1+noise*2; L(ns.outputs['Fac'],mr.inputs['Value']); out=mr.outputs['Result']
    if rust:
        s=N('ShaderNodeSeparateXYZ'); L(g.outputs['Position'],s.inputs[0]); fr=N('ShaderNodeMath'); fr.operation='PINGPONG'; fr.inputs[1].default_value=rust/2; L(s.outputs['Z'],fr.inputs[0])
        st=N('ShaderNodeMapRange'); st.inputs['From Min'].default_value=.02; st.inputs['From Max'].default_value=.05; st.inputs['To Min'].default_value=.62; st.inputs['To Max'].default_value=1; L(fr.outputs[0],st.inputs['Value'])
        mu=N('ShaderNodeMath'); mu.operation='MULTIPLY'; L(out,mu.inputs[0]); L(st.outputs['Result'],mu.inputs[1]); out=mu.outputs[0]
    mx=N('ShaderNodeVectorMath'); mx.operation='SCALE'; mx.inputs[0].default_value=c; L(out,mx.inputs['Scale']); L(mx.outputs[0],b.inputs['Base Color']); MATS[n]=m; return m
WHITE=mat('white plaster',(.80,.82,.78)); PALE=mat('pale green plaster',(.62,.70,.64)); RUST=mat('rusticated plaster',(.64,.71,.65),rust=.66)
CREAM=mat('cream plaster',(.72,.60,.38)); CREAMR=mat('cream rusticated',(.70,.58,.36),rust=.6); PINK=mat('ochre plaster',(.66,.50,.30)); TRIM=mat('cream trim',(.80,.72,.54))
PASS=mat('passage plaster',(.58,.50,.32)); PASSR=mat('passage rusticated',(.50,.45,.32),rust=.7)
GREEN=mat('green roof',(.13,.20,.10),.55); STONE=mat('granite',(.36,.28,.22),.85,noise=.18); ROAD=mat('road',(.22,.20,.18)); GLASS=mat('window glass',(.03,.045,.06),.12); FRAME=mat('window frame',(.55,.55,.5)); DARK=mat('dark',(.03,.03,.03))
STAT=mat('statue stone',(.45,.36,.25)); HULL=mat('hull white',(.75,.76,.72),.3); HULL2=mat('hull stripe',(.12,.15,.10),.4); FLAG=mat('red cloth',(.62,.03,.03),.9,noise=.12)
def mesh(name,V,Fc,m,comp,fam):
    me=bpy.data.meshes.new(name); me.from_pydata([(x,-z,y) for x,y,z in V],[],Fc); me.materials.append(m); o=bpy.data.objects.new(name,me); o['comp']=comp; o['fam']=fam; COL.objects.link(o); return o
class B:   # collects boxes into one named mesh
    def __init__(s,name,m,comp,fam): s.n,s.m,s.c,s.f,s.V,s.F=name,m,comp,fam,[],[]
    def box(s,x0,x1,y0,y1,z0,z1):
        k=len(s.V); s.V+=[(x,y,z) for x in(x0,x1) for y in(y0,y1) for z in(z0,z1)]; s.F+=[tuple(k+i for i in q) for q in((0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3))]; return s
    def prism(s,P,z0,z1):
        k=len(s.V); n=len(P); s.V+=[(x,y,z1) for x,y in P]+[(x,y,z0) for x,y in P]; s.F+=[tuple(range(k,k+n)),tuple(range(k+2*n-1,k+n-1,-1))]+[(k+i,k+n+i,k+n+(i+1)%n,k+(i+1)%n) for i in range(n)]; return s
    def cyl(s,cx,cz,r,y0,y1,r1=None,n=28):
        k=len(s.V); r1=r if r1 is None else r1
        for y,q in((y0,r),(y1,r1)): s.V+=[(cx+q*math.cos(2*math.pi*i/n),y,cz+q*math.sin(2*math.pi*i/n)) for i in range(n)]
        s.F+=[(k+i,k+(i+1)%n,k+n+(i+1)%n,k+n+i) for i in range(n)]+[tuple(range(k,k+n)),tuple(range(k+n,k+2*n))]; return s
    def end(s): return mesh(s.n,s.V,s.F,s.m,s.c,s.f)
def arc(cx,hw,ys,h,n=20): return [(cx+hw*math.cos(math.pi*i/n),ys+h*math.sin(math.pi*i/n)) for i in range(n+1)]
def facade(name,x0,x1,y0,y1,z,ops,m,comp,depth=.4,side=None,through=False):
    # ops: dict(cx,w,y0,y1,h) h>0 = arch rise. A wall with real openings, reveals and glass.
    f=(lambda x,y,q:(x,y,q)) if side is None else (lambda x,y,q:(side+q-z,y,x))    # side: wall runs along z at x=side
    xs=sorted({x0,x1,*[o['cx']-o['w']/2 for o in ops],*[o['cx']+o['w']/2 for o in ops]}); ys=sorted({y0,y1,*[o['y0'] for o in ops],*[o['y1'] for o in ops]})
    xs=[x for x in xs if x0<=x<=x1]; ys=[y for y in ys if y0<=y<=y1]; V=[];Fc=[]
    def q(*p): k=len(V); V.extend(f(*a) for a in p); Fc.append(tuple(range(k,k+len(p))))
    for a,b in zip(xs,xs[1:]):
        for c,d in zip(ys,ys[1:]):
            mx,my=(a+b)/2,(c+d)/2
            if not any(abs(mx-o['cx'])<o['w']/2 and o['y0']<my<o['y1'] for o in ops): q((a,c,z),(b,c,z),(b,d,z),(a,d,z))
    for o in ops:
        hw=o['w']/2; cx=o['cx']; h=o.get('h',0); ys_=o['y1']-h; A=arc(cx,hw,ys_,h) if h else [(cx+hw,o['y1']),(cx-hw,o['y1'])]
        P=[(cx-hw,o['y0']),(cx+hw,o['y0'])]+A
        if h:
            for (ax,ay),(bx,by) in zip(A,A[1:]): q((ax,ay,z),(ax,o['y1'],z),(bx,o['y1'],z),(bx,by,z))
        for a,b in zip(P,P[1:]+P[:1]): q((*a,z),(*b,z),(*b,z-depth),(*a,z-depth))
    mesh(name,V,Fc,m,comp,'wall')
    if through: return
    for i,o in enumerate(ops):
        if o.get('blind'): V=[f(x,y,z-.15) for x,y in [(o['cx']-o['w']/2,o['y0']),(o['cx']+o['w']/2,o['y0'])]+(arc(o['cx'],o['w']/2,o['y1']-o['h'],o['h']) if o.get('h') else [(o['cx']+o['w']/2,o['y1']),(o['cx']-o['w']/2,o['y1'])])]; mesh(f'{name} blind {i}',V,[tuple(range(len(V)))],m,comp,'panel'); continue
        hw=o['w']/2; cx=o['cx']; h=o.get('h',0); P=[(cx-hw,o['y0']),(cx+hw,o['y0'])]+(arc(cx,hw,o['y1']-h,h) if h else [(cx+hw,o['y1']),(cx-hw,o['y1'])])
        ob=mesh(f"{o.get('n',name+' window')} {i+1:02d}",[f(x,y,z-depth+.02) for x,y in P],[tuple(range(len(P)))],GLASS,comp,'window')
        g=B(f"{o.get('n',name+' window')} frame {i+1:02d}",FRAME,comp,'window'); t=.05
        def bar(a,b,c,d):
            if side is None: g.box(a,b,c,d,z-depth+.02,z-depth+.09)
            else: g.box(side-depth+.02,side-depth+.09,c,d,a,b)
        bar(cx-t,cx+t,o['y0'],o['y1']-.02)
        ny=o.get('ny',4 if o['y1']-o['y0']>2.5 else 2)
        for j in range(1,ny): yy=o['y0']+(o['y1']-o['y0'])*j/ny; hh=hw if not h or yy<o['y1']-h else hw*math.sqrt(max(0,1-((yy-o['y1']+h)/h)**2)); bar(cx-hh,cx+hh,yy-t*.7,yy+t*.7)
        bar(cx-hw,cx-hw+.09,o['y0'],o['y1']-h); bar(cx+hw-.09,cx+hw,o['y0'],o['y1']-h); g.end()
BAY=4.886; ST=-11.1; WAT=-12.75; LOD=os.environ.get('LOD','full')
def generic(n,a,b,z,e,m,c,back=-20,s0=2.62):
    k=max(1,int((b-a)//s0)); s=(b-a)/k; X=[a+s*(i+.5) for i in range(k)]; H=e-ST; ops=[dict(cx=x,w=1.15,y0=ST+H*p,y1=ST+H*q,ny=3) for x in X for p,q in((.80,.885),(.53,.68),(.30,.42),(.06,.19))]
    facade(n,a,b,ST,e-.6,z,ops,m,c,.3); B(n+' body',m,c,'wall').box(a,a+.1,ST,e,back,z).box(b-.1,b,ST,e,back,z).end(); B(n+' courses',TRIM,c,'course').box(a,b,ST+H*.74,ST+H*.75,z-.05,z+.25).box(a,b,ST+H*.47,ST+H*.485,z-.05,z+.3).box(a,b,ST+H*.25,ST+H*.26,z-.05,z+.3).box(a,b,e-.6,e,z-.2,z+.9).end(); B(n+' roof',GREEN,c,'roof').box(a,b,e,e+.3,back,z+.8).end()
def theatre():
    c='theatre'
    if LOD=='one': generic('theatre',-12.8,50,0,11,WHITE,c); generic('annex',50,56.8,-6.5,11,WHITE,c); return
    if LOD=='mass':
        B('theatre mass',WHITE,c,'mass').box(-12.8,50,ST,10.9,-22,.7).end(); B('annex mass',WHITE,c,'mass').box(50,56.8,ST,2,-22,-6.5).end(); B('drum mass',WHITE,c,'mass').cyl(48,-14,8,ST,11).end(); return
    xs=[BAY*k for k in range(9)]; up=[];lo=[]
    for k,x in enumerate(xs):
        up+=[dict(cx=x,w=1.25,y0=6.63,y1=8.04,n='attic window'),dict(cx=x,w=1.3,y0=0,y1=3.46,n='main window',ny=5)]
        lo+=[dict(cx=x-.2,w=2.9,y0=-3.25,y1=-1.72,h=1.45,n='lunette',ny=1)]
        lo+=[dict(cx=x-.2,w=1.35,y0=-7.47,y1=-4.12,n='ground window',ny=5)] if k!=1 else [dict(cx=x-.2,w=1.9,y0=ST,y1=-4.1,n='door')]
    facade('main wall upper',-3,41.2,-.88,9.3,0,up,PALE,c); facade('main wall lower',-3,41.2,ST,-.88,0,lo,RUST,c)
    for n,a,b,x in(('west',41.2,50,46.05),('east',-12.8,-3,-7.4)):
        nx=2.72; u=[dict(cx=x,w=1.35,y0=6.71,y1=8.37,n=n+' attic window'),dict(cx=x,w=1.4,y0=.02,y1=3.47,n=n+' main window',ny=5)]+[dict(cx=x+s*nx,w=1.25,y0=.15,y1=3.4,h=.62,blind=1) for s in(-1,1)]
        l=[dict(cx=x-.1,w=2.9,y0=-3.25,y1=-1.72,h=1.45,n=n+' lunette',ny=1),dict(cx=x-.1,w=1.4,y0=-7.46,y1=-4.24,n=n+' ground window',ny=5)]
        facade(n+' pavilion upper',a,b,-.88,9.3,.7,u,PALE,c); facade(n+' pavilion lower',a,b,ST,-.88,.7,l,RUST,c)
        B(n+' pavilion returns',PALE,c,'wall').box(a,a+.02,ST,9.3,-.5,.7).box(b-.02,b,ST,9.3,-.5,.7).end()
        for s in(-1,1):
            g=B(f'{n} statue {s}',STAT,c,'statue'); q=x+s*nx; g.cyl(q,.72,.34,.35,1.9,.26,12).cyl(q,.72,.36,1.9,2.6,.2,12).cyl(q,.72,.17,2.65,3.0,.13,10).end()
            B(f'{n} roundel {s}',WHITE,c,'roundel').prism([(q+.62*math.cos(t/12*math.pi),7.4+.62*math.sin(t/12*math.pi)) for t in range(24)],.68,.8).end(); B(f'{n} bust {s}',STAT,c,'roundel').prism([(q+.42*math.cos(t/10*math.pi),7.4+.45*math.sin(t/10*math.pi)) for t in range(20)],.78,.95).end()
        B(n+' band',WHITE,c,'band').box(a,b,5.95,6.2,.6,.95).end()
    for k,x in enumerate(xs+[46.05,-7.4]):
        z=0 if k<9 else .7; B(f'pediment {k+1:02d}',WHITE,c,'pediment').prism([(x-1.65,4.5),(x+1.65,4.5),(x,5.3)],z-.05,z+.5).box(x-1.65,x+1.65,4.3,4.5,z-.05,z+.6).box(x-1.3,x-.85,3.55,4.3,z,z+.3).box(x+.85,x+1.3,3.55,4.3,z,z+.3).box(x-.95,x-.68,0,3.5,z,z+.13).box(x+.68,x+.95,0,3.5,z,z+.13).box(x-.95,x+.95,3.46,3.7,z,z+.13).box(x-1.0,x+1.0,-.18,0,z,z+.25).end()
        P=arc(x-.2,1.75,-3.25,1.72); Q=arc(x-.2,1.5,-3.25,1.5); g=B(f'lunette surround {k+1:02d}',WHITE,c,'surround')
        for i in range(len(P)-1): g.prism([P[i],P[i+1],Q[i+1],Q[i]],z,z+.13)
        g.box(x-.42,x+.02,-1.7,-1.05,z,z+.32).end()
        if k<9: B(f'panel band {k+1:02d}',WHITE,c,'band').box(x-1.7,x+1.7,5.62,5.78,-.02,.12).box(x-1.7,x+1.7,6.05,6.2,-.02,.12).end()
    for k in range(9):
        x=BAY*(k-.5); B(f'column {k+1:02d}',WHITE,c,'column').cyl(x,.1,.80,-.7,-.35).cyl(x,.1,.68,-.35,7.75,.6).cyl(x,.1,.62,7.75,8.75,.92,12).box(x-.9,x+.9,8.75,8.98,-.1,1.0).end()
    B('string course',WHITE,c,'course').box(-3,41.2,-1.05,-.7,-.05,.98).box(41.2,50.3,-1.05,-.7,.6,1.1).box(-13.1,-3,-1.05,-.7,.6,1.1).box(50,50.35,-1.05,-.7,-6.5,.7).end()
    g=B('course brackets',WHITE,c,'course'); [g.box(x-.12,x+.12,-1.45,-1.05,0,.5) for x in np.arange(-2.4,41,2.443)]; g.end()
    B('lower course',WHITE,c,'course').box(-3,41.2,-3.7,-3.35,-.05,.18).box(41.2,50.2,-3.7,-3.35,.6,.88).box(-13,-3,-3.7,-3.35,.6,.88).box(50,50.2,-3.7,-3.35,-6.5,.7).end()
    B('plinth',STONE,c,'course').box(-3,41.2,ST,-8.9,-.05,.12).box(41.2,50.1,ST,-8.9,.6,.82).box(-12.9,-3,ST,-8.9,.6,.82).end()
    B('entablature',WHITE,c,'cornice').box(-3,41.2,8.98,9.75,-.1,.85).box(-12.9,50.1,9.3,9.95,-.1,.8).box(-13.2,50.4,9.95,10.2,-1,1.05).box(-13.6,50.9,10.42,10.75,-7,1.6).box(-13.7,51,10.75,10.9,-7,1.75).end()
    g=B('dentils',WHITE,c,'cornice'); [g.box(x,x+.26,10.2,10.42,-.1,1.3) for x in np.arange(-13.1,50.3,.52)]; [g.box(50,50.7,10.2,10.42,z,z+.26) for z in np.arange(-6.4,.6,.52)]; g.end()
    B('green eave',GREEN,c,'roof').box(-13.8,51.1,10.9,11.35,-7,1.85).end(); mesh('roof',[(-13.7,10.9,1.75),(51,10.9,1.75),(51,10.9,-7),(47,12.6,-6),(-9,12.6,-6),(-13.7,10.9,-22),(47,12.6,-20),(-9,12.6,-20)],[(0,1,3,4),(1,2,3),(0,4,7,5),(4,3,6,7)],GREEN,c,'roof')
    g=B('chimneys',WHITE,c,'chimney')
    for a,b,h in((24.8,26.1,14.2),(27,29.6,13.5),(30.9,32.2,14.2),(35.1,36.2,14.2),(39.6,41.2,13.6),(42.7,44.2,14.1),(-10.3,-8.9,14.1),(-13,-11,13.2),(.5,1.4,13.7),(2.8,4.4,13.2),(14.6,16,13.5),(18.7,19.8,14),(21,23,13.4)): g.box(a,b,11,h,-5.2,-3.8)
    g.end()
    so=[dict(cx=-2.9,w=1.3,y0=0,y1=3.46,blind=1),dict(cx=-2.9,w=1.3,y0=6.7,y1=8.3,blind=1),dict(cx=-2.9,w=1.5,y0=-3.25,y1=-1.6,h=.75,blind=1),dict(cx=-2.9,w=1.3,y0=-7.5,y1=-4.2,blind=1)]
    facade('side wall',-6.5,.7,ST,10.2,0,so,WHITE,c,side=50); B('side pediment',WHITE,c,'pediment').box(50,50.4,4.3,4.5,-4.5,-1.3).box(50,50.25,5.95,6.2,-6.5,.7).end()
    facade('annex wall',50,56.8,ST,1.9,-6.5,[dict(cx=54.2,w=.9,y0=-.5,y1=1.0,n='annex upper window'),dict(cx=54.2,w=2.5,y0=-3.5,y1=-2.2,h=1.25,n='annex lunette',ny=1),dict(cx=54.25,w=1.3,y0=-7.6,y1=-4.4,n='annex window',ny=5)],WHITE,c)
    g=B('annex balustrade',WHITE,c,'balustrade').box(50,57,1.9,2.05,-6.7,-6.2).box(50,57,2.7,2.85,-6.7,-6.2); [g.cyl(x,-6.45,.1,2.05,2.7,n=8) for x in np.arange(50.3,56.9,.38)]; g.end()
    B('annex return',WHITE,c,'wall').box(56.7,56.8,ST,1.9,-15,-6.5).box(50,56.8,1.7,1.9,-15,-6.5).end()
    B('drum',WHITE,c,'drum').cyl(47.6,-17,8,ST,9.6,n=72).cyl(47.6,-17,8.3,8.9,9.15,n=72).cyl(47.6,-17,8.75,9.7,10.3,n=72).cyl(47.6,-17,8.2,10.3,11.9,7.6,n=72).end(); B('drum roof',GREEN,c,'roof').cyl(47.6,-17,7.8,11.9,12.5,1,n=48).end()
def passage():
    c='passage'
    if LOD=='one': generic('passage',50,77.2,-15,4.9,PASS,c); return
    if LOD=='mass': B('passage mass',PASS,c,'mass').box(56.8,77.2,-3.2,4.8,-22,-15).box(56.8,57.6,ST,-3.2,-22,-15).box(70.4,77.2,ST,-3.2,-22,-15).end(); return
    facade('passage upper wall',50,77.2,-1.2,4.4,-15,[dict(cx=56.35+3.65*k,w=1.6,y0=-.94,y1=3.51,h=.8,n='passage window',ny=5) for k in range(6)],PASS,c,.5)
    facade('passage lower wall',50,77.2,ST,-1.2,-15,[dict(cx=63.9,w=12.8,y0=ST,y1=-3.77,h=3.3),dict(cx=75,w=3.9,y0=ST,y1=-4.9)],PASSR,c,7,through=True)
    for k in range(6):
        g=B(f'passage surround {k+1}',TRIM,c,'surround'); x=56.35+3.65*k; P=arc(x,1.25,2.71,1.25);Q=arc(x,.8,2.71,.8)
        for i in range(len(P)-1): g.prism([P[i],P[i+1],Q[i+1],Q[i]],-15,-14.85)
        g.end(); B(f'passage balcony {k+1}',DARK,c,'balcony').box(x-.95,x+.95,-.95,.35,-14.95,-14.8).end()
    B('passage courses',TRIM,c,'course').box(50,77.2,-1.6,-1.2,-15,-14.7).box(50,77.2,-2.5,-2.3,-15,-14.85).box(50,77.2,4.4,4.65,-15.2,-14.6).box(50,77.4,4.65,4.9,-15.2,-14.2).end()
    mesh('passage roof',[(50,4.9,-14.1),(77.4,4.9,-14.1),(77.4,6.6,-18.5),(50,6.6,-18.5),(77.4,4.9,-23),(50,4.9,-23)],[(0,1,2,3),(3,2,4,5)],GREEN,c,'roof')
def right():
    c='old hermitage'; z=2.; r=lambda u,v:ray(60,u,v,z)
    x0=r(1366,400)[0]; Y=lambda v:r(1520,v)[1]
    if LOD=='one': generic('old hermitage',x0,145,z,Y(14),CREAM,c,-35); return
    if LOD=='mass': B('old hermitage mass',CREAM,c,'mass').box(x0,145,ST,Y(18),-35,z).end(); return
    w=[(1420,1460),(1505,1545),(1590,1632),(1695,1735),(1780,1822),(1870,1912)]; X=[(r(a,400)[0]+r(b,400)[0])/2 for a,b in w]; p=(X[5]-X[3])/2
    X+=[X[5]+p*(i+1) for i in range(11)]; W=1.75
    facade('old hermitage lower',x0,145,ST,Y(330),z,[dict(cx=x,w=W,y0=Y(470),y1=Y(372),h=W/2,n='arched window',ny=5) for x in X],CREAMR,c)
    facade('old hermitage upper',x0,145,Y(330),Y(18),z,[dict(cx=x,w=W*.92,y0=Y(285) if i!=1 else Y(300),y1=Y(202) if i!=1 else Y(186),h=0 if i!=1 else W*.46,n='upper window') for i,x in enumerate(X)]+[dict(cx=x,w=W*.8,y0=Y(144),y1=Y(101),n='attic window') for x in X],CREAM,c)
    B('old hermitage courses',TRIM,c,'course').box(x0-.2,145,Y(322),Y(308),z-.1,z+.45).box(x0-.2,145,Y(338),Y(330),z-.1,z+.25).box(x0-.4,145,Y(46),Y(34),z-.1,z+.5).box(x0-.9,145,Y(20),Y(8),-35,z+1.2).end()
    for i,x in enumerate(X):
        B(f'upper surround {i+1:02d}',TRIM,c,'surround').box(x-1.25,x+1.25,Y(172),Y(164),z,z+.45).box(x-1.05,x-.82,Y(290),Y(172),z,z+.12).box(x+.82,x+1.05,Y(290),Y(172),z,z+.12).box(x-1.15,x+1.15,Y(294),Y(287),z,z+.3).box(x-.95,x-.72,Y(148),Y(96),z,z+.1).box(x+.72,x+.95,Y(148),Y(96),z,z+.1).box(x-.95,x+.95,Y(98),Y(92),z,z+.15).box(x-.25,x+.25,Y(368),Y(346),z,z+.35).end()
    B('old hermitage flank',CREAM,c,'wall').box(x0,x0+.1,ST,Y(18),-35,z).end(); B('old hermitage roof',GREEN,c,'roof').box(x0-.5,145,Y(8),Y(8)+.5,-34,z).end()
def left():
    for n,a,b,m,e in(('left house A',-47,-12.9,CREAM,9.2),('left house B',-78,-47,PINK,8.4),('left house C',-125,-78,CREAM,8.8)):
        if LOD=='mass': B(n+' mass',m,'left row','mass').box(a,b,ST,e,-18,.5).end(); continue
        k=int((b-a)//2.62); s=(b-a)/k; X=[a+s*(i+.5) for i in range(k)]; ops=[dict(cx=x,w=1.15,y0=y0,y1=y1,ny=3) for x in X for y0,y1 in((4.9,6.6),(-.5,2.6),(-5.1,-2.7),(-10,-7.2))]
        facade(n,a,b,ST,e-.6,.5,ops,m,'left row',.3); B(n+' courses',TRIM,'left row','course').box(a,b,3.6,3.8,.45,.75).box(a,b,-1.7,-1.4,.45,.8).box(a,b,-6.2,-5.9,.45,.8).box(a,b,e-.6,e-.3,.3,1).box(a,b,e-.3,e,0,1.4).end()
        g=B(n+' heads',TRIM,'left row','surround'); [g.box(x-.85,x+.85,2.75,2.95,.5,.8) for x in X]; g.end(); B(n+' roof',GREEN,'left row','roof').box(a,b,e,e+.3,-17,1.3).end()
        g=B(n+' balcony',DARK,'left row','balcony'); g.box((a+b)/2-4,(a+b)/2+4,-1.5,-.3,.6,1.5).end()
def quay():
    c='quay'; B('quay wall',STONE,c,'quay').box(-160,61.3,-14,-9.93,21.7,22.4).end()
    if LOD!='mass': B('quay moulding',STONE,c,'quay').box(-160,61.3,-10.85,-10.65,22.3,22.6).box(-160,61.3,-9.98,-9.85,21.6,22.5).box(-160,61.3,-14,-12.5,22.3,22.9).end()
    B('canal houses',PINK,'left row','far').box(52,62.2,ST,3,-75,-24).box(70.6,90,ST,3,-75,-24).box(58,76,ST,-2.5,-95,-90).end()
    B('canal walls',STONE,c,'quay').box(58,61.6,-14,ST,-90,14).box(70.6,74,-14,ST,-90,14).end()
    B('road',ROAD,c,'road').box(-160,61.3,-14,ST,-30,21.8).box(70.9,170,-14,ST,-30,19.8).end()
    B('right quay',STONE,c,'quay').box(70.9,170,-14,-9.93,19.6,20.3).box(76.8,79.2,-14,-10.4,20.3,24).end()
    if LOD!='mass':
        g=B('landing steps',STONE,c,'steps'); [g.box(79.2,140,-14,-10.6-.3*i,20.2,21.2+.75*i) for i in range(6)]; g.end()
    # bridge
    n=30; top=lambda x:-8.86-1.05*((x-66.2)/5)**2; xs=[60.4+(71.6-60.4)*i/n for i in range(n+1)]; A=arc(66.2,3.75,-12.9,2.6,n)[::-1]
    for nm,o0,o1,z0,z1,m in(('bridge front',0,0,21.6,22.4,STONE),):
        g=B('bridge',STONE,'bridge','bridge'); P=[(x,top(x)) for x in xs]; low=[]
        for x in xs: d=1-((x-66.2)/3.75)**2; low.append((x,-14 if d<=0 else -12.9+2.6*math.sqrt(d)))
        for i in range(n):
            g.prism([low[i],low[i+1],P[i+1],P[i]],12,22.2)
        g.end()
        if LOD!='mass':
            g=B('bridge moulding',STONE,'bridge','bridge')
            for i in range(n): g.prism([(P[i][0],P[i][1]-.85),(P[i+1][0],P[i+1][1]-.85),(P[i+1][0],P[i+1][1]-.68),(P[i][0],P[i][1]-.68)],22.2,22.42).prism([(P[i][0],P[i][1]-.12),(P[i+1][0],P[i+1][1]-.12),P[i+1],P[i]],22.2,22.35)
            for i in range(n):
                a,b=A[i],A[i+1]; k=1.13; g.prism([a,b,(66.2+(b[0]-66.2)*k,-12.9+(b[1]+12.9)*k),(66.2+(a[0]-66.2)*k,-12.9+(a[1]+12.9)*k)],22.2,22.36)
            g.end(); B('bridge emblem',WHITE,'bridge','bridge').prism([(67.2+.32*math.cos(t/8*math.pi),-9.25+.32*math.sin(t/8*math.pi)) for t in range(16)],22.2,22.4).end()
BOATK={1:(1000,1320,556),15:(730,1050,592),34:(350,668,686),48:(-40,275,676)}
def boat():
    if LOD=='mass': return None
    root=bpy.data.objects.new('speedboat',None); COL.objects.link(root); L=6.6; before=set(bpy.data.objects)
    n=16; V=[];Fc=[]
    for lv,(y,s) in enumerate(((-.25,.35),(.35,.85),(.75,1.0),(.8,.9))):
        for sd in(-1,1):
            for i in range(n+1):
                t=i/n; w=1.05*s*(1-(1-min(1,t*2.2))**2.2 if t<.45 else 1); V.append((-L/2+(.0 if lv else .5)*(1-t)-(.35 if lv>1 else 0)*(1-t)+L*t,y+(.28*(1-t)**2 if lv>0 else 0),sd*w))
    r=lambda lv,sd,i:(lv*2+sd)*(n+1)+i
    for lv in range(3):
        for sd in(0,1):
            for i in range(n): Fc.append((r(lv,sd,i),r(lv,sd,i+1),r(lv+1,sd,i+1),r(lv+1,sd,i)))
    for i in range(n): Fc+=[(r(0,0,i),r(0,0,i+1),r(0,1,i+1),r(0,1,i)),(r(3,0,i),r(3,0,i+1),r(3,1,i+1),r(3,1,i))]
    for lv in range(3): Fc.append((r(lv,0,n),r(lv,1,n),r(lv+1,1,n),r(lv+1,0,n)))
    h=mesh('boat hull',V,Fc,HULL,'speedboat','boat'); B('boat stripe',HULL2,'speedboat','boat').box(-1.6,2.9,.32,.62,.93,1.0).end()
    B('boat windscreen',GLASS,'speedboat','boat').prism([(-1.1,.8),(-.55,.8),(-.35,1.35),(-.45,1.35)],-.7,.7).end(); B('boat console',HULL,'speedboat','boat').box(-.3,.3,.8,1.15,-.4,.4).box(-2,-1.4,.9,1.15,-.5,.5).end(); B('outboard motor',DARK,'speedboat','boat').box(3.22,3.55,.55,1.1,-.2,.2).box(3.28,3.45,-.3,.55,-.1,.1).end()
    B('flag staff',HULL,'speedboat','boat').cyl(-.35,0,.035,1.2,3.6).end()
    m=14;V=[(-.3+1.9*i/m,3.55-1.15*j/6-.28*(i/m)*1.2+.05*math.sin(i*.9),.16*math.sin(i*.75+j*.2)*(i/m+.2)) for i in range(m+1) for j in range(7)]
    mesh('flag',V,[(i*7+j,i*7+j+1,(i+1)*7+j+1,(i+1)*7+j) for i in range(m) for j in range(6)],FLAG,'speedboat','boat')
    for o in set(bpy.data.objects)-before: o.parent=root
    return root
def boat_pose(i):
    fs=sorted(BOATK); P=np.array([[(rayw(f,a,v,WAT)[0]+rayw(f,b,v,WAT)[0])/2,rayw(f,(a+b)/2,v,WAT)[2]] for f,(a,b,v) in sorted((f,BOATK[f]) for f in fs)]); return np.array([np.polyval(np.polyfit(fs,P[:,0],2),i),np.polyval(np.polyfit(fs,P[:,1],1),i)]),P
def water(t=0.):
    m=bpy.data.materials.new('river water'); m.use_nodes=True; q=m.node_tree; b=q.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(.010,.016,.016,1); b.inputs['Roughness'].default_value=.07; b.inputs['IOR'].default_value=1.33
    N=q.nodes.new;L=q.links.new; g=N('ShaderNodeNewGeometry'); ns=N('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value=2.6; ns.inputs['Detail'].default_value=4; L(g.outputs['Position'],ns.inputs['Vector']); bp=N('ShaderNodeBump'); bp.inputs['Strength'].default_value=.5; bp.inputs['Distance'].default_value=.16; L(ns.outputs['Fac'],bp.inputs['Height']); L(bp.outputs[0],b.inputs['Normal'])
    me=bpy.data.meshes.new('river'); o=bpy.data.objects.new('river',me); o['comp']='river'; o['fam']='water'; COL.objects.link(o); me.materials.append(m)
    d=o.modifiers.new('ocean','OCEAN'); d.geometry_mode='GENERATE'; d.repeat_x=9; d.repeat_y=5; d.resolution=11; d.viewport_resolution=11; d.spatial_size=40; d.wave_scale=.30; d.wave_scale_min=.02; d.choppiness=1.1; d.wind_velocity=4.2; d.wave_alignment=.35; d.wave_direction=math.radians(70); d.random_seed=4; d.time=t
    o.location=(-110,-122,WAT); o.name='river'; return o
def light(az=60,el=20,sun=6.6,sky=1.0):
    for o in [o for o in bpy.data.objects if o.type=='LIGHT']: bpy.data.objects.remove(o)
    a,e=math.radians(az),math.radians(el); d=np.array([math.sin(a)*math.cos(e),math.sin(e),math.cos(a)*math.cos(e)])
    from mathutils import Vector
    l=bpy.data.lights.new('sun','SUN'); l.energy=sun; l.angle=.009; w=max(0,min(1,(el-2)/30)); l.color=(1,.80+.15*w,.58+.32*w); o=bpy.data.objects.new('sun',l); o.rotation_euler=Vector((d[0],-d[2],d[1])).to_track_quat('Z','Y').to_euler(); COL.objects.link(o)
    W=bpy.data.worlds.get('sky') or bpy.data.worlds.new('sky'); S.world=W; W.use_nodes=True; t=W.node_tree; t.nodes.clear(); N=t.nodes.new;L=t.links.new
    tc=N('ShaderNodeTexCoord'); s=N('ShaderNodeSeparateXYZ'); L(tc.outputs['Generated'],s.inputs[0]); r=N('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.0; r.color_ramp.elements[1].position=.55
    r.color_ramp.elements[0].color=(.22,.42,.80,1) ; r.color_ramp.elements[1].color=(.04,.14,.50,1); L(s.outputs['Z'],r.inputs[0]); bg=N('ShaderNodeBackground'); bg.inputs[1].default_value=sky; hs=N('ShaderNodeHueSaturation'); L(r.outputs[0],hs.inputs['Color']); L(hs.outputs[0],bg.inputs[0]); lp=N('ShaderNodeLightPath'); mr=N('ShaderNodeMapRange'); mr.inputs['To Min'].default_value=sky*.50; mr.inputs['To Max'].default_value=sky*1.15; L(lp.outputs['Is Camera Ray'],mr.inputs['Value']); L(mr.outputs[0],bg.inputs[1]); m2=N('ShaderNodeMapRange'); m2.inputs['To Min'].default_value=.62; m2.inputs['To Max'].default_value=1.05; L(lp.outputs['Is Camera Ray'],m2.inputs['Value']); L(m2.outputs[0],hs.inputs['Saturation']); ou=N('ShaderNodeOutputWorld'); L(bg.outputs[0],ou.inputs[0])
    if el<8: r.color_ramp.elements[0].color=(.85,.50,.32,1); r.color_ramp.elements[1].color=(.06,.11,.30,1)
def camera(i=None,R=None,C=None,f=None):
    from mathutils import Matrix
    cm=bpy.data.cameras.new('cam'); o=bpy.data.objects.new('cam',cm); COL.objects.link(o); cm.sensor_width=36; cm.lens=(f or F)/1920*36; cm.clip_end=2000
    if i is not None: R,C=CAM[i]
    G=np.array([[1,0,0],[0,0,-1],[0,1,0]]); M=np.eye(4); M[:3,:3]=(R@G.T).T; M[:3,3]=G@C; o.matrix_world=Matrix(M.tolist()); S.camera=o; return o
def look(C,T,f=1400):
    C=np.array(C,float);T=np.array(T,float); b=C-T; b/=np.linalg.norm(b); r=np.cross([0,1,0],b); r/=np.linalg.norm(r); return camera(R=np.array([r,np.cross(b,r),b]),C=C,f=f)
def setup(w=960,h=540,spp=48,view='AgX',look_='AgX - High Contrast',exp=.02):
    S.render.engine='CYCLES'; p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices(); [setattr(d,'use',d.type=='METAL') for d in p.devices]; S.cycles.device='GPU'; S.cycles.samples=spp; S.cycles.use_denoising=True; S.cycles.max_bounces=5
    S.render.resolution_x,S.render.resolution_y=w,h; S.render.resolution_percentage=100; S.view_settings.view_transform=view; S.view_settings.exposure=exp
    try: S.view_settings.look=look_
    except Exception: pass
    S.render.image_settings.file_format='PNG'; S.render.use_persistent_data=True
def shoot(p): S.render.filepath=p; bpy.ops.render.render(write_still=True)
def build():
    theatre(); passage(); right(); left(); quay(); water(); return boat()
