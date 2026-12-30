import json,sys,numpy as np
from PIL import Image
from concurrent.futures import ThreadPoolExecutor as X
P=sys.argv[1]; O=P+'/img/'
def sv(im,n,w,q=78,**k):
    im=im.convert('RGB'); im.resize((w,round(im.height*w/im.width)),Image.LANCZOS).save(O+n+'.webp',quality=q,method=6,**k)
R=lambda n:Image.open(f'r/{n}.png')
SEQ=[1,5,9,13,17,21,25,29,32,34,36,40,44,48,52,56,60]
J=[]
for i in SEQ:
    J+=[lambda i=i:sv(Image.open(f'fr/f{i:03d}.jpg'),f'v{i:02d}',960,68),lambda i=i:sv(R(f'full{i:02d}'),f'r{i:02d}',960,72),lambda i=i:Image.open(f'r/m{i:02d}.png').convert('RGB').save(O+f'm{i:02d}.webp',lossless=True,exact=True,quality=100,method=6)]
for a,b in dict(mass34='mass',clay34='clay',one34='one34',one60='one60',edit34='edit',nv_air='air',nv_street='street',nv_far='far',sun_15='sunback',sun_17='sunhigh',sun_21='sunlow').items(): J.append(lambda a=a,b=b:sv(R(a),b,960,76))
def pair():
    a=np.array(R('one34').convert('RGB'));b=np.array(R('full34').convert('RGB'));m=np.arange(1280)[None,:]>640; c=np.where(m[...,None],b,a); c[:,637:643]=255; sv(Image.fromarray(c.astype('u1')),'pair',640)
J.append(pair)
def thumb():
    a=np.array(R('full34').convert('RGB'));  b=np.array(Image.open(O+'meshes.webp').resize((1280,720))); x=np.arange(1280)[None,:]; c=np.where((x>640)[...,None],a,b); c[:,637:643]=255
    im=Image.fromarray(c.astype('u1')).crop((64,0,1216,720)).resize((640,400),Image.LANCZOS); im.save(P+'/../home/thumbs/scene-anything.jpg',quality=86)
J.append(thumb)
with X(6) as p: [f.result() for f in [p.submit(j) for j in J]]
E=json.load(open('elements.json'));I=json.load(open('iou.json'));idx={e['name']:k for k,e in enumerate(E)}
rows=[]
for e in E:
    if e['kind']=='building':
        v=I.get(e['name'],{}); rows.append(dict(n=e['name'],k='b',f=e['f'],a=[round(x,3) for x in e['a']],w=e['w'],m=e['m'],F=round(float(np.median(list(v.values()))),3) if v else None))
    else: rows.append(dict(n=e['name'].split(' / ')[1],k=e['fam'],p=idx[e['comp']],T=len(e['f']),s=round(float(np.median(e['a'])),4) if e['a'] else 0))
h='''// ============================================================================
//  SceneAnything  ·  lod-data.js: measured element records of our scene
// ----------------------------------------------------------------------------
//  Written by tools/scene/assets.py. Do not edit by hand.
//  SEQ      the 17 frames (5 fps) that Figures 3 and 6 show
//  ELEMENTS order = the ids in img/mNN.webp (id = index + 1):
//           blue channel = building id, red + 256 * green = part id
//    building  f frames with a mask, a share of the frame in % per frame,
//              w median part width (px), m pooled part masks,
//              F median IoU of our silhouette with the SAM 2.1 mask
//    part      k family, p building index, T frames, s median share in %
// ============================================================================
'''
open(P+'/lod-data.js','w').write(h+'export const SEQ = '+json.dumps(SEQ)+';\nexport const ELEMENTS = [\n'+''.join('  '+json.dumps(r,separators=(',',':'))+',\n' for r in rows)+'];\n')
