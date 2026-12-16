/* The calligraphy brush engine: reads a logo into the strokes of a calligraphic brush (the brush, the paths, the pressure, the letters,
   what was copied), fits them, measures them, and gives the corrected outline. It knows nothing of the page: it asks for options, sends
   its messages and says when the drawing changed through FSH.hooks, which the page fills in. It draws on canvases of its own, so it
   needs a browser (or anything with a 2D canvas). */
'use strict';
const FSH=(()=>{
'use strict';
/* what the engine asks of the page it runs in. A page that gives none of these still gets the whole analysis, with the default options */
const HK={
  status:t=>{},            // a progress message
  statusNow:()=>'',        // the message shown now (put back after a step that shows its own)
  opt:k=>undefined,        // an option set on the page: method, perAng, copyRep, fix ({r,gap,q})
  start:()=>{},            // an analysis starts
  busy:on=>{},             // the refinement starts (true) or ends (false)
  stroke:k=>{},            // stroke k has just been refitted
  measured:full=>{},       // the match was measured again (full: with the weakest places and the steps)
  sync:()=>{},             // the brush and the strokes changed: show their values
  fixed:()=>{},            // the corrected outline was made again
  press:on=>{},            // the pen's pressure was switched on or off
  method:()=>{},           // the chosen method is known
  textDone:()=>{},         // the strokes are final: read the logo's letters again
  // opt('font'): the family name of a loaded Ruqaa font, for the letters a new word needs and the logo lacks (none: they are left out)
  redraw:()=>{},           // draw the logo again
  save:()=>{},             // keep the project
  done:(t0,cancelled)=>{}  // a run ended
};
const status=t=>HK.status(t);

const D2R=Math.PI/180,NP=20;
/* the engine's own drawing surface: a page canvas, or off the page (a worker) an OffscreenCanvas */
const mk=(w,h)=>{if(typeof document==='undefined')return new OffscreenCanvas(w,h);const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const ctx2=c=>c.getContext('2d',{willReadFrequently:true});
const st={W:0,H:0,mask:null,maskH:null,origC:null,diffC:null,bw:1,brush:{ang:35,round:.12,size:40,press:true},fit:null,gt:null,
  strokes:[],sel:-1,iou:null,busy:false,text:'',letters:null,hand:!!(globalThis.__knobs||{}).hand};

/* ---------- vectors & bezier ---------- */
const V={add:(a,b)=>[a[0]+b[0],a[1]+b[1]],sub:(a,b)=>[a[0]-b[0],a[1]-b[1]],mul:(a,k)=>[a[0]*k,a[1]*k],dot:(a,b)=>a[0]*b[0]+a[1]*b[1],len:a=>Math.hypot(a[0],a[1]),nrm:a=>{const l=Math.hypot(a[0],a[1])||1;return[a[0]/l,a[1]/l];}};
function bq(b,t){const m=1-t,A=m*m*m,B=3*m*m*t,C=3*m*t*t,D=t*t*t;return[A*b[0][0]+B*b[1][0]+C*b[2][0]+D*b[3][0],A*b[0][1]+B*b[1][1]+C*b[2][1]+D*b[3][1]];}
function bq1(b,t){const m=1-t,A=3*m*m,B=6*m*t,C=3*t*t;return[A*(b[1][0]-b[0][0])+B*(b[2][0]-b[1][0])+C*(b[3][0]-b[2][0]),A*(b[1][1]-b[0][1])+B*(b[2][1]-b[1][1])+C*(b[3][1]-b[2][1])];}
function bq2(b,t){const m=1-t;return[6*m*(b[2][0]-2*b[1][0]+b[0][0])+6*t*(b[3][0]-2*b[2][0]+b[1][0]),6*m*(b[2][1]-2*b[1][1]+b[0][1])+6*t*(b[3][1]-2*b[2][1]+b[1][1])];}
function segs(s){const P=s.pts,o=[];for(let i=0;i+3<P.length;i+=3)o.push([P[i],P[i+1],P[i+2],P[i+3]]);return o;}

/* ---------- Schneider curve fitting: few smooth nodes, like a hand-placed pen path ---------- */
function chord(d,f,l){const u=[0];for(let i=f+1;i<=l;i++)u.push(u[u.length-1]+V.len(V.sub(d[i],d[i-1])));const L=u[u.length-1]||1;return u.map(v=>v/L);}
function genBez(d,f,l,u,t1,t2){
  const p0=d[f],p3=d[l];let c00=0,c01=0,c11=0,x0=0,x1=0;
  for(let i=0;i<u.length;i++){const t=u[i],m=1-t,b0=m*m*m,b1=3*m*m*t,b2=3*m*t*t,b3=t*t*t;
    const a0=V.mul(t1,b1),a1=V.mul(t2,b2);c00+=V.dot(a0,a0);c01+=V.dot(a0,a1);c11+=V.dot(a1,a1);
    const tmp=V.sub(d[f+i],V.add(V.mul(p0,b0+b1),V.mul(p3,b2+b3)));x0+=V.dot(a0,tmp);x1+=V.dot(a1,tmp);}
  const det=c00*c11-c01*c01;let al=det?(x0*c11-x1*c01)/det:0,ar=det?(c00*x1-c01*x0)/det:0;
  const seg=V.len(V.sub(p3,p0)),eps=1e-6*seg;
  if(al<eps||ar<eps||al>seg*2||ar>seg*2){al=ar=seg/3;}
  return[p0,V.add(p0,V.mul(t1,al)),V.add(p3,V.mul(t2,ar)),p3];
}
function maxErr(d,f,l,b,u){let mx=0,sp=Math.floor((f+l)/2);for(let i=1;i<u.length-1;i++){const p=bq(b,u[i]),e=(p[0]-d[f+i][0])**2+(p[1]-d[f+i][1])**2;if(e>=mx){mx=e;sp=f+i;}}return[mx,sp];}
function reparam(b,d,f,u){return u.map((t,i)=>{const p=bq(b,t),q1=bq1(b,t),q2=bq2(b,t),df=V.sub(p,d[f+i]);const den=V.dot(q1,q1)+V.dot(df,q2);if(!den)return t;return Math.min(1,Math.max(0,t-V.dot(df,q1)/den));});}
function fitCubic(d,f,l,t1,t2,e2,dep){
  if(l-f===1){const L=V.len(V.sub(d[l],d[f]))/3;return[[d[f],V.add(d[f],V.mul(t1,L)),V.add(d[l],V.mul(t2,L)),d[l]]];}
  let u=chord(d,f,l),b=genBez(d,f,l,u,t1,t2),[mx,sp]=maxErr(d,f,l,b,u);
  if(mx<e2||dep>14)return[b];
  if(mx<e2*16){for(let k=0;k<10;k++){u=reparam(b,d,f,u);b=genBez(d,f,l,u,t1,t2);[mx,sp]=maxErr(d,f,l,b,u);if(mx<e2)return[b];}}
  if(sp<=f)sp=f+1;if(sp>=l)sp=l-1;
  const tc=V.nrm(V.sub(d[sp-1],d[sp+1]));
  return fitCubic(d,f,sp,t1,tc,e2,dep+1).concat(fitCubic(d,sp,l,V.mul(tc,-1),t2,e2,dep+1));
}
function fitCurve(d,tol){
  const n=d.length;if(n<2)return[];
  const t1=V.nrm(V.sub(d[Math.min(3,n-1)],d[0])),t2=V.nrm(V.sub(d[Math.max(0,n-4)],d[n-1]));
  const bz=fitCubic(d,0,n-1,t1,t2,tol*tol,0),pts=[bz[0][0]];
  for(const b of bz)pts.push(b[1],b[2],b[3]);
  return pts.map(p=>[+p[0].toFixed(2),+p[1].toFixed(2)]);
}

/* ---------- the nib: an ellipse swept along the spine ---------- */
function nib(br){const a=br.ang*D2R;return{ux:Math.cos(a),uy:-Math.sin(a),vx:Math.sin(a),vy:Math.cos(a),A:br.size/2,B:br.size/2*Math.max(.02,br.round)};}
function sup(nb,nx,ny,k){const nu=nx*nb.ux+ny*nb.uy,nv=nx*nb.vx+ny*nb.vy,a=nb.A*k,b=nb.B*k,den=Math.sqrt(a*a*nu*nu+b*b*nv*nv)||1e-9;return[(a*a*nu*nb.ux+b*b*nv*nb.vx)/den,(a*a*nu*nb.uy+b*b*nv*nb.vy)/den];}
function wModel(nb,th){const d=th-Math.atan2(-nb.uy,nb.ux);return 2*Math.sqrt((nb.A*Math.sin(d))**2+(nb.B*Math.cos(d))**2);}
const profAt=(pp,u)=>{const k=Math.min(1,Math.max(0,u))*(pp.length-1),i=Math.min(pp.length-2,Math.floor(k)),f=k-i;return pp[i]*(1-f)+pp[i+1]*f;};
function sampleStroke(s,step){
  const out=[];segs(s).forEach((b,i)=>{const L=V.len(V.sub(b[1],b[0]))+V.len(V.sub(b[2],b[1]))+V.len(V.sub(b[3],b[2]));const n=Math.max(2,Math.ceil(L/step));
    for(let j=i?1:0;j<=n;j++){const q=bq(b,j/n);out.push({x:q[0],y:q[1]});}});
  let s0=0;out.forEach((o,i)=>{if(i)s0+=Math.hypot(o.x-out[i-1].x,o.y-out[i-1].y);o.s=s0;});
  const L=s0||1;for(const o of out)o.p=profAt(s.pp,o.s/L);
  return out;
}
/* union of: nib ellipses at the ends and sharp turns + outline polygons (left edge forward, right edge back) for the runs between them; all wound the same way */
function strokeD(samp,br,press,upto){
  const nb=nib(br),n=Math.min(upto??samp.length,samp.length);if(n<1)return'';
  /* one decimal, the same number toFixed(1) gives, without its slow formatting (toFixed itself only where a value sits on a half) */
  const f=v=>{const t=v*10,r=Math.round(t);return Math.abs(t-r)>.4999?v.toFixed(1):''+r/10;},rot=f(-br.ang),ex=.35;let d='';
  const ell=o=>{const k=press?o.p:1,a=nb.A*k,b=nb.B*k,x1=o.x+nb.ux*a,y1=o.y+nb.uy*a,x2=o.x-nb.ux*a,y2=o.y-nb.uy*a;
    d+=`M${f(x1)} ${f(y1)}A${f(a)} ${f(b)} ${rot} 0 1 ${f(x2)} ${f(y2)}A${f(a)} ${f(b)} ${rot} 0 1 ${f(x1)} ${f(y1)}Z`;};
  let L=[],R=[],ld=null,cnt=0;
  const flush=()=>{if(L.length>1&&R.length>1){const k=L.length-1,k2=R.length-1,e=[ld[0]*ex,ld[1]*ex];L[k]=[L[k][0]+e[0],L[k][1]+e[1]];R[k2]=[R[k2][0]+e[0],R[k2][1]+e[1]];
      const Q=L.concat(R.reverse());let ar=0;for(let j=0;j<Q.length;j++){const u=Q[j],v=Q[(j+1)%Q.length];ar+=u[0]*v[1]-v[0]*u[1];}if(ar<0)Q.reverse();
      d+='M'+Q.map(p=>f(p[0])+' '+f(p[1])).join('L')+'Z';}L=[];R=[];cnt=0;};
  const tri=(o,u,v)=>{for(const g of[1,-1]){const T=[[o.x,o.y],[o.x+g*u[0],o.y+g*u[1]],[o.x+g*v[0],o.y+g*v[1]]];
    if((T[1][0]-T[0][0])*(T[2][1]-T[0][1])-(T[2][0]-T[0][0])*(T[1][1]-T[0][1])<0)T.reverse();d+='M'+T.map(p=>f(p[0])+' '+f(p[1])).join('L')+'Z';}};
  ell(samp[0]);
  for(let i=0;i+1<n;i++){
    const o=samp[i],q=samp[i+1];let dx=q.x-o.x,dy=q.y-o.y;const l=Math.hypot(dx,dy);if(l<1e-6)continue;dx/=l;dy/=l;
    const s0=sup(nb,-dy,dx,press?o.p:1),s1=sup(nb,-dy,dx,press?q.p:1);
    if(ld&&dx*ld[0]+dy*ld[1]<.9994){flush();ell(o);}
    else if(ld&&L.length){const zl=L[L.length-1],zr=R[R.length-1],bl=L[Math.max(0,L.length-2)],br=R[Math.max(0,R.length-2)];
      /* inside a tight curve the edge would run backwards and fold into a loop that cuts a hole: end the piece there and fill the joint with two thin wedges */
      if((o.x+s0[0]-bl[0])*dx+(o.y+s0[1]-bl[1])*dy<0||(o.x-s0[0]-br[0])*dx+(o.y-s0[1]-br[1])*dy<0){flush();tri(o,ld[2],s0);}
      else if(cnt>=40){flush();L=[zl];R=[zr];}/* a long piece is cut on its last edge, so no wedge opens */}
    const ax=L.length?0:ex,A=[o.x-dx*ax,o.y-dy*ax];
    L.push([A[0]+s0[0],A[1]+s0[1]],[q.x+s1[0],q.y+s1[1]]);R.push([A[0]-s0[0],A[1]-s0[1]],[q.x-s1[0],q.y-s1[1]]);
    ld=[dx,dy,s1];cnt++;
  }
  flush();ell(samp[n-1]);return d;
}
const spineD=s=>{const P=s.pts,f=v=>v.toFixed(1);let d=`M${f(P[0][0])} ${f(P[0][1])}`;for(let i=1;i+2<P.length;i+=3)d+=`C${[P[i],P[i+1],P[i+2]].map(p=>f(p[0])+' '+f(p[1])).join(' ')}`;return d;};

/* ---------- image → mask ---------- */
function binarize(data,w,h,opt){
  const n=w*h,m=new Uint8Array(n);let tr=0;for(let i=0;i<n;i++)if(data[i*4+3]<128)tr++;
  const alpha=opt?opt.alpha:tr>n*.05;
  if(alpha){for(let i=0;i<n;i++)m[i]=data[i*4+3]>=128?1:0;return{m,alpha,dark:true,bg:'rgba(0,0,0,0)'};}
  let g=new Float32Array(n);for(let i=0;i<n;i++)g[i]=.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2];
  const t=new Float32Array(n);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0,c=0;for(let k=-1;k<=1;k++){const xx=x+k;if(xx>=0&&xx<w){s+=g[y*w+xx];c++;}}t[y*w+x]=s/c;}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0,c=0;for(let k=-1;k<=1;k++){const yy=y+k;if(yy>=0&&yy<h){s+=t[yy*w+x];c++;}}g[y*w+x]=s/c;}
  const hist=new Float64Array(256);for(let i=0;i<n;i++)hist[Math.max(0,Math.min(255,g[i]|0))]++;
  let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];let sb=0,wb=0,best=0,thr=128;
  for(let i=0;i<256;i++){wb+=hist[i];if(!wb)continue;const wf=n-wb;if(!wf)break;sb+=i*hist[i];const mb=sb/wb,mf=(sum-sb)/wf,v=wb*wf*(mb-mf)**2;if(v>best){best=v;thr=i+.5;}}
  let bd=0,bn=0,r=0,gg=0,bb=0;const edge=i=>{bn++;if(g[i]<thr)bd++;r+=data[i*4];gg+=data[i*4+1];bb+=data[i*4+2];};
  for(let x=0;x<w;x++){edge(x);edge((h-1)*w+x);}for(let y=0;y<h;y++){edge(y*w);edge(y*w+w-1);}
  const dark=opt?opt.dark:bd<bn/2;
  for(let i=0;i<n;i++)m[i]=dark?(g[i]<thr?1:0):(g[i]>thr?1:0);
  return{m,alpha,dark,bg:`rgb(${r/bn|0},${gg/bn|0},${bb/bn|0})`};
}
function comps(m,w,h,val){
  const lab=new Int32Array(w*h).fill(-1),size=[],touch=[],q=new Int32Array(w*h);
  for(let i=0;i<w*h;i++){if(m[i]!==val||lab[i]>=0)continue;const id=size.length;let qh=0,qt=0,c=0,tb=false;q[qt++]=i;lab[i]=id;
    while(qh<qt){const j=q[qh++];c++;const x=j%w,y=j/w|0;if(!x||!y||x===w-1||y===h-1)tb=true;
      if(x>0&&m[j-1]===val&&lab[j-1]<0){lab[j-1]=id;q[qt++]=j-1;}if(x<w-1&&m[j+1]===val&&lab[j+1]<0){lab[j+1]=id;q[qt++]=j+1;}
      if(y>0&&m[j-w]===val&&lab[j-w]<0){lab[j-w]=id;q[qt++]=j-w;}if(y<h-1&&m[j+w]===val&&lab[j+w]<0){lab[j+w]=id;q[qt++]=j+w;}}
    size.push(c);touch.push(tb);}
  return{lab,size,touch};
}
/* a screenshot of Illustrator or a phone holds more than the logo: app bars, rulers, tab titles, the selection frame.
   Keep only the logo: drop ink that touches the image edge (when something else is left), drop hair-thin lines,
   then keep the biggest shape and the shapes near it. */
function keepLogo(m,w,h){
  const c=comps(m,w,h,1),n=c.size.length;if(!n)return;
  const bx=Array.from({length:n},()=>[w,h,-1,-1]);
  for(let i=0;i<w*h;i++){const l=c.lab[i];if(l<0)continue;const x=i%w,y=i/w|0,b=bx[l];if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y;}
  /* a frame or ruler line: a straight line one or two pixels thick, or a rectangle whose ink lies almost all on its own box */
  const onBox=new Float64Array(n);for(let i=0;i<w*h;i++){const l=c.lab[i];if(l<0)continue;const x=i%w,y=i/w|0,b=bx[l];if(x-b[0]<2||b[2]-x<2||y-b[1]<2||b[3]-y<2)onBox[l]++;}
  const frame=l=>{const b=bx[l],bw=b[2]-b[0]+1,bh=b[3]-b[1]+1;return Math.max(bw,bh)>40&&(Math.min(bw,bh)<=3||bw>20&&bh>20&&onBox[l]>.9*c.size[l]);};
  const tot=c.size.reduce((a,b)=>a+b,0),inner=c.size.reduce((a,v,l)=>a+(c.touch[l]?0:v),0);
  /* an app bar: solid, touching the edge, running across most of the picture (a logo cropped tight touches the edge too, but is not a solid block) */
  const bar=l=>{const b=bx[l],bw=b[2]-b[0]+1,bh=b[3]-b[1]+1;return c.touch[l]&&c.size[l]>.75*bw*bh&&(bw>.5*w||bh>.5*h);};
  const ok=c.size.map((v,l)=>!(bar(l)&&inner>tot*.05)&&!frame(l));
  let big=-1;for(let l=0;l<n;l++)if(ok[l]&&(big<0||c.size[l]>c.size[big]))big=l;if(big<0)return;
  const keep=new Uint8Array(n);keep[big]=1;const B=bx[big].slice();
  for(let grow=true;grow;){grow=false;const g=.3*Math.max(B[2]-B[0],B[3]-B[1]);
    for(let l=0;l<n;l++)if(ok[l]&&!keep[l]){const b=bx[l];if(b[0]<=B[2]+g&&b[2]>=B[0]-g&&b[1]<=B[3]+g&&b[3]>=B[1]-g){keep[l]=1;grow=true;B[0]=Math.min(B[0],b[0]);B[1]=Math.min(B[1],b[1]);B[2]=Math.max(B[2],b[2]);B[3]=Math.max(B[3],b[3]);}}}
  for(let i=0;i<w*h;i++){const l=c.lab[i];if(l>=0&&!keep[l])m[i]=0;}
  return B;
}
function prep(src){
  const w0=src.naturalWidth||src.width,h0=src.naturalHeight||src.height;
  const s0=Math.min(1,700/Math.max(w0,h0)),w1=Math.max(1,Math.round(w0*s0)),h1=Math.max(1,Math.round(h0*s0));
  const c1=mk(w1,h1),x1=ctx2(c1);x1.drawImage(src,0,0,w1,h1);
  const b1=binarize(x1.getImageData(0,0,w1,h1).data,w1,h1);
  keepLogo(b1.m,w1,h1);
  let mnx=w1,mny=h1,mxx=-1,mxy=-1;
  for(let y=0;y<h1;y++)for(let x=0;x<w1;x++)if(b1.m[y*w1+x]){if(x<mnx)mnx=x;if(x>mxx)mxx=x;if(y<mny)mny=y;if(y>mxy)mxy=y;}
  if(mxx<0||(mxx-mnx)*(mxy-mny)>w1*h1*.97)throw new Error('لم أجد شكلًا واضحًا على خلفية سادة');
  const bw=(mxx-mnx+1)/s0,bh=(mxy-mny+1)/s0,pad=Math.max(bw,bh)*.05+4/s0;
  const sx=mnx/s0-pad,sy=mny/s0-pad,sw=bw+2*pad,sh=bh+2*pad,T=900/Math.max(sw,sh);
  const W=Math.round(sw*T),H=Math.round(sh*T),c2=mk(W,H),x2=ctx2(c2);
  x2.fillStyle=b1.bg;x2.fillRect(0,0,W,H);x2.drawImage(src,sx,sy,sw,sh,0,0,W,H);
  const id2=x2.getImageData(0,0,W,H).data,m=binarize(id2,W,H,b1).m,m0=m.slice();
  const fg=comps(m,W,H,1),minA=Math.max(12,W*H*2e-5);for(let i=0;i<W*H;i++)if(fg.lab[i]>=0&&fg.size[fg.lab[i]]<minA)m[i]=0;
  const bgc=comps(m,W,H,0),minH=Math.max(10,W*H*1.5e-5);for(let i=0;i<W*H;i++){const l=bgc.lab[i];if(l>=0&&!bgc.touch[l]&&bgc.size[l]<minH)m[i]=1;}
  for(let x=0;x<W;x++){m[x]=0;m[(H-1)*W+x]=0;}for(let y=0;y<H;y++){m[y*W]=0;m[y*W+W-1]=0;}
  setMask(m,W,H);st.T=T;st.crop={sx,sy,T};st.cov=coverage(id2,m,m0,W,H,b1.alpha);
  /* a line of printed Latin letters under the calligraphy (KHUBZA, TURKIANA, a web address) is not drawn with the brush: it is left out of the
     brush drawing and its match, and taken from the original in the final correction */
  st.textM=null;st.maskAll=null;const tm=KN.latin===0?null:latinLines(m,W,H);
  if(tm){const oc=st.origC,m2=new Uint8Array(W*H);for(let i=0;i<W*H;i++)m2[i]=m[i]&&!tm[i]?1:0;setMask(m2,W,H);st.origC=oc;st.maskAll=m;st.textM=tm;}
}
/* lines of writing with clear space between them; a line of separate letters of about the same height filling it reads as Latin. The logo's
   main line (the most ink) always stays with the brush: separate Arabic letters (أوسان، كالا) can pass for Latin */
function latinLines(m,W,H){const dt=edt(m,W,H),sk=thin(m,W,H),r=[];for(let i=0;i<W*H;i++)if(sk[i])r.push(2*dt[i]);r.sort((a,b)=>a-b);const est=r[r.length>>1]||10;
  const rows=new Float64Array(H);for(let i=0;i<W*H;i++)if(m[i])rows[i/W|0]++;
  const gapMin=Math.max(6,.45*est),bands=[];for(let y=0,y0=-1,gap=0;y<=H;y++){const on=y<H&&rows[y]>0;
    if(on){if(y0<0)y0=y;gap=0;}else if(y0>=0){gap++;if(gap>=gapMin||y===H){bands.push([y0,y-gap]);y0=-1;gap=0;}}}
  if(bands.length<2)return null;
  const lab=comps(m,W,H,1),info=bands.map(b=>({y0:b[0],y1:b[1],h:[],big:0,ink:0,ls:[]})),cb=new Map();
  for(let i=0;i<W*H;i++){const l=lab.lab[i];if(l<0)continue;let b=cb.get(l);if(!b){b=[1e9,-1,0];cb.set(l,b);}const y=i/W|0;if(y<b[0])b[0]=y;if(y>b[1])b[1]=y;b[2]++;}
  for(const[l,b]of cb){const cy=(b[0]+b[1])/2,k=info.findIndex(o=>cy>=o.y0-gapMin&&cy<=o.y1+gapMin);if(k>=0){const o=info[k];o.h.push([b[1]-b[0]+1,b[2]]);o.big=Math.max(o.big,b[2]);o.ink+=b[2];o.ls.push(l);}}
  const main=info.reduce((a,o,k)=>o.ink>info[a].ink?k:a,0),drop=new Set();
  info.forEach((o,k)=>{if(k===main)return;const hs=o.h.filter(v=>v[1]>=.15*o.big).map(v=>v[0]),mu=hs.reduce((a,b)=>a+b,0)/(hs.length||1),sd=Math.sqrt(hs.reduce((a,b)=>a+(b-mu)**2,0)/(hs.length||1));
    if(hs.length>=4&&sd<.3*mu&&mu>.5*(o.y1-o.y0+1))for(const l of o.ls)drop.add(l);});
  if(!drop.size)return null;const t=new Uint8Array(W*H);for(let i=0;i<W*H;i++)if(lab.lab[i]>=0&&drop.has(lab.lab[i]))t[i]=1;return t;}
/* how much of each pixel the ink covers (0–1), from the picture's own grey levels and not only black or white: the edge of the letter lies
   where the coverage crosses one half, finer than a pixel. Ink and paper levels are read inside the letters and away from them */
function coverage(d,m,m0,W,H,alpha){const n=W*H,c=new Float32Array(n);
  if(alpha){for(let i=0;i<n;i++)c[i]=d[i*4+3]/255;}
  else{const g=new Float32Array(n);for(let i=0;i<n;i++)g[i]=.299*d[i*4]+.587*d[i*4+1]+.114*d[i*4+2];const In=[],Out=[];
    for(let y=2;y<H-2;y+=1)for(let x=2;x<W-2;x+=1){const i=y*W+x;let all=true;for(const o of[-2,2,-2*W,2*W])if(m0[i+o]!==m0[i]){all=false;break;}if(all)(m0[i]?In:Out).push(g[i]);}
    const med=a=>{if(!a.length)return null;a.sort((u,v)=>u-v);return a[a.length>>1];},ink=med(In),bg=med(Out);
    if(ink==null||bg==null||Math.abs(ink-bg)<20){for(let i=0;i<n;i++)c[i]=m[i];return c;}
    for(let i=0;i<n;i++)c[i]=Math.min(1,Math.max(0,(g[i]-bg)/(ink-bg)));}
  /* what the clean-up changed (specks dropped, pin holes filled, the frame) follows the clean mask */
  for(let i=0;i<n;i++)if(m[i]!==m0[i])c[i]=m[i];
  for(let x=0;x<W;x++){c[x]=0;c[(H-1)*W+x]=0;}for(let y=0;y<H;y++){c[y*W]=0;c[y*W+W-1]=0;}return c;}
