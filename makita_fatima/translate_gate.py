import sys,os,json; ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0,ROOT); os.environ.setdefault('LOGO_STUDIO_PROJECTS',os.path.join(ROOT,'logo_studio','projects'))
import numpy as np, cv2
from shapely.ops import unary_union
from shapely import affinity
from logo_studio.core.project import Project
from logo_studio.core import translate as TR, letters as LT
from logo_studio.core.build import render_png
D=ROOT+'/'
p=Project('20261128-035950-a4f7bf'); U=p.state['U']; base=p.state['baseline']
FONT=open(os.path.join(ROOT,'logo_studio/tests/data/Kufam.ttf'),'rb').read()
body={k:p.polys[k] for k in ('part_01','part_02')}; logo=unary_union(list(body.values()))
voc=TR.vocabulary(body,U,base); voc['join_levels']=[0.155]; print('vocab main',voc['main'],'minor',voc['minor'],'W',voc['width'],'levels',[round(x,3) for x in voc['levels']],'tops',[round(x,3) for x in voc['edge_levels']],'lean',round(voc['lean'],2))
L0,s,_=TR.word(FONT,'ماكيتا',body,U,base,voc)
rw=unary_union([l['ref'] for l in L0]); widen=(logo.bounds[2]-logo.bounds[0])/(rw.bounds[2]-rw.bounds[0]); print('widen %.3f'%widen)
L,s,_=TR.word(FONT,'ماكيتا',body,U,base,voc,widen=widen,x_right=logo.bounds[2])
print('glyph order',[l['char'] for l in L])
new,odd=TR.finish(L,U,voc,base,floor=min(voc['edge_levels']))
print('odd',{k:len(v) for k,v in odd.items()})
iou=new.intersection(logo).area/new.union(logo).area; print('word IoU %.3f'%iou)
# letter by letter against the letter map
lm=json.load(open(os.path.join(ROOT,'logo_studio/tests/data/makita_letters.json')))
LM,J=LT.letter_map({k:p.polys[k] for k in ('part_01','part_02','part_03','part_06')},[dict(points=q) for q in lm['paths']],U,base,dots={k:int(v) for k,v in lm['dots'].items()})
ours=sorted([l for l in L if not l['body'].is_empty],key=lambda l:-l['body'].bounds[2])
rows=[]
for lm,l in zip(LM,ours):
    a=lm['ink']; b=l['body']
    best=max(((affinity.translate(b,dx,0)).intersection(a).area/(affinity.translate(b,dx,0)).union(a).area,dx) for dx in np.arange(-1.2*U,1.2*U,1.0))
    rows.append((lm['name'],l['char'],round(best[0],3),round((b.bounds[2]-b.bounds[0])/U,2),round((a.bounds[2]-a.bounds[0])/U,2)))
for r in rows: print('letter %s (ref %s): IoU %.3f  width ours %.2f logo %.2f'%r)
# picture: reference leaned, skeleton snapped, body, logo
b=(min(logo.bounds[0],new.bounds[0])-8,min(logo.bounds[1],new.bounds[1])-30,max(logo.bounds[2],new.bounds[2])+8,max(logo.bounds[3],new.bounds[3])+8)
SC=4
def tile(geoms,lab,lines=None):
    t=render_png(geoms,b,scale=SC)
    if lines:
        for P,col in lines: cv2.polylines(t,[((np.asarray(P)-[b[0],b[1]])*SC).astype(np.int32)],False,col,3,cv2.LINE_AA)
    cv2.putText(t,lab,(10,28),cv2.FONT_HERSHEY_SIMPLEX,0.8,(0,0,180),2); return t
ref=unary_union([l['ref'] for l in L])
T1=tile([(ref,(200,200,200))],'1 reference (Kufam) on the logo baseline, leaned; its centre-lines',[(e['P'],(60,60,60)) for l in L for e in l['skeleton']])
T2=tile([(ref,(225,225,225))],'2 centre-lines snapped to the logo directions and levels',[(e['P'],(200,60,20)) for l in L for e in l['snapped']])
T3=tile([(new,(30,30,30))],'3 drawn with the logo numbers   word IoU %.3f'%iou)
T4=tile([(logo.difference(new),(60,60,230)),(new.difference(logo),(230,120,40)),(logo.intersection(new),(110,110,110))],'4 against the logo: red = logo only, blue = ours only')
T5=tile([(logo,(30,30,30))],'the logo')
cv2.imwrite(D+'makita_translate_gate.png',np.vstack([np.pad(t,((0,8),(0,0),(0,0)),constant_values=255) for t in (T1,T2,T3,T4,T5)]))
