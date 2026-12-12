// Tool transfer screen (design/forge-load-screens, Miguel 12 Dec 2026; replaces the X cover of 14 Oct).
// Moving between tool pages shows the same screen as the entry loader: the Destiny 2 key art from the
// first frame, then (if the wait passes 150 ms) the gate with the ASTRIX PARADOX lockup, the real stage
// label, the loading bar and its percentage, and the Bungie credit. The destination is never shown
// half-built: the cover stays until it reports ready. Real tool pages with fixture data (no account).
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,extname,sep,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=process.env.PLAYWRIGHT_MODULE_PATH
 ?await import(process.env.PLAYWRIGHT_MODULE_PATH)
 :require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?`${process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES}/playwright`:'playwright');

const root=resolve(fileURLToPath(new URL('../../',import.meta.url)));
const css=readFileSync(resolve(root,'astrix-app/shared/astrix-portal-loader.css'),'utf8');
const js=readFileSync(resolve(root,'astrix-app/shared/astrix-portal-loader.js'),'utf8');
const cover=css.slice(css.indexOf('html.apx-transfer::before{'),css.indexOf('@keyframes apxTransferIn'));
assert.match(cover,/url\("\/img\/games\/D2_JB\.jpg"\)/,'The first-frame cover paints the entry key art');
assert.doesNotMatch(css,/--apx-transfer-x|data:image\/svg\+xml/,'The X slabs are retired');
assert.doesNotMatch(css,/html\.apx-transfer::after/,'No separate notched label tab: the gate carries the stage label');
assert.match(css,/\.apx-gate\.is-transfer :is\(\.apx-stage,\.apx-credit\)\{animation:apxTransferIn \.18s ease \.15s both\}/,'Text and bar fade in only after 150 ms, so a fast move never flashes text');
assert.match(css,/html\.apx-transfer:has\(\.apx-gate\)::before\{display:none\}/,'The first-frame cover steps aside for the gate');
assert.match(js,/entryPortal\?'is-entry':internalTransfer\?'is-transfer':'is-recovery'/,'A transfer mounts the same gate as the entry loader');
assert.match(js,/function toRecovery\(\)\{if\(gate&&gate\.classList\.contains\('is-transfer'\)\)\{stopEasing\(\);gate\.classList\.remove\('is-transfer'\);gate\.classList\.add\('is-recovery'\);\}\}/,'A failed transfer becomes the still recovery screen');
assert.match(js,/var NAVIGATION_REVEAL_MS=1200,/,'A slow move holds the old page at most 1.2 s, then the transfer screen shows (no frozen gap before Builder)');
console.log('TRANSFER_SCREEN_SOURCE=PASS');

