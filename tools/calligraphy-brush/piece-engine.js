/* The piece engine: writes a new word from the logo's own pieces, as a designer does in Illustrator (two screen recordings of two
   logos rebuilt into a new word, one with a lowered style, one with its frame level with the short letters). It stands apart from engine.js (the pen engine): from it it takes only the
   reading of the logo (its ink, which ink belongs to which letter, the letters in text order), handed over as plain data.

   The designer's steps, each done here without a hand:
   1 the logo first, whole (its Arabic and its Latin line): its pieces found and named — the alef, a stem with a foot, a tooth, a
     loop, the whole loop letter, the ك's frame, the ر, a dot, and the Latin letters
   2 guide lines from the logo: ASC (the alef's top), XH (the short letters' top), MID (the top of the ك's frame), the bar (its top
     and bottom), DESC (below the bar as far as the alef rises over the short letters). DROP = MID - XH: how far a full-height piece is
     lowered so its foot becomes a tail below the line; 0 when the frame stands with the short letters
   3 the reference font written at the logo's own size: it gives what the logo lacks, redrawn with the logo's pen (a rectangular nib
     fitted on the logo's loop: thick where the logo is thick, a hairline where it is a hairline)
   4 each letter from the right by the recipes of the two recordings: copy, flip, lower, cut with a rectangle, shorten a straight
     part; never scale a piece of the logo
   5 one bar at the logo's thickness under the letters; dots are the logo's own
   6 copies that change one letter, to choose from

   Measured against the designer's own new word on the two recorded logos: word overlap 59% and 57%, letters 82% and 75% (the pen
   engine's new word: 33% and 24%). */
'use strict';
const PIECES=(()=>{
const NONJOIN=new Set('اأإآٱدذرزوؤة'),ALEFS='اأإآٱ',LOOPS='فقوةمهصضطظ',TEETH='بتثنيئ';
const DOTS={'ب':[1,'b'],'ت':[2,'a'],'ث':[3,'a'],'ن':[1,'a'],'ي':[2,'b'],'ج':[1,'b'],'خ':[1,'a'],'ز':[1,'a'],'ف':[1,'a'],'ق':[2,'a'],'ش':[3,'a'],
  'غ':[1,'a'],'ذ':[1,'a'],'ة':[2,'a'],'ض':[1,'a'],'ظ':[1,'a']};
/* where each part came from, as the designer coloured the pieces: the logo's own letter, a loop or frame, the ر, an alef/stem/tooth,
   a dot, the bar, borrowed from the reference font, borrowed from the Latin line */
const TAG={logo:3,loop:4,frame:4,ra:5,alef:6,tooth:6,dot:2,bar:9,ref:10,latin:11};
const ZW='‍',joined=(ch,form)=>(form==='fin'||form==='med'?ZW:'')+ch+(form==='ini'||form==='med'?ZW:'');

/* ---------- numbers as the prototype counted them ---------- */
const trunc=Math.trunc;
function pround(x){const f=Math.floor(x),d=x-f;if(d>.5)return f+1;if(d<.5)return f;return f%2===0?f:f+1;}   // half to even
function median(v){if(!v.length)return NaN;const a=Float64Array.from(v).sort(),n=a.length;return n%2?a[(n-1)/2]:(a[n/2-1]+a[n/2])/2;}
function runs(v){const o=[];let a=-1;for(let i=0;i<=v.length;i++){const on=i<v.length&&v[i];if(on&&a<0)a=i;else if(!on&&a>=0){o.push([a,i-1]);a=-1;}}return o;}

/* ---------- bitmaps and pieces ---------- */
const bm=(w,h)=>({w,h,a:new Uint8Array(w*h)});
const bcopy=m=>({w:m.w,h:m.h,a:m.a.slice()});
const any=m=>{for(let i=0;i<m.a.length;i++)if(m.a[i])return true;return false;};
const count=m=>{let c=0;for(let i=0;i<m.a.length;i++)c+=m.a[i];return c;};
/* a piece: a bitmap cropped to its ink, its top-left at (x0, y0) */
function P(m,x0=0,y0=0){let xa=m.w,xb=-1,ya=m.h,yb=-1;const{w,h,a}=m;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(a[y*w+x]){if(x<xa)xa=x;if(x>xb)xb=x;if(y<ya)ya=y;if(y>yb)yb=y;}
  if(yb<0)return{m:bm(1,1),x0,y0};
  const o=bm(xb-xa+1,yb-ya+1);for(let y=ya;y<=yb;y++)o.a.set(a.subarray(y*w+xa,y*w+xb+1),(y-ya)*o.w);
  return{m:o,x0:x0+xa,y0:y0+ya};}
const pw=p=>p.m.w,ph=p=>p.m.h,pbot=p=>p.y0+p.m.h-1;
function flipx(p){const{w,h,a}=p.m,o=bm(w,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)o.a[y*w+x]=a[y*w+w-1-x];return{m:o,x0:p.x0,y0:p.y0};}
function flipy(p){const{w,h,a}=p.m,o=bm(w,h);for(let y=0;y<h;y++)o.a.set(a.subarray((h-1-y)*w,(h-y)*w),y*w);return{m:o,x0:p.x0,y0:p.y0};}
const down=(p,d)=>({m:p.m,x0:p.x0,y0:p.y0+pround(d)});
const atTop=(p,y)=>({m:p.m,x0:p.x0,y0:pround(y)});
const atBot=(p,y)=>({m:p.m,x0:p.x0,y0:pround(y)-p.m.h+1});
function keepRows(p,ya,yb){const m=bcopy(p.m);for(let y=0;y<m.h;y++){const r=p.y0+y;if(r<ya||r>yb)m.a.fill(0,y*m.w,(y+1)*m.w);}return any(m)?P(m,p.x0,p.y0):null;}
function keepCols(p,xa,xb){const m=bcopy(p.m);for(let y=0;y<m.h;y++)for(let x=0;x<m.w;x++){const c=p.x0+x;if(c<xa||c>xb)m.a[y*m.w+x]=0;}return any(m)?P(m,p.x0,p.y0):null;}
const rowAny=(m,y)=>{for(let x=0;x<m.w;x++)if(m.a[y*m.w+x])return true;return false;};
const colsAny=(m,y0,y1)=>{const o=new Uint8Array(m.w);for(let y=Math.max(0,y0);y<Math.min(m.h,y1);y++)for(let x=0;x<m.w;x++)if(m.a[y*m.w+x])o[x]=1;return o;};
const rowsAny=(m,x0,x1)=>{const o=new Uint8Array(m.h);for(let y=0;y<m.h;y++)for(let x=Math.max(0,x0);x<Math.min(m.w,x1);x++)if(m.a[y*m.w+x]){o[y]=1;break;}return o;};
const topRow=m=>{for(let y=0;y<m.h;y++)if(rowAny(m,y))return y;return -1;};
const nz=v=>{const o=[];for(let i=0;i<v.length;i++)if(v[i])o.push(i);return o;};

/* the longest run of rows whose ink starts and ends where the row before it does: a stem's straight part */
function straight(m){const L=[];for(let y=0;y<m.h;y++){let f=-1,l=-1;for(let x=0;x<m.w;x++)if(m.a[y*m.w+x]){if(f<0)f=x;l=x;}L.push(f<0?null:[f,l]);}
  let best=[0,0],cur=null;
  for(let y=1;y<L.length;y++){if(L[y]&&L[y-1]&&Math.abs(L[y][0]-L[y-1][0])<=1&&Math.abs(L[y][1]-L[y-1][1])<=1){if(cur===null)cur=y-1;if(y-cur>best[1]-best[0])best=[cur,y];}else cur=null;}
  return best;}
/* d rows taken out from row ya down: the rows above come down by d, the rows below stay (a rectangle cut, the points moved) */
function cutRows(p,ya,d){const a=ya-p.y0,h=p.m.h,w=p.m.w;if(a>=h)return P(p.m,p.x0,p.y0+d);if(a+d<=0)return p;
  const keep=[];for(let y=0;y<h;y++)if(!(y>=Math.max(0,a)&&y<Math.min(h,a+d)))keep.push(y);
  const o=bm(w,keep.length);keep.forEach((y,i)=>o.a.set(p.m.a.subarray(y*w,(y+1)*w),i*w));
  return P(o,p.x0,a>0?p.y0+d:p.y0+a+d);}
/* a piece shortened in its straight part so its top comes down to `top`, its foot staying: never scaled */
function fitTop(p,top,also=[]){let d=trunc(pround(top-p.y0));if(d<=0)return[p,...also];const[a,b]=straight(p.m);d=Math.min(d,Math.max(0,b-a-2));
  if(d<=0)return[p,...also];return[p,...also].map(q=>cutRows(q,p.y0+a+1,d));}

/* ---------- image operations ---------- */
/* connected parts: 8 neighbours (ink) or 4 (the white inside a letter) */
function label(m,eight=true){const{w,h,a}=m,lab=new Int32Array(w*h),sz=[0],st=[];let n=0;
  for(let i=0;i<w*h;i++){if(!a[i]||lab[i])continue;n++;let c=0;lab[i]=n;st.push(i);
    while(st.length){const j=st.pop();c++;const x=j%w,y=(j-x)/w;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy||!eight&&dx&&dy)continue;const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;const k=Y*w+X;if(a[k]&&!lab[k]){lab[k]=n;st.push(k);}}}
    sz.push(c);}
  return{lab,n,sz};}
