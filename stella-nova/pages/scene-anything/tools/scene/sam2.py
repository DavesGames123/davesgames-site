import torch,json,numpy as np,cv2,time
from PIL import Image
from transformers import Sam2Model,Sam2Processor
t0=time.time(); n='facebook/sam2.1-hiera-small'; M=Sam2Model.from_pretrained(n).to('mps').eval(); P=Sam2Processor.from_pretrained(n); E=json.load(open('elements.json')); bl=[(k+1,e) for k,e in enumerate(E) if e['kind']=='building' and e['name'] not in('quay',)]
rng=np.random.default_rng(1); J=json.load(open('cams.json')); res={e['name']:{} for _,e in bl}
def run(im,boxes,pts,labs):
    x=P(images=im,input_boxes=[boxes] if boxes else None,input_points=[pts] if pts else None,input_labels=[labs] if labs else None,return_tensors='pt'); os_=x['original_sizes']
    with torch.no_grad(): o=M(**{k:(v.float() if v.is_floating_point() else v).to('mps') for k,v in x.items()},multimask_output=False)
    return P.post_process_masks(o.pred_masks.cpu(),os_)[0][:,0].numpy()>0
for q in J['frames']:
    i=q['i']; im=Image.open(f'fr/f{i:03d}.jpg').convert('RGB'); b=np.load(f'r/b{i:02d}.npy'); bx=[];pt=[];lb=[];nm=[];R=[]
    for k,e in bl:
        r=b==k
        if r.sum()<3000: continue
        d=cv2.distanceTransform(r.astype('u1'),cv2.DIST_L2,3); ys,xs=np.where(d>max(3,.35*d.max())); s=rng.choice(len(ys),6); ys2,xs2=np.where(r); 
        o=(b!=k); near=cv2.dilate(r.astype('u1'),np.ones((61,61)))>0; no=np.argwhere(o&near&(cv2.distanceTransform(o.astype('u1'),cv2.DIST_L2,3)>14)); g=no[rng.choice(len(no),4)]
        bx.append([int(xs2.min()),int(ys2.min()),int(xs2.max()),int(ys2.max())]); pt.append([[int(xs[a]),int(ys[a])] for a in s]+[[int(c[1]),int(c[0])] for c in g]); lb.append([1]*6+[0]*4); nm.append(e['name']); R.append(r)
    m=run(im,bx,pt,lb)
    for n_,r,s in zip(nm,R,m): res[n_][i]=float((r&s).sum()/(r|s).sum())
    if i==34: np.savez_compressed('sam34.npz',**{n_.replace(' ','_'):s for n_,s in zip(nm,m)})
for k,v in res.items(): print(k,len(v),'median IoU',round(float(np.median(list(v.values()))),3) if v else None,'f34',round(v.get(34,0),3))
# instances of three families on frame 34, prompted by the projected boxes
ids=np.array(Image.open('r/id34.png').convert('RGB')).astype(int); d=(ids[...,0]//8)+(ids[...,1]//8)*32
import meas2; p=meas2.mp[d]; im=Image.open('fr/f034.jpg').convert('RGB'); out=np.zeros((1080,1920),'u2'); iou=[]
sel=[k+1 for k,e in enumerate(E) if e['kind']=='part' and e['comp']=='Hermitage Theatre' and e['fam'] in('window','column') and 34 in e['f']]; bx=[]
for k in sel: ys,xs=np.where(p==k); bx.append([int(xs.min())-2,int(ys.min())-2,int(xs.max())+2,int(ys.max())+2])
for a in range(0,len(sel),16):
    m=run(im,bx[a:a+16],None,None)
    for k,s,b_ in zip(sel[a:a+16],m,bx[a:a+16]):
        f=np.zeros_like(out,bool); f[b_[1]:b_[3]+1,b_[0]:b_[2]+1]=1; iou.append((E[k-1]['fam'],float((s&f).sum()/(s|f).sum()))); out[s]=k
np.save('inst34.npy',out); 
for fam in('window','column'): v=[x for f,x in iou if f==fam]; print(fam,len(v),'mask-box fill median',round(np.median(v),2))
json.dump(res,open('iou.json','w')); print('sec',round(time.time()-t0))
