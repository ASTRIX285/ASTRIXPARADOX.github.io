#!/usr/bin/env node
// The Aetherium pages (brief feature/aetherium-daeva-card-gear-ledger, 5 Oct 2026; intro art, 9 Oct 2026): Daeva Card
// and the Gear page (the character menu, Skills and Daevanion pages are covered by test-aetherium-character.mjs)
// on a local static server, the armory Worker mocked (never NCSOFT, never the real Worker):
//   - no Daeva: the intro (guide, three steps, search form, 8 class tiles to the plan by hand), no Worker request,
//     official art only from the NCSOFT CDN as listed in intro-art.json, and never a gamer tag or an example Daeva;
//   - live mode: search to summary to the character menu; the Gear page's first paint uses only /aion2/character and
//     item detail loads only when opened;
//   - roster add and remove, faction colour switch (Elyos gold, Asmodian violet, ASTRIX crimson before load);
//   - Worker down, 429, 400: the right words, a Try again, never a stand-in character;
//   - five regions: the Region picker, a server list per region, the region in the URL, the roster and every link;
//   - looks: gold primary action, no horizontal scroll, no overlapping tiles and intro panels aligned at 390, 820 and 1600;
//   - crisp polish (10 Oct 2026): body 16px and nothing under 13px in rem, 200 percent zoom, tight sentence-case labels, token contrast,
//     AX logo, strobe and notch, pills only on chips and counts, the ribbon, 1440 width and no empty band at 1600 and 1920,
//     class icons on roster cards, skeleton shapes, reduced motion and transparency, the Destiny ribbon untouched.
// AE_SHOTS=<dir outside the repo> also saves screenshots at 390 and 1600.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?`${process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES}/playwright`:'playwright');

const root=resolve(fileURLToPath(new URL('../../',import.meta.url)));
const WORKER='https://aion2-mock.invalid';
const {deriveServers,REGION_TABLE}=await import('./fixtures/aion2/derive-region-fixtures.mjs');
const fixtureDir=resolve(root,'astrix-app/tools/fixtures/aion2/eu');
const fixture=async name=>JSON.parse(await readFile(resolve(fixtureDir,`${name}.json`),'utf8'));
const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2'};

const server=createServer(async(req,res)=>{
  const path=decodeURIComponent(new URL(req.url,'http://x').pathname);
  let file=resolve(root,'.'+path);
  if(!file.startsWith(root+sep)&&file!==root){res.writeHead(403).end();return;}
  if(path.endsWith('/'))file=resolve(file,'index.html');
  try {const body=await readFile(file);res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'});res.end(body);}
  catch {res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const base=`http://127.0.0.1:${server.address().port}`;

const info=await fixture('astrix285-info'),equipment=await fixture('astrix285-equipment'),search=await fixture('astrix285-search');
const item=await fixture('astrix285-item-mainhand'),board=await fixture('astrix285-daevanion-11');
// The fixture is Miguel's own character. The mock Worker serves it under a test name: the gamer tag is never page data.
const TEST_NAME='TESTDAEVA';
info.profile.characterName=TEST_NAME;
search.list[0].name=`<strong>${TEST_NAME}</strong>`;
const GAMER_TAG=['ASTRIX','285'].join('');
// Art the mock serves for intro-art.json: made-up CDN addresses (never fetched; the CDN is stubbed) and one foreign host that must never show.
const ART_HOST='https://assets.playnccdn.com/';
const CLASSES=['gladiator','templar','assassin','ranger','sorcerer','spiritmaster','cleric','chanter'];
const mockArt=({foreign=false}={})=>({records:[{id:'intro-art',host:ART_HOST,
  keyArt:{url:`${ART_HOST}test/intro/key-art.png`,alt:'',shows:'test',foundOn:'test',capturedOn:'2026-10-09'},
  npc:{url:`${foreign?'https://example.invalid/':ART_HOST}test/intro/npc.png`,alt:'Guide',shows:'test',foundOn:'test',capturedOn:'2026-10-09'},
  classes:CLASSES.map(slug=>({class:slug,name:slug,art:slug==='chanter'?{pending:true,reason:'test'}:{url:`${ART_HOST}test/intro/${slug}.png`,alt:'',shows:'test',foundOn:'test',capturedOn:'2026-10-09'}})),
  provenance:[{kind:'armory',region:'eu',endpoint:'/en-us/api/gameinfo/classes',capturedOn:'2026-10-05'}]}]});
// A second, Asmodian Daeva for the roster and faction checks (same shape, different identity).
const asmoInfo=structuredClone(info);
Object.assign(asmoInfo.profile,{characterName:'NOCTIS',characterId:'Zm9vYmFyMTIz=',raceId:2,raceName:'Asmodians',serverId:2301,serverName:'Israphel'});
const asmoSearch={list:[{...search.list[0],name:'<strong>NOCTIS</strong>',characterId:'Zm9vYmFyMTIz%3D',race:2,serverId:2301,serverName:'Israphel'}],pagination:search.pagination};
const meta={region:'eu',fetchedAt:new Date().toISOString(),cache:'miss'};
// A Lv 22 Daeva (as the fixture character was on the live site, 5 Oct 2026): stigmas still not acquired, an amulet worn in slot 22.
const lv22Info=structuredClone(info);
Object.assign(lv22Info.profile,{characterName:'LEVELED',characterId:'bGV2ZWxlZDIy=',characterLevel:22,serverId:1309,serverName:'Hithanya'});
const lv22Equipment=structuredClone(equipment);
lv22Equipment.equipment.equipmentList.push({...lv22Equipment.equipment.equipmentList[0],id:999000022,name:'Test Amulet',slotPos:22,slotPosName:'Amulet'});

const noTitleInfo=structuredClone(info);
noTitleInfo.profile.titleName='';
const bareEquipment=structuredClone(equipment);
bareEquipment.petwing={};
const PIXEL=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=','base64');
// A Legend helm shaped like the live armory's (7 Oct 2026): one skill perk rolled of three, a description.
const perkItem={...structuredClone(item),id:110300999,name:'Red Agate Helm',grade:'Legend',maxEnchantLevel:10,enchantLevel:0,magicStoneSlotCount:3,equipLevel:22,
  subSkillCountMax:3,subStatCount:3,subStatRandom:true,costumes:['Skybright Oath (Helm)'],desc:'A helm for the brave.\nCan be upgraded.',
  subSkills:[{id:11790000,level:1,icon:'https://assets.playnccdn.com/static-aion2-gamedata/resources/ICON_GL_SKILL_Passive_009.png',name:'Survival Willpower'}]};
/* More character info (12 Oct 2026): the Lv 45 /aion2/character capture (lv45-character.json, renamed: TESTDAEVA, legion
   TESTLEGION), a second Daeva in Asia made from it (another class, server and stats, an Arcana and an exceed level), and
   a Daeva with no skins. All served by character id through EXTRA. */
/* The saved server lists (games/aion2/data/servers.json): the mock serves Europe's real list, the other regions derived. */
const SAVED_SERVERS=JSON.parse(readFileSync(new URL('../games/aion2/data/servers.json',import.meta.url),'utf8')).regions;
const EXTRA=new Map();
const lv45Body=await fixture('lv45-character');
const L45={serverId:'1308',characterId:lv45Body.info.profile.characterId,region:'eu'};
EXTRA.set(L45.characterId,{info:lv45Body.info,equipment:lv45Body.equipment});
const second=structuredClone(lv45Body);
Object.assign(second.info.profile,{characterName:'SECONDDAEVA',characterId:'c2Vjb25kZGFldmE=',className:'Sorcerer',serverId:2501,serverName:'AS Asmodian 1',raceId:2,raceName:'Asmodians',regionName:'',combatPower:39000});
second.info.stat.statList.find(row=>row.type==='INT').value=30;
second.equipment.equipment.equipmentList[0]={...second.equipment.equipment.equipmentList[0],enchantLevel:12,exceedLevel:2};
second.equipment.equipment.equipmentList.push({enchantLevel:2,exceedLevel:0,grade:'Rare',icon:'https://assets.playnccdn.com/static-aion2-gamedata/resources/Icon_Test_Arcana.png',id:900000041,name:'Test Chalice',slotPos:41,slotPosName:'Arcana1'});
second.equipment.equipment.skinList=[];
delete second.equipment.petwing.wingSkin;
const S45={serverId:'2501',characterId:second.info.profile.characterId,region:'as'};
EXTRA.set(S45.characterId,{info:second.info,equipment:second.equipment});
const refOf=who=>new URLSearchParams({serverId:who.serverId,characterId:who.characterId,region:who.region}).toString();

const browser=await chromium.launch();
const realCalls=[];
let failures=0;
const check=async(name,fn)=>{try{await fn();console.log(`  ok  ${name}`);}catch(error){failures++;console.error(`  FAIL ${name}\n${error.stack}`);}};

// ready=false returns as soon as the page has loaded (to look at it while the site is still answering); slow holds the character call for 3.5 s.
async function open(path,{live=false,down=false,viewport={width:1600,height:1000},storage=null,extra={},metaAt=null,servers='ok',saved='ok',noTitle=false,art=null,ready=true,slow=false}={}){
  const context=await browser.newContext({serviceWorkers:'block',viewport});
  const calls=[];
  // The server picker reads its live list on every page load (fix/aetherium-server-lists): those reads are kept apart
  // so the character and search call lists stay exact.
  const serverCalls=[];
  const urls=[];
  const state={down};
  // saved:'gone' takes the saved server lists away too (servers.json does not load).
  if(saved==='gone')await context.route(/\/astrix-app\/games\/aion2\/data\/servers\.json/,route=>route.fulfill({status:404,body:'{}'}));
  if(art)await context.route(/\/astrix-app\/games\/aion2\/data\/intro-art\.json/,route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(art)}));
  await context.route(/\/astrix-app\/pages\/aetherium\/aetherium-config\.mjs/,async route=>{
    const response=await route.fetch();
    let body=await response.text();
    // The committed config points at the real Worker; every test swaps it for the mock (live) or null (not connected).
    const swapped=body.replace(/export const AETHERIUM_WORKER_URL = [^;]+;/,`export const AETHERIUM_WORKER_URL = ${live?`'${WORKER}'`:'null'};`);
    assert.notEqual(swapped,body,'Config Worker URL line found and swapped');
    body=swapped;
    await route.fulfill({response,body});
  });
  await context.route(`${WORKER}/**`,async route=>{
    const url=new URL(route.request().url());
    (url.pathname==='/aion2/servers'?serverCalls:calls).push(url.pathname);
    urls.push(url);
    const down=state.down;
    if(down)return route.fulfill({status:down===true?502:down,contentType:'application/json',body:JSON.stringify({error:down===true?'armory_unavailable':down===429?'rate_limited':'invalid_region'})});
    const asmo=url.searchParams.get('name')==='NOCTIS'||url.searchParams.get('serverId')==='2301';
    const lv22=url.searchParams.get('serverId')==='1309';
    const bodies={
      '/aion2/search':asmo?asmoSearch:search,
      '/aion2/character':lv22?{info:lv22Info,equipment:lv22Equipment}:{info:asmo?asmoInfo:info,equipment},
      '/aion2/item':url.searchParams.get('slotPos')==='1'?item:perkItem,
      '/aion2/daevanion':board
    };
    if(url.pathname==='/aion2/servers'){
      if(servers==='down')return route.fulfill({status:502,contentType:'application/json',body:JSON.stringify({error:'armory_unavailable'})});
      bodies['/aion2/servers']=servers==='empty'?{serverList:[]}:url.searchParams.get('region')==='eu'?{serverList:SAVED_SERVERS.eu}:deriveServers(url.searchParams.get('region'));
    }
    if(noTitle&&url.pathname==='/aion2/character')bodies['/aion2/character']={info:noTitleInfo,equipment:bareEquipment};
    // A Daeva the more-info checks (12 Oct 2026) serve by character id: the Lv 45 capture and its variants.
    const body=(url.pathname==='/aion2/character'&&EXTRA.get(url.searchParams.get('characterId')))||bodies[url.pathname];
    if(!body)return route.fulfill({status:404,body:'{}'});
    if(slow&&url.pathname==='/aion2/character')await new Promise(done=>setTimeout(done,3500));
    return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({...body,meta:{...meta,...(metaAt?{fetchedAt:new Date(metaAt).toISOString()}:{}),region:url.searchParams.get('region')}})});
  });
  // Icons and portraits come from the NCSOFT CDN; never fetched in tests.
  // A 1x1 PNG stands in for every NCSOFT icon, so icons keep their <img> as they do live.
  await context.route(/playnccdn\.com/,route=>route.fulfill({status:200,contentType:'image/png',body:PIXEL}));
  await context.route(/plaync\.com|typekit\.net/,route=>route.fulfill({status:204,body:''}));
  // Never the real Worker or NCSOFT: a request to either is blocked and fails the run. Registered last, so it wins over the CDN stub above.
  await context.route(/aetherium-worker\.[^/]*workers\.dev|api-search\.plaync\.com|aion2\.plaync\.com/,route=>{realCalls.push(route.request().url());return route.abort();});
  if(storage)await context.addInitScript(value=>{localStorage.setItem('aetherium.roster.v1',value);},JSON.stringify(storage));
  if(Object.keys(extra).length)await context.addInitScript(values=>{for(const [key,value] of Object.entries(values))localStorage.setItem(key,value);},extra);
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`${base}${path}`);
  if(ready)await page.waitForFunction(()=>document.documentElement.dataset.aetheriumReady==='true',null,{timeout:15000});
  return {page,context,calls,serverCalls,urls,errors,state};
}
// Everything a visitor can read on the page: the text, the title and description, and every visible attribute.
const visibleText=page=>page.evaluate(()=>[document.body.innerText,document.title,document.querySelector('meta[name=description]')?.content,
  ...[...document.querySelectorAll('[placeholder],[aria-label],[title],[alt]')].map(n=>[n.placeholder,n.getAttribute('aria-label'),n.title,n.getAttribute('alt')].join(' '))].join('\n'));
const imageSources=page=>page.$$eval('main img',images=>images.map(img=>img.getAttribute('src')));
/** No gamer tag, no example Daeva, none of the fixture character's own title, stats or portrait anywhere a visitor can see. */
async function assertNoGamerTag(page,label){
  const text=await visibleText(page);
  assert.doesNotMatch(text,new RegExp(GAMER_TAG,'i'),`${label}: the gamer tag shows`);
  assert.doesNotMatch(text,/Example data/i,`${label}: "Example data" shows`);
  assert.doesNotMatch(text,/example Daeva/i,`${label}: an example Daeva is mentioned`);
  assert.doesNotMatch(text,/Draped in Sky|6,532/,`${label}: the fixture character's title or stats show`);
  for(const src of await imageSources(page))assert.doesNotMatch(src??'',/profileimg\.plaync\.com|ASTRIX285/i,`${label}: a portrait shows (${src})`);
}
const boxOf=(page,selector)=>page.$eval(selector,el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};});
const near=(a,b,tolerance,message)=>assert.ok(Math.abs(a-b)<=tolerance,`${message} (${a} vs ${b})`);
// Saved Daevas for the roster tests. region and server pick the roster they belong to.
const saved=(name,serverId,serverName,region='eu',extra={})=>({name,serverId,serverName,characterId:`${name.toLowerCase()}-${serverId}=`,className:'Gladiator',level:20,raceName:serverId>=2000?'Asmodians':'Elyos',raceId:serverId>=2000?2:1,region,demo:false,...extra});
const storeV2=(entries,active=null)=>{
  const rosters={};
  for(const entry of entries){(rosters[`${entry.region}:${entry.serverId}`]??={region:entry.region,serverId:entry.serverId,serverName:entry.serverName,entries:[]}).entries.push(entry);}
  const first=entries.find(entry=>`${entry.serverId}:${entry.characterId}`===active)??entries[0];
  return {rosters,active:first?{roster:`${first.region}:${first.serverId}`,key:`${first.serverId}:${first.characterId}`}:null};
};
const v2=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('aetherium.roster.v2')));
const keyOf=entry=>`${entry.serverId}:${entry.characterId}`;
const style=(page,selector,prop)=>page.$eval(selector,(el,p)=>getComputedStyle(el).getPropertyValue(p).trim(),prop);
const GOLD='rgb(226, 181, 79)',VIOLET='rgb(154, 107, 255)',GOLD_HI='rgb(244, 210, 124)';

await check('no Daeva: the intro shows (guide, three steps, search form, 8 class tiles to the plan by hand), no Worker call, no character',async()=>{
  for(const live of [true,false]){
    const {page,context,calls,errors}=await open('/hub/aetherium/',{live});
    assert.deepEqual(calls,[],`live=${live}: no Worker call before a Daeva is picked`);
    assert.equal(await page.isVisible('#aeIntro'),true,'The intro shows');
    assert.match(await page.textContent('#aeIntroTitle'),/Welcome to The Aetherium, Daeva\./);
    // Walkthrough fix (11 Oct 2026): the welcome card follows the form: name, then region (and server, optional).
    assert.deepEqual(await page.$$eval('.ae-steps li strong',items=>items.map(el=>el.textContent)),['Type your in-game character name.','Pick your region.','See your Daeva.'],'Three steps, in the form\'s order');
    assert.equal(await page.isVisible('#aeSearch'),true,'The search form is there');
    assert.deepEqual(await page.$$eval('label.ae-field > span',nodes=>nodes.map(n=>n.textContent)),['Character name','Region','Server']);
    assert.equal(await page.getAttribute('#aeNameInput','placeholder'),'Type your in-game character name');
    assert.equal(await page.isVisible('#aeClasses'),true,'The class tiles show');
    const tiles=await page.$$eval('#aeClasses [data-class]',items=>items.map(el=>[el.dataset.class,el.getAttribute('href'),el.textContent.trim()]));
    assert.deepEqual(tiles.map(t=>t[0]),CLASSES,'All 8 classes, in game order');
    assert.deepEqual(tiles.map(t=>t[1]),CLASSES.map(slug=>`/hub/aetherium/ascent/?class=${slug}&level=1`),'Each tile opens the Ascent Plan by hand for that class at Lv 1');
    assert.deepEqual(tiles.map(t=>t[2]),['Gladiator','Templar','Assassin','Ranger','Sorcerer','Spiritmaster','Cleric','Chanter']);
    assert.equal(await page.isHidden('#aeSummary'),true,'No character card');
    assert.equal(await page.locator('#aeName, .ae-portrait, .ae-tiles').count(),0,'No name, portrait or stats of anyone');
    assert.equal(await page.isHidden('#aeSource'),true,'No data line: nothing was read');
    assert.equal(await page.isHidden('#aeNotice'),true,'No notice: nothing went wrong');
    assert.equal(await page.getAttribute('body','data-faction'),'astrix','ASTRIX crimson with no character');
    // Roster grid (Miguel, 25 Oct 2026): only saved Daevas show, plus one Add block while there is room.
    assert.equal(await page.locator('.ae-roster-slot').count(),1,'No Daevas yet: only the Add block');
    assert.equal(await page.locator('.ae-roster-slot.is-empty .ae-roster-add').count(),1);
    await assertNoGamerTag(page,`intro live=${live}`);
    assert.deepEqual(await imageSources(page),[],'No art until the art data has an official image');
    assert.deepEqual(errors,[]);
    await context.close();
  }
});

await check('no Daeva: a class tile opens the Ascent Plan by hand for that class, even with a saved Daeva',async()=>{
  const {page,context,calls}=await open('/hub/aetherium/',{live:true,extra:{'aetherium.roster.v2':JSON.stringify(storeV2([]))}});
  await page.click('[data-class="sorcerer"]');
  await page.waitForFunction(()=>location.pathname==='/hub/aetherium/ascent/'&&document.documentElement.dataset.aetheriumReady==='true');
  assert.equal(await page.inputValue('#aeClass'),'Sorcerer');
  assert.equal(await page.inputValue('#aeLevel'),'1');
  assert.deepEqual(calls,[],'A plan by hand never calls the official site');
  await assertNoGamerTag(page,'ascent by hand from a tile');
  await context.close();
});

await check('no Worker configured: a search says our side, offers Try again, and the intro stays',async()=>{
  const {page,context}=await open('/hub/aetherium/');
  await page.fill('#aeNameInput','SomeoneElse');
  await page.click('#aeFind');
  await page.waitForSelector('#aeNotice:not([hidden])');
  assert.equal(await page.textContent('#aeNotice'),'Something went wrong on our side. Try again in a minute.');
  assert.equal(await page.isVisible('#aeRetry [data-retry]'),true,'A Try again button');
  assert.equal(await page.isVisible('#aeIntro'),true,'The intro stays');
  assert.equal(await page.isHidden('#aeSummary'),true,'Nothing stands in for a character');
  await assertNoGamerTag(page,'not connected');
  await context.close();
});