const {warlockInventoryFixture,routeWarlockFixture}=await import(pathToFileURL(join(root,'astrix-app/tools/fixtures/warlock-inventory-fixture.mjs')).href);
const fixture=await warlockInventoryFixture(root);
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
const server=createServer(async(req,res)=>{
 let path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(path.endsWith('/'))path+='index.html';
 const file=resolve(root,'.'+path);
 if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
 try{res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin=`http://127.0.0.1:${server.address().port}`,art=await readFile(resolve(root,'img/ax-logo-160.webp'));
const SESSION=()=>{try{localStorage.setItem('astrix:bungie-page-check:v1:fixture','{"at":1}');}catch{}};
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{})});
try{
 for(const [width,height,reducedMotion] of [[1600,900,'no-preference'],[390,844,'no-preference'],[1600,900,'reduce']]){
  const label=`${width}px ${reducedMotion}`;
  const context=await browser.newContext({viewport:{width,height},reducedMotion});
  await routeWarlockFixture({route:(pattern,handler)=>context.route(pattern,handler)},{origin,fixture,art});
  // Hold the Worker for a moment, as a slow connection would, so the transfer screen is on show.
  await context.route('https://auth.astrixparadox.com/**',async route=>{await new Promise(done=>setTimeout(done,2200));await route.fallback();});
  await context.addInitScript(SESSION);
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`${origin}/astrix-app/pages/vault/`,{referer:`${origin}/astrix-app/pages/journey/`,waitUntil:'commit'});
  // First frame: the html cover paints the key art before the body exists.
  await page.waitForFunction(()=>document.documentElement.classList.contains('apx-transfer'));
  const first=await page.evaluate(()=>getComputedStyle(document.documentElement,'::before').backgroundImage);
  assert.match(first,/D2_JB\.jpg/,`${label}: the first frame shows the key art`);
  assert.doesNotMatch(first,/svg/,`${label}: no X slabs`);
  await page.waitForTimeout(900);
  const shown=await page.evaluate(()=>{
   const gate=document.querySelector('.apx-gate'),box=s=>gate.querySelector(s)?.getBoundingClientRect(),fill=gate.querySelector('.apx-prog-fill');
   const bar=gate.querySelector('.apx-prog').getBoundingClientRect(),hit=document.elementFromPoint(bar.left+bar.width/2,bar.top+bar.height/2);
   return {cls:gate.className,opacity:getComputedStyle(gate.querySelector('.apx-stage')).opacity,onTop:Boolean(hit&&gate.contains(hit)),covered:document.documentElement.classList.contains('apx-transfer'),
    art:getComputedStyle(gate.querySelector('.apx-art'),'::before').backgroundImage,label:gate.querySelector('.apx-stage-label').textContent,
    pct:gate.querySelector('.apx-pct').textContent,bar:box('.apx-prog')?.width||0,credit:gate.querySelector('.apx-credit')?.textContent||'',
    logo:Boolean(gate.querySelector('.apx-logo')),sheen:getComputedStyle(fill,'::after').animationName,hscroll:document.documentElement.scrollWidth>innerWidth};
  });
  assert.match(shown.cls,/\bis-transfer\b/,`${label}: the transfer gate is up`);
  assert.doesNotMatch(shown.cls,/\bis-entry\b|\bis-recovery\b/,`${label}: not the entry or recovery state`);
  assert.equal(shown.opacity,'1',`${label}: the bar is shown once the wait passes 150 ms`);
  assert.ok(shown.onTop,`${label}: the bar is on top, not hidden under the cover`);
  assert.equal(shown.covered,true,`${label}: the destination stays covered until ready`);
  assert.match(shown.art,/D2_JB\.jpg/,`${label}: same key art as the entry loader`);
  assert.ok(shown.label.trim().length>0,`${label}: the real stage label is shown`);
  assert.match(shown.pct,/^\d{1,3}%$/,`${label}: the percentage is shown`);
  assert.ok(shown.bar>=width*(width<=600?.78:.38),`${label}: the bar is the entry loader's width (${shown.bar}px)`);
  assert.match(shown.credit,/Bungie/,`${label}: Bungie credit`);
  assert.ok(shown.logo,`${label}: ASTRIX PARADOX logo`);
  assert.equal(shown.sheen,reducedMotion==='reduce'?'none':'apxBarSheen',`${label}: ${reducedMotion==='reduce'?'no sheen':'the sheen runs'}`);
  assert.equal(shown.hscroll,false,`${label}: no horizontal scroll`);
  await page.waitForFunction(()=>window.ForgeLoader?.completed===true,null,{timeout:30000});
  await page.waitForFunction(()=>!document.documentElement.classList.contains('apx-transfer')&&!document.querySelector('.apx-gate:not(.is-done)'),null,{timeout:5000});
  assert.deepEqual(errors,[],`${label}: no page errors`);
  await context.close();
  console.log(`TRANSFER_SCREEN=PASS ${label}`);
 }
 // A fast move: the page is ready inside 150 ms, so the gate never becomes visible (no flash of text).
 {
  const context=await browser.newContext({viewport:{width:1600,height:900}});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.fulfill({status:204,body:''}));
  const page=await context.newPage();
  await page.addInitScript(()=>{window.APX_AUTO_READY=false;window.__maxOpacity=0;const tick=()=>{const g=document.querySelector('.apx-gate.is-transfer .apx-stage');if(g)window.__maxOpacity=Math.max(window.__maxOpacity,Number(getComputedStyle(g).opacity));requestAnimationFrame(tick);};requestAnimationFrame(tick);
   // The page reports ready as soon as the loader exists, well inside 150 ms.
   let loader;Object.defineProperty(window,'ForgeLoader',{configurable:true,get:()=>loader,set:value=>{loader=value;queueMicrotask(()=>value?.done?.());}});});
  await page.goto(`${origin}/astrix-app/pages/reports/`,{referer:`${origin}/astrix-app/pages/journey/`,waitUntil:'load'});
  await page.waitForTimeout(400);
  const max=await page.evaluate(()=>window.__maxOpacity);
  assert.ok(max<.5,`A fast move never shows the gate's text (peak opacity ${max})`);
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('apx-transfer')),false,'The cover lifts once ready');
  await context.close();
  console.log('TRANSFER_SCREEN_FAST=PASS no flash before 150 ms');
 }
 console.log('TRANSFER_COVER=PASS entry loader screen on tool moves at 1600 and 390, reduced motion, fast moves without a flash');
}finally{await browser.close();server.close();}
