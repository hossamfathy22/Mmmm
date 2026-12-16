/* The line engine's bench with true answers. Each reference font in turn plays the logo: the logo's word is written in it, and the
   engine (given every other font family as its references, never the logo's own) writes the new word from that "logo". The true
   answer is the new word written in the logo's font at the same size and baseline. Reported per font: whether it wrote, how many
   letters came from the logo, and the overlap with the true answer (IoU, at the best horizontal shift, and the best small vertical
   one). No image is kept: the fonts are in fonts/ref (SIL OFL 1.1).
   node tests/bench.js "logo word" ["new word" [font-id ...]]
   env PX: the logo's font size, default 150; OUT=dir: save pictures (truth red, engine blue, both black; with NOTES also one
   picture per font with each letter in its own colour over the truth in grey); NOTES=1: print what each letter was made from */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),http=require('http');
const DIR=path.resolve(__dirname,'..'),[W1,W2='عروس البحر',...ONLY]=process.argv.slice(2),PX=+(process.env.PX||150),OUT=process.env.OUT||'',NOTES=!!process.env.NOTES;
if(!W1){console.log('usage: node tests/bench.js "logo word" ["new word" [font-id ...]]');process.exit(1);}
const types={'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'};
const srv=http.createServer((q,r)=>{const f=path.join(DIR,decodeURIComponent(q.url.split('?')[0]));
  if(!f.startsWith(DIR)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}
  r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r);});
