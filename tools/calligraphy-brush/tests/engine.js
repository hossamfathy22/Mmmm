/* The engine on its own: node tests/engine.js [images-dir]
   Loads tests/engine.html (the engine without its page) and analyses each logo of baseline.json found in images-dir (default
   tests/images), then compares the match, the Illustrator figure and the corrected shape with baseline.json, as tests/run.js does
   through the page. Shows that the engine does the whole analysis by itself. */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const TOL=0.1,here=__dirname,dir=path.resolve(process.argv[2]||path.join(here,'images'));
const base=JSON.parse(fs.readFileSync(path.join(here,'baseline.json'),'utf8'));
(async()=>{const b=await chromium.launch(),p=await b.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto('file://'+path.join(here,'engine.html'));let bad=0,n=0;
  for(const f of Object.keys(base).filter(k=>k!=='demo')){const fp=path.join(dir,f);if(!fs.existsSync(fp))continue;
    const data='data:image/'+(f.endsWith('png')?'png':'jpeg')+';base64,'+fs.readFileSync(fp).toString('base64');
    const r=await p.evaluate(u=>analyseWith(u),data);n++;
    const got={brush:+(r.iou*100).toFixed(1),illustrator:+(r.ill*100).toFixed(1),corrected:+((r.fixF??0)*100).toFixed(1),strokes:r.strokes.length};
    const v=base[f];for(const m of['brush','illustrator','corrected'])if(Math.abs(got[m]-v[m])>TOL){bad++;console.error(`DIFF ${f} ${m}: page ${v[m]}, engine alone ${got[m]}`);}
    console.log(f.padEnd(18),JSON.stringify(got));}
  await b.close();if(errs.length){console.error('page errors:',errs);process.exitCode=1;}
  console.log(n?(bad?`${bad} difference(s)`:`the engine alone gives the page's numbers on ${n} logos`):'no test logos found');if(bad)process.exitCode=1;})();