await check('the intro art comes only from intro-art.json on the NCSOFT CDN, after the words, lazy, sized, no referrer',async()=>{
  const {page,context,errors}=await open('/hub/aetherium/',{live:true,art:mockArt()});
  await page.waitForSelector('#aeIntro.has-art');
  await page.waitForSelector('#aeIntro.has-npc');
  const hero=await page.$eval('#aeIntroArt img',img=>({src:img.getAttribute('src'),width:img.getAttribute('width'),height:img.getAttribute('height'),ref:img.getAttribute('referrerpolicy'),alt:img.getAttribute('alt')}));
  assert.equal(hero.src,`${ART_HOST}test/intro/key-art.png`,'Key art in the hero when the data has it');
  assert.ok(hero.width&&hero.height,'Width and height set');
  assert.equal(hero.ref,'no-referrer');
  assert.equal(await page.getAttribute('#aeIntroNpc img','src'),`${ART_HOST}test/intro/npc.png`,'The NPC guide beside the speech panel');
  assert.equal(await page.getAttribute('#aeIntroNpc img','alt'),'Guide');
  const tiles=await page.$$eval('#aeClasses [data-class]',items=>items.map(el=>{const img=el.querySelector('img');return {slug:el.dataset.class,src:img?.getAttribute('src')??null,lazy:img?.getAttribute('loading')??null,ref:img?.getAttribute('referrerpolicy')??null,w:img?.getAttribute('width')??null,h:img?.getAttribute('height')??null};}));
  for(const tile of tiles.slice(0,7)){
    assert.equal(tile.src,`${ART_HOST}test/intro/${tile.slug}.png`,`${tile.slug} tile shows its class art`);
    assert.equal(tile.lazy,'lazy','Class tiles sit below the fold: lazy');
    assert.equal(tile.ref,'no-referrer');assert.ok(tile.w&&tile.h,'sized');
  }
  assert.equal(tiles[7].src,null,'A pending class shows no art and no stand-in');
  assert.equal(await page.textContent('[data-class="chanter"] .ae-class-name'),'Chanter');
  const listed=new Set([`${ART_HOST}test/intro/key-art.png`,`${ART_HOST}test/intro/npc.png`,...CLASSES.slice(0,7).map(slug=>`${ART_HOST}test/intro/${slug}.png`)]);
  for(const src of await imageSources(page)){
    assert.ok(src.startsWith(ART_HOST),`Only the NCSOFT CDN: ${src}`);
    assert.ok(listed.has(src),`Only images listed in intro-art.json: ${src}`);
  }
  assert.deepEqual(errors,[]);
  await context.close();
  // An entry on any other host is never shown, whatever the data file says.
  const foreign=await open('/hub/aetherium/',{live:true,art:mockArt({foreign:true})});
  await foreign.page.waitForSelector('#aeIntro.has-art');
  assert.equal(await foreign.page.locator('#aeIntroNpc img').count(),0,'A foreign-host NPC entry is left out');
  assert.equal(await foreign.page.isHidden('#aeIntroNpc'),true);
  for(const src of await imageSources(foreign.page))assert.ok(src.startsWith(ART_HOST),`Only the NCSOFT CDN: ${src}`);
  await foreign.context.close();
});

await check('the committed intro-art.json lists only NCSOFT CDN addresses, every pending entry has a reason',async()=>{
  const data=JSON.parse(await readFile(resolve(root,'astrix-app/games/aion2/data/intro-art.json'),'utf8'));
  const record=data.records.find(item=>item.id==='intro-art');
  assert.equal(record.host,ART_HOST);
  const entries=[record.keyArt,record.npc,...record.classes.map(item=>item.art)];
  assert.equal(record.classes.length,8);
  assert.deepEqual(record.classes.map(item=>item.class),CLASSES,'The 8 classes, in game order');
  for(const entry of entries){
    if(entry.pending){assert.equal(entry.pending,true);assert.ok(entry.reason,'A pending entry says why');continue;}
    assert.ok(entry.url.startsWith(ART_HOST),`Official CDN only: ${entry.url}`);
    for(const key of ['shows','foundOn','capturedOn'])assert.ok(entry[key],`${entry.url} records ${key}`);
    assert.match(entry.capturedOn,/^\d{4}-\d{2}-\d{2}$/);
  }
  assert.doesNotMatch(JSON.stringify(data),new RegExp(GAMER_TAG.replace(/\d+$/,'\\d+')),'No gamer tag in the art data');
});

await check('live: search to summary uses search then one character call',async()=>{
  const {page,context,calls}=await open('/hub/aetherium/',{live:true});
  assert.deepEqual(calls,[],'No Daeva picked yet: no Worker call');
  assert.equal(await page.isHidden('#aeSource'),true,'No data line before a read');
  await page.fill('#aeNameInput',TEST_NAME);
  await page.click('#aeFind');
  await page.waitForFunction(()=>document.querySelector('#aeSource').textContent.startsWith('Read from the official AION 2 site'));
  assert.deepEqual(calls,['/aion2/search','/aion2/character']);
  assert.match(await page.textContent('#aeSource'),/^Read from the official AION 2 site just now\.$/);
  assert.match(page.url(),/serverId=1308&characterId=.*&region=eu$/,'Bookmarkable URL carries the region');
  // Walkthrough fix (11 Oct 2026): View full setup is gone (it is step 2); the Next opens the character menu.
  assert.equal(await page.locator('#aeGearLink').count(),0,'No View full setup button');
  assert.match(await page.getAttribute('[data-next]','href'),/^\/hub\/aetherium\/gear\/\?serverId=1308&characterId=.*&region=eu$/,'Next: See your setup opens the character menu');
  assert.match(await page.getAttribute('.ae-tile.is-link a','href'),/^\/hub\/aetherium\/daevanion\/\?serverId=1308&characterId=.*&region=eu&class=gladiator&board=11$/,'The Daevanion tile opens the first open board');
  assert.equal(await page.isHidden('#aeIntro'),true,'The intro goes once a Daeva is on screen');
  assert.equal(await page.isHidden('#aeClasses'),true);
  assert.equal(await page.textContent('#aeName'),TEST_NAME);
  assert.match(await page.textContent('#aeSummary .ae-eyebrow'),/^Your Daeva/,'Never "Example"');
  await context.close();
});

await check('a saved roster Daeva skips the intro and opens its own card',async()=>{
  const mine=saved(TEST_NAME,1308,'Meslamtaeda','eu',{characterId:info.profile.characterId});
  const {page,context,calls}=await open('/hub/aetherium/',{live:true,extra:{'aetherium.roster.v2':JSON.stringify(storeV2([mine]))}});
  // Role aware (17 Oct 2026): the first move reads its Daevanion board after the card is on screen (one call at most).
  assert.deepEqual(calls.filter(path=>path!=='/aion2/daevanion'),['/aion2/character'],'Straight to the saved Daeva');
  assert.ok(calls.filter(path=>path==='/aion2/daevanion').length<=1,'At most one board read, for the first move');
  assert.equal(await page.isHidden('#aeIntro'),true,'No intro for a returning visitor');
  assert.equal(await page.isHidden('#aeClasses'),true);
  assert.equal(await page.isVisible('#aeSummary'),true);
  assert.equal(await page.textContent('#aeName'),TEST_NAME);
  assert.match(await page.textContent('#aeSource'),/^Read from the official AION 2 site just now\.$/);
  await context.close();
});

// Walkthrough fix (11 Oct 2026): "Since your last visit" shows only when this device already held the Daeva at a lower level.
await check('Daeva Card: Since your last visit names the earlier level only when storage holds one, at 1600 and 390',async()=>{
  for(const width of [1600,390]){
    const earlier=saved(TEST_NAME,1308,'Meslamtaeda','eu',{characterId:info.profile.characterId,level:9});
    const {page,context}=await open('/hub/aetherium/',{live:true,viewport:{width,height:width<500?844:1000},extra:{'aetherium.roster.v2':JSON.stringify(storeV2([earlier]))}});
    assert.equal(await page.textContent('#aeSince'),'Since your last visit: Lv 9 to Lv 12.');
    const box=await page.$eval('#aeSince',el=>{const r=el.getBoundingClientRect();return {w:r.width,right:r.right,size:parseFloat(getComputedStyle(el).fontSize)};});
    assert.ok(box.w>0&&box.right<=width&&box.size>=16,'It reads at 16px inside the screen');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)<=0,'No sideways scroll');
    await context.close();
  }
  const same=saved(TEST_NAME,1308,'Meslamtaeda','eu',{characterId:info.profile.characterId,level:12});
  const {page,context}=await open('/hub/aetherium/',{live:true,extra:{'aetherium.roster.v2':JSON.stringify(storeV2([same]))}});
  assert.equal(await page.locator('#aeSince').count(),0,'Same level: no line');
  await context.close();
});

await check('old demo roster entries are dropped on read; real entries are kept untouched',async()=>{
  const real=saved('KEEPME',1308,'Meslamtaeda','eu',{level:31,title:'Kept Title'});
  const other=saved('ALSOKEPT',2301,'Israphel','eu');
  const oldDemo={...saved('OLDEXAMPLE',1308,'Meslamtaeda','eu'),demo:true};
  const v2Store=storeV2([real,oldDemo,other],keyOf(oldDemo));
  const {page,context,calls}=await open('/hub/aetherium/',{live:true,extra:{'aetherium.roster.v2':JSON.stringify(v2Store)}});
  const store=await v2(page);
  const names=Object.values(store.rosters).flatMap(bucket=>bucket.entries).map(entry=>entry.name).sort();
  assert.deepEqual(names,['ALSOKEPT','KEEPME'],'The demo entry is gone, the real ones stay');
  const kept=store.rosters['eu:1308'].entries[0];
  assert.deepEqual([kept.name,kept.level,kept.title,kept.characterId],['KEEPME',31,'Kept Title',real.characterId],'A real entry keeps every field');
  assert.equal('demo' in kept,false,'The old flag is not written back');
  assert.equal(store.active,null,'The dropped entry is no longer the active Daeva');
  assert.equal(await page.isHidden('#aeIntro'),true,'With the example gone, the first real saved Daeva opens instead');
  assert.deepEqual(calls.filter(path=>path!=='/aion2/daevanion'),['/aion2/character'],'One read, for that real Daeva');
  assert.ok(calls.filter(path=>path==='/aion2/daevanion').length<=1,'At most one board read, for the first move');
  assert.doesNotMatch(await page.textContent('#aeRoster'),/OLDEXAMPLE|example/i);
  assert.equal(await page.locator('.ae-roster-slot.is-filled').count(),1);
  // The real Daeva's own card is on screen (mocked live data), so only the gamer tag and the example words are ruled out here.
  assert.doesNotMatch(await visibleText(page),new RegExp(`${GAMER_TAG}|Example data|example Daeva`,'i'),'No gamer tag or example on the page');
  assert.ok(calls.every(path=>path==='/aion2/character'||path==='/aion2/daevanion'),`Only the active Daeva's read, and its first move's board: ${calls}`);
  await context.close();
  // The old v1 list is filed the same way.
  const v1={entries:[real,oldDemo],active:keyOf(oldDemo)};
  const moved=await open('/hub/aetherium/',{live:true,storage:v1});
  assert.deepEqual(Object.values((await v2(moved.page)).rosters).flatMap(bucket=>bucket.entries).map(entry=>entry.name),['KEEPME']);
  await moved.context.close();
});

await check('live Gear page: one call for first paint, item detail on demand',async()=>{
  const ref=new URLSearchParams({serverId:'1308',characterId:info.profile.characterId});
  const {page,context,calls,errors}=await open(`/hub/aetherium/gear/equipment/?${ref}`,{live:true});
  // Gear grid (11 Oct 2026): was deepEqual(calls,['/aion2/character']). Item details now follow first paint in the background.
  assert.equal(calls[0],'/aion2/character','First paint: the character call first');
  assert.deepEqual(calls.filter(call=>call!=='/aion2/item'),['/aion2/character'],'First paint: no other call but item details');
  assert.equal(await page.locator('#aeGear [data-slot]').count(),8);
  assert.match(await page.textContent('#aeAccessories'),/none worn/);
  assert.equal(await page.locator('.ae-stigma, .ae-board').count(),0,'Stigmas and Daevanion boards have their own pages');
  assert.equal(await page.locator('#aeItem').count(),0,'No side text panel: items open as a card');
  await page.click('[data-slot="0"]');
  await page.waitForFunction(()=>document.querySelector('#aeInfo .ae-item-enchant'));
  assert.equal(await page.textContent('#aeInfoTitle'),'Twilight Greatsword');
  // Item tooltip (Miguel, 17 Oct 2026) beside the build half (feature/aetherium-gear-build, 24 Oct 2026).
  assert.match((await page.textContent('#aeInfo .ae-tt-kind')).replace(/\s+/g,' ').trim(),/^Rare Greatsword$/);
  assert.equal(await page.getAttribute('#aeInfo .ae-tt','data-grade'),'rare');
  assert.equal(await page.locator('#aeInfo .ae-pips i').count(),5,'Enchant pips up to the max');
  assert.equal(await page.locator('#aeInfo .ae-pips i.is-on').count(),2);
  assert.equal(await page.locator('#aeInfo .ae-card-status').count(),0,'No status tags inside the item card');
  assert.equal(await page.locator('#aeInfo .ae-gcard #aeAssess').count(),1,'The verdict for the build is on the card');
  assert.equal(await page.locator('#aeInfo [data-enhance-item]').count(),0,'No button to another tab');
  assert.match(await page.textContent('#aeInfo .ae-item-rows'),/Attack48 \+2/);
  assert.equal(await page.locator('#aeInfo .ae-sockets i').count(),2,'Manastone slots drawn as sockets');
  assert.match(await page.textContent('[data-slot="0"] .ae-slot-meta'),/\+2 of 5/,'Tile picks up max enchant from the detail');
  await page.keyboard.press('Escape');
  assert.equal(await page.isHidden('#aeInfo'),true);
  await page.click('[data-slot="1"]');
  await page.waitForFunction(()=>document.querySelector('#aeInfo .ae-perk-list'));
  assert.deepEqual(await page.$$eval('#aeInfo .ae-perk',items=>items.map(el=>el.textContent.replace(/\s+/g,' ').trim())),['Survival WillpowerLv. +1','Empty perk slot','Empty perk slot'],'Skill perks: rolled and empty');
  assert.match(await page.getAttribute('#aeInfo .ae-perk img','src'),/ICON_GL_SKILL_Passive_009\.png$/);
  // Item tooltip (17 Oct 2026): the look and the description in the body, the required level at the foot, as in game.
  assert.match(await page.textContent('#aeInfo'),/LookSkybright Oath \(Helm\).*A helm for the brave\.Can be upgraded\..*Required Level 22/s);
  await page.click('#aeInfo .ae-info-close');
  assert.equal(await page.isHidden('#aeInfo'),true);
  // Gear grid (11 Oct 2026): was deepEqual(calls,['/aion2/character','/aion2/item','/aion2/item']). Each worn item is now read
  // once in the background and kept for the session, so opening two cards reads nothing again.
  await page.waitForFunction(()=>document.documentElement.dataset.aeGearDetails==='done');
  assert.deepEqual(calls,['/aion2/character',...Array(8).fill('/aion2/item')],'One read per worn item, none again on click');
  assert.deepEqual(errors,[]);
  await context.close();
});

await check('Lv 22 with no stigma acquired, extra worn slot: honest copy',async()=>{
  const ref=new URLSearchParams({serverId:'1309',characterId:lv22Info.profile.characterId});
  const card=await open(`/hub/aetherium/?${ref}`,{live:true});
  assert.match(await card.page.textContent('.ae-tiles'),/StigmasNone unlocked yet/);
  await card.context.close();
  const menu=await open(`/hub/aetherium/gear/?${ref}`,{live:true});
  assert.match(await menu.page.textContent('[data-view="skills"] .ae-menu-status'),/0 of 13 stigmas/);
  await menu.context.close();
  const {page,context,errors}=await open(`/hub/aetherium/gear/equipment/?${ref}`,{live:true});
  assert.equal(await page.locator('#aeGear [data-slot]').count(),9,'The extra worn slot is shown');
  assert.match(await page.textContent('#aeGear'),/AmuletTest Amulet/);
  assert.match(await page.textContent('#aeAccessories'),/Other slots, such as accessories, show here once something is worn in them\./);
  assert.deepEqual(errors,[]);
  await context.close();
});

await check('roster drops a blank saved Daeva and the strobe runs blue',async()=>{
  const good={name:'KEPTONE',serverId:1308,serverName:'Meslamtaeda',characterId:info.profile.characterId,className:'Gladiator',level:23,raceName:'Elyos',demo:false};  // no region saved: an old entry opens as Europe
  const blank={serverId:1308,characterId:'',className:undefined,level:undefined};
  const {page,context}=await open('/hub/aetherium/',{storage:{entries:[good,blank],active:'1308:'}});
  assert.equal(await page.locator('.ae-roster-slot.is-filled').count(),1,'The blank entry is gone');
  assert.equal(await page.inputValue('#aeNameInput'),'','The name box starts empty');
  assert.equal(await page.getAttribute('#aeNameInput','placeholder'),'Type your in-game character name','A prompt, not a name');
  assert.equal(await page.textContent('#aeRosterCount'),'Meslamtaeda · EU · 1 of 9','Heading names the server, short region and count');
  assert.equal(await page.locator('.ae-roster-slot.is-active').count(),1,'The remaining Daeva becomes active');
  const stroke=await page.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--ax-stroke').trim());
  assert.equal(stroke,'#4fb6ff','Strobe colour is the bright blue');
  await context.close();
});

await check('roster add and remove, faction colour switch (a roster per server)',async()=>{
  const {page,context}=await open('/hub/aetherium/',{live:true});
  assert.equal(await page.getAttribute('body','data-faction'),'astrix','Crimson until a Daeva is read');
  await page.fill('#aeNameInput',TEST_NAME);await page.click('#aeFind');
  await page.waitForFunction(()=>document.querySelectorAll('.ae-roster-slot.is-filled').length===1);
  assert.equal(await page.getAttribute('body','data-faction'),'elyos');
  await page.fill('#aeNameInput','NOCTIS');await page.click('#aeFind');
  await page.waitForFunction(()=>document.querySelector('#aeRosterCount').textContent.startsWith('Israphel'));
  assert.equal(await page.locator('.ae-roster-slot.is-filled').count(),1,'NOCTIS is on another server: it has its own roster');
  assert.equal(await page.getAttribute('body','data-faction'),'asmodian');
  assert.equal(await style(page,'.ae-chip-faction','color'),VIOLET,'Asmodian accent');
  assert.match(await page.textContent('.ae-roster-slot.is-active'),/NOCTIS/);
  assert.equal(await page.textContent('#aeRosterCount'),'Israphel · EU · 1 of 9');
  await page.click('[data-roster-remove^="2301:"]');
  assert.equal(await page.locator('.ae-roster-slot.is-filled').count(),1,'The other server\'s roster is shown after the last Daeva is removed');
  assert.equal(await page.textContent('#aeRosterCount'),'Meslamtaeda · EU · 1 of 9');
  const saved=JSON.parse(await page.evaluate(()=>localStorage.getItem('aetherium.roster.v2')));
  const all=Object.values(saved.rosters).flatMap(bucket=>bucket.entries);
  assert.equal(all.length,1);
  assert.equal(all[0].name,TEST_NAME);
  await context.close();
});

await check('region picker: five official names, Europe by default, the live server list for every region',async()=>{
  const {page,context,calls,serverCalls}=await open('/hub/aetherium/',{live:true});
  assert.deepEqual(await page.$$eval('#aeRegion option',options=>options.map(o=>[o.value,o.textContent])),REGION_TABLE.map(row=>[row.code,row.name]));
  assert.equal(await page.inputValue('#aeRegion'),'eu','Europe when nothing was used before');
  assert.equal(await page.textContent('#aeServer option[value=""]'),'Any server in Europe');
  // Missing servers (Miguel, 25 Oct 2026): Europe has 23 Elyos and 23 Asmodian servers, not the 9 and 9 of the July capture.
  await page.waitForFunction(()=>document.querySelectorAll('#aeServer option[value]:not([value=""])').length===46);
  for(const [group,count] of [['Elyos',23],['Asmodian',23]])assert.equal(await page.locator(`#aeServer optgroup[label="${group}"] option`).count(),count,`Europe: ${count} ${group} servers`);
  assert.deepEqual(serverCalls,['/aion2/servers'],'Europe reads its live server list too');
  assert.deepEqual(calls,[],'Nothing else before a Daeva is picked');
  const labels=await page.$$eval('label.ae-field > span',nodes=>nodes.map(n=>n.textContent));
  assert.deepEqual(labels,['Character name','Region','Server']);
  for(const row of REGION_TABLE.filter(item=>item.code!=='eu')){
    await page.selectOption('#aeRegion',row.code);
    await page.waitForFunction(name=>document.querySelector('#aeServer option[value=""]').textContent===`Any server in ${name}`,row.name);
    await page.waitForFunction(count=>document.querySelectorAll('#aeServer option[value]:not([value=""])').length===count,row.servers);
    assert.equal(await page.evaluate(()=>localStorage.getItem('aetherium.region.v1')),row.code,'Remembered on this device');
  }
  assert.equal(serverCalls.length,5,'One server list call on load and one per region switch');
  await page.selectOption('#aeRegion','eu');
  await page.waitForFunction(()=>document.querySelector('#aeServer option[value=""]').textContent==='Any server in Europe');
  await page.waitForFunction(()=>document.querySelectorAll('#aeServer option[value]:not([value=""])').length===46);
  await context.close();
});

