/* The line engine's page: opens with no error, and on each logo given writes the word or says plainly, in Arabic, why not; a word
   written must also come out as an SVG whose path covers the engine's picture (IoU at least 95%).
   node tests/lines.js [logo[=logo word][@font id] ...]      (logos are looked up in tests/images, which git does not keep)
   A logo may have a file beside it, <logo>.check.json, with hand measurements of it in its pixels:
   {"text": "...", "font": "...", "want": {"T": [value, tolerance], ...}, "letters": n} - the reading must be within each tolerance, and
   that many letters must all be made from the logo's parts. Like the logos, these files stay out of git. */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),http=require('http');
const DIR=path.resolve(__dirname,'..'),ARGS=process.argv.slice(2),WORD=process.env.WORD||'عروس البحر';
const types={'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'};
const srv=http.createServer((q,r)=>{const f=path.join(DIR,decodeURIComponent(q.url.split('?')[0]));
  if(!f.startsWith(DIR)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}
  r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r);});
srv.listen(0,async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:400,height:900}}),errs=[];let bad=0;
  p.on('pageerror',e=>errs.push(e.message));
  await p.goto(`http://localhost:${srv.address().port}/lines.html`);await p.waitForTimeout(300);
  const sw0=await p.evaluate(()=>document.documentElement.scrollWidth);
  console.log(sw0<=400?'ok  ':'FAIL','empty page, width',sw0);if(sw0>400)bad++;
  for(const a of ARGS){const m=a.match(/^([^=@]+)(?:=([^@]*))?(?:@(.+))?$/),f=m[1],fn=path.join(DIR,'tests/images',f);
    if(!fs.existsSync(fn)){console.log('skip',f);continue;}
    const cf=fn.replace(/\.[^.]+$/,'')+'.check.json',chk=fs.existsSync(cf)?JSON.parse(fs.readFileSync(cf,'utf8')):null;
    const text=m[2]!=null?m[2]:chk&&chk.text||'',font=m[3]||chk&&chk.font||null;
    await p.evaluate(fo=>{const S=window.linesPage;S.font=fo;S.pick=null;document.querySelector('#status').textContent='';},font);
    await p.fill('#ltext',text);await p.fill('#word',WORD);await p.setInputFiles('#file',fn);
    await p.waitForFunction(()=>/^(كُتبت|تعذّر)/.test(document.querySelector('#status').textContent),null,{timeout:300000});
    const st=await p.textContent('#status');
    const r=await p.evaluate(()=>{const s=window.linesPage.s;if(!s)return null;const k=s.k,f=v=>+(v/k).toFixed(2),v=s.variants[s.pick];
      return{T:f(s.T),T2:f(s.T2),B:f(s.B),D:f(s.D),A:f(s.A),S:f(s.S),t:f(s.t),SL:+s.SL.toFixed(3),LG:f(s.LG),steps:s.steps.length,
        letters:v?v.out.built.map(x=>x.L.ch+(x.fromLogo?'':'*')).join(''):'',own:v?v.out.built.filter(x=>x.fromLogo).length:0,n:v?v.out.built.length:0,
        font:s.font&&s.font.name,parts:{teeth:s.teeth.length,gamma:!!s.gamma,kor:!!s.kor,tail:!!s.tailStem,bowl:!!s.bowlStem},
        // the SVG: its path filled at the working scale must cover the engine's picture (IoU)
        svg:v?(()=>{const g=LINES.toSVG(s,v.out),R=LINES.render(s,v.out),c=document.createElement('canvas');c.width=R.W;c.height=R.H;
          const x=c.getContext('2d');x.setTransform(k,0,0,k,0,0);x.fill(new Path2D(g.d),'evenodd');const a=x.getImageData(0,0,R.W,R.H).data;let i0=0,u=0;
          for(let i=0;i<R.W*R.H;i++){const A=a[4*i+3]>=128,B2=R.black.a[i]===1;if(A&&B2)i0++;if(A||B2)u++;}
          return{iou:+(i0/Math.max(1,u)).toFixed(3),loops:g.loops,button:!!document.querySelector('#svg')};})():null};});
    const sw=await p.evaluate(()=>document.documentElement.scrollWidth);
    let ok=st.startsWith('كُتبت')||st.startsWith('تعذّر')&&!/[A-Za-z]{3}/.test(st),why=[];   // a refusal says why in Arabic, never a program error
    if(sw>400){ok=false;why.push('width '+sw);}
    if(r&&r.svg&&(r.svg.iou<0.95||!r.svg.loops||!r.svg.button)){ok=false;why.push('SVG '+JSON.stringify(r.svg));}
    if(chk&&r){for(const[key,[want,tol]]of Object.entries(chk.want||{}))if(Math.abs(r[key]-want)>tol){ok=false;why.push(`${key} ${r[key]} (by hand ${want})`);}
      if(chk.letters&&(r.own!==r.n||r.n!==chk.letters)){ok=false;why.push(`letters from the logo ${r.own}/${r.n}`);}}
    if(!ok)bad++;
    console.log(ok?'ok  ':'FAIL',f,st.slice(0,110));
    if(r)console.log('     ',JSON.stringify(r));if(why.length)console.log('     ',why.join('; '));}
  if(errs.length){bad++;console.log('page errors',errs);}
  console.log(bad?`${bad} failed`:'all passed');await b.close();srv.close();process.exit(bad?1:0);});