/* outlines where a coverage field crosses one half (marching squares on the pixel centres): corners between pixels, not on their edges */
function isoLoops(G,W,H){const v=(x,y)=>x<0||y<0||x>=W||y>=H?0:G[y*W+x],pt=new Map(),seg=[];
  const key=(h,x,y)=>(h?1:0)+2*((y+1)*(W+2)+(x+1));
  const P=(h,x,y)=>{const k=key(h,x,y);if(!pt.has(k)){const a=v(x,y),b=h?v(x+1,y):v(x,y+1),t=Math.abs(b-a)<1e-9?.5:Math.min(1,Math.max(0,(.5-a)/(b-a)));pt.set(k,h?[x+t+.5,y+.5]:[x+.5,y+t+.5]);}return k;};
  for(let y=-1;y<H;y++)for(let x=-1;x<W;x++){const a=v(x,y),b=v(x+1,y),c=v(x+1,y+1),d=v(x,y+1),A=a>.5,B=b>.5,C=c>.5,D=d>.5;if(A===B&&B===C&&C===D)continue;
    const T=A!==B?P(1,x,y):-1,Rr=B!==C?P(0,x+1,y):-1,Bo=D!==C?P(1,x,y+1):-1,L=A!==D?P(0,x,y):-1,e=[T,Rr,Bo,L].filter(q=>q>=0);
    if(e.length===2){seg.push(e);continue;}
    const ctr=(a+b+c+d)/4>.5;if(A===C){if(ctr===A){seg.push([T,Rr],[Bo,L]);}else seg.push([L,T],[Rr,Bo]);}else{if(ctr===B){seg.push([L,T],[Rr,Bo]);}else seg.push([T,Rr],[Bo,L]);}}
  const adj=new Map();seg.forEach((s,i)=>{for(const k of s){let l=adj.get(k);if(!l)adj.set(k,l=[]);l.push(i);}});
  const used=new Uint8Array(seg.length),loops=[];
  for(let i=0;i<seg.length;i++){if(used[i])continue;const L=[];let si=i,k=seg[i][0];
    while(si>=0&&!used[si]){used[si]=1;L.push(pt.get(k));const s2=seg[si],nk=s2[0]===k?s2[1]:s2[0];k=nk;const l=adj.get(k)||[];si=l.find(j=>!used[j])??-1;}
    if(L.length>=4)loops.push(L);}
  return loops;}
function setMask(m,W,H){
  st.W=W;st.H=H;st.mask=m;
  const Wh=Math.ceil(W/2),Hh=Math.ceil(H/2),mh=new Uint8Array(Wh*Hh);
  for(let y=0;y<Hh;y++)for(let x=0;x<Wh;x++){let c=0;for(let k=0;k<4;k++){const xx=2*x+(k&1),yy=2*y+(k>>1);if(xx<W&&yy<H&&m[yy*W+xx])c++;}mh[y*Wh+x]=c>=2?1:0;}
  st.maskH=mh;st.Wh=Wh;st.Hh=Hh;
  const oc=mk(W,H),ox=ctx2(oc),id=ox.createImageData(W,H);for(let i=0;i<W*H;i++)if(m[i]){id.data[i*4+3]=255;}ox.putImageData(id,0,0);st.origC=oc;
  let mnx=W,mxx=0;for(let i=0;i<W*H;i++)if(m[i]){const x=i%W;if(x<mnx)mnx=x;if(x>mxx)mxx=x;}st.bw=Math.max(1,mxx-mnx+1);
}

/* ---------- distance transform & skeleton ---------- */
function edt(mask,W,H){
  const INF=1e20,M=Math.max(W,H),f=new Float64Array(M),d=new Float64Array(M),v=new Int32Array(M),z=new Float64Array(M+1),g=new Float32Array(W*H);
  const one=n=>{let k=0;v[0]=0;z[0]=-INF;z[1]=INF;for(let q=1;q<n;q++){let s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*q-2*v[k]);while(s<=z[k]){k--;s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*q-2*v[k]);}k++;v[k]=q;z[k]=s;z[k+1]=INF;}
    k=0;for(let q=0;q<n;q++){while(z[k+1]<q)k++;d[q]=(q-v[k])*(q-v[k])+f[v[k]];}};
  for(let x=0;x<W;x++){for(let y=0;y<H;y++)f[y]=mask[y*W+x]?INF:0;one(H);for(let y=0;y<H;y++)g[y*W+x]=d[y];}
  for(let y=0;y<H;y++){for(let x=0;x<W;x++)f[x]=g[y*W+x];one(W);for(let x=0;x<W;x++)g[y*W+x]=Math.sqrt(d[x]);}
  return g;
}
function thin(mask,W,H){
  const im=new Uint8Array(mask);let cand=[];for(let i=0;i<W*H;i++)if(im[i])cand.push(i);let ch=true;const del=[];
  while(ch){ch=false;
    for(let pass=0;pass<2;pass++){del.length=0;
      for(const i of cand){if(!im[i])continue;
        const p2=im[i-W],p3=im[i-W+1],p4=im[i+1],p5=im[i+W+1],p6=im[i+W],p7=im[i+W-1],p8=im[i-1],p9=im[i-W-1];
        const B=p2+p3+p4+p5+p6+p7+p8+p9;if(B<2||B>6)continue;
        const A=(!p2&&p3?1:0)+(!p3&&p4?1:0)+(!p4&&p5?1:0)+(!p5&&p6?1:0)+(!p6&&p7?1:0)+(!p7&&p8?1:0)+(!p8&&p9?1:0)+(!p9&&p2?1:0);if(A!==1)continue;
        if(pass===0){if(p2&&p4&&p6)continue;if(p4&&p6&&p8)continue;}else{if(p2&&p4&&p8)continue;if(p2&&p6&&p8)continue;}
        del.push(i);}
      for(const i of del)im[i]=0;if(del.length)ch=true;}
    cand=cand.filter(i=>im[i]);}
  return im;
}
function buildGraph(sk,dt,W,H){
  const N8=[-W-1,-W,-W+1,1,W+1,W,W-1,-1],ty=new Uint8Array(W*H);
  for(let i=0;i<W*H;i++){if(!sk[i])continue;let c=0,t=0;for(let k=0;k<8;k++){const a=sk[i+N8[k]],b=sk[i+N8[(k+1)&7]];if(a)c++;if(!a&&b)t++;}
    ty[i]=c<=1?2:t>=3?3:(t===1&&c===2)?2:1;}
  const nid=new Int32Array(W*H).fill(-1),nodes=[];
  for(let i=0;i<W*H;i++){if(ty[i]<2||nid[i]>=0)continue;const id=nodes.length;nid[i]=id;let sx=0,sy=0,c=0;
    if(ty[i]===3){const q=[i];while(q.length){const j=q.pop();sx+=j%W;sy+=j/W|0;c++;for(const o of N8){const k=j+o;if(ty[k]===3&&nid[k]<0){nid[k]=id;q.push(k);}}}}
    else{sx=i%W;sy=i/W|0;c=1;}
    const x=sx/c,y=sy/c;nodes.push({x,y,r:Math.max(1,dt[Math.round(y)*W+Math.round(x)]||dt[i]),j:ty[i]===3,ends:[]});}
  const vis=new Uint8Array(W*H),edges=[],seen=new Set(),xy=i=>[i%W,i/W|0],ORD=[-W,1,W,-1,-W-1,-W+1,W+1,W-1];
  const walk=(s0,first)=>{const a=nid[s0],pts=[xy(s0)];let prev=s0,cur=first;
    for(let g=0;g<W*H;g++){pts.push(xy(cur));if(nid[cur]>=0)return{pts,a,b:nid[cur]};vis[cur]=1;let nx=-1;
      for(const o of N8){const k=cur+o;if(k!==prev&&sk[k]&&nid[k]>=0&&(nid[k]!==a||pts.length>3)){nx=k;break;}}
      if(nx<0)for(const o of ORD){const k=cur+o;if(sk[k]&&!vis[k]&&nid[k]<0){nx=k;break;}}
      if(nx<0){const id=nodes.length;nodes.push({x:cur%W,y:cur/W|0,r:Math.max(1,dt[cur]),j:false,ends:[]});nid[cur]=id;return{pts,a,b:id};}
      prev=cur;cur=nx;}
    return{pts,a,b:a};};
  for(let i=0;i<W*H;i++){if(nid[i]<0)continue;for(const o of N8){const k=i+o;if(!sk[k])continue;
    if(nid[k]>=0){if(nid[k]!==nid[i]){const key=Math.min(i,k)+','+Math.max(i,k);if(!seen.has(key)){seen.add(key);edges.push({pts:[xy(i),xy(k)],a:nid[i],b:nid[k]});}}continue;}
    if(!vis[k])edges.push(walk(i,k));}}
  for(let i=0;i<W*H;i++){if(!sk[i]||vis[i]||nid[i]>=0)continue;
    const q=[i],cc=[i];vis[i]=2;while(q.length){const j=q.pop();for(const o of N8){const k=j+o;if(sk[k]&&!vis[k]&&nid[k]<0){vis[k]=2;q.push(k);cc.push(k);}}}
    if(cc.length<8)continue;for(const k of cc)vis[k]=0;
    const id=nodes.length;nodes.push({x:i%W,y:i/W|0,r:Math.max(1,dt[i]),j:true,ends:[]});nid[i]=id;
    for(const o of N8){const k=i+o;if(sk[k]&&!vis[k]&&nid[k]<0){edges.push(walk(i,k));break;}}}
  for(const e of edges){let L=0;for(let i=1;i<e.pts.length;i++)L+=Math.hypot(e.pts[i][0]-e.pts[i-1][0],e.pts[i][1]-e.pts[i-1][1]);e.len=L;e.alive=true;}
  /* merge junctions joined by a very short edge (an X crossing becomes one node) */
  const par=nodes.map((_,i)=>i),fd=i=>{while(par[i]!==i)i=par[i]=par[par[i]];return i;};
  for(const e of edges){const A=nodes[fd(e.a)],B=nodes[fd(e.b)];if(e.a!==e.b&&A.j&&B.j&&fd(e.a)!==fd(e.b)&&e.len<.9*(A.r+B.r)){const ra=fd(e.a),rb=fd(e.b);par[rb]=ra;A.x=(A.x+B.x)/2;A.y=(A.y+B.y)/2;A.r=Math.max(A.r,B.r);e.alive=false;}}
  for(const e of edges){e.a=fd(e.a);e.b=fd(e.b);if(e.alive&&e.a===e.b&&e.len<2.5*nodes[e.a].r)e.alive=false;}
  const deg=n=>n.ends.filter(([ei])=>edges[ei].alive).length;
  edges.forEach((e,i)=>{if(!e.alive)return;nodes[e.a].ends.push([i,0]);nodes[e.b].ends.push([i,1]);});
  /* prune spurs: short twigs from a junction to a free tip */
  for(let it=0;it<6;it++){let ch=false;
    for(const e of edges){if(!e.alive||e.a===e.b)continue;const A=nodes[e.a],B=nodes[e.b],da=deg(A),db=deg(B);
      const tip=da===1&&db>=3?A:db===1&&da>=3?B:null;if(!tip)continue;const jn=tip===A?B:A;
      if(e.len<Math.max(3,1.3*jn.r+2)){e.alive=false;ch=true;}}
    if(!ch)break;}
  for(const n of nodes){n.ends=n.ends.filter(([ei])=>edges[ei].alive);n.deg=n.ends.length;}
  return{nodes,edges};
}
function endDir(e,s,nd){
  const P=s?e.pts.slice().reverse():e.pts;let acc=0,pA=null,pB=null;const r=nd.r,span=Math.max(6,1.5*r);
  for(let i=1;i<P.length;i++){acc+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);if(!pA&&acc>=.8*r)pA=[P[i],acc];if(pA&&acc>=pA[1]+span){pB=P[i];break;}}
  if(!pA||!pB)return V.nrm(V.sub(P[P.length-1],[nd.x,nd.y]));
  return V.nrm(V.sub(pB,pA[0]));
}
function chainUp(G){
  const{nodes,edges}=G,pair=new Map(),K=(e,s)=>e*2+s;
  for(const nd of nodes){const E=nd.ends;if(E.length<2)continue;const D=E.map(([ei,s])=>endDir(edges[ei],s,nd)),c=[];
    for(let i=0;i<E.length;i++)for(let j=i+1;j<E.length;j++)c.push([Math.acos(Math.max(-1,Math.min(1,-V.dot(D[i],D[j])))),i,j]);
    c.sort((a,b)=>a[0]-b[0]);const used=new Set();
    for(const[dev,i,j]of c){if(used.has(i)||used.has(j))continue;if(E.length===2&&(dev<70*D2R||Math.min(edges[E[i][0]].pts.length,edges[E[j][0]].pts.length)<G.est*1.2)||dev<60*D2R){pair.set(K(...E[i]),E[j]);pair.set(K(...E[j]),E[i]);used.add(i);used.add(j);}}}
  const used=new Uint8Array(edges.length),chains=[];
  const follow=(e,s)=>{const seq=[];let ce=e,cs=s,closed=false;
    for(;;){used[ce]=1;seq.push([ce,cs]);const nx=pair.get(K(ce,1-cs));if(!nx)break;if(used[nx[0]]){closed=nx[0]===seq[0][0]&&nx[1]===seq[0][1];break;}ce=nx[0];cs=nx[1];}
    return{seq,closed};};
  edges.forEach((e,i)=>{if(!e.alive)return;for(const s of[0,1])if(!used[i]&&!pair.has(K(i,s)))chains.push(follow(i,s));});
  edges.forEach((e,i)=>{if(e.alive&&!used[i])chains.push(follow(i,0));});
  return chains;
}
function trim(P,nd,end){const r=nd.r;if(P.length<4)return P;const d=p=>Math.hypot(p[0]-nd.x,p[1]-nd.y);
  if(end){let k=P.length-1;while(k>1&&d(P[k])<r)k--;return P.slice(0,k+1);}let k=0;while(k<P.length-2&&d(P[k])<r)k++;return P.slice(k);}
function smooth(P,it){if(P.length<5)return P;let A=P;for(let t=0;t<it;t++){const B=A.map(p=>p.slice());for(let i=2;i<A.length-2;i++)for(const c of[0,1])B[i][c]=(A[i-2][c]+2*A[i-1][c]+3*A[i][c]+2*A[i+1][c]+A[i+2][c])/9;A=B;}return A;}
function resample(P,step){if(P.length<2)return P.map(p=>p.slice());const o=[P[0].slice()];let carry=0;
  for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);let t=step-carry;while(t<=L){o.push([a[0]+(b[0]-a[0])*t/L,a[1]+(b[1]-a[1])*t/L]);t+=step;}carry=L-(t-step);}
  const l=P[P.length-1],q=o[o.length-1];if(Math.hypot(l[0]-q[0],l[1]-q[1])>step*.3)o.push(l.slice());return o;}
function toPoly(ch,G){
  const{nodes:N,edges:E}=G;let out=[];
  ch.seq.forEach(([ei,s],k)=>{const e=E[ei];let P=s?e.pts.slice().reverse():e.pts.slice();if(k>0){const nd=N[s?e.b:e.a];P=trim(P,nd,false);out=trim(out,nd,true);}out=out.concat(P);});
  const f=ch.seq[0],l=ch.seq[ch.seq.length-1],nA=N[f[1]?E[f[0]].b:E[f[0]].a],nB=N[l[1]?E[l[0]].a:E[l[0]].b];
  if(ch.closed&&out.length>6){out=trim(trim(out,nA,false),nA,true);out.push(out[0].slice());}
  return{pts:resample(smooth(out,3),2),freeA:!ch.closed&&nA.deg===1,freeB:!ch.closed&&nB.deg===1,closed:ch.closed};
}
/* the calligrapher lifts the pen at a sharp corner (the apex of A, the elbow of ك, where the alif rises from the line): cut a line where it turns
   sharply within a short stretch. A corner turns all at once (the turn over a short window is nearly all of the turn over twice that window);
   a tight round curve turns gradually, and stays one stroke */
function splitCusps(L,est,dt){
  const P=L.pts,n=P.length,k=Math.max(3,Math.round(.35*est/2));if(n<4*k)return[L];
  /* at a thick elbow the spine turns over a stretch as long as the stroke is thick: the window follows the local half width */
  /* the angle between the two arms, read just outside the bend (a thick elbow rounds the spine over about one stroke width);
     a corner shows the same angle near and far, a round curve shows about twice the angle further out */
  const kw=P.map(p=>Math.max(2,Math.round(bil(dt,st.W,p[0],p[1])/2))),cut=[];
  const dir=(i,j)=>V.nrm(V.sub(P[Math.max(0,Math.min(n-1,j))],P[Math.max(0,Math.min(n-1,i))])),ang=(u,v)=>Math.acos(Math.max(-1,Math.min(1,V.dot(u,v))));
  const near=i=>{const w=kw[i];return ang(dir(i-2*w,i-w),dir(i+w,i+2*w));},T=P.map((_,i)=>{const w=kw[i];return i<2*w||i>=n-2*w?0:near(i);});
  for(let i=0;i<n;i++){const w=kw[i];if(T[i]<75*D2R)continue;let mx=true;for(let j=-w;j<=w;j++)if(j&&T[i+j]>T[i]+(j>0?0:1e-9)){mx=false;break;}if(!mx)continue;
    if(i<4*w||i>=n-4*w)continue;const far=ang(dir(i-4*w,i-2*w),dir(i+2*w,i+4*w));if(far>1.4*T[i]&&far>T[i]+25*D2R)continue;
    /* both arms nearly straight: a spiral tightening into its end, or a round bowl, curves all along its arms */
    if(ang(dir(i-4*w,i-2*w),dir(i-2*w,i-w))>35*D2R||ang(dir(i+w,i+2*w),dir(i+2*w,i+4*w))>35*D2R)continue;
    if(cut.length&&i-cut[cut.length-1]<3*w||(i-(cut.length?cut[cut.length-1]:0))*2<1.2*est||(n-1-i)*2<1.2*est)continue;cut.push(i);}
  if(!cut.length)return[L];
  if(L.closed){const c0=cut[0],R=P.slice(c0).concat(P.slice(1,c0+1));const sh=cut.map(c=>c-c0).slice(1);const out=[];let a=0;for(const c of sh.concat([R.length-1])){if(c-a>=3)out.push({pts:R.slice(a,c+1),freeA:true,freeB:true,closed:false});a=c;}return out.length?out:[L];}
  const out=[];let a=0;for(const c of cut.concat([n-1])){if(c-a>=3)out.push({pts:P.slice(a,c+1),freeA:a?true:L.freeA,freeB:c<n-1?true:L.freeB,closed:false});a=c;}
  return out.length?out:[L];
}
function bil(g,W,x,y){const x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0,i=y0*W+x0;return(g[i]*(1-fx)+g[i+1]*fx)*(1-fy)+(g[i+W]*(1-fx)+g[i+W+1]*fx)*fy;}
function occ(x,y){const W=st.W,m=st.mask;if(x<0||y<0||x>=W-1||y>=st.H-1)return 0;const x0=x|0,y0=y|0,fx=x-x0,fy=y-y0,i=y0*W+x0;return(m[i]*(1-fx)+m[i+1]*fx)*(1-fy)+(m[i+W]*(1-fx)+m[i+W+1]*fx)*fy;}
function march(x,y,nx,ny,lim){let pv=occ(x,y);for(let d=.25;d<lim;d+=.25){const v=occ(x+nx*d,y+ny*d);if(v<.5)return d-.25+.25*(pv-.5)/((pv-v)||1);pv=v;}return lim;}
/* width across the stroke, measured along the normal to both edges; the spine is moved to the midpoint */
function widthSamples(L,dt,J){
  const P=L.pts,n=P.length,out=[],off=[];let s=0;
  for(let i=0;i<n;i++){if(i)s+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);const a=P[Math.max(0,i-3)],b=P[Math.min(n-1,i+3)],t=V.nrm(V.sub(b,a)),nx=-t[1],ny=t[0];
    const d0=bil(dt,st.W,P[i][0],P[i][1]),lim=4*d0+6,dp=march(P[i][0],P[i][1],nx,ny,lim),dm=march(P[i][0],P[i][1],-nx,-ny,lim);let w=dp+dm,o=(dp-dm)/2;
    const bad=w>Math.max(6,3.2*d0)||Math.abs(o)>.45*w;if(bad){w=2*d0-1;o=0;}
    out.push({th:Math.atan2(-t[1],t[0]),w,s,nx,ny,bad,nearJ:J.some(j=>Math.hypot(P[i][0]-j.x,P[i][1]-j.y)<1.5*j.r+2)});off.push(o);}
  for(let i=0;i<n;i++){const o=out[i];if(o.nearJ||o.bad)continue;const w=off.slice(Math.max(0,i-3),i+4).sort((a,b)=>a-b),m=w[w.length>>1];P[i]=[P[i][0]+o.nx*m,P[i][1]+o.ny*m];}
  const ws=out.map(o=>o.w).sort((a,b)=>a-b),rm=(ws[ws.length>>1]||2)/2;
  for(const o of out){o.end=(L.freeA&&o.s<1.5*rm)||(L.freeB&&s-o.s<1.5*rm);o.ok=!o.nearJ&&!o.end&&!o.bad&&o.w>1;}
  return out;
}
/* one median width per 5° of direction, every direction weighted the same: long straight strokes give thousands of samples at one angle and the hairlines only a few,
   yet the hairlines tell the roundness; the median shrugs off tapers, pressure and junctions */
function nibBins(S0){const bins=Array.from({length:36},()=>[]);for(const o of S0)bins[Math.round(((o.th/D2R)%180+180)%180/5)%36].push(o.w);
  const B=[];bins.forEach((v,k)=>{if(v.length>=3){v.sort((a,b)=>a-b);B.push({th:k*5*D2R,w:v[v.length>>1]});}});return B;}
function nibEval(B,ph,r){let num=0,den=0;const g=B.map(o=>{const d=o.th-ph;return 2*Math.sqrt(Math.sin(d)**2+r*r*Math.cos(d)**2);});
  B.forEach((o,i)=>{num+=o.w*g[i];den+=g[i]*g[i];});const a=num/(den||1e-9);let c=0;B.forEach((o,i)=>{c+=Math.abs(o.w-a*g[i]);});return{ph,r,a,c};}
function fitBins(B){
  let best={c:Infinity};
  for(let dg=0;dg<180;dg+=1)for(let r=.02;r<=1.001;r+=.01){const e=nibEval(B,dg*D2R,Math.min(1,r));if(e.c<best.c)best=e;}
  const b0=best;for(let dd=-1;dd<=1;dd+=.1)for(let dr=-.01;dr<=.01;dr+=.002){const e=nibEval(B,b0.ph+dd*D2R,Math.min(1,Math.max(.015,b0.r+dr)));if(e.c<best.c)best=e;}
  let ang=best.ph/D2R;ang=((ang+90)%180+180)%180-90;return{ang:+ang.toFixed(1),round:best.r,size:2*best.a,c:best.c};}
function fitNib(S0){
  const n=S0.length;
  if(n<6){const w=n?S0.map(s=>s.w).sort((a,b)=>a-b)[n>>1]:12;return{ang:45,round:1,size:Math.max(2,w)};}
  const B=nibBins(S0);
  if(B.length<4){const w=S0.map(s=>s.w).sort((a,b)=>a-b);return{ang:45,round:1,size:Math.max(2,w[w.length>>1])};}
  return fitBins(B);
}
/* the first engine's reading: every width sample counts (long strokes weigh more), robust weights shrug off tapers and junctions.
   It reads a rounder nib and leaves more to pressure, which follows designed lettering (cut ends, swelling strokes) better than a strict flat pen */
function fitNibW(S0){
  const stp=Math.max(1,Math.floor(S0.length/3000)),S=S0.filter((_,i)=>i%stp===0),n=S.length;
  if(n<6){const w=n?S.map(s=>s.w).sort((a,b)=>a-b)[n>>1]:12;return{ang:45,round:1,size:Math.max(2,w)};}
  const w=S.map(s=>s.w),kk=w.map(v=>Math.max(1.2,.1*v)),s2=new Float64Array(n),c2=new Float64Array(n);
  const ev=(ph,r,wt)=>{let num=0,den=0;for(let i=0;i<n;i++){const d=S[i].th-ph;s2[i]=Math.sin(d)**2;c2[i]=Math.cos(d)**2;}
    const g=new Float64Array(n);for(let i=0;i<n;i++){g[i]=2*Math.sqrt(s2[i]+r*r*c2[i]);const o=wt?wt[i]:1;num+=o*w[i]*g[i];den+=o*g[i]*g[i];}
    const a=num/(den||1e-9);let c=0;for(let i=0;i<n;i++)c+=Math.min(Math.abs(w[i]-a*g[i]),kk[i]);return{ph,r,a,c,g};};
  const R=[];for(let r=.02;r<1;r*=1.1)R.push(r);R.push(1);
  let best={c:Infinity};
  for(let dg=0;dg<180;dg+=2)for(const r of R){const e=ev(dg*D2R,r);if(e.c<best.c)best=e;}
  for(let it=0;it<3;it++){const wt=w.map((v,i)=>{const q=(v-best.a*best.g[i])/kk[i];return 1/(1+q*q);}),b0=best;
    for(let dd=-2;dd<=2;dd+=.25)for(let k=-4;k<=4;k++){const r=Math.min(1,Math.max(.015,b0.r*1.035**k)),e=ev(b0.ph+dd*D2R,r,wt);if(e.c<best.c)best=e;}}
  let ang=best.ph/D2R;ang=((ang+90)%180+180)%180-90;
  return{ang:+ang.toFixed(1),round:best.r,size:2*best.a};
}
function extendEnd(P,p,nb){
  const n=P.length;if(n<3)return;const e=P[n-1],t=V.nrm(V.sub(e,P[Math.max(0,n-4)])),k=p[n-1],h=Math.abs(V.dot(sup(nb,t[0],t[1],k),t));
  let D=0;for(;D<nb.A*2.2;D+=.5){const x=Math.round(e[0]+t[0]*D),y=Math.round(e[1]+t[1]*D);if(x<0||y<0||x>=st.W||y>=st.H||!st.mask[y*st.W+x])break;}
  const ext=D-h;if(ext>.8){const m=Math.ceil(ext/2);for(let i=1;i<=m;i++){P.push([e[0]+t[0]*ext*i/m,e[1]+t[1]*ext*i/m]);p.push(k);}}
}
function binPP(P,p){const s=[0];for(let i=1;i<P.length;i++)s.push(s[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));const L=s[s.length-1]||1,sum=new Float64Array(NP),cnt=new Float64Array(NP);
  for(let i=0;i<P.length;i++){const b=Math.min(NP-1,Math.round(s[i]/L*(NP-1)));sum[b]+=p[i];cnt[b]++;}
  const o=[];for(let b=0;b<NP;b++)o.push(cnt[b]?sum[b]/cnt[b]:NaN);fillNaN(o);return o.map((v,i,a)=>+((a[Math.max(0,i-1)]+2*v+a[Math.min(NP-1,i+1)])/4).toFixed(3));}