await check('the saved server list paints at once for every region and stands in when the live read fails',async()=>{
  const saved=SAVED_SERVERS;
  // Not connected: the saved list is the picker, for every region.
  const off=await open('/hub/aetherium/',{live:false});
  for(const row of REGION_TABLE){
    await off.page.selectOption('#aeRegion',row.code);
    await off.page.waitForFunction(count=>document.querySelectorAll('#aeServer option[value]:not([value=""])').length===count,saved[row.code].length);
    assert.equal(await off.page.isHidden('#aeServerNote'),true,`${row.code}: the saved list, no note`);
    if(row.code==='eu')for(const name of ['Hadala','Tassin','Nathara','Meslamtaeda'])assert.equal(await off.page.locator('#aeServer option',{hasText:name}).count(),1,`Europe lists ${name}`);
  }
  await off.context.close();
  // A live read that fails or comes back empty keeps the saved list, never a shorter one.
  for(const mode of ['empty','down']){
    const {page,context}=await open('/hub/aetherium/',{live:true,servers:mode});
    await page.selectOption('#aeRegion','nae');
    await page.waitForFunction(()=>document.querySelector('#aeServer option[value=""]').textContent==='Any server in North America - East');
    await page.waitForFunction(count=>document.querySelectorAll('#aeServer option[value]:not([value=""])').length===count,saved.nae.length);
    assert.equal(await page.isHidden('#aeServerNote'),true,`${mode}: the saved list stands in`);
    await context.close();
  }
});

await check('region picker starts from the last region used on this device',async()=>{
  const {page,context,urls}=await open('/hub/aetherium/',{live:true,extra:{'aetherium.region.v1':'nae'}});
  assert.equal(await page.inputValue('#aeRegion'),'nae');
  await page.waitForFunction(()=>document.querySelector('#aeServer option[value=""]').textContent==='Any server in North America - East');
  assert.equal(urls.find(url=>url.pathname==='/aion2/servers').searchParams.get('region'),'nae');
  // A bad stored value falls back to Europe, never to a region we do not list.
  const bad=await open('/hub/aetherium/',{live:true,extra:{'aetherium.region.v1':'na'}});
  assert.equal(await bad.page.inputValue('#aeRegion'),'eu');
  await bad.context.close();
  await context.close();
});

await check('region travels: search, URL, roster card and every link',async()=>{
  const {page,context,urls}=await open('/hub/aetherium/',{live:true});
  await page.selectOption('#aeRegion','as');
  await page.waitForFunction(()=>document.querySelector('#aeServer option[value=""]').textContent==='Any server in Asia');
  await page.fill('#aeNameInput',TEST_NAME);
  await page.click('#aeFind');
  await page.waitForFunction(()=>document.querySelector('#aeSource').textContent.startsWith('Read from the official AION 2 site'));
  const reads=urls.filter(url=>url.pathname==='/aion2/search'||url.pathname==='/aion2/character');
  assert.deepEqual(reads.map(url=>url.searchParams.get('region')),['as','as'],'Search and character read Asia');
  assert.match(page.url(),/[?&]region=as(&|$)/);
  assert.match(await page.textContent('.ae-chip-faction + li + li'),/^Asia$/,'Summary names the region beside the server');
  assert.match(await page.textContent('.ae-roster-slot.is-filled'),/Meslamtaeda · Asia/,'Roster card shows region with the server');
  const saved=JSON.parse(await page.evaluate(()=>localStorage.getItem('aetherium.roster.v2')));
  const savedEntry=Object.values(saved.rosters)[0].entries[0];
  assert.equal(savedEntry.region,'as');
  assert.equal(savedEntry.raceId,1);
  for(const selector of ['#aeAscentLink','[data-next]','.ae-tile.is-link a']){
    for(const link of await page.$$eval(selector,nodes=>nodes.map(n=>n.getAttribute('href')))){
      assert.match(link,/[?&]region=as(&|$)/,`${selector} keeps the region: ${link}`);
    }
  }
  // Following the link keeps Asia all the way to the Worker.
  const link=await page.getAttribute('[data-next]','href');
  await context.close();
  const next=await open(link,{live:true});
  assert.equal(next.urls.find(url=>url.pathname==='/aion2/character').searchParams.get('region'),'as');
  for(const href of await next.page.$$eval('.ae-menu-card',nodes=>nodes.map(n=>n.getAttribute('href')))){
    assert.match(href,/[?&]region=as(&|$)/,`Menu card keeps the region: ${href}`);
  }
  assert.match(await next.page.textContent('#aeHeader .ae-subline'),/Asia/);
  await next.context.close();
});

await check('old links and old roster entries open as Europe',async()=>{
  const ref=new URLSearchParams({serverId:'1308',characterId:info.profile.characterId});
  const {page,context,urls}=await open(`/hub/aetherium/gear/?${ref}`,{live:true});
  assert.equal(urls.find(url=>url.pathname==='/aion2/character').searchParams.get('region'),'eu');
  for(const href of await page.$$eval('.ae-menu-card',nodes=>nodes.map(n=>n.getAttribute('href')))) assert.match(href,/[?&]region=eu(&|$)/);
  await context.close();
  const bad=new URLSearchParams({serverId:'1308',characterId:info.profile.characterId,region:'na'});
  const unknown=await open(`/hub/aetherium/gear/?${bad}`,{live:true});
  assert.equal(unknown.urls.find(url=>url.pathname==='/aion2/character').searchParams.get('region'),'eu','An unknown code is Europe, never sent on');
  await unknown.context.close();
  const old={name:TEST_NAME,serverId:1308,serverName:'Meslamtaeda',characterId:info.profile.characterId,className:'Gladiator',level:23,raceName:'Elyos'};
  const roster=await open('/hub/aetherium/',{live:true,storage:{entries:[old],active:`1308:${info.profile.characterId}`}});
  assert.match(await roster.page.textContent('.ae-roster-slot.is-filled'),/Meslamtaeda · EU/);
  assert.equal(roster.urls.find(url=>url.pathname==='/aion2/character').searchParams.get('region'),'eu');
  await roster.context.close();
});

await check('Asmodians (plural, raceId 2): violet on the card and the roster',async()=>{
  const old={name:'NOCTIS',serverId:2301,serverName:'Israphel',characterId:'Zm9vYmFyMTIz=',className:'Gladiator',level:12,raceName:'Asmodians',raceId:2,region:'eu'};
  const named={...old,name:'NAMEONLY',characterId:'bmFtZW9ubHk=',raceId:undefined};
  const {page,context}=await open('/hub/aetherium/',{storage:{entries:[old,named],active:'2301:Zm9vYmFyMTIz='}});
  const factions=await page.$$eval('.ae-roster-slot.is-filled',nodes=>nodes.map(n=>n.dataset.faction));
  assert.deepEqual(factions,['asmodian','asmodian'],'Keyed on raceId, with the plural name as the fallback');
  await context.close();
  const live=await open(`/hub/aetherium/?${new URLSearchParams({serverId:'2301',characterId:asmoInfo.profile.characterId})}`,{live:true});
  assert.equal(await live.page.getAttribute('body','data-faction'),'asmodian');
  assert.equal(await style(live.page,'.ae-chip-faction','color'),VIOLET);
  assert.equal(await live.page.textContent('.ae-chip-faction'),'Asmodian','The chip uses the canonical name');
  await live.context.close();
});

await check('no visible "armory" or "EU" text on the Daeva Card and Gear page',async()=>{
  for(const live of [false,true]){
    for(const path of ['/hub/aetherium/','/hub/aetherium/gear/equipment/']){
      const {page,context}=await open(path,{live});
      const text=await page.evaluate(()=>document.body.innerText+'\n'+[...document.querySelectorAll('[placeholder],[aria-label],[title]')].map(n=>[n.placeholder,n.getAttribute('aria-label'),n.title].join(' ')).join('\n')+'\n'+document.title+'\n'+document.querySelector('meta[name=description]').content);
      assert.doesNotMatch(text,/armory/i,`${path} live=${live}`);
      assert.doesNotMatch(text,/\bEU\b/,`${path} live=${live}`);
      await context.close();
    }
  }
  const {page,context}=await open('/hub/aetherium/');
  assert.equal(await page.textContent('.ae-search-note'),'Reads public character info from the official AION 2 site. No login, nothing to install. Results are kept for 10 minutes.');
  await context.close();
});

await check('Worker down on search: the plain message, Try again, the intro stays, never a stand-in character',async()=>{
  const {page,context,state}=await open('/hub/aetherium/',{live:true,down:true});
  await page.fill('#aeNameInput',TEST_NAME);
  await page.click('#aeFind');
  await page.waitForFunction(()=>/not answering/.test(document.querySelector('#aeNotice').textContent));
  assert.equal(await page.textContent('#aeNotice'),'The official AION 2 site is not answering right now. Try again in a minute.');
  assert.equal(await page.textContent('#aeFind'),'Find character');
  assert.equal(await page.isVisible('#aeIntro'),true,'The intro stays while nothing is on screen');
  assert.equal(await page.isHidden('#aeSummary'),true,'No example Daeva');
  assert.equal(await page.isHidden('#aeSource'),true);
  await assertNoGamerTag(page,'Worker down on search');
  // Try again repeats the same search once the site answers.
  state.down=false;
  await page.click('#aeRetry [data-retry]');
  await page.waitForFunction(()=>document.querySelector('#aeName')?.textContent);
  assert.equal(await page.textContent('#aeName'),TEST_NAME);
  assert.equal(await page.isHidden('#aeNotice'),true,'The notice clears');
  assert.equal(await page.isHidden('#aeRetry'),true);
  assert.equal(await page.isHidden('#aeIntro'),true);
  await context.close();
});

await check('roster per server: 9 on each server, the full message, the heading names server, short region and count',async()=>{
  const eight=Array.from({length:9},(_,i)=>saved(`FULL${i}`,1308,'Meslamtaeda'));
  const other=saved('NOCTIS',2301,'Israphel');
  const {page,context}=await open('/hub/aetherium/',{live:true,extra:{'aetherium.roster.v2':JSON.stringify(storeV2([...eight,other]))}});
  assert.equal(await page.textContent('#aeRosterCount'),'Meslamtaeda · EU · 9 of 9');
  assert.equal(await page.locator('.ae-roster-slot.is-filled').count(),9);
  assert.equal(await page.locator('.ae-roster-slot.is-empty').count(),0,'Full: no Add block');
  assert.equal(await page.isVisible('#aeRosterSwitchBox'),true,'Two servers have Daevas: the switcher shows');
  await page.fill('#aeNameInput',TEST_NAME);await page.click('#aeFind');
  await page.waitForSelector('#aeNotice:not([hidden])');
  assert.equal(await page.textContent('#aeNotice'),`Meslamtaeda already has 9 Daevas saved. Remove one to add ${TEST_NAME}.`);
  assert.equal(await page.locator('.ae-roster-slot.is-filled').count(),9,'Nothing was added');
  assert.equal(JSON.stringify((await v2(page)).rosters['eu:1308'].entries.length),'9');
  await page.click('[data-roster-remove="1308:full0-1308="]');
  assert.equal(await page.textContent('#aeRosterCount'),'Meslamtaeda · EU · 8 of 9');
  await page.fill('#aeNameInput',TEST_NAME);await page.click('#aeFind');
  await page.waitForFunction(()=>document.querySelector('#aeRosterCount').textContent==='Meslamtaeda · EU · 9 of 9');
  assert.equal(await page.locator('.ae-roster-slot.is-filled').count(),9,'The new Daeva took the freed slot');
  await context.close();
});

await check('roster per server: a new Daeva goes to its own server and that roster is shown; the switcher lists only used servers',async()=>{
  // NOCTIS is saved with the character id the mock site returns for it, as a real save would be. With a made-up id the
  // read after the switch saved a second NOCTIS ("2 of 9"), and this check only passed when it caught the "1 of 9" frame
  // before that read landed (the flake in handover v07).
  const noctis=saved('NOCTIS',2301,'Israphel','eu',{characterId:asmoInfo.profile.characterId});
  const {page,context}=await open('/hub/aetherium/',{live:true,extra:{'aetherium.roster.v2':JSON.stringify(storeV2([noctis]))}});
  // "Locate Your Characters on Server" (Miguel, 25 Oct 2026) shows with one server too, naming it; the picker is inert.
  assert.equal(await page.isVisible('#aeRosterSwitchBox'),true,'One server with Daevas: the heading names it');
  assert.equal(await page.textContent('#aeRosterLocate'),'Locate Your Characters on Server');
  assert.equal(await page.isDisabled('#aeRosterSwitch'),true,'One server: nothing to switch to');
  assert.equal(await page.textContent('#aeRosterCount'),'Israphel · EU · 1 of 9');
  await page.fill('#aeNameInput',TEST_NAME);await page.click('#aeFind');
  await page.waitForFunction(()=>document.querySelector('#aeRosterCount').textContent==='Meslamtaeda · EU · 1 of 9');
  assert.equal(await page.isVisible('#aeRosterSwitchBox'),true);
  assert.deepEqual(await page.$$eval('#aeRosterSwitch option',options=>options.map(o=>o.textContent)),['Israphel · EU','Meslamtaeda · EU'],'Only servers with saved Daevas');
  assert.equal(await page.inputValue('#aeRosterSwitch'),'eu:1308');
  assert.match(await page.textContent('.ae-roster-slot.is-active'),new RegExp(TEST_NAME));
  assert.equal(await page.locator('.ae-roster-slot.is-filled').count(),1,'The strip shows one server\'s Daevas only');
  // Picking the other server shows its roster and makes its first Daeva active.
  await page.selectOption('#aeRosterSwitch','eu:2301');
  await page.waitForFunction(()=>document.querySelector('#aeRosterCount').textContent.startsWith('Israphel · EU'));
  // Wait for the read of NOCTIS to land (the saved Lv 20 becomes the live Lv 12), then the count must still be 1:
  // the read refreshes the saved Daeva, never adds a second one.
  await page.waitForFunction(()=>/Lv 12/.test(document.querySelector('.ae-roster-slot.is-active')?.textContent??''));
  assert.equal(await page.textContent('#aeRosterCount'),'Israphel · EU · 1 of 9');
  await page.waitForFunction(()=>document.body.dataset.faction==='asmodian');
  assert.match(await page.textContent('.ae-roster-slot.is-active'),/NOCTIS/);
  assert.equal((await v2(page)).active.key,'2301:Zm9vYmFyMTIz=','The first Daeva of that server is active');
  await context.close();
});

await check('roster v1 moves to v2 per server: every entry kept, the active Daeva stays active, v1 untouched',async()=>{
  const a=saved('ALPHA',1308,'Meslamtaeda','eu'),b=saved('BETA',1308,'Meslamtaeda','eu'),c=saved('GAMMA',2301,'Israphel','eu'),d=saved('DELTA',1211,'Naw One','naw'),old=saved('OLDONE',1305,'Nezekan');
  delete old.region; // saved before regions existed: Europe
  const v1={entries:[a,b,c,d,old],active:keyOf(c)};
  const raw=JSON.stringify(v1);
  const {page,context}=await open('/hub/aetherium/',{storage:v1});
  const store=await v2(page);
  assert.deepEqual(Object.keys(store.rosters).sort(),['eu:1305','eu:1308','eu:2301','naw:1211']);
  assert.deepEqual(Object.values(store.rosters).flatMap(bucket=>bucket.entries).map(entry=>entry.name).sort(),['ALPHA','BETA','DELTA','GAMMA','OLDONE'],'Nothing is lost');
  assert.equal(store.rosters['eu:1305'].entries[0].region,'eu','An entry with no region is Europe');
  assert.deepEqual(store.active,{roster:'eu:2301',key:keyOf(c)},'The active Daeva is still active');
  assert.equal(await page.evaluate(()=>localStorage.getItem('aetherium.roster.v1')),raw,'v1 is left as it was');
  assert.equal(await page.textContent('#aeRosterCount'),'Israphel · EU · 1 of 9');
  assert.deepEqual(await page.$$eval('#aeRosterSwitch option',options=>options.map(o=>o.textContent)),['Meslamtaeda · EU','Israphel · EU','Naw One · NA West','Nezekan · EU']);
  await context.close();
  // v2 wins once it exists: a later v1 never re-migrates over it.
  const again=await open('/hub/aetherium/',{storage:v1,extra:{'aetherium.roster.v2':JSON.stringify(storeV2([saved('ONLY',1308,'Meslamtaeda')]))}});
  assert.deepEqual((await again.page.$$eval('.ae-roster-slot.is-filled strong',n=>n.map(x=>x.textContent))),['ONLY']);
  await again.context.close();
});

await check('short region labels on roster cards and the heading; full names on the chip and the picker',async()=>{
  const entries=[saved('SHORTONE',1211,'Naw One','naw'),saved('SHORTTWO',1211,'Naw One','naw',{characterId:'two='})];
  const {page,context}=await open(`/hub/aetherium/?${new URLSearchParams({serverId:'1211',characterId:info.profile.characterId,region:'naw'})}`,{live:true,extra:{'aetherium.roster.v2':JSON.stringify(storeV2(entries))}});
  assert.match(await page.textContent('.ae-roster-slot.is-filled'),/Naw One · NA West/);
  assert.equal(await page.textContent('#aeRosterCount'),'Naw One · NA West · 2 of 9');
  assert.doesNotMatch(await page.textContent('#aeRoster'),/North America/);
  assert.equal(await page.textContent('.ae-chip-faction + li + li'),'North America - West','The chip keeps the full official name');
  assert.equal(await page.$eval('#aeRegion option[value="naw"]',o=>o.textContent),'North America - West');
  for(const [code,label] of [['nae','NA East'],['eu','EU'],['la','SA'],['as','Asia']]){
    const one=await open('/hub/aetherium/',{extra:{'aetherium.roster.v2':JSON.stringify(storeV2([saved('LBL',1311,'Kaisinel',code)]))}});
    assert.equal(await one.page.textContent('#aeRosterCount'),`Kaisinel · ${label} · 1 of 9`);
    assert.match(await one.page.textContent('.ae-roster-slot.is-filled'),new RegExp(`Kaisinel · ${label}`));
    await one.context.close();
  }
  await context.close();
});

for(const [width,height] of [[390,844],[1280,900],[1600,1000]]){
  await check(`roster cards at ${width}: one height, same baselines, switcher and pickers on the grid, no sideways scroll`,async()=>{
    const entries=[
      saved('Al',1308,'Meslamtaeda','eu',{level:5,className:'Gladiator'}),
      saved('AVeryLongDaevaNameX',1308,'Meslamtaeda','eu',{level:45,className:'Spiritmaster'}),
      saved('Mid Name',1308,'Meslamtaeda','eu',{level:30,className:'Assassin'}),
      saved('Cleo',1308,'Meslamtaeda','eu',{level:9,className:'Cleric'}),
      saved('Wide',2301,'An Extremely Long Server Name Here','naw')
    ];
    const {page,context}=await open('/hub/aetherium/',{live:true,viewport:{width,height},extra:{'aetherium.roster.v2':JSON.stringify(storeV2(entries.slice(0,4)))}});
    const rows=await page.$$eval('.ae-roster-slot.is-filled',nodes=>nodes.map(n=>{
      const r=n.getBoundingClientRect();
      const top=sel=>n.querySelector(sel).getBoundingClientRect().top-r.top;
      return {height:r.height,name:top('strong'),line:top('.ae-roster-line')};
    }));
    for(const row of rows){
      for(const key of ['height','name','line']) assert.ok(Math.abs(row[key]-rows[0][key])<=0.5,`${key} differs: ${row[key]} vs ${rows[0][key]}`);
    }
    const empties=await page.$$eval('.ae-roster-slot.is-empty',nodes=>nodes.map(n=>n.getBoundingClientRect().height));
    assert.ok(empties.length===1&&empties.every(h=>Math.abs(h-rows[0].height)<=0.5),'One Add block, the card height');
    // Two columns at every width, and nothing in a block is cut off (long names wrap, every row keeps one height).
    const cols=await page.$$eval('.ae-roster-slot',nodes=>[...new Set(nodes.map(n=>Math.round(n.getBoundingClientRect().left)))].length);
    assert.equal(cols,2,'Two columns');
    const cut=await page.$$eval('.ae-roster-open strong,.ae-roster-line',nodes=>nodes.filter(n=>n.scrollWidth>n.clientWidth+1||getComputedStyle(n).textOverflow==='ellipsis').map(n=>n.textContent));
    assert.deepEqual(cut,[],'No name or class cut off');
    // With a second server the switcher shows; it lines up with the left edge of the roster strip.
    await context.close();
    const two=await open('/hub/aetherium/',{live:true,viewport:{width,height},extra:{'aetherium.roster.v2':JSON.stringify(storeV2([...entries.slice(0,4),entries[4]]))}});
    const rowsTwo=await two.page.$$eval('.ae-roster-slot.is-filled',nodes=>nodes.map(n=>n.getBoundingClientRect().height));
    assert.ok(rowsTwo.every(h=>Math.abs(h-rows[0].height)<=0.5),'A long server name does not change the height');
    const sw=await two.page.$eval('#aeRosterSwitch',el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,height:r.height};});
    const strip=await two.page.$eval('#aeRoster',el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right};});
    const label=await two.page.$eval('#aeRosterLocate',el=>el.getBoundingClientRect().left);
    assert.ok(Math.abs(label-strip.left)<=1,`Switcher label starts on the grid (${label} vs ${strip.left})`);
    assert.ok(sw.right<=strip.right+0.5&&sw.height>=44,'Switcher stays inside the strip and is tappable');
    const overflow=await two.page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    assert.ok(overflow<=0,`Scrolls sideways by ${overflow}px`);
    const search=await two.page.$$eval('#aeSearch .ae-field',nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top};}));
    assert.ok(search.every(box=>box.left>=strip.left-0.5&&box.right<=strip.right+0.5),'Search pickers sit inside the same grid as the roster');
    if(process.env.AE_SHOTS)await two.page.screenshot({path:resolve(process.env.AE_SHOTS,`roster-${width}.png`),fullPage:true});
    await two.context.close();
  });
}

