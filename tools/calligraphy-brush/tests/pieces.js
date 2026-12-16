/* The piece engine's page on its own sample (a word it draws in Reem Kufi), and on any logos given: no page error, the word written,
   every letter of the sample's word made from its pieces, copies offered.
   node tests/pieces.js [logo=text ...]   (logos are looked up in tests/images) */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),http=require('http');
const DIR=path.resolve(__dirname,'..'),LOGOS=process.argv.slice(2);
const types={'.html':'text/html','.js':'text/javascript','.woff2':'font/woff2'};
const srv=http.createServer((q,r)=>{const f=path.join(DIR,decodeURIComponent(q.url.split('?')[0]));
  if(!f.startsWith(DIR)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}
  r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r);});
srv.listen(0,async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:400,height:900}}),errs=[];let bad=0;
  p.on('pageerror',e=>errs.push(e.message));
  const wait=()=>p.waitForFunction(()=>/^(كُتبت|تعذّر|رُفع)/.test(document.querySelector('#status').textContent),null,{timeout:300000});
  const clear=()=>p.evaluate(()=>{document.querySelector('#status').textContent='';});
  const word=()=>p.evaluate(()=>{const w=window.piecesPage.word;return w?w.letters.map(l=>l.ch+':'+(l.variants[l.pick]||'')):[];});
  await p.goto(`http://localhost:${srv.address().port}/pieces.html`);await wait();
  let st=await p.textContent('#status');const L=await word();
  await p.waitForFunction(()=>document.querySelectorAll('#copies .thumb').length>0,null,{timeout:120000}).catch(()=>{});
  const copies=await p.$$eval('#copies .thumb',e=>e.length),sw=await p.evaluate(()=>document.documentElement.scrollWidth);
  const ok=st.startsWith('كُتبت')&&L.length===9&&L.every(l=>!/:ref:[^*]|:latin/.test(l))&&copies>0&&sw<=400;
  console.log(ok?'ok  ':'FAIL','sample',L.join(' '),'| copies',copies,'| width',sw);if(!ok){bad++;console.log('    ',st);}
  for(const a of LOGOS){const[f,t]=a.split('='),fn=path.join(DIR,'tests/images',f);if(!fs.existsSync(fn)){console.log('skip',f);continue;}
    await clear();await p.setInputFiles('#file',fn);await wait();await p.fill('#ltext',t);await clear();await p.click('#go');await wait();
    st=await p.textContent('#status');const good=st.startsWith('كُتبت');if(!good)bad++;console.log(good?'ok  ':'FAIL',f,st.slice(0,90));}
  if(errs.length){bad++;console.log('page errors',errs);}
  console.log(bad?`${bad} failed`:'all passed');await b.close();srv.close();process.exit(bad?1:0);});