srv.listen(0,async()=>{const b=await chromium.launch(),p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(`http://localhost:${srv.address().port}/lines.html`);await p.waitForTimeout(300);
  const fonts=await p.evaluate(async()=>(await loadFonts()).map(f=>f.id));
  const rows=[];
  for(const id of fonts){if(ONLY.length&&!ONLY.includes(id))continue;
    const r=await p.evaluate(async({id,W1,W2,PX,pic,notes})=>{const all=await loadFonts(),F=all.find(f=>f.id===id),fam=id.replace(/-arabic.*/,'');
      const refs=all.filter(f=>f.id.replace(/-arabic.*/,'')!==fam);
      // the "logo": the word in the font, black on white with a margin
      const d=drawText(W1,F.family,PX),M=Math.round(PX*0.4),w=d.w+2*M,h=d.h+2*M,g=new Uint8Array(w*h).fill(255);
      for(let y=0;y<d.h;y++)for(let x=0;x<d.w;x++)g[(y+M)*w+x+M]=255-d.a[y*d.w+x];
      const t0=performance.now();let s;
      try{s=LINES.write(g,w,h,{logoText:W1,word:W2,fonts:refs,drawText});}catch(e){return{id,ok:false,why:e.message.slice(0,90)};}
      const v=s.variants[s.pick];if(!v)return{id,ok:false,why:'no variant'};
      const R=LINES.render(s,v.out),k=s.k,own=v.out.built.filter(x=>x.fromLogo).length,n=v.out.built.length;
      // the true answer at the working scale, its baseline on the logo's true baseline
      const tr=drawText(W2,F.family,PX*k),tb=(M+d.base)*k;
      // the overlap of a word's picture (a bitmap with its top-left in working px) with the true answer, at the best shift: the truth
      // is first put with its right end on the picture's right end and its baseline on the logo's, then moved
      const TT=new Uint8Array(tr.w*tr.h);let tx1=-1;for(let y=0;y<tr.h;y++)for(let x=0;x<tr.w;x++)if(tr.a[y*tr.w+x]>=128){TT[y*tr.w+x]=1;if(x>tx1)tx1=x;}
      const pts=[];for(let y=0;y<tr.h;y++)for(let x=0;x<tr.w;x++)if(TT[y*tr.w+x])pts.push(x,y);const nT=pts.length/2,step=Math.max(1,Math.round(k)),S=s.S;
      const overlap=(E,EW,EH,X0,Y0)=>{let ex1=-1,nE=0;for(let y=0;y<EH;y++)for(let x=0;x<EW;x++)if(E[y*EW+x]){nE++;if(x>ex1)ex1=x;}
        const ox0=(X0+ex1)-tx1,oy0=tb-tr.base,inE=(X,Y)=>{const x=X-X0,y=Y-Y0;return x>=0&&y>=0&&x<EW&&y<EH&&E[y*EW+x]===1;};
        const iouAt=(dx,dy,st=1)=>{let c=0;for(let i=0;i<pts.length;i+=2*st)if(inE(pts[i]+ox0+dx,pts[i+1]+oy0+dy))c++;c*=st;return c/(nE+nT-c);};
        let best={dx:0,dy:0,v:-1};
        for(let dx=-Math.round(3*S);dx<=Math.round(3*S);dx+=step)for(let dy=-Math.round(0.3*S);dy<=Math.round(0.3*S);dy+=step){const v1=iouAt(dx,dy,7);if(v1>best.v)best={dx,dy,v:v1};}
        const b0=best;for(let dx=b0.dx-step;dx<=b0.dx+step;dx++)for(let dy=b0.dy-step;dy<=b0.dy+step;dy++){const v1=iouAt(dx,dy);if(v1>best.v||best===b0)best={dx,dy,v:v1};}
        return Object.assign(best,{ox0,oy0});};
      const E=R.black.a,EW=R.W,EH=R.H,best=overlap(E,EW,EH,R.x0,R.y0),ox0=best.ox0,oy0=best.oy0;
      // the plain reference: the new word in the chosen reference font at its fitted size, nothing from the logo
      const rp=LINES.refPiece(s,LINES.toArabic(W2),s.font.family,s.font.px,0,drawText),refIoU=overlap(rp.m.a,rp.m.w,rp.m.h,rp.x0,rp.y0).v;
      // the true answer's own space between its words, read on the same rows as the engine's: the first word drawn alone gives
      // where it ends on the left; the white between it and the rest, the narrowest over the rows
      const trueWG=()=>{const ws=W2.split(' ');if(ws.length<2)return'-';const a=drawText(ws[0],F.family,PX*k);let ax0=Infinity,ax1=-1;
        for(let y=0;y<a.h;y++)for(let x=0;x<a.w;x++)if(a.a[y*a.w+x]>=128){if(x<ax0)ax0=x;if(x>ax1)ax1=x;}const cut=tx1-(ax1-ax0);let best=Infinity;
        const y0=Math.max(0,Math.round(s.T-1.3*S-(tb-tr.base))),y1=Math.min(tr.h,Math.round(s.B-0.45*s.t-(tb-tr.base)));
        for(let y=y0;y<y1;y++){let l=-1,r=-1;for(let x=0;x<tr.w;x++)if(TT[y*tr.w+x]){if(x>=cut){if(l<0)l=x;}else r=x;}if(l>=0&&r>=0)best=Math.min(best,l-r-1);}
        return isFinite(best)?best.toFixed(0):'-';};
      let png=null,png2=null;if(pic){const X0=Math.min(R.x0,ox0+best.dx),Y0=Math.min(R.y0,oy0+best.dy),X1=Math.max(R.x0+EW,ox0+best.dx+tr.w),Y1=Math.max(R.y0+EH,oy0+best.dy+tr.h);
        const c=document.createElement('canvas');c.width=X1-X0;c.height=Y1-Y0;const x=c.getContext('2d'),im=x.createImageData(c.width,c.height);
        for(let i=0;i<im.data.length;i+=4){im.data[i]=im.data[i+1]=im.data[i+2]=255;im.data[i+3]=255;}
        const put=(X,Y,col,add)=>{const i=((Y-Y0)*c.width+X-X0)*4;if(add&&im.data[i]!==255){im.data[i]=0;im.data[i+1]=0;im.data[i+2]=0;return;}im.data[i]=col[0];im.data[i+1]=col[1];im.data[i+2]=col[2];};
        for(let i=0;i<pts.length;i+=2)put(pts[i]+ox0+best.dx,pts[i+1]+oy0+best.dy,[230,60,60]);
        for(let y=0;y<EH;y++)for(let xx=0;xx<EW;xx++)if(E[y*EW+xx])put(R.x0+xx,R.y0+y,[40,110,230],true);
        x.putImageData(im,0,0);png=c.toDataURL();
        if(notes){const PAL=[[40,110,230],[230,140,20],[30,160,80],[170,60,200],[220,50,120],[20,170,190],[140,110,40],[90,90,90]],bi=R.all.map(a=>v.out.built.indexOf(a.b));
          for(let i=0;i<im.data.length;i+=4){im.data[i]=im.data[i+1]=im.data[i+2]=255;}
          for(let i=0;i<pts.length;i+=2)put(pts[i]+ox0+best.dx,pts[i+1]+oy0+best.dy,[205,205,205]);
          for(let y=0;y<EH;y++)for(let xx=0;xx<EW;xx++){const w=R.who[y*EW+xx];if(w<0)continue;const col=PAL[bi[w]%PAL.length];put(R.x0+xx,R.y0+y,col);}
          x.putImageData(im,0,0);png2=c.toDataURL();}}
      return{id,ok:true,own,n,iou:best.v,refIoU,k,font:s.font&&s.font.id,ms:Math.round(performance.now()-t0),png,png2,
        notes:notes?[`S ${s.S.toFixed(1)}  t ${s.t.toFixed(1)}  letter gap ${s.LG.toFixed(1)}  word gap ${v.out.WG.toFixed(1)} (true ${trueWG()})  ratio ${(s.meas.ratio||0).toFixed(2)}  joined ratio ${s.meas.jratio?s.meas.jratio.toFixed(2):"-"}  (working px, k ${k.toFixed(2)})`,
          ...v.out.built.map(x=>{const u=x.pieces.length?LINES._.union(x.pieces):null,bx=u?LINES._.box(u):null;
            // the columns that really hold ink, where they differ from the box (a stray speck far from the letter)
            let f=-1,l=-1;if(u)for(let xx=0;xx<u.m.w;xx++){let any=0;for(let y=0;y<u.m.h&&!any;y++)any=u.m.a[y*u.m.w+xx];if(any){if(f<0)f=xx;l=xx;}}
            const ink=u&&f>=0&&(f>0||l<u.m.w-1)?` (ink ${u.x0+f}..${u.x0+l+1})`:'';
            const rd=x.read?` [reads ${x.read.ok?'ok':'as '+x.read.as} ${x.read.own}/${x.read.best}${x.read.ok?' '+x.read.as:''}]`:'';
            return `${x.L.ch} ${x.L.form}${x.fromLogo?'':' *'} x ${bx?Math.round(bx[0])+'..'+Math.round(bx[1]):'-'}${ink}${rd}: ${String(x.note||'').slice(0,100)}`;})]:null,
        letters:v.out.built.map(x=>x.L.ch+(x.fromLogo?'':'*')).join('')};},{id,W1,W2,PX,pic:!!OUT,notes:NOTES});
    if(r.png&&OUT){fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(path.join(OUT,id+'.png'),Buffer.from(r.png.split(',')[1],'base64'));delete r.png;}
    if(r.png2&&OUT){fs.writeFileSync(path.join(OUT,id+'-letters.png'),Buffer.from(r.png2.split(',')[1],'base64'));delete r.png2;}
    rows.push(r);
    console.log(r.ok?`${id.padEnd(30)} ${String(r.own).padStart(2)}/${r.n}  IoU ${(r.iou*100).toFixed(1).padStart(5)}%  reference alone ${(r.refIoU*100).toFixed(1).padStart(5)}%  ref ${r.font}  ${r.letters}  ${(r.ms/1000).toFixed(1)}s`:`${id.padEnd(30)} refused: ${r.why}`);
    if(r.notes)console.log(r.notes.map(t=>'    '+t).join('\n'));}
  const ok=rows.filter(r=>r.ok);
  console.log(`\n${W1} → ${W2}: wrote ${ok.length} of ${rows.length}; letters from the logo ${ok.reduce((a,r)=>a+r.own,0)} of ${ok.reduce((a,r)=>a+r.n,0)}; mean IoU over all fonts ${(rows.reduce((a,r)=>a+(r.ok?r.iou:0),0)/rows.length*100).toFixed(1)}% (refused = 0); the reference font alone ${(rows.reduce((a,r)=>a+(r.ok?r.refIoU:0),0)/rows.length*100).toFixed(1)}%`);
  if(errs.length)console.log('page errors',errs);await b.close();srv.close();});
