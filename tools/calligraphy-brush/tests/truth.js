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
      await p.evaluate(({sk,br,press})=>{const c=document.createElement('canvas');c.width=sk.W;c.height=sk.H;const x=c.getContext('2d');
        x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#111';const F=__fshF;
        for(const s of sk.s){const pp=press?s.pp.map((v,i,a)=>Math.min(1.3,.35+.65*Math.sin(Math.PI*(i+.5)/a.length))):s.pp.map(()=>1);
          x.fill(new Path2D(F.strokeD(F.sampleStroke({pts:s.pts,pp},1),br,true)));}
        loadImage(c,br);},{sk,br,press});
      await p.waitForTimeout(300);await ready();
      const r=await p.evaluate(()=>({b:{...__fsh.brush},gt:__fsh.gt,iou:__fsh.iou,ill:__fsh.iouIll,fit:__fsh.fit,method:__fsh.method,mi:__fsh.methodIou}));
      const g=r.gt,da=Math.abs(((r.b.ang-g.ang)%180+270)%180-90),dr=Math.abs(r.b.round/g.round-1),ds=Math.abs(r.b.size/g.size-1);
      const row={src:name,press,true:{ang:g.ang,round:g.round,size:g.size},read:{ang:+r.b.ang.toFixed(1),round:r.b.round,size:+r.b.size.toFixed(1)},
        angErr:+da.toFixed(1),roundErr:+(dr*100).toFixed(1),sizeErr:+(ds*100).toFixed(1),iou:+(r.iou*100).toFixed(1),ill:+(r.ill*100).toFixed(1),method:r.method,fitRound:r.fit&&r.fit.round};
      rows.push(row);console.log(name.padEnd(16),press?'press':'fixed',`angle ${g.ang}→${row.read.ang} (${row.angErr}°)`,`round ${g.round}→${row.read.round} (${row.roundErr}%)`,`size ${row.sizeErr}%`,`iou ${row.iou} ill ${row.ill}`,r.method,'fit',r.fit&&r.fit.round,r.mi?JSON.stringify(r.mi):'');
    }
  }
  await b.close();
  const med=a=>{const s=a.slice().sort((x,y)=>x-y);return s.length?s[s.length>>1]:null;};
  const sum={runs:rows.length,angErrMedian:med(rows.map(r=>r.angErr)),roundErrMedian:med(rows.map(r=>r.roundErr)),sizeErrMedian:med(rows.map(r=>r.sizeErr)),
    angOk:rows.filter(r=>r.angErr<2).length,roundOk:rows.filter(r=>r.roundErr<5).length,sizeOk:rows.filter(r=>r.sizeErr<5).length};
  console.log('summary',JSON.stringify(sum));
  if(errs.length){console.error('page errors:',errs);process.exitCode=1;}
  if(upd){fs.writeFileSync(bfile,JSON.stringify({summary:sum,rows},null,1)+'\n');return;}
  if(fs.existsSync(bfile)){const o=JSON.parse(fs.readFileSync(bfile,'utf8')).summary;let bad=0;
    for(const k of['angErrMedian','roundErrMedian','sizeErrMedian'])if(sum[k]>o[k]*1.25+.5){bad++;console.error(`WORSE ${k}: ${o[k]} → ${sum[k]}`);}
    console.log(bad?`${bad} regression(s)`:'no regression');if(bad)process.exitCode=1;}
})();