await check('level goes fresh: a live read updates the saved card; older data never does',async()=>{
  const id=info.profile.characterId;
  const stale=saved(TEST_NAME,1308,'Meslamtaeda','eu',{characterId:id,level:26,className:'Sorcerer',title:'Old Title'});
  const fresh=JSON.stringify(storeV2([stale]));
  // Live read: Lv 12 Gladiator from the fixture replaces the saved Lv 26 Sorcerer.
  const live=await open(`/hub/aetherium/?${new URLSearchParams({serverId:'1308',characterId:id})}`,{live:true,extra:{'aetherium.roster.v2':fresh}});
  assert.match(await live.page.textContent('.ae-roster-slot.is-filled'),/Gladiator · Lv 12/,'The card follows the Daeva Card');
  const entry=Object.values((await v2(live.page)).rosters)[0].entries[0];
  assert.deepEqual([entry.level,entry.className,entry.title,entry.raceName],[12,'Gladiator','Draped in Sky','Elyos']);
  assert.ok(entry.seenAt,'The time of the read is kept');
  await live.context.close();
  // Another page refreshes it too (the Gear page loads live).
  const gear=await open(`/hub/aetherium/gear/equipment/?${new URLSearchParams({serverId:'1308',characterId:id})}`,{live:true,extra:{'aetherium.roster.v2':fresh}});
  assert.equal(Object.values((await v2(gear.page)).rosters)[0].entries[0].level,12);
  await gear.context.close();
  // Cached data older than the saved entry never overwrites it.
  const seen=storeV2([{...stale,seenAt:new Date().toISOString()}]);
  const old=await open(`/hub/aetherium/?${new URLSearchParams({serverId:'1308',characterId:id})}`,{live:true,metaAt:Date.now()-3600_000,extra:{'aetherium.roster.v2':JSON.stringify(seen)}});
  assert.equal(Object.values((await v2(old.page)).rosters)[0].entries[0].level,26,'Older data leaves the saved level alone');
  await old.context.close();
  // A failed read never touches a saved Daeva.
  const failed=await open(`/hub/aetherium/?${new URLSearchParams({serverId:'1308',characterId:id})}`,{live:true,down:true,extra:{'aetherium.roster.v2':fresh}});
  const kept=Object.values((await v2(failed.page)).rosters)[0].entries[0];
  assert.deepEqual([kept.level,kept.className],[26,'Sorcerer'],'A failed read leaves the saved card alone');
  assert.match(await failed.page.textContent('.ae-roster-slot.is-filled'),/Sorcerer · Lv 26/,'The roster card still shows the saved Daeva');
  await failed.context.close();
});

await check('no server list at all (live read and saved list both gone): only "Any server", no empty headings, a muted line',async()=>{
  for(const mode of ['empty','down']){
    const {page,context}=await open('/hub/aetherium/',{live:true,servers:mode,saved:'gone'});
    await page.selectOption('#aeRegion','nae');
    await page.waitForFunction(()=>document.querySelector('#aeServer option[value=""]').textContent==='Any server in North America - East');
    await page.waitForFunction(()=>!document.querySelector('#aeServer').disabled);
    assert.equal(await page.locator('#aeServer optgroup').count(),0,`${mode}: no empty Elyos and Asmodian headings`);
    assert.equal(await page.locator('#aeServer option').count(),1);
    assert.equal(await page.isVisible('#aeServerNote'),true);
    assert.equal(await page.textContent('#aeServerNote'),'Server list not available right now. Any server still works.');
    assert.equal(await page.isDisabled('#aeServer'),false,'Any server still works');
    await context.close();
  }
  const ok=await open('/hub/aetherium/',{live:true});
  await ok.page.selectOption('#aeRegion','as');
  await ok.page.waitForFunction(()=>document.querySelectorAll('#aeServer optgroup').length===2);
  assert.equal(await ok.page.isHidden('#aeServerNote'),true);
  await ok.context.close();
});

await check('who is blamed: the site only when it did not answer; 429 and refusals say what happened; always a Try again, never a stand-in',async()=>{
  const cases=[[true,'The official AION 2 site is not answering right now. Try again in a minute.'],
    [429,'Too many searches in a minute. Try again shortly.'],
    [400,'Something went wrong on our side. Try again in a minute.'],
    [404,'Something went wrong on our side. Try again in a minute.']];
  for(const [down,message] of cases){
    const run=await open('/hub/aetherium/',{live:true,down});
    await run.page.fill('#aeNameInput',TEST_NAME);await run.page.click('#aeFind');
    await run.page.waitForFunction(()=>/\S/.test(document.querySelector('#aeNotice').textContent));
    assert.equal(await run.page.textContent('#aeNotice'),message,`status ${down}`);
    assert.equal(await run.page.textContent('#aeFind'),'Find character','The button comes back');
    assert.equal(await run.page.isVisible('#aeRetry [data-retry]'),true,`status ${down}: Try again`);
    assert.equal(await run.page.isHidden('#aeSource'),true,`status ${down}: nothing was read, so no data line`);
    assert.equal(await run.page.isVisible('#aeIntro'),true,`status ${down}: the intro stays`);
    await assertNoGamerTag(run.page,`status ${down}`);
    await run.context.close();
  }
  // At page load with a Daeva in the link: the notice with the real reason, Try again, and the intro, never a character.
  const ref=new URLSearchParams({serverId:'1308',characterId:info.profile.characterId});
  const limited=await open(`/hub/aetherium/?${ref}`,{live:true,down:429});
  assert.equal(await limited.page.textContent('#aeNotice'),'Too many searches in a minute. Try again shortly.');
  assert.equal(await limited.page.isVisible('#aeRetry [data-retry]'),true);
  assert.equal(await limited.page.isVisible('#aeIntro'),true);
  assert.equal(await limited.page.isHidden('#aeSummary'),true);
  await assertNoGamerTag(limited.page,'429 at load');
  await limited.context.close();
  const refused=await open(`/hub/aetherium/gear/?${ref}`,{live:true,down:400});
  assert.equal(await refused.page.textContent('#aeNotice'),'Something went wrong on our side. Try again in a minute.');
  assert.equal(await refused.page.isVisible('#aeRetry [data-retry]'),true);
  assert.equal(await refused.page.isVisible('#aeFindFirst'),true,'The Gear Ledger shows Find your Daeva first');
  await assertNoGamerTag(refused.page,'400 at load on the Gear Ledger');
  await refused.context.close();
});

await check('a Daeva already on screen stays on a failed read; Try again on the Daeva Card re-reads the same Daeva',async()=>{
  const {page,context,state}=await open('/hub/aetherium/',{live:true});
  await page.fill('#aeNameInput',TEST_NAME);await page.click('#aeFind');
  await page.waitForFunction(()=>document.querySelector('#aeName')?.textContent);
  state.down=429;
  await page.fill('#aeNameInput','NOCTIS');await page.click('#aeFind');
  await page.waitForSelector('#aeNotice:not([hidden])');
  assert.equal(await page.textContent('#aeNotice'),'Too many searches in a minute. Try again shortly.');
  assert.equal(await page.textContent('#aeName'),TEST_NAME,'The Daeva on screen stays');
  assert.equal(await page.isHidden('#aeIntro'),true,'No intro over a Daeva');
  state.down=false;
  await page.click('#aeRetry [data-retry]');
  await page.waitForFunction(()=>document.querySelector('#aeName')?.textContent==='NOCTIS');
  assert.equal(await page.isHidden('#aeNotice'),true);
  await context.close();
  // At load with a Daeva link and the site down: Try again reads it once the site is back.
  const ref=new URLSearchParams({serverId:'1308',characterId:info.profile.characterId});
  const load=await open(`/hub/aetherium/?${ref}`,{live:true,down:true});
  assert.equal(await load.page.isVisible('#aeIntro'),true);
  load.state.down=false;
  await load.page.click('#aeRetry [data-retry]');
  await load.page.waitForFunction(()=>document.querySelector('#aeName')?.textContent);
  assert.equal(await load.page.textContent('#aeName'),TEST_NAME);
  assert.equal(await load.page.isHidden('#aeIntro'),true);
  assert.deepEqual(load.calls.filter(path=>path!=='/aion2/daevanion'),['/aion2/character','/aion2/character'],'The same read, once more');
  await load.context.close();
});

await check('no gluing: "Your Daevas" and its count are apart, nowhere does a label run into a number',async()=>{
  const {page,context}=await open('/hub/aetherium/',{live:true,extra:{'aetherium.roster.v2':JSON.stringify(storeV2([saved('GLUE',1308,'Meslamtaeda')]))}});
  const head=await page.$eval('.ae-roster-head',el=>({text:el.textContent,inner:el.innerText}));
  assert.match(head.text,/Your Daevas\s+Meslamtaeda/,'A space between the label and the count');
  assert.doesNotMatch(head.inner,/Daevas\d/i);
  assert.doesNotMatch(await page.evaluate(()=>document.body.innerText),/[A-Za-z]\d+ of \d+/,'No label runs into a count anywhere');
  const a=await page.$eval('#aeRosterTitle',el=>el.getBoundingClientRect().right),b=await page.$eval('#aeRosterCount',el=>el.getBoundingClientRect().left);
  assert.ok(b-a>=8,`The count starts ${b-a}px after the label`);
  await context.close();
});

await check('Gear page: with no pet, wings or title the tall column collapses and the gear fills the window',async()=>{
  const q=new URLSearchParams({serverId:'1308',characterId:info.profile.characterId});
  const bare=await open(`/hub/aetherium/gear/equipment/?${q}`,{live:true,noTitle:true});
  assert.equal(await bare.page.isHidden('#aeExtrasCol'),true);
  assert.equal(await bare.page.locator('.ae-gear-page.is-single').count(),1);
  const win=await bare.page.$eval('.ae-gear-page',el=>el.getBoundingClientRect().width),panel=await bare.page.$eval('.ae-gear-page .ae-panel',el=>el.getBoundingClientRect().width);
  assert.ok(win-panel<=1,`The gear panel fills the window (${panel} of ${win})`);
  await bare.context.close();
  const full=await open(`/hub/aetherium/gear/equipment/?${q}`,{live:true});
  assert.equal(await full.page.isVisible('#aeExtrasCol'),true,'With a pet, wings or a title the column stays');
  assert.equal(await full.page.locator('.ae-gear-page.is-single').count(),0);
  await full.context.close();
});

await check('ASTRIX crimson before a character loads',async()=>{
  const context=await browser.newContext({serviceWorkers:'block'});
  const page=await context.newPage();
  await page.route(/\.mjs/,route=>route.abort());
  await page.goto(`${base}/hub/aetherium/`);
  assert.equal(await page.getAttribute('body','data-faction'),'astrix');
  assert.equal(await page.$eval('body',el=>getComputedStyle(el).getPropertyValue('--ae-accent').trim()),'#ba1f12');
  assert.ok(await page.isVisible('.ae-skeleton'),'The shell shows straight away, never a blank wait');
  await context.close();
});

await check('Worker down at load: clear message, Try again, the intro or Find your Daeva first, never a character',async()=>{
  const ref=new URLSearchParams({serverId:'1308',characterId:info.profile.characterId});
  for(const path of [`/hub/aetherium/?${ref}`,`/hub/aetherium/gear/?${ref}`,`/hub/aetherium/gear/equipment/?${ref}`]){
    const {page,context,errors}=await open(path,{live:true,down:true});
    assert.equal(await page.textContent('#aeNotice'),'The official AION 2 site is not answering right now. Try again in a minute.',path);
    assert.equal(await page.isVisible('#aeRetry [data-retry]'),true,`${path}: Try again`);
    assert.equal(await page.isHidden('#aeSource'),true,`${path}: no data line`);
    if(path.startsWith('/hub/aetherium/?'))assert.equal(await page.isVisible('#aeIntro'),true,'The Daeva Card shows the intro');
    else {
      assert.equal(await page.isVisible('#aeFindFirst'),true,`${path}: Find your Daeva first`);
      assert.equal(await page.getAttribute('#aeFindFirst a.btn','href'),'/hub/aetherium/#aeSearch','A link to the search');
    }
    await assertNoGamerTag(page,`${path} with the Worker down`);
    assert.deepEqual(errors,[]);
    await context.close();
  }
});

await check('no gamer tag, example data or stand-in character on any page in any state',async()=>{
  const ref=`?${new URLSearchParams({serverId:'1308',characterId:info.profile.characterId})}`;
  const pages=['/hub/aetherium/','/hub/aetherium/gear/','/hub/aetherium/gear/equipment/','/hub/aetherium/skills/','/hub/aetherium/daevanion/','/hub/aetherium/ascent/','/hub/aetherium/ascent/?class=gladiator&level=1'];
  const states=[{label:'no Daeva, Worker not configured',live:false,query:''},{label:'no Daeva',live:true,query:''},{label:'Worker down',live:true,down:true,query:ref},{label:'429',live:true,down:429,query:ref},{label:'400',live:true,down:400,query:ref}];
  for(const state of states){
    for(const path of pages){
      if(path.includes('?')&&state.query)continue;
      const {page,context}=await open(`${path}${path.includes('?')?'':state.query}`,{live:state.live,down:state.down??false});
      await assertNoGamerTag(page,`${path} (${state.label})`);
      assert.equal(await page.locator('.ae-portrait img, .ae-gw-who').count(),0,`${path} (${state.label}): no character on screen`);
      await context.close();
    }
  }
});

for(const [width,height] of [[390,844],[820,1180],[1600,1000]]){
  await check(`looks at ${width}: no sideways scroll, gold action, tiles apart`,async()=>{
    for(const path of ['/hub/aetherium/','/hub/aetherium/gear/equipment/']){
      // The Daeva Card opens on the intro; the Gear page on a live Daeva (with none it shows Find your Daeva first).
      const {page,context}=await open(path.includes('gear')?`${path}?${new URLSearchParams({serverId:'1308',characterId:info.profile.characterId})}`:path,{live:path.includes('gear'),viewport:{width,height}});
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
      assert.ok(overflow<=0,`${path} scrolls sideways by ${overflow}px`);
      assert.ok(await page.isVisible('.apx-destination-brand img'),'AX logo in the header');
      const clear=await page.evaluate(()=>{
        const first=[...document.querySelector('main').children].map(el=>el.getBoundingClientRect()).find(r=>r.height>0).top+scrollY;
        const bars=[...document.querySelectorAll('header.apx-destination-header,[data-forge-destination-ribbon]')].map(el=>el.getBoundingClientRect()).filter(r=>r.height>0&&r.width>0);
        return {first,bottom:Math.max(...bars.map(r=>r.bottom))};
      });
      assert.ok(clear.first>=clear.bottom,`${path} content starts under the header (${clear.first} < ${clear.bottom})`);
      const tiles=await page.$$eval(path.includes('gear')?'#aeGear > li':'.ae-roster-slot',items=>items.map(el=>{const r=el.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom];}));
      for(let i=0;i<tiles.length;i++)for(let j=i+1;j<tiles.length;j++){
        const [a,b]=[tiles[i],tiles[j]];
        assert.ok(a[2]<=b[0]+0.5||b[2]<=a[0]+0.5||a[3]<=b[1]+0.5||b[3]<=a[1]+0.5,`${path} tiles ${i} and ${j} overlap`);
      }
      if(!path.includes('gear')){
        assert.match(await style(page,'#aeFind','background-image'),/linear-gradient\(rgb\(244, 210, 124\)/,'Gold primary action');
        const box=await page.$eval('#aeFind',el=>el.getBoundingClientRect().height);
        assert.ok(box>=44,'Primary action at least 44px tall');
      }
      if(process.env.AE_SHOTS&&(width===390||width===1600)){
        const name=path.includes('gear')?'gear-ledger':'daeva-card';
        await page.screenshot({path:resolve(process.env.AE_SHOTS,`${name}-${width}.png`),fullPage:true});
      }
      await context.close();
    }
  });
}

for(const [width,height] of [[390,844],[820,1180],[1600,1000],[1920,1080]]){
  await check(`intro at ${width}: no sideways scroll, hero art and speech panel one height, edges on the page grid, class tiles apart`,async()=>{
    const {page,context}=await open('/hub/aetherium/',{live:true,viewport:{width,height},art:mockArt()});
    await page.waitForSelector('#aeIntro.has-art');
    await page.waitForSelector('#aeIntro.has-npc');
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    assert.ok(overflow<=0,`scrolls sideways by ${overflow}px`);
    const intro=await boxOf(page,'#aeIntro'),art=await boxOf(page,'#aeIntroArt'),speech=await boxOf(page,'.ae-speech'),npc=await boxOf(page,'#aeIntroNpc'),search=await boxOf(page,'.ae-search'),classes=await boxOf(page,'.ae-class-row');
    near(intro.left,search.left,1,'intro starts where the search panel starts');near(intro.right,search.right,1,'intro ends where the search panel ends');
    near(classes.left,search.left,1,'class tiles start on the grid');near(classes.right,search.right,1,'class tiles end on the grid');
    near(npc.top,speech.top,1,'NPC and speech panel start together');near(npc.bottom,speech.bottom,1,'NPC and speech panel end together');
    if(width>=1100){
      near(art.top,speech.top,1,'art and speech panel start together');near(art.bottom,speech.bottom,1,'art and speech panel end together');
      assert.ok(art.right<=npc.left+0.5,'art on one side, the guide on the other');
      near(art.left,intro.left,1,'art on the left edge');near(speech.right,intro.right,1,'speech panel on the right edge');
    } else {
      assert.ok(art.bottom<=npc.top+0.5,'art above the guide on narrow screens');
      near(art.left,intro.left,1,'art spans the intro');near(art.right,intro.right,1,'art spans the intro');
    }
    assert.ok(art.height>=200,`hero art tall enough (${art.height})`);
    const tiles=await page.$$eval('#aeClasses [data-class]',items=>items.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};}));
    assert.equal(tiles.length,8);
    assert.ok(tiles.every(t=>Math.abs(t.height-tiles[0].height)<=0.5&&Math.abs(t.width-tiles[0].width)<=1),`tiles share a size (${tiles.map(t=>`${t.width}x${t.height}`).join(', ')})`);
    assert.equal(new Set(tiles.map(t=>Math.round(t.top))).size,width>=820?1:2,width>=820?'8 tiles on one row':'two rows of 4 on a phone');
    for(let i=0;i<tiles.length;i++)for(let j=i+1;j<tiles.length;j++){const [a,b]=[tiles[i],tiles[j]];assert.ok(a.right<=b.left+0.5||b.right<=a.left+0.5||a.bottom<=b.top+0.5||b.bottom<=a.top+0.5,`tiles ${i} and ${j} overlap`);}
    assert.ok(tiles[0].height>=44,'tiles are tappable');
    assert.ok(tiles.every(t=>t.left>=classes.left-0.5&&t.right<=classes.right+0.5),'tiles stay inside their row');
    // The words come first: the intro is usable before any art request is answered.
    const order=await page.evaluate(()=>{const ready=performance.getEntriesByName('aetherium-ready')[0]?.startTime??0;const art=performance.getEntriesByType('resource').filter(e=>/intro-art\.json/.test(e.name))[0];return {ready,art:art?art.responseEnd:null};});
    assert.ok(order.art===null||order.art>=order.ready-1,`the art data answered after the page was usable (${order.art} vs ${order.ready})`);
    if(process.env.AE_SHOTS&&(width===390||width===1600))await page.screenshot({path:resolve(process.env.AE_SHOTS,`intro-art-${width}.png`),fullPage:true});
    await context.close();
    // Without art the speech panel takes the row and nothing is left empty.
    const bare=await open('/hub/aetherium/',{live:true,viewport:{width,height}});
    const bareIntro=await boxOf(bare.page,'#aeIntro'),bareSpeech=await boxOf(bare.page,'.ae-speech');
    near(bareSpeech.left,bareIntro.left,1,'no art: the speech panel starts on the left edge');near(bareSpeech.right,bareIntro.right,1,'no art: the speech panel ends on the right edge');
    assert.equal(await bare.page.isHidden('#aeIntroArt'),true);assert.equal(await bare.page.isHidden('#aeIntroNpc'),true);
    assert.ok(await bare.page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)<=0,'no art: no sideways scroll');
    await bare.context.close();
  });
}