const pick=(m,L,keep)=>{const o=bm(m.w,m.h);for(let i=0;i<o.a.length;i++)o.a[i]=L.lab[i]&&keep(L.lab[i])?1:0;return o;};
const biggest=(m,eight=true)=>{const L=label(m,eight);if(!L.n)return bm(m.w,m.h);let k=1;for(let i=2;i<=L.n;i++)if(L.sz[i]>L.sz[k])k=i;return pick(m,L,v=>v===k);};
/* the white a letter closes (its counters): white that cannot reach the border going up, down, left or right */
function holes(m){const{w,h,a}=m,out=new Uint8Array(w*h),st=[];
  const push=i=>{if(!a[i]&&!out[i]){out[i]=1;st.push(i);}};
  for(let x=0;x<w;x++){push(x);push((h-1)*w+x);}for(let y=0;y<h;y++){push(y*w);push(y*w+w-1);}
  while(st.length){const j=st.pop(),x=j%w,y=(j-x)/w;if(x>0)push(j-1);if(x<w-1)push(j+1);if(y>0)push(j-w);if(y<h-1)push(j+w);}
  const o=bm(w,h);for(let i=0;i<w*h;i++)o.a[i]=!a[i]&&!out[i]?1:0;return o;}
/* the distance of every pixel to the nearest ink of m (exact, Felzenszwalb and Huttenlocher) */
function edt(m){const{w,h,a}=m,INF=1e20,f=new Float64Array(Math.max(w,h)),d=new Float64Array(Math.max(w,h)),v=new Int32Array(Math.max(w,h)),z=new Float64Array(Math.max(w,h)+1),g=new Float64Array(w*h);
  const pass=n=>{let k=0;v[0]=0;z[0]=-INF;z[1]=INF;for(let q=1;q<n;q++){let s;do{const r=v[k];s=((f[q]+q*q)-(f[r]+r*r))/(2*q-2*r);if(s<=z[k])k--;else break;}while(k>=0);k++;v[k]=q;z[k]=s;z[k+1]=INF;}
    k=0;for(let q=0;q<n;q++){while(z[k+1]<q)k++;const r=v[k];d[q]=(q-r)*(q-r)+f[r];}};
  for(let x=0;x<w;x++){for(let y=0;y<h;y++)f[y]=a[y*w+x]?0:INF;pass(h);for(let y=0;y<h;y++)g[y*w+x]=d[y];}
  for(let y=0;y<h;y++){for(let x=0;x<w;x++)f[x]=g[y*w+x];pass(w);for(let x=0;x<w;x++)g[y*w+x]=Math.sqrt(d[x]);}
  return g;}
/* the centre line of a shape, one pixel wide: Zhang and Suen's thinning with the removal table of scikit-image (it keeps a
   stroke's ends where the textbook rule eats them back), so a borrowed part keeps its full length */
const SKL='0001001300311013000000002020303300000000300000000000000020003022000000000000000000000000000000002000000020002000300000003000302000310013000000010000000000000001310000000000000020000000000000002313001300000001000000000000000023010001000000003301000022002000';
function skeleton(m){const w=m.w+2,h=m.h+2,a=new Uint8Array(w*h);for(let y=0;y<m.h;y++)a.set(m.a.subarray(y*m.w,(y+1)*m.w),(y+1)*w+1);
  const c=a.slice();let ch=true;
  while(ch){ch=false;for(let pass=0;pass<2;pass++){
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;if(!a[i])continue;
      const n=+SKL[a[i-w-1]+2*a[i-w]+4*a[i-w+1]+8*a[i+1]+16*a[i+w+1]+32*a[i+w]+64*a[i+w-1]+128*a[i-1]];
      if(n===3||n===1&&pass===0||n===2&&pass===1){c[i]=0;ch=true;}}
    a.set(c);}}
  const o=bm(m.w,m.h);for(let y=0;y<m.h;y++)o.a.set(a.subarray((y+1)*w+1,(y+1)*w+1+m.w),y*m.w);return o;}
function pad(m,n){const o=bm(m.w+2*n,m.h+2*n);for(let y=0;y<m.h;y++)o.a.set(m.a.subarray(y*m.w,(y+1)*m.w),(y+n)*o.w+n);return o;}
/* a centre line swept with a w x h rectangular nib */
function sweep(sk,w,h){w=Math.max(1,trunc(pround(w)));h=Math.max(1,trunc(pround(h)));const o=bm(sk.w,sk.h),cy=h>>1,cx=w>>1;
  for(let y=0;y<sk.h;y++)for(let x=0;x<sk.w;x++)if(sk.a[y*sk.w+x])
    for(let dy=0;dy<h;dy++){const Y=y-cy+dy;if(Y<0||Y>=sk.h)continue;const r=Y*sk.w;for(let dx=0;dx<w;dx++){const X=x-cx+dx;if(X>=0&&X<sk.w)o.a[r+X]=1;}}
  return o;}
/* a shape redrawn with the logo's pen: its centre line swept with the nib */
function pen(m,w,h,sk){const n=trunc(Math.max(w,h))+2;return{d:sweep(sk||skeleton(pad(m,n)),w,h),pad:n};}
/* resampled to w2 x h2 (Lanczos, as the prototype), then cut at `thr` of 255 */
function resize(m,w2,h2,thr=127){const lz=x=>{x=Math.abs(x);if(x<1e-9)return 1;if(x>=3)return 0;const px=Math.PI*x;return 3*Math.sin(px)*Math.sin(px/3)/(px*px);};
  const pass=(src,sw,sh,n,horiz)=>{const len=horiz?sw:sh,sc=len/n,fs=Math.max(1,sc),sup=3*fs,out=new Float64Array(horiz?n*sh:sw*n);
    for(let i=0;i<n;i++){const c=(i+.5)*sc,lo=Math.max(0,Math.floor(c-sup)),hi=Math.min(len,Math.ceil(c+sup)),W=[];let tot=0;
      for(let j=lo;j<hi;j++){const v=lz((j+.5-c)/fs);W.push(v);tot+=v;}
      if(horiz){for(let y=0;y<sh;y++){let s=0;for(let j=lo;j<hi;j++)s+=src[y*sw+j]*W[j-lo];out[y*n+i]=s/tot;}}
      else{for(let x=0;x<sw;x++){let s=0;for(let j=lo;j<hi;j++)s+=src[j*sw+x]*W[j-lo];out[i*sw+x]=s/tot;}}}
    return out;};
  const src=new Float64Array(m.w*m.h);for(let i=0;i<src.length;i++)src[i]=m.a[i]?255:0;
  const H1=pass(src,m.w,m.h,w2,true),V=pass(H1,w2,m.h,h2,false),o=bm(w2,h2);
  for(let i=0;i<o.a.length;i++){const v=Math.max(0,Math.min(255,Math.round(V[i])));o.a[i]=v>thr?1:0;}return o;}
