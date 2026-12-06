/* Truth benchmark: does the tool find the brush, not only the shape?
   node tests/truth.js [images-dir] [--n=4] [--update]
   Takes real writing movements (the demo's strokes, and the spines the tool reads from each local logo), redraws them with a brush
   chosen at random (fixed seed) with and without pressure, hands that drawing to the tool and compares the brush it reads with the
   true one. Nothing derived from the logos is written to disk except the error numbers. */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const here=__dirname,args=process.argv.slice(2),upd=args.includes('--update'),N=+((args.find(a=>a.startsWith('--n='))||'--n=4').slice(4));
const dir=path.resolve(args.find(a=>!a.startsWith('--'))||path.join(here,'images'));
const bfile=path.join(here,'truth-baseline.json');
/* the random brush depends only on the logo's name and the run number, so any subset of logos is compared with the same brushes */
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};const reseed=t=>{seed=7;for(const c of t)seed=(seed*31+c.charCodeAt(0))%2147483646+1;rnd();rnd();};
(async()=>{
  const b=await chromium.launch(),p=await b.newPage({viewport:{width:1280,height:900}}),errs=[];
  p.on('pageerror',e=>errs.push(e.message));
  await p.goto('file://'+(process.env.PAGE||path.join(here,'..','index.html')));
  const ready=()=>p.waitForFunction(()=>/^(جاهز|أُوقف|تعذ)/.test(document.querySelector('#status').textContent),null,{timeout:600000});
  if(process.env.KNOBS)await p.evaluate(k=>Object.assign(window,JSON.parse(k)),process.env.KNOBS);
  await ready();
  const sources=[['demo',null]];
  if(fs.existsSync(dir))for(const f of fs.readdirSync(dir).filter(f=>/\.(png|jpe?g)$/i.test(f)).sort())sources.push([f,path.join(dir,f)]);
  const rows=[];
  for(const[name,file]of sources){
    if(file){await p.setInputFiles('#file',file);await p.waitForTimeout(300);await ready();}
    else{await p.click('#demo');await p.waitForTimeout(300);await ready();}
    /* the movements: spines only, in the tool's own pixel frame */
    const sk=await p.evaluate(()=>({W:__fsh.W,H:__fsh.H,size:__fsh.brush.size,s:__fsh.strokes.filter(s=>s.pts.length>4).map(s=>({pts:s.pts.map(q=>q.slice()),pp:s.pp.slice()}))}));
    if(!sk.s.length)continue;
    for(let k=0;k<N;k++){reseed(name+'#'+k);
      const br={ang:+(-60+rnd()*140).toFixed(1),round:+(.05+rnd()*.45).toFixed(3),size:+(sk.size*(.7+rnd()*.6)).toFixed(1)},press=k%2===1;
      /* runs 2 and 3 of every four use a second brush, as a designer does for marks or a tagline: the shortest third of the strokes,
         smaller, at another angle and roundness */
      const two=k%4>=2,br2=two?{ang:+(br.ang+(rnd()<.5?-1:1)*(15+rnd()*25)).toFixed(1),round:+(.05+rnd()*.45).toFixed(3),size:+(br.size*(.4+rnd()*.3)).toFixed(1)}:null;
      await p.evaluate(({sk,br,press,br2})=>{const c=document.createElement('canvas');c.width=sk.W;c.height=sk.H;const x=c.getContext('2d');
        x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#111';const F=__fshF;
        const len=s=>{const g=F.sampleStroke({pts:s.pts,pp:s.pp},3);return g[g.length-1].s;},L=sk.s.map(len),cut=br2?L.slice().sort((a,b)=>a-b)[Math.floor(L.length/3)]:-1;
        const truth=[];sk.s.forEach((s,i)=>{const b=br2&&L[i]<cut?br2:br,pp=press?s.pp.map((v,i,a)=>Math.min(1.3,.35+.65*Math.sin(Math.PI*(i+.5)/a.length))):s.pp.map(()=>1);
          const g=F.sampleStroke({pts:s.pts,pp},1);x.fill(new Path2D(F.strokeD(g,b,true)));truth.push({b,g:g.filter((_,j)=>j%3===0).map(o=>[o.x,o.y])});});
        window.__truth=truth;loadImage(c,br);},{sk,br,press:press,br2});
      await p.waitForTimeout(300);await ready();
      const r=await p.evaluate(()=>{const st=__fsh,F=__fshF,c=st.crop,T=__truth.map(t=>({b:{...t.b,size:t.b.size*c.T},g:t.g.map(q=>[(q[0]-c.sx)*c.T,(q[1]-c.sy)*c.T])}));
        /* every stroke the tool drew is matched to the true stroke under it; its brush is compared with that stroke's true brush, weighted by length */
        let wa=0,wr=0,wz=0,W=0;const A=[],Rr=[],Z=[];
        for(const s of st.strokes){const g=F.sampleStroke(s,3),len=g[g.length-1].s||1,m=g[g.length>>1];let best=null,bd=1e18;
          for(const t of T)for(const q of t.g){const d=(q[0]-m.x)**2+(q[1]-m.y)**2;if(d<bd){bd=d;best=t;}}
          const b=F.BR(s),tb=best.b,da=Math.abs(((b.ang-tb.ang)%180+270)%180-90),dr=Math.abs(Math.log(b.round/tb.round)),dz=Math.abs(Math.log(b.size/tb.size));
          A.push([da,len]);Rr.push([dr,len]);Z.push([dz,len]);}
        const wmed=a=>{a.sort((x,y)=>x[0]-y[0]);const tot=a.reduce((t,x)=>t+x[1],0);let acc=0;for(const x of a){acc+=x[1];if(acc>=tot/2)return x[0];}return 0;};
        return {b:{...st.brush},gt:st.gt,iou:st.iou,ill:st.iouIll,fit:st.fit,method:st.method,nBrush:F.brushes().length,nTrue:new Set(__truth.map(t=>JSON.stringify(t.b))).size,
          sA:wmed(A),sR:Math.exp(wmed(Rr))-1,sZ:Math.exp(wmed(Z))-1};});
      const g=r.gt,da=Math.abs(((r.b.ang-g.ang)%180+270)%180-90),dr=Math.abs(r.b.round/g.round-1),ds=Math.abs(r.b.size/g.size-1);
      const row={src:name,press,true:{ang:g.ang,round:g.round,size:g.size},read:{ang:+r.b.ang.toFixed(1),round:r.b.round,size:+r.b.size.toFixed(1)},
        angErr:+da.toFixed(1),roundErr:+(dr*100).toFixed(1),sizeErr:+(ds*100).toFixed(1),iou:+(r.iou*100).toFixed(1),ill:+(r.ill*100).toFixed(1),method:r.method,fitRound:r.fit&&r.fit.round,two,brushes:r.nBrush,trueBrushes:r.nTrue,strokeAngErr:+r.sA.toFixed(1),strokeRoundErr:+(r.sR*100).toFixed(1),strokeSizeErr:+(r.sZ*100).toFixed(1)};
      rows.push(row);console.log(name.padEnd(16),press?'press':'fixed',`angle ${g.ang}→${row.read.ang} (${row.angErr}°)`,`round ${g.round}→${row.read.round} (${row.roundErr}%)`,`size ${row.sizeErr}%`,`iou ${row.iou}`,`brushes ${r.nBrush}/${r.nTrue}`,`per-stroke: angle ${row.strokeAngErr}° round ${row.strokeRoundErr}% size ${row.strokeSizeErr}%`);
    }
  }
  await b.close();
  const med=a=>{const s=a.slice().sort((x,y)=>x-y);return s.length?s[s.length>>1]:null;};
  const sum={runs:rows.length,angErrMedian:med(rows.map(r=>r.angErr)),roundErrMedian:med(rows.map(r=>r.roundErr)),sizeErrMedian:med(rows.map(r=>r.sizeErr)),
    angOk:rows.filter(r=>r.angErr<2).length,roundOk:rows.filter(r=>r.roundErr<5).length,sizeOk:rows.filter(r=>r.sizeErr<5).length,
    strokeAngErrMedian:med(rows.map(r=>r.strokeAngErr)),strokeRoundErrMedian:med(rows.map(r=>r.strokeRoundErr)),strokeSizeErrMedian:med(rows.map(r=>r.strokeSizeErr)),
    brushCountOk:rows.filter(r=>r.brushes===r.trueBrushes).length,brushCountMean:+(rows.reduce((t,r)=>t+r.brushes,0)/rows.length).toFixed(1)};
  console.log('summary',JSON.stringify(sum));
  if(errs.length){console.error('page errors:',errs);process.exitCode=1;}
  if(upd){fs.writeFileSync(bfile,JSON.stringify({summary:sum,rows},null,1)+'\n');return;}
  if(fs.existsSync(bfile)){const o=JSON.parse(fs.readFileSync(bfile,'utf8')).summary;let bad=0;
    for(const k of['angErrMedian','roundErrMedian','sizeErrMedian','strokeAngErrMedian','strokeRoundErrMedian','strokeSizeErrMedian'])if(o[k]!=null)if(sum[k]>o[k]*1.25+.5){bad++;console.error(`WORSE ${k}: ${o[k]} → ${sum[k]}`);}
    console.log(bad?`${bad} regression(s)`:'no regression');if(bad)process.exitCode=1;}
})();
