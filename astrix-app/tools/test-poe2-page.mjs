// The Wayfinder page (/hub/wayfinder/), PR 2: the import box, the drawn tree, the four checks and
// the plain words explanation, checked in Chromium at 1600 and 390 on what the page really looks like
// (computed styles and bounding boxes), plus the GGG rules: footer line, no GGG name in hidden text,
// no sign in, no download yet, plain text links only, and no Hub card or home link before go live.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createTreeIndex} from '../games/poe2/engine/tree-index.mjs';
import {readBuildFile} from '../games/poe2/engine/build-file.mjs';
import {buildFromBuildFile} from '../games/poe2/engine/build-shape.mjs';
import {encodeTreeLink} from '../games/poe2/engine/tree-link.mjs';
import {runChecks} from '../games/poe2/engine/checks.mjs';
import {explainBuild,plainStat,verdict} from '../pages/wayfinder/wayfinder-explain.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?`${process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES}/playwright`:'playwright');

const root=resolve(fileURLToPath(new URL('../../',import.meta.url)));
const read=path=>readFileSync(resolve(root,path),'utf8');
const FIXTURES='astrix-app/tools/fixtures/poe2/';
const FOOTER="This product isn't affiliated with or endorsed by Grinding Gear Games in any way.";
const GGG=/path of exile|pathofexile|grinding gear|\bGGG\b|poe2/i;

/* ---------- Without a browser: the explanation and the page source ---------- */
const tree=JSON.parse(read('astrix-app/games/poe2/data/tree-1.0.0.json'));
const budget=JSON.parse(read('astrix-app/games/poe2/data/point-budget.json'));
const index=createTreeIndex(tree);
const fixtureBuild=name=>buildFromBuildFile(readBuildFile(read(`${FIXTURES}${name}.build`)),index);

assert.equal(plainStat('15% increased chance to [Shock]'),'15% increased chance to Shock','Keyword markup reads as the word');
assert.equal(plainStat('[EnergyShield|Energy Shield] does not Recharge'),'Energy Shield does not Recharge','Keyword with shown words reads as the shown words');
assert.equal(plainStat('Grants Skill: <underline>{Time Snap}'),'Grants Skill: Time Snap','Styled words read as the words');
for(const node of Object.values(tree.nodes))for(const line of node.stats??[])assert.doesNotMatch(plainStat(line),/[[\]{}<>|]/,`No markup left in ${node.id}: ${line}`);

const acolyte=fixtureBuild('acolyte-of-chayula-poe-ninja');
const acolyteResult=runChecks(acolyte,index,budget);
const explained=explainBuild(acolyte,index);
assert.equal(explained.heading,'Acolyte of Chayula, Monk','Heading names the ascendancy and class from the tree data');
assert.equal(explained.ascendancy.length,4,'Four Acolyte of Chayula notables');
assert.ok(explained.ascendancy.every(entry=>entry.stats.length&&entry.name),'Each ascendancy notable carries its name and GGG stat lines');
assert.ok(explained.notables.length>0&&explained.notables.every(entry=>!index.node(entry.hash).ascendancyId),'Notables are main tree notables');
assert.ok(explained.summary.join(' ').includes('8 ascendancy passives from Acolyte of Chayula'),'Summary counts the ascendancy passives');
assert.deepEqual(verdict(acolyteResult).tone,'pass','The valid build reads as a pass');
const mislabelled=explainBuild(fixtureBuild('wrong-ascendancy'),index);
assert.equal(mislabelled.ascendancyGroup,'Acolyte of Chayula','Ascendancy notables are named by the ascendancy they belong to, not the one a file claims');
assert.ok(mislabelled.summary.some(line=>line.includes('from Acolyte of Chayula'))&&mislabelled.summary.some(line=>line.includes('No Disciple of Varashta passives')),'A mislabelled build reads true');
assert.equal(verdict(runChecks(fixtureBuild('over-budget'),index,budget)).tone,'fail','Over budget reads as a fail');
assert.equal(verdict(runChecks(fixtureBuild('unknown-id'),index,budget)).tone,'pending','An unknown id reads as pending');