const iou=(A,B)=>{let i=0,u=0;for(let k=0;k<A.a.length;k++){const x=A.a[k],y=B.a[k];i+=x&y;u+=x|y;}return u?i/u:0;};

/* ---------- the word's letters and their forms ---------- */
function forms(word){const ch=[...word].filter(c=>c.trim());return ch.map((c,i)=>{const jp=i>0&&!NONJOIN.has(ch[i-1]),jn=i+1<ch.length&&!NONJOIN.has(c);
  return{ch:c,form:jp&&jn?'med':jn?'ini':jp?'fin':'iso',jp,jn};});}

/* ---------- the logo ---------- */
/* R, the reading: {W,H,mask:Uint8Array,lab:Int32Array (the component of each ink pixel), size (the pen's size),
   letters:[{ch,form,comps,got,cxl,cxr,yb,line,word}]}. fonts: [{id,fam}] the reference fonts loaded in the page */
function Logo(R,fonts,o={}){const s={R,W:R.W,H:R.H,L:R.letters,nib:R.size,fonts:fonts||[],o};
  s.mask={w:R.W,h:R.H,a:Uint8Array.from(R.mask,v=>v?1:0)};
  const used=new Set();for(const l of s.L)for(const c of[...l.comps,...(l.got||[])])used.add(c);
  const inSet=(set)=>{const m=bm(s.W,s.H);for(let i=0;i<m.a.length;i++)m.a[i]=s.mask.a[i]&&set.has(R.lab[i])?1:0;return m;};
  s.body=i=>{const l=s.L[i],m=inSet(new Set(l.comps));for(let y=0;y<s.H;y++)for(let x=0;x<s.W;x++)if(!(x>l.cxl&&x<=l.cxr))m.a[y*s.W+x]=0;return m;};
  s.marks=i=>{const l=s.L[i];return l.got&&l.got.length?inSet(new Set(l.got)):bm(s.W,s.H);};
  s.B=s.L.map((_,i)=>s.body(i));s.ar=inSet(used);                        // the Arabic line, without the Latin line above it
  s.first=(chars,fm)=>{for(let i=0;i<s.L.length;i++){const l=s.L[i];if(chars.includes(l.ch)&&(!fm||fm.includes(l.form))&&any(s.B[i]))return i;}return null;};
  guides(s);pieces(s);spacing(s);fitPen(s);return s;}

function guides(s){const{W,H}=s,K0=s.nib;
  s.yb=trunc(pround(median(s.L.map(l=>l.yb))));const tops=[],bots=[];
  for(let x=0;x<W;x++){if(!s.ar.a[s.yb*W+x])continue;let a=s.yb,b=s.yb;while(a>0&&s.ar.a[(a-1)*W+x])a--;while(b<H-1&&s.ar.a[(b+1)*W+x])b++;
    if(b-a+1<2.5*K0){tops.push(a);bots.push(b);}}
  if(tops.length){s.Bt=trunc(median(tops));s.Bb=trunc(median(bots));}else{s.Bb=s.yb;s.Bt=s.yb-Math.max(1,trunc(pround(.5*K0)))+1;}   // no bar seen: a thin one on the line
  s.T=s.Bb-s.Bt+1;
  let i=s.first(ALEFS+'ل');const w=[];
  if(i!==null){const b=s.B[i];for(let y=topRow(b)+2;y<s.Bt-2;y++){const r=runs(b.a.subarray(y*W,(y+1)*W));if(r.length===1)w.push(r[0][1]-r[0][0]+1);}}
  s.S=w.length?median(w):s.nib;s.K=Math.max(s.T,s.S);
  const low=[];s.L.forEach((l,j)=>{if(!(ALEFS+'لكکطظرزدذ').includes(l.ch)&&any(s.B[j]))low.push(topRow(s.B[j]));});
  const k=s.first('كک');s.MID=null;
  if(k!==null){const b=s.B[k],xs=nz(colsAny(b,0,b.h)),xm=xs[xs.length-1];s.MID=topRow(P(cropCols(b,xm-trunc(1.2*s.S),xm+1)).m)+P(cropCols(b,xm-trunc(1.2*s.S),xm+1)).y0;}
  s.XH=low.length?trunc(median(low)):(s.MID!==null?s.MID:s.Bt-3*s.K);
  if(s.MID===null||s.MID<s.XH)s.MID=s.XH;
  i=s.first(ALEFS+'ل');s.ASC=i!==null?topRow(s.B[i]):s.XH-3*s.K;
  s.DROP=s.o.drop!=null?s.o.drop:s.MID-s.XH;if(s.DROP<s.K)s.DROP=0;        // the frame stands with the short letters: nothing lowered
  s.DESC=s.Bb+(s.XH-s.ASC);}
const cropCols=(m,x0,x1)=>{const o=bm(m.w,m.h);for(let y=0;y<m.h;y++)for(let x=Math.max(0,x0);x<Math.min(m.w,x1);x++)o.a[y*m.w+x]=m.a[y*m.w+x];return o;};

/* upright stems in a letter: [c0, c1, the stem with its own foot or head, the side of its foot] — cut flush where a bowl joins */
function stems(s,i){const b=s.B[i],W=s.W,xb=s.Bb-s.XH,out=[],col=new Float64Array(W);
  for(let x=0;x<W;x++){let best=0,run=0;for(let y=Math.max(0,s.XH-2);y<=s.Bb;y++){if(b.a[y*W+x]){run++;if(run>best)best=run;}else run=0;}col[x]=best;}
  for(const[c0,c1]of runs(Array.from(col,v=>v>=.55*xb))){if(!(.5*s.S<=c1-c0+1&&c1-c0+1<=1.7*s.S))continue;
    const m0=s.XH+trunc(.3*xb),m1=s.Bb-trunc(.8*s.S),b0=s.Bb-trunc(.6*s.S),b1=s.Bb+1,ext={};
    const has=(x,y0,y1)=>{for(let y=Math.max(0,y0);y<y1;y++)if(b.a[y*W+x])return true;return false;};
    for(const[side,from,to,stp]of[['l',c0-1,Math.max(0,c0-trunc(1.3*s.S))-1,-1],['r',c1+1,Math.min(W,c1+trunc(1.3*s.S)+1),1]]){let n=0;
      for(let x=from;stp<0?x>to:x<to;x+=stp){if(has(x,b0,b1)&&!has(x,m0,m1))n++;else break;}ext[side]=n;}
    const m=bcopy(b);for(let y=0;y<b.h;y++)for(let x=0;x<W;x++)if(x<Math.max(0,c0-ext.l)||x>c1+ext.r)m.a[y*W+x]=0;
    const L=label(m),cm=(c0+c1)>>1,ys=[];for(let y=0;y<b.h;y++)if(m.a[y*W+cm])ys.push(y);
    const k=ys.length?L.lab[ys[ys.length>>1]*W+cm]:0;if(!k)continue;
    const p=P(pick(m,L,v=>v===k));
    const side=ext.r>.5*s.S&&ext.l<.25*s.S?'r':ext.l>.5*s.S&&ext.r<.25*s.S?'l':'';out.push([c0,c1,p,side]);}
  return out;}

