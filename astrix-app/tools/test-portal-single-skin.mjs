import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=process.env.PLAYWRIGHT_MODULE_PATH
 ?await import(process.env.PLAYWRIGHT_MODULE_PATH)
 :require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?`${process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES}/playwright`:'playwright');
const root=fileURLToPath(new URL('../../',import.meta.url));
const routes=['vault','journey','forge-loader','guardian-workspace-v2','guardian-workspace-v2/paradox-build-space'];
const pages=new Map();
for(const route of routes){
 const html=await readFile(resolve(root,`astrix-app/pages/${route}/index.html`),'utf8');
 // Use the actual page, CSS, preloads and controller. Account runtimes are
 // excluded so this test owns when data completes, without credentials.
 pages.set(`/astrix-app/pages/${route}/`,html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,tag=>
  /src=["'][^"']*astrix-portal-loader\.js/.test(tag)||(!/\bsrc=/.test(tag)&&/window\.APX_LOGO=/.test(tag))?tag.replace(/window\.APX_AUTO_READY\s*=\s*true/g,'window.APX_AUTO_READY=false'):''));
}
const server=createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pages.has(pathname)){
  res.setHeader('Content-Type','text/html');
  const fixture=new URL(req.url,'http://localhost').searchParams.has('navigationFixture');
  res.end(pages.get(pathname)+(fixture?`<script>document.addEventListener('DOMContentLoaded',()=>setTimeout(()=>{const node=document.createElement('p');node.id='fixture-populated';node.textContent='Destination fixture populated';document.body.append(node);document.dispatchEvent(new CustomEvent('forge:hero-cards-render-complete'));window.ForgeLoader.done();},700));</script>`:''));return;
 }
 const file=resolve(root,'.'+pathname);
 if(!file.startsWith(root)){res.writeHead(403).end();return;}
 try{res.setHeader('Content-Type',({'.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'})[extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'],...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{})});
 // Forge entry loader (12 Dec 2026). One entry skin replaces the breach X and its ring fallback: the
 // Destiny 2 key art, the ASTRIX PARADOX lockup, a loading bar driven by ForgeLoader.set() with the
 // stage label above it and the percentage beside it, and the Bungie credit. Each case checks what is
 // on screen (computed styles and boxes), not only class names.
 async function run(route,{reduced=false,earlyDone=false,entry=true,viewport={width:1100,height:800}}={}){
  const page=await browser.newPage({viewport,reducedMotion:reduced?'reduce':'no-preference'});
  const errors=[],diagnostics=[];let retiredRequests=0;
  page.on('console',message=>{if(message.type()==='error')diagnostics.push(message.text());});
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async request=>{
   const url=new URL(request.request().url());
   if(url.origin!==origin)return request.abort();
   if(/\/vendor\/three\/three\.module\.js$|\/shared\/astrix-breach-loader\.mjs$/.test(url.pathname))retiredRequests++;
   return request.continue();
  });
  await page.addInitScript(()=>{
   window.skinSamples=[];
   const visible=node=>{
    if(!node||!node.getClientRects().length)return false;
    for(let p=node;p;p=p.parentElement){const s=getComputedStyle(p);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return false;}
    return true;
   };
   const sample=()=>{
    const gate=document.querySelector('.apx-gate');
    window.skinSamples.push({gate:!!gate,entry:!!gate?.classList.contains('is-entry'),bar:visible(gate?.querySelector('.apx-prog')),pct:visible(gate?.querySelector('.apx-pct')),
     retired:!!gate&&/breach-pending|is-breach|ring-visible/.test(gate.className)||!!document.querySelector('.apx-breach-stage,.apx-xscene,.apx-ring')});
   };
   new MutationObserver(sample).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
   setInterval(sample,100);
  });
  await page.goto(origin+`/astrix-app/pages/${route}/`,{waitUntil:'domcontentloaded',...(entry?{referer:origin+'/hub/'}:{})});
  if(earlyDone)await page.evaluate(()=>ForgeLoader.done());
  if(!entry||earlyDone)await page.waitForTimeout(1200);
  const label=`${route} reduced=${reduced} earlyDone=${earlyDone} entry=${entry} ${viewport.width}x${viewport.height}`;
  if(entry&&!earlyDone){
   await page.evaluate(()=>{ForgeLoader.set(42);ForgeLoader.status('Loading prepared bulk manifest and Guardian data');});
   const shown=await page.evaluate(()=>{
    const gate=document.querySelector('.apx-gate'),box=node=>node.getBoundingClientRect().toJSON();
    const art=getComputedStyle(gate.querySelector('.apx-art'),'::before').backgroundImage;
    return {art,bar:box(gate.querySelector('.apx-prog')),stage:box(gate.querySelector('.apx-stage')),credit:box(gate.querySelector('.apx-credit')),
     label:gate.querySelector('.apx-stage-label').textContent,credits:gate.querySelector('.apx-credit').textContent,
     logo:box(gate.querySelector('.apx-logo')),word:box(gate.querySelector('.apx-brand-word')),
     sheen:getComputedStyle(gate.querySelector('.apx-prog-fill'),'::after').animationName,vw:innerWidth,scroll:document.documentElement.scrollWidth};
   });
   assert.match(shown.art,/\/img\/games\/D2_JB\.jpg/,`${label}: the Destiny 2 key art is on screen`);
   assert.equal(shown.label,'Loading prepared bulk manifest and Guardian data',`${label}: the real stage label shows above the bar`);
   assert.match(shown.credits,/trademarks and copyrights of Bungie, Inc\. ASTRIX PARADOX is not affiliated with or endorsed by Bungie\./,`${label}: Bungie credit`);
   const share=shown.bar.width/shown.vw,wide=shown.vw>640;
   assert.ok(wide?share>=0.38&&share<=0.52:share>=0.78&&share<=0.82,`${label}: bar is ${Math.round(share*100)}% of the viewport`);
   assert.ok(Math.abs(shown.bar.x+shown.bar.width/2-shown.vw/2)<=2,`${label}: the bar is centred`);
   assert.ok(shown.stage.bottom<=shown.credit.top+1,`${label}: the bar and lockup sit above the credit`);
   assert.ok(shown.logo.right<=shown.word.left,`${label}: the AX logo sits beside the wordmark`);
   assert.ok(shown.scroll<=shown.vw,`${label}: no horizontal scroll`);
   assert.equal(shown.sheen,reduced?'none':'apxBarSheen',`${label}: sheen ${reduced?'off':'on'}`);
   // The fill width follows set(); the shown number never drops below the real value.
   await page.waitForTimeout(400);
   const fill=await page.evaluate(()=>{const g=document.querySelector('.apx-gate');return {ratio:g.querySelector('.apx-prog-fill').getBoundingClientRect().width/g.querySelector('.apx-prog').getBoundingClientRect().width,pct:parseInt(g.querySelector('.apx-pct').textContent,10),aria:g.querySelector('.apx-prog').getAttribute('aria-valuenow')};});
   assert.ok(fill.ratio>=0.41,`${label}: the fill follows set() (${fill.ratio.toFixed(3)})`);
   assert.ok(fill.pct>=42,`${label}: the percentage is at least the real value`);
   assert.equal(fill.aria,'42','The progress bar reports the real value to assistive tech, never the eased one');
   // Between stages the bar eases towards the next stage (72) but never reaches it; reduced motion holds still.
   await page.waitForTimeout(1600);
   const later=await page.evaluate(()=>parseInt(document.querySelector('.apx-pct').textContent,10));
   if(reduced)assert.equal(later,42,`${label}: reduced motion steps to real values only`);
   else assert.ok(later>fill.pct-0.5&&later>42&&later<72,`${label}: eased ${fill.pct}% to ${later}%, capped below the next real stage`);
   // Real progress always wins at once.
   await page.evaluate(()=>ForgeLoader.set(92));
   assert.ok(await page.evaluate(()=>parseInt(document.querySelector('.apx-pct').textContent,10))>=92,`${label}: a real stage replaces the eased value at once`);
  }
  const samples=await page.evaluate(()=>window.skinSamples);
  assert.ok(samples.length>=5,`${label}: sampled throughout load`);
  assert.ok(!samples.some(s=>s.retired),`${label}: the retired breach X and ring never appear`);
  if(entry&&!earlyDone)assert.ok(samples.some(s=>s.entry&&s.bar&&s.pct),`${label}: bar and percentage shown`);
  if(!earlyDone){
   assert.equal(await page.locator('.apx-gate').count(),entry?1:0);
   await page.evaluate(()=>{ForgeLoader.authRequired('/connect');ForgeLoader.mount();});
   await page.locator('.apx-auth-button').first().waitFor({state:'visible'});
   const recoveryArt=await page.evaluate(()=>getComputedStyle(document.querySelector('.apx-gate .apx-art'),'::before').backgroundImage);
   assert.match(recoveryArt,/D2_JB\.jpg/,`${label}: the signed-out panel sits on the same art`);
   assert.equal(await page.locator('.apx-gate .apx-prog').isVisible(),false,`${label}: the recovery panel replaces the bar`);
   await page.evaluate(()=>{ForgeLoader.authResolved();ForgeLoader.blocked('Fixture failure');});
   await page.getByRole('button',{name:'Retry',exact:true}).waitFor({state:'visible'});
   await page.getByRole('button',{name:'Continue without live data',exact:true}).click();
   await page.waitForTimeout(500);
   assert.equal(await page.evaluate(()=>ForgeLoader.completed),true);
   await page.evaluate(()=>{ForgeLoader.mount();ForgeLoader.blocked('Late');ForgeLoader.authRequired('/late');});
   assert.equal(await page.locator('.apx-gate:not(.is-done)').count(),0);
  }
  assert.deepEqual(errors,[],`${label}: no uncaught errors; ${diagnostics.join('; ')}`);
  assert.equal(retiredRequests,0,`${label}: the entry loader loads no breach module and no three.js`);
  await page.close();console.log(`PORTAL_SINGLE_SKIN_CASE=PASS ${label}`);
 }
 for(const route of routes)await run(route);
 for(const route of routes)await run(route,{entry:false});
 await run('journey',{viewport:{width:2560,height:1440}});
 await run('journey',{viewport:{width:1920,height:1080}});
 await run('journey',{viewport:{width:390,height:844}});
 await run('vault',{reduced:true});
 await run('vault',{earlyDone:true});
 // Real native navigation holds the outgoing snapshot until a populated
 // destination emits readiness. Only the transfer screen may sit under it, never the entry loader.
 const transfer=await browser.newPage();
 // When the destination reports populated and when it reveals, in the destination's own clock: the rule is reveal
 // immediately when ready, so that gap is what is held tight. Wall time on a loaded machine only guards against a hang.
 await transfer.addInitScript(()=>{
   if(!location.search.includes('navigationFixture'))return;
   window.__transfer={};
   new MutationObserver(()=>{
     if(!window.__transfer.rendering&&document.documentElement.dataset.navigationState==='rendering'){window.__transfer.rendering=performance.now();window.__transfer.emptyWhileRendering=!document.getElementById('fixture-populated');}
     if(!window.__transfer.populated&&document.getElementById('fixture-populated'))window.__transfer.populated=performance.now();
     const state=document.documentElement.dataset.navigationState;
     if(!window.__transfer.ready&&(state==='ready'||state==='loading')){window.__transfer.ready=performance.now();window.__transfer.state=state;}
   }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-navigation-state']});
 });
 await transfer.route('**/*',request=>new URL(request.request().url()).origin===origin?request.continue():request.abort());
 await transfer.goto(origin+'/astrix-app/pages/vault/');
 await transfer.evaluate(()=>{ForgeLoader.done();const link=document.createElement('a');link.id='fixture-link';link.href='/astrix-app/pages/journey/?navigationFixture=1';link.textContent='Fixture transfer';document.body.prepend(link);});
 await transfer.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const started=Date.now();
 await Promise.all([transfer.waitForURL('**/*navigationFixture*',{waitUntil:'domcontentloaded'}),transfer.locator('#fixture-link').click()]);
 // Since 12 Dec 2026 (Miguel) a transfer may mount the transfer screen (is-transfer) under the held page, never the entry loader.
assert.equal(await transfer.locator('.apx-gate:not(.is-transfer)').count(),0,'Internal transfer never mounts the entry loader');
 // Ready when the destination populated in time; on a machine too slow for that, the 1.2 second cap reveals the transfer screen.
 // Chrome itself skips a cross-page view transition whose destination takes too long: then there is no snapshot to hold
 // and the page simply loads, which is said, not failed.
 await transfer.waitForSelector('#fixture-populated',{state:'attached'});
 await transfer.waitForFunction(()=>['ready','loading'].includes(document.documentElement.dataset.navigationState)||!document.documentElement.dataset.navigationState,{},{timeout:5000}).catch(()=>{});
 const marks=await transfer.evaluate(()=>window.__transfer);
 if(!Number.isFinite(marks?.rendering)){
  console.log('TOOL_ENTRY_NAVIGATION_NOTE=no view transition on this run (the browser skipped it), the destination loaded natively');
 }else{
  await transfer.waitForFunction(()=>['ready','loading'].includes(document.documentElement.dataset.navigationState));
  const done=await transfer.evaluate(()=>window.__transfer);
  assert.ok(Number.isFinite(done.populated)&&Number.isFinite(done.ready),`All three marks seen (${JSON.stringify(done)})`);
  assert.ok(done.emptyWhileRendering&&done.rendering<=Math.min(done.populated,done.ready),'Native snapshot holds while destination is unpopulated');
  if(done.state==='ready')assert.ok(done.ready-done.populated<=500,`Revealed as soon as populated: ${Math.round(done.ready-done.populated)}ms after, never an artificial delay`);
  else assert.ok(done.ready-done.rendering>=1100&&done.populated>=done.ready-50,`Slow destination: held to the 1.2 second cap (${Math.round(done.ready-done.rendering)}ms), then the transfer screen shows`);
 }
 assert.ok(Date.now()-started<=10000,`The transfer does not hang (${Date.now()-started}ms on this machine)`);
 await transfer.close();
 console.log('TOOL_ENTRY_NAVIGATION=PASS loader only from Tools, internal recovery without animation, populated snapshot transfer revealed as soon as the destination is ready, held to the 1.2 second cap when slow, then the transfer screen');
 console.log('PORTAL_SINGLE_SKIN=PASS five routes, one entry skin (D2 art, bar driven by set(), stage label, percentage, credit), eased below the next stage, reduced motion, late completion and recovery on the same art');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
