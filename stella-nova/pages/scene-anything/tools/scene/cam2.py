import numpy as np, json
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as R
B=4.886
import re
t=open("cam.py").read(); exec("\n".join(l for l in t.splitlines() if re.match("(W|SQ|LO)=",l)))
names=dict(f=0,r=(1,4),C=(4,7))
def proj(p,X):
    f=p[0]*1000; q=R.from_rotvec(p[1:4]).apply(np.atleast_2d(X)-p[4:7]*10)
    return np.stack([960+f*q[:,0]/-q[:,2],540-f*q[:,1]/-q[:,2]],1)
# lines on the wall: course (h1), lower course (h2), cornice under roof (h3): y at x on the main wall z=0
MAIN={'c1':[(560,398),(700,383),(880,366)],'c2':[(480,457),(700,437),(880,425)],'eave':[(240,221),(440,190),(660,150),(890,112)]}
PAVR={'c1':[(950,361),(1090,350)],'c2':[(950,418),(1090,408)]}
PAVL={'c1':[(180,436),(225,430)],'c2':[(225,475)]}
MOULD=[(110,597),(300,590),(500,584),(700,577),(900,571),(1120,563)]; WATER=[(20,645),(300,642),(700,640),(1100,633)]
VERT=[(1099,100,520),(918,150,520),(243,230,560)]
# p: 0 f,1-3 rot,4-6 C/10,7-12 y,13 dx,14 c1,15 c2,16 eave,17 zp,18 zq,19 slope,20 ymould,21 ywater,22 ex(eave proj),23.. side: h188,h108', D, cx
def yat(p,x_px,Y,z0,s=0):
    # image y of the horizontal line at height Y in the vertical plane z=z0+s*x, at image column x_px
    f=p[0]*1000; Rm=R.from_rotvec(p[1:4]).as_matrix(); C=p[4:7]*10
    P=np.array([[0,Y,z0],[40,Y,z0+40*s]]); a=proj(p,P); return a[0,1]+(a[1,1]-a[0,1])*(x_px-a[0,0])/(a[1,0]-a[0,0])
def model(p,full=False):
    r=[]; y=p[7:13]
    for tab,(a,b) in ((W,(0,1)),(SQ,(2,3)),(LO,(4,5))):
        for k,t in enumerate(tab):
            if t is None: continue
            x=B*k+(p[13] if tab is LO else 0); u=proj(p,[[x,y[a],0],[x,y[b],0]])
            r+=[(u[0,0]-t[0])*(.5 if tab is LO else 1),u[0,1]-t[1],u[1,1]-t[2]]
    H=dict(c1=p[14],c2=p[15],eave=p[16])
    for k,v in MAIN.items(): r+=[yat(p,x,H[k],0 if k!='eave' else 0.9)-yy for x,yy in v]
    for S in (PAVR,PAVL):
        for k,v in S.items(): r+=[yat(p,x,H[k],p[17])-yy for x,yy in v]
    r+=[.7*(yat(p,x,p[20],p[18],p[19])-yy) for x,yy in MOULD]; r+=[.4*(yat(p,x,p[21],p[18],p[19])-yy) for x,yy in WATER]
    for x,t,b in VERT:
        # vertical lean: vanishing direction of Y at this column
        C=p[4:7]*10; f=p[0]*1000; Rm=R.from_rotvec(p[1:4]).as_matrix()
        d=Rm.T@np.array([(x-960)/f,-((t+b)/2-540)/f,-1]); P=C+d*(-C[2]/d[2]); u=proj(p,[P-[0,8,0],P+[0,8,0]]); lean=(u[1,0]-u[0,0])/(u[1,1]-u[0,1])*(b-t)
        meas={1099:3,918:2,243:2}[x]; r.append(.08*(lean-meas))
    cx,D,ht=p[22],p[23],p[24]
    for (a,b),h in ((((1110,347),(1178,372)),p[14]),(((1118,407),(1178,424)),p[15]),(((1110,188),(1178,235)),ht)):
        u=proj(p,[[cx,h,p[17]],[cx,h,p[17]-D]]); r+=[.6*(u[0,0]-1105),.6*(u[0,1]-(a[1]+1)),.8*(u[1,0]-b[0]),.8*(u[1,1]-b[1])]
    r+=[p[8]*50,(p[5]*10-p[21]-2.6)*4,(p[17]-.9)*3,(p[19])*40]
    return np.array(r)
best=None
for f in (1.4,1.8):
  for yaw in (-.5,-.3):
    p0=np.r_[f,0,yaw,0,6,-.9,6,3.2,-.2,7.7,6.3,-4.2,-7.5,-.4,-1,-3.7,11,.9,12,0,-10.5,-13.5,49,10,8]
    lo=np.full(25,-np.inf);hi=-lo;lo[18],hi[18]=9,24;lo[17],hi[17]=0,2;lo[0],hi[0]=1,3;p0[8]=0;s=least_squares(model,p0,bounds=(lo,hi),x_scale='jac',loss='soft_l1',f_scale=2,max_nfev=400)
    if best is None or s.cost<best.cost: best=s
p=best.x; r=model(p); np.set_printoptions(precision=2,suppress=True)
print('cost',best.cost,'rms',np.sqrt(np.mean(r**2)),'max',abs(r).max()); print('f',p[0]*1000,'hfov',2*np.degrees(np.arctan(.96/p[0])),'C',p[4:7]*10,'rot',np.degrees(p[1:4])); print(p[7:])
json.dump(dict(f=p[0]*1000,R=R.from_rotvec(p[1:4]).as_matrix().tolist(),C=(p[4:7]*10).tolist(),p=p.tolist(),rms=float(np.sqrt(np.mean(model(p)[:-4]**2)))),open('cam.json','w'))

rr=model(p); print('facade rms',np.sqrt(np.mean(rr[:72]**2)),'tail',rr[72:])
f=p[0]*1000;Rm=R.from_rotvec(p[1:4]).as_matrix()
for u in(100,1100,1800):
    a=Rm; print('horizon at',u, 540-f*(-( -a[1]@np.array([0,0,0]))) if 0 else [v for v in range(300,1000) if abs((Rm.T@np.array([(u-960)/f,-(v-540)/f,-1]))[1])<4e-4][:1])