function pieces(s){const Pc={},src={},W=s.W,H=s.H;s.src=src;
  let i=s.first(ALEFS+'ل');
  if(i!==null){                                       // the alef: its stem with head and foot, nothing of its neighbours
    let b=bcopy(s.B[i]);const h=s.Bb-topRow(b),cols=[];for(let x=0;x<W;x++){let c=0;for(let y=0;y<H;y++)c+=b.a[y*W+x];if(c>=.6*h)cols.push(x);}
    if(cols.length){const c0=cols[0],c1=cols[cols.length-1],e=trunc(pround(.7*(c1-c0+1)));
      for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(x<Math.max(0,c0-e)||x>c1+e)b.a[y*W+x]=0;
      b=biggest(b);for(let y=s.Bb+1;y<H;y++)b.a.fill(0,y*W,(y+1)*W);}
    let a=P(b);src.alef=s.L[i].ch;
    const mid=a.m.a.subarray((a.m.h>>1)*a.m.w,((a.m.h>>1)+1)*a.m.w),xs=nz(mid),c0=xs[0],c1=xs[xs.length-1],foot=trunc(1.3*s.S);
    const m=bcopy(a.m),wd=[];
    for(let y=0;y<a.m.h;y++){const r=runs(m.a.subarray(y*m.w,(y+1)*m.w)).filter(q=>q[0]<=((c0+c1)>>1)&&((c0+c1)>>1)<=q[1]);wd.push(r.length?r[0][1]-r[0][0]+1:0);}
    const wm=median(wd.filter(v=>v>0)),wide=wd.map(v=>v>1.3*wm);
    for(const[ya,yb]of runs(wide))                    // a neighbour's stub across the stem (a ك's hairline touching the alef):
      if(ya>0&&yb<a.m.h-1&&yb-ya+1<=.5*s.S&&!wide[ya-1]&&!wide[yb+1])   // thin, with the stem above and below it
        for(let y=ya;y<=yb;y++)for(let x=0;x<m.w;x++)if(x<Math.max(0,c0-trunc(.15*s.S))||x>=c1+trunc(.15*s.S)+1)m.a[y*m.w+x]=0;
    a=P(m,a.x0,a.y0);
    const fb=colsAny(a.m,a.m.h-Math.max(2,trunc(.5*s.S)),a.m.h),fx=nz(fb),rExt=fx[fx.length-1]-c1,lExt=c0-fx[0];
    s.alefFoot=rExt>.5*s.S&&lExt<.25*s.S?'r':lExt>.5*s.S&&rExt<.25*s.S?'l':'';   // a foot that joins goes one way; a serif both ways
    const m2=bcopy(a.m);
    if(s.alefFoot)for(let y=Math.max(0,a.m.h-foot);y<a.m.h;y++)for(let x=0;x<m2.w;x++)if(x<Math.max(0,c0-1)||x>=c1+2)m2.a[y*m2.w+x]=0;
    Pc.alef=a;Pc.alefNF=P(m2,a.x0,a.y0);
    if(s.DROP){Pc.alef=fitTop(a,s.XH)[0];Pc.alefNF=fitTop(Pc.alefNF,s.XH)[0];}}   // lowered: the alef comes down to the XH line
  /* a stem with a foot to one side (a ي's or a ه's): the ر, the tooth and the س's bowl are made of it */
  let best=null;
  s.L.forEach((l,j)=>{if((ALEFS+'لكک').includes(l.ch))return;for(const[c0,c1,p,side]of stems(s,j))if(side&&(!best||p.y0<best[0].y0))best=[side==='l'?p:flipx(p),l.ch];});
  if(best){Pc.stemfoot=best[0];src.stemfoot=best[1];}                       // kept with its foot to the left
  /* the tooth: the stem cut down to MID, its foot on the line; else the alef's foot turned up as its head */
  if(Pc.stemfoot){Pc.tooth=fitTop(Pc.stemfoot,s.MID)[0];src.tooth=`ساق ${src.stemfoot} مقصوصة إلى خط الكاف`;}
  else if(Pc.alef){const low=keepRows(Pc.alef,s.MID,1e9);if(low){Pc.tooth=atBot(flipy(low),s.Bb);src.tooth='قدم الألف مقلوبة';}}
  /* the loop: the ring round a counter, and the whole loop letter */
  best=null;
  for(const c of LOOPS){for(let j=0;j<s.L.length&&!best;j++){if(s.L[j].ch!==c)continue;const b=s.B[j],hole=holes(b),L=label(hole,false);if(!L.n)continue;
      let k=1;for(let q=2;q<=L.n;q++)if(L.sz[q]>L.sz[k])k=q;if(L.sz[k]<(.6*s.K)**2)continue;
      const hm=pick(hole,L,v=>v===k),hp=P(hm),e=trunc(pround(1.4*s.K)),r=bcopy(b);
      for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(y<hp.y0-e||y>pbot(hp)+e||x<hp.x0-e||x>hp.x0+hp.m.w-1+e||y>s.Bb)r.a[y*W+x]=0;
      best=[P(r),c,hp,P(b)];}
    if(best)break;}
  if(best){[Pc.loop,src.loop,Pc.hole,Pc.loopletter]=best;}
  /* the ك's frame without its flag; joined to an alef, up to the alef's stem */
  const k=s.first('كک');
  if(k!==null){const L=s.L[k],cs=new Set(L.comps),f=bm(W,H);for(let q=0;q<f.a.length;q++)f.a[q]=s.mask.a[q]&&cs.has(s.R.lab[q])?1:0;let left=L.cxl;
    const nx=s.L[k+1];
    if(nx&&(ALEFS+'ل').includes(nx.ch)&&nx.comps.some(c=>cs.has(c))&&Pc.alef){const a=s.B[k+1],h=s.Bb-topRow(a),cols=[];
      for(let x=0;x<W;x++){let c=0;for(let y=0;y<H;y++)c+=a.a[y*W+x];if(c>=.6*h)cols.push(x);}if(cols.length)left=cols[cols.length-1];}
    for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(!(x>left&&x<=L.cxr)||y<Math.max(0,s.MID-trunc(.25*s.K))||y>s.Bb)f.a[y*W+x]=0;
    const fx=nz(colsAny(f,0,H));
    if(fx.length){const ys=nz(rowsAny(f,fx[0],fx[0]+trunc(s.S))).filter(y=>y<s.MID+2*s.K),topEnd=ys.length?ys[ys.length-1]:s.MID;
      for(let y=topEnd+1;y<s.Bt;y++)for(let x=0;x<fx[fx.length-1]-trunc(2*s.S);x++)f.a[y*W+x]=0;   // only the corner between the top line and the bar
      Pc.frame=P(f);src.frame='ك';}}
  i=s.first('رز');
  if(i!==null){const m=s.B[i],mk=s.marks(i),u=bm(W,H);for(let q=0;q<u.a.length;q++)u.a[q]=m.a[q]|mk.a[q];Pc.raLogo=P(u);src.raLogo='ر';}
  if(s.DROP&&Pc.stemfoot){Pc.ra=down(Pc.stemfoot,s.DROP);src.ra=`ساق ${src.stemfoot} مُنزلة`;}  // lowered: its foot is the tail
  else if(Pc.raLogo){Pc.ra=Pc.raLogo;src.ra='ر الشعار';}
  for(let j=0;j<s.L.length&&!Pc.dot;j++){const mk=s.marks(j),L=label(mk);   // a dot: a round mark of the logo
    for(let q=1;q<=L.n&&!Pc.dot;q++){const p=P(pick(mk,L,v=>v===q)),mx=Math.max(p.m.w,p.m.h),mn=Math.min(p.m.w,p.m.h);if(mx<2.2*s.K&&mx<1.6*mn){Pc.dot=p;src.dot=s.L[j].ch;}}}
  if(!Pc.dot){const d=trunc(pround(1.2*s.K)),m=bm(d,d);for(let y=0;y<d;y++)for(let x=0;x<d;x++)m.a[y*d+x]=(y-(d-1)/2)**2+(x-(d-1)/2)**2<=(d/2)**2?1:0;Pc.dot=P(m);src.dot='دائرة';}
  /* the Latin line: ink the reading gave to no Arabic letter */
  const lat=bm(W,H);for(let q=0;q<lat.a.length;q++)lat.a[q]=s.mask.a[q]&&!s.ar.a[q]?1:0;const LL=label(lat);s.latin=[];
  for(let q=1;q<=LL.n;q++)if(LL.sz[q]>(.5*s.S)**2)s.latin.push(P(pick(lat,LL,v=>v===q)));
  s.cshape=null;
  for(const p of s.latin){const m=p.m,h=m.h,w=m.w;                   // a round letter open on the right (a «C»): the ع's head
    if(!(.9<=h/w&&h/w<=1.9)||count(holes(m))>.05*h*w)continue;
    const mid=colsAny(m,trunc(.35*h),trunc(.65*h)),top=colsAny(m,0,Math.max(1,trunc(.15*h))),bot=colsAny(m,trunc(.85*h),h);
    if(nz(mid).some(x=>x>=trunc(.5*w))||nz(top).length/w<.5||nz(bot).length/w<.5)continue;
    const lx=v=>nz(v)[0];if(!(lx(top)>lx(mid)+.08*w&&lx(bot)>lx(mid)+.08*w))continue;
    if(!s.cshape||h>s.cshape.m.h)s.cshape=p;}
  s.P=Pc;}