function fillNaN(a){const idx=a.map((v,i)=>isNaN(v)?-1:i).filter(i=>i>=0);if(!idx.length){a.fill(1);return;}
  for(let i=0;i<a.length;i++){if(!isNaN(a[i]))continue;let l=-1,r=-1;for(const j of idx){if(j<i)l=j;else{r=j;break;}}a[i]=l<0?a[r]:r<0?a[l]:a[l]+(a[r]-a[l])*(i-l)/(r-l);}}
function makeStroke(L,nb,lab){
  let P=L.pts.map(q=>q.slice());const smp=L.smp,len=smp.length?smp[smp.length-1].s:0;
  if(len<4){const c0=P[Math.floor(P.length/2)]||P[0],li=lab.lab[Math.round(c0[1])*st.W+Math.round(c0[0])],c=[c0[0]+.5,c0[1]+.5],area=li>=0?lab.size[li]:0,e=Math.PI*nb.A*nb.B;
    if(!area||area>6*e)return null;let k=1,Ld=(area-e)/(2*nb.A);if(Ld<1){k=Math.max(.2,Math.min(1,Math.sqrt(area/e)));Ld=1;}
    return{pts:[[c[0]-nb.vx*Ld/2,c[1]-nb.vy*Ld/2],[c[0]-nb.vx*Ld/6,c[1]-nb.vy*Ld/6],[c[0]+nb.vx*Ld/6,c[1]+nb.vy*Ld/6],[c[0]+nb.vx*Ld/2,c[1]+nb.vy*Ld/2]],pp:Array(NP).fill(+k.toFixed(3)),v:0};}
  let p=smp.map(o=>o.nearJ||o.w<=0?NaN:Math.min(1.6,Math.max(.06,o.w/wModel(nb,o.th))));fillNaN(p);
  const q=p.slice();for(let i=0;i<p.length;i++){const w=q.slice(Math.max(0,i-4),i+5).sort((a,b)=>a-b);p[i]=w[w.length>>1];}
  if(L.freeB)extendEnd(P,p,nb);
  if(L.freeA){P.reverse();p.reverse();extendEnd(P,p,nb);P.reverse();p.reverse();}
  const pts=fitCurve(P,1.3).map(q=>[+(q[0]+.5).toFixed(2),+(q[1]+.5).toFixed(2)]);if(pts.length<4)return null;
  return{pts,pp:binPP(P,p),v:0};
}
/* small isolated marks (dots, hamza): try straight nib strokes in every direction, keep whichever matches its blob best */
function fitMarks(S,lab,nb){
  const mid=s=>{const g=sampleStroke(s,2),o=g[g.length>>1];return lab.lab[Math.round(o.y-.5)*st.W+Math.round(o.x-.5)];},ids=S.map(mid),cnt=new Map();
  ids.forEach(i=>cnt.set(i,(cnt.get(i)||0)+1));const W=st.W,e=Math.PI*nb.A*nb.B;
  const line=(cx,cy,dg,L,kk)=>{const dx=Math.cos(dg*D2R),dy=-Math.sin(dg*D2R);return{pts:[[cx-dx*L/2,cy-dy*L/2],[cx-dx*L/6,cy-dy*L/6],[cx+dx*L/6,cy+dy*L/6],[cx+dx*L/2,cy+dy*L/2]].map(p=>[+p[0].toFixed(2),+p[1].toFixed(2)]),pp:Array(NP).fill(+kk.toFixed(3)),ax:[],v:0};};
  /* a dot is one short push of the pen: the nib set down and moved a little, which leaves a parallelogram (a diamond when the nib is turned for it).
     The main pen angle comes first; a dot gets its own pen angle only if that draws it clearly better */
  const fitBlob=(px,s0)=>{let x0=1e9,y0=1e9,x1=-1,y1=-1,cx=0,cy=0;for(const i of px){const x=i%W,y=i/W|0;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);cx+=x;cy+=y;}
    const area=px.length;cx=cx/area+.5;cy=cy/area+.5;const m=Math.ceil(nb.A)+4,w=x1-x0+1+2*m,h=y1-y0+1+2*m,loc=new Uint8Array(w*h);
    for(const i of px)loc[((i/W|0)-y0+m)*w+i%W-x0+m]=1;
    /* a straight push of the nib covers the points within one nib of the segment (measured in the nib's own frame, where the nib is a circle):
       counted directly, without drawing on a canvas, which made the analysis slow on a phone */
    let nIn=0;for(let i=0;i<w*h;i++)nIn+=loc[i];
    const score=t=>{const nb=nib(t.ang!=null?{...st.brush,ang:t.ang}:st.brush),k=t.pp[0],A=nb.A*k,B=Math.max(.3,nb.B*k),P=t.pts[0],Q=t.pts[3];
      const fu=(X,Y)=>(X*nb.ux+Y*nb.uy)/A,fv=(X,Y)=>(X*nb.vx+Y*nb.vy)/B,pu=fu(P[0],P[1]),pv=fv(P[0],P[1]),du=fu(Q[0],Q[1])-pu,dv=fv(Q[0],Q[1])-pv,dd=du*du+dv*dv||1e-9;
      let I=0,U=nIn;for(let ly=0;ly<h;ly++){const Y=ly+y0-m+.5;for(let lx=0;lx<w;lx++){const X=lx+x0-m+.5,qu=fu(X,Y)-pu,qv=fv(X,Y)-pv,s=Math.max(0,Math.min(1,(qu*du+qv*dv)/dd)),eu=qu-s*du,ev=qv-s*dv;
        if(eu*eu+ev*ev<=1){if(loc[ly*w+lx])I++;else U++;}}}return U?I/U:0;};
    const search=a=>{const nb2=a==null?nb:nib({...st.brush,ang:a});let b={v:-1};const mkT=(dg,L,kk)=>{const t=line(cx,cy,dg,L,kk);if(a!=null)t.ang=+a.toFixed(1);return t;};
      for(let dg=0;dg<180;dg+=6){let L=(area-e)/wModel(nb2,dg*D2R),kk=1;if(L<1){L=1;kk=Math.max(.2,Math.sqrt(area/e));}const t=mkT(dg,L,kk),v=score(t);if(v>b.v)b={t,v,dg,L,kk};}
      for(let it=0;it<3;it++)for(const[dd,fl,fk]of[[3,1,1],[-3,1,1],[1,1,1],[-1,1,1],[0,1.12,1],[0,.89,1],[0,1,1.08],[0,1,.93]]){const t=mkT(b.dg+dd,b.L*fl,Math.min(1.6,b.kk*fk)),v=score(t);if(v>b.v)b={t,v,dg:b.dg+dd,L:b.L*fl,kk:Math.min(1.6,b.kk*fk)};}
      return b;};
    let best=s0?{t:s0,v:score(s0)}:{v:-1};const m0=search(null);if(m0.v>best.v)best=m0;
    if(best.v<.9){let ob=null;for(let a=-85;a<=90;a+=10){if(Math.abs(((a-st.brush.ang+90)%180+180)%180-90)<6)continue;const o=search(a);if(!ob||o.v>ob.v)ob=o;}
      if(ob){for(const d of[4,-4,2,-2,1,-1]){const o=search(ob.t.ang+d);if(o.v>ob.v)ob=o;}if(ob.v>best.v+.04)best=ob;}}
    return best;};
  const out=[];
  /* the ink's own width along a stroke (twice the distance to the edge): the pressure reading stops at 1.6 nibs, so a waist between two
     dots wider than that does not show in it */
  const dtM=edt(st.mask,W,st.H),Bz=st.brush.size;
  S.forEach((s,k)=>{const id=ids[k];if(id==null||id<0||cnt.get(id)!==1){out.push(s);return;}const g=sampleStroke(s,1),len=g[g.length-1].s,pp=s.pp;
    let mi=pp.indexOf(Math.min(...pp.slice(3,NP-3))),waist=mi>2&&mi<NP-3&&pp[mi]<.7*Math.min(Math.max(...pp.slice(0,mi)),Math.max(...pp.slice(mi+1)));
    /* or a waist in the ink itself: narrow between two blobs that are each about one dot (no longer than 2.5 nibs, at least 0.6 nib wide) */
    if(!waist&&len>1.6*Bz){const w=g.map(o=>2*bil(dtM,W,o.x-.5,o.y-.5));let j0=-1,wm=1e9;for(let j=0;j<g.length;j++){const u=g[j].s/len;if(u<.2||u>.8)continue;if(w[j]<wm){wm=w[j];j0=j;}}
      if(j0>0){let a=0,c=0;for(let j=0;j<j0;j++)a=Math.max(a,w[j]);for(let j=j0+1;j<g.length;j++)c=Math.max(c,w[j]);const ls=g[j0].s,rs=len-ls;
        if(wm<.45*Math.min(a,c)&&Math.min(a,c)>=.6*Bz&&ls<=2.5*Bz&&rs<=2.5*Bz){waist=true;mi=Math.round(ls/len*(NP-1));}}}
    const twoDots=waist&&(len<=3.5*Bz||g.length>1&&mi/(NP-1)*len<=2.5*Bz&&(1-mi/(NP-1))*len<=2.5*Bz);
    if(len>1.6*Bz&&!twoDots){out.push(s);return;}
    const px=[];for(let i=0;i<lab.lab.length;i++)if(lab.lab[i]===id)px.push(i);
    const one=len>1.6*st.brush.size?{t:s,v:0}:fitBlob(px,s);
    /* two dots that touch read as one blob with a waist: cut it at the waist and give each dot its own push of the pen */
    if(waist){
      const o=g[Math.round(mi/(NP-1)*(g.length-1))],a=g[Math.max(0,Math.round(mi/(NP-1)*(g.length-1))-2)],b=g[Math.min(g.length-1,Math.round(mi/(NP-1)*(g.length-1))+2)],tx=b.x-a.x,ty=b.y-a.y;
      const A=[],B=[];for(const i of px)((i%W+.5-o.x)*tx+((i/W|0)+.5-o.y)*ty<0?A:B).push(i);
      if(A.length>.15*px.length&&B.length>.15*px.length){const fa=fitBlob(A),fb=fitBlob(B),v2=(fa.v*A.length+fb.v*B.length)/px.length;
        if(v2>one.v+.03&&fa.v>.6&&fb.v>.6){out.push(fa.t,fb.t);return;}}}
    out.push(one.t);});
  return out;
}
/* ---------- a word into letters ----------
   Arabic letters are joined by a thin stroke along the baseline. Inside each word part (one piece of ink), a column that holds nothing but that
   joining stroke (one run of ink, on the baseline, no thicker than the joins) is a border between two letters, as in Arabic OCR */
function letterCells(lab){
  const{W,H,mask}=st,B=st.bands||[],sz=st.brush.size||10,out={cuts:new Map(),seps:[],box:new Map()};
  const box=new Map();for(let i=0;i<W*H;i++){const l=lab.lab[i];if(l<0)continue;let b=box.get(l);if(!b){b=[W,H,-1,-1,0];box.set(l,b);}const x=i%W,y=i/W|0;if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y;b[4]++;}
  out.box=box;const mx=Math.max(1,...[...box.values()].map(b=>b[4]));
  B.forEach(bd=>{if(bd.ltr)return;
    let yb=bd.y0,best=-1;for(let y=bd.y0;y<=bd.y1;y++){let c=0;for(let x=0;x<W;x++)c+=mask[y*W+x];if(c>best){best=c;yb=y;}}bd.base=yb;
    for(const[l,b]of box){const cy=(b[1]+b[3])/2;if(cy<bd.y0||cy>bd.y1||b[4]<.05*mx||b[2]-b[0]<1.5*sz)continue;
      const col=[];for(let x=b[0];x<=b[2];x++){let n=0,a=-1,z=-1,runs=0,prev=0;for(let y=b[1];y<=b[3];y++){const on=lab.lab[y*W+x]===l?1:0;if(on){n++;if(a<0)a=y;z=y;if(!prev)runs++;}prev=on;}col.push({x,n,a,z,runs});}
      const near=c=>c.runs===1&&Math.abs((c.a+c.z)/2-yb)<=.8*sz,lens=col.filter(near).map(c=>c.n).sort((a,b)=>a-b);if(!lens.length)continue;
      const tb=lens[Math.floor(lens.length*.3)],ok=c=>near(c)&&c.n<=1.35*tb,cuts=[];
      for(let i=0;i<col.length;){if(!ok(col[i])){i++;continue;}let j=i;while(j+1<col.length&&ok(col[j+1]))j++;const x=(col[i].x+col[j].x)/2;
        /* a letter on each side: enough ink of this word part to the right of the border and to the left of it */
        let rt=0;for(const c of col)if(c.x>x)rt+=c.n;const lt=b[4]-rt;
        if(j-i>=2&&x-b[0]>.4*sz&&b[2]-x>.4*sz&&Math.min(lt,rt)>=Math.max(.12*b[4],.8*sz*sz*.5)){cuts.push(x);out.seps.push({x,y0:b[1],y1:b[3]});}i=j+1;}
      out.cuts.set(l,cuts);}});
  return out;
}
/* ---------- the logo's text: which ink is which letter ----------
   Typed by the user. Arabic letters join the next one except ا د ذ ر ز و (and ة ى ء, which end a word): so the text says how many
   word parts (pieces of ink) to expect, how many letters each holds, and which letters carry dots above or below. The pieces of ink are
   matched to the word parts from the right, each piece is cut into its letters at its thinnest joins, and each dot goes to its letter.
   Only names and writing order follow from it: the strokes themselves are not changed, so the match with the original stays the same */
/* letter: joins the next, dots, dots above (a) or below (b), family, rough width (in letter heights), extra mark (hamza, madda) */
const AR={'ا':[0,0,'','alef',.35],'أ':[0,0,'','alef',.35,'a'],'إ':[0,0,'','alef',.35,'b'],'آ':[0,0,'','alef',.35,'a'],'ٱ':[0,0,'','alef',.35],
  'ب':[1,1,'b','beh',.8],'ت':[1,2,'a','beh',.8],'ث':[1,3,'a','beh',.8],'ن':[1,1,'a','noon',.9],'ي':[1,2,'b','yeh',.9],'ى':[0,0,'','yeh',.9],'ئ':[1,0,'','yeh',.8,'a'],
  'ج':[1,1,'b','jeem',1],'ح':[1,0,'','jeem',1],'خ':[1,1,'a','jeem',1],'د':[0,0,'','dal',.6],'ذ':[0,1,'a','dal',.6],'ر':[0,0,'','reh',.6],'ز':[0,1,'a','reh',.6],
  'س':[1,0,'','seen',1.5],'ش':[1,3,'a','seen',1.5],'ص':[1,0,'','sad',1.5],'ض':[1,1,'a','sad',1.5],'ط':[1,0,'','tah',1.1],'ظ':[1,1,'a','tah',1.1],
  'ع':[1,0,'','ain',.8],'غ':[1,1,'a','ain',.8],'ف':[1,1,'a','feh',.9],'ق':[1,2,'a','qaf',1],'ك':[1,0,'','kaf',1.1],'ل':[1,0,'','lam',.5],'م':[1,0,'','meem',.7],
  'ه':[1,0,'','heh',.8],'ة':[0,2,'a','heh',.7],'و':[0,0,'','waw',.7],'ؤ':[0,0,'','waw',.7,'a'],'ء':[0,0,'','hamza',.4],'ک':[1,0,'','kaf',1.1],'ی':[1,0,'','yeh',.9],'گ':[1,0,'','kaf',1.1]};
const HARAKA=/[ً-ْٰ]/,ABOVE=/[ًٌَُّْٰ]/;
/* how the designer draws each letter in the videos (README «What the videos show») */
function handNote(L){const f=AR[L.ch]?AR[L.ch][3]:'',fin=L.form==='fin'||L.form==='iso',ini=L.form==='ini';
  if(L.lamAlef)return'لا: اللام نزولًا، ثم الألف مائلة من أعلى اليسار إلى ملتقاهما، ثم قاعدة قصيرة («هلا»)';
  if(f==='alef')return'ضربة واحدة من الأعلى إلى الأسفل'+(AR[L.ch][5]?'، والهمزة بعد الكلمة':'');
  if(f==='lam')return fin?'قائمة من الأعلى ثم كأسها':'قائمة من الأعلى تنعطف قدمها يمينًا إلى الحرف السابق: ضربة مستقلة فوق الوصلة («هلا»، «على»)';
  if(f==='seen')return'من اليمين: السن الأولى نزولًا، ثم السنّان صعودًا ونزولًا، ثم الكشيدة، في ضربة واحدة'+(L.ch==='ش'?'؛ ونقاطها بعد الكلمة: شرطة لاثنتين ومعيّن فوقها':'')+' («شاي»)';
  if(f==='yeh'&&fin)return'ضربة مستقلة من الرأس: خطّاف صغير، نزولًا إلى اليسار، ثم ذيل راجع إلى اليمين تحت السطر';
  if(f==='heh'&&L.ch==='ة')return'ضربة واحدة، ونقطتاها شرطة واحدة';
  if(f==='heh'&&ini)return'ضربة واحدة على شكل 8 («هلا»)';
  if(f==='ain')return'خطّاف الرأس أولًا، ثم الجسم («على»)';
  if(f==='sad')return'حلقة واحدة تبدأ من أسفل اليسار بشعرة صاعدة مع السن («صنعاء»)';
  if(f==='waw')return'الرأس ثم الذيل في ضربة واحدة («أوسان»)';
  if(f==='noon'&&fin)return'الكأس، ثم نقطتها («أوسان»)';
  if((f==='beh'||f==='noon'||f==='yeh')&&!fin)return'سنّ قصيرة نزولًا ثم على السطر («بِشت»)';
  if(f==='beh'&&L.ch==='ت')return'انعطافة قصيرة لأعلى، ونقطتاها شرطة واحدة («شات»)';
  if(f==='meem')return'حلقة صغيرة («مكة»)';
  if(f==='kaf')return'كل قطر من الكاف ضربة على دليل مائل، وذراعها ضربة مستقلة؛ والقطران المتشابهان يُنسخان («مكة»)';
  return'';}
/* a letter's usual width (in letter heights) by its form: at the start or in the middle a tooth or a head, at the end the full letter */
const FORMW={beh:[.4,1],noon:[.4,.9],yeh:[.4,1],jeem:[.9,1.1],seen:[1.2,1.6],sad:[1.2,1.6],tah:[1,1],ain:[.6,.9],feh:[.6,1.1],qaf:[.6,1.1],kaf:[1,1.1],lam:[.35,.8],meem:[.6,.7],heh:[.65,.65],
  alef:[.35,.35],dal:[.5,.5],reh:[.55,.55],waw:[.6,.6],hamza:[.4,.4]};
const formW=L=>{const f=FORMW[L.fam];if(!f)return L.w;return L.form==='fin'||L.form==='iso'?f[1]:f[0];};
/* the text into lines, words, word parts and letters (right to left as typed) */
function parseText(t){const lines=[];let li=0;
  for(const raw of String(t||'').split(/\n+/)){const words=[];
    for(const w of raw.split(/\s+/)){const parts=[];let cur=[],prev=null;
      for(const ch of w.replace(/ـ/g,'')){
        if(HARAKA.test(ch)){if(prev)prev.marks.push({ch,side:ABOVE.test(ch)?'a':'b'});continue;}
        const a=AR[ch];if(!a){continue;}
        const L={ch,fam:a[3],w:a[4],dots:a[1],side:a[2],marks:[],li:li++};if(a[5])L.marks.push({ch:'ء',side:a[5]});
        if(ch==='ا'&&prev&&prev.ch==='ل'&&cur.length&&cur[cur.length-1]===prev){L.lamAlef=prev.lamAlef=true;}
        cur.push(L);prev=L;if(!a[0]){parts.push(cur);cur=[];}}
      if(cur.length)parts.push(cur);
      for(const P of parts)P.forEach((L,i)=>{L.form=P.length===1?'iso':i===0?'ini':i===P.length-1?'fin':'med';L.w=formW(L);});
      if(parts.length)words.push(parts);}
    if(words.length)lines.push(words);}
  return lines;}
/* reads st.text onto the ink: st.letters (letters with their ink), st.textNote (what did not fit) */
/* a band's baseline: the row with the most ink, unless a lower row holds about as much (0.9 of it) and at least three letters end
   on it. A letter ends in a run of columns whose ink ends on one row (a run counts once however long it is; dots and marks are
   left out). The row with the most ink can be the letters' tops: a logo with a hairline along its x-height as heavy as its
   baseline. Where letters end alone is not the baseline: ن و ر ي come down below it together in a hand's sketch */
function baseRow(bd,sz,lab){const{W,H,mask}=st,y0=Math.max(0,bd.y0),y1=Math.min(H-1,bd.y1),bot=new Int32Array(W).fill(-1),row=new Float64Array(H);
  let mx=0,top=y0;for(let y=y0;y<=y1;y++){let c=0;for(let x=0;x<W;x++)c+=mask[y*W+x];row[y]=c;if(c>mx){mx=c;top=y;}}
  /* the rows below the top one with about as much ink, each the most of its own nib */
  const r=Math.max(2,Math.round(.5*sz)),pk=[];
  for(let y=top+2*r;y<=y1;y++){if(row[y]<.9*mx)continue;let ok=true;for(let d=-r;d<=r&&ok;d++){const q=y+d;if(q>=y0&&q<=y1&&(row[q]>row[y]||row[q]===row[y]&&q<y))ok=false;}if(ok)pk.push(y);}
  if(!pk.length)return top;
  lab=lab||comps(mask,W,H,1);const area=new Float64Array(lab.size.length);for(let y=y0;y<=y1;y++)for(let x=0;x<W;x++){const l=lab.lab[y*W+x];if(l>=0)area[l]++;}
  const big=Math.max(1,...area),own=l=>l>=0&&area[l]>=.1*big;
  for(let x=0;x<W;x++)for(let y=y1;y>=y0;y--)if(own(lab.lab[y*W+x])){bot[x]=y;break;}
  const runs=[];for(let x=0;x<W;){if(bot[x]<0){x++;continue;}let a=x,sy=0;while(x<W&&bot[x]>=0&&(x===a||Math.abs(bot[x]-bot[x-1])<=1)){sy+=bot[x];x++;}if(x-a>=.3*sz)runs.push(sy/(x-a));}
  let best=top;for(const y of pk)if(runs.filter(v=>v>=y-.25*sz&&v<=y+.9*sz).length>=3)best=y;
  return best;}
