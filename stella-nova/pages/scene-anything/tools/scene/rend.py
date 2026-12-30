import sys,os,time; D0='.'; sys.path.insert(0,D0); job=sys.argv[sys.argv.index('--')+1]
os.environ['LOD']={'mass':'mass','one':'one'}.get(job,'full'); from build import *
root=build(); light(); R=D0+'/r/'; FRS=[q['i'] for q in J['frames']]
def place(i,t=True):
    if root: q,_=boat_pose(i); root.location=(q[0],-q[1],WAT+.1)
    if t: bpy.data.objects['river'].modifiers['ocean'].time=i/5*1.0
def clay():
    m=bpy.data.materials.new('clay'); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(.55,.54,.52,1); b.inputs['Roughness'].default_value=.95
    for o in bpy.data.objects:
        if o.type=='MESH' and o.name!='river': o.data.materials.clear(); o.data.materials.append(m)
T=time.time()
if job in('mass','one'):
    setup(1280,720,48); place(34); camera(34); shoot(R+f'{job}34.png')
    if job=='mass': clay(); shoot(R+'massclay34.png')
    else: camera(60); place(60); shoot(R+'one60.png'); camera(1); place(1); shoot(R+'one01.png')
if job=='seq':
    setup(1280,720,48)
    for i in FRS[::2]+[34]: place(i); camera(i); shoot(R+f'full{i:02d}.png')
if job=='novel':
    setup(1280,720,64); place(34); root.location=(63,-41,WAT+.1)
    V=dict(air=((112,30,82),(46,-7,8),1330),street=((86,-7.5,17),(50,-2,-6),1150),far=((-28,5,70),(40,-4,-6),1500),top=((52,85,52),(42,-10,-2),1500))
    for n,(c,t,f) in V.items(): look(c,t,f); shoot(R+f'nv_{n}.png')
    look(*V['air'])
    for n,az,el,su,sk in(('15',-32+0,34,6.4,1),('17',22,28,6.4,1),('21',78,3.5,3.0,.55)): light(az if n!='15' else 128,el,su,sk); shoot(R+f'sun_{n}.png')
if job=='edit':
    setup(1280,720,48); place(34); camera(34); clay_=0
    for o in bpy.data.objects:
        if o.get('comp')=='theatre' and o.type=='MESH' and o.data.materials and o.data.materials[0].name in('pale green plaster','rusticated plaster'): o.data.materials[0]=mat('edit '+o.data.materials[0].name,(.74,.38,.24) if 'pale' in o.data.materials[0].name else (.66,.32,.20),rust=.66 if 'rust' in o.data.materials[0].name else None)
    for o in bpy.data.objects:
        if o.get('comp')=='passage': o.hide_render=True
    root.location=(66,-36,WAT+.1); root.rotation_euler[2]=math.radians(-62); shoot(R+'edit34.png')
if job=='clay': setup(1280,720,48); place(34); camera(34); clay(); shoot(R+'clay34.png')
if job=='id':
    from collections import OrderedDict
    names=[o for o in bpy.data.objects if o.type=='MESH']; tab=[]
    S.render.engine='CYCLES'; setup(1920,1080,1,'Raw','None',0.); S.cycles.use_denoising=False; S.cycles.pixel_filter_type='BOX'; S.cycles.filter_width=.01; S.world.node_tree.nodes.clear(); S.render.image_settings.color_depth='8'; S.render.dither_intensity=0
    bpy.data.objects['river'].modifiers.remove(bpy.data.objects['river'].modifiers['ocean']); r=bpy.data.objects['river']; me=bpy.data.meshes.new('flat'); me.from_pydata([(-400,40,0),(400,40,0),(400,-400,0),(-400,-400,0)],[],[(0,3,2,1)]); r.data=me; r.location=(0,0,WAT)
    for k,o in enumerate(names):
        i=k+1; m=bpy.data.materials.new(f'id{i}'); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); e=t.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=((i&31)*8/255+4/255,((i>>5)&31)*8/255+4/255,0,1); u=t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(e.outputs[0],u.inputs[0]); o.data.materials.clear(); o.data.materials.append(m); tab.append((i,o.name,o['comp'],o['fam']))
    json.dump(tab,open(R+'ids.json','w'))
    for i in FRS: place(i,False); camera(i); shoot(R+f'id{i:02d}.png')
print('JOB',job,'SEC',round(time.time()-T,1))