/* the logo's pen: the w x h nib that redraws the logo's loop best (a borrowed part is redrawn on the logo's thickness) */
function fitPen(s){const src=s.P.loop||s.P.alef;if(!src){s.pw=s.S;s.ph=s.T;s.penIou=0;return;}const m=src.m;let best=[0,s.S,s.T];const sks={};
  const hs=[...new Set([...[.6,1,1.4].map(k=>Math.max(1,s.T*k)),Math.max(1,.5*s.S)])].sort((a,b)=>a-b);
  for(let q=0;q<10;q++){const w=(.4+.9*q/9)*s.S;
    for(const h of hs){const n=trunc(Math.max(w,h))+2;if(!sks[n])sks[n]=skeleton(pad(m,n));const d=sweep(sks[n],w,h),v=iou(d,pad(m,n));if(v>best[0])best=[v,w,h];}}
  [s.penIou,s.pw,s.ph]=best;}

function bare(s,x){const{W,H}=s;let has=false;for(let y=0;y<H;y++)if(s.ar.a[y*W+x]){has=true;if(y<Math.max(0,s.Bt-1)||y>=s.Bb+2)return false;}return has;}
function spacing(s){const J=[];
  for(let q=0;q+1<s.L.length;q++){const a=s.L[q],b=s.L[q+1];if(a.line!==b.line||!(a.form==='ini'||a.form==='med'))continue;let x=trunc(a.cxl),ok=false;
    for(let dx=0;dx<trunc(s.K);dx++){if(bare(s,x+dx)){x+=dx;ok=true;break;}if(bare(s,x-dx)){x-=dx;ok=true;break;}}if(!ok)continue;
    let l=x;while(l>0&&bare(s,l-1))l--;let r=x;while(r<s.W-1&&bare(s,r+1))r++;J.push(r-l+1);}
  s.Jlogo=J.length?median(J):0;s.J=Math.max(s.Jlogo,1.7*s.S);
  const parts=[];let cur=null;
  s.L.forEach((l,j)=>{if(cur&&(s.L[j-1].form==='ini'||s.L[j-1].form==='med')&&s.L[j-1].line===l.line)cur.ix.push(j);else{cur={ix:[j],word:l.word,line:l.line};parts.push(cur);}});
  const G=[],WG=[],un=ix=>{const m=bm(s.W,s.H);for(const j of ix)for(let q=0;q<m.a.length;q++)m.a[q]|=s.B[j].a[q];return m;};
  for(let q=0;q+1<parts.length;q++){const a=parts[q],b=parts[q+1];if(a.line!==b.line)continue;const d=edt(un(a.ix)),mb=un(b.ix);let mn=Infinity;
    for(let k=0;k<mb.a.length;k++)if(mb.a[k]&&d[k]<mn)mn=d[k];(a.word===b.word?G:WG).push(mn);}
  s.Glogo=G.length?median(G):.8*s.K;s.WGlogo=WG.length?median(WG):2.5*s.Glogo;
  /* the designer's own spacing in both recordings, whatever the logo's: parts of a word close (about 0.6 of a stem), words two stems apart */
  s.G=s.o.g!=null?s.o.g*s.S:Math.min(s.Glogo,.6*s.S);s.WG=s.o.wg!=null?s.o.wg*s.S:2*s.S;
  s.PER=.82*(s.Bb+1-s.MID);}                        // the teeth's step: a little less than they are high (both recordings)

/* ---------- the reference fonts at the logo's size ---------- */
const SIZE=400;let cvs=null;
function drawText(t,fam){if(!cvs){cvs=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(SIZE*6,SIZE*3):Object.assign(document.createElement('canvas'),{width:SIZE*6,height:SIZE*3});}
  const x=cvs.getContext('2d',{willReadFrequently:true});x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,SIZE*6,SIZE*3);
  x.fillStyle='#000';x.font=`${SIZE}px "${fam}"`;x.direction='rtl';x.textAlign='right';x.textBaseline='alphabetic';x.fillText(t,SIZE*5,SIZE*2);
  const d=x.getImageData(0,0,SIZE*6,SIZE*3).data,m=bm(SIZE*6,SIZE*3);for(let q=0;q<m.a.length;q++)m.a[q]=d[q*4+3]>127?1:0;return m;}
const famOf=(s,id)=>{const f=s.fonts.find(q=>q.id===id);return f?f.fam:null;};
/* text in a reference font as a piece in logo pixels: the font's tooth as high as the logo's tooth (from `top` to the bar's bottom),
   the font's baseline on the bar's bottom */
function ref(s,txt,id,top){const fam=famOf(s,id);if(!fam)return null;s.kk=s.kk||{};
  if(!(id in s.kk)){const t=biggest(drawText('نـ',fam),false);s.kk[id]=SIZE*2-topRow(t);}
  const m=drawText(txt,fam),p=P(m);if(!any(p.m))return null;
  const k=(s.Bb+1-(top==null?s.MID:top))/s.kk[id];
  const out=resize(p.m,Math.max(1,trunc(p.m.w*k)),Math.max(1,trunc(p.m.h*k)));
  return P(out,0,trunc(pround(s.Bb+1-(SIZE*2-p.y0)*k)));}