function readLetters(sz0){
  st.letters=null;st.textNote='';const lines=parseText(st.text);if(!lines.length||!st.mask)return;
  const{W,H,mask}=st,sz=sz0||st.brush.size||10,lab=comps(mask,W,H,1),nl=lab.size.length,box=[];
  for(let l=0;l<nl;l++)box.push([W,H,-1,-1,0]);
  for(let i=0;i<W*H;i++){const l=lab.lab[i];if(l<0)continue;const b=box[l],x=i%W,y=i/W|0;if(x<b[0])b[0]=x;if(y<b[1])b[1]=y;if(x>b[2])b[2]=x;if(y>b[3])b[3]=y;b[4]++;}
  const B=(st.bands&&st.bands.length?st.bands:[{y0:0,y1:H-1,ltr:false}]),g=Math.max(6,.6*sz);
  const inBand=(b,bd)=>{const cy=(b[1]+b[3])/2;return cy>=bd.y0-g&&cy<=bd.y1+g;};
  const all=B.map((bd,k)=>({bd,k,ink:0}));for(const o of all)for(let l=0;l<nl;l++)if(inBand(box[l],o.bd))o.ink+=box[l][4];
  /* separate Arabic letters (أوسان, كالا) can pass for a Latin line: the typed Arabic text decides, a band read as Latin only counts half */
  const ar=all.filter(o=>!o.bd.ltr||o.ink>=.5*Math.max(...all.map(q=>q.ink)));
  /* one line of text goes to the band with the most ink, several lines to the bands from the top */
  const use=lines.length===1?[ar.reduce((a,b)=>!a||b.ink*(b.bd.ltr?.5:1)>a.ink*(a.bd.ltr?.5:1)?b:a,null)].filter(Boolean):ar.slice(0,lines.length);
  const letters=[],notes=[];let ok=0,expect=0;
  use.forEach((o,lnI)=>{const bd=o.bd,words=lines[lnI],parts=words.flatMap((w,wi)=>w.map(P=>{P.forEach(L=>{L.line=lnI;L.word=wi;});return P;}));
    const yb=baseRow(bd,sz,lab);
    const cs=[];for(let l=0;l<nl;l++){const b=box[l];if(b[4]<3)continue;const cy=(b[1]+b[3])/2;if(cy<bd.y0-3*sz||cy>bd.y1+3*sz)continue;if(B.some(q=>q!==bd&&q.ltr&&cy>=q.y0&&cy<=q.y1))continue;cs.push(l);}
    const big=Math.max(1,...cs.map(l=>box[l][4]));
    /* two or three dots drawn as one dash: a flat piece, about a nib thick, wholly under the baseline (or above the letters), no longer
       than a few nibs, where the text has dots there to give */
    const wantB=parts.flat().some(L=>L.dots>1&&L.side==='b'),wantA=parts.flat().some(L=>L.dots>1&&L.side==='a');
    const dash=l=>{const b=box[l],w=b[2]-b[0]+1,h=b[3]-b[1]+1;if(w<1.25*h||h>2*sz||w>6*sz||b[4]>.35*big)return false;
      return wantB&&b[1]>yb+.5*sz||wantA&&b[3]<yb-2.5*sz;};
    const isMark=l=>{const b=box[l];return b[4]<.1*big&&Math.max(b[2]-b[0],b[3]-b[1])<2.6*sz||!inBand(b,bd)||dash(l);};
    const main=cs.filter(l=>!isMark(l)).sort((a,b)=>box[b][2]-box[a][2]),marks=cs.filter(isMark);
    /* word parts to pieces of ink, from the right: one to one, or a part drawn in two or three pieces, or two or three parts that touch
       in one piece; a piece the text does not explain, or a part with no ink, costs most */
    const P=parts.length,C=main.length,pw=parts.map(p=>p.reduce((a,L)=>a+L.w,0)),ext=ls=>{let a=W,z=0;for(const l of ls){a=Math.min(a,box[l][0]);z=Math.max(z,box[l][2]);}return Math.max(1,z-a);};
    const sc=ext(main)/Math.max(.1,pw.reduce((a,b)=>a+b,0)),sizeC=(w,e)=>.5*Math.abs(Math.log(e/(sc*w)));
    const D=Array.from({length:P+1},()=>new Float64Array(C+1).fill(1e9)),bk=Array.from({length:P+1},()=>new Array(C+1).fill(null));D[0][0]=0;
    for(let i=0;i<=P;i++)for(let j=0;j<=C;j++){const d=D[i][j];if(d>=1e9)continue;const up=(a,b,v,m)=>{if(a<=P&&b<=C&&v<D[a][b]){D[a][b]=v;bk[a][b]=m;}};
      for(let k=1;k<=3;k++){if(i<P&&j+k<=C)up(i+1,j+k,d+.8*(k-1)+sizeC(pw[i],ext(main.slice(j,j+k))),[i,j,1,k]);
        if(k>1&&i+k<=P&&j<C)up(i+k,j+1,d+.8*(k-1)+sizeC(pw.slice(i,i+k).reduce((a,b)=>a+b,0),ext([main[j]])),[i,j,k,1]);}
      if(j<C)up(i,j+1,d+1.6,[i,j,0,1]);if(i<P)up(i+1,j,d+2,[i,j,1,0]);}
    const pairs=[];for(let i=P,j=C;i||j;){const m=bk[i][j];if(!m)break;pairs.unshift(m);i=m[0];j=m[1];}
    const skipped=pairs.filter(m=>!m[2]).length,missing=pairs.filter(m=>!m[3]).length;
    /* pieces joined or split are normal (a bar drawn apart, two parts that touch); a piece or a part left over is worth saying */
    if(skipped||missing)notes.push((skipped?`${skipped} من قطع الحبر لا يشرحها النص`:'')+(skipped&&missing?' و':'')+(missing?`${missing} من أجزاء الكلمات بلا حبر`:'')+' (هل النص مطابق للشعار؟)');
    for(const m of pairs){if(!m[2]||!m[3])continue;const ps=parts.slice(m[0],m[0]+m[2]),Ls=ps.flat(),grp=main.slice(m[1],m[1]+m[3]),set=new Set(grp);
      let x0=W,x1=0,y0=H,y1=0;for(const l of grp){const b=box[l];x0=Math.min(x0,b[0]);x1=Math.max(x1,b[2]);y0=Math.min(y0,b[1]);y1=Math.max(y1,b[3]);}
      /* each column of the group: how much ink, in how many runs, and how far from the baseline */
      const n=x1-x0+1,cnt=new Float64Array(n),rn=new Int32Array(n),off=new Uint8Array(n),thick=[];
      for(let x=x0;x<=x1;x++){let c=0,runs=0,prev=0,a=-1,z=-1;for(let y=y0;y<=y1;y++){const on=set.has(lab.lab[y*W+x])?1:0;if(on){c++;if(a<0)a=y;z=y;if(!prev)runs++;}prev=on;}
        const i=x-x0;cnt[i]=c;rn[i]=runs;off[i]=c&&Math.abs((a+z)/2-yb)>.8*sz?1:0;if(runs===1&&!off[i])thick.push(c);}
      thick.sort((a,b)=>a-b);const tb=Math.max(1,thick.length?thick[Math.floor(thick.length*.3)]:.5*sz);
      /* a border is cheap where only the thin join runs, on the baseline */
      const cost=new Float64Array(n);for(let i=0;i<n;i++)cost[i]=Math.min(6,cnt[i]/tb)+Math.max(0,rn[i]-1)+.6*off[i];
      /* where the borders would fall if every letter had its usual width; a border may not leave a letter narrower than a third of the nib */
      const k=Ls.length-1,tot=Ls.reduce((a,L)=>a+L.w,0),want=[];let cum=0;for(let q=0;q<k;q++){cum+=Ls[q].w;want.push(x1-n*cum/tot);}
      const sep=Math.max(2,Math.round(.35*sz)),cuts=[];
      if(k>0&&n>2*sep*(k+1)){
        /* right to left: dp[q][x] the best k borders so far with the q-th at column x */
        const dp=Array.from({length:k},()=>new Float64Array(n).fill(1e9)),from=Array.from({length:k},()=>new Int32Array(n).fill(-1)),lam=5;
        for(let q=0;q<k;q++){let best=1e9,arg=-1;
          for(let i=n-1-sep;i>=sep;i--){const prevI=i+sep;if(q){if(prevI<n&&dp[q-1][prevI]<best){best=dp[q-1][prevI];arg=prevI;}}
            const here=cost[i]+lam*Math.abs(x0+i-want[q])/n;dp[q][i]=(q?best:0)+here;from[q][i]=q?arg:-1;}}
        let i=-1,bv=1e9;for(let c=sep;c<n-sep;c++)if(dp[k-1][c]<bv){bv=dp[k-1][c];i=c;}
        for(let q=k-1;q>=0&&i>=0;q--){cuts.unshift(x0+i);i=from[q][i];}cuts.reverse();}
      if(cuts.length!==k){cuts.length=0;for(const w of want)cuts.push(Math.round(w));}
      cuts.sort((a,b)=>b-a);const edges=[x1+1,...cuts,x0-1];
      Ls.forEach((L,q)=>{const r=edges[q],lft=edges[q+1]??x0-1;let bx=[W,H,-1,-1];
        for(let y=y0;y<=y1;y++)for(let x=Math.max(x0,lft+1);x<=Math.min(x1,r-(q?0:1));x++)if(set.has(lab.lab[y*W+x])){if(x<bx[0])bx[0]=x;if(y<bx[1])bx[1]=y;if(x>bx[2])bx[2]=x;if(y>bx[3])bx[3]=y;}
        if(bx[2]<0)bx=[lft+1,y0,r,y1];
        letters.push({...L,marks:L.marks.map(m=>({...m})),comps:grp,xr:r,xl:lft,box:bx,yb,cut:q<k?cuts[q]:null,cutCost:q<k?cost[Math.max(0,Math.min(n-1,cuts[q]-x0))]:null,gy:[y0,y1],got:[]});});
      ok+=Ls.length;}
    expect+=parts.flat().length;
    /* dots and marks to letters: the nearest letter of the line on that side of the baseline that still waits for one */
    const mine=letters.filter(L=>L.line===lnI);if(!mine.length)return;
    const dot=Math.max(1,(()=>{const v=marks.map(l=>box[l][4]).sort((a,b)=>a-b);return v[v.length>>1]||1;})());
    const need=L=>L.dots+L.marks.length-L.got.reduce((a,m)=>a+m.n,0);
    const todo=marks.map(l=>({l,b:box[l]})).sort((u,v)=>v.b[4]-u.b[4]);
    for(const m of todo){const cx=(m.b[0]+m.b[2])/2,cy=(m.b[1]+m.b[3])/2,above=cy<yb;let best=null,bv=1e9;
      for(const L of mine){const dx=cx<L.xl?L.xl-cx:cx>L.xr?cx-L.xr:0,side=L.side?(L.side==='a')===above:L.marks.some(q=>(q.side==='a')===above);
        const left=need(L),v=dx/sz+(left>0?(side?0:2):2.5);if(v<bv){bv=v;best=L;}}
      if(best)best.got.push({l:m.l,box:m.b.slice(0,4),n:dash(m.l)?Math.max(1,Math.min(3,need(best))):Math.max(1,Math.min(3,Math.round(m.b[4]/dot)))});}
  });
  if(!letters.length){st.textNote='لم يُعثر على كتابة عربية تطابق النص.';return;}
  if(ok<expect)notes.push(`قُرئ ${ok} حرفًا من ${expect}`);
  st.letters=letters;st.textNote=notes.join('؛ ');st.letterLab=lab.lab;
}
/* which letter each stroke belongs to: the letter that holds most of its length (the bar of ك starts above the م it overhangs);
   a dot: the letter its ink was given to */
function strokeLetter(s){const L=st.letters;if(!L||!st.letterLab)return null;const W=st.W,g=sampleStroke(s,2),votes=new Map();let first=-1;
  for(const q of g){const x=Math.round(q.x-.5),y=Math.round(q.y-.5);if(x<0||y<0||x>=W||y>=st.H)continue;const id=st.letterLab[y*W+x];if(id<0)continue;if(first<0)first=id;
    const own=L.filter(T=>T.comps.includes(id));if(!own.length)continue;const T=own.find(T=>q.x>T.xl&&q.x<=T.xr)||own.reduce((a,b)=>Math.abs((b.xl+b.xr)/2-q.x)<Math.abs((a.xl+a.xr)/2-q.x)?b:a);votes.set(T,(votes.get(T)||0)+1);}
  if(first<0)return null;
  for(const T of L)for(const m of T.got)if(m.l===first)return{L:T,mark:true};
  let best=null,bv=0;for(const[T,v]of votes)if(v>bv){bv=v;best=T;}return best?{L:best,mark:false}:null;}
/* writing order from the text: letter by letter as typed, a letter's strokes from the top, the dots and marks after their word.
   Only strokes that belong to a letter move, among the places they already hold (a Latin line keeps its place) */
function textOrder(){if(!st.letters)return;const S=st.strokes,info=S.map((s,i)=>{const r=strokeLetter(s),g=sampleStroke(s,3);let top=1e9,mx=-1e9;for(const q of g){top=Math.min(top,q.y);mx=Math.max(mx,q.x);}return{s,i,r,top,mx};});
  const mv=info.filter(o=>o.r),slots=mv.map(o=>o.i);
  const key=o=>{const L=o.r.L;return o.r.mark?[L.line,L.word,1,L.li,-o.mx]:[L.line,L.word,0,L.li,o.top];};
  mv.sort((u,v)=>{const a=key(u),b=key(v);for(let q=0;q<a.length;q++)if(a[q]!==b[q])return a[q]-b[q];return u.i-v.i;});
  const sel=st.sel>=0?S[st.sel]:null,out=S.slice();slots.forEach((p,q)=>{out[p]=mv[q].s;});st.strokes=out;st.sel=sel?out.indexOf(sel):-1;}
function applyText(){readLetters();textOrder();}
/* ---------- a new word in the logo's own hand ----------
   Once the logo is drawn and its text read onto the ink, a typed word is written with the logo's own strokes, at the logo's own size:
   - a letter the logo has: its strokes, the same form first (at the start, in the middle, at the end of a word part), with its own dots;
   - a letter of the same body (ب ت ث, and ن ي before a join; ع غ; د ذ; ر ز; س ش; ص ض; ط ظ; ح ج خ; ف ق before a join; ى ي at the end):
     that body, with this letter's dots drawn like the logo's dots;
   - a letter the logo lacks: the Ruqaa font's letter (option «font»), its centre line drawn with the logo's pen at the logo's letter size,
     marked as a guess.
   The hidden-letter tests on the designer's videos found this order: a letter he drew in the same logo predicts him far better than any
   font (ع 56% against 35%), a letter from another logo does not, and no learnt change of the font's proportions comes close.
   The letters stand on one baseline, the letters of a word part meet where they join (a short stroke along the line closes a gap), and
   the gaps between word parts and words are measured on the logo */
const BODY=(ch,form)=>{const a=AR[ch];if(!a)return'';let f=a[3];const jl=a[0]&&(form==='ini'||form==='med');
  if(jl&&(f==='noon'||f==='yeh'))f='beh';if(jl&&f==='qaf')f='feh';if(ch==='ة')f='heh';return f;};
/* another form of the letter stands in only where the two forms share their shape: ع and ه change shape with every form,
   a joined (ini/med) form is never the shape of an unjoined (fin/iso) one, except for ط and the letters that never join on */
const FORMD=(a,b,ch)=>{if(a===b)return 0;const f=(AR[ch]||[])[3];if(f==='ain'||f==='heh')return 99;
  if(f==='alef'||f==='dal'||f==='reh'||f==='waw'||f==='tah')return 1;return((a==='ini'||a==='med')===(b==='ini'||b==='med'))?1:99;};
const extent=S=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const s of S)for(const o of sampleStroke(s,2)){x0=Math.min(x0,o.x);x1=Math.max(x1,o.x);y0=Math.min(y0,o.y);y1=Math.max(y1,o.y);}return{x0,y0,x1,y1};};
/* where two letters of one piece of ink really meet. The reading cuts a piece where its columns are thinnest, pulled towards the letters'
   usual widths; once the strokes are drawn a better border is known: the pen crosses it once, on the baseline (the join), and no stroke
   crosses it above or below the line (that would cut a letter's head, loop or tail in two) */
function letterCellsBy(){const L=st.letters,W=st.W,sz=st.brush.size||10,cell=new Map(L.map(T=>[T,{xl:T.xl,xr:T.xr}]));
  const lines=st.strokes.map(s=>sampleStroke(s,2)),sep=Math.max(2,Math.round(.6*sz));
  /* the letters that share one piece of ink, in reading order */
  const groups=[];for(const T of L){const g=groups[groups.length-1];if(g&&g[0].line===T.line&&g[0].comps.join()===T.comps.join())g.push(T);else groups.push([T]);}
  for(const G of groups){const k=G.length-1;if(k<1)continue;const set=new Set(G[0].comps),xa=Math.floor(G[k].xl+1),xb=Math.ceil(G[0].xr),n=xb-xa+1;if(n<2*sep*(k+1))continue;
    /* each column: how the strokes on this piece cross it */
    const cr=new Float64Array(n),yb=G[0].yb;
    /* a stroke whose end only reaches the border (within 0.6 nib) is not cut by it: the slash of ك that touches the alif after it */
    for(const g of lines){const Lt=g[g.length-1].s;for(let j=1;j<g.length;j++){const p=g[j-1],q=g[j],lo=Math.ceil(Math.min(p.x,q.x)),hi=Math.floor(Math.max(p.x,q.x));if(hi<lo)continue;
      if(Lt>2*sz&&(q.s<.6*sz||p.s>Lt-.6*sz))continue;
      const y=(p.y+q.y)/2,id=st.letterLab[Math.round(y-.5)*W+Math.round((p.x+q.x)/2-.5)];if(id>=0&&!set.has(id))continue;
      const v=Math.abs(y-yb)>.9*sz?3:.4;for(let x=Math.max(lo,xa);x<=Math.min(hi,xb);x++)if(x!==hi||hi===lo)cr[x-xa]+=v;}}
    /* right to left: dp[q][i] the best q+1 borders with the last at column i; a border stays near the reading's own, weakly */
    const want=G.slice(0,k).map(T=>T.xl),lam=1.5,dp=Array.from({length:k},()=>new Float64Array(n).fill(1e9)),from=Array.from({length:k},()=>new Int32Array(n).fill(-1));
    for(let q=0;q<k;q++){let best=q?1e9:0,arg=-1;
      for(let i=n-1-sep;i>=sep;i--){if(q){const pi=i+sep;if(pi<n&&dp[q-1][pi]<best){best=dp[q-1][pi];arg=pi;}}
        dp[q][i]=best+cr[i]+lam*Math.abs(xa+i-want[q])/n;from[q][i]=arg;}}
    let i=-1,bv=1e9;for(let c=sep;c<n-sep;c++)if(dp[k-1][c]<bv){bv=dp[k-1][c];i=c;}
    const cuts=[];for(let q=k-1;q>=0&&i>=0;q--){cuts.unshift(xa+i);i=from[q][i];}
    if(cuts.length!==k)continue;
    for(let q=0;q<k;q++){cell.get(G[q]).xl=cuts[q];cell.get(G[q+1]).xr=cuts[q];}
    /* an alef joined to the letter before it is its upright: the border runs half a nib right of that upright, not where the columns
       hold the fewest strokes (where the top bar of a ك reaches over to the alef after it, the slash of the ك fell to the alef) */
    for(let q=1;q<=k;q++){const T=G[q];if((AR[T.ch]||[])[3]!=='alef'||T.lamAlef)continue;const cr=cell.get(T),pr=cell.get(G[q-1]);let best=null;
      for(const g of lines){let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9,n=0;
        for(const o of g){const id=st.letterLab[Math.round(o.y-.5)*W+Math.round(o.x-.5)];if(id<0||!set.has(id))continue;n++;x0=Math.min(x0,o.x);x1=Math.max(x1,o.x);y0=Math.min(y0,o.y);y1=Math.max(y1,o.y);}
        if(n<3||y1-y0<2*sz||y1-y0<1.5*(x1-x0)||y0>yb-1.5*sz)continue;const cx=(x0+x1)/2;if(cx<cr.xl-sz||cx>cr.xr+sz)continue;
        if(!best||y1-y0>best.h)best={x1,h:y1-y0};}
      if(best&&best.x1+.5*sz<cr.xr){const b=Math.round(best.x1+.5*sz);if(b>cr.xl+.3*sz){cr.xr=b;pr.xl=b;}}}}
  return cell;}
/* the logo's letters with their strokes: the body, and the marks with how many dots each holds */
function letterBank(){const L=st.letters;if(!L||!st.letterLab)return[];const B=L.map(T=>({T,body:[],marks:[]})),C=letterCellsBy(),W=st.W,H=st.H,sz=st.brush.size||10;
  /* a point of a stroke belongs to a letter only on that letter's own ink: word parts that overlap in x keep their own strokes */
  const pid=q=>{const x=Math.round(q.x-.5),y=Math.round(q.y-.5);return x<0||y<0||x>=W||y>=H?-1:st.letterLab[y*W+x];};
  /* a piece of a stroke between two sample points, with its own share of the pen pressure */
  const piece=(s,run,Lt)=>{const pts=fitCurve(run.map(q=>[q.x,q.y]),Math.max(.6,.08*sz)),a=run[0].s/Lt,c=run[run.length-1].s/Lt;
    return pts.length>=4?{pts,pp:Array.from({length:NP},(_,i)=>+profAt(s.pp,a+(c-a)*i/(NP-1)).toFixed(3)),ang:s.ang,rnd:s.rnd,sz:s.sz,ax:[],v:0,cut:true}:null;};
  /* لا: the two arms cross, so no upright border parts them; the pair is gathered as one, then parted by its arms below */
  const pair=new Map();for(let i=0;i+1<L.length;i++){const l=L[i],a=L[i+1];if(l.ch==='ل'&&l.lamAlef&&a.lamAlef&&a.ch==='ا'&&l.line===a.line){pair.set(a,l);C.get(l).xl=C.get(a).xl;}}
  const owner=T=>pair.get(T)||T;
  for(const s of st.strokes){const r=strokeLetter(s);if(!r)continue;const b=B[L.indexOf(r.mark?r.L:owner(r.L))];if(!b)continue;
    if(r.mark){const g=sampleStroke(s,2),o=g[g.length>>1],id=st.letterLab[Math.round(o.y-.5)*st.W+Math.round(o.x-.5)],m=r.L.got.find(q=>q.l===id);
      b.marks.push({s,n:m?m.n:1,above:o.y<r.L.yb});continue;}
    /* a stroke that runs through several letters (the pen carried on along the baseline) is cut at the letters' borders,
       each letter keeping its piece plus half a nib past its edges: otherwise the letter the stroke was not voted to has no body */
    const ov=.5*sz,g=sampleStroke(s,2);let last=-1;for(const q of g){const id=pid(q);if(id>=0)last=id;q.id=last;}
    {let f=-1;for(const q of g){if(q.id>=0){f=q.id;break;}}for(const q of g){if(q.id<0)q.id=f;else break;}}
    const Ls=L.filter(T=>T.line===r.L.line&&!pair.has(T)),Lt=g[g.length-1].s||1,inn=(T,q)=>{const c=C.get(T);return q.x>=c.xl-ov&&q.x<=c.xr+ov&&(q.id<0||T.comps.includes(q.id));};
    const me=owner(r.L);
    if(Ls.filter(T=>g.some(q=>inn(T,q))).length<2||g.every(q=>inn(me,q))){b.body.push(s);continue;}
    for(const T of Ls){let run=[];const flush=()=>{if(run.length>2&&run[run.length-1].s-run[0].s>=.8*sz){const o=piece(s,run,Lt);if(o)B[L.indexOf(T)].body.push(o);}run=[];};
      for(const q of g){if(inn(T,q))run.push(q);else flush();}flush();}}
  /* parting لا: its two tops, the highest point and the highest one well apart from it above the line; the left top is the alef's
     (the designer's alef comes down from the upper left to where they meet). A stroke holding one top goes with it; a stroke holding
     both is cut at its lowest point between them; the rest (the foot, the join coming in from the right) stays with the lam */
  for(const[a,l]of pair){const bl=B[L.indexOf(l)],ba=B[L.indexOf(a)],pool=bl.body;if(!pool.length)continue;
    const G=pool.map(s=>sampleStroke(s,2)),all=G.flat();let t1=all[0];for(const q of all)if(q.y<t1.y)t1=q;
    let t2=null;for(const q of all)if(Math.abs(q.x-t1.x)>1.5*sz&&q.y<l.yb-1.5*sz&&(!t2||q.y<t2.y))t2=q;
    if(!t2)continue;const tA=t1.x<t2.x?t1:t2,tL=tA===t1?t2:t1,near=(q,t)=>Math.hypot(q.x-t.x,q.y-t.y)<=.6*sz;
    const toL=[],toA=[];
    pool.forEach((s,k)=>{const g=G[k],iA=g.findIndex(q=>near(q,tA)),iL=g.findIndex(q=>near(q,tL));
      if(iA<0){toL.push(s);return;}if(iL<0){toA.push(s);return;}
      const lo=Math.min(iA,iL),hi=Math.max(iA,iL);let m=lo;for(let i=lo;i<=hi;i++)if(g[i].y>g[m].y)m=i;
      const Lt=g[g.length-1].s||1,p1=piece(s,g.slice(0,m+1),Lt),p2=piece(s,g.slice(m),Lt),aFirst=iA<iL;
      if(p1)(aFirst?toA:toL).push(p1);if(p2)(aFirst?toL:toA).push(p2);});
    if(!toA.length||!toL.length)continue;bl.body=toL;ba.body=toA;}
  for(const b of B){const c=C.get(b.T);b.xl=c.xl;b.xr=c.xr;if(pair.has(b.T)||[...pair.values()].includes(b.T)){const e=extent(b.body);if(b.body.length&&isFinite(e.x0)){b.xl=e.x0;b.xr=e.x1;}}}
  return B.filter(b=>b.body.length);}
/* the font's letter at 200 px: its body ink (dots and marks dropped: they are drawn the logo's way) and its centre lines */
const glyphC=new Map();
function glyph(ch,form){const fam=HK.opt('font');if(!fam)return null;const key=ch+form;if(glyphC.has(key))return glyphC.get(key);
  const Z='‍',t=(form==='med'||form==='fin'?Z:'')+ch+(form==='ini'||form==='med'?Z:''),px=200,W=Math.round(px*2.2),H=Math.round(px*2.2),c=mk(W,H),x=ctx2(c);
  x.fillStyle='#fff';x.fillRect(0,0,W,H);x.fillStyle='#000';x.font=`${px}px "${fam}"`;x.direction='rtl';x.textAlign='center';x.textBaseline='alphabetic';const base=Math.round(px*1.4);x.fillText(t,W/2,base);
  const d=x.getImageData(0,0,W,H).data,m=new Uint8Array(W*H);for(let i=0;i<W*H;i++)m[i]=d[i*4]<128?1:0;
  const lab=comps(m,W,H,1);if(!lab.size.length){glyphC.set(key,null);return null;}const big=Math.max(...lab.size),body=new Uint8Array(W*H);let x0=W,x1=0,y0=H,y1=0;
  for(let i=0;i<W*H;i++){const l=lab.lab[i];if(l>=0&&lab.size[l]>=.25*big){body[i]=1;const X=i%W,Y=i/W|0;if(X<x0)x0=X;if(X>x1)x1=X;if(Y<y0)y0=Y;if(Y>y1)y1=Y;}}
  const dt=edt(body,W,H),G=buildGraph(thin(body,W,H),dt,W,H);{const r=[];for(const e of G.edges)for(const p of e.pts)r.push(2*(dt[Math.round(p[1])*W+Math.round(p[0])]||0));r.sort((a,b)=>a-b);G.est=r[r.length>>1]||10;}
  const lines=chainUp(G).map(q=>toPoly(q,G).pts).filter(P=>{let l=0;for(let i=1;i<P.length;i++)l+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);return l>=.8*G.est;});
  const o=lines.length?{lines,box:[x0,y0,x1,y1],base,est:G.est}:null;glyphC.set(key,o);return o;}
