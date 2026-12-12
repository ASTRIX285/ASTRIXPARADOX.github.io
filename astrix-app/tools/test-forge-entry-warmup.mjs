// Forge entry warm-up (12 Dec 2026). The Destiny 2 landing page (/tools/destiny-2/) warms Journey once it
// has painted and the browser is idle, and "Enter The Forge" opens Journey directly.
//   - Never signed in on this browser: no request to the Worker at all.
//   - Signed out (the Worker says sign in again): no redirect and no page data request.
//   - Signed in (test fixture, no real account): one session check and one Journey page request, then
//     Journey opens on what is cached: no second session check, no second Journey request, and the
//     entry loader starts from the stage the warm-up reached, not from 0.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve,extname,sep,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?`${process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES}/playwright`:'playwright');
const root=resolve(fileURLToPath(new URL('../../',import.meta.url)));
const {warlockInventoryFixture,routeWarlockFixture}=await import(pathToFileURL(join(root,'astrix-app/tools/fixtures/warlock-inventory-fixture.mjs')).href);
const fixture=await warlockInventoryFixture(root);
const AUTH='https://auth.astrixparadox.com';
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
  const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=resolve(root,'.'+path+(path.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  try{res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin=`http://127.0.0.1:${server.address().port}`,art=await readFile(resolve(root,'img/ax-logo-160.webp'));
const landing=await readFile(resolve(root,'tools/destiny-2/index.html'),'utf8');
assert.match(landing,/class="btn-primary ax-btn-dial" data-dial="arrow" href="\/astrix-app\/pages\/journey\/">Enter The Forge<\/a>/,'Enter The Forge opens Journey directly');
assert.doesNotMatch(landing,/tool-intro/,'No tool-intro hop from the landing page');
assert.match(landing,/<script type="module" src="\/astrix-app\/shared\/forge-entry-warmup\.mjs\?v=[0-9a-f]{10}"><\/script>/,'The landing page loads the warm-up');
assert.doesNotMatch(landing,/speculationrules/,'The landing page does not prerender Journey (the entry loader would be done before it is seen)');
let browser;
const SEEN=()=>{try{localStorage.setItem('astrix:bungie-page-check:v1:fixture','{"at":1}');}catch{}};
async function open({seen=false,signedOut=false}={}){
  const context=await browser.newContext({viewport:{width:1280,height:800}});
  const calls=[];
  if(signedOut){
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.origin===AUTH)calls.push(url.pathname);
      if(url.origin===AUTH&&url.pathname==='/session')return route.fulfill({status:401,contentType:'application/json',headers:{'access-control-allow-origin':origin,'access-control-allow-credentials':'true'},body:JSON.stringify({authenticated:false,error:'bungie_reauthentication_required'})});
      return route.abort();
    });
  }else{
    await routeWarlockFixture({route:(pattern,handler)=>context.route(pattern,handler)},{origin,fixture,art});
    context.on('request',request=>{const url=new URL(request.url());if(url.origin===AUTH)calls.push(url.pathname);});
  }
  if(seen)await context.addInitScript(SEEN);
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/tools/destiny-2/',{waitUntil:'load'});
  const result=await page.waitForFunction(()=>window.FORGE_ENTRY_WARMUP,null,{timeout:10000}).then(()=>page.evaluate(()=>window.FORGE_ENTRY_WARMUP));
  return {context,page,calls,errors,result};
}
try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{})});

  const fresh=await open();
  assert.equal(fresh.result,'signed-out');assert.deepEqual(fresh.calls,[],'Never signed in here: no Worker request at all');
  assert.equal(await fresh.page.evaluate(()=>typeof window.ForgeLoader),'undefined','The landing page mounts no loader');
  assert.deepEqual(fresh.errors,[]);await fresh.context.close();
  console.log('FORGE_ENTRY_WARMUP_NEVER_SIGNED_IN=PASS');

  const out=await open({seen:true,signedOut:true});
  assert.equal(out.result,'signed-out');assert.deepEqual(out.calls,['/session'],'Signed out: one session check, no page data');
  assert.equal(new URL(out.page.url()).pathname,'/tools/destiny-2/','Signed out: never redirected to sign-in from the landing page');
  assert.equal(await out.page.evaluate(()=>sessionStorage.getItem('astrix:forge-entry-progress:v1')),null,'Signed out: no progress is handed on');
  assert.deepEqual(out.errors,[]);await out.context.close();
  console.log('FORGE_ENTRY_WARMUP_SIGNED_OUT_NO_REDIRECT=PASS');

  const warm=await open({seen:true});
  assert.equal(warm.result,'ready');
  assert.deepEqual(warm.calls.filter(path=>path==='/session'||path.startsWith('/bungie/page/')),['/session','/bungie/page/journey'],'Signed in: one session check and the Journey page, nothing else prepared');
  assert.equal(JSON.parse(await warm.page.evaluate(()=>sessionStorage.getItem('astrix:forge-entry-progress:v1'))).percent,72,'The warm-up hands on the stage it reached');
  const before=warm.calls.length;
  await warm.page.addInitScript(()=>{
    window.__firstPct=null;
    new MutationObserver(()=>{const pct=document.querySelector('.apx-gate .apx-pct');if(pct&&window.__firstPct===null)window.__firstPct=pct.textContent;}).observe(document,{subtree:true,childList:true,characterData:true});
  });
  await Promise.all([warm.page.waitForURL('**/astrix-app/pages/journey/'),warm.page.click('.landing-actions .btn-primary')]);
  await warm.page.waitForFunction(()=>window.ForgeLoader?.completed===true,null,{timeout:30000});
  const journeyCalls=warm.calls.slice(before);
  assert.ok(!journeyCalls.includes('/session'),`Journey reuses the warmed session: ${journeyCalls.join(', ')}`);
  assert.ok(!journeyCalls.includes('/bungie/page/journey'),`Journey reuses the warmed page: ${journeyCalls.join(', ')}`);
  const first=parseInt(await warm.page.evaluate(()=>window.__firstPct),10);
  assert.ok(first>=72,`The entry loader starts where the warm-up got to (${first}%), not 0`);
  assert.deepEqual(warm.errors,[]);await warm.context.close();
  console.log('FORGE_ENTRY_WARMUP_HANDOFF=PASS journey reused the session and page, loader started at '+first+'%');
}finally{await browser?.close();await new Promise(done=>server.close(done));}
