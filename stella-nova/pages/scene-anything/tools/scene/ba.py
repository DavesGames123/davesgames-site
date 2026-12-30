import cv2,json,numpy as np
from scipy.optimize import least_squares
from scipy.sparse import lil_matrix
from scipy.spatial.transform import Rotation as Ro
c=json.load(open('cam.json')); f=c['f']; R34=np.array(c['R']); C34=np.array(c['C'])
FR=[1,3,5,7,9,11,13,15,17,19,21,23,25,27,29,30,32,34,36,38,40,42,44,46,48,50,52,54,56,58,60]
sift=cv2.SIFT_create(5000,contrastThreshold=.02); D={}
for i in FR:
    k,d=sift.detectAndCompute(cv2.imread(f'fr/f{i:03d}.jpg',0),None); D[i]=(np.array([q.pt for q in k]),d)
bf=cv2.BFMatcher()
def lift(uv,R,C):
    q=np.c_[(uv[:,0]-960)/f,-(uv[:,1]-540)/f,-np.ones(len(uv))]@R; return C[:2]+q[:,:2]*(-C[2]/q[:,2])[:,None]
def wall(X): return (X[:,0]>-3)&(X[:,0]<40)&(X[:,1]>-7.4)&(X[:,1]<10.8)
# tracks: walk out from 34; H between neighbours keeps wall points only
ix=FR.index(34); tr={}; X34=lift(D[34][0],R34,C34); own={34:{int(k):n for n,k in enumerate(np.where(wall(X34))[0])}}
XY=[X34[k] for k in own[34]]; obs=[(ix,n,*D[34][0][k]) for k,n in own[34].items()]
Hto={34:np.eye(3)}   # frame -> 34 image
def grow(i,j):   # j solved, i new
    m=[a[0] for a in bf.knnMatch(D[j][1],D[i][1],k=2) if a[0].distance<.72*a[1].distance]
    a=D[j][0][[q.queryIdx for q in m]]; b=D[i][0][[q.trainIdx for q in m]]
    aw=wall(lift(cv2.perspectiveTransform(a[None].astype('f8'),Hto[j])[0],R34,C34)); idx=np.where(aw)[0]
    H,ok=cv2.findHomography(b[idx],a[idx],cv2.RANSAC,3); Hto[i]=Hto[j]@H; own[i]={}
    for t,o in zip(idx,ok[:,0]):
        if not o: continue
        q,k=m[t].queryIdx,m[t].trainIdx
        if q in own[j]: own[i][k]=own[j][q]; obs.append((FR.index(i),own[j][q],*D[i][0][k]))
    X=lift(cv2.perspectiveTransform(D[i][0][None].astype('f8'),Hto[i])[0],R34,C34)
    for k in np.where(wall(X))[0]:
        if int(k) not in own[i]: own[i][int(k)]=len(XY); XY.append(X[k]); obs.append((FR.index(i),own[i][int(k)],*D[i][0][k]))
for a in range(ix+1,len(FR)): grow(FR[a],FR[a-1])
for a in range(ix-1,-1,-1): grow(FR[a],FR[a+1])
O=np.array(obs); pid=O[:,1].astype(int); cnt=np.bincount(pid,minlength=len(XY)); 
rng=np.random.default_rng(0); good=np.where(cnt>=4)[0]; good=good[np.argsort(-cnt[good])][:1500]; re=-np.ones(len(XY),int); re[good]=np.arange(len(good)); O=O[re[pid]>=0]; O[:,1]=re[O[:,1].astype(int)]
XY=np.array(XY)[good]; fi=O[:,0].astype(int); pi=O[:,1].astype(int); uv=O[:,2:]; n,m=len(FR),len(XY); T=np.array(FR)/5
print('tracks',m,'obs',len(O),'per frame',np.bincount(fi,minlength=n))
def unpack(p): return p[:3*n].reshape(n,3),p[3*n:6*n].reshape(n,3),p[6*n:].reshape(m,2)
def proj(r,C,X,fi,pi):
    q=Ro.from_rotvec(r[fi]).apply(np.c_[X[pi],np.zeros(len(pi))]-C[fi]); return np.c_[960+f*q[:,0]/-q[:,2],540-f*q[:,1]/-q[:,2]]
r34=Ro.from_matrix(R34).as_rotvec()
def fun(p):
    r,C,X=unpack(p); e=(proj(r,C,X,fi,pi)-uv).ravel()
    s=np.sqrt(1+(e/2)**2); e=e*np.sqrt(2/(1+s))      # soft_l1
    v=np.diff(C,axis=0)/np.diff(T)[:,None]; acc=np.diff(v,axis=0)
    g=np.r_[(C[ix]-C34)*200,(r[ix]-r34)*4000]
    return np.r_[e,(C[:,1]-C34[1])*40,(acc*np.array([25,0,25])).ravel(),g]
nr=len(O)*2; ntot=nr+n+(n-2)*3+6; S=lil_matrix((ntot,6*n+2*m),dtype=int); a=np.arange(len(O))
for k in range(3):
    for h in(0,1): S[2*a+h,3*fi+k]=1; S[2*a+h,3*n+3*fi+k]=1
for k in(0,1):
    for h in(0,1): S[2*a+h,6*n+2*pi+k]=1
for i in range(n): S[nr+i,3*n+3*i+1]=1
for i in range(n-2):
    for k in range(3):
        for j in range(3): S[nr+n+3*i+k,3*n+3*(i+j)+k]=1
for k in range(3): S[ntot-6+k,3*n+3*ix+k]=1; S[ntot-3+k,3*ix+k]=1
best=None
for vx in(4,-4,0):
    C0=np.tile(C34,(n,1)); C0[:,0]+=vx*(T-T[ix]); r0=[]
    for i,fr in enumerate(FR):   # rotation from homography-lifted points
        s=(fi==i); ob=uv[s]; d=np.c_[(ob[:,0]-960)/f,-(ob[:,1]-540)/f,-np.ones(s.sum())]; d/=np.linalg.norm(d,axis=1)[:,None]
        w=np.c_[XY[pi[s]],np.zeros(s.sum())]-C0[i]; w/=np.linalg.norm(w,axis=1)[:,None]; r0.append(Ro.align_vectors(d,w)[0].as_rotvec())
    s=least_squares(fun,np.r_[np.ravel(r0),C0.ravel(),XY.ravel()],jac_sparsity=S,x_scale='jac',max_nfev=25)
    e=np.linalg.norm(proj(*unpack(s.x),fi,pi)-uv,axis=1); print('vx',vx,'cost',round(s.cost,1),'median px',np.median(e).round(2),'95%',np.percentile(e,95).round(2),'C0',unpack(s.x)[1][0].round(1),'C1',unpack(s.x)[1][-1].round(1),flush=True)
    if best is None or s.cost<best.cost: best=s
r,C,X=unpack(best.x); e=np.linalg.norm(proj(r,C,X,fi,pi)-uv,axis=1)
json.dump(dict(f=f,frames=[dict(i=FR[k],R=Ro.from_rotvec(r[k]).as_matrix().tolist(),C=C[k].tolist(),med=float(np.median(e[fi==k])),n=int((fi==k).sum())) for k in range(n)],med=float(np.median(e)),p95=float(np.percentile(e,95)),tracks=m,obs=len(O),pts=X.tolist()),open('cams.json','w'))
print(np.c_[FR,C.round(1)][::3], 'drift of X', np.abs(X-XY).mean(0))