const html=read('hub/wayfinder/index.html');
assert.ok(html.includes(FOOTER.replace(/'/g,"'")),'The footer carries GGG\'s line word for word');
const hidden=[
  ...[...html.matchAll(/<title>([\s\S]*?)<\/title>/g)].map(m=>m[1]),
  ...[...html.matchAll(/<meta\b[^>]*>/g)].map(m=>m[0]),
  ...[...html.matchAll(/\b(?:aria-label|alt|title)="([^"]*)"/g)].map(m=>m[1]),
  ...[...html.matchAll(/<!--([\s\S]*?)-->/g)].map(m=>m[1]),
  ...[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>m[1])
];
for(const text of hidden)assert.doesNotMatch(text,GGG,`No GGG name or trade mark in hidden text: ${text.slice(0,80)}`);
assert.doesNotMatch(html,/sign\s*in with|log\s*in with|oauth/i,'No sign in of any kind');
assert.doesNotMatch(html,/<img[^>]+(?:pathofexile|poecdn|grinding)/i,'No GGG images');
assert.doesNotMatch(html,/download/i,'No download control before PR 3');
for(const page of ['hub/index.html','index.html'])assert.doesNotMatch(read(page).replace(/<!--[\s\S]*?-->/g,''),/hub\/wayfinder/,`${page}: no link to The Wayfinder before go live (PR 4)`);
const pageCode=['astrix-app/pages/wayfinder/wayfinder.mjs','astrix-app/pages/wayfinder/wayfinder-tree.mjs','astrix-app/pages/wayfinder/wayfinder-explain.mjs'].map(read).join('\n');
assert.doesNotMatch(pageCode,/https?:\/\/(?!pathofexile2\.com)/,'The page code calls no outside host');
assert.doesNotMatch(pageCode,/localStorage|sessionStorage|indexedDB/,'Nothing about the build is stored');

/* ---------- In Chromium ---------- */
const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2','.jpg':'image/jpeg'};
const server=createServer(async(req,res)=>{
  const path=decodeURIComponent(new URL(req.url,'http://x').pathname);
  let file=resolve(root,'.'+path);
  if(!file.startsWith(root+sep)&&file!==root){res.writeHead(403).end();return;}
  if(path.endsWith('/'))file=resolve(file,'index.html');
  try{const body=await readFile(file);res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'});res.end(body);}
  catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const base=`http://127.0.0.1:${server.address().port}`;
const acolyteLink=`https://pathofexile2.com/game/passive-skill-tree/${encodeTreeLink({classIndex:acolyte.classIndex,ascendancyIndex:3,
  nodes:acolyte.passives.filter(p=>p.hash!=null).map(p=>({hash:p.hash,weaponSet:p.weaponSet||null,override:p.override?.hash??null}))})}`;

const browser=await chromium.launch();
let failures=0;
const check=async(name,fn)=>{try{await fn();console.log(`  ok  ${name}`);}catch(error){failures++;console.error(`  FAIL ${name}\n${error.stack}`);}};

async function open(viewport,query=''){
  const context=await browser.newContext({viewport,deviceScaleFactor:1});
  const outside=[];
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===base)return route.continue();
    // The Adobe Fonts kit is the one outside file; it is not needed to check layout.
    if(url.hostname==='use.typekit.net')return route.fulfill({status:200,contentType:'text/css',body:''});
    outside.push(url.hostname);
    return route.abort();
  });
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`${base}/hub/wayfinder/${query}`);
  return {context,page,errors,outside};
}
const ready=page=>page.waitForFunction(()=>['ready','checked'].includes(document.documentElement.dataset.wfState),null,{timeout:20000});
const checked=page=>page.waitForFunction(()=>document.documentElement.dataset.wfState==='checked',null,{timeout:20000});
const statuses=page=>page.$$eval('.wf-check',cards=>Object.fromEntries(cards.map(card=>[card.dataset.check,card.className.match(/is-(pass|fail|pending)/)[1]])));

const luminance=([r,g,b])=>{const c=[r,g,b].map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;});return .2126*c[0]+.7152*c[1]+.0722*c[2];};
const contrast=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const rgb=text=>text.match(/[\d.]+/g).slice(0,3).map(Number);