const med=v=>{const a=v.filter(Number.isFinite).sort((p,q)=>p-q);return a.length?a[a.length>>1]:null;};
/* o.fontOnly: every letter from the font, at the logo's measures (what the logo's own letters are measured against) */
function composeWord(text,o={}){
  const bank=letterBank(),sz=st.brush.size||10,lines=parseText(text),rows=[];if(!lines.length)return null;
  if(!bank.length)return{strokes:[],rows,note:'لم تُقرأ حروف الشعار بعد: اكتب نص الشعار أولًا.'};
  /* the logo's measures: its letter height, the gaps between word parts and between words, where its dots sit */
  const hgt=med(bank.map(b=>b.T.box[3]-b.T.box[1]))||4*sz,gapP=[],gapW=[];
  /* measured between the letters' borders as the bank keeps them: a word part that tucks under the one before it (its first letter
     starting right of where the last one ends) gives a negative gap, and the new word keeps that overlap */
  const Ls=st.letters,cellOf=new Map(bank.map(b=>[b.T,b]));for(let i=0;i+1<Ls.length;i++){const a=Ls[i],b=Ls[i+1];if(a.line!==b.line||AR[a.ch]&&AR[a.ch][0]&&a.word===b.word&&a.form!=='fin'&&a.form!=='iso')continue;
    const ca=cellOf.get(a),cb=cellOf.get(b),g=ca&&cb?ca.xl-cb.xr:a.box[0]-b.box[2];if(g>-2.5*sz&&g<6*sz)(a.word===b.word?gapP:gapW).push(g);}
  const gp=Math.max(-2*sz,Math.min(3*sz,med(gapP)??.8*sz)),gw=Math.max(gp+sz,.6*sz,med(gapW)??Math.max(2*gp,1.6*sz));
  const dA=[],dB=[];for(const b of bank){const e=extent(b.body);for(const m of b.marks){const f=extent([m.s]),cy=(f.y0+f.y1)/2;(m.above?dA:dB).push(m.above?cy-e.y0:cy-e.y1);}}
  const offA=med(dA)??-.9*sz,offB=med(dB)??.9*sz;
  const proto=n=>{let p=null;for(const b of bank)for(const m of b.marks)if(m.n===n&&!p)p=m.s;return p;};
  const dot1=proto(1)||(()=>{const nb=nib(st.brush),L=.45*sz;return{pts:[[-nb.vx*L/2,-nb.vy*L/2],[-nb.vx*L/6,-nb.vy*L/6],[nb.vx*L/6,nb.vy*L/6],[nb.vx*L/2,nb.vy*L/2]],pp:Array(NP).fill(1),v:0};})();
  const centred=s=>{const e=extent([s]);return shiftS(s,[-(e.x0+e.x1)/2,-(e.y0+e.y1)/2]);};
  const dotsAt=(n,cx,cy)=>{const p=proto(n);if(p)return[shiftS(centred(p),[cx,cy])];const d=centred(dot1),sp=Math.max(.9*sz,(extent([d]).x1-extent([d]).x0)*1.3);
    if(n===1)return[shiftS(d,[cx,cy])];if(n===2)return[shiftS(d,[cx+sp/2,cy]),shiftS(d,[cx-sp/2,cy])];return[shiftS(d,[cx+sp/2,cy]),shiftS(d,[cx-sp/2,cy]),shiftS(d,[cx,cy-sp*.85])];};
  const hamza=(()=>{for(const b of bank)if(b.T.ch==='ء')return b.body[0];for(const b of bank)if(b.T.marks.some(m=>m.ch==='ء'))for(const m of b.marks)return m.s;return null;})();
  /* the font's size against the logo's: the letters the logo has, measured in both */
  const kf=med(bank.map(b=>{const g=glyph(b.T.ch,b.T.form);return g?(b.T.box[3]-b.T.box[1])/Math.max(1,g.box[3]-g.box[1]):NaN;}))??(()=>{const g=glyph('ب','iso');return g?.5*hgt/Math.max(1,g.box[3]-g.box[1]):null;})();
  const out=[];let y=0;const lineH=Math.max(2.4*hgt,hgt+6*sz);
  lines.forEach(words=>{let cur=0;
    words.forEach((parts,wi)=>{if(wi)cur-=gw;parts.forEach((P,pi)=>{if(pi)cur-=gp;let prev=null,lamD=null;
      P.forEach(N=>{
        let best=null,bv=1e9;for(const b of o.fontOnly?[]:bank){const T=b.T;let v;
          if(T.ch===N.ch)v=FORMD(T.form,N.form,N.ch);else if(BODY(T.ch,T.form)&&BODY(T.ch,T.form)===BODY(N.ch,N.form))v=4+FORMD(T.form,N.form,N.ch);else continue;if(v>=99)continue;
          if(!!T.lamAlef!==!!N.lamAlef)v+=2;if(v<bv){bv=v;best=b;}}
        let S=[],kind,from='',adv,e;
        /* the alef of لا copied with the logo's own lam stays where the logo has it against that lam: the two arms cross */
        const sib=lamD&&N.lamAlef&&N.ch==='ا'&&best&&best.T.lamAlef&&st.letters.indexOf(best.T)===st.letters.indexOf(lamD.T)+1;
        if(best){const T=best.T,d=sib?lamD.d:[cur-best.xr,y-T.yb];S=best.body.map(s=>Object.assign(shiftS(s,d),{src:'logo'}));kind=T.ch===N.ch?(bv===0?'same':'form'):'family';from=T.ch;adv=Math.max(.3*sz,best.xr-best.xl);e=extent(S);
          const exact=T.ch===N.ch;
          if(exact)for(const m of best.marks)S.push(Object.assign(shiftS(m.s,d),{src:'logo'}));
          else if(N.dots){const cx=(e.x0+e.x1)/2,cy=N.side==='a'?e.y0+offA:e.y1+offB;for(const t of dotsAt(N.dots,cx,cy))S.push(Object.assign(t,{src:'dots'}));}
          if(!exact&&N.marks.some(m=>m.ch==='ء')&&hamza){const c=centred(hamza);S.push(Object.assign(shiftS(c,[(e.x0+e.x1)/2,N.marks.find(m=>m.ch==='ء').side==='a'?e.y0+offA:e.y1+offB]),{src:'dots'}));}}
        else{const g=kf?glyph(N.ch,N.form):null;
          if(!g){rows.push({ch:N.ch,kind:'none'});return;}
          kind='guess';const k=kf,dx=cur-g.box[2]*k,dy=y-g.base*k;
          S=g.lines.map(Pl=>{const Q=Pl.map(p=>[p[0]*k+dx,p[1]*k+dy]);const pts=fitCurve(Q,Math.max(.6,.08*sz));return pts.length>=4?{pts,pp:Array(NP).fill(1),ang:null,rnd:null,sz:null,ax:[],v:0,src:'guess'}:null;}).filter(Boolean);
          adv=(g.box[2]-g.box[0])*k;e=extent(S);
          if(N.dots){const cx=(e.x0+e.x1)/2,cy=N.side==='a'?e.y0+offA:e.y1+offB;for(const t of dotsAt(N.dots,cx,cy))S.push(Object.assign(t,{src:'dots'}));}}
        if(best&&sib){adv=Math.max(0,cur-(lamD.d[0]+best.xl));}
        lamD=best&&N.lamAlef&&N.ch==='ل'&&best.T.lamAlef?{T:best.T,d:[cur-best.xr,y-best.T.yb]}:null;
        /* the join: the last letter leaves the line where this one comes in; a gap between them is closed along the line */
        if(prev&&S.length&&!sib){const near=(A,f)=>{let b=null;for(const s of A){if(s.src==='dots')continue;for(const o of sampleStroke(s,2))if(Math.abs(o.y-y)<=1.2*sz&&(!b||f(o,b)))b=o;}return b;};
          const ex=near(prev,(o,b)=>o.x<b.x),en=near(S,(o,b)=>o.x>b.x);
          if(ex&&en&&ex.x-en.x>.35*sz&&ex.x-en.x<8*sz){const a=[ex.x,ex.y],c=[en.x,en.y];out.push({pts:[a,[a[0]+(c[0]-a[0])/3,a[1]+(c[1]-a[1])/3],[a[0]+2*(c[0]-a[0])/3,a[1]+2*(c[1]-a[1])/3],c],pp:Array(NP).fill(1),ang:null,rnd:null,sz:null,ax:[],v:0,src:'join'});}}
        out.push(...S);rows.push({ch:N.ch,kind,from});cur-=adv;prev=AR[N.ch]&&AR[N.ch][0]&&(N.form==='ini'||N.form==='med')?S:null;});});});
    y+=lineH;});
  if(!out.length)return{strokes:[],rows,note:'لم يُكتب شيء.'};
  const E=extent(out),mg=Math.round(1.5*sz+12),W=Math.ceil(E.x1-E.x0+2*mg),H=Math.ceil(E.y1-E.y0+2*mg);
  const strokes=out.map(s=>Object.assign(shiftS(s,[mg-E.x0,mg-E.y0]),{src:s.src}));
  return{strokes,W,H,rows,base:mg-E.y0};}
function order(S,lab){
  const B=st.bands&&st.bands.length?st.bands:[{y0:0,y1:st.H,ltr:false}];
  const info=S.map(s=>{const P=s.pts;let mx=-1e9,mn=1e9,len=0;for(const q of P){mx=Math.max(mx,q[0]);mn=Math.min(mn,q[0]);}for(let i=3;i<P.length;i+=3)len+=V.len(V.sub(P[i],P[i-3]));
    const g=sampleStroke(s,3),cy=g[g.length>>1].y;let bk=0,bd=1e9;B.forEach((o,k)=>{const d=cy<o.y0?o.y0-cy:cy>o.y1?cy-o.y1:0;if(d<bd){bd=d;bk=k;}});return{s,mx,mn,len,bk};});
  const mk=1.6*(st.brush.size||1);
  /* where each stroke starts: an upright stroke from the top (the alif, the head of ر), the others from the side the script starts from */
  for(const o of info){const P=o.s.pts,a=P[0],b=P[P.length-1],ltr=B[o.bk].ltr,dx=Math.abs(b[0]-a[0]),dy=Math.abs(b[1]-a[1]);
    const key=q=>dy>1.2*dx?-q[1]:(ltr?-q[0]:q[0])-1.2*q[1];if(key(b)>key(a)+.5){P.reverse();o.s.pp.reverse();}}
  /* as the calligrapher writes: line by line from the top; in each line the main strokes in the script's direction, then its dots and marks */
  for(const o of info)o.mark=o.s.det!=null?o.s.det||o.len<=.5*mk:o.len<=mk;
  info.sort((u,v)=>(u.bk-v.bk)||(B[u.bk].ltr?(u.mn+u.mx)-(v.mn+v.mx):(u.mark-v.mark)||v.mx-u.mx));
  /* letter by letter: word parts from right to left, inside a word part its letters from right to left, inside a letter from the top;
     a stroke belongs to the letter where the pen starts it. Latin lines and the marks keep the order above */
  if(lab){const LC=letterCells(lab);st.cells=LC;const W=st.W;
    for(const o of info){if(B[o.bk].ltr||o.mark)continue;const g=sampleStroke(o.s,1);let id=-1;for(const q of g){const l=lab.lab[Math.round(q.y-.5)*W+Math.round(q.x-.5)];if(l>=0){id=l;break;}}
      const st0=o.s.pts[0],b=LC.box.get(id),cuts=LC.cuts.get(id)||[];o.comp=id;o.cr=b?b[2]:o.mx;o.cell=cuts.filter(x=>x>st0[0]).length;o.sy=st0[1];}
    info.sort((u,v)=>{if(u.bk!==v.bk)return u.bk-v.bk;const L=B[u.bk].ltr;if(L)return(u.mn+u.mx)-(v.mn+v.mx);if(u.mark!==v.mark)return u.mark-v.mark;if(u.mark)return v.mx-u.mx;
      if(u.comp!==v.comp)return v.cr-u.cr;if(u.cell!==v.cell)return u.cell-v.cell;return u.sy-v.sy;});}
  const out=info;
  return out.map(o=>o.s);
}
function analyze(mode){
  const FIT=mode==='press'?fitNibW:fitNib;
  const{W,H,mask}=st,dt=edt(mask,W,H),G=buildGraph(thin(mask,W,H),dt,W,H),J=G.nodes.filter(n=>n.deg>=3||n.j&&n.deg>=2);
  {const r=[];for(const e of G.edges)for(const p of e.pts)r.push(2*(dt[Math.round(p[1])*W+Math.round(p[0])]||0));r.sort((a,b)=>a-b);G.est=r[r.length>>1]||10;}
  let lines=chainUp(G).map(c=>toPoly(c,G)).filter(l=>l.pts.length);const all=[];
  {const r=[];for(const L of lines)for(const p of L.pts)r.push(2*bil(dt,W,p[0],p[1]));r.sort((a,b)=>a-b);const est=r[r.length>>1]||10;lines=lines.flatMap((L,gi)=>{const R=splitCusps(L,est,dt);if(R.length>1){const P=L.pts,a=P[0],b=P[P.length-1],key=q=>q[0]-1.2*q[1];R.forEach((X,j)=>{X.grp=gi;X.seq=j;X.grev=key(b)>key(a);});}return R;});}
  for(const L of lines){L.smp=widthSamples(L,dt,J);for(const o of L.smp)if(o.ok)all.push(o);}
  let fitAll=FIT(all);const lab=comps(mask,W,H,1);
  /* a round pen of one width (the monoline method): the nib is a circle as wide as the writing's median width */
  if(st.mono){const ws=all.map(o=>o.w).sort((a,b)=>a-b);fitAll={ang:0,round:1,size:ws[ws.length>>1]||10,c:0};}
  /* a logo is often a word in one pen and a line of text in another (a thin monoline tagline under a broad-pen word): split it into bands of
     writing with clear space between them, read the brush of each band, and take the main brush from the band with the most ink */
  const rows=new Float64Array(H);for(let i=0;i<W*H;i++)if(mask[i])rows[i/W|0]++;
  const gapMin=Math.max(6,.45*fitAll.size),bands=[];for(let y=0,y0=-1,gap=0;y<=H;y++){const on=y<H&&rows[y]>0;
    if(on){if(y0<0)y0=y;gap=0;}else if(y0>=0){gap++;if(gap>=gapMin||y===H){bands.push([y0,y-gap]);y0=-1;gap=0;}}}
  /* a line of Latin letters is written left to right: many separate letters of about the same height filling the band */
  {const info=bands.map(r=>({y0:r[0],y1:r[1],h:[],big:0}));const cb=new Map();
    for(let i=0;i<W*H;i++){const l=lab.lab[i];if(l<0)continue;let b=cb.get(l);if(!b){b=[1e9,-1,0];cb.set(l,b);}const y=i/W|0;if(y<b[0])b[0]=y;if(y>b[1])b[1]=y;b[2]++;}
    for(const[l,b]of cb){const cy=(b[0]+b[1])/2,k=info.findIndex(o=>cy>=o.y0-gapMin&&cy<=o.y1+gapMin);if(k>=0){info[k].h.push([b[1]-b[0]+1,b[2]]);info[k].big=Math.max(info[k].big,b[2]);}}
    st.bands=info.map(o=>{const hs=o.h.filter(v=>v[1]>=.15*o.big).map(v=>v[0]),m=hs.reduce((a,b)=>a+b,0)/(hs.length||1),sd=Math.sqrt(hs.reduce((a,b)=>a+(b-m)**2,0)/(hs.length||1));
      return{y0:o.y0,y1:o.y1,ltr:hs.length>=4&&sd<.3*m&&m>.5*(o.y1-o.y0+1)};});}
  /* in Arabic writing the alif and the other uprights are their own strokes, written from the top: where a stroke runs along the line and then
     rises into a tall upright (or comes down one into the line), lift the pen where it turns */
  {const est=fitAll.size,bandAt=y=>st.bands.findIndex(o=>y>=o.y0-gapMin&&y<=o.y1+gapMin);
    lines=lines.flatMap(L=>{const P=L.pts,n=P.length,bk=bandAt(P[n>>1][1]);if(n<10||L.closed||bk>=0&&st.bands[bk].ltr)return[L];
      /* the stretch before a point runs along the line and the stretch after it rises into a tall upright (or the other way round) */
      const ag=i=>{const d=V.sub(P[Math.min(n-1,i+2)],P[Math.max(0,i-2)]);return Math.atan2(Math.abs(d[1]),Math.abs(d[0]))/D2R;},AG=P.map((_,i)=>ag(i));
      const hs=Math.max(4,Math.round(.8*est/2)),mean=(i,j)=>{let t=0,c=0;for(let q=Math.max(0,i);q<=Math.min(n-1,j);q++){t+=AG[q];c++;}return c?t/c:0;};
      const rise=(i,j)=>{let a=1e9,b=-1e9;for(let q=Math.max(0,i);q<=Math.min(n-1,j);q++){a=Math.min(a,P[q][1]);b=Math.max(b,P[q][1]);}return b-a;};
      let cut=-1,best=0;
      for(let c=hs;c<n-hs;c++){if(AG[c]<40||AG[c]>60)continue;
        const f=mean(c-hs,c-1)<30&&mean(c+1,c+hs)>60&&rise(c,n-1)>=(L.freeB?.9:1.6)*est&&mean(c+1,n-1)>55,g=mean(c+1,c+hs)<30&&mean(c-hs,c-1)>60&&rise(0,c)>=(L.freeA?.9:1.6)*est&&mean(0,c-1)>55;
        if(f||g){const sc=Math.abs(mean(c-hs,c-1)-mean(c+1,c+hs));if(sc>best){best=sc;cut=c;}}}
      if(cut<3||cut>n-4)return[L];
      const gi=L.grp??1e4+lines.indexOf(L),sq=L.seq??0,gr=L.grp!=null?L.grev:(q=>q[0]-1.2*q[1])(P[n-1])>(q=>q[0]-1.2*q[1])(P[0]);
      const A={pts:P.slice(0,cut+1),freeA:L.freeA,freeB:true,closed:false,grp:gi,seq:sq,grev:gr},B2={pts:P.slice(cut),freeA:true,freeB:L.freeB,closed:false,grp:gi,seq:sq+.5,grev:gr};
      for(const X of[A,B2])X.smp=widthSamples(X,dt,J);return[A,B2];});}
  const midY=L=>{const P=L.pts;return P[P.length>>1][1];},bandOf=L=>{const y=midY(L);let b=0;bands.forEach((r,k)=>{if(y>=r[0]-gapMin&&y<=r[1]+gapMin)b=k;});return b;};
  let lb=lines.map(bandOf);const bfit=bands.map((_,k)=>{const S=[];lines.forEach((L,i)=>{if(lb[i]===k)for(const o of L.smp)if(o.ok)S.push(o);});const B=nibBins(S);if(st.mono||B.length<6||S.length<40)return null;const f=mode==='press'?fitNibW(S):fitBins(B);return{...f,c:nibEval(B,f.ang*D2R,f.round).c,B,n:S.length};});
  bfit.forEach((f,k)=>{if(f){f.ink=0;for(let y=bands[k][0];y<=bands[k][1];y++)f.ink+=rows[y];}});
  let mb=-1;if(bfit.filter(Boolean).length>=2){const m=bfit.reduce((a,b)=>b&&(!a||b.ink>a.ink)?b:a,null);mb=bfit.indexOf(m);fitAll={ang:m.ang,round:m.round,size:m.size,c:m.c};}
  const bandCand=bfit.map(f=>{if(!f||bfit.filter(Boolean).length<2)return null;const g=nibEval(f.B,fitAll.ang*D2R,fitAll.round);
    const dA=Math.abs(((f.ang-fitAll.ang+90)%180+180)%180-90),dR=Math.abs(Math.log(f.round/fitAll.round)),dS=Math.abs(Math.log(f.size/fitAll.size));
    return f.round>=.05&&(f.c<.7*g.c&&(dA>8||dR>Math.log(1.5))||dS>Math.log(1.35))?{ang:f.ang,round:f.round,size:f.size}:null;});
  /* the designer sometimes changes the angle or roundness for one stroke: a stroke whose own widths turn through enough directions to read a nib,
     and read one clearly better than the shared brush, is a candidate for its own brush */
  let cand=lines.map(L=>{const B=nibBins(L.smp.filter(o=>o.ok));if(st.mono||B.length<8)return null;const l=fitBins(B),g=nibEval(B,fitAll.ang*D2R,fitAll.round);
    const dA=Math.abs(((l.ang-fitAll.ang+90)%180+180)%180-90),dR=Math.abs(Math.log(l.round/fitAll.round));
    return l.c<.5*g.c&&l.round>=.05&&(dA>8||dR>Math.log(1.6))?l:null;}).map((c,i)=>c||bandCand[lb[i]]);
  /* the hand of the videos, letter by letter (option «حرفًا حرفًا»): with the logo's text typed, a stroke that runs on from one letter into
     the next along the baseline is cut where the two letters meet, and each piece runs a little over the joint, as the designer lifts the pen
     and starts the next letter over the end of the last one (ل, final ي, each diagonal of ك). Done after the brush is read, so the
     brush stays the same: each piece keeps its stroke's brush and band */
  if(st.hand&&st.text&&st.text.trim()){try{readLetters(fitAll.size);}catch(e){console.error(e);st.letters=null;}
    const est=fitAll.size,ov=(KN.hov??.8)*est,cuts=(st.letters||[]).filter(T=>T.cut!=null).map(T=>({x:T.cut+.5,yb:T.yb,y0:T.gy[0],y1:T.gy[1],comps:T.comps}));
    const inGrp=(c,q)=>{const l=st.letterLab[Math.round(q[1])*W+Math.round(q[0])];return l>=0&&c.comps.includes(l);};
    let nCut=0,hl=lines.map((X,i)=>({X,i}));
    for(const c of cuts)hl=hl.flatMap(({X,i:pi})=>{const keep=[{X,i:pi}];const P=X.pts,n=P.length;if(X.closed||n<6)return keep;
      let at=-1;for(let i=1;i<n;i++)if((P[i-1][0]-c.x)*(P[i][0]-c.x)<=0&&Math.abs(P[i][1]-c.yb)<=(KN.hband??1.2)*est&&inGrp(c,P[i])){at=i;break;}
      if(at<0)return keep;const S=[0];for(let i=1;i<n;i++)S.push(S[i-1]+V.len(V.sub(P[i],P[i-1])));
      if(S[at]<.8*est||S[n-1]-S[at]<.8*est)return keep;
      let a=at;while(a<n-1&&S[a]-S[at]<ov)a++;let b=at;while(b>0&&S[at]-S[b]<ov)b--;
      const gi=X.grp??1e4+nCut,sq=X.seq??0,gr=X.grp!=null?X.grev:false;nCut++;
      const A={pts:P.slice(0,a+1),freeA:X.freeA,freeB:false,closed:false,grp:gi,seq:sq,grev:gr},B2={pts:P.slice(b),freeA:false,freeB:X.freeB,closed:false,grp:gi,seq:sq+.5,grev:gr};
      for(const Y of[A,B2])Y.smp=widthSamples(Y,dt,J);return[{X:A,i:pi},{X:B2,i:pi}];});
    if(nCut){lines=hl.map(o=>o.X);cand=hl.map(o=>cand[o.i]);lb=hl.map(o=>lb[o.i]);}st.handCuts=nCut;}
  const build=(fit,own)=>{
    st.brush={ang:fit.ang,round:+fit.round.toFixed(3),size:+fit.size.toFixed(2),press:true};st.fit={...st.brush};const nb=nib(st.brush);
    let S=lines.map((L,i)=>{const o=own[i],sz=o&&o.size&&own.band?o.size:0;const t=o?makeStroke(L,nib({...st.brush,ang:o.ang,round:o.round,...(sz?{size:sz}:{})}),lab):makeStroke(L,nb,lab);
      if(t){t.li=i;if(L.grp!=null){t.grp=L.grp;t.seq=L.seq;t.grev=L.grev;}if(o){t.ang=o.ang;t.rnd=+o.round.toFixed(3);if(sz)t.sz=+(sz/st.brush.size).toFixed(3);t.alt=makeStroke(L,nb,lab);}}return t;}).filter(Boolean);
    /* round dots thin down to almost nothing and get no line: give every ink blob its own pen mark; specks far smaller than the pen (a cursor, dust) are not ink */
    const e=Math.PI*nb.A*nb.B,midId=t=>{const g=sampleStroke(t,2),o=g[g.length>>1];return lab.lab[Math.round(o.y-.5)*W+Math.round(o.x-.5)];};
    S=S.filter(t=>sampleStroke(t,2).some(o=>{const id=lab.lab[Math.round(o.y-.5)*W+Math.round(o.x-.5)];return id>=0&&lab.size[id]>=.2*e;}));
    const has=new Set(S.map(midId)),acc=new Map();
    for(let i=0;i<W*H;i++){const l=lab.lab[i];if(l<0||has.has(l)||lab.size[l]<.2*e)continue;const a=acc.get(l)||[0,0,0];a[0]+=i%W+.5;a[1]+=(i/W|0)+.5;a[2]++;acc.set(l,a);}
    for(const[l,a]of acc){const cx=a[0]/a[2],cy=a[1]/a[2];if(lab.lab[Math.floor(cy)*W+Math.floor(cx)]!==l)continue;
      S.push({pts:[[cx-.5,cy],[cx-.2,cy],[cx+.2,cy],[cx+.5,cy]],pp:Array(NP).fill(1),ax:[],v:0});}
    /* a mark is ink of its own and small (a dot, a damma, a hamza): it is written after the letters; a tooth is part of the letter's ink */
    S=fitMarks(S,lab,nb);{const mx=Math.max(...lab.size),cnt=new Map(),ids=S.map(midId);ids.forEach(i=>cnt.set(i,(cnt.get(i)||0)+1));S.forEach((t,j)=>{const id=ids[j];t.det=id>=0&&cnt.get(id)===1&&lab.size[id]<.05*mx;});}
    st.strokes=order(S,lab);for(const t of st.strokes)delete t.det;bump();};
  cand.band=true;build(fitAll,cand);
  /* keep a stroke's own brush only if it is drawn clearly better with it (a taper can look like another nib); a band keeps its brush if its strokes gain on the whole;
     then read the main brush again from the other strokes only */
  const keep=new Set(),bg=bands.map(()=>[0,0]);st.strokes.forEach((s,k)=>{if(!s.alt)return;const sc=scorer(k),d=sc(s)-sc(s.alt);
    if(bandCand[lb[s.li]]&&cand[s.li]===bandCand[lb[s.li]]){bg[lb[s.li]][0]+=d;bg[lb[s.li]][1]++;}else if(d>.003)keep.add(s.li);});
  lines.forEach((L,i)=>{const b=bg[lb[i]];if(cand[i]&&cand[i]===bandCand[lb[i]]&&b[1]&&(b[0]/b[1]>.0002||b[0]>0&&cand[i].size<.3*st.brush.size))keep.add(i);});
  if(keep.size){const rest=[];lines.forEach((L,i)=>{if(!keep.has(i)&&(mb<0||lb[i]===mb))for(const o of L.smp)if(o.ok)rest.push(o);});const own=cand.map((c,i)=>keep.has(i)?c:null);own.band=true;build(rest.length>40?FIT(rest):fitAll,own);}
  else if(cand.some(Boolean))build(fitAll,cand.map(()=>null));
  for(const t of st.strokes){delete t.alt;delete t.li;delete t.grp;delete t.seq;delete t.grev;}unifyBrushes();
}


/* ---------- scoring & auto refinement ---------- */
const BR=s=>s.ang==null&&s.rnd==null&&s.sz==null?st.brush:{...st.brush,...(s.ang!=null?{ang:s.ang}:{}),...(s.rnd!=null?{round:s.rnd}:{}),...(s.sz!=null?{size:st.brush.size*s.sz}:{})};
const strokePath=(s,step)=>strokeD(sampleStroke(s,step),BR(s),st.brush.press);
const cl=s=>({pts:s.pts.map(p=>p.slice()),pp:s.pp.slice(),ang:s.ang,rnd:s.rnd,sz:s.sz,ax:(s.ax||[]).slice(),v:0});
let evC=null,rgC=null;
/* ---------- the fixed nib without a canvas ----------
   In the nib's own frame (along the nib and across it, each divided by its half length) the nib is a unit circle and each step of the path
   sweeps a capsule. A row of pixels crosses a capsule in one interval, so a stroke is filled row by row with a few square roots, with no canvas
   to draw on and read back: reading pixels back is what made the tool slow on a phone. Pixel centres are tested, as the canvas does */