for(const [width,height] of [[390,844],[1600,1000]]){
  await check(`Find your Daeva first at ${width}: on the Gear Ledger and the Gear page, aligned, with the guide art when the data has it`,async()=>{
    for(const path of ['/hub/aetherium/gear/','/hub/aetherium/gear/equipment/']){
      const {page,context,calls}=await open(path,{live:true,viewport:{width,height},art:mockArt()});
      assert.deepEqual(calls,[],`${path}: no Worker call with no Daeva`);
      await page.waitForSelector('#aeFindFirst.has-art');
      assert.equal(await page.textContent('#aeFindFirstTitle'),'Find your Daeva first');
      assert.equal(await page.getAttribute('#aeFindFirstArt img','src'),`${ART_HOST}test/intro/npc.png`,'The NPC guide');
      assert.equal(await page.getAttribute('#aeFindFirstArt img','referrerpolicy'),'no-referrer');
      const panel=await boxOf(page,'#aeFindFirst'),art=await boxOf(page,'#aeFindFirstArt'),body=await boxOf(page,'.ae-find-first-body'),main=await boxOf(page,'main');
      assert.ok(art.top<=body.top+0.5&&art.bottom>=body.bottom-0.5,`art spans the words beside it (${art.top}-${art.bottom} vs ${body.top}-${body.bottom})`);
      assert.ok(art.right<=body.left,'art on the left, the words on the right');
      assert.ok(art.top>=panel.top&&art.bottom<=panel.bottom,'art inside the panel');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)<=0,`${path} scrolls sideways`);
      assert.ok(panel.left>=main.left&&panel.right<=main.right+0.5,'panel inside the page');
      assert.equal(await page.locator('#aeCards .ae-menu-card, .ae-gw').count(),0,`${path}: no character window`);
      await assertNoGamerTag(page,`${path} find first`);
      if(process.env.AE_SHOTS&&path==='/hub/aetherium/gear/')await page.screenshot({path:resolve(process.env.AE_SHOTS,`find-first-${width}.png`),fullPage:true});
      await context.close();
    }
  });
}

await check('wide screens: Gear page columns side by side, roster on one row at 1920',async()=>{
  const gear=await open(`/hub/aetherium/gear/equipment/?${new URLSearchParams({serverId:'1308',characterId:info.profile.characterId})}`,{live:true,viewport:{width:1920,height:1000}});
  const [left,right]=await gear.page.$$eval('.ae-gear-page>.ae-col',cols=>cols.map(col=>{const r=col.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.bottom)];}));
  assert.ok(right[0]>left[0]&&Math.abs(right[1]-left[1])<4&&Math.abs(right[2]-left[2])<4,`gear and stats beside pet, wings and title, ending level (${left} / ${right})`);
  await gear.context.close();
  const card=await open('/hub/aetherium/',{viewport:{width:1920,height:1000}});
  const tops=await card.page.$$eval('.ae-roster-slot',items=>[...new Set(items.map(el=>Math.round(el.getBoundingClientRect().top)))]);
  assert.equal(tops.length,1,'No Daevas: the one Add block');
  await card.context.close();
});

/* ---------- First-visit flow (10 Oct 2026): loading, the first move, the step bar, one Next, the guide, home and The Hub ---------- */

const daevaRef=new URLSearchParams({serverId:'1308',characterId:info.profile.characterId});
const plainText=(page,selector)=>page.$eval(selector,el=>el.textContent.replace(/\s+/g,' ').trim());
const stepsOf=page=>page.$$eval('#aeSteps .ae-step',items=>items.map(el=>({label:el.querySelector('.ae-step-label').textContent,current:el.getAttribute('aria-current'),done:el.classList.contains('is-done'),locked:el.classList.contains('is-locked'),href:el.getAttribute('href'),tick:Boolean(el.querySelector('.ae-step-tick')),note:el.querySelector('.ae-step-note')?.textContent??null})));
const rectOf=(page,selector)=>page.$eval(selector,el=>el.getBoundingClientRect().toJSON());

await check('loading: the search form at once and one skeleton in the card shape, never two empty panels; after 3 s it says the read is still going',async()=>{
  const {page,context,errors}=await open(`/hub/aetherium/?${daevaRef}`,{live:true,slow:true,ready:false});
  await page.waitForSelector('#aeSummary .ae-summary-card.is-skeleton',{state:'visible'});
  assert.equal(await page.isVisible('#aeSearch'),true,'The search form shows while the site answers');
  // Two shaped skeletons (the card and the plan card, the crisp polish's look), never an empty panel.
  assert.equal(await page.locator('#aeSummary .ae-panel').count(),2,'The card and the plan card');
  assert.equal(await page.locator('#aeSummary .ae-skeleton').count(),2,'Both are skeletons in their final shape');
  assert.ok(await page.$eval('#aeSummary .ae-skeleton',el=>el.classList.contains('ae-summary-card')),'the first in the card shape');
  assert.equal(await page.$$eval('#aeSummary .ae-skeleton',panels=>panels.filter(panel=>!panel.querySelector('.ae-sk')).length),0,'Never an empty panel');
  // The plan card's only words are for screen readers (visually hidden): nothing on screen reads as an empty Ascent Plan panel.
  assert.equal(await page.$eval('#aeSummary .ae-plan-card.ae-skeleton .ae-sr',el=>`${el.textContent}|${getComputedStyle(el).position}`),'Ascent Plan|absolute','No empty Ascent Plan panel on screen');
  assert.equal(await plainText(page,'#aeReading'),'Reading your character');
  assert.equal(await style(page,'#aeReading','font-size'),'16px');
  const portrait=await rectOf(page,'#aeSummary .ae-sk-portrait'),body=await rectOf(page,'#aeSummary .ae-summary-body');
  assert.ok(portrait.width>=180&&body.left>=portrait.right,'portrait block on the left, words on the right, like the card');
  await page.waitForFunction(()=>document.querySelector('#aeReading')?.textContent==='Still reading from the official AION 2 site',null,{timeout:6000});
  await page.waitForFunction(()=>document.documentElement.dataset.aetheriumReady==='true',null,{timeout:15000});
  assert.equal(await page.locator('.is-skeleton').count(),0,'The skeleton goes once the Daeva is on screen');
  assert.equal(await page.textContent('#aeName'),TEST_NAME);
  assert.deepEqual(errors,[]);
  await context.close();
});

await check('after a Daeva loads: the first move strip under the card shows the plan\'s top move, Show me opens it, Open Ascent Plan is gold, one Next to the plan',async()=>{
  const {page,context,errors}=await open(`/hub/aetherium/?${daevaRef}`,{live:true});
  await page.waitForSelector('#aeFirstMove.is-ready');
  const strip=await page.$eval('#aeFirstMove',el=>({text:el.querySelector('#aeFirstMoveText').textContent,href:el.querySelector('[data-first-move]').getAttribute('href'),label:el.querySelector('[data-first-move]').textContent.trim(),view:el.querySelector('[data-first-move]').dataset.moveView,board:el.querySelector('[data-first-move]').dataset.moveBoard}));
  // The same Daeva's Ascent Plan: its top move is the strip's move.
  const plan=await open(`/hub/aetherium/ascent/?${daevaRef}`,{live:true});
  await plan.page.waitForFunction(()=>document.documentElement.dataset.aeBoards==='read');
  const top=await plan.page.$eval('.ae-quest',el=>({title:el.querySelector('strong').textContent,board:el.dataset.questBoard,view:el.dataset.questView}));
  await plan.context.close();
  assert.equal(strip.text,top.title,'The strip says the plan\'s top move');
  assert.equal(strip.label,'Show me');
  assert.equal(strip.view,top.view);
  assert.equal(strip.board,top.board);
  assert.match(strip.href,new RegExp(`^/hub/aetherium/ascent/daevanion/\\?serverId=1308&characterId=[^&]+&region=eu&class=gladiator&board=${top.board}$`),'Show me goes straight to the move');
  const card=await rectOf(page,'#aeSummary .ae-summary-card'),box=await rectOf(page,'#aeFirstMove'),summary=await rectOf(page,'#aeSummary');
  assert.ok(box.top>=card.bottom-0.5,'The strip sits under the card');
  assert.ok(Math.abs(box.left-summary.left)<=1&&Math.abs(box.right-summary.right)<=1,'The strip spans the summary');
  // Walkthrough fix (11 Oct 2026): one gold action per screen, the bottom Next; Open Ascent Plan is a secondary outline.
  assert.equal(await style(page,'#aeAscentLink','background-image'),'none','Open Ascent Plan is secondary');
  assert.match(await style(page,'[data-next]','background-image'),/linear-gradient\(rgb\(244, 210, 124\)/,'The Next is the gold primary action');
  assert.ok(parseFloat(await style(page,'#aeFirstMoveText','font-size'))>=16,'The move reads at 16px or more');
  assert.equal(await page.locator('[data-next]').count(),1,'One Next on the page');
  assert.match(await page.getAttribute('[data-next]','href'),/^\/hub\/aetherium\/gear\/\?serverId=1308&characterId=[^&]+&region=eu$/,'Next goes to step 2, See your setup');
  assert.match(await plainText(page,'[data-next]'),/^Next: See your setup/);
  await Promise.all([page.waitForURL(/\/ascent\/daevanion\//),page.click('[data-first-move]')]);
  await page.waitForSelector('.ae-board-grid');
  assert.equal(await page.getAttribute(`[data-board-tab="${top.board}"]`,'aria-selected'),'true','Show me opened the board the move names');
  assert.deepEqual(errors,[]);
  await context.close();
});

await check('Daeva Card role line: class, build and team under the class line; Change picks role and team, saves them and the first move follows',async()=>{
  // A saved Daeva (the roster keeps the role and team with it).
  const saved0={name:'TESTDAEVA',serverId:1308,serverName:'Meslamtaeda',characterId:info.profile.characterId,className:'Gladiator',level:12,raceName:'Elyos',region:'eu'};
  const {page,context,errors}=await open(`/hub/aetherium/?${daevaRef}`,{live:true,storage:{entries:[saved0],active:`1308:${info.profile.characterId}`}});
  await page.waitForSelector('#aeFirstMove.is-ready');
  assert.equal(await plainText(page,'#aeRoleLine'),'Gladiator · Greatsword bruiser DPS','Main role by default, no team for a build without variants');
  // Both edges in one read: the first-visit guide smooth-scrolls the Daeva Card into view after the page is ready, and
  // two reads can land on either side of a scroll step (Linux CI caught an 82px shift between them).
  const {chips,line}=await page.evaluate(()=>({chips:document.querySelector('#aeSummary .ae-chips').getBoundingClientRect().bottom,line:document.querySelector('#aeRolePick').getBoundingClientRect().top}));
  assert.ok(line>=chips-0.5,'The role line sits under the class line');
  assert.equal(await page.isHidden('#aeRoleForm'),true);
  assert.ok((await page.$eval('#aeRoleChange',el=>el.getBoundingClientRect().height))>=44,'Change is a 44px target');
  await page.click('#aeRoleChange');
  await page.selectOption('#aeCardRole','tank');
  assert.equal(await page.isVisible('#aeCardTeamField'),true,'The tank build has teams');
  await page.selectOption('#aeCardTeam','main-tank');
  await page.click('#aeRoleForm button[type="submit"]');
  await page.waitForFunction(()=>document.querySelector('#aeRoleLine')?.textContent.includes('Tank with damage'));
  assert.equal(await plainText(page,'#aeRoleLine'),'Gladiator · Tank with damage · Main tank, no Templar');
  const saved=await page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('aetherium.roster.v2')).rosters).flatMap(bucket=>bucket.entries)[0]);
  assert.deepEqual([saved.role,saved.team],['tank','main-tank'],'Saved with the Daeva');
  assert.match(await page.getAttribute('#aeAscentLink','href'),/role=tank&team=main-tank/,'The Ascent Plan link carries them');
  assert.match(await page.getAttribute('[data-first-move]','href'),/role=tank&team=main-tank/,'and so does Show me');
  assert.doesNotMatch(await plainText(page,'#aeFirstMoveText'),/Spend points on the \w+ and /,'Never two boards at once');
  assert.match(page.url(),/role=tank&team=main-tank/,'The shareable address carries them');
  await page.goto(`${base}/hub/aetherium/?${daevaRef}`);
  await page.waitForSelector('#aeFirstMove.is-ready');
  await page.waitForFunction(()=>document.querySelector('#aeRoleLine')?.textContent.includes('Tank with damage'));
  assert.equal(await plainText(page,'#aeRoleLine'),'Gladiator · Tank with damage · Main tank, no Templar','Remembered for this Daeva with no role in the address');
  assert.deepEqual(errors,[]);
  await context.close();
});

await check('step bar on the Daeva Card: step 1 current; with a Daeva it is ticked and steps 2 and 3 link on; without one they say Find your Daeva first',async()=>{
  const none=await open('/hub/aetherium/',{live:true});
  const bare=await stepsOf(none.page);
  assert.deepEqual(bare.map(step=>step.label),['Find your Daeva','See your setup','Your next moves']);
  assert.equal(bare[0].current,'step');
  assert.deepEqual(bare.filter(step=>step.locked).map(step=>step.note),['Find your Daeva first','Find your Daeva first']);
  assert.equal(await none.page.locator('#aeSteps a').count(),1);
  assert.equal(await none.page.locator('#aeHowThisWorks').count(),0,'No guide to reopen before a Daeva');
  assert.equal(await none.page.locator('[data-next]').count(),1,'One Next, even on the intro');
  assert.equal(await none.page.getAttribute('[data-next]','href'),'#aeSearch');
  assert.ok(await none.page.$eval('#aeSteps',el=>el===document.querySelector('main').firstElementChild),'The step bar is first under the ribbon');
  await none.context.close();
  const {page,context}=await open(`/hub/aetherium/?${daevaRef}`,{live:true});
  const steps=await stepsOf(page);
  assert.equal(steps[0].current,'step');
  assert.ok(steps[0].done&&steps[0].tick,'Step 1 is ticked once a Daeva is found');
  assert.ok(!steps.some(step=>step.locked));
  assert.match(steps[1].href,/^\/hub\/aetherium\/gear\/\?serverId=1308&characterId=[^&]+&region=eu$/);
  assert.match(steps[2].href,/^\/hub\/aetherium\/ascent\/\?serverId=1308&characterId=[^&]+&region=eu&class=gladiator$/);
  assert.equal(await page.locator('#aeHowThisWorks').count(),1);
  assert.ok(parseFloat(await style(page,'#aeSteps .ae-step-label','font-size'))>=14,'Step text at least 14px');
  await context.close();
});

await check('first-visit guide: three steps after the first Daeva, Skip and Done close it, it shows once per device, How this works brings it back',async()=>{
  const {page,context,errors}=await open('/hub/aetherium/',{live:true});
  assert.equal(await page.isHidden('#aeGuide'),true,'No guide before a Daeva');
  await page.fill('#aeNameInput',TEST_NAME);
  await page.click('#aeFind');
  await page.waitForSelector('#aeGuide:not([hidden])');
  const text=()=>plainText(page,'#aeGuide');
  assert.match(await text(),/Tip 1 of 3.*This is your Daeva\. Check it is the character you play/);
  assert.match(await page.getAttribute('#aeSummary .ae-summary-card','class'),/ae-guide-target/,'The card is lit up');
  assert.equal(await style(page,'.ae-guide-text','font-size'),'16px','Guide text is 16px');
  assert.equal(await page.locator('#aeGuide [data-guide="skip"]').count(),1,'Skip is there');
  await page.click('#aeGuide [data-guide="next"]');
  assert.match(await text(),/Tip 2 of 3.*This is your first move/);
  assert.match(await page.getAttribute('#aeFirstMove','class'),/ae-guide-target/);
  await page.click('#aeGuide [data-guide="next"]');
  assert.match(await text(),/Tip 3 of 3.*Next, see your setup/);
  assert.match(await page.getAttribute('#aeNext','class'),/ae-guide-target/,'The Next is lit up');
  assert.equal(await page.locator('#aeGuide [data-guide="skip"]').count(),0,'The last step has Done, not Skip');
  await page.click('#aeGuide [data-guide="back"]');
  assert.match(await text(),/Tip 2 of 3/);
  await page.click('#aeGuide [data-guide="skip"]');
  assert.equal(await page.isHidden('#aeGuide'),true,'Skip closes the guide');
  assert.equal(await page.locator('.ae-guide-target').count(),0);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('aetherium.guides.v1')).card),true,'Remembered on this device');
  await page.reload();
  await page.waitForFunction(()=>document.documentElement.dataset.aetheriumReady==='true');
  await page.waitForSelector('#aeFirstMove');
  await page.waitForTimeout(150);
  assert.equal(await page.isHidden('#aeGuide'),true,'Shown once');
  await page.click('#aeHowThisWorks');
  assert.match(await text(),/Tip 1 of 3/,'How this works brings it back');
  for(let i=0;i<2;i++)await page.click('#aeGuide [data-guide="next"]');
  await page.click('#aeGuide [data-guide="done"]');
  assert.equal(await page.isHidden('#aeGuide'),true,'Done closes it');
  assert.deepEqual(errors,[]);
  await context.close();
});

for(const width of [390,820,1280,1600,1920]){
  await check(`flow at ${width}: step bar, first move strip and Next line up with the card, no sideways scroll`,async()=>{
    const {page,context}=await open(`/hub/aetherium/?${daevaRef}`,{live:true,viewport:{width,height:900}});
    await page.waitForSelector('#aeFirstMove.is-ready');
    assert.ok((await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth))<=0,'scrolls sideways');
    const steps=await rectOf(page,'#aeSteps'),summary=await rectOf(page,'#aeSummary'),next=await rectOf(page,'#aeNext'),strip=await rectOf(page,'#aeFirstMove');
    assert.ok(Math.abs(steps.left-summary.left)<=1&&Math.abs(steps.right-summary.right)<=1,`step bar on the grid (${steps.left}/${steps.right} vs ${summary.left}/${summary.right})`);
    assert.ok(Math.abs(strip.left-summary.left)<=1&&Math.abs(strip.right-summary.right)<=1,'first move strip on the grid');
    assert.ok(Math.abs(next.left-summary.left)<=1&&Math.abs(next.right-summary.right)<=1,'Next row on the grid');
    const items=await page.$$eval('#aeSteps .ae-step',els=>els.map(el=>el.getBoundingClientRect().toJSON()));
    assert.ok(items.every(item=>item.height>=44),'every step at least 44px tall');
    for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++)assert.ok(items[i].right<=items[j].left+0.5||items[j].right<=items[i].left+0.5||items[i].bottom<=items[j].top+0.5||items[j].bottom<=items[i].top+0.5,`steps ${i} and ${j} overlap`);
    assert.ok((await rectOf(page,'[data-first-move]')).height>=44,'Show me at least 44px tall');
    if(process.env.AE_SHOTS&&(width===390||width===1600))await page.screenshot({path:resolve(process.env.AE_SHOTS,`first-move-${width}.png`),fullPage:true});
    await context.close();
  });
}

await check('home page and The Hub lead to The Aetherium, with the new words',async()=>{
  const context=await browser.newContext({serviceWorkers:'block'});
  // Public pages: nothing leaves the local server (fonts, streams, scripts on other hosts answer empty).
  await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.fulfill({status:204,body:''}));
  const page=await context.newPage();
  await page.goto(`${base}/`);
  // Path of Exile 2 leads The Universes, AION 2 sits third (Miguel, 27 Dec 2026); The Aetherium still leads The Tools.
  assert.deepEqual(await page.$$eval('#axUniRow .ax-slice',els=>els.slice(0,3).map(el=>el.dataset.game)),['pathofexile2','gta6','aion2'],'AION 2 sits third in The Universes');
  assert.equal(await page.$eval('#axUniRow .ax-slice a[href="/hub/aetherium/"]',el=>el.textContent.trim()),'Enter The Aetherium','The AION 2 slice leads in');
  assert.equal(await page.$eval('#axToolsSplit .ax-tool',el=>el.getAttribute('href')),'/hub/aetherium/','The Aetherium leads The Tools');
  assert.match(await page.$eval('#axToolsSplit .ax-tool .ax-tool-name',el=>el.textContent),/THE AETHERIUM/);
  assert.match(await page.$eval('#axTools',el=>el.textContent),/Destiny 2 build tools/,'The Destiny copy stays');
  assert.ok((await page.$$('a[href="/hub/aetherium/"]')).length>=2,'The universes slice and the tools panel both lead in');
  assert.doesNotMatch(await page.evaluate(()=>document.body.innerText),/[–—]/,'No dashes');
  await page.goto(`${base}/hub/`);
  const card=await page.$eval('#hubCards .platform-card',el=>({name:el.querySelector('h2').textContent,copy:el.querySelector('p').textContent,button:el.querySelector('.btn-primary').textContent.trim(),href:el.querySelector('.btn-primary').getAttribute('href')}));
  assert.equal(card.name,'The Aetherium');
  assert.equal(card.copy,'Type any AION 2 character name, in five regions, and get a plan for their level: what to level, what to enchant and what goes on the skill bar. Compare two characters, read the guide or open the map. No login needed.');
  assert.equal(card.button,'Enter The Aetherium');
  assert.equal(card.href,'/hub/aetherium/');
  assert.doesNotMatch(await page.evaluate(()=>document.body.innerText),/EU servers|Look up a Daeva/);
  await context.close();
});