/* a borrowed letter without the reference's dots: the logo's own dots go on it */
function mainPart(p){const L=label(p.m);if(L.n<2)return p;const mx=Math.max(...L.sz.slice(1));return P(pick(p.m,L,v=>L.sz[v]>=.3*mx),p.x0,p.y0);}
/* a part borrowed from the reference, redrawn with the logo's pen */
function borrow(s,p){const r=pen(p.m,s.pw,s.ph);return P(r.d,p.x0-r.pad,p.y0-r.pad);}
/* how near a font's letter, redrawn with the logo's pen at the logo's own size, lies to the logo's letter (best shift along the line) */
function nearness(s,tgt,r){const S=trunc(s.S),y0=Math.min(r.y0,tgt.y0),h=Math.max(pbot(r),pbot(tgt))-y0+1,w=Math.max(r.m.w,tgt.m.w)+2*S+2;
  const A=bm(w,h);for(let y=0;y<tgt.m.h;y++)for(let x=0;x<tgt.m.w;x++)A.a[(tgt.y0-y0+y)*w+w-tgt.m.w-S+x]=tgt.m.a[y*tgt.m.w+x];let best=-1;
  for(let dx=-S;dx<=S;dx+=2){const x1=w-S+dx,x0=x1-r.m.w;if(x0<0||x1>w)continue;const B=bm(w,h);
    for(let y=0;y<r.m.h;y++)for(let x=0;x<r.m.w;x++)B.a[(r.y0-y0+y)*w+x0+x]=r.m.a[y*r.m.w+x];const v=iou(A,B);if(v>best)best=v;}
  return best;}
/* the reference fonts ranked for a letter: by its own letter in the logo when the logo has it, else by all the logo's letters */
function fontsFor(s,ch){s.ff=s.ff||{};if(s.ff[ch])return s.ff[ch];
  const own=s.L.map((l,i)=>[l,i]).filter(([l,i])=>l.ch===ch&&any(s.B[i]));
  if(!own.length)return s.ff[ch]=rankAll(s);
  const[l,i]=own[0],tgt=P(s.B[i]),R=[];
  for(const f of s.fonts){let v=-1;try{const r=ref(s,joined(ch,l.form),f.id,s.XH);if(r)v=nearness(s,tgt,borrow(s,mainPart(r)));}catch(e){}R.push({id:f.id,v});}
  R.sort((a,b)=>b.v-a.v);return s.ff[ch]=R;}
/* the reference font for the logo: the one whose letters, written at the logo's size with its pen, lie nearest the logo's own */
function rankAll(s){if(s.rank)return s.rank;const own=s.L.map((l,i)=>[l,i]).filter(([l,i])=>AR(l.ch)&&any(s.B[i])),R=[];
  for(const f of s.fonts){let sum=0;for(const[l,i]of own){try{const r=ref(s,joined(l.ch,l.form),f.id,s.XH);if(r)sum+=nearness(s,P(s.B[i]),borrow(s,mainPart(r)));}catch(e){}}
    R.push({id:f.id,v:own.length?sum/own.length:0});}
  R.sort((a,b)=>b.v-a.v);return s.rank=R;}
const AR=ch=>/[ء-ي]/.test(ch);

/* ---------- a letter ---------- */
function Glyph(s,width){const g={s,w:width,h:s.H,m:bm(width,s.H),t:new Uint8Array(width*s.H),R:width-1-trunc(4*s.K)};return g;}
function put(g,p,xr,tag){const x0=trunc(pround(xr-p.m.w+1)),y0=p.y0,ya=Math.max(0,y0),yb=Math.min(g.h,y0+p.m.h);
  for(let y=ya;y<yb;y++)for(let x=0;x<p.m.w;x++){if(!p.m.a[(y-y0)*p.m.w+x])continue;const X=x0+x;if(X<0||X>=g.w)continue;g.m.a[y*g.w+X]=1;g.t[y*g.w+X]=tag;}
  return x0;}
function bar(g,xa,xb){const s=g.s;xa=trunc(pround(Math.min(xa,xb)));xb=trunc(pround(Math.max(xa,xb)));
  for(let y=s.Bt;y<=s.Bb;y++)for(let x=Math.max(0,xa);x<=Math.min(g.w-1,xb);x++){g.m.a[y*g.w+x]=1;if(!g.t[y*g.w+x])g.t[y*g.w+x]=TAG.bar;}}
function dots(g,n,side,xl,xr){const s=g.s,d=s.P.dot,cx=(xl+xr)/2,sp=1.25*d.m.w,gap=trunc(pround(.45*s.K));
  const y=side==='a'?s.MID-gap-d.m.h:(s.DROP?s.DESC-d.m.h+1:s.Bb+gap);
  const xs=n===1?[cx]:n===2?[cx-sp/2,cx+sp/2]:[cx-sp/2,cx+sp/2,cx];
  xs.forEach((x,k)=>put(g,atTop(d,y-(n===3&&k===2?trunc(1.1*d.m.h):0)),x+d.m.w/2,TAG.dot));}
function barExt(s,m,side){let n=0;for(let q=0;q<m.w;q++){const x=side==='l'?q:m.w-1-q;let has=false,ok=true;
    for(let y=0;y<m.h;y++)if(m.a[y*m.w+x]){has=true;if(y<Math.max(0,s.Bt-1)||y>=s.Bb+2){ok=false;break;}}
    if(has&&ok)n++;else break;}return n;}
function done(g,how){const xs=nz(colsAny(g.m,0,g.h)),a=xs[0],b=xs[xs.length-1],w=b-a+1,m=bm(w,g.h),t=new Uint8Array(w*g.h);
  for(let y=0;y<g.h;y++){m.a.set(g.m.a.subarray(y*g.w+a,y*g.w+b+1),y*w);t.set(g.t.subarray(y*g.w+a,y*g.w+b+1),y*w);}
  return{m,t,how,bl:barExt(g.s,m,'l'),br:barExt(g.s,m,'r')};}
function openRight(loop,hole){const m=bcopy(loop.m),hy0=hole.y0-loop.y0,hx1=hole.x0+hole.m.w-1-loop.x0;
  for(let y=Math.max(0,hy0);y<Math.min(m.h,hy0+hole.m.h);y++)for(let x=hx1+1;x<m.w;x++)m.a[y*m.w+x]=0;return P(m,loop.x0,loop.y0);}

/* the س's bowl, its right arm at xr. Lowered pieces: two stems, their feet meeting under the line, as wide as the logo's
   round body. Nothing lowered: the reference's bowl, in the logo's rhythm, redrawn with the logo's pen */
function bowl(s,g,xr){const Pc=s.P;
  if(s.DROP&&Pc.stemfoot){const r=down(Pc.stemfoot,s.DROP),x0=put(g,r,xr,TAG.tooth),bw=Pc.loop?Pc.loop.m.w:1.65*s.PER;
    const l=down(flipx(Pc.stemfoot),s.DROP),xl=put(g,l,Math.min(x0+1,xr-bw+l.m.w),TAG.tooth);
    if(xl+l.m.w<x0){const y=pbot(r),th=Math.max(1,trunc(pround(s.ph))),a=xl+l.m.w-2,b=x0+2;   // the feet joined by the foot's own line
      for(let yy=y-th+1;yy<=y;yy++)for(let x=a;x<b;x++){g.m.a[yy*g.w+x]=1;if(!g.t[yy*g.w+x])g.t[yy*g.w+x]=TAG.tooth;}}
    return[xl,'ساقان مُنزلتان تلتقي قدماهما'];}
  const id=refFont(s),sp=ref(s,'س',id);if(!sp)return[xr,'أسنان'];
  const zone=colsAny(sp.m,Math.max(0,s.MID-sp.y0+2),Math.max(1,s.Bt-sp.y0)),up=runs(zone);   // the reference's teeth
  const cut=up.length?up[0][0]:trunc(sp.m.w/3);let b=keepCols(sp,-1e9,sp.x0+cut+trunc(.5*s.S));            // its bowl: left of its last tooth
  if(b&&up.length>=2){const c=up.map(([u,v])=>(u+v)/2),f=s.PER/median(c.slice(1).map((v,q)=>v-c[q]));
    if(f>1)b=P(resize(b.m,trunc(pround(b.m.w*f)),b.m.h),b.x0,b.y0);}
  if(!b)return[xr,'أسنان'];
  b=borrow(s,b);return[put(g,b,xr+trunc(.3*s.S),TAG.ref),'أسنان + حوض من الخط المرجعي بقلم الشعار'];}

