import json,numpy as np,cv2,sys
from PIL import Image,ImageDraw,ImageFont
import warnings; warnings.filterwarnings('ignore')
from sweep import lift,px,P,J
O=sys.argv[1]+'/img/'; E=json.load(open('elements.json')); IOU=json.load(open('iou.json'))
F=lambda s,b=0:ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc',s,index=b)
def save(a,n,w=None,q=80,**k):
    im=a if isinstance(a,Image.Image) else Image.fromarray(a.astype('u1')); im=im.convert('RGB')
    if w: im=im.resize((w,round(im.height*w/im.width)),Image.LANCZOS)
    im.save(O+n+'.webp',quality=q,method=6,**k)
foot=np.array(Image.open('fr/f034.jpg').convert('RGB')); g=foot@np.array([.3,.59,.11]); grey=np.repeat((g*.55+100)[...,None],3,2)
COMP={'Hermitage Theatre':(226,102,43),'passage':(31,127,208),'Old Hermitage':(142,84,200),'bridge':(214,160,20),'speedboat':(210,40,60),'left house A':(58,154,63),'left house B':(20,160,150),'left house C':(120,140,40),'quay':(120,110,100)}
def tint(base,mask,c,a=.55): base[mask]=base[mask]*(1-a)+np.array(c)*a
# depth
save(Image.open('depth_f034.png'),'depth',640)
# segmentation: SAM masks of the components, then window and column instances
a=grey.copy(); Z=np.load('sam34.npz')
for k in Z: tint(a,Z[k],COMP[k.replace('_',' ')],.5)
inst=np.load('inst34.npy'); rng=np.random.default_rng(3); 
for k in np.unique(inst[inst>0]):
    m=inst==k; tint(a,m,rng.integers(60,255,3),.85); a[cv2.morphologyEx(m.astype('u1'),cv2.MORPH_GRADIENT,np.ones((2,2)))>0]=255
save(a,'masks',960)
# mesh ids of our scene
b=np.load('r/b34.npy'); mm=np.array(Image.open('r/id34.png').convert('RGB')).astype(int); d=(mm[...,0]//8)+(mm[...,1]//8)*32
clay=np.array(Image.open('r/clay34.png').convert('RGB').resize((1920,1080))).astype(float); sh=(clay.mean(2)/215).clip(.25,1.1)[...,None]; a=np.full((1080,1920,3),255.); bg=d==0
tab={t[0]:t for t in json.load(open('r/ids.json'))}; col={0:(236,240,244)}
import colorsys
for i,t in tab.items():
    h=(i*.61803)%1; col[i]=tuple(255*x for x in colorsys.hsv_to_rgb(h,.45,.98)) if t[2]!='river' else (190,205,216)
lut=np.zeros((1200,3)); 
for i,c in col.items(): lut[i]=c
a=lut[d]*np.where((d>0)[...,None],sh,1); save(a,'meshes',960)
# cameras plan: tracks, path, planes
W,H=1280,720; im=Image.new('RGB',(W,H),'white'); dr=ImageDraw.Draw(im); X=lambda x:150+(x+20)*8.6; Yp=lambda z:215+z*5.9
for n,x0,x1,z0,z1,c in (('Theatre',-12.8,50,-22,0,COMP['Hermitage Theatre']),('passage',50,77,-22,-15,COMP['passage']),('Old Hermitage',76.4,120,-30,2,COMP['Old Hermitage']),('quay',-40,61,21.7,22.4,COMP['quay']),('bridge',60.4,71.6,12,22.4,COMP['bridge'])):
    dr.rectangle([X(x0),Yp(z0),X(x1),Yp(z1)],fill=tuple(int(255-(255-q)*.28) for q in c),outline=c,width=3); 
    if n!='quay': dr.text((X((max(x0,-20)+min(x1,100))/2),Yp(min(z1,(z0+z1)/2))),n,fill=c,font=F(26),anchor='mm')
for x,y in J['pts']: dr.ellipse([X(x)-2,Yp(0)-2-abs(hash((x,y)))%5,X(x)+2,Yp(0)+2],fill=(20,20,20))
path=[(X(q['C'][0]),Yp(q['C'][2])) for q in J['frames']]
for q in J['frames'][::5]:
    R=np.array(q['R']);C=np.array(q['C'])
    pts=[(X(C[0]),Yp(C[2]))]+[(lambda v:(X(C[0]+v[0]*34),Yp(C[2]+v[2]*34)))((np.array([(u-960)/J['f'],0,-1])@R)) for u in(0,1920)]; dr.line([pts[1],pts[0],pts[2]],fill=(150,150,170),width=2)
dr.line(path,fill=(200,30,60),width=6); dr.text((path[-1][0]+16,path[-1][1]-8),'camera path, 11.8 s',fill=(200,30,60),font=F(26)); save(im,'cameras',960,88)
# tracked points on the footage
a=Image.fromarray(foot); dr=ImageDraw.Draw(a); R,C=P[34]
for x,y in J['pts']:
    u,v=px(34,np.array([x,y,0.]))[0]
    if 0<u<1920 and 0<v<1080: dr.ellipse([u-4,v-4,u+4,v+4],fill=(255,210,0),outline=(0,0,0))
save(a,'tracks',960)
# facade rectified to metres, with measured boxes
x0,x1,y0,y1,s=-14.5,51.5,-10.5,11.5,24; gx,gy=np.meshgrid(np.arange(x0,x1,1/s),np.arange(y1,y0,-1/s)); w=px(34,np.c_[gx.ravel(),gy.ravel(),np.zeros(gx.size)]).astype('f4').reshape(*gx.shape,2); rect=cv2.remap(foot,w[...,0],w[...,1],cv2.INTER_CUBIC,borderValue=(255,255,255)); rm=cv2.remap(inst.astype('f4'),w[...,0],w[...,1],cv2.INTER_NEAREST)
a=Image.fromarray(rect); dr=ImageDraw.Draw(a); meas={'window':[], 'column':[]}
for k in np.unique(rm[rm>0]).astype(int):
    ys,xs=np.where(rm==k); e=E[k-1]; c=(0,130,230) if e['fam']=='window' else (226,80,20)
    if len(ys)<40: continue
    bx=[np.percentile(xs,1),np.percentile(ys,1),np.percentile(xs,99),np.percentile(ys,99)]; dr.rectangle(bx,outline=c,width=3); meas[e['fam']].append((e['name'].split(' / ')[1],x0+(bx[0]+bx[2])/2/s,y1-(bx[1]+bx[3])/2/s,(bx[2]-bx[0])/s,(bx[3]-bx[1])/s))
save(a,'facade',1400,82); main=sorted([m for m in meas['window'] if m[0].startswith('main window')],key=lambda m:m[1]); xs=np.array([m[1] for m in main]); k=np.arange(len(xs)); p=np.polyfit(k,xs,1); r=xs-np.polyval(p,k)
print('main windows',len(xs),'spacing',p,'residual rms cm',100*np.sqrt((r**2).mean()),'w,h',np.median([m[3] for m in main]),np.median([m[4] for m in main])); cw=sorted([m for m in meas['column']],key=lambda m:m[1]); print('columns',len(cw),np.polyfit(np.arange(len(cw)),[m[1] for m in cw],1),'w',np.median([m[3] for m in cw])); print('windows',len(meas['window']))
json.dump(dict(spacing=float(p[0]),x0=float(p[1]),resCm=float(100*np.sqrt((r**2).mean())),nMain=len(xs),nWin=len(meas['window']),nCol=len(cw),winW=float(np.median([m[3] for m in main])),winH=float(np.median([m[4] for m in main]))),open('facade.json','w'))