/* ---------- Crisp polish (design/aetherium-crisp-polish, 10 Oct 2026): type, tokens, surfaces, ribbon, width, states ---------- */

// Tabs and the primary action may keep a little spacing (0.04em); every other label stays at 0.02em or less.
const TABS='[data-forge-destination-ribbon] a,.ae-gw-tabs a,.ae-gw-tab,.ae-planner-tab,.ae-macro-tabs span';
// Tiny badges and counts are the only text allowed at 13px; everything else is 14px or more, body text 16px.
const TINY='.ae-menu-badge,.ae-node-step,.ae-quest-num,.ae-mskill-rank,.ae-mskill-lv,.ae-mskill-bar,.ae-lock,.ae-stg-on,.ae-stg-lock,.ae-itile-badge,.ae-itile-name,.ae-mskill-name,.ae-stg-name,.ae-section-title small,.ae-roster-count,.ae-cite,.ae-tag,.ae-pick-level,.ae-board-cards b,.ae-keycap,.ae-guide-pill';
/** Every visible text node on the page: nothing under 13px (14px unless a badge, count or tab), tight spacing, Barlow for interface text, Michroma only on the title and the Daeva name. */
const typeAudit=page=>page.evaluate(({TABS,TINY})=>{
  const bad=[],seen=new Set();
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    if(!node.nodeValue.trim())continue;
    const el=node.parentElement;
    if(!el||seen.has(el)||el.closest('.ae-sr,script,style,noscript,.ax-drawer,header.apx-destination-header'))continue;
    seen.add(el);
    const box=el.getBoundingClientRect();
    if(!box.width||!box.height)continue;
    const s=getComputedStyle(el);
    if(s.visibility==='hidden'||s.display==='none')continue;
    const size=parseFloat(s.fontSize);
    const spacing=s.letterSpacing==='normal'?0:parseFloat(s.letterSpacing)/size;
    const tab=Boolean(el.closest(TABS)),primary=Boolean(el.closest('.ae-primary')),brand=Boolean(el.closest('h1:not(.ae-gw-title),.ae-name')),tiny=Boolean(el.closest(TINY));
    const where=`${el.tagName.toLowerCase()}${[...el.classList].map(c=>'.'+c).join('')} "${node.nodeValue.trim().slice(0,28)}"`;
    if(size<13)bad.push(`${where}: ${size}px`);
    else if(size<14&&!(tiny||tab||primary))bad.push(`${where}: ${size}px (only badges, counts and tabs may be 13px)`);
    if(spacing>(tab||primary?0.041:0.021))bad.push(`${where}: letter spacing ${spacing.toFixed(3)}em`);
    if(brand){if(!/Michroma/.test(s.fontFamily))bad.push(`${where}: title not in Michroma (${s.fontFamily})`);}
    else if(!/^"?Barlow"?,/.test(s.fontFamily))bad.push(`${where}: not Barlow (${s.fontFamily})`);
  }
  return bad;
},{TABS,TINY});
/** Field labels and small heads: sentence case, 14px, weight 700, no uppercase transform. */
const labelAudit=page=>page.$$eval('label.ae-field>span,.ae-eyebrow,.ae-section-title,.ae-slot-label,.ae-tile dt',els=>els.filter(el=>el.getBoundingClientRect().height).map(el=>{
  const s=getComputedStyle(el);const text=(el.firstChild?.nodeValue||el.textContent).trim();
  return {text,transform:s.textTransform,size:parseFloat(s.fontSize),weight:s.fontWeight,caps:text.length>1&&!/[a-z]/.test(text)};}));
/** Text that is cut off: an element that hides its overflow and whose words do not fit (an ellipsis on purpose is allowed). */
const clippedText=page=>page.evaluate(()=>{
  const out=[];
  for(const el of document.querySelectorAll('main *')){
    if(!el.childNodes.length||![...el.childNodes].some(n=>n.nodeType===3&&n.nodeValue.trim()))continue;
    const s=getComputedStyle(el);
    if(s.display==='none'||el.closest('.ae-sr,[hidden]'))continue;
    const clipsX=/hidden|clip/.test(s.overflowX)&&s.textOverflow!=='ellipsis'&&!el.closest('.ae-mskill,.ae-itile,.ae-stg-face,.ae-bar-cell,.ae-quest-text small');
    const clipsY=/hidden|clip/.test(s.overflowY)&&!el.closest('.ae-mskill,.ae-itile,.ae-stg-face,.ae-bar-cell,.ae-quest-text small');
    if((clipsX&&el.scrollWidth>el.clientWidth+1)||(clipsY&&el.scrollHeight>el.clientHeight+1))out.push(`${el.tagName.toLowerCase()}${[...el.classList].map(c=>'.'+c).join('')} "${el.textContent.trim().slice(0,30)}"`);
  }
  return out;
});
/** WCAG contrast of the colour tokens against the panel (see-through, composited over the page) and the solid panel. */
const contrastOf=page=>page.evaluate(()=>{
  const root=getComputedStyle(document.documentElement);
  const probe=document.createElement('span');document.body.append(probe);
  const rgba=value=>{probe.style.color='';probe.style.color=value;const m=getComputedStyle(probe).color.match(/[\d.]+/g).map(Number);return {r:m[0],g:m[1],b:m[2],a:m[3]??1};};
  const over=(top,under)=>({r:top.r*top.a+under.r*(1-top.a),g:top.g*top.a+under.g*(1-top.a),b:top.b*top.a+under.b*(1-top.a),a:1});
  const lum=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b);};
  const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return Math.round((x+.05)/(y+.05)*100)/100;};
  const token=name=>root.getPropertyValue(name).trim();
  const page=rgba(token('--ae-page')),panel=over(rgba(token('--ae-panel')),page),solid=rgba(token('--ae-panel-solid'));
  const out={panelAlpha:rgba(token('--ae-panel')).a};
  for(const [key,name] of Object.entries({text:'--ae-text',muted:'--ae-text-muted',dim:'--ae-text-dim',hairline:'--ae-hairline',hairlineStrong:'--ae-hairline-strong',gold:'--ae-gold'}))out[key]={panel:ratio(rgba(token(name)),panel),solid:ratio(rgba(token(name)),solid)};
  probe.remove();return out;
});
const lookOf=(page,selector,pseudo=null)=>page.$eval(selector,(el,pseudo)=>{const s=getComputedStyle(el,pseudo);return {radius:s.borderTopLeftRadius,clip:s.clipPath,bg:s.backgroundColor,image:s.backgroundImage,color:s.color,shadow:s.boxShadow,transition:s.transitionDuration,border:s.borderTopWidth,height:el.getBoundingClientRect().height,animation:s.animationName,content:s.content,size:parseFloat(s.fontSize)};},pseudo);
const CLASS_NAMES=['Gladiator','Templar','Assassin','Ranger','Sorcerer','Spiritmaster','Cleric','Chanter'];
const ROSTER8=()=>JSON.stringify(storeV2(['Al','Bea','Cleo','Dax','Eri','Finn','Gus','Hal'].map((name,i)=>saved(name,1308,'Meslamtaeda','eu',{characterId:`${name.toLowerCase()}=`,className:CLASS_NAMES[i],level:10+i}))));

await check('crisp type: body 16px, nothing under 13px, labels 14px at 0.02em or less in Barlow, sentence case, sizes in rem, tabular figures',async()=>{
  // The Gear page opens on a Daeva: with none it shows Find your Daeva first (#473), which has no labels to check.
  // Every width the pages render (10 Oct 2026): a media query can shrink a size at one width only (the class tiles did at 819 and under).
  for(const width of [390,820,1280,1600,1920])for(const [path,extra] of [['/hub/aetherium/',{'aetherium.roster.v2':ROSTER8()}],[`/hub/aetherium/gear/equipment/?${daevaRef}`,{}]]){
    const {page,context}=await open(path,{live:true,extra,viewport:{width,height:width<800?844:1000}});
    // The Daeva on the page first: measuring while the card is still arriving compares two different pages.
    await page.waitForSelector(path.includes('/gear/')?'#aeGear [data-slot-pos]':'#aeName');
    const bad=await typeAudit(page);
    assert.deepEqual(bad,[],`${path} at ${width}:\n${bad.join('\n')}`);
    const labels=await labelAudit(page);
    assert.ok(labels.length>=4,`${path} at ${width} has labels to check`);
    for(const label of labels){
      assert.equal(label.transform,'none',`${path} "${label.text}" is not uppercased by CSS`);
      assert.equal(label.caps,false,`${path} "${label.text}" is sentence case`);
      assert.equal(label.size,14,`${path} "${label.text}" is ${label.size}px`);
      assert.equal(label.weight,'700',`${path} "${label.text}" is bold`);
    }
    // Roster headings (Miguel, 25 Oct 2026: "fonts are a bit small on headers"): section heads at 20px, the server head at 17px.
    if(path==='/hub/aetherium/'){
      const heads=await page.$$eval('#aeRosterTitle,#aeClassesTitle,#aeRosterLocate',els=>els.filter(el=>el.getBoundingClientRect().height).map(el=>({id:el.id,size:parseFloat(getComputedStyle(el).fontSize),weight:getComputedStyle(el).fontWeight,transform:getComputedStyle(el).textTransform})));
      for(const head of heads){
        assert.ok(head.size>=(head.id==='aeRosterLocate'?17:20),`${head.id} is ${head.size}px at ${width}`);
        assert.equal(head.weight,'700');assert.equal(head.transform,'none');
      }
      const names=await page.$$eval('.ae-roster-open strong',els=>els.map(el=>parseFloat(getComputedStyle(el).fontSize)));
      assert.ok(names.length&&names.every(size=>size>=17),`Roster names at 17px (${names})`);
    }
    const body=await page.$eval('body',el=>{const s=getComputedStyle(el);return {size:parseFloat(s.fontSize),numbers:s.fontVariantNumeric,font:s.fontFamily};});
    assert.equal(body.size,16,'Body text is 16px');
    assert.equal(body.numbers,'tabular-nums','Numbers line up');
    assert.match(body.font,/^"?Barlow"?,/,'One sans family on the body');
    // Sizes are in rem: a bigger browser text setting scales every size with it.
    const before=await page.$$eval('body,label.ae-field>span,.ae-tile dd,.ae-section-title,.ae-slot strong,.ae-roster-count',els=>els.map(el=>parseFloat(getComputedStyle(el).fontSize)));
    await page.evaluate(()=>{document.documentElement.style.fontSize='20px';});
    const after=await page.$$eval('body,label.ae-field>span,.ae-tile dd,.ae-section-title,.ae-slot strong,.ae-roster-count',els=>els.map(el=>parseFloat(getComputedStyle(el).fontSize)));
    assert.deepEqual(after.map(v=>Math.round(v*100)/100),before.map(v=>Math.round(v*1.25*100)/100),'Every size follows the root font size');
    await page.evaluate(()=>{document.documentElement.style.fontSize='';});
    await context.close();
  }
  const card=await open('/hub/aetherium/',{live:true,extra:{'aetherium.roster.v2':ROSTER8()}});
  const field=await card.page.$eval('label.ae-field>span',el=>({size:parseFloat(getComputedStyle(el).fontSize),text:el.textContent}));
  assert.deepEqual(field,{size:14,text:'Character name'});
  assert.equal(await card.page.$eval('#aeRosterTitle',el=>el.textContent),'Your Daevas');
  assert.match(await card.page.$eval('h1',el=>getComputedStyle(el).fontFamily),/Michroma/,'The page title keeps Michroma');
  assert.match(await card.page.$eval('.ae-name',el=>getComputedStyle(el).fontFamily),/Michroma/,'The Daeva name keeps Michroma');
  await card.context.close();
});

await check('crisp at 200 percent zoom: no clipped text and no sideways scroll on the Daeva Card and the Gear page',async()=>{
  // 200 percent browser zoom on a 1600 window is an 800px viewport; the roster carries eight Daevas with long names.
  for(const [path,extra] of [['/hub/aetherium/',{'aetherium.roster.v2':ROSTER8()}],['/hub/aetherium/gear/equipment/',{}]]){
    const {page,context}=await open(path,{live:true,viewport:{width:800,height:500},extra});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    assert.ok(overflow<=0,`${path} scrolls sideways by ${overflow}px at 200 percent`);
    const clipped=await clippedText(page);
    assert.deepEqual(clipped,[],`${path} clips text at 200 percent:\n${clipped.join('\n')}`);
    await context.close();
  }
});