function rasterFixed(g,br,ox,oy,sc,w,h,buf){
  const nb=nib(br),A=nb.A,B=Math.max(.25,nb.B),ux=nb.ux/A,uy=nb.uy/A,vx=nb.vx/B,vy=nb.vy/B,qa=ux*ux+vx*vx;
  const ex=Math.sqrt((A*nb.ux)**2+(B*nb.vx)**2),ey=Math.sqrt((A*nb.uy)**2+(B*nb.vy)**2),n=g.length;if(!n)return;
  let lo=0,hi=0,has=false;
  const disc=(cu,cv,pu,pv)=>{const b=2*(ux*(cu-pu)+vx*(cv-pv)),c=(cu-pu)**2+(cv-pv)**2-1,D=b*b-4*qa*c;if(D<0)return;const r=Math.sqrt(D);
    const x0=(-b-r)/(2*qa),x1=(-b+r)/(2*qa);if(!has){lo=x0;hi=x1;has=true;}else{if(x0<lo)lo=x0;if(x1>hi)hi=x1;}};
  const lin=(m,c,l,u)=>{if(Math.abs(m)<1e-12)return c>=l&&c<=u?[-1e9,1e9]:null;const a=(l-c)/m,b=(u-c)/m;return a<b?[a,b]:[b,a];};
  for(let i=0;i<Math.max(1,n-1);i++){const P=g[i],Q=g[Math.min(n-1,i+1)],pu=P.x*ux+P.y*uy,pv=P.x*vx+P.y*vy,qu=Q.x*ux+Q.y*uy,qv=Q.x*vx+Q.y*vy,du=qu-pu,dv=qv-pv,L2=du*du+dv*dv,L=Math.sqrt(L2);
    const ly0=Math.max(0,Math.ceil((Math.min(P.y,Q.y)-ey-oy)*sc-.5)),ly1=Math.min(h-1,Math.floor((Math.max(P.y,Q.y)+ey-oy)*sc-.5));
    for(let ly=ly0;ly<=ly1;ly++){const yc=oy+(ly+.5)/sc,cu=uy*yc,cv=vy*yc;has=false;
      if(i===0)disc(cu,cv,pu,pv);disc(cu,cv,qu,qv);
      if(L2>1e-12){const t=lin((ux*du+vx*dv)/L2,((cu-pu)*du+(cv-pv)*dv)/L2,0,1),q=t&&lin((-ux*dv+vx*du)/L,(-(cu-pu)*dv+(cv-pv)*du)/L,-1,1);
        if(t&&q){const a=Math.max(t[0],q[0]),b=Math.min(t[1],q[1]);if(a<=b){if(!has){lo=a;hi=b;has=true;}else{if(a<lo)lo=a;if(b>hi)hi=b;}}}}
      if(!has)continue;const lx0=Math.max(0,Math.ceil((lo-ox)*sc-.5)),lx1=Math.min(w-1,Math.floor((hi-ox)*sc-.5)),row=ly*w;for(let lx=lx0;lx<=lx1;lx++)buf[row+lx]=1;}}
}
/* the exact sweep instead of the canvas, for a fixed nib: off until it matches the canvas numbers on every test logo */
const EXA=()=>!!(globalThis.__knobs||{}).exact;
/* how much of each pixel one stroke covers (0–255), inside its own box, kept until the stroke changes: the search changes one stroke at a time,
   so the whole logo is no longer drawn again and read back for every trial (that read-back was most of the time on a phone) */
const covCache=new WeakMap(),hF=new Float64Array(1),hI=new Int32Array(hF.buffer),cvS={};
function strokeCov(s,scale,step){const g=sampleStroke(s,step),b=BR(s),pr=st.brush.press,ex=!pr&&EXA();
  let h=2166136261;const mx=v=>{hF[0]=v;h=Math.imul(h^hI[0],16777619);h=Math.imul(h^hI[1],16777619);};mx(pr?1:0);mx(ex?1:0);mx(b.ang);mx(b.round);mx(b.size);mx(g.length);
  for(const o of g){mx(o.x);mx(o.y);if(pr)mx(o.p);}
  let C=covCache.get(s);if(!C){C=new Map();covCache.set(s,C);}const key=scale+'|'+step,e=C.get(key);if(e&&e.h===h)return e;
  const nb=nib(b);let pm=1,x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const o of g){if(pr&&o.p>pm)pm=o.p;if(o.x<x0)x0=o.x;if(o.x>x1)x1=o.x;if(o.y<y0)y0=o.y;if(o.y>y1)y1=o.y;}
  const r=Math.max(nb.A,nb.B)*pm+3,W=Math.ceil(st.W*scale),H=Math.ceil(st.H*scale);
  const X=Math.max(0,Math.floor((x0-r)*scale)),Y=Math.max(0,Math.floor((y0-r)*scale)),bw=Math.max(0,Math.min(W,Math.ceil((x1+r)*scale))-X),bh=Math.max(0,Math.min(H,Math.ceil((y1+r)*scale))-Y);
  const bits=new Uint8Array(bw*bh);
  if(bw&&bh){if(ex){rasterFixed(g,b,X/scale,Y/scale,scale,bw,bh,bits);for(let i=0;i<bw*bh;i++)bits[i]*=255;}
    /* drawn where it sits on a canvas the size of the logo: shifted onto a small canvas, the same edge comes out a shade different */
    else{const c=cvS[scale]&&cvS[scale].width===W&&cvS[scale].height===H?cvS[scale]:(cvS[scale]=mk(W,H)),x=ctx2(c);
      x.setTransform(1,0,0,1,0,0);x.clearRect(X,Y,bw,bh);x.setTransform(scale,0,0,scale,0,0);x.fillStyle='#000';x.fill(new Path2D(strokeD(g,b,pr)));
      const d=x.getImageData(X,Y,bw,bh).data;for(let i=0;i<bw*bh;i++)bits[i]=d[i*4+3];}}
  const E={h,X,Y,bw,bh,bits};C.set(key,E);return E;}
/* which pixels the drawing covers (1 or 0); cv: the whole logo on one canvas, as it is shown */
function renderCov(scale,step,cv){const W=Math.ceil(st.W*scale),H=Math.ceil(st.H*scale),o=new Uint8Array(W*H);
  /* the strokes are laid over each other as the canvas does (source-over, rounded down as the canvas rounds it), so edges where two strokes meet come out the same */
  if(!cv){for(const s of st.strokes){const e=strokeCov(s,scale,step);for(let yy=0;yy<e.bh;yy++){const r=(yy+e.Y)*W+e.X,q=yy*e.bw;for(let xx=0;xx<e.bw;xx++){const a=e.bits[q+xx];
      if(a){const i=r+xx;o[i]=a+((o[i]*(256-a))>>8);}}}}for(let i=0;i<W*H;i++)o[i]=o[i]>127?1:0;return o;}
  const d=renderMask(scale,step);for(let i=0;i<W*H;i++)o[i]=d[i*4+3]>127?1:0;return o;}
function renderMask(scale,step){const W=Math.ceil(st.W*scale),H=Math.ceil(st.H*scale);if(!evC||evC.width!==W||evC.height!==H)evC=mk(W,H);const x=ctx2(evC);
  x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,W,H);x.setTransform(scale,0,0,scale,0,0);x.fillStyle='#000';
  for(const s of st.strokes)x.fill(new Path2D(strokePath(s,step)));return x.getImageData(0,0,W,H).data;}
function counts(sc){const d=renderCov(sc,sc<1?2:1.2),m=sc<1?st.maskH:st.mask;let I=0,U=0;for(let i=0;i<m.length;i++){const a=d[i],b=m[i];if(a&&b)I++;if(a||b)U++;}return[I,U];}
function iouHalf(){const[I,U]=counts(.5);return U?I/U:0;}
function measure(){
  if(!st.mask||!st.strokes.length){st.iou=null;st.diffC=null;HK.measured(false);return;}
  const d=renderCov(1,1,1),m=st.mask,W=st.W,H=st.H,c=mk(W,H),x=ctx2(c),id=x.createImageData(W,H);let I=0,U=0;
  for(let i=0;i<W*H;i++){const a=d[i],b=m[i];if(a&&b)I++;if(a||b)U++;const o=i*4;
    if(a&&b){id.data[o]=28;id.data[o+1]=28;id.data[o+2]=28;id.data[o+3]=255;}else if(b){id.data[o]=216;id.data[o+1]=67;id.data[o+2]=43;id.data[o+3]=255;}else if(a){id.data[o]=43;id.data[o+1]=110;id.data[o+2]=216;id.data[o+3]=255;}}
  let far=0;for(let y=1;y<H-1;y++)for(let xx=1;xx<W-1;xx++){const i=y*W+xx,a=!!d[i];if(a===!!m[i])continue;let near=false;
    for(let k=-1;k<=1&&!near;k++)for(let j=-1;j<=1;j++){const q=i+k*W+j;if(!!d[q]===!!m[q]){near=true;break;}}if(!near)far++;}
  x.putImageData(id,0,0);st.diffC=c;st.iou=U?I/U:0;st.tol=U?1-far/U:0;
  /* the honest number: Illustrator's calligraphic brush has no pressure, so the pasted paths draw with a fixed nib */
  if(st.brush.press){st.brush.press=false;const e=renderCov(1,1,1);st.brush.press=true;let I2=0,U2=0;for(let i=0;i<W*H;i++){const a=e[i],b=m[i];if(a&&b)I2++;if(a||b)U2++;}st.iouIll=U2?I2/U2:0;}
  else st.iouIll=st.iou;
  /* where the drawing is weakest: cells about one nib wide, ranked by how many pixels disagree */
  const g=Math.max(8,Math.round(st.brush.size||10)),gw=Math.ceil(W/g),gh=Math.ceil(H/g),G=new Float64Array(gw*gh);let tot=0;
  for(let y=0;y<H;y++)for(let xx=0;xx<W;xx++){const i=y*W+xx;if(!!d[i]!==!!m[i]){G[((y/g)|0)*gw+((xx/g)|0)]++;tot++;}}
  const ord=[...G.keys()].sort((a,b)=>G[b]-G[a]),wk=[];
  for(const k of ord){if(wk.length>=3||G[k]<Math.max(6,.08*g*g))break;const cx=k%gw,cy=(k/gw)|0;if(wk.some(o=>Math.abs(o.cx-cx)<=1&&Math.abs(o.cy-cy)<=1))continue;
    let n=0;for(let j=-1;j<=1;j++)for(let q=-1;q<=1;q++){const X=cx+q,Y=cy+j;if(X>=0&&Y>=0&&X<gw&&Y<gh)n+=G[Y*gw+X];}wk.push({cx,cy,x:(cx+.5)*g,y:(cy+.5)*g,r:g*1.5,n});}
  st.worst={g,tot,list:wk};HK.measured(true);
}
/* score of the whole logo when stroke k is replaced by a candidate: only the stroke's neighbourhood is re-rendered */
function scorer(k){
  const s=st.strokes[k],W=st.W,H=st.H,m=st.mask,g=sampleStroke(s,3),mg=st.brush.size*.8+14;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const o of g){x0=Math.min(x0,o.x);x1=Math.max(x1,o.x);y0=Math.min(y0,o.y);y1=Math.max(y1,o.y);}
  const X=Math.max(0,Math.floor(x0-mg)),Y=Math.max(0,Math.floor(y0-mg)),w=Math.max(1,Math.min(W,Math.ceil(x1+mg))-X),h=Math.max(1,Math.min(H,Math.ceil(y1+mg))-Y);
  if(!rgC||rgC.width<w||rgC.height<h)rgC=mk(Math.max(w,rgC?rgC.width:0),Math.max(h,rgC?rgC.height:0));
  const x=ctx2(rgC),oth=new Uint8Array(w*h),mm=new Uint8Array(w*h);
  x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,w,h);x.setTransform(1,0,0,1,-X,-Y);x.fillStyle='#000';
  const fx=!st.brush.press&&EXA();
  if(fx)st.strokes.forEach((t,i)=>{if(i!==k)rasterFixed(geo(t).samp,BR(t),X,Y,1,w,h,oth);});
  else{st.strokes.forEach((t,i)=>{if(i!==k)x.fill(geo(t).path);});const d0=x.getImageData(0,0,w,h).data;for(let i=0;i<w*h;i++)oth[i]=d0[i*4+3]>127?1:0;}
  for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++)mm[yy*w+xx]=m[(yy+Y)*W+xx+X];
  /* the candidate is read back only inside its own box: outside it the region holds the other strokes alone, counted once (a phone reads pixels slowly) */
  const cI=new Int32Array((w+1)*(h+1)),cU=new Int32Array((w+1)*(h+1));
  for(let yy=0;yy<h;yy++){let ri=0,ru=0;for(let xx=0;xx<w;xx++){const i=yy*w+xx;if(oth[i]&&mm[i])ri++;if(oth[i]||mm[i])ru++;const q=(yy+1)*(w+1)+xx+1;cI[q]=cI[q-w-1]+ri;cU[q]=cU[q-w-1]+ru;}}
  const box=(A,a0,b0,a1,b1)=>A[b1*(w+1)+a1]-A[b0*(w+1)+a1]-A[b1*(w+1)+a0]+A[b0*(w+1)+a0];
  /* the search tries some candidates more than once: a candidate's score is kept under a fingerprint of exactly what would be drawn */
  const memo=new Map(),ev=t=>{const g=sampleStroke(t,1.4),bb=BR(t),pr=st.brush.press;let h1=2166136261,h2=40503;const mx=v=>{hF[0]=v;for(const q of[hI[0],hI[1]]){h1=Math.imul(h1^q,16777619);h2=Math.imul(h2^q,2246822519)+374761393|0;}};
    mx(bb.ang);mx(bb.round);mx(bb.size);mx(pr?1:0);mx(g.length);for(const o of g){mx(o.x);mx(o.y);if(pr)mx(o.p);}const key=h1+','+h2,got=memo.get(key);if(got)return got;const r=ev0(t,g,bb);memo.set(key,r);return r;},
    ev0=(t,g,bb)=>{const e=bb.size*.5*(st.brush.press?Math.max(1,...t.pp):1)+3;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
    for(const o of g){x0=Math.min(x0,o.x);x1=Math.max(x1,o.x);y0=Math.min(y0,o.y);y1=Math.max(y1,o.y);}
    const a0=Math.max(0,Math.floor(x0-e-X)),b0=Math.max(0,Math.floor(y0-e-Y)),a1=Math.min(w,Math.ceil(x1+e-X)),b1=Math.min(h,Math.ceil(y1+e-Y));
    let I=box(cI,0,0,w,h)-(a1>a0&&b1>b0?box(cI,a0,b0,a1,b1):0),U=box(cU,0,0,w,h)-(a1>a0&&b1>b0?box(cU,a0,b0,a1,b1):0);if(a1<=a0||b1<=b0)return[I,U];
    const bw=a1-a0,bh=b1-b0;let cov;
    if(fx){cov=new Uint8Array(bw*bh);rasterFixed(g,bb,X+a0,Y+b0,1,bw,bh,cov);}
    else{x.setTransform(1,0,0,1,0,0);x.clearRect(a0,b0,bw,bh);x.setTransform(1,0,0,1,-X,-Y);x.fill(new Path2D(strokeD(g,bb,st.brush.press)));const d=x.getImageData(a0,b0,bw,bh).data;cov=new Uint8Array(bw*bh);for(let i=0;i<bw*bh;i++)cov[i]=d[i*4+3]>127?1:0;}
    for(let yy=0;yy<bh;yy++)for(let xx=0;xx<bw;xx++){const i=(yy+b0)*w+xx+a0,a=oth[i]||cov[yy*bw+xx],b=mm[i];if(a&&b)I++;if(a||b)U++;}return[I,U];};
  const[It,Ut]=counts(1),r0=ev(s),Io=It-r0[0],Uo=Ut-r0[1],lim=st.brush.size*.6+2;
  const inb=t=>{for(const o of sampleStroke(t,5))if(o.x<X+lim||o.y<Y+lim||o.x>X+w-lim||o.y>Y+h-lim)return false;return true;};
  const f=t=>{if(!inb(t))return-1;const r=ev(t);return(Io+r[0])/(Uo+r[1]);};
  /* the region's own counts, for scoring several strokes changed at once (a stroke and its copies) */
  f.raw=t=>inb(t)?ev(t):null;f.r0=r0;f.tot=[It,Ut];return f;
}
const rotAbout=(p,c,th)=>{const dx=p[0]-c[0],dy=p[1]-c[1],C=Math.cos(th),S=Math.sin(th);return[c[0]+dx*C-dy*S,c[1]+dx*S+dy*C];};
const strokeLen=s=>{const g=sampleStroke(s,3);return g[g.length-1].s;};
/* designer's nodes: anchors only at the ends and where the path turns horizontal or vertical; handles there stay level or plumb */
function renode(s){
  const g=sampleStroke(s,1),n=g.length;if(n<10)return null;const P=g.map(o=>[o.x,o.y]),T=P.map((p,i)=>V.nrm(V.sub(P[Math.min(n-1,i+2)],P[Math.max(0,i-2)])));
  const cand=[{i:0,ax:''}],gap=Math.max(10,st.brush.size*.35),w=Math.max(5,Math.round(gap*.6));
  for(let i=2;i<n-2;i++){const a=T[Math.max(0,i-w)],b=T[Math.min(n-1,i+w)];
    if(T[i-1][0]*T[i][0]<=0&&a[0]*b[0]<0&&Math.abs(a[0])>.03&&Math.abs(b[0])>.03)cand.push({i,ax:'v'});
    else if(T[i-1][1]*T[i][1]<=0&&a[1]*b[1]<0&&Math.abs(a[1])>.03&&Math.abs(b[1])>.03)cand.push({i,ax:'h'});}
  cand.push({i:n-1,ax:''});const keep=[cand[0]];
  for(const c of cand.slice(1,-1))if(g[c.i].s-g[keep[keep.length-1].i].s>=gap&&g[n-1].s-g[c.i].s>=gap)keep.push(c);keep.push(cand[cand.length-1]);
  const snapT=(t,ax)=>ax==='h'?[Math.sign(t[0])||1,0]:ax==='v'?[0,Math.sign(t[1])||1]:t,pts=[P[0]],ax=[keep[0].ax];
  for(let j=0;j+1<keep.length;j++){const a=keep[j],b=keep[j+1];
    const t1=snapT(V.nrm(V.sub(P[Math.min(n-1,a.i+2)],P[a.i])),a.ax),t2=snapT(V.nrm(V.sub(P[Math.max(0,b.i-2)],P[b.i])),b.ax);
    const bz=fitCubic(P,a.i,b.i,t1,t2,1,0);bz.forEach((q,qi)=>{pts.push(q[1],q[2],q[3]);ax.push(qi===bz.length-1?b.ax:'');});}
  ax[0]='';ax[ax.length-1]='';
  return{pts:pts.map(p=>[+p[0].toFixed(2),+p[1].toFixed(2)]),pp:s.pp.slice(),ang:s.ang,ax,v:0};
}
/* the designer's paths have few anchors (3–5 per stroke): merge two segments into one wherever the drawing stays the same */
function mergeAt(s,a){
  const P=s.pts,sm=[];for(const b of[[P[a-3],P[a-2],P[a-1],P[a]],[P[a],P[a+1],P[a+2],P[a+3]]]){const n=24;for(let j=sm.length?1:0;j<=n;j++)sm.push(bq(b,j/n));}
  const l=sm.length-1,dir=(h,o,f)=>{const v=V.sub(h,o);return V.len(v)>.5?V.nrm(v):f;};
  const t1=dir(P[a-2],P[a-3],V.nrm(V.sub(sm[2],sm[0]))),t2=dir(P[a+2],P[a+3],V.nrm(V.sub(sm[l-2],sm[l])));
  let u=chord(sm,0,l),b=genBez(sm,0,l,u,t1,t2);for(let k=0;k<6;k++){u=reparam(b,sm,0,u);b=genBez(sm,0,l,u,t1,t2);}
  const t=cl(s);t.pts=[...P.slice(0,a-2),b[1].slice(),b[2].slice(),...P.slice(a+3).map(p=>p.slice())];const ax=(s.ax||[]).slice();if(ax.length)ax.splice(a/3,1);t.ax=ax;return t;}
/* how much ink two versions of one stroke disagree on, as a share of the stroke's ink: catches a lost bump or a flattened curl that the whole-logo match hardly notices */
let dfC=null;
function strokeDiff(a,b){const ga=sampleStroke(a,1.5),gb=sampleStroke(b,1.5),m=st.brush.size*1.2+4;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const o of ga.concat(gb)){x0=Math.min(x0,o.x);x1=Math.max(x1,o.x);y0=Math.min(y0,o.y);y1=Math.max(y1,o.y);}
  const X=Math.floor(x0-m),Y=Math.floor(y0-m),w=Math.ceil(x1-x0+2*m),h=Math.ceil(y1-y0+2*m);if(!dfC||dfC.width<w||dfC.height<h)dfC=mk(Math.max(w,dfC?dfC.width:0),Math.max(h,dfC?dfC.height:0));
  const x=ctx2(dfC),r=(t,g)=>{const o=new Uint8Array(w*h);if(!st.brush.press&&EXA()){rasterFixed(g,BR(t),X,Y,1,w,h,o);return o;}
    x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,w,h);x.setTransform(1,0,0,1,-X,-Y);x.fill(new Path2D(strokeD(g,BR(t),st.brush.press)));const d=x.getImageData(0,0,w,h).data;for(let i=0;i<w*h;i++)o[i]=d[i*4+3]>127?1:0;return o;};
  const da=r(a,ga),db=r(b,gb);let A=0,D=0;for(let i=0;i<da.length;i++){const p=da[i],q=db[i];if(p)A++;if(p!==q)D++;}return A?D/A:1;}
async function simplify(k,tick){
  if(st.strokes[k].pts.length<=7||strokeLen(st.strokes[k])<=1.6*st.brush.size)return 0;
  const sc=scorer(k),J=t=>{const v=sc(t);return v<0?-1:v-LAM*bend(t)-MU*ripple(t.pp);};let n=0;const orig=cl(st.strokes[k]);
  for(;;){const s=st.strokes[k];if(s.pts.length<=7)break;const cur=J(s),c=[];
    for(let a=3;a<s.pts.length-1;a+=3){const t=mergeAt(s,a);c.push([J(t),t]);}
    c.sort((u,v)=>v[0]-u[0]);let ok=false;
    /* fewer nodes only where the drawing stays the same: the stroke may not move by more than 2% of its ink from how it was read, and the logo match may not drop */
    for(const[v,t]of c.slice(0,3)){t.v=s.v+1;
      if(v>=cur-6e-4&&strokeDiff(orig,t)<.02){st.strokes[k]=t;ok=true;break;}
      st.strokes[k]=t;await optStroke(k,1,false,tick);/* or once the merged path has settled */
      if(J(st.strokes[k])>=cur-3e-4&&strokeDiff(orig,st.strokes[k])<.02){ok=true;break;}st.strokes[k]=s;}
    if(!ok){st.strokes[k]=s;break;}n++;}
  return n;}
/* a steady hand: straight runs exactly straight, smooth joints exactly smooth (handles on one line), and straight runs that are nearly level, plumb
   or parallel to each other made exactly so, like lines drawn against the designer's guides */
function straighten(t){const P=t.pts,str=[];
  for(let i=0;i+3<P.length;i+=3){const A=P[i],B=P[i+3],L=V.len(V.sub(B,A));if(L<4){str.push(false);continue;}const u=V.nrm(V.sub(B,A)),tol=Math.max(.8,.012*L);
    const off=q=>{const d=V.sub(q,A),pr=V.dot(d,u);return{n:Math.abs(d[0]*u[1]-d[1]*u[0]),pr};},a=off(P[i+1]),b=off(P[i+2]);
    if(a.n<tol&&b.n<tol&&a.pr>-tol&&b.pr<L+tol){P[i+1]=V.add(A,V.mul(V.sub(B,A),1/3));P[i+2]=V.add(A,V.mul(V.sub(B,A),2/3));str.push(true);}else str.push(false);}
  return str;}
function smoothJoints(t,str){const P=t.pts;
  for(let a=3;a<P.length-1;a+=3){const h1=V.sub(P[a-1],P[a]),h2=V.sub(P[a+1],P[a]),l1=V.len(h1),l2=V.len(h2);if(l1<.5||l2<.5)continue;
    const d1=V.mul(h1,-1/l1),d2=V.mul(h2,1/l2);if(V.dot(d1,d2)<Math.cos(14*D2R))continue;/* a real corner stays a corner */
    const sL=str[a/3-1],sR=str[a/3];if(sL&&sR)continue;const dir=sL?d1:sR?d2:V.nrm(V.add(d1,d2));
    if(!sL)P[a-1]=V.sub(P[a],V.mul(dir,l1));if(!sR)P[a+1]=V.add(P[a],V.mul(dir,l2));}}
function steadyStroke(k){
  const s0=st.strokes[k];if(strokeLen(s0)<=2.2*st.brush.size)return false;const sc=scorer(k),J=t=>{const v=sc(t);return v<0?-1:v-LAM*bend(t);},j0=J(s0);
  for(const mode of[3,1,2]){const t=cl(s0);let str=t.pts.length>3?Array((t.pts.length-1)/3).fill(false):[];if(mode&1)str=straighten(t);if(mode&2)smoothJoints(t,str);
    if(J(t)>=j0-3e-4&&strokeDiff(s0,t)<.015){const o=st.strokes[k];o.pts=t.pts.map(p=>[+p[0].toFixed(2),+p[1].toFixed(2)]);o.v++;return true;}}
  return false;}
/* straight runs across the whole logo: snap to level, plumb, or the shared slant of the other straight runs (the parallel guides in the Makkah video) */
function snapAngles(){const segs=[];st.strokes.forEach((s,k)=>{if(strokeLen(s)<=2.2*st.brush.size)return;const P=s.pts;
    for(let i=0;i+3<P.length;i+=3){const A=P[i],B=P[i+3],L=V.len(V.sub(B,A));if(L<st.brush.size*.8)continue;const u=V.nrm(V.sub(B,A));
      const n1=Math.abs((P[i+1][0]-A[0])*u[1]-(P[i+1][1]-A[1])*u[0]),n2=Math.abs((P[i+2][0]-A[0])*u[1]-(P[i+2][1]-A[1])*u[0]);if(n1>.05||n2>.05)continue;
      segs.push({k,i,L,a:((Math.atan2(-(B[1]-A[1]),B[0]-A[0])/D2R)%180+180)%180});}});
  const tg=[0,90,180];for(const g of segs){const near=segs.filter(h=>h!==g&&Math.abs(((h.a-g.a+90)%180+180)%180-90)<3);if(near.length){let m=g.a,c=1;for(const h of near){m+=g.a+(((h.a-g.a+90)%180+180)%180-90);c++;}tg.push(m/c);}}
  let n=0;const byK=new Map();for(const g of segs){let best=null;
    for(const a of[0,90,180]){const d=a-g.a;if(Math.abs(d)<2.5){best=d;break;}}/* level and plumb come first, then the shared slant */
    if(best==null)for(const a of tg.slice(3)){const d=((a-g.a+90)%180+180)%180-90;if(Math.abs(d)<3&&(best==null||Math.abs(d)<Math.abs(best)))best=d;}
    if(best==null||Math.abs(best)<.05)continue;(byK.get(g.k)||byK.set(g.k,[]).get(g.k)).push([g,best]);}
  for(const[k,L]of byK){const s0=st.strokes[k],t=cl(s0),P=t.pts;
    for(const[g,d]of L){const i=g.i,c=V.mul(V.add(P[i],P[i+3]),.5),r=-d*D2R;/* rotate the straight run about its middle; its neighbours' handles travel with its ends */
      for(const j of[i,i+3]){const q=rotAbout(P[j],c,r),dv=V.sub(q,P[j]);P[j]=q;for(const h of[j-1,j+1])if(h>i&&h<i+3)continue;else if(P[h])P[h]=V.add(P[h],dv);}
      P[i+1]=V.add(P[i],V.mul(V.sub(P[i+3],P[i]),1/3));P[i+2]=V.add(P[i],V.mul(V.sub(P[i+3],P[i]),2/3));}
    const sc=scorer(k);if(sc(t)>=sc(s0)-4e-4&&strokeDiff(s0,t)<.015){s0.pts=t.pts.map(p=>[+p[0].toFixed(2),+p[1].toFixed(2)]);s0.v++;n++;}}
  return n;}
