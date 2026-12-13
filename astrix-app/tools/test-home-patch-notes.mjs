#!/usr/bin/env node
// Guardian Home patch notes panels (feature/home-patch-panels, 13 Dec 2026, Miguel). Checks the rendered page:
//   - 1920, 1600 and 1440: our patch notes on the left, Bungie's Destiny 2 updates on the right, the Guardian in
//     the middle; the panels stay in view while the page scrolls; the hero keeps its two columns;
//   - 1024: both panels under the stats, side by side; 390: stacked under the stats, one column;
//   - every width: no sideways scroll, nothing spills out, text at least 15px;
//   - content: our notes come from astrix-app/data/astrix-patch-notes.json, newest first; Bungie's from Patch Watch
//     latest.json with links only to bungie.net and none of Patch Watch's private labels (ACTION, CHECK);
//   - signed out still shows both panels; a missing file shows an honest message, never an empty panel.
// Writes screenshots when HOME_RENDER_DIR is set (outside the repo).
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {summary,historical} from './fixtures/home-facts-fixture.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?`${process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES}/playwright`:'playwright');
const root=resolve(fileURLToPath(new URL('../../',import.meta.url)));
const ours=JSON.parse(readFileSync(resolve(root,'astrix-app/data/astrix-patch-notes.json'),'utf8'));
const latest=JSON.parse(readFileSync(resolve(root,'astrix-app/data/patch-watch/latest.json'),'utf8'));

// Data file.
assert.equal(ours.schemaVersion,1,'our patch notes: schema 1');
assert.ok(Array.isArray(ours.notes)&&ours.notes.length>0,'our patch notes: at least one entry');
for(const [i,note] of ours.notes.entries()){
  assert.match(note.date,/^\d{4}-\d{2}-\d{2}$/,`note ${i}: date`);
  assert.ok(note.title&&Array.isArray(note.changes)&&note.changes.length,`note ${i}: title and changes`);
  if(i)assert.ok(note.date<=ours.notes[i-1].date,`note ${i}: newest first`);
  assert.doesNotMatch(JSON.stringify(note),/[\u2013\u2014]/,`note ${i}: no em or en dashes`);
  assert.doesNotMatch(JSON.stringify(note),/\b(alpha|beta|v\d+\.\d+)\b/i,`note ${i}: no build or release labels`);
}
for(const patch of latest.patches)assert.ok(Array.isArray(patch.sections),`${patch.version}: latest.json lists its areas`);