await check('crisp tokens: muted text at least 4.5:1 and the hairline at least 1.6:1 against the panel; panels solid under reduced transparency',async()=>{
  const {page,context}=await open('/hub/aetherium/');
  const c=await contrastOf(page);
  console.log(`      contrast on the panel: text ${c.text.panel}:1, muted ${c.muted.panel}:1, dim ${c.dim.panel}:1, hairline ${c.hairline.panel}:1, strong hairline ${c.hairlineStrong.panel}:1, gold ${c.gold.panel}:1 (solid panel: muted ${c.muted.solid}:1, hairline ${c.hairline.solid}:1)`);
  assert.ok(c.panelAlpha<1,'The panel is see-through so the page glow shows');
  assert.ok(c.muted.panel>=4.5&&c.muted.solid>=4.5,`muted text ${c.muted.panel}:1`);
  assert.ok(c.dim.panel>=4.5&&c.dim.solid>=4.5,`dim notes ${c.dim.panel}:1`);
  assert.ok(c.text.panel>=7,`body text ${c.text.panel}:1`);
  assert.ok(c.hairline.panel>=1.6&&c.hairline.solid>=1.6,`hairline ${c.hairline.panel}:1`);
  const glow=await page.$eval('body',el=>{const s=getComputedStyle(el);return {image:s.backgroundImage,attachment:s.backgroundAttachment};});
  assert.equal((glow.image.match(/radial-gradient/g)||[]).length,2,'Two soft glows at the top of the page');
  assert.doesNotMatch(glow.attachment,/fixed/,'No fixed background attachment');
  assert.equal(await page.$$eval('.ae-panel,.ae-gw,[data-forge-destination-ribbon]',els=>els.map(el=>getComputedStyle(el).backdropFilter).filter(v=>v&&v!=='none').length),0,'No backdrop filter on large areas');
  const panel=await lookOf(page,'.ae-panel');
  assert.equal(panel.border,'1px','Hairline border on the panel');
  assert.ok((panel.shadow.match(/rgba\(/g)||[]).length>=3,`Top highlight plus a two-layer shadow (${panel.shadow})`);
  // The Daeva Card has its photo backdrop (design/aetherium-page-photos-v1), so its panels are solid over it; the see-through token stays.
  assert.ok(await page.$eval('body',el=>el.classList.contains('ae-backdrop')),'The Daeva Card has its photo backdrop');
  assert.doesNotMatch(panel.bg,/rgba\(.*0\.\d+\)$/,'The panel is solid over the photo');
  // Reduced transparency (Chromium emulation through CDP): the panel turns solid.
  const cdp=await context.newCDPSession(page);
  await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
  await page.waitForTimeout(50);
  assert.doesNotMatch(await page.$eval('.ae-panel',el=>getComputedStyle(el).backgroundColor),/rgba\(.*0\.\d+\)$/,'Solid panels when transparency is reduced');
  await context.close();
});

await check('crisp surfaces: AX logo, strobe stroke and notched corners on tabs, buttons and tiles; squared surfaces with pills only on chips and counts; gold gradient inside the notched primary action; outline on the rest',async()=>{
  const {page,context}=await open('/hub/aetherium/',{live:true,extra:{'aetherium.roster.v2':ROSTER8()}});
  // Find character turns from gold to an outline once the Daeva is on the card; its colour change animates over 150ms.
  // Wait for the card and for that change to finish, not a fixed time (a loaded machine reads the card later).
  await page.waitForSelector('#aeName');
  await page.waitForFunction(()=>document.querySelector('#aeFind').getAnimations().every(animation=>animation.playState!=='running'));
  const logo=await page.$eval('header.apx-destination-header .apx-destination-brand',el=>({href:el.getAttribute('href'),img:Boolean(el.querySelector('img')),shown:el.querySelector('img').getBoundingClientRect().width>0,wordmark:el.querySelector('.ax-wordmark')?.textContent.replace(/\s+/g,'')}));
  assert.deepEqual(logo,{href:'/',img:true,shown:true,wordmark:'ASTRIXPARADOX'},'The AX logo beside the wordmark, linking home');
  // The strobe stroke: the shell draws it as a pseudo-element with the pulse animation, in the Aetherium blue.
  const ribbonStroke=await lookOf(page,'[data-forge-destination-ribbon] a[aria-current="page"]','::before');
  assert.match(ribbonStroke.animation,/ax-stroke-pulse/,'Strobe on the tab');
  assert.match(ribbonStroke.image,/linear-gradient/,'Strobe gradient on the tab');
  for(const selector of ['#aeFind','#aeAscentLink','.ae-roster-open','.ae-roster-remove']){
    const stroke=await lookOf(page,selector,'::after');
    assert.match(stroke.animation,/ax-stroke-pulse/,`Strobe on ${selector}`);
  }
  assert.equal(await page.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--ax-stroke').trim()),'#4fb6ff','The strobe runs in the Aetherium blue');
  // Notched corners: buttons and tiles keep the AX clip; panels draw the notch at the corner so they keep their shadow.
  for(const selector of ['#aeFind','#aeAscentLink','[data-next]','.ae-roster-remove']){
    assert.match((await lookOf(page,selector)).clip,/^polygon\(/,`${selector} is notched`);
  }
  for(const selector of ['.ae-tile','.ae-roster-open']){
    const look=await lookOf(page,selector);
    // Cylinder buttons (Miguel, 17 Oct 2026): a roster entry is a rounded button; the stat tile keeps its notch.
    if(selector==='.ae-roster-open')assert.ok(look.clip==='none'&&parseFloat(look.radius)>=20,`${selector} is a rounded cylinder (${look.clip}, ${look.radius})`);
    else assert.match(look.clip,/^polygon\(/,`${selector} is notched`);
    assert.match(look.shadow,/inset 1px 1px 0px rgba\(255, 255, 255, 0\.07\), rgba\(0, 0, 0, 0\.45\) -1px -1px 0px inset|rgba\(255, 255, 255, 0\.07\) 1px 1px 0px 0px inset, rgba\(0, 0, 0, 0\.45\) -1px -1px 0px 0px inset/,`${selector} has the raised bevel (${look.shadow})`);
  }
  const notch=await lookOf(page,'.ae-panel','::before');
  assert.equal(notch.content,'""','The panel has its notched corner');
  assert.match(notch.image,/linear-gradient\(to (bottom left|left bottom)/,'drawn at the top-right corner');
  // Squared surfaces: no radius on bars, buttons, inputs, tabs, tiles and panels. Pills only on chips and counts.
  // Cylinder buttons (Miguel, 17 Oct 2026): what a player picks (the server picker, a roster entry) is a rounded cylinder.
  for(const selector of ['#aeServer','.ae-roster-open']){
    const look=await lookOf(page,selector);
    assert.ok(parseFloat(look.radius)>=Math.min(look.height/2,20),`${selector} is a cylinder (${look.radius} on ${look.height}px)`);
  }
  for(const selector of ['.ae-panel','#aeFind','#aeAscentLink','#aeNameInput','.ae-tile','#aeSource','[data-forge-destination-ribbon] a[aria-current="page"]','.ae-roster-remove','.ae-portrait','.ae-roster-class']){
    assert.equal((await lookOf(page,selector)).radius,'0px',`${selector} is squared`);
  }
  for(const selector of ['.ae-chips li','#aeRosterCount']){
    const look=await lookOf(page,selector);
    assert.ok(parseFloat(look.radius)>=look.height/2,`${selector} is a pill (${look.radius} on ${look.height}px)`);
    assert.equal(look.border,'1px',`${selector} has a hairline`);
    assert.ok(look.size>=13,`${selector} text is ${look.size}px`);
  }
  const faction=await lookOf(page,'.ae-chip-faction');
  assert.equal(faction.color,GOLD,'The faction chip keeps the faction colour');
  // Walkthrough fix (11 Oct 2026): with a Daeva on the card the one gold action is the bottom Next (step 2); Find character and Open Ascent Plan are outlines.
  const primary=await lookOf(page,'[data-next]');
  assert.match(primary.image,/^linear-gradient\(rgb\(244, 210, 124\) 0%, rgb\(226, 181, 79\) 55%, rgb\(201, 154, 53\) 100%\)$/,'Gold top to bottom');
  assert.equal(primary.color,'rgb(27, 20, 6)','Dark text on the gold');
  assert.ok(primary.height>=44,'Primary action at least 44px tall');
  assert.equal(await page.$$eval('main .ae-primary',els=>els.filter(el=>el.getBoundingClientRect().height).length),1,'One gold action per view: the Next');
  for(const selector of ['#aeFind','#aeAscentLink','.ae-roster-remove']){
    const look=await lookOf(page,selector);
    assert.equal(look.bg,'rgba(0, 0, 0, 0)',`${selector} has no fill`);
    assert.equal(look.image,'none',`${selector} has no gradient`);
    assert.match(look.shadow,/inset/,`${selector} has an outline ring`);
    assert.equal(look.color,GOLD_HI,`${selector} text in the accent`);
  }
  // The active roster card: a soft accent tint with a 1px accent ring.
  const active=await lookOf(page,'.ae-roster-slot.is-active .ae-roster-open');
  assert.notEqual(active.bg,await page.$eval('.ae-roster-slot:not(.is-active) .ae-roster-open',el=>getComputedStyle(el).backgroundColor),'The active Daeva is tinted');
  // Every hover and colour change animates over 150ms; every clickable thing has a focus ring.
  for(const selector of ['#aeFind','#aeAscentLink','.ae-roster-open','.ae-tile','[data-forge-destination-ribbon] a','#aeNameInput']){
    assert.match((await lookOf(page,selector)).transition,/0\.15s/,`${selector} animates over 150ms`);
  }
  await page.focus('[data-forge-destination-ribbon] a:not([aria-current])');
  const ring=await page.$eval('[data-forge-destination-ribbon] a:not([aria-current])',el=>{const s=getComputedStyle(el);return {visible:el.matches(':focus-visible'),width:s.outlineWidth,style:s.outlineStyle};});
  assert.deepEqual(ring,{visible:true,width:'2px',style:'solid'},'Keyboard focus ring on a tab');
  await page.focus('[data-official-link="character"]');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(250); // the ring animates in over 150ms
  const button=await page.$eval('#aeAscentLink',el=>({focused:el.matches(':focus-visible'),shadow:getComputedStyle(el).boxShadow}));
  assert.equal(button.focused,true,'Tab reaches the button');
  assert.match(button.shadow,/inset 0px 0px 0px 2px|0px 0px 0px 2px inset/,`Keyboard focus ring on a button (${button.shadow})`);
  await context.close();
});

await check('crisp ribbon: one raised bar, exactly one active tab as a dark gold box, no underline; Destiny pages keep the shared ribbon',async()=>{
  const {page,context}=await open('/hub/aetherium/');
  const bar=await page.$eval('[data-forge-destination-ribbon]',el=>{const s=getComputedStyle(el);return {border:s.borderBottomWidth,shadow:s.boxShadow,blur:s.backdropFilter};});
  assert.equal(bar.border,'1px');assert.notEqual(bar.shadow,'none');assert.equal(bar.blur,'none');
  const tabs=await page.$$eval('[data-forge-destination-ribbon] .apx-destination-ribbon a',links=>links.map(a=>{const s=getComputedStyle(a),after=getComputedStyle(a,'::after');
    return {text:a.textContent,current:a.getAttribute('aria-current')==='page',color:s.color,bg:s.backgroundColor,radius:s.borderTopLeftRadius,spacing:Math.round(parseFloat(s.letterSpacing)/parseFloat(s.fontSize)*1000)/1000,underline:after.display!=='none'&&after.content!=='none',font:s.fontFamily,size:parseFloat(s.fontSize),height:a.getBoundingClientRect().height};}));
  assert.deepEqual(tabs.map(t=>t.text),['Daeva Card','Gear Ledger','Ascent Plan','Guide','Atreia Atlas','The Hub']);
  assert.equal(tabs.filter(t=>t.current).length,1,'Exactly one active tab');
  for(const tab of tabs){
    assert.equal(tab.underline,false,`${tab.text}: no underline bar`);
    assert.ok(tab.spacing<=0.041,`${tab.text}: spacing ${tab.spacing}em`);
    assert.match(tab.font,/^"?Barlow"?,/,`${tab.text}: Barlow`);
    assert.equal(tab.size,13,`${tab.text}: ${tab.size}px`);
    assert.equal(tab.radius,'0px',`${tab.text}: squared`);
    assert.ok(tab.height>=36,`${tab.text}: ${tab.height}px tall`);
    if(tab.current){assert.equal(tab.color,GOLD,'Active tab in gold');assert.notEqual(tab.bg,'rgba(0, 0, 0, 0)','Active tab is a dark box');}
    else assert.equal(tab.bg,'rgba(0, 0, 0, 0)',`${tab.text}: plain text`);
  }
  await context.close();
  // Every rule in aetherium.css is scoped to the Aetherium, so a Destiny page could never pick it up (selector lists split on commas outside brackets).
  const splitList=list=>{const out=[];let depth=0,start=0;for(let i=0;i<list.length;i++){const ch=list[i];if(ch==='(')depth++;else if(ch===')')depth--;else if(ch===','&&depth===0){out.push(list.slice(start,i).trim());start=i+1;}}out.push(list.slice(start).trim());return out.filter(Boolean);};
  const css=await readFile(resolve(root,'astrix-app/pages/aetherium/aetherium.css'),'utf8');
  const selectors=css.replace(/\/\*[\s\S]*?\*\//g,'').replace(/@(media|layer|supports)[^{]*\{/g,'').replace(/@keyframes[^{]*\{[\s\S]*?\}\s*\}/g,'').split('}').map(block=>block.slice(0,block.indexOf('{')).trim()).filter(Boolean).flatMap(splitList);
  const stray=selectors.filter(s=>!/^(html\b|:root|\.ae-|#ae|\.aetherium-page|body\.aetherium-page|html body\.aetherium-page)/.test(s));
  assert.deepEqual(stray,[],'Every selector starts with an Aetherium scope');
  // A Destiny page with the shared ribbon: the shell's own look, untouched (wide uppercase tabs with the underline bar, no Aetherium stylesheet).
  const destiny=await browser.newContext({serviceWorkers:'block',viewport:{width:1600,height:1000}});
  await destiny.route('**/*',route=>(/^http:\/\/127\.0\.0\.1/.test(route.request().url())?route.continue():route.abort()));
  const forge=await destiny.newPage();
  await forge.goto(`${base}/hub/workbench/td2/`,{waitUntil:'domcontentloaded'});
  await forge.waitForSelector('[data-forge-destination-ribbon] a');
  assert.equal(await forge.locator('link[href*="aetherium.css"]').count(),0,'No Aetherium stylesheet on a Destiny page');
  const shared=await forge.$eval('[data-forge-destination-ribbon] .apx-destination-ribbon a',a=>{const s=getComputedStyle(a),after=getComputedStyle(a,'::after');return {spacing:Math.round(parseFloat(s.letterSpacing)/parseFloat(s.fontSize)*100)/100,upper:s.textTransform,radius:s.borderTopLeftRadius,underline:after.display,bar:getComputedStyle(a.closest('[data-forge-destination-ribbon]')).backgroundColor};});
  assert.deepEqual(shared,{spacing:0.16,upper:'uppercase',radius:'0px',underline:'block',bar:'rgba(11, 11, 12, 0.94)'},'The shared ribbon is as the shell draws it');
  await destiny.close();
});

for(const [width,height] of [[1600,1000],[1920,1080]]){
  await check(`crisp width at ${width}: content 1200 wide with 24px gutters (the Daevas stand in the margins), roster in two columns of compact cards with a class icon, no empty band`,async()=>{
    const {page,context}=await open('/hub/aetherium/',{live:true,viewport:{width,height},extra:{'aetherium.roster.v2':ROSTER8()}});
    const main=await page.$eval('main',el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {left:r.left,width:r.width,padL:parseFloat(s.paddingLeft),padR:parseFloat(s.paddingRight)};});
    // Daeva Card light and dark sides (Miguel, 25 Oct 2026): the card is 1200 wide so the two Daevas stand tall in the margins.
    assert.equal(main.width-main.padL-main.padR,1200,'Content is 1200 wide');
    assert.equal(main.padL,24);
    assert.ok(Math.abs(main.left+main.padL-(width-1200)/2)<=1,'Centred');
    const cards=await page.$$eval('.ae-roster-slot.is-filled',items=>items.map(el=>{const r=el.getBoundingClientRect(),img=el.querySelector('img.ae-roster-class');return {top:Math.round(r.top),height:r.height,icon:img?{src:img.getAttribute('src'),w:img.getBoundingClientRect().width,h:img.getBoundingClientRect().height}:null};}));
    assert.equal(cards.length,8);
    assert.equal(new Set(cards.map(c=>c.top)).size,4,'8 Daevas in two columns: four rows');
    assert.equal(new Set(cards.map(c=>c.height)).size,1,'Equal heights');
    for(const card of cards){
      assert.ok(card.icon,'A class icon on each card');
      assert.match(card.icon.src,/^https:\/\/assets\.playnccdn\.com\/.*board_icon_start_[a-z]+\.png$/,'The class art we already hotlink');
      assert.equal(card.icon.w,32);assert.equal(card.icon.h,32);
    }
    assert.equal(new Set(cards.map(c=>c.icon.src)).size,8,'Each class has its own icon');
    const panelsLeft=await page.$$eval('.ae-search, .ae-summary-card, #aeRoster',els=>[...new Set(els.map(el=>Math.round(el.getBoundingClientRect().left)))]);
    assert.equal(panelsLeft.length,1,'Search, Daeva Card and roster share the left edge');
    if(height===1080){
      const band=await page.evaluate(()=>{const main=document.querySelector('main');const last=[...main.children].map(el=>el.getBoundingClientRect()).filter(r=>r.height>0).at(-1);return document.querySelector('footer').getBoundingClientRect().top-last.bottom;});
      assert.ok(band>=0&&band<=56,`No empty band under the content (${Math.round(band)}px)`);
    }
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    assert.ok(overflow<=0,'No sideways scroll');
    if(process.env.AE_SHOTS)await page.screenshot({path:resolve(process.env.AE_SHOTS,`crisp-daeva-card-${width}.png`),fullPage:true});
    await context.close();
  });
}

await check('crisp loading: skeletons in the final shape (portrait, name bar, chips, four stat tiles) with a shimmer, none under reduced motion',async()=>{
  for(const motion of ['no-preference','reduce']){
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1600,height:1000},reducedMotion:motion});
    const page=await context.newPage();
    await page.route(/\.mjs/,route=>route.abort());
    await page.route(/playnccdn\.com|plaync\.com|typekit\.net/,route=>route.fulfill({status:204,body:''}));
    await page.goto(`${base}/hub/aetherium/`);
    const shape=await page.evaluate(()=>{
      const card=document.querySelector('#aeSummary .ae-summary-card.ae-skeleton');
      const box=sel=>card.querySelector(sel).getBoundingClientRect();
      const portrait=box('.ae-portrait.ae-sk');
      return {portrait:Math.round(portrait.width/portrait.height*100)/100,name:box('.ae-sk-name').width>100,chips:[...card.querySelectorAll('.ae-sk-chip')].map(el=>getComputedStyle(el).borderRadius),tiles:[...new Set([...card.querySelectorAll('.ae-sk-tile')].map(el=>Math.round(el.getBoundingClientRect().top)))].length,tileCount:card.querySelectorAll('.ae-sk-tile').length,
        plan:Boolean(document.querySelector('#aeSummary .ae-plan-card.ae-skeleton .ae-sk-btn')),words:document.querySelector('#aeSummary .ae-sr').textContent,shimmer:getComputedStyle(card.querySelector('.ae-sk'),'::after').animationName,visible:getComputedStyle(document.querySelector('#aeSummary .ae-sr')).position};
    });
    assert.ok(Math.abs(shape.portrait-5/6)<0.02,`Portrait shape 5:6 (${shape.portrait})`);
    assert.ok(shape.name,'A name bar');
    assert.equal(shape.chips.length,5,'Five chips');
    assert.ok(shape.chips.every(r=>parseFloat(r)>=100),'Chips are pills');
    assert.equal(shape.tileCount,4,'Four stat tiles');
    assert.equal(shape.tiles,1,'Tiles on one row at 1600');
    assert.equal(shape.plan,true,'The plan card has its button shape');
    assert.equal(shape.words,'Reading your character.','The words are still there for screen readers');
    assert.equal(shape.visible,'absolute','and visually hidden');
    assert.equal(shape.shimmer,motion==='reduce'?'none':'ae-shimmer',`Shimmer with motion ${motion}`);
    assert.equal(await page.$eval('#aeRoster .ae-loading',el=>el.classList.contains('ae-sk')&&el.getBoundingClientRect().height>=64),true,'The roster loading row is a compact card shape');
    await context.close();
  }
});

await check('crisp at 390: no sideways scroll, 16px gutter, type still tight, roster cards one height, nothing clipped',async()=>{
  const {page,context}=await open('/hub/aetherium/',{live:true,viewport:{width:390,height:844},extra:{'aetherium.roster.v2':ROSTER8()}});
  assert.ok((await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth))<=0,'No sideways scroll');
  const bad=await typeAudit(page);
  assert.deepEqual(bad,[],bad.join('\n'));
  const clipped=await clippedText(page);
  assert.deepEqual(clipped,[],clipped.join('\n'));
  assert.equal(await page.$eval('main',el=>parseFloat(getComputedStyle(el).paddingLeft)),16,'16px gutter on a phone');
  const heights=await page.$$eval('.ae-roster-slot.is-filled',items=>[...new Set(items.map(el=>el.getBoundingClientRect().height))]);
  assert.equal(heights.length,1,'Roster cards one height');
  if(process.env.AE_SHOTS)await page.screenshot({path:resolve(process.env.AE_SHOTS,'crisp-daeva-card-390.png'),fullPage:true});
  await context.close();
});

/* ---------- Official NCSOFT links (feature/aetherium-official-links, 10 Oct 2026): the one allowed outbound link, on an allowlist ---------- */

await check('every external link on every Aetherium page is an official NCSOFT AION 2 page, opens in a new tab with noopener noreferrer, and the footer carries the official site link',async()=>{
  const live=`?${daevaRef}`;
  const pages=['/hub/aetherium/','/hub/aetherium/gear/','/hub/aetherium/gear/equipment/','/hub/aetherium/skills/','/hub/aetherium/daevanion/',
    '/hub/aetherium/ascent/','/hub/aetherium/ascent/mastery/','/hub/aetherium/ascent/skill-bar/','/hub/aetherium/ascent/stigma/','/hub/aetherium/ascent/daevanion/','/hub/aetherium/ascent/macro/','/hub/aetherium/ascent/stats/'];
  for(const path of pages){
    for(const withDaeva of [false,true]){
      const {page,context}=await open(withDaeva?`${path}${live}${path.includes('ascent')||path.includes('skills')||path.includes('daevanion')?'&class=gladiator':''}`:path,{live:true});
      if(path.includes('ascent/daevanion')&&withDaeva)await page.waitForSelector('.ae-board-grid');
      const external=await page.$$eval('a[href]',links=>links.map(a=>({href:a.href,target:a.target,rel:a.rel,text:a.textContent.trim()})).filter(link=>/^https?:/.test(link.href)&&!link.href.startsWith(location.origin)));
      for(const link of external){
        const host=new URL(link.href).hostname;
        assert.ok(host==='aion2.plaync.com'||host==='plaync.com'||host.endsWith('.plaync.com'),`${path}: ${link.href} is not an official NCSOFT page`);
        assert.equal(link.target,'_blank',`${path}: ${link.href} opens in a new tab`);
        assert.match(link.rel,/\bnoopener\b/);assert.match(link.rel,/\bnoreferrer\b/);
      }
      const footer=await page.$eval('footer .ae-official',el=>({text:el.textContent.replace(/\s+/g,' ').trim(),href:el.querySelector('a').getAttribute('href'),size:parseFloat(getComputedStyle(el.querySelector('a')).fontSize)}));
      assert.equal(footer.text,'AION 2 is made by NCSOFT. Visit the official AION 2 site',path);
      assert.equal(footer.href,'https://aion2.plaync.com/en-us/index');
      assert.ok(footer.size>=14,`${path}: the link reads at ${footer.size}px`);
      assert.doesNotMatch(await page.evaluate(()=>document.body.innerText),/[–—]/,`${path}: no dashes`);
      await context.close();
    }
  }
});

await check('Daeva Card: Play AION 2 on the intro, View on the official AION 2 site on a loaded card, both official and quiet',async()=>{
  const intro=await open('/hub/aetherium/',{live:true});
  const play=await intro.page.$eval('#aeIntro [data-official-link="play"]',a=>({href:a.getAttribute('href'),text:a.textContent,target:a.target,rel:a.rel,size:parseFloat(getComputedStyle(a).fontSize),bg:getComputedStyle(a).backgroundImage}));
  assert.deepEqual([play.href,play.text,play.target],['https://aion2.plaync.com/en-us/index','Play AION 2','_blank']);
  assert.match(play.rel,/noopener noreferrer/);
  assert.ok(play.size>=14);
  assert.equal(play.bg,'none','A text link, not a button or banner');
  assert.equal(await intro.page.locator('[data-official-link="character"]').count(),0,'No character link before a Daeva');
  await intro.context.close();
  const {page,context}=await open(`/hub/aetherium/?${daevaRef}`,{live:true});
  const card=await page.$eval('#aeSummary [data-official-link="character"]',a=>({href:a.getAttribute('href'),text:a.textContent,target:a.target,rel:a.rel,size:parseFloat(getComputedStyle(a).fontSize)}));
  // The address of one character's own official page is not confirmed yet, so the link goes to the official characters index.
  assert.deepEqual([card.href,card.text,card.target],['https://aion2.plaync.com/en-us/characters/index','View on the official AION 2 site','_blank']);
  assert.match(card.rel,/noopener noreferrer/);
  assert.ok(card.size>=14);
  assert.ok(await page.$eval('#aeSummary [data-official-link="character"]',a=>a.closest('.ae-summary-card')!==null),'On the card itself');
  await context.close();
});


/* ---------- More character info (12 Oct 2026) ---------- */
const grey=page=>page.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--ae-grade-epic').trim());
const seen=(page,selector)=>page.$eval(selector,el=>el.innerText.replace(/\s+/g,' ').trim());
const overflowX=page=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);

await check('Daeva Card: the legion line only with data, and the slim row (title effects set, Daevanion overall)',async()=>{
  const {page,context,calls,errors}=await open(`/hub/aetherium/?${refOf(L45)}`,{live:true});
  // Role aware: the first move reads its board after first paint, so only character reads are counted for it.
  assert.deepEqual(calls.filter(path=>path!=='/aion2/daevanion'),['/aion2/character'],'First paint is still one character call');
  assert.equal(await plainText(page,'#aeLegion'),'Legion TESTLEGION');
  assert.equal(await plainText(page,'#aeFacts [data-fact="titles"]'),'Title effects 3 of 3 set');
  assert.equal(await plainText(page,'#aeFacts [data-fact="daevanion"]'),'Daevanion 20% overall');
  assert.match(await page.getAttribute('#aeFacts [data-fact="titles"] a','href'),/^\/hub\/aetherium\/gear\/titles\/\?serverId=1308/);
  const tiles=await boxOf(page,'#aeSummary .ae-tiles'),facts=await boxOf(page,'#aeFacts');
  assert.ok(Math.abs(tiles.left-facts.left)<1&&Math.abs(tiles.right-facts.right)<1,'The row lines up with the stat tiles');
  assert.ok(await page.$$eval('#aeFacts a',els=>els.every(el=>el.getBoundingClientRect().height>=44)),'44px targets');
  const text=await page.evaluate(()=>document.body.innerText);
  assert.doesNotMatch(text,/59|297/,'No overall title total: it does not match the game yet');
  assert.doesNotMatch(text,/Ranking/i,'No ranking: the data has none');
  assert.deepEqual(errors,[]);
  await context.close();
  const none=await open(`/hub/aetherium/?${daevaRef}`,{live:true});
  assert.equal(await none.page.locator('#aeLegion').count(),0,'No legion in the data: no line, never a placeholder');
  await none.context.close();
});

await check('Titles page: title shown at the top, three equipped effects with per-category counts, confirmed labels, class tags, Epic colour, never Legend',async()=>{
  for(const width of [390,1600]){
    const {page,context,calls,errors}=await open(`/hub/aetherium/gear/titles/?${refOf(L45)}`,{live:true,viewport:{width,height:900}});
    assert.deepEqual(calls,['/aion2/character']);
    assert.equal(await plainText(page,'#aeTitleShownTitle'),'Title shown');
    assert.equal(await plainText(page,'[data-title-shown]'),"I'll Finish This");
    assert.equal(await page.getAttribute('[data-title-shown]','data-grade'),'rare');
    assert.equal(await plainText(page,'#aeEffectsTitle'),'Equipped effects');
    assert.deepEqual(await page.$$eval('[data-title-category]',els=>els.map(el=>el.dataset.titleCategory)),['attack','defense','other']);
    assert.deepEqual(await page.$$eval('[data-title-category] .ae-section-title',els=>els.map(el=>el.textContent.trim())),['Offensive','Defensive','Other']);
    assert.deepEqual(await page.$$eval('[data-title-count]',els=>els.map(el=>el.textContent.replace(/\s+/g,' ').trim())),['19 of 103 collected','15 of 95 collected','25 of 99 collected']);
    assert.equal(await page.locator('#aeTitlesTotal').count(),0,'No overall total');
    const text=await page.evaluate(()=>document.body.innerText);
    assert.doesNotMatch(text,/\b59\b|\b297\b/,'The overall count never shows');
    assert.doesNotMatch(text,/Legend/,'Never the word Legend');
    assert.doesNotMatch(text,/Also gives|not confirmed/i,'The old labels and the unconfirmed line are gone');
    assert.deepEqual(await page.$$eval('[data-title-category="attack"] .ae-item-sec',els=>els.map(el=>el.textContent.trim())),['Equip effect','Always on once collected']);
    assert.deepEqual(await page.$$eval('[data-title-category="attack"] [data-rule-status]',els=>els.map(el=>el.dataset.ruleStatus)),['confirmed','confirmed']);
    assert.deepEqual(await page.$$eval('[data-title-category="attack"] [data-title-list="effect"] li',els=>els.map(el=>[el.querySelector('span').textContent,el.dataset.lineTag??null])),[['PvE Attack +25',null],['Attack Bonus +20','useful']]);
    assert.deepEqual(await page.$$eval('[data-title-category="attack"] [data-title-list="owned"] li',els=>els.map(el=>[el.querySelector('span').textContent,el.dataset.lineTag??null])),[['Accuracy Bonus +10','high']]);
    assert.equal(await plainText(page,'[data-title-category="attack"] .ae-tworn-name'),'Failed Entrepreneur');
    assert.equal(await page.getAttribute('[data-title-category="attack"] .ae-tworn-name','data-grade'),'epic');
    const colour=await page.$eval('[data-title-category="attack"] .ae-tworn-name',el=>getComputedStyle(el).color);
    const epic=await page.evaluate(hex=>{const el=document.createElement('i');el.style.color=hex;document.body.append(el);const c=getComputedStyle(el).color;el.remove();return c;},await grey(page));
    assert.equal(colour,epic,'The Epic title name is in the Epic grade colour (blue)');
    assert.equal(await plainText(page,'[data-title-category="attack"] .ae-tworn-grade'),'Epic');
    const cats=await page.$$eval('[data-title-category]',els=>els.map(el=>{const r=el.getBoundingClientRect();return {top:Math.round(r.top),left:r.left,width:r.width};}));
    if(width>=900)assert.ok(cats.every(c=>c.top===cats[0].top),'Three categories side by side on wide screens');
    else assert.ok(cats[1].top>cats[0].top&&Math.abs(cats[1].left-cats[0].left)<1,'One column on a phone');
    assert.ok(await overflowX(page)<=0,`no sideways scroll at ${width}`);
    if(process.env.AE_SHOTS)await page.screenshot({path:resolve(process.env.AE_SHOTS,`titles-${width}.png`),fullPage:true});
    assert.deepEqual(errors,[]);
    await context.close();
  }
});

await check('Gear page: five Arcana slots filled or empty with a card each, exceed only above 0, Appearance only with skins',async()=>{
  const {page,context,errors}=await open(`/hub/aetherium/gear/equipment/?${refOf(L45)}`,{live:true});
  assert.equal(await page.locator('#aeArcana > li').count(),5,'Always the five Arcana slots');
  assert.equal(await page.locator('#aeArcana [data-arcana-empty]').count(),5,'None worn in the capture: five empty slots');
  assert.equal(await plainText(page,'#aeArcanaCount'),'0 of 5 worn');
  assert.equal(await page.isVisible('#aeArcanaNone'),true);
  await page.click('#aeArcana [data-arcana-empty="1"]');
  assert.equal(await plainText(page,'#aeInfoTitle'),'No Arcana yet');
  assert.match(await plainText(page,'#aeInfo [data-arcana-line]'),/^Arcana are the main source of deity stats\.$/,'The one line, no status tag');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#aeGear .ae-gtile-ex').count(),0,'Exceed 0 everywhere: no exceed mark');
  assert.equal(await page.isVisible('#aeAppearance'),true,'Skins in the data: the Appearance panel shows');
  assert.deepEqual(await page.$$eval('#aeLooks .ae-extra-label',els=>els.map(el=>el.textContent)),['Cape','Greatsword','Torso','Shoulder','Helmet','Wings']);
  await page.click('#aeLooks [data-look-open="1"]');
  assert.equal(await plainText(page,'#aeInfoTitle'),'Endsong (Greatsword)');
  assert.doesNotMatch(await plainText(page,'#aeInfo'),/Legend/);
  await page.keyboard.press('Escape');
  const arcana=await page.$$eval('#aeArcana > li',els=>els.map(el=>{const r=el.getBoundingClientRect();return {top:Math.round(r.top),w:Math.round(r.width)};}));
  assert.ok(arcana.every(a=>a.top===arcana[0].top&&a.w===arcana[0].w),'One row of five, one size');
  const gearCell=await boxOf(page,'#aeGear > li');
  assert.ok(Math.abs(gearCell.width-arcana[0].w)<1.5,'Arcana tiles the size of the gear tiles');
  if(process.env.AE_SHOTS)for(const width of [1600,390]){await page.setViewportSize({width,height:900});await page.screenshot({path:resolve(process.env.AE_SHOTS,`gear-arcana-${width}.png`),fullPage:true});}
  assert.deepEqual(errors,[]);
  await context.close();
  const two=await open(`/hub/aetherium/gear/equipment/?${refOf(S45)}`,{live:true});
  assert.equal(await two.page.locator('#aeArcana [data-arcana-empty]').count(),4,'One Arcana worn, four empty');
  assert.equal(await two.page.getAttribute('#aeArcana > li:first-child','data-slot-pos'),'41');
  assert.equal(await plainText(two.page,'#aeArcanaCount'),'1 of 5 worn');
  assert.equal(await two.page.isHidden('#aeArcanaNone'),true);
  await two.page.click('#aeArcana [data-arcana-empty="2"]');
  assert.equal(await plainText(two.page,'#aeInfoTitle'),'Empty Arcana slot');
  await two.page.keyboard.press('Escape');
  await two.page.click('#aeArcana > li:first-child button');
  await two.page.waitForSelector('#aeInfo [data-arcana-line]');
  assert.match(await plainText(two.page,'#aeInfo [data-arcana-line]'),/^Arcana are the main source of deity stats\./);
  await two.page.keyboard.press('Escape');
  assert.equal(await plainText(two.page,'#aeGear [data-slot-pos="1"] .ae-gtile-ex'),'E2','Exceed 2 next to +12');
  assert.match(await two.page.getAttribute('#aeGear [data-slot-pos="1"] button','aria-label'),/\+12 of [^,]+, Exceed 2/);
  const ex=await two.page.$eval('#aeGear [data-slot-pos="1"] .ae-gtile-ex',el=>({size:parseFloat(getComputedStyle(el).fontSize)}));
  assert.ok(ex.size>=13,'Exceed mark at least 13px');
  assert.equal(await two.page.isHidden('#aeAppearance'),true,'No skins: the Appearance panel collapses');
  await two.context.close();
});

const COMPARE_PAIR=`?a=${encodeURIComponent(`eu:${L45.serverId}:${L45.characterId}`)}&b=${encodeURIComponent(`as:${S45.serverId}:${S45.characterId}`)}`;
const pairStore=()=>JSON.stringify(storeV2([
  saved('TESTDAEVA',1308,'Meslamtaeda','eu',{characterId:L45.characterId,level:45}),
  saved('SECONDDAEVA',2501,'AS Asmodian 1','as',{characterId:S45.characterId,className:'Sorcerer',level:45})
]));
await check('Compare: two Daevas from different regions side by side, two calls in parallel, every section, higher marked on both sides',async()=>{
  for(const width of [390,820,1600,1920]){
    const {page,context,calls,urls,errors}=await open(`/hub/aetherium/compare/${COMPARE_PAIR}`,{live:true,viewport:{width,height:900},extra:{'aetherium.roster.v2':pairStore()}});
    assert.deepEqual(calls,['/aion2/character','/aion2/character'],'Two character calls, no item calls');
    assert.deepEqual(urls.map(url=>url.searchParams.get('region')).sort(),['as','eu']);
    assert.ok(await overflowX(page)<=0,`no sideways scroll at ${width}`);
    assert.deepEqual(await page.$$eval('[data-compare-section]',els=>els.map(el=>el.dataset.compareSection)),['overview','main-stats','deity-stats','daevanion','titles','arcana','gear']);
    const heads=await page.$$eval('#aeCmpHeads .ae-cmp-who',els=>els.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:Math.round(r.top),name:el.querySelector('.ae-cmp-name').textContent};}));
    assert.deepEqual(heads.map(h=>h.name),['TESTDAEVA','SECONDDAEVA'],'First Daeva left, second right');
    assert.ok(heads[0].top===heads[1].top&&heads[0].right<=heads[1].left,'The two headers side by side');
    assert.equal(await page.locator('#aeCmpHeads a').count(),0,'Names are plain text, not links');
    assert.match(await plainText(page,'#aeCmpHeads [data-compare-legion]'),/^Legion TESTLEGION$/);
    assert.equal(await page.locator('#aeCmpHeads [data-compare-legion]').count(),1,'Only the Daeva with a legion shows one');
    // Every row: left value, the label in the middle, right value, on one line.
    const rows=await page.$$eval('.ae-cmp-row',els=>els.map(el=>{const [a,label,b]=[...el.children].map(c=>c.getBoundingClientRect());return {ok:a.right<=label.left+0.5&&label.right<=b.left+0.5&&Math.abs((a.top+a.height/2)-(b.top+b.height/2))<2};}));
    assert.ok(rows.length>40&&rows.every(r=>r.ok),'Each row reads left value, label, right value');
    assert.equal(await page.locator('.ae-cmp-cell.is-a').count(),await page.locator('.ae-cmp-cell.is-b').count());
    // Higher marked on both sides: combat power on the left, Intelligence on the right.
    assert.deepEqual(await page.$$eval('[data-compare-row="combat-power"] .ae-cmp-cell',els=>els.map(el=>el.classList.contains('is-higher'))),[true,false]);
    assert.deepEqual(await page.$$eval('[data-compare-row="stat-INT"] .ae-cmp-cell',els=>els.map(el=>el.classList.contains('is-higher'))),[false,true]);
    assert.deepEqual(await page.$$eval('[data-compare-row="item-level"] .ae-cmp-cell',els=>els.map(el=>el.classList.contains('is-higher'))),[false,false],'A tie marks neither');
    const accent=await page.$eval('[data-compare-row="combat-power"] .is-higher b',el=>getComputedStyle(el).color);
    const plainColour=await page.$eval('[data-compare-row="combat-power"] .ae-cmp-cell:not(.is-higher) b',el=>getComputedStyle(el).color);
    assert.notEqual(accent,plainColour,'The higher number is in colour');
    assert.equal(await page.locator('[data-compare-section="main-stats"] .ae-cmp-row').count(),6);
    assert.equal(await page.locator('[data-compare-section="deity-stats"] .ae-cmp-row').count(),10);
    assert.ok(await page.locator('[data-compare-section="main-stats"] .ae-stat-icon').count()===6,'Stat icons from the sprite');
    // Head to head (Miguel, 25 Oct 2026): the side ahead shows its lead, each number has a bar sized against the larger
    // of the two, a scoreboard counts the rows each Daeva leads, and the identity header carries the Daeva Card's chips.
    const cp=[lv45Body.info.profile.combatPower,39000];
    assert.equal(await plainText(page,'[data-compare-row="combat-power"] .is-a .ae-cmp-lead'),`+${(cp[0]-cp[1]).toLocaleString('en-GB')}`);
    assert.equal(await page.locator('[data-compare-row="combat-power"] .is-b .ae-cmp-lead').count(),0,'Only the side ahead shows a lead');
    assert.equal(await page.locator('[data-compare-row="item-level"] .ae-cmp-lead').count(),0,'A tie shows no lead');
    if(width>520){
      const bars=await page.$$eval('[data-compare-row="combat-power"] .ae-cmp-bar',els=>els.map(el=>{const t=el.getBoundingClientRect(),f=el.firstElementChild.getBoundingClientRect();return {track:t.width,fill:f.width,left:t.left,right:t.right,fl:f.left,fr:f.right};}));
      assert.equal(bars.length,2,'A bar on each side');
      assert.ok(Math.abs(bars[0].fill/bars[0].track-1)<0.02,'The larger number fills its bar');
      assert.ok(Math.abs(bars[1].fill/bars[1].track-cp[1]/cp[0])<0.03,`The smaller one is in proportion (${bars[1].fill}/${bars[1].track})`);
      const label=await boxOf(page,'[data-compare-row="combat-power"] .ae-cmp-label');
      assert.ok(bars[0].right<=label.left+0.5&&bars[1].left>=label.right-0.5,'The bars sit against the label');
      assert.ok(Math.abs(bars[0].fr-bars[0].right)<1&&Math.abs(bars[1].fl-bars[1].left)<1,'Each bar grows out from the label');
    }
    const score=await page.$$eval('#aeCmpScore .ae-cmp-score-side b',els=>els.map(el=>Number(el.textContent)));
    assert.deepEqual(score,[await page.locator('[data-lead="a"]').count(),await page.locator('[data-lead="b"]').count()],'The scoreboard counts the rows each Daeva leads');
    assert.match(await plainText(page,'#aeCmpScore .ae-cmp-verdict'),/^(TESTDAEVA|SECONDDAEVA) leads$|^Level pegging$/);
    const chips=await page.$$eval('#aeCmpHeads .ae-cmp-who',els=>els.map(el=>[...el.querySelectorAll('.ae-chips li')].map(li=>li.textContent)));
    assert.deepEqual(chips,[['Gladiator','Elyos','Meslamtaeda','Europe','Lv 45'],['Sorcerer','Asmodian','AS Asmodian 1','Asia','Lv 45']],'The Daeva Card chips on each side');
    const look=await page.evaluate(()=>({title:parseFloat(getComputedStyle(document.querySelector('[data-compare-section="overview"] .ae-section-title')).fontSize),value:parseFloat(getComputedStyle(document.querySelector('[data-compare-row="combat-power"] .ae-cmp-cell')).fontSize),name:document.querySelector('.ae-cmp-name').scrollWidth<=document.querySelector('.ae-cmp-name').clientWidth+1}));
    assert.ok(look.title>=20&&look.value>=16,`Section heads ${look.title}px, values ${look.value}px`);
    assert.ok(look.name,'The name fits its card');
    assert.match(await seen(page,'[data-compare-row="board-Nezekan"]'),/^51% Nezekan 51%$/);
    assert.match(await seen(page,'[data-compare-row="titles-attack"]'),/^19 of 103 Offensive 19 of 103$/);
    // Gear: only the icon on its grade tile and one short line (grade, enchant, item level). No item names.
    const gear=await page.$$eval('[data-compare-section="gear"] .ae-cmp-cell',els=>els.map(el=>({tile:el.querySelectorAll('.ae-gtile').length,img:el.querySelectorAll('img').length,line:el.querySelector('.ae-cmp-item-line')?.textContent.trim()??null,text:el.innerText.trim()})));
    assert.ok(gear.length>=34&&gear.every(g=>g.tile===1&&g.img===1&&g.line===g.text.replace(/\s+/g,' ')),'Each gear cell: one tile and one line');
    assert.ok(gear.every(g=>/^(Common|Rare|Epic|Unique|Heroic|Mythic|Special)( \+\d+( E\d+)?( · iLv \d+)?)$/.test(g.line)),`Gear lines are grade, enchant and item level only: ${gear.map(g=>g.line).join(' | ')}`);
    const text=await page.evaluate(()=>document.querySelector('#aeCompare').innerText);
    assert.doesNotMatch(text,/Spiritforged Greatsword|Pilgrim Helm|Legend/,'No item names, never Legend');
    assert.match(await seen(page,'[data-compare-row="gear-MAINHAND"] .is-b'),/^Unique \+12 E2$/);
    // Arcana: an empty slot is a dim empty frame, a worn one its tile.
    assert.equal(await page.locator('[data-compare-row="arcana-1"] .is-a .ae-gempty').count(),1,'Empty slot: an empty frame');
    assert.equal(await page.locator('[data-compare-row="arcana-1"] .is-b .ae-gtile').count(),1);
    assert.match(await seen(page,'[data-compare-row="arcana-1"] .is-b .ae-cmp-item-line'),/^Rare \+2$/);
    // Copy link is the standard outline button, not crimson; the note is one line above the first section.
    const copy=await page.$eval('#aeCmpCopy',el=>({h:el.getBoundingClientRect().height,color:getComputedStyle(el).color}));
    assert.ok(copy.h>=44,'44px target');
    const crimson=await page.evaluate(()=>{const el=document.createElement('i');el.style.color='var(--ae-astrix-hi)';document.body.append(el);const c=getComputedStyle(el).color;el.remove();return c;});
    assert.notEqual(copy.color,crimson,'Copy link is not red');
    assert.equal(await plainText(page,'#aeCmpNote'),'Green is the better side, red the worse. Key marks a stat that class ranks high.');
    // Green better, red worse (Miguel, 25 Oct 2026): the bars at every width, the lead and the pros and cons.
    const tone=await page.evaluate(()=>{const css=getComputedStyle(document.documentElement);const probe=v=>{const el=document.createElement('i');el.style.color=v;document.body.append(el);const c=getComputedStyle(el).color;el.remove();return c;};return {better:probe('var(--ae-better)'),worse:probe('var(--ae-worse)')};});
    const fills=await page.$$eval('[data-compare-row="combat-power"] .ae-cmp-bar i',els=>els.map(el=>({image:getComputedStyle(el).backgroundImage,h:el.getBoundingClientRect().height})));
    assert.ok(fills.length===2&&fills.every(f=>f.h>0),`Both bars show at ${width}`);
    const rgb=c=>c.replace(/^rgb\((\d+), (\d+), (\d+)\)$/,'$1, $2, $3');
    assert.ok(fills[0].image.includes(`rgb(${rgb(tone.better)})`),`The leading bar is green (${fills[0].image})`);
    assert.ok(fills[1].image.includes(`rgb(${rgb(tone.worse)})`),`The trailing bar is red (${fills[1].image})`);
    assert.equal(await page.$eval('[data-compare-row="combat-power"] .is-higher b',el=>getComputedStyle(el).color),tone.better,'The better number is green');
    const pcs=await page.$$eval('#aeCmpPros .ae-cmp-pc',els=>els.map(el=>({pros:el.querySelectorAll('.is-pro.ae-cmp-pc-item').length,cons:el.querySelectorAll('.is-con.ae-cmp-pc-item').length,first:el.querySelector('.ae-cmp-pc-item .ae-cmp-pc-stat')?.textContent.trim()??null})));
    assert.equal(pcs.length,2,'Pros and cons for each Daeva');
    assert.equal(pcs[0].pros,pcs[1].cons>6?6:pcs[1].cons,'One side\'s pros are the other side\'s cons');
    assert.ok(await page.locator('#aeCmpPros .ae-cmp-pc-item.is-pro').count()>0,'Something is stronger like for like');
    assert.equal(await page.$eval('#aeCmpPros .ae-cmp-pc-item.is-pro .ae-cmp-pc-gap',el=>getComputedStyle(el).color),tone.better);
    assert.equal(await page.$eval('#aeCmpPros .ae-cmp-pc-item.is-con .ae-cmp-pc-gap',el=>getComputedStyle(el).color),tone.worse);
    const note=await boxOf(page,'#aeCmpNote'),first=await boxOf(page,'[data-compare-section="overview"]');
    assert.ok(note.bottom<=first.top,'The note sits above the first section');
    if(process.env.AE_SHOTS&&(width===390||width===1600))await page.screenshot({path:resolve(process.env.AE_SHOTS,`compare-${width}.png`),fullPage:true});
    assert.deepEqual(errors,[]);
    await context.close();
  }
});