/* the ways a letter can be made here, the default first (the copies offer the others) */
function variants(s,ch,form){const v=pieceWays(s,ch,form);
  /* a letter made of pieces can also be borrowed whole from the logo's reference font, with the logo's pen: the last copy offered
     ('ref:*': the font is chosen only if this copy is wanted) */
  if(v.length&&!v[0].startsWith('ref:')&&s.fonts.length&&AR(ch))v.push('ref:*');
  return v;}
function pieceWays(s,ch,form){const Pc=s.P,v=[];
  if((ALEFS+'ل').includes(ch)&&Pc.alef)return['alef'];
  if('رز'.includes(ch)&&Pc.ra){if(s.DROP&&Pc.stemfoot)v.push('stem');if(Pc.raLogo)v.push('logo');if(v.length)return v;}
  if('عغ'.includes(ch)){if(s.cshape)v.push('latin');if(Pc.loop)v.push('loop');if(v.length)return v;}
  if('حجخ'.includes(ch)&&Pc.frame)return['frame'];
  if(ch==='و'&&Pc.loop)return['loop'];
  if('سش'.includes(ch)&&Pc.tooth)return['teeth'];
  if('ىي'.includes(ch)&&(form==='fin'||form==='iso')&&s.DROP&&Pc.stemfoot)return['bowl'];
  if('بتثن'.includes(ch)&&form==='fin'&&Pc.stemfoot)return['toothR'];
  if((TEETH+'ى').includes(ch)&&(form==='ini'||form==='med')&&Pc.tooth)return['tooth'];
  if(ownLetter(s,ch,form)!==null)return['own'];
  if('مةهفق'.includes(ch)&&Pc.loop&&!(ch==='ه'&&(form==='ini'||form==='med')))return['loopL'];
  const F=s.o.ref?[{id:s.o.ref}]:fontsFor(s,ch);return F.slice(0,4).map(f=>'ref:'+f.id);}
function ownLetter(s,ch,form){for(let i=0;i<s.L.length;i++){const l=s.L[i];
    if(l.ch===ch&&any(s.B[i])&&(l.form===form||NONJOIN.has(ch)&&['iso','fin'].includes(l.form)&&['iso','fin'].includes(form)))return i;}return null;}

function letter(s,ch,form,vr){const Pc=s.P,g=Glyph(s,3*s.W),R=g.R;
  if(vr==='alef'){let how='ألف الشعار'+(s.DROP?' مقصّرة إلى خط X':''),a;
    if(ch==='ل'&&(form==='ini'||form==='med')){a=s.alefFoot==='r'?flipx(Pc.alef):Pc.alef;if(s.alefFoot==='r')how+=' مقلوبة';}   // its foot toward the join
    else if(form==='fin'||form==='med')a=s.alefFoot==='l'?flipx(Pc.alef):Pc.alef;              // joined on its right: the foot to the right
    else{a=Pc.alefNF;if(s.alefFoot)how+=' بلا قدم';}
    put(g,a,R,TAG.alef);return done(g,how);}
  if(vr==='stem'||vr==='logo'&&'رز'.includes(ch)){const r=vr==='logo'?Pc.raLogo:Pc.ra,x0=put(g,r,R,TAG.ra);if(ch==='ز')dots(g,1,'a',x0,R);
    return done(g,vr==='logo'?'ر الشعار':s.src.ra);}
  if(vr==='latin'){const c=s.cshape,ht=s.Bb+1-s.MID,k=(ht-s.ph)/c.m.h,sm=resize(c.m,Math.max(1,trunc(pround(c.m.w*k))),Math.max(1,trunc(pround(c.m.h*k))),100);
    const r=pen(sm,s.pw,s.ph),p=atBot(P(r.d),s.Bb),x0=put(g,p,R,TAG.latin);
    if(form==='ini'||form==='med')bar(g,x0,R);                         // its lower arm: the bar runs under the head to its end
    if(ch==='غ')dots(g,1,'a',x0,R);return done(g,'«C» من السطر اللاتيني بقلم الشعار');}
  if(vr==='loop'&&'عغ'.includes(ch)){const[lp,hl]=fitTop(Pc.loop,s.MID,[Pc.hole]),x0=put(g,openRight(lp,hl),R,TAG.loop);if(ch==='غ')dots(g,1,'a',x0,R);
    return done(g,`حلقة ${s.src.loop} مفتوحة من اليمين`);}
  if(vr==='frame'){const x0=put(g,Pc.frame,R,TAG.frame);if(ch==='ج')dots(g,1,'b',x0,R);if(ch==='خ')dots(g,1,'a',x0,R);return done(g,'إطار الكاف بلا علَمه');}
  if(vr==='loop'&&ch==='و'){
    if(s.DROP){put(g,atBot(Pc.loopletter,s.DESC),R,TAG.loop);return done(g,`${s.src.loop} كاملة مُنزلة إلى خط الذيل`);}  // lowered style
    put(g,Pc.loop,R-trunc(.4*s.S),TAG.loop);if(Pc.tooth)put(g,Pc.tooth,R,TAG.tooth);       // level style: loop, a tooth, the ر's tail from it
    if(Pc.ra){const t=keepRows(Pc.ra,s.Bt,1e9);if(t)put(g,t,R,TAG.ra);}return done(g,`حلقة ${s.src.loop} وسنّ وذيل الراء`);}
  if(vr==='teeth'){let x=R,xl=R;const n=form==='ini'||form==='med'||!s.DROP?3:2;let how=`أسنان (${s.src.tooth})`;
    for(let q=0;q<n;q++){xl=put(g,Pc.tooth,x,TAG.tooth);x-=s.PER;}bar(g,xl,R);
    if(form==='fin'||form==='iso'){const xrB=s.DROP?(xl+Pc.tooth.m.w-1)-1.2*s.PER:xl+(Pc.tooth.m.w>>1);let xl2;[xl2,how]=bowl(s,g,xrB);if(s.DROP)bar(g,xl2+s.S,R);}
    if(ch==='ش')dots(g,3,'a',xl,R);return done(g,how);}
  if(vr==='bowl'){const[xl]=bowl(s,g,R),xs=nz(colsAny(g.m,0,g.h)),right=xs[xs.length-1]-trunc(1.2*s.S);   // the س's bowl, its right
    for(let y=0;y<s.Bt;y++)for(let x=right;x<g.w;x++){g.m.a[y*g.w+x]=0;g.t[y*g.w+x]=0;}bar(g,right,R);     // arm cut at the bar: it hangs
    if(ch==='ي')dots(g,2,'b',xl,R);return done(g,'حوض السين بلا ذراعه اليمنى');}                          // from the line
  if(vr==='toothR'||vr==='tooth'){const t=vr==='toothR'?flipx(Pc.tooth):Pc.tooth,x0=put(g,t,R,TAG.tooth),xs=nz(t.m.a.subarray((t.m.h/3|0)*t.m.w,((t.m.h/3|0)+1)*t.m.w)),cx=x0+(xs[0]+xs[xs.length-1])/2;
    if(DOTS[ch])dots(g,DOTS[ch][0],DOTS[ch][1],cx,cx);return done(g,vr==='toothR'?'سنّ مقلوب قدمه نحو الوصلة':`سنّ (${s.src.tooth})`);}
  if(vr==='own'){const i=ownLetter(s,ch,form),m=s.B[i],mk=s.marks(i),u=bm(s.W,s.H);for(let q=0;q<u.a.length;q++)u.a[q]=m.a[q]|mk.a[q];
    const big=bm(s.W,g.h);big.a.set(u.a.subarray(0,Math.min(u.a.length,big.a.length)));put(g,down(P(u),s.DROP),R,TAG.logo);return done(g,'حرف الشعار نفسه');}
  if(vr==='loopL'){const x0=put(g,Pc.loop,R,TAG.loop);if(DOTS[ch])dots(g,DOTS[ch][0],DOTS[ch][1],x0,R);return done(g,`حلقة ${s.src.loop}`);}
  if(vr&&vr.startsWith('ref:')){const id=vr==='ref:*'?refFont(s):vr.slice(4),r0=ref(s,joined(ch,form),id,s.XH);if(!r0)return null;   // at the logo's own size
    const r=borrow(s,mainPart(r0)),x0=put(g,r,R,TAG.ref);if(DOTS[ch])dots(g,DOTS[ch][0],DOTS[ch][1],x0,R);
    const F=vr==='ref:*'?null:fontsFor(s,ch).find(f=>f.id===id),near=F&&F.v>0&&ownLetter(s,ch,null)===null&&s.L.some(l=>l.ch===ch)?`، قربه من حرف الشعار ${Math.round(100*F.v)}٪`:'';
    return done(g,`من الخط المرجعي ${id} بقلم الشعار${near}`);}
  return null;}

