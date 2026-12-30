import json,re,numpy as np,cv2,sys
from PIL import Image
from multiprocessing import Pool
J=json.load(open('cams.json')); FR=[q['i'] for q in J['frames']]; tab=json.load(open('r/ids.json'))
def elem(n,c,f):
    if f in('window',): return re.sub(' frame','',n)
    if f in('column','pediment','statue','surround','roundel','chimney','balcony','band'): return n
    return None
E={};order=[]
def add(k,**a):
    if k not in E: E[k]=len(order)+1; order.append(dict(name=k,**a))
    return E[k]
B={'theatre':'Hermitage Theatre','passage':'passage','old hermitage':'Old Hermitage','bridge':'bridge','quay':'quay','speedboat':'speedboat'}
mb=np.zeros(1100,int); mp=np.zeros(1100,int)
for i,n,c,f in tab:
    if c=='river' or f in('far','road'): continue
    b=B.get(c) or re.match('left house .',n)[0]; mb[i]=add(b,kind='building',comp=b,fam='building')
for i,n,c,f in tab:
    if mb[i] and (e:=elem(n,c,f)): mp[i]=add(f"{order[mb[i]-1]['name']} / {e}",kind='part',comp=order[mb[i]-1]['name'],fam=f)
def one(i):
    a=np.array(Image.open(f'r/id{i:02d}.png').convert('RGB')).astype(int); d=(a[...,0]//8)+(a[...,1]//8)*32; d[a[...,2]>8]=0; d[(a[...,0]<4)]=0
    b=mb[d];p=mp[d]; out={}
    for m in(b,p):
        ids,ct=np.unique(m[m>0],return_counts=True)
        for q,c in zip(ids,ct): out[int(q)]=[int(c),0.]
    for q in np.unique(p[p>0]):
        ys,xs=np.where(p==q); s=np.pad((p[ys.min():ys.max()+1,xs.min():xs.max()+1]==q).astype('u1'),1); out[int(q)][1]=float(2*cv2.distanceTransform(s,cv2.DIST_L2,5).max()-1)
    enc=np.where(p>0,p,0); I=np.zeros((270,480,3),'u1'); bb=b[2::4,2::4]; pp=enc[2::4,2::4]; I[...,0]=pp&255; I[...,1]=pp>>8; I[...,2]=bb; Image.fromarray(I).save(f'r/m{i:02d}.png',optimize=True); np.save(f'r/b{i:02d}.npy',b.astype('u1'))
    return i,out
if __name__=='__main__':
    with Pool(5) as P: R=dict(P.map(one,FR))
    for q,e in enumerate(order,1):
        fs=[i for i in FR if q in R[i]]; e['f']=fs; e['a']=[round(100*R[i][q][0]/(1920*1080),4) for i in fs]; 
        if e['kind']=='part': e['wt']=[round(R[i][q][1],1) for i in fs]
    json.dump(order,open('elements.json','w')); print(len(order),'elements',sum(e['kind']=='part' for e in order),'parts')
    for e in order:
        if e['kind']=='building':
            w=[x for p in order if p['kind']=='part' and p['comp']==e['name'] for x in p['wt'] if x>=4]; e['w']=round(float(np.median(w)),1) if w else 0; e['m']=len(w)
            print(e['name'],'frames',len(e['f']),'med share',round(np.median(e['a']),3),'w',e['w'],'m',e['m'])
    json.dump(order,open('elements.json','w'))