const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html'),file=resolve(root,'.'+path);
  if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  try{res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin=`http://127.0.0.1:${server.address().port}`,shots=process.env.HOME_RENDER_DIR||'';
let browser;
async function open(width,{signedIn=true,missing=false}={}){
  const context=await browser.newContext({viewport:{width,height:width<600?844:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const cors={'access-control-allow-origin':origin,'access-control-allow-credentials':'true'};
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='auth.astrixparadox.com'&&url.pathname==='/session')return route.fulfill({json:signedIn?{authenticated:true,csrfToken:'fixture',activeDestinyMembership:{membershipId:'1',membershipType:3}}:{authenticated:false,error:'bungie_reauthentication_required'},status:signedIn?200:401,headers:cors});
    if(url.hostname==='auth.astrixparadox.com'&&url.pathname==='/bungie/home')return route.fulfill({json:summary,headers:cors});
    if(url.hostname==='auth.astrixparadox.com'&&url.pathname==='/bungie/historical-stats')return route.fulfill({json:historical,headers:cors});
    if(missing&&url.origin===origin&&url.pathname.endsWith('/astrix-patch-notes.json'))return route.fulfill({status:404,body:''});
    if(url.origin!==origin)return route.abort();
    return route.continue();
  });
  await page.goto(origin+'/astrix-app/pages/home/');
  await page.waitForFunction(()=>['homeOurNotesList','homeBungieNotesList'].every(id=>document.getElementById(id)?.dataset.state),null,{timeout:10000});
  return {context,page,errors};
}
const measure=page=>page.evaluate(()=>{
  const q=s=>document.querySelector(s),box=e=>e.getBoundingClientRect(),doc=document.documentElement;
  const stats=q('#homeStats');
  return {
    scroll:doc.scrollWidth,client:doc.clientWidth,
    ours:box(q('#homeOurNotes')),bungie:box(q('#homeBungieNotes')),stats:stats.hidden?null:box(stats),
    oursPos:getComputedStyle(q('#homeOurNotes')).position,
    hero:stats.hidden?null:getComputedStyle(q('.home-hero')).gridTemplateColumns.split(' ').length,
    small:[...document.querySelectorAll('.home-note-changes li,.home-note-line,.home-notes-intro')].map(e=>parseFloat(getComputedStyle(e).fontSize)).filter(px=>px<15).length,
    spill:[...document.querySelectorAll('.home-notes,.home-note,.home-card')].filter(e=>box(e).right>doc.clientWidth+1||box(e).left<-1).length,
    oursTitles:[...document.querySelectorAll('#homeOurNotesList .home-note-title')].map(e=>e.textContent),
    bungieTitles:[...document.querySelectorAll('#homeBungieNotesList .home-note-title')].map(e=>e.textContent),
    links:[...document.querySelectorAll('#homeBungieNotes a')].map(a=>a.href),
    bungieText:q('#homeBungieNotes').textContent
  };
});
try{
  try{browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{})});}
  catch(error){if(/Executable doesn't exist/.test(error.message)){console.log('NOT RUN: Chromium missing');process.exit(0);}throw error;}
  for(const width of [1920,1600,1440,1024,390]){
    const {context,page,errors}=await open(width);
    await page.locator('#homeHighlights .home-highlight').first().waitFor();
    const m=await measure(page);
    assert.equal(m.scroll,m.client,`${width}: no sideways scroll`);
    assert.equal(m.spill,0,`${width}: nothing spills out`);
    const rows=await page.locator('#homeHighlights .home-highlight').evaluateAll(nodes=>[...new Set(nodes.map(n=>Math.round(n.getBoundingClientRect().top)))].length);
    assert.ok(width<600||rows<=2,`${width}: the four highlight cards sit in one row or two even rows (${rows} rows)`);
    if(width>=600){const perRow=await page.locator('#homeHighlights .home-highlight').evaluateAll(nodes=>nodes.filter(n=>Math.round(n.getBoundingClientRect().top)===Math.round(nodes[0].getBoundingClientRect().top)).length);assert.ok(perRow===4||perRow===2,`${width}: no card left alone on a row (${perRow} in the first row)`);}
    assert.equal(m.small,0,`${width}: panel text at least 15px`);
    assert.equal(await page.locator('#homeOurNotesList').getAttribute('data-state'),'ready',`${width}: our notes loaded`);
    assert.deepEqual(m.oursTitles,ours.notes.slice(0,4).map(n=>n.title),`${width}: our newest notes, newest first`);
    assert.deepEqual(m.bungieTitles,latest.patches.slice(0,3).map(p=>p.title),`${width}: Bungie's newest updates`);
    assert.ok(m.links.length>0&&m.links.every(href=>new URL(href).hostname.endsWith('bungie.net')),`${width}: links only to bungie.net`);
    assert.doesNotMatch(m.bungieText,/\b(ACTION|CHECK|NOT TRACKED)\b/,`${width}: no private Patch Watch labels`);
    if(width>=1360){
      assert.ok(m.ours.right<=m.stats.left&&m.stats.right<=m.bungie.left,`${width}: ours left, Guardian middle, Bungie right`);
      assert.equal(m.oursPos,'sticky',`${width}: panels stay in view`);
      assert.ok(m.stats.width>=760,`${width}: the middle keeps room for the Guardian (${Math.round(m.stats.width)}px)`);
      assert.equal(m.hero,2,`${width}: hero keeps its two columns`);
      const cards=await page.locator('#homeHighlights .home-highlight, #homeFactsList .home-fact').evaluateAll(nodes=>nodes.map(n=>n.dataset.fact));
      assert.ok(!cards.some(id=>/^(time|class)-/.test(id)),`${width}: no card repeats the hero or Main Character panel`);
    }else if(width>=900){
      assert.ok(m.ours.top>=m.stats.bottom&&Math.abs(m.ours.top-m.bungie.top)<2&&m.ours.right<=m.bungie.left,`${width}: both panels under the stats, side by side`);
    }else{
      assert.ok(m.ours.top>=m.stats.bottom&&m.bungie.top>=m.ours.bottom,`${width}: stacked under the stats`);
    }
    assert.deepEqual(errors,[],`${width}: page errors`);
    if(shots){await page.waitForTimeout(400);await page.screenshot({path:resolve(shots,`home-${width}.png`),fullPage:width<900});}
    await context.close();
  }
  {
    const {context,page,errors}=await open(1600,{signedIn:false});
    const m=await measure(page);
    assert.ok(m.oursTitles.length>0&&m.bungieTitles.length>0,'signed out: both panels still show');
    assert.deepEqual(errors,[]);await context.close();
  }
  {
    const {context,page,errors}=await open(1600,{missing:true});
    assert.equal(await page.locator('#homeOurNotesList').getAttribute('data-state'),'unavailable','missing file: marked unavailable');
    assert.match(await page.locator('#homeOurNotesList').textContent(),/could not load/,'missing file: an honest message');
    assert.deepEqual(errors,[]);await context.close();
  }
  console.log('HOME_PATCH_NOTES=PASS 1920, 1600, 1440, 1024 and 390: ours left, Bungie right, Guardian middle on wide screens, under the stats below 1360, real data only, bungie.net links, no sideways scroll');
}finally{await browser?.close();server.close();}