await check('Compare: a shared link opens the same pair on a device with no saved Daevas; the roster link opens the saved two',async()=>{
  const {page,context,urls}=await open(`/hub/aetherium/compare/${COMPARE_PAIR}`,{live:true});
  assert.deepEqual(urls.map(url=>[url.searchParams.get('region'),url.searchParams.get('serverId'),url.searchParams.get('characterId')]).sort(),[['as','2501',S45.characterId],['eu','1308',L45.characterId]]);
  assert.deepEqual(await page.$$eval('#aeCmpHeads .ae-cmp-name',els=>els.map(el=>el.textContent)),['TESTDAEVA','SECONDDAEVA']);
  assert.equal(await page.$eval('#aeCmp-a',el=>el.value),`eu:1308:${L45.characterId}`);
  assert.equal(await page.$eval('#aeCmp-b',el=>el.value),`as:2501:${S45.characterId}`);
  assert.equal(new URL(page.url()).search,COMPARE_PAIR,'The address keeps the pair');
  await context.close();
  const card=await open(`/hub/aetherium/?${refOf(L45)}`,{live:true,extra:{'aetherium.roster.v2':pairStore()}});
  assert.equal(await card.page.isVisible('#aeCompareLink'),true,'Two saved Daevas: the roster offers Compare');
  const href=await card.page.getAttribute('#aeCompareLink','href');
  assert.equal(href,`/hub/aetherium/compare/${COMPARE_PAIR}`);
  await card.context.close();
  const one=await open(`/hub/aetherium/?${refOf(L45)}`,{live:true});
  assert.equal(await one.page.isHidden('#aeCompareLink'),true,'One saved Daeva: no Compare link');
  await one.context.close();
});

await check('no request reached the real Worker or NCSOFT',async()=>assert.deepEqual(realCalls,[]));

await browser.close();
server.close();
if(failures){console.error(`AETHERIUM_PAGES=FAIL ${failures}`);process.exitCode=1;}
else console.log('AETHERIUM_PAGES=PASS');