for(const [label,viewport] of [['1600',{width:1600,height:1000}],['390',{width:390,height:844}]]){
  await check(`${label}: brand, title and look come from real computed styles`,async()=>{
    const {context,page,errors,outside}=await open(viewport);
    await ready(page);
    const look=await page.evaluate(()=>{
      const cs=(selector,pseudo)=>getComputedStyle(document.querySelector(selector),pseudo);
      const title=cs('.wf-title');
      return {
        brandHref:document.querySelector('.wf-brand').getAttribute('href'),
        logo:document.querySelector('.wf-brand img').getAttribute('src'),
        logoBox:document.querySelector('.wf-brand img').getBoundingClientRect().width,
        wordmark:cs('.ax-wordmark-top').fontFamily,
        bodyClass:document.body.className,
        map:cs('body','::before').backgroundImage,
        titleFamily:title.fontFamily,titleSize:parseFloat(title.fontSize),titleTransform:title.textTransform,titleWeight:title.fontWeight,titleTrack:parseFloat(title.letterSpacing)/parseFloat(title.fontSize),
        gold:cs('.wf-title-hi').color,
        tileClip:cs('.wf-import').clipPath,tileShadow:cs('.wf-import').boxShadow,
        buttonRadius:cs('#wfCheck').borderRadius,buttonBg:cs('#wfCheck').backgroundImage,buttonHeight:document.querySelector('#wfCheck').getBoundingClientRect().height,
        fileRadius:cs('.wf-file-btn').borderRadius,
        tabStroke:cs('.wf-tab[aria-current="page"]','::after').backgroundImage,tabAnimation:cs('.wf-tab[aria-current="page"]','::after').animationName,
        footer:document.querySelector('footer').textContent,
        ggLink:[...document.querySelectorAll('a[href*="pathofexile2.com"]')].map(a=>({img:a.querySelector('img,svg')!==null,target:a.target,rel:a.rel})),
        downloads:[...document.querySelectorAll('a[download],button')].filter(el=>/download/i.test(el.textContent)).length,
        signIn:/sign in with|log in with/i.test(document.body.innerText),
        tag:document.body.innerText.includes('tree 1.0.0')
      };
    });
    assert.equal(look.brandHref,'/','The AX logo and wordmark link home');
    assert.match(look.logo,/ax-logo-160\.webp$/,'The unchanged AX logo');
    assert.ok(look.logoBox>=40,'Logo shows at size');
    assert.match(look.wordmark,/Michroma/,'Wordmark in Michroma');
    assert.match(look.bodyClass,/\bax-map\b/,'body.ax-map');
    assert.match(look.map,/astrix-paradox-map-placeholder/,'The ASTRIX PARADOX map is the page ground');
    assert.match(look.titleFamily,/acumin-pro-extra-condensed/,'Title in Acumin Pro Extra Condensed');
    assert.equal(look.titleTransform,'uppercase');
    assert.equal(look.titleWeight,'700');
    assert.ok(look.titleSize>=52&&look.titleSize<=104,`Title size ${look.titleSize}px is 52 to 104`);
    assert.ok(Math.abs(look.titleTrack-.01)<.002,'Title letter spacing .01em');
    assert.equal(look.gold,'rgb(227, 201, 138)','Gold #e3c98a on the title highlight');
    assert.match(look.tileClip,/polygon/,'Tiles carry the notched corner');
    assert.match(look.tileShadow,/inset/,'Tiles carry the raised bevel');
    assert.equal(look.buttonRadius,'999px','Reactor capsule: a pill');
    assert.match(look.buttonBg,/gradient/,'Reactor capsule: glass core gradient');
    assert.ok(look.buttonHeight>=44,'Touch target at least 44px');
    assert.equal(look.fileRadius,'999px','The file button is a capsule too');
    assert.match(look.tabStroke,/rgb\(142, 196, 236\)/,'Strobe stroke in ice blue on the current tab');
    assert.equal(look.tabAnimation,'ax-stroke-pulse','The strobe pulses');
    assert.ok(look.footer.includes(FOOTER),'Footer line visible');
    assert.ok(look.ggLink.length&&look.ggLink.every(link=>!link.img&&link.target==='_blank'&&/noopener/.test(link.rel)),'Plain text links to GGG only, no logos');
    assert.equal(look.downloads,0,'No download control yet');
    assert.equal(look.signIn,false,'No sign in');
    assert.ok(look.tag,'The pinned tree tag shows');
    assert.deepEqual(errors,[],'No page errors');
    assert.deepEqual(outside,[],'No calls to any other host');
    await context.close();
  });

  await check(`${label}: tree data loads after the page, never in the head`,async()=>{
    const {context,page}=await open(viewport);
    await ready(page);
    const timing=await page.evaluate(()=>{
      const nav=performance.getEntriesByType('navigation')[0];
      const tree=performance.getEntriesByType('resource').find(entry=>/tree-1\.0\.0\.json/.test(entry.name));
      return {treeStart:tree?.startTime??null,loadStart:nav.loadEventStart,preload:!!document.querySelector('link[href*="tree-1.0.0.json"]')};
    });
    assert.equal(timing.preload,false,'The tree JSON is not preloaded');
    assert.ok(timing.treeStart!=null&&timing.treeStart>=timing.loadStart,'The tree JSON is fetched after the load event');
    await context.close();
  });

  await check(`${label}: a valid tree link lights the tree and passes all four checks`,async()=>{
    const {context,page,errors}=await open(viewport);
    await page.fill('#wfLink',acolyteLink);
    await page.click('#wfCheck');
    await checked(page);
    assert.deepEqual(await statuses(page),{ids:'pass',class:'pass',budget:'pass',connected:'pass'});
    assert.equal(await page.textContent('#wfVerdict h2'),'All four checks pass');
    assert.match(await page.textContent('#wfExplain h2'),/Acolyte of Chayula, Monk/);
    assert.match(await page.textContent('#wfLitCount'),/^\d+ lit$/);
    assert.equal(await page.isVisible('#wfAsc'),true,'The ascendancy inset shows');
    assert.match(new URL(page.url()).searchParams.get('tree')??'',/^[A-Za-z0-9_-]+=*$/,'The tree code is kept in the address for reload and sharing');
    // The canvas really paints the lit path in ice blue.
    await page.waitForTimeout(1300);
    const lit=await page.evaluate(()=>{
      const canvas=document.querySelector('#wfTree');
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      let ice=0;for(let i=0;i<data.length;i+=4)if(Math.abs(data[i]-142)<20&&Math.abs(data[i+1]-196)<20&&Math.abs(data[i+2]-236)<20&&data[i+3]>200)ice++;
      return ice;
    });
    assert.ok(lit>200,`The lit path paints in ice blue (${lit} pixels)`);
    // Tapping a passive name in the explanation selects it and reads it out.
    await page.click('.wf-passive-link >> nth=0');
    assert.match(await page.textContent('#wfNode'),/Taken/);
    // Reload keeps the build.
    await page.reload();
    await checked(page);
    assert.equal(await page.textContent('#wfVerdict h2'),'All four checks pass','Reload re-checks the same build');
    assert.deepEqual(errors,[],'No page errors');
    await context.close();
  });

  await check(`${label}: each failing sample build is explained plainly`,async()=>{
    const {context,page,errors}=await open(viewport);
    await ready(page);
    for(const [name,expected,tone] of [
      ['over-budget',{budget:'fail'},'fail'],
      ['not-connected',{connected:'fail'},'fail'],
      ['wrong-ascendancy',{class:'fail'},'fail'],
      ['unknown-id',{ids:'pending'},'pending']
    ]){
      await page.evaluate(()=>{document.documentElement.dataset.wfState='waiting';});
      await page.setInputFiles('#wfFile',resolve(root,`${FIXTURES}${name}.build`));
      await checked(page);
      const got=await statuses(page);
      for(const [id,status] of Object.entries(expected))assert.equal(got[id],status,`${name}: ${id} is ${status}`);
      assert.match(await page.getAttribute('#wfVerdict','class'),new RegExp(`is-${tone}`),`${name}: verdict tone ${tone}`);
      const text=await page.textContent(`.wf-check[data-check="${Object.keys(expected)[0]}"] .wf-check-text`);
      assert.ok(text&&text.length>30,`${name}: says why in words`);
      assert.equal(new URL(page.url()).searchParams.get('tree'),null,`${name}: a file never goes in the address bar`);
      if(name==='over-budget')assert.ok(await page.locator('.wf-counter.is-over').count()>=1,'over-budget: the counter over the tree turns red');
    }
    assert.deepEqual(errors,[],'No page errors');
    await context.close();
  });

  await check(`${label}: tree tools: set colours, legend, counters, search, full screen and folds`,async()=>{
    const {context,page,errors}=await open(viewport);
    await page.fill('#wfLink',acolyteLink);
    await page.click('#wfCheck');
    await checked(page);
    await page.waitForTimeout(1300);
    const tools=await page.evaluate(()=>{
      const box=el=>el.getBoundingClientRect().toJSON();
      const tree=box(document.querySelector('#wfTreeBox'));
      const stage=box(document.querySelector('.wf-tree-stage'));
      const canvas=document.querySelector('#wfTree');
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      const count=([r,g,b])=>{let n=0;for(let i=0;i<data.length;i+=4)if(Math.abs(data[i]-r)<16&&Math.abs(data[i+1]-g)<16&&Math.abs(data[i+2]-b)<16&&data[i+3]>200)n++;return n;};
      const keyColour=key=>getComputedStyle(document.querySelector(`.wf-counter .wf-key.is-${key}`)).backgroundColor;
      return {
        tree,stage,
        counters:[...document.querySelectorAll('.wf-counter')].map(chip=>({key:chip.dataset.counter,text:chip.textContent.replace(/\s+/g,' ').trim(),box:box(chip)})),
        set1:keyColour('set1'),set2:keyColour('set2'),main:keyColour('main'),
        gold:count([227,201,138]),mint:count([98,214,173]),
        legend:{shown:!document.querySelector('#wfLegend').hidden,open:document.querySelector('#wfLegend').open,box:box(document.querySelector('#wfLegend'))},
        find:box(document.querySelector('#wfFind'))
      };
    });
    assert.deepEqual(tools.counters.map(chip=>chip.key),['main','set1','set2','asc'],'Four point counters: main, set 1, set 2, ascendancy');
    assert.match(tools.counters[0].text,/^Main\s*\d+\s*\/\s*123$/,'Main counter reads used / 123');
    for(const chip of tools.counters)assert.ok(chip.box.left>=tools.tree.left&&chip.box.right<=tools.tree.right+0.5&&chip.box.bottom<=tools.stage.top+0.5,`${chip.key} counter sits over the tree, inside its tile`);
    assert.equal(tools.set1,'rgb(227, 201, 138)','Set 1 key is gold');
    assert.equal(tools.set2,'rgb(98, 214, 173)','Set 2 key is mint');
    assert.equal(tools.main,'rgb(142, 196, 236)','Main key is ice');
    assert.ok(tools.gold>40,`Set 1 paints gold on the tree (${tools.gold} pixels)`);
    assert.ok(tools.mint>40,`Set 2 paints mint on the tree (${tools.mint} pixels)`);
    assert.equal(tools.legend.shown,true,'The legend shows once a build is lit');
    assert.equal(tools.legend.open,viewport.width>=768,'The legend starts open on wide screens and folded on a phone');
    assert.ok(tools.legend.box.left>=tools.stage.left&&tools.legend.box.bottom<=tools.stage.bottom+0.5&&tools.legend.box.right<=tools.stage.right,'The legend stays inside the tree');
    assert.ok(tools.find.right<=tools.tree.right+0.5&&tools.find.left>=tools.tree.left,'The search box stays inside the tree tile');

    // Search: a notable this build takes is found, and Enter centres and reads it.
    const name=(await page.textContent('#wfNotables ~ * .wf-passive-link, [data-group="wfNotables"] .wf-passive-link')).trim();
    await page.fill('#wfSearch',name);
    await page.waitForFunction(()=>/found/.test(document.querySelector('#wfFindCount').textContent));
    await page.press('#wfSearch','Enter');
    assert.match(await page.textContent('#wfFindCount'),/^1 of \d+$/,'Enter steps to the first match');
    assert.equal((await page.textContent('#wfNode h3')).trim(),name,'The match is selected and read out');
    assert.equal(await page.$eval('#wfLegendFind',item=>item.hidden),false,'The legend explains the search mark');
    assert.equal(await page.$eval('#wfLegend',legend=>legend.open),viewport.width>=768,'Search opens the legend on wide screens only');
    await page.fill('#wfSearch','zzqqxx');
    await page.waitForFunction(()=>document.querySelector('#wfFindCount').textContent==='None found');

    // Full screen fills the window and Escape brings it back.
    await page.click('#wfFull');
    const full=await page.evaluate(()=>({box:document.querySelector('#wfTreeBox').getBoundingClientRect().toJSON(),pressed:document.querySelector('#wfFull').getAttribute('aria-pressed'),overflow:getComputedStyle(document.body).overflow,stage:document.querySelector('.wf-tree-stage').getBoundingClientRect().height}));
    assert.ok(Math.abs(full.box.left)<1&&Math.abs(full.box.top)<1&&Math.abs(full.box.width-viewport.width)<1&&Math.abs(full.box.height-viewport.height)<1,'Full screen fills the window');
    assert.equal(full.pressed,'true');
    assert.equal(full.overflow,'hidden','The page behind does not scroll');
    assert.ok(full.stage>viewport.height*0.4,'The tree takes most of the window');
    await page.keyboard.press('Escape');
    assert.equal(await page.getAttribute('#wfFull','aria-pressed'),'false','Escape closes full screen');
    assert.ok((await page.evaluate(()=>document.querySelector('#wfTreeBox').getBoundingClientRect().width))<viewport.width,'The tree goes back into the page');

    // Folds: the notable list starts folded, Open all opens every group, Fold all folds them.
    const folds=()=>page.$$eval('.wf-fold',groups=>groups.map(group=>[group.dataset.group,group.open]));
    const before=Object.fromEntries(await folds());
    assert.equal(before.wfNotables,false,'Notables start folded');
    assert.equal(before.wfAscNotables,true,'Ascendancy notables start open');
    await page.click('.wf-fold-all');
    assert.ok((await folds()).every(([,open])=>open),'Open all opens every group');
    assert.equal((await page.textContent('.wf-fold-all')).trim(),'Fold all');
    await page.click('.wf-fold-all');
    assert.ok((await folds()).every(([,open])=>!open),'Fold all folds every group');
    const hint=await page.evaluate(()=>getComputedStyle(document.querySelector('.wf-fold-hint'),'::before').content);
    assert.equal(hint,'"Open"','A folded group says Open');
    assert.deepEqual(errors,[],'No page errors');
    await context.close();
  });

  await check(`${label}: a broken link says what is wrong`,async()=>{
    const {context,page}=await open(viewport);
    await page.fill('#wfLink','https://example.com/not-a-tree');
    await page.click('#wfCheck');
    await page.waitForSelector('#wfError:not([hidden])');
    assert.match(await page.textContent('#wfError'),/not from pathofexile2\.com/);
    await page.fill('#wfLink','AAAABgoAAAA=');
    await page.click('#wfCheck');
    await page.waitForFunction(()=>/version 6/.test(document.querySelector('#wfError').textContent));
    await context.close();
  });

  await check(`${label}: nothing spills sideways, text keeps 4.5:1`,async()=>{
    const {context,page}=await open(viewport);
    await ready(page);
    // The worst case for long words: a build file whose quest reward ids are listed in the first check.
    await page.setInputFiles('#wfFile',resolve(root,`${FIXTURES}wrong-ascendancy.build`));
    await checked(page);
    await page.$$eval('.wf-fold',groups=>groups.forEach(group=>{group.open=true;}));
    const layout=await page.evaluate(()=>{
      const width=document.documentElement.clientWidth;
      const spill=[...document.querySelectorAll('body *')].filter(el=>{
        if(el.closest('.wf-skip,.wf-file-input'))return false;
        const box=el.getBoundingClientRect();
        return box.width>0&&(box.right>width+0.5||box.left<-0.5);
      }).map(el=>`${el.tagName.toLowerCase()}.${el.className}`);
      const samples=['.wf-counter-label','.wf-counter-of','.wf-find-count','.wf-fold-hint','.wf-lede','.wf-hint','.wf-scope','.wf-label','.wf-check-text','.wf-check h3','.wf-status','.wf-explain-summary','.wf-passive-stats li','.wf-passive-tag','.wf-eyebrow','.wf-footer p','.wf-tree-caption','.wf-node-hint','.wf-point-rows dt','.wf-attribute dt','.wf-tab','.wf-lit']
        .map(selector=>{const el=document.querySelector(selector);return el?{selector,color:getComputedStyle(el).color}:null;}).filter(Boolean);
      const clipped=[...document.querySelectorAll('.wf-tile,.wf-tile *')].filter(el=>!el.matches('input,textarea,canvas,.wf-sr')&&el.scrollWidth>el.clientWidth+1&&getComputedStyle(el).overflowX!=='auto').map(el=>`${el.tagName.toLowerCase()}.${el.className}`);
      return {scroll:document.scrollingElement.scrollWidth,width,spill,samples,clipped};
    });
    assert.ok(layout.scroll<=layout.width,`No sideways scroll (${layout.scroll} > ${layout.width})`);
    assert.deepEqual(layout.spill,[],'Nothing outside the viewport');
    assert.deepEqual(layout.clipped,[],'Nothing spills out of its tile');
    // Worst case ground under text: the lightest panel colour the tiles use.
    for(const {selector,color} of layout.samples){
      const ratio=contrast(rgb(color),[29,29,32]);
      assert.ok(ratio>=4.5,`${selector} contrast ${ratio.toFixed(2)} on Raised`);
    }
    await context.close();
  });
}