/* a calligraphic line must stay smooth: bending energy of the spine (≈1 for a full circle, 0 for a straight line) and ripples in the pressure */
function bend(t){const g=sampleStroke(t,2);if(g.length<3)return 0;let E=0;
  for(let i=1;i<g.length-1;i++){const a=Math.atan2(g[i].y-g[i-1].y,g[i].x-g[i-1].x),b=Math.atan2(g[i+1].y-g[i].y,g[i+1].x-g[i].x);let d=b-a;d=(d+3*Math.PI)%(2*Math.PI)-Math.PI;const ds=Math.max(.5,(Math.hypot(g[i].x-g[i-1].x,g[i].y-g[i-1].y)+Math.hypot(g[i+1].x-g[i].x,g[i+1].y-g[i].y))/2);E+=d*d/ds;}
  return E*g[g.length-1].s/(4*Math.PI*Math.PI);}
const ripple=pp=>{let R=0;for(let i=1;i<pp.length-1;i++)R+=(pp[i-1]-2*pp[i]+pp[i+1])**2;return R;};
const LAM=6e-4,MU=.03,KN=globalThis.__knobs||{};
/* how far the match may move the brush from the reading (roundness factor, angle in degrees). With pressure the brush may settle a little
   further (pressure takes up the rest, and the drawing gets closer); a fixed nib keeps close to the reading, which draws the logo best there.
   BTOL: how much drawing a smaller set of brushes may cost. FIXGAP: a fixed nib is tried only when it could draw the logo about as well.
   PREF, PRATIO: when the two pen readings find clearly different nibs (roundness over PRATIO apart), the reading of the videos (one width
   per direction) is kept unless the other draws better by more than PREF: with pressure a rounder nib can mimic a flatter one, and the
   match alone cannot tell them apart (truth benchmark). FIXPREF: a fixed nib within this of the best is kept, as Illustrator draws it */
const LEASH_P=KN.leash||[1.2,4],LEASH_F=KN.leash||[1.05,1.5],BTOL=KN.btol??.001,FIXGAP=KN.fixgap??.06,PREF=KN.pref??.015,PRATIO=KN.pratio??1.5,FIXPREF=KN.fixpref??.001;
async function optStroke(k,pass,perAng,tick,J0){
  let s=cl(st.strokes[k]);const sc=J0?null:scorer(k),J=t=>{const v=J0?J0(t):sc(t);return v<0?-1:v-LAM*bend(t)-MU*ripple(t.pp);};let cur=J(s);if(cur<0)return;
  const take=t=>{const v=J(t);if(v>cur+1e-6){cur=v;s=t;return true;}return false;};
  if(perAng){const a0=s.ang??st.brush.ang;if(pass===0)for(let d=-24;d<=24;d+=4){if(d){const t=cl(s);t.ang=a0+d;take(t);}}
    for(const sg of[1,-1]){const t=cl(s);t.ang=+((s.ang??st.brush.ang)+sg*[2,1,.5][pass]).toFixed(2);take(t);}}
  const dl=[2.5,1.2,.6][pass],hf=[1.2,1.1,1.05][pass],mark=strokeLen(s)<=1.6*st.brush.size;
  if(mark){/* dots and small marks stay straight pen strokes: only move, turn, lengthen */
    const c=V.mul(V.add(s.pts[0],s.pts[s.pts.length-1]),.5),xf=(t,f)=>{t.pts=t.pts.map(f);return t;};
    for(const[dx,dy]of[[dl,0],[-dl,0],[0,dl],[0,-dl]])take(xf(cl(s),p=>[p[0]+dx,p[1]+dy]));
    for(const sg of[1,-1])take(xf(cl(s),p=>rotAbout(p,c,sg*[6,3,1.5][pass]*D2R)));
    for(const f of[hf,1/hf])take(xf(cl(s),p=>[c[0]+(p[0]-c[0])*f,c[1]+(p[1]-c[1])*f]));
    if(st.brush.press)for(const f of[1.06,1/1.06]){const t=cl(s);t.pp=t.pp.map(v=>Math.min(1.8,v*f));take(t);}
  }else{
    for(let a=0;a<s.pts.length;a+=3){
      for(const[dx,dy]of[[dl,0],[-dl,0],[0,dl],[0,-dl]]){const t=cl(s);for(const i of[a-1,a,a+1])if(t.pts[i]){t.pts[i][0]+=dx;t.pts[i][1]+=dy;}take(t);}
      if(!(s.ax||[])[a/3]){let hl=0,c=0;for(const i of[a-1,a+1])if(s.pts[i]){hl+=V.len(V.sub(s.pts[i],s.pts[a]));c++;}hl=hl/(c||1);
        for(const sg of[1,-1]){const t=cl(s),th=sg*Math.max(1.5*D2R,dl/Math.max(8,hl));for(const i of[a-1,a+1])if(t.pts[i])t.pts[i]=rotAbout(t.pts[i],t.pts[a],th);take(t);}}
      for(const i of[a-1,a+1]){if(!s.pts[i])continue;for(const f of[hf,1/hf]){const t=cl(s),A=t.pts[a];t.pts[i]=[A[0]+(t.pts[i][0]-A[0])*f,A[1]+(t.pts[i][1]-A[1])*f];take(t);}}
    }
    /* a fixed nib cannot thin an end, so the end itself must sit right: the designer lengthens or shortens the stroke */
    if(!st.brush.press){const B=BR(s).size;
      for(const end of[0,1]){
        const step=B*[.25,.12,.06][pass];
        for(const sg of[1,-1])for(let rep=0;rep<6;rep++){const t=cl(s),P=t.pts,n=P.length,i0=end?n-1:0,i1=end?n-2:1,i2=end?n-4:3;
          let u=V.sub(P[i0],P[i1]);if(V.len(u)<1e-3)u=V.sub(P[i0],P[i2]);const L=V.len(u);if(L<1e-3)break;u=V.mul(u,sg*step/L);
          if(sg<0&&strokeLen(s)<2.2*B)break;P[i0]=V.add(P[i0],u);P[i1]=V.add(P[i1],u);if(!take(t))break;}
      }}
    await tick();
    /* pressure only matters with a pressure brush: a fixed nib skips these trials */
    if(pass<2&&st.brush.press){const f=[1.1,1.04][pass];
      for(let j=0;j<NP;j+=2)for(const gg of[f,1/f]){const t=cl(s);for(let q=-3;q<=3;q++){const i=j+q;if(i>=0&&i<NP)t.pp[i]=Math.min(1.8,Math.max(.04,s.pp[i]*gg**Math.cos(q*Math.PI/8)));}take(t);}}
  }
  const o=st.strokes[k];o.pts=s.pts.map(p=>[+p[0].toFixed(2),+p[1].toFixed(2)]);o.pp=s.pp.map(v=>+v.toFixed(3));o.ang=s.ang;o.rnd=s.rnd;o.sz=s.sz;o.ax=s.ax;o.v++;
}
async function refine(rounds,more){
  if(st.busy){st.cancel=true;return;}
  if(!st.strokes.length||!st.mask)return;st.busy=true;st.cancel=false;HK.busy(true);
  const tick=()=>new Promise(r=>setTimeout(r,0)),t0=performance.now();let best=iouHalf();const b=st.brush;
  const tries=[['ang',[2,.6,.2],'add'],['size',[.05,.02,.008],'mul'],['round',[.15,.06,.02],'mul']];
  for(let r=0;r<rounds&&!st.cancel;r++){
    status(`ضبط الفرشاة… الجولة ${r+1} من ${rounds} · التطابق ${(best*100).toFixed(1)}%`);await tick();
    for(const[k,steps,mode]of tries){const sp=steps[Math.min(r,steps.length-1)];
      for(const sg of[1,-1]){for(let rep=0;rep<4;rep++){const old=b[k];b[k]=mode==='add'?old+sg*sp:old*(1+sg*sp);if(k==='round')b[k]=Math.min(1,Math.max(.02,b[k]));
        /* the brush must stay the one the drawing shows: the match may nudge it, not re-invent it (pressure takes up the rest).
           Measured on logos redrawn with a known brush (tests/truth.js): a looser leash let the match round the nib up, roundness error 23% → 13.5% with this one */
        const LS=b.press&&!st.tight?LEASH_P:LEASH_F;if(st.fit&&(k==='round'&&Math.abs(Math.log(b[k]/st.fit.round))>Math.log(LS[0])||k==='ang'&&Math.abs(b[k]-st.fit.ang)>LS[1])){b[k]=old;break;}
        const v=iouHalf();if(v>best+1e-5)best=v;else{b[k]=old;break;}}}}
    await tick();
    const g=[1.06,1.02][Math.min(r,1)];
    if(b.press)for(const s of st.strokes){for(const f of[g,1/g]){const old=s.pp.slice();s.pp=s.pp.map(v=>Math.min(1.8,v*f));const v=iouHalf();if(v>best+1e-5)best=v;else s.pp=old;}}
  }
  for(const s of st.strokes)s.v++;bump();
  if(!st.cancel){status('وضع النقاط عند أطراف المنحنيات كما يفعل المصمم…');await tick();
    st.strokes.forEach((s,k)=>{if(s.ax&&s.ax.length||strokeLen(s)<=1.6*st.brush.size)return;const t=renode(s);if(!t)return;const sc=scorer(k),v0=sc(s),v1=sc(t);if(v1>=v0-.004){s.pts=t.pts;s.ax=t.ax;s.v++;}});}
  if(!st.cancel){status('تقليل النقاط: أقل عدد ممكن من النقاط مثل مسارات المصمم…');await tick();for(let k=0;k<st.strokes.length&&!st.cancel;k++){try{await simplify(k,tick);}catch(e){console.error(e);}await tick();}}
  if(!st.cancel){status('عدد الفرش: كم فرشاة استعمل المصمم فعلًا؟');await tick();guardBrushes();}
  const n=st.strokes.length,perAng=!!HK.opt('perAng');
  const NPASS=st.passes||3;for(let pass=0;pass<NPASS&&!st.cancel;pass++)for(let k=0;k<n&&!st.cancel;k++){
    status(`ضبط نقاط المسارات والضغط${perAng?' والزاوية':''}… الجولة ${pass+1} من ${NPASS} · الضربة ${k+1} من ${n}`);await tick();await optStroke(k,pass,perAng,tick);HK.stroke(k);}
  if(!st.cancel){status('اليد الثابتة: خطوط مستقيمة تمامًا، ووصلات ناعمة، وخطوط موازية للإرشاد…');await tick();
    for(let k=0;k<st.strokes.length;k++)steadyStroke(k);for(let r=0;r<4&&snapAngles();r++);for(let k=0;k<st.strokes.length;k++)steadyStroke(k);}
  /* a stroke that adds almost nothing (a stray loop around a cursor or a speck) is not part of the writing */
  /* the bar scales with the stroke: a small letter of a tagline adds little to the whole, yet it is real writing if it adds a fair share of its own ink */
  if(!st.cancel){let base=iouHalf();const U=counts(.5)[1]||1;for(let k=st.strokes.length-1;k>=0;k--){const s=st.strokes.splice(k,1)[0],b=BR(s),own=strokeLen(s)*b.size*Math.max(.15,b.round)*(s.pp.reduce((a,v)=>a+v,0)/NP)/4/U;
    const v=iouHalf();if(v>=base-Math.min(.002,.25*own)){base=v;if(st.sel>=k)st.sel=-1;}else st.strokes.splice(k,0,s);}}
  b.ang=+b.ang.toFixed(2);b.size=+b.size.toFixed(2);b.round=+b.round.toFixed(3);if(perAng)unifyBrushes();else guardBrushes();
  for(const s of st.strokes)s.v++;bump();st.busy=false;const cx=st.cancel;st.cancel=false;HK.busy(false);HK.sync();measure();try{fixShape();HK.fixed();}catch(e){console.error(e);}HK.redraw();HK.save();
  if(more&&!cx){status(typeof more==='string'?more:'المرحلة الثانية: إعادة ضبط المسارات لسنّ ثابت كما في الفيديو…');return cx;}
  HK.done(t0,cx);return cx;
}

/* ---------- drawing ---------- */
let BV=0;const bump=()=>{BV++;st.diffC=null;st.guides=null;st.fix=null;};const cacheM=new WeakMap();
function geo(s){let c=cacheM.get(s);if(c&&c.v===s.v&&c.bv===BV)return c;const samp=sampleStroke(s,1);
  c={v:s.v,bv:BV,samp,path:new Path2D(strokeD(samp,BR(s),st.brush.press)),sp:new Path2D(spineD(s))};cacheM.set(s,c);return c;}
function guides(){if(st.guides)return st.guides;const{W,H,mask}=st;if(!mask)return null;
  const row=new Float64Array(H);for(let y=0;y<H;y++){let c=0;for(let x=0;x<W;x++)c+=mask[y*W+x];row[y]=c;}
  const r=Math.max(2,Math.round(st.brush.size*.15)),sm=row.map((_,y)=>{let t=0,n=0;for(let k=-r;k<=r;k++)if(row[y+k]!=null){t+=row[y+k];n++;}return t/n;});
  let y0=0,y1=H-1;while(y0<H&&!row[y0])y0++;while(y1>0&&!row[y1])y1--;
  let base=y0;for(let y=y0;y<=y1;y++)if(sm[y]>sm[base])base=y;
  let top=-1;for(let y=y0;y<base-st.brush.size*.6;y++)if(sm[y]>=sm[y-1]&&sm[y]>=sm[y+1]&&(top<0||sm[y]>sm[top]))top=y;
  const segA=[];for(const s of st.strokes){const P=s.pts;for(let i=0;i+3<P.length;i+=3){const A=P[i],B=P[i+3],L=V.len(V.sub(B,A));if(L<st.brush.size)continue;
    const u=V.nrm(V.sub(B,A)),n=q=>Math.abs((q[0]-A[0])*u[1]-(q[1]-A[1])*u[0]);if(n(P[i+1])<.05&&n(P[i+2])<.05){const a=((Math.atan2(-u[1],u[0])/D2R)%180+180)%180;if(Math.min(a,180-a)>8&&Math.abs(a-90)>8)segA.push(a);}}}
  let sl=((st.brush.ang+90)%180+180)%180;if(segA.length){segA.sort((a,b)=>a-b);sl=segA[segA.length>>1];}
  /* a free-form logo has no real baseline: show one only when a row band clearly carries more ink than the rest */
  const rows=[...sm.slice(y0,y1+1)].sort((a,b)=>a-b),med=rows[rows.length>>1]||1,clear=v=>v>1.6*med;
  return st.guides={y0,y1,base:clear(sm[base])?base+.5:null,top:top>=0&&clear(sm[top])?top+.5:null,slant:sl};}
/* ---------- final correction: expand the strokes and set their edge on the original's edge, as the designer does in FontLab ----------
   Near the edge of the drawing (within the reach chosen) the original decides; further away the brush drawing stays as drawn.
   The result is traced into closed outlines: corners (the pen's cut ends) are kept sharp, the rest is fitted with as few curves as hold the edge */
function traceLoops(F,W,H){
  const W1=W+1,heads=new Int32Array(W1*(H+1)*2).fill(-1),E=[];const at=(x,y)=>(x>=0&&y>=0&&x<W&&y<H)?F[y*W+x]:0;
  const add=(x0,y0,x1,y1,dir)=>{const k=y0*W1+x0,id=E.length;E.push([x0,y0,x1,y1,dir,0]);if(heads[k*2]<0)heads[k*2]=id;else heads[k*2+1]=id;};
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){if(!F[y*W+x])continue;
    if(!at(x,y-1))add(x,y,x+1,y,0);if(!at(x+1,y))add(x+1,y,x+1,y+1,1);if(!at(x,y+1))add(x+1,y+1,x,y+1,2);if(!at(x-1,y))add(x,y+1,x,y,3);}
  const loops=[];
  for(let i=0;i<E.length;i++){if(E[i][5])continue;const L=[];let e=i;
    while(e>=0&&!E[e][5]){const c=E[e];c[5]=1;L.push([c[0],c[1]]);const k=c[3]*W1+c[2],a=heads[k*2],b=heads[k*2+1];
      let nx=-1;for(const pref of[(c[4]+1)%4,c[4],(c[4]+3)%4])for(const o of[a,b])if(nx<0&&o>=0&&!E[o][5]&&E[o][4]===pref)nx=o;e=nx;}
    if(L.length>=4)loops.push(L);}
  return loops;
}
function fitLoop(L,tol,sub){
  const n=L.length;let P=sub?L.map(p=>p.slice()):L.map((p,i)=>{const q=L[(i+1)%n];return[(p[0]+q[0])/2,(p[1]+q[1])/2];});const raw=P.map(p=>p.slice());
  for(let it=0;it<(sub?(KN.subs??0):2);it++)P=P.map((p,i)=>{const a=P[(i-1+n)%n],b=P[(i+1)%n];return[(a[0]+2*p[0]+b[0])/4,(a[1]+2*p[1]+b[1])/4];});
  if(n<12)return'M'+P.map(p=>p[0].toFixed(1)+' '+p[1].toFixed(1)).join('L')+'Z';
  const k=4,ang=P.map((p,i)=>{const a=P[(i-k+n)%n],b=P[(i+k)%n],u=V.nrm(V.sub(p,a)),v=V.nrm(V.sub(b,p));return Math.acos(Math.max(-1,Math.min(1,V.dot(u,v))));});
  const C=[];for(let i=0;i<n;i++){if(ang[i]<50*D2R)continue;let mx=true;for(let j=-k;j<=k;j++)if(j&&ang[(i+j+n)%n]>ang[i]+(j>0?0:1e-9)){mx=false;break;}if(mx)C.push(i);}
  for(const i of C)P[i]=raw[i];
  /* FontLab convention: a node at every horizontal and vertical extreme of a curve, its handles level or plumb */
  const isC=new Set(C),ext=new Map(),tg=i=>V.sub(P[(i+2)%n],P[(i-2+n)%n]);
  for(let i=0;i<n;i++){if(isC.has(i))continue;const a=tg(i),b=tg((i+1)%n);
    if(a[1]*b[1]<0&&Math.abs(a[0])>2*Math.abs(a[1]))ext.set((i+1)%n,'h');else if(a[0]*b[0]<0&&Math.abs(a[1])>2*Math.abs(a[0]))ext.set((i+1)%n,'v');}
  const near=i=>{for(let j=-6;j<=6;j++)if(isC.has((i+j+n)%n))return true;return false;};
  let starts=[...C];for(const[i]of ext)if(!near(i))starts.push(i);starts.sort((a,b)=>a-b);
  starts=starts.filter((v,j)=>!j||v-starts[j-1]>=6);if(starts.length>1&&starts[0]+n-starts[starts.length-1]<6&&!isC.has(starts[starts.length-1]))starts.pop();
  if(!starts.length)starts=[ang.indexOf(Math.max(...ang))];
  const f=v=>v.toFixed(2);let d='',cnt=0;
  starts.forEach((s0,j)=>{const s1=starts[(j+1)%starts.length];const seg=[];for(let i=s0;;i=(i+1)%n){seg.push(P[i]);if(i===s1&&seg.length>1)break;if(seg.length>n+1)break;}
    if(starts.length===1&&seg[seg.length-1]!==P[s0])seg.push(P[s0]);
    const b=seg.length<4?seg:fitCurve(seg,tol);if(!j)d+=`M${f(b[0][0])} ${f(b[0][1])}`;
    if(seg.length>=4){const lock=(q,h,e)=>{const t=ext.get(e);if(t==='h')b[h][1]=b[q][1];else if(t==='v')b[h][0]=b[q][0];};lock(0,1,s0);lock(b.length-1,b.length-2,s1);}
    if(seg.length<4){for(let q=1;q<b.length;q++){d+=`L${f(b[q][0])} ${f(b[q][1])}`;cnt++;}}
    else for(let q=1;q+2<b.length;q+=3){d+=`C${f(b[q][0])} ${f(b[q][1])} ${f(b[q+1][0])} ${f(b[q+1][1])} ${f(b[q+2][0])} ${f(b[q+2][1])}`;cnt++;}});
  return{d:d+'Z',cnt};
}
function fixShape(){
  const fo=HK.opt('fix')||{},r=fo.r??60,gap=fo.gap??false,q=fo.q??.5;if(st.fix&&st.fix.r===r&&st.fix.gap===gap&&st.fix.q===q)return st.fix;
  const W=st.W,H=st.H,O=st.mask,R=renderCov(1,1);
  const dmax=r/100*st.brush.size,dIn=edt(R,W,H),inv=new Uint8Array(W*H);for(let i=0;i<W*H;i++)inv[i]=1-R[i];const dOut=edt(inv,W,H);
  const F=new Uint8Array(W*H);for(let i=0;i<W*H;i++)F[i]=R[i]?(O[i]||dIn[i]>dmax?1:0):(O[i]&&(gap||dOut[i]<=dmax)?1:0);
  const cc=comps(F,W,H,1);for(let i=0;i<W*H;i++)if(F[i]&&cc.size[cc.lab[i]]<6)F[i]=0;
  /* printed Latin lines are not drawn with the brush: they come from the original as they are */
  const TM=st.textM;let TD=null;if(TM){for(let i=0;i<W*H;i++)if(TM[i])F[i]=1;TD=new Uint8Array(W*H);
    for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(TM[y*W+x])for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++){const X=x+k,Y=y+j;if(X>=0&&Y>=0&&X<W&&Y<H)TD[Y*W+X]=1;}}
  /* with the picture's grey levels: where the original decides, its own coverage, so the outline follows the edge finer than a pixel */
  /* finer than a pixel where the picture was enlarged (a small logo, ×1.8 or more): there the black-and-white copy cuts its soft edges into
     steps. Against a logo drawn at full size with a known brush and shrunk: 96.2 → 97.2% at 250 px wide, 97.2 → 97.5% at 500 px, with
     fewer nodes; on a picture used at its own size the pixel edges do as well (97.9 / 97.8%) */
  /* where the picture was enlarged both outlines are drawn and the one closer to the picture at twice the size is kept, so the finer
     tracing never makes a logo worse */
  const auto=KN.sub==null,sub=!!st.cov&&(auto?st.T>=1.8:!!KN.sub);
  const tr=s=>{let LP;if(s){const cv=st.cov,G=new Float32Array(W*H);for(let i=0;i<W*H;i++)G[i]=R[i]?(dIn[i]>dmax?1:cv[i]):(gap||dOut[i]<=dmax?cv[i]:0);if(TD)for(let i=0;i<W*H;i++)if(TD[i])G[i]=Math.max(G[i],cv[i]);LP=isoLoops(G,W,H);}else LP=traceLoops(F,W,H);
    let d='',nodes=0;for(const L of LP){const o=fitLoop(L,q,s);if(typeof o==='string'){d+=o;nodes+=L.length;}else{d+=o.d;nodes+=o.cnt;}}return{d,nodes,...fixMeasure(d,st.maskAll||O,W,H),sub:s};};
  let best=tr(sub);if(sub&&auto){const p=tr(false);if((p.iouF??0)>(best.iouF??0))best=p;}
  const {d}=best;
  return st.fix={r,gap,q,path:new Path2D(d),...best};
}
/* how near an outline is to the picture: against its black-and-white copy, against its grey levels, and at twice the size */
function fixMeasure(d,O,W,H){
  const c=mk(W,H),x=ctx2(c);x.fill(new Path2D(d),'evenodd');const px=x.getImageData(0,0,W,H).data;let I=0,U=0;
  for(let i=0;i<W*H;i++){const a=px[i*4+3]>127,b=O[i];if(a&&b)I++;if(a||b)U++;}
  /* against the picture's grey levels, not its black-and-white copy: the edge between pixels counts for what it covers */
  let iS=null;if(st.cov){let si=0,su=0;const cv=st.cov;for(let i=0;i<W*H;i++){const a=px[i*4+3]/255,b=cv[i];si+=Math.min(a,b);su+=Math.max(a,b);}iS=su?si/su:null;}
  /* at twice the size: the picture's coverage read between its pixels against the outline drawn at twice the size, so an edge that runs
     between two pixels is not counted as wrong (the black-and-white copy cuts every edge to whole pixels) */
  let iF=null;if(st.cov){const W2=2*W,H2=2*H,c2=mk(W2,H2),x2=ctx2(c2);x2.setTransform(2,0,0,2,0,0);x2.fill(new Path2D(d),'evenodd');const p2=x2.getImageData(0,0,W2,H2).data,cv=st.cov;let a=0,u=0;
    for(let y=0;y<H2;y++){const fy=Math.min(H-1.001,Math.max(0,(y+.5)/2-.5)),y0=fy|0,ty=fy-y0;for(let x=0;x<W2;x++){const fx=Math.min(W-1.001,Math.max(0,(x+.5)/2-.5)),x0=fx|0,tx=fx-x0,i=y0*W+x0;
      const g=(cv[i]*(1-tx)+cv[i+1]*tx)*(1-ty)+(cv[i+W]*(1-tx)+cv[i+W+1]*tx)*ty,A=p2[(y*W2+x)*4+3]>127,B=g>.5;if(A&&B)a++;if(A||B)u++;}}iF=u?a/u:null;}
  return{iou:U?I/U:0,iouS:iS,iouF:iF};
}
/* the corrected shape's match: at twice the size against the picture's own grey levels when they are known (closer to the logo as drawn) */
const fixV=f=>f.iouF??f.iou;

/* ---------- undo, editing ---------- */
const pack=s=>({pts:s.pts,pp:s.pp,...(s.ang!=null?{ang:s.ang}:{}),...(s.rnd!=null?{rnd:s.rnd}:{}),...(s.sz!=null?{sz:s.sz}:{}),...(s.ax&&s.ax.length?{ax:s.ax}:{}),...(s.src?{src:s.src}:{})}),unpack=s=>({pts:s.pts,pp:s.pp,ang:s.ang??null,rnd:s.rnd??null,sz:s.sz??null,ax:s.ax||[],v:0,...(s.src?{src:s.src}:{})});
/* a stroke the pressure kept thin (a fatha, a hairline) is, with a fixed nib, a stroke of its own smaller brush, as in Illustrator */
function pressToSize(on){for(const s of st.strokes){
  if(!on){const q=s.pp.slice().sort((a,b)=>a-b),m=q[q.length>>1];s._sz0=s.sz??null;if(Math.abs(m-1)>.15)s.sz=+((s.sz||1)*m).toFixed(3);}
  else if('_sz0' in s){s.sz=s._sz0;delete s._sz0;}}}
/* a designer switches between a few brushes, not one per stroke: strokes whose own nib is within a few degrees and a little roundness of another share one brush,
   and one that is that close to the main brush simply follows it */
