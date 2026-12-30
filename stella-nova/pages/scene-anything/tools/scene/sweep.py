import cv2,json,numpy as np
J=json.load(open('cams.json')); f=J['f']; P={q['i']:(np.array(q['R']),np.array(q['C'])) for q in J['frames']}
def lift(uv,i,z):
    R,C=P[i]; q=np.c_[(uv[:,0]-960)/f,-(uv[:,1]-540)/f,-np.ones(len(uv))]@R; return C[:2]+q[:,:2]*((z-C[2])/q[:,2])[:,None]
def px(i,X):
    R,C=P[i]; q=(R@(np.atleast_2d(X)-C).T).T; return np.c_[960+f*q[:,0]/-q[:,2],540-f*q[:,1]/-q[:,2]]
if __name__=='__main__':
    s=cv2.SIFT_create(4000,contrastThreshold=.02); bf=cv2.BFMatcher()
    def go(name,pairs,box):
        for i,j in pairs:
            A=[s.detectAndCompute(cv2.imread(f'fr/f{k:03d}.jpg',0),None) for k in(i,j)]
            m=[a[0] for a in bf.knnMatch(A[0][1],A[1][1],k=2) if a[0].distance<.7*a[1].distance]
            a=np.array([A[0][0][q.queryIdx].pt for q in m]); b=np.array([A[1][0][q.trainIdx].pt for q in m]); k=box(i,a); a,b=a[k],b[k]
            zs=np.arange(-40,40,.5); r=[]
            for z in zs:
                X=lift(a,i,z); r.append(np.median(np.linalg.norm(px(j,np.c_[X,np.full(len(X),z)])-b,axis=1)))
            k=int(np.argmin(r)); print(name,i,j,'n',len(a),'z',zs[k],'err',round(r[k],2),'at 0:',round(r[80],2),'range<1.3x',zs[np.array(r)<1.3*r[k]][[0,-1]] if len(a) else '')
    # boxes from the wall-plane x coordinate
    def xr(x0,x1,y0,y1): return lambda i,a:(lambda X:(X[:,0]>x0)&(X[:,0]<x1)&(X[:,1]>y0)&(X[:,1]<y1))(lift(a,i,0))
    go('passage',[(34,60),(25,54),(40,60)],xr(56,71,-6,6)); go('left',[(1,34),(5,30)],xr(-45,-14.5,-8,8)); go('theatre',[(1,34),(34,60)],xr(0,40,-6,9))
    go('right',[(44,60),(40,60),(38,56)],xr(79,130,-6,20)); go('bridge',[(25,60),(34,60)],xr(56,68,-12.5,-8.6)); go('quayL',[(1,34),(25,60)],xr(0,50,-12.5,-9.4)); go('sidewall',[(1,34)],xr(50.3,52.4,-6,9))