/* ---------- the word ---------- */
/* o.pick: {letter index: variant index} for the copies; returns the word's ink and where each part came from, in logo pixels */
function build(s,text,o={}){const Wc=7*s.W,Hc=s.H+trunc(s.DESC-s.Bb)+40,C=bm(Wc,Hc),TG=new Uint8Array(Wc*Hc),made=[],right=Wc-40,H0=s.H;
  s.H=Hc;let li=0;
  try{text.split(/\s+/).filter(Boolean).forEach((w,wi)=>{const F=forms(w);let k=0;
    while(k<F.length){let j=k;while(F[j].jn)j++;
      const gl=[];for(let q=k;q<=j;q++){const vs=variants(s,F[q].ch,F[q].form),pk=Math.min(vs.length-1,Math.max(0,(o.pick||{})[li]||0));
        let g=vs.length?letter(s,F[q].ch,F[q].form,vs[pk]):null;
        if(!g){const gg=Glyph(s,3*s.W);bar(gg,gg.R-trunc(s.S),gg.R);g=done(gg,'لا قطعة ولا خط مرجعي لهذا الحرف');}
        g.li=li;g.ch=F[q].ch;g.form=F[q].form;g.vs=vs;g.pk=pk;gl.push(g);li++;}
      let wp=10;for(const g of gl)wp+=g.m.w+trunc(s.J+2*s.K);
      const pm=bm(wp,Hc),pt=new Uint8Array(wp*Hc),pos=[];let x=wp-1;
      gl.forEach((g,q)=>{let xr=x;
        if(q){const gap=Math.max(0,trunc(pround(s.J-gl[q-1].bl-g.br)));xr=x-gap;
          for(let y=s.Bt;y<=s.Bb;y++)for(let X=xr-trunc(s.S);X<x+trunc(s.S)+1;X++){if(X<0||X>=wp)continue;pm.a[y*wp+X]=1;if(!pt[y*wp+X])pt[y*wp+X]=TAG.bar;}}
        const x0=xr-g.m.w+1;
        for(let y=0;y<Hc;y++)for(let X=0;X<g.m.w;X++)if(g.m.a[y*g.m.w+X]){pm.a[y*wp+x0+X]=1;pt[y*wp+x0+X]=g.t[y*g.m.w+X];}
        pos.push([x0,xr]);x=x0-1;});
      const a=nz(colsAny(pm,0,Hc))[0],pw2=wp-a;
      const want=k===0&&wi?s.WG:s.G;let off=right-pw2+1;
      if(any(C)){const dt=edt(C),cx=nz(colsAny(C,0,Hc));off=Math.min(off,cx[0]+trunc(s.W*.5));const pts=[];
        for(let y=0;y<Hc;y++)for(let X=a;X<wp;X++)if(pm.a[y*wp+X])pts.push(y*Wc+X-a);
        const near=o2=>{let mn=Infinity;for(const p of pts){const v=dt[p+o2];if(v<mn)mn=v;}return mn;};
        while(off>0&&near(off)<want)off--;}
      for(let y=0;y<Hc;y++)for(let X=a;X<wp;X++)if(pm.a[y*wp+X]){const q=y*Wc+X-a+off;C.a[q]=1;if(!TG[q])TG[q]=pt[y*wp+X];}
      gl.forEach((g,q)=>made.push({li:g.li,ch:g.ch,form:g.form,how:g.how,variants:g.vs,pick:g.pk,x0:pos[q][0]-a+off,x1:pos[q][1]-a+off}));
      k=j+1;}});}
  finally{s.H=H0;}
  const xs=nz(colsAny(C,0,Hc));if(!xs.length)return null;const x0=Math.max(0,xs[0]-20),x1=Math.min(Wc,xs[xs.length-1]+21),w=x1-x0;
  const M=bm(w,Hc),T=new Uint8Array(w*Hc);for(let y=0;y<Hc;y++){M.a.set(C.a.subarray(y*Wc+x0,y*Wc+x1),y*w);T.set(TG.subarray(y*Wc+x0,y*Wc+x1),y*w);}
  return{mask:M,tags:T,W:w,H:Hc,letters:made.map(l=>Object.assign(l,{x0:l.x0-x0,x1:l.x1-x0})),guides:guideList(s)};}
const guideList=s=>({ASC:s.ASC,XH:s.XH,MID:s.MID,Bt:s.Bt,Bb:s.Bb,DESC:s.DESC,DROP:s.DROP,T:s.T,S:s.S,J:s.J,Jlogo:s.Jlogo,G:s.G,WG:s.WG,PER:s.PER,
  pen:[s.pw,s.ph,s.penIou],ref:s.refFont||null});

/* the reference font for the logo, chosen the first time a letter needs one (ranking the fonts takes a few seconds) */
function refFont(s){if(s.refFont===undefined)s.refFont=s.o.ref||(s.fonts.length?rankAll(s)[0].id:null);return s.refFont;}
/* the logo read once: what the page keeps while words are written */
function prepare(R,fonts,o={}){return Logo(R,fonts,o);}

/* the pieces found, for the page to show (each with its name and its ink) */
function pieceList(s){const N={alef:'الألف',alefNF:'الألف بلا قدم',stemfoot:'ساق بقدم',tooth:'السنّ',loop:'الحلقة',loopletter:'حرف الحلقة كاملاً',frame:'إطار الكاف',
  ra:'الراء',raLogo:'راء الشعار',dot:'النقطة'};const o=[];for(const k of Object.keys(N))if(s.P[k])o.push({key:k,name:N[k],src:s.src[k]||'',p:s.P[k]});
  if(s.cshape)o.push({key:'cshape',name:'«C» اللاتيني',src:'السطر اللاتيني',p:s.cshape});return o;}

return{TAG,forms,prepare,build,variants,pieceList,guideList,fontsFor,rankAll,refFont,
  _:{P,bm,label,holes,edt,skeleton,sweep,pen,resize,straight,cutRows,fitTop,pround,median,runs,ref,colsAny}};
})();
if(typeof module!=='undefined')module.exports=PIECES;