function unifyBrushes(){const m=st.brush,Z=s=>s.sz??1,own=s=>s.ang!=null||s.rnd!=null||s.sz!=null,
    near=(a,r,z,b,q,y)=>Math.abs(((a-b+90)%180+180)%180-90)<=6&&Math.abs(Math.log(r/q))<=Math.log(1.25)&&Math.abs(Math.log(z/y))<=Math.log(1.25);
  for(const s of st.strokes.filter(own)){const a=s.ang??m.ang,r=s.rnd??m.round;if(near(a,r,Z(s),m.ang,m.round,1)){s.ang=null;s.rnd=null;s.sz=null;s.v++;}}
  const G=[];for(const s of st.strokes.filter(own)){const a=s.ang??m.ang,r=s.rnd??m.round,z=Z(s);let g=G.find(g=>near(a,r,z,g.a,g.r,g.z));if(!g){g={a,r,z,S:[]};G.push(g);}g.S.push(s);
    g.a=g.S.reduce((t,u)=>t+(u.ang??m.ang),0)/g.S.length;g.r=Math.exp(g.S.reduce((t,u)=>t+Math.log(u.rnd??m.round),0)/g.S.length);g.z=Math.exp(g.S.reduce((t,u)=>t+Math.log(Z(u)),0)/g.S.length);}
  for(const g of G)for(const s of g.S){s.ang=+g.a.toFixed(1);s.rnd=+g.r.toFixed(3);s.sz=Math.abs(Math.log(g.z))<.01?null:+g.z.toFixed(3);s.v++;}}
/* a designer draws a logo with one to three brushes (the Brushes panel), not one per stroke: per-stroke readings scatter around the true
   brushes and make a letter's strokes uneven. The strokes are grouped by brush (angle, roundness, size; long strokes weigh more), the main
   brush stays as read, and each further brush must earn its place: it is kept only if the drawing gets clearly closer to the logo */
function limitBrushes(){
  const m=st.brush,S=st.strokes;if(S.length<2)return 1;
  /* each line of the logo (a word, a tagline) gets its own one or two brushes, as the designer makes a brush per line */
  const B=st.bands&&st.bands.length?st.bands:[{y0:0,y1:st.H}];
  const it=S.map(s=>{const b=BR(s),g=sampleStroke(s,3),cy=g[g.length>>1].y;let bk=0,bd=1e9;B.forEach((o,k)=>{const d=cy<o.y0?o.y0-cy:cy>o.y1?cy-o.y1:0;if(d<bd){bd=d;bk=k;}});
    return{s,bk,a:b.ang,r:b.round,z:b.size,w:(g[g.length-1].s||1)*b.size};});
  const dist=(p,q)=>{const da=Math.abs(((p.a-q.a)%180+270)%180-90)/12,dr=Math.log(p.r/q.r)/Math.log(1.5),dz=Math.log(p.z/q.z)/Math.log(1.35);return da*da+dr*dr+dz*dz;};
  const center=G=>{let sx=0,sy=0,lr=0,lz=0,W=0;for(const x of G){const t=2*x.a*D2R;sx+=Math.cos(t)*x.w;sy+=Math.sin(t)*x.w;lr+=Math.log(x.r)*x.w;lz+=Math.log(x.z)*x.w;W+=x.w;}
    return{a:Math.atan2(sy,sx)/2/D2R,r:Math.exp(lr/W),z:Math.exp(lz/W)};};
  const M={a:m.ang,r:m.round,z:m.size,main:true},snapM=c=>dist(c,M)<1?M:c;
  const bw=B.map((_,k)=>it.filter(x=>x.bk===k).reduce((t,x)=>t+x.w,0)),mb=bw.indexOf(Math.max(...bw));
  /* strokes go to the nearest brush; a brush that is not the main one settles at the weighted centre of its strokes */
  const assign=(X,C0)=>{let C=C0.slice(),A=[];for(let r=0;r<8;r++){A=X.map(x=>{let k=0,bd=1e18;C.forEach((c,j)=>{const d=dist(x,c);if(d<bd){bd=d;k=j;}});return k;});
      C=C.map((c,j)=>{if(c.main||c.fixed)return c;const G=X.filter((_,i)=>A[i]===j);return G.length?snapM(center(G)):c;});}
    return{C,cs:X.map((x,i)=>C[A[i]])};};
  const put=(X,cs)=>X.forEach((x,i)=>{const c=cs[i],s=x.s;if(c.main){s.ang=null;s.rnd=null;s.sz=null;}else{s.ang=+c.a.toFixed(1);s.rnd=+c.r.toFixed(3);s.sz=+(c.z/m.size).toFixed(3);}s.v++;});
  const kt=.004,U=counts(.5)[1]||1;
  /* a further brush is judged by the strokes it changes, not by the whole logo: a fatha is small, yet the right brush matters as much to it */
  const share=X=>X.reduce((t,s)=>{const b=BR(s);return t+strokeLen(s)*b.size*Math.max(.15,b.round)*(st.brush.press?s.pp.reduce((a,v)=>a+v,0)/NP:1);},0)/4/U;
  const bands=B.map((_,k)=>({k,X:it.filter(x=>x.bk===k)})).filter(o=>o.X.length);
  for(const o of bands){const f=o.k===mb?M:{...snapM(center(o.X))};if(!f.main)f.fixed=false;o.C=[f];const g=assign(o.X,o.C);o.C=g.C;put(o.X,g.cs);}
  let base=iouHalf(),K=0;
  for(const o of bands){
    for(let k=2;k<=3;k++){const prev=o.X.map(x=>({ang:x.s.ang,rnd:x.s.rnd,sz:x.s.sz}));let best=null;
      /* every distinct stroke brush is tried as the seed of the new brush */
      const seen=new Set(),seeds=o.X.filter(x=>{const key=`${Math.round(x.a/3)}|${Math.round(Math.log(x.r)*8)}|${Math.round(Math.log(x.z)*10)}`;if(seen.has(key)||o.C.some(c=>dist(x,c)<1))return false;seen.add(key);return true;});
      for(const sd of seeds){const g=assign(o.X,[...o.C,{a:sd.a,r:sd.r,z:sd.z}]);put(o.X,g.cs);
        const moved=o.X.filter((x,i)=>x.s.ang!==prev[i].ang||x.s.rnd!==prev[i].rnd||x.s.sz!==prev[i].sz).map(x=>x.s);
        const v=iouHalf(),need=Math.min(kt,.25*share(moved));if(moved.length&&v>base+need&&(!best||v-need>best.sc))best={sc:v-need,v,C:g.C,cs:g.cs};
        o.X.forEach((x,i)=>{Object.assign(x.s,prev[i]);});}
      if(!best){o.X.forEach(x=>x.s.v++);break;}
      o.C=best.C;put(o.X,best.cs);base=best.v;}
    K+=new Set(o.X.map(x=>JSON.stringify([x.s.ang,x.s.rnd,x.s.sz]))).size;}
  return K;}
/* fewer brushes, as the designer uses, but never at the cost of the drawing: if one to three brushes per line draw the logo worse than the
   strokes' own readings, the strokes keep their own, with near-equal ones merged into one brush */
function guardBrushes(){const prev=st.strokes.map(s=>({ang:s.ang,rnd:s.rnd,sz:s.sz})),v0=iouHalf();limitBrushes();
  if(iouHalf()<v0-BTOL){st.strokes.forEach((s,i)=>{Object.assign(s,prev[i]);s.v++;});unifyBrushes();}}
/* the brushes the logo uses, as Illustrator would need them: the main one, then every stroke that was drawn with other settings */
function brushes(){const L=[];st.strokes.forEach((s,i)=>{const b=BR(s),k=`${b.ang.toFixed(1)}|${Math.round(b.round*100)}|${b.size.toFixed(1)}`;let e=L.find(o=>o.k===k);if(!e){e={k,b,ids:[]};L.push(e);}e.ids.push(i+1);});
  const m=st.brush,mk=`${m.ang.toFixed(1)}|${Math.round(m.round*100)}|${m.size.toFixed(1)}`;L.sort((u,v)=>(v.k===mk)-(u.k===mk));return L;}
/* what kind of stroke this is, from its path: a dot, an upright, a run along the line, a bowl, an arch, a loop; and which way the pen moves */
function strokeRole(s){
  const B=BR(s),g=sampleStroke(s,2),n=g.length,L=g[n-1].s,a=g[0],z=g[n-1],dx=z.x-a.x,dy=z.y-a.y;
  if(L<=1.6*st.brush.size)return L<.8*B.size?{k:'dot',t:'نقطة: دفعة قصيرة بالسن'}:{k:'dash',t:'شرطة أو حركة قصيرة'};
  const stp=Math.max(1,Math.round(B.size*.12));let T=0,prev=null;
  for(let i=stp;i<n;i+=stp){const t=Math.atan2(g[i].y-g[i-stp].y,g[i].x-g[i-stp].x);if(prev!=null){let d=t-prev;d=(d+3*Math.PI)%(2*Math.PI)-Math.PI;T+=d;}prev=t;}
  T=Math.abs(T)/D2R;let lo=-1e9,hi=1e9;for(const o of g){lo=Math.max(lo,o.y);hi=Math.min(hi,o.y);}
  const hv=Math.abs(dx)>=Math.abs(dy)?(dx<0?'من اليمين إلى اليسار':'من اليسار إلى اليمين'):(dy>0?'من الأعلى إلى الأسفل':'من الأسفل إلى الأعلى');
  if(Math.hypot(dx,dy)<.6*B.size&&L>3*B.size||T>300)return{k:'loop',t:`حلقة، ${hv}`};
  if(T<45){if(Math.abs(dy)>1.7*Math.abs(dx))return{k:'up',t:`قائمة ${hv}`};if(Math.abs(dx)>1.7*Math.abs(dy))return{k:'run',t:`مدّة ${hv}`};return{k:'slant',t:`ضربة مائلة ${hv}`};}
  if(lo>Math.max(a.y,z.y)+.3*B.size)return{k:'bowl',t:`كأس ${hv}`};
  if(hi<Math.min(a.y,z.y)-.3*B.size)return{k:'arch',t:`قوس ${hv}`};
  return{k:'curve',t:`منحنى ${hv}`};
}
/* bump whenever analysis changes: projects saved by an older engine are re-analysed on open, so nobody keeps looking at old results */
const ENGINE=18;
const proj=()=>({v:ENGINE,W:st.W,H:st.H,bw:st.bw,brush:st.brush,fit:st.fit,t:st.text||undefined,strokes:st.strokes.map(pack)});

/* ---------- pipeline ---------- */
/* the ways of drawing seen in the videos, each a brush type with the steps the designer follows:
   press  Illustrator calligraphic brush with Size: Pressure, drawn with a tablet: a flat nib, and each stroke swells and thins
   round  a rounder brush with pressure: crescents and teardrops («مغزل», «كالا», the iPad strokes)
   fixed  Illustrator calligraphic brush with everything Fixed («شاي», «هلا», «مكة», «صنعاء»): pasted into Illustrator it draws exactly this
   mono   a round pen of one width (the «جلمود» skeleton)
   auto reads the pen both ways, fits the strokes with pressure, then again with a fixed nib, and keeps whichever draws the logo closest */
const METHODS={press:{read:'pen',press:true,name:'قلم خطّي بالضغط'},round:{read:'press',press:true,name:'فرشاة أكثر استدارة بالضغط'},
  fixed:{read:'pen',press:false,name:'قلم خطّي ثابت بلا ضغط'},mono:{read:'pen',press:false,mono:true,name:'قلم دائري أحادي السمك'}};
const grab=()=>({strokes:st.strokes.map(cl),brush:{...st.brush},fit:st.fit&&{...st.fit},bands:st.bands,cells:st.cells,iou:st.iou,method:st.method});
const put=c=>{st.strokes=c.strokes.map(cl);st.brush={...c.brush};st.fit=c.fit&&{...c.fit};st.bands=c.bands;st.cells=c.cells;st.method=c.method;bump();};
/* a brush with pressure is called by its shape: a flat calligraphic nib, or a rounder one */
const pressKind=()=>st.brush.round>.45?'round':'press';
function chooseMethod(){
  const md=globalThis.__forceMode||(HK.opt('method')||'auto');st.methodIou=null;st.methodLog=null;st.snaps=null;
  if(METHODS[md]){const M=METHODS[md];st.mono=!!M.mono;analyze(M.read);
    /* the two pen readings do not always come out flat and round: the flat pen takes the flatter of the two, the rounder brush the rounder */
    if(md==='press'||md==='round'){const s1=grab();analyze(M.read==='pen'?'press':'pen');if(md==='press'?s1.fit.round<=st.fit.round:s1.fit.round>=st.fit.round)put(s1);}
    st.method=md;return md;}
  st.mono=false;analyze('pen');const a=iouHalf(),snap=grab();
  analyze('press');const b=iouHalf(),ra=snap.fit.round,rb=st.fit.round;st.snaps={pen:snap,round:grab()};/* a fixed nib is tried from both readings */
  const far=Math.abs(Math.log(rb/ra))>Math.log(PRATIO);
  if(a>=b-(far?PREF:0))put(snap);
  st.method=pressKind();st.methodIou={press:a,round:b,ra,rb};return 'auto';
}
const toFixed=()=>{st.brush.press=false;HK.press(false);pressToSize(false);for(const s of st.strokes)s.v++;bump();};
/* ---------- repeats: what the designer copies (Alt-drag) instead of drawing again ---------- */
/* «شاي» → «شات», the teeth of «مكة», a word's dots: the same ink again, shifted. Such strokes are made one stroke drawn once and copies of it
   moved into place, the stroke fitted to all its places at once; a group is kept only where the logo's match does not drop */
const shiftS=(s,d)=>{const t=cl(s);t.pts=t.pts.map(p=>[+(p[0]+d[0]).toFixed(2),+(p[1]+d[1]).toFixed(2)]);return t;};
/* is stroke b a copy of stroke a (the same stroke, the same brush, shifted)? the shift, or null */
function copyShift(a,b){if(a.pts.length!==b.pts.length||a.ang!=b.ang||a.rnd!=b.rnd||a.sz!=b.sz)return null;const d=[b.pts[0][0]-a.pts[0][0],b.pts[0][1]-a.pts[0][1]];
  if(Math.hypot(d[0],d[1])<1)return null;
  for(let i=0;i<a.pts.length;i++)if(Math.abs(b.pts[i][0]-a.pts[i][0]-d[0])>.02||Math.abs(b.pts[i][1]-a.pts[i][1]-d[1])>.02)return null;
  for(let i=0;i<a.pp.length;i++)if(Math.abs(a.pp[i]-b.pp[i])>.002)return null;return d;}
/* for each stroke, the earlier stroke it is a copy of (-1: drawn) */
function copyOf(){return st.strokes.map((s,i)=>copyIdx(i));}
function copyIdx(i){const S=st.strokes;for(let j=0;j<i;j++)if(copyShift(S[j],S[i]))return j;return-1;}
/* how well the ink under stroke a repeats at a shift: the logo's pixels there against the pixels shifted by t (1: the same) */
function inkMatch(e,tx,ty,step){const W=st.W,H=st.H,m=st.mask;let x1=0,u=0;
  for(let y=0;y<e.bh;y+=step)for(let x=0;x<e.bw;x+=step){if(e.bits[y*e.bw+x]<128)continue;const X=x+e.X,Y=y+e.Y,X2=X+tx,Y2=Y+ty;
    if(X2<0||Y2<0||X2>=W||Y2>=H){u++;x1++;continue;}const A=m[Y*W+X],C=m[Y2*W+X2];if(A||C)u++;if(A!==C)x1++;}return u?1-x1/u:0;}
function findRepeats(){const S=st.strokes,n=S.length,cv=S.map(s=>strokeCov(s,1,1));
  const cen=cv.map(e=>{let sx=0,sy=0,c=0;for(let y=0;y<e.bh;y++)for(let x=0;x<e.bw;x++)if(e.bits[y*e.bw+x]>127){sx+=x+e.X;sy+=y+e.Y;c++;}return[sx/(c||1),sy/(c||1),c];});
  const near=(u,v)=>Math.abs(u-v)<=.25*Math.max(u,v)+6,M=new Map();
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const a=cen[i],b=cen[j],ea=cv[i],eb=cv[j];
    if(!a[2]||!b[2]||Math.abs(Math.log(a[2]/b[2]))>.3||!near(ea.bw,eb.bw)||!near(ea.bh,eb.bh))continue;
    const t0=[Math.round(b[0]-a[0]),Math.round(b[1]-a[1])];let best=null;
    for(let dy=-4;dy<=4;dy+=2)for(let dx=-4;dx<=4;dx+=2){const v=inkMatch(ea,t0[0]+dx,t0[1]+dy,2);if(!best||v>best.v)best={v,tx:t0[0]+dx,ty:t0[1]+dy};}
    if(best.v<.9)continue;const c=best;best=null;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const v=inkMatch(ea,c.tx+dx,c.ty+dy,1);if(!best||v>best.v)best={v,tx:c.tx+dx,ty:c.ty+dy};}
    if(best.v<REP_INK||inkMatch(eb,-best.tx,-best.ty,1)<REP_INK)continue;
    /* the same ink, and the stroke drawn there the same way round (a copy keeps its direction) */
    const g=s=>{const P=s.pts;return[P[P.length-1][0]-P[0][0],P[P.length-1][1]-P[0][1]];},ga=g(S[i]),gb=g(S[j]);if(ga[0]*gb[0]+ga[1]*gb[1]<0)continue;
    M.set(i+','+j,[best.tx,best.ty]);M.set(j+','+i,[-best.tx,-best.ty]);}
  return M;}
const REP_INK=KN.rep??.97;
function iouNow(){const d=renderCov(1,1),m=st.mask;let I=0,U=0;for(let i=0;i<m.length;i++){const a=d[i],b=m[i];if(a&&b)I++;if(a||b)U++;}return U?I/U:0;}
/* the numbers a group may not lower: the drawing, and with pressure also the paths drawn with a fixed nib (Illustrator) */
function iouBoth(){const a=iouNow();if(!st.brush.press)return[a,a];st.brush.press=false;const b=iouNow();st.brush.press=true;return[a,b];}
async function copyRepeats(tick){
  const S=st.strokes,M=findRepeats(),used=new Set(),log=[];if(!M.size)return log;
  const nb=i=>{const o=[];for(let j=0;j<S.length;j++)if(j!==i&&M.has(i+','+j))o.push(j);return o;};
  /* each stroke's place nudged by up to a pixel to where the copy fits best */
  const nudge=k=>{const sc=scorer(k);let cur=sc(S[k]);for(const d of[1,.5,.25])for(let r=0;r<4;r++){let mv=false;for(const v of[[d,0],[-d,0],[0,d],[0,-d]]){const t=shiftS(S[k],v),x=sc(t);if(x>cur+1e-7){cur=x;S[k]=t;mv=true;}}if(!mv)break;}};
  for(;;){
    /* the largest group still free: a stroke and the strokes whose ink repeats it */
    let src=-1,mem=null;for(let i=0;i<S.length;i++){if(used.has(i))continue;const o=nb(i).filter(j=>!used.has(j));if(o.length&&(!mem||o.length>mem.length)){src=i;mem=o;}}
    if(src<0)break;const grp=[src,...mem];grp.forEach(i=>used.add(i));
    const keep=grp.map(i=>S[i]),base=iouBoth();
    /* which of the group to draw: each tried as the one copied to the others' places */
    let best=null;for(const c of grp){for(const m of grp)if(m!==c){const d=M.get(c+','+m)||(M.has(c+','+src)&&M.has(src+','+m)?[M.get(c+','+src)[0]+M.get(src+','+m)[0],M.get(c+','+src)[1]+M.get(src+','+m)[1]]:null);
        if(!d){S[m]=null;break;}S[m]=shiftS(keep[grp.indexOf(c)],d);}
      if(grp.some(i=>!S[i])){grp.forEach((i,q)=>S[i]=keep[q]);continue;}
      for(const m of grp)if(m!==c)nudge(m);const v=iouNow();if(!best||v>best.v)best={c,v,S:grp.map(i=>S[i])};grp.forEach((i,q)=>S[i]=keep[q]);await tick();}
    if(!best)continue;grp.forEach((i,q)=>S[i]=best.S[q]);
    /* the drawn stroke fitted to all its places at once: every trial is copied to each place and scored there */
    const c=best.c,others=grp.filter(i=>i!==c),sh=others.map(m=>[S[m].pts[0][0]-S[c].pts[0][0],S[m].pts[0][1]-S[c].pts[0][1]]);
    for(const pass of[1,2]){const sc=grp.map(i=>scorer(i)),[It,Ut]=sc[0].tot,r0=sc.map(f=>f.r0);
      const J0=t=>{let dI=0,dU=0;for(let q=0;q<grp.length;q++){const i=grp[q],tt=i===c?t:shiftS(t,sh[others.indexOf(i)]),r=sc[q].raw(tt);if(!r)return-1;dI+=r[0]-r0[q][0];dU+=r[1]-r0[q][1];}return(It+dI)/(Ut+dU);};
      await optStroke(c,pass,false,tick,J0);others.forEach((m,q)=>{S[m]=shiftS(S[c],sh[q]);});}
    for(const m of others)nudge(m);
    const now=iouBoth(),ok=now[0]>=base[0]&&now[1]>=base[1];
    log.push({grp:grp.map(i=>i+1),src:c+1,before:base,after:now,ok});
    if(!ok)grp.forEach((i,q)=>S[i]=keep[q]);else for(const i of grp)S[i].v++;
    await tick();}
  if(log.some(o=>o.ok))bump();return log;}
async function copyStep(){if(!(KN.copy!=null?KN.copy:(HK.opt('copyRep')??true))||!st.strokes.length)return;const tick=()=>new Promise(r=>setTimeout(r,0));
  const prev=HK.statusNow();st.busy=true;status('نسخ الأجزاء المتكررة كما يفعل المصمم بالسحب مع Alt…');await tick();let log=[];try{log=await copyRepeats(tick);}catch(e){console.error(e);}st.copyLog=log;st.busy=false;
  if(log.some(o=>o.ok)){HK.sync();measure();try{fixShape();HK.fixed();}catch(e){console.error(e);}HK.redraw();HK.save();}status(prev);}
function runAnalysis(gt){
  status('جارٍ استخراج الهيكل وقياس السُّمك…');HK.start();
  st.inRun=true;
  setTimeout(async()=>{try{const t0=performance.now(),md=chooseMethod(),M=METHODS[md];
      st.gt=gt||null;st.sel=-1;st.brush.press=true;bump();HK.sync();measure();HK.redraw();HK.method();
      status(`استُخرجت ${st.strokes.length} ضربة في ${Math.round(performance.now()-t0)} ms. جارٍ تحسين الدقة…`);
      st.tight=!!M&&!M.press;if(M&&M.press){const c0=await refine(3);if(!c0)await copyStep();st.inRun=false;HK.textDone();HK.method();return;}
      if(M&&KN.direct){toFixed();st.method=st.mono?'mono':'fixed';const cx0=await refine(3);st.tight=false;st.inRun=false;HK.method();HK.done(t0,cx0);return;}
      /* the paths are first fitted with pressure, which settles where each stroke is thin or thick */
      if(M&&KN.p1)st.passes=KN.p1;let cx=await refine(KN.r1||3,md==='auto'?'جارٍ تجربة الطرق على شعارك…':'المرحلة الثانية: الضربات نفسها بسنّ ثابت بلا ضغط…');
      st.passes=0;if(cx===undefined&&st.busy){st.inRun=false;return;}
      const cand=[];let tryFixed=!M||!M.press;
      if(md==='auto'&&!cx){st.method=pressKind();const A=grab();cand.push(A);
        /* a fixed nib (Illustrator as is) is tried only where the strokes drawn without their pressure already come near: elsewhere it cannot win */
        tryFixed=A.iou-(st.iouIll??0)<FIXGAP;
        /* from each reading, refitted with the brush kept close to it (a fixed nib draws best there), with pressure and then without */
        const same=(u,v)=>Math.abs(u.fit.ang-v.fit.ang)<.5&&Math.abs(Math.log(u.fit.round/v.fit.round))<.02;
        if(tryFixed)for(const r of['pen','round']){if(r==='round'&&same(st.snaps.pen,st.snaps.round))continue;put(st.snaps[r]);st.brush.press=true;st.tight=true;st.method='press';
          cx=await refine(3,'جارٍ تجربة السنّ الثابت…');if(cx)break;st.method=pressKind();cand.push(grab());
          toFixed();st.method='fixed';cx=await refine(2,'مقارنة الطرق…');if(cx)break;cand.push(grab());}
        tryFixed=false;}
      if(!cx&&tryFixed){/* then with a fixed nib: each stroke's median pressure becomes its own size, and the paths are fitted again */
        toFixed();st.method=st.mono?'mono':'fixed';cx=await refine(2,'مقارنة الطرق…');}
      st.snaps=null;st.tight=false;
      if(cand.length){const P=cand.filter(c=>c.brush.press),Fx=cand.filter(c=>!c.brush.press),hi=L=>L.reduce((u,v)=>v.iou>u.iou?v:u),b0=hi(cand),f0=Fx.length?hi(Fx):null,best=f0&&f0.iou>=b0.iou-FIXPREF?f0:b0;
        st.methodLog={press:Math.max(...P.map(c=>c.iou)),fixed:Fx.length?Math.max(...Fx.map(c=>c.iou)):null};
        if(best!==cand[cand.length-1]||cx){put(best);HK.sync();measure();try{fixShape();HK.fixed();}catch(e){}HK.redraw();HK.save();}}
      if(!cx)await copyStep();st.inRun=false;HK.method();HK.done(t0,cx);}
    catch(err){st.inRun=false;console.error(err);status('تعذّر التحليل: '+err.message);}},30);
}
return{hooks:HK,D2R,NP,mk,ctx2,st,V,bq,bq1,bq2,segs,chord,genBez,maxErr,reparam,fitCubic,fitCurve,nib,sup,wModel,profAt,sampleStroke,strokeD,spineD,binarize,comps,keepLogo,prep,latinLines,coverage,isoLoops,setMask,edt,thin,buildGraph,endDir,chainUp,trim,smooth,resample,toPoly,splitCusps,bil,occ,march,widthSamples,nibBins,nibEval,fitBins,fitNib,fitNibW,extendEnd,binPP,fillNaN,makeStroke,fitMarks,letterCells,AR,HARAKA,ABOVE,handNote,FORMW,formW,parseText,readLetters,strokeLetter,textOrder,applyText,letterBank,glyph,composeWord,order,analyze,BR,strokePath,cl,evC,rgC,rasterFixed,EXA,covCache,hF,hI,cvS,strokeCov,renderCov,renderMask,counts,iouHalf,measure,scorer,rotAbout,strokeLen,renode,mergeAt,dfC,strokeDiff,simplify,straighten,smoothJoints,steadyStroke,snapAngles,bend,ripple,LAM,MU,KN,LEASH_P,LEASH_F,BTOL,FIXGAP,PREF,PRATIO,FIXPREF,optStroke,refine,BV,bump,cacheM,geo,guides,traceLoops,fitLoop,fixShape,fixMeasure,fixV,pack,unpack,pressToSize,unifyBrushes,limitBrushes,guardBrushes,brushes,strokeRole,ENGINE,proj,METHODS,grab,put,pressKind,chooseMethod,toFixed,shiftS,copyShift,copyOf,copyIdx,inkMatch,findRepeats,REP_INK,iouNow,iouBoth,copyRepeats,copyStep,runAnalysis};
})();