await check('390: layout stacks to one column and the tree keeps a usable size',async()=>{
  const {context,page}=await open({width:390,height:844},`?tree=${acolyteLink.split('/').at(-1)}`);
  await checked(page);
  const boxes=await page.evaluate(()=>{
    const box=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
    return {import:box('.wf-import'),tree:box('.wf-tree'),stage:box('.wf-tree-stage'),checks:[...document.querySelectorAll('.wf-check')].map(el=>el.getBoundingClientRect().left),asc:box('#wfAsc')};
  });
  assert.ok(boxes.tree.top>=boxes.import.bottom,'The tree sits under the import box');
  assert.ok(boxes.stage.height>=320,'The tree stage is at least 320px tall');
  assert.ok(boxes.import.left>=16&&boxes.import.right<=374,'16px side gutters');
  assert.equal(new Set(boxes.checks.map(Math.round)).size,1,'Check cards stack in one column');
  assert.ok(boxes.asc.right<=boxes.stage.right&&boxes.asc.width<=140,'The ascendancy inset stays inside the tree');
  await context.close();
});

await check('1600: two columns, four checks in a row',async()=>{
  const {context,page}=await open({width:1600,height:1000},`?tree=${acolyteLink.split('/').at(-1)}`);
  await checked(page);
  const boxes=await page.evaluate(()=>({
    intro:document.querySelector('.wf-intro').getBoundingClientRect().toJSON(),
    tree:document.querySelector('.wf-tree').getBoundingClientRect().toJSON(),
    checks:[...document.querySelectorAll('.wf-check')].map(el=>el.getBoundingClientRect().toJSON())
  }));
  assert.ok(boxes.tree.left>boxes.intro.right,'Tree beside the import column');
  assert.equal(new Set(boxes.checks.map(box=>Math.round(box.top))).size,1,'Four checks share one row');
  assert.ok(boxes.checks.every(box=>box.width>=250),'Each check card is at least 250px wide');
  await context.close();
});

await browser.close();
server.close();
if(failures){console.error(`POE2_PAGE=FAIL ${failures} failing`);process.exit(1);}
console.log('POE2_PAGE=PASS The Wayfinder page: brand look, lazy tree data, four checks on five sample builds, set colours, counters, search, full screen and folds, plain errors, no sideways scroll at 390, 4.5:1 text');
