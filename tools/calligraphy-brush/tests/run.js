/* Regression check for the calligraphy brush tool.
   node tests/run.js [images-dir] [--update]
   Draws the built-in demo and every logo of baseline.json found in images-dir (default tests/images, kept out of git:
   the logos belong to their owners), then fails if any number drops more than TOL points below the baseline. */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const TOL=0.1,here=__dirname,args=process.argv.slice(2),upd=args.includes('--update');
const dir=path.resolve(args.find(a=>!a.startsWith('--'))||path.join(here,'images'));
const bfile=path.join(here,'baseline.json'),base=fs.existsSync(bfile)?JSON.parse(fs.readFileSync(bfile,'utf8')):{};
const pct=s=>s&&s!=='—'?parseFloat(s):null;
(async()=>{
  const b=await chromium.launch(),p=await b.newPage({viewport:{width:1280,height:900}}),errs=[];
  p.on('pageerror',e=>errs.push(e.message));
  await p.goto('file://'+path.join(here,'..','index.html'));
  const ready=()=>p.waitForFunction(()=>/^(جاهز|أُوقف|تعذ)/.test(document.querySelector('#status').textContent),null,{timeout:600000});
  const read=()=>p.evaluate(()=>({brush:document.querySelector('#iou').textContent,illustrator:document.querySelector('#iouI').textContent,
    corrected:document.querySelector('#fxIou').textContent,strokes:__fsh.strokes.length}));
  const res={};await ready();
  const one=async name=>{const r=await read();res[name]={brush:pct(r.brush),illustrator:pct(r.illustrator),corrected:pct(r.corrected),strokes:r.strokes};
    console.log(name.padEnd(18),JSON.stringify(res[name]));};
  await one('demo');
  const files=fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>/\.(png|jpe?g|webp)$/i.test(f)).sort():[];
  for(const f of files){if(!upd&&!base[f])continue;await p.setInputFiles('#file',path.join(dir,f));await p.waitForTimeout(300);await ready();await one(f);}
  await b.close();
  if(errs.length){console.error('page errors:',errs);process.exitCode=1;}
  if(upd){fs.writeFileSync(bfile,JSON.stringify(res,null,1)+'\n');console.log('baseline written:',Object.keys(res).length,'entries');return;}
  let bad=0,miss=0;
  for(const[k,v]of Object.entries(base)){const r=res[k];if(!r){miss++;continue;}
    for(const m of['brush','illustrator','corrected'])if(v[m]!=null&&(r[m]==null||r[m]<v[m]-TOL)){bad++;console.error(`DROP ${k} ${m}: ${v[m]} → ${r[m]}`);}}
  if(miss)console.log(`${miss} baseline logo(s) not found in ${dir}: put the test logos there to check them.`);
  console.log(bad?`${bad} regression(s)`:'no regression');if(bad)process.exitCode=1;
})();
