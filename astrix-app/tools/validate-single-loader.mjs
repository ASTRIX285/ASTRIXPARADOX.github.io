import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const read=path=>readFileSync(resolve(root,path),'utf8');
const portal='astrix-app/shared/astrix-portal-loader.js';
const files=execFileSync('git',['ls-files','*.html'],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(path=>!path.startsWith('ASTRIX285.github.io/'));
// The generated import map lists module paths only; it loads nothing by itself.
const withoutImportMap=html=>html.replace(/<script type="importmap" data-module-versions>[\s\S]*?<\/script>/,'');
const componentPattern=/<(?:div|section|main|aside|dialog|output)\b[^>]*(?:data-page-loader|(?:class|id)=["'][^"']*(?:apx-gate|apx-breach|forgeGenerationLoader|(?:[\w-]+-)?(?:loader|preloader|loading-gate|loading-screen|loading-overlay|splash))(?:\s|["']))/gi;
function assertOneLoader(html,label){
 const controllers=[...html.matchAll(/<script\b[^>]*src=["'][^"']*astrix-portal-loader\.js[^"']*["']/g)].length;
 const extra=[...html.matchAll(componentPattern)].length;
 assert.equal(controllers,1,`${label}: must have exactly one portal controller`);
 assert.equal(extra,0,`${label}: additional loader component`);
 // Forge entry loader (12 Dec 2026): the breach skin is retired, so nothing loads or preloads it.
 assert.doesNotMatch(withoutImportMap(html),/astrix-breach-loader|tool-intro-panel|apx-navigation-progress/,`${label}: retired loader`);
}
function isTool(file){return file.startsWith('astrix-app/')&&!file.startsWith('astrix-app/pages/sign-in/');}
// Shared Forge modules a public page may warm (the Destiny 2 landing page, 12 Dec 2026) touch the loader
// only through optional calls such as globalThis.ForgeLoader?.set?.(18), which do nothing where no loader
// is mounted, and through names such as cacheForgeLoaderTransfer. Those are set aside here; any other
// mention, any mount and the loader script itself still fail.
const optionalPortalCalls=source=>String(source)
 .replace(/globalThis\.ForgeLoader\?\.[A-Za-z]+\?\.\(/g,'')
 .replace(/\b\w+ForgeLoader\w*\b|\bForgeLoader\w+\b/g,'');
function assertNoLoader(html,label,{module=false}={}){
 assert.doesNotMatch(module?optionalPortalCalls(html):html,/astrix-portal-loader|ForgeLoader|APX_AUTO_READY|apx-booting|apx-loading/,`${label}: public navigation must not load or call the tool portal`);
 assert.equal([...html.matchAll(componentPattern)].length,0,`${label}: public loader component`);
}
let checked=0,publicPages=0;
for(const file of files){
 const html=read(file);
 if(!/<head\b/i.test(html)||/http-equiv=["']refresh/i.test(html))continue;
 const tool=isTool(file);
 if(tool){
  assertOneLoader(html,file);
  // The entry loader needs no three.js and no skin module: nothing is preloaded for it.
  assert.doesNotMatch(html,/vendor\/three\/three\.module\.js/,`${file}: three.js is no longer preloaded`);
  assert.doesNotMatch(html,/modulepreload[^>]*astrix-breach-loader/,`${file}: the retired breach skin is not preloaded`);
  checked++;
 }
 else{assertNoLoader(html,file);publicPages++;}
 const sources=[...html.matchAll(/<script\b[^>]*src=["']([^"']+)["']/g)].map(row=>row[1].replaceAll('&amp;','&'));
 const visited=new Set();
 function inspect(url,base){
  if(/^(?:https?:)?\/\//.test(url))return;
  const path=resolve(url.startsWith('/')?root:base,url.replace(/^\//,'').split('?')[0]);
  if(!path.startsWith(root)||visited.has(path)||!existsSync(path)||!/[.]m?js$/.test(path))return;
  visited.add(path);const source=readFileSync(path,'utf8');
  if(!tool)assertNoLoader(source,path,{module:true});
  if(path!==resolve(root,portal)){
   assert.equal([...source.matchAll(componentPattern)].length,0,`${file}: second loader injected by ${path.slice(root.length)}`);
   assert.doesNotMatch(source,/astrix-breach-loader|apx-navigation-progress|tool-intro-panel/);
  }
  for(const match of source.matchAll(/(?:from\s*|import\s*\(?|new URL\(\s*)["']([^"']+\.(?:mjs|js)(?:\?[^"']*)?)["']/g))inspect(match[1],dirname(path));
 }
 for(const source of sources)inspect(source,dirname(resolve(root,file)));
}
const simple='<script src="/astrix-app/shared/astrix-portal-loader.js"></script>';
assertNoLoader(read('scripts/build_clips.py'),'generated Clips template');
assert.throws(()=>assertNoLoader(simple,'public controller'),/public navigation/);
assert.throws(()=>assertNoLoader('<script>ForgeLoader.mount()</script>','public initializer'),/public navigation/);
assert.throws(()=>assertOneLoader(simple+'<script type="module" src="/astrix-app/shared/astrix-breach-loader.mjs"></script>','executable breach'),/retired loader/);
assert.throws(()=>assertOneLoader(simple+simple,'duplicate script'),/exactly one/);
// The narrowed module check still rejects a real call or mount, and still allows only optional calls.
assert.throws(()=>assertNoLoader('window.ForgeLoader.mount();','public module',{module:true}),/public navigation/);
assert.throws(()=>assertNoLoader('ForgeLoader?.done?.();','public module',{module:true}),/public navigation/);
assert.throws(()=>assertNoLoader("import '/astrix-app/shared/astrix-portal-loader.js';",'public module',{module:true}),/public navigation/);
assert.throws(()=>assertNoLoader("document.body.classList.add('apx-loading');",'public module',{module:true}),/public navigation/);
assert.doesNotThrow(()=>assertNoLoader('globalThis.ForgeLoader?.set?.(18);function cacheForgeLoaderTransfer(){}','public module',{module:true}));
assert.throws(()=>assertNoLoader('globalThis.ForgeLoader?.set?.(18);','public page HTML'),/public navigation/,'Page HTML itself gets no exemption');
assert.throws(()=>assertOneLoader(simple+'<div class="second-loader"></div>','duplicate component'),/additional loader/);
assert.throws(()=>assertOneLoader(simple+'<section data-page-loader></section>','duplicate component'),/additional loader/);

// Exercise the real controller, including a duplicated script, cache hints,
// repeated mount calls, late callbacks, failure recovery and tool auto-ready.
function harness({auto=false,skip=false,referrer='https://astrixparadox.com/tools/',navigationType='navigate'}={}){
 let mounted=0,ready=0,reloads=0;const listeners=new Map(),elements=new Map();
 const classes=()=>{const set=new Set();return {add:x=>set.add(x),remove:x=>set.delete(x),contains:x=>set.has(x),toggle:(x,v)=>v?set.add(x):set.delete(x)};};
 const node=()=>({classList:classes(),dataset:{},style:{setProperty(){}},addEventListener(){},removeEventListener(){},remove(){},querySelector(selector){if(!elements.has(selector))elements.set(selector,node());return elements.get(selector);}});
 let gate;const document={referrer,readyState:'complete',documentElement:{classList:classes()},body:{classList:classes(),appendChild:n=>{gate=n;mounted++;}},fonts:{ready:Promise.resolve()},querySelector:selector=>selector==='.apx-gate'?gate:null,querySelectorAll:()=>[],createElement:()=>({set innerHTML(value){},get firstElementChild(){return node();}}),addEventListener(){},dispatchEvent:event=>{if(event.type==='forge:portal-ready')ready++;}};
 const window={performance:{getEntriesByType:()=>[{type:navigationType}]},APX_AUTO_READY:auto,APX_SKIP_PORTAL:skip,location:{origin:'https://astrixparadox.com',reload(){reloads++;},pathname:'/astrix-app/pages/journey/'},addEventListener:(name,fn)=>listeners.set(name,fn)};
 const context=vm.createContext({URL,window,document,CustomEvent:class{constructor(type){this.type=type;}},Promise,setTimeout:()=>1,clearTimeout(){},requestAnimationFrame:fn=>fn(),getComputedStyle:()=>({display:'block'}),sessionStorage:{getItem:()=>null}});
 vm.runInContext(read(portal),context);vm.runInContext(read(portal),context);
 return {loader:window.ForgeLoader,elements,mounted:()=>mounted,ready:()=>ready,reloads:()=>reloads};
}
for(const skip of [false,true]){
 const h=harness({skip});assert.equal(h.mounted(),1);h.loader.mount();h.loader.requireData();assert.equal(h.mounted(),1);
 h.loader.blocked('Live data unavailable');assert.equal(h.mounted(),1);
 h.elements.get('.apx-retry-button').onclick();assert.equal(h.reloads(),1);
 h.elements.get('.apx-continue-button').onclick();assert.equal(h.loader.completed,true);assert.equal(h.ready(),1);
 h.loader.done();h.loader.mount();h.loader.blocked('Late background failure');h.loader.authRequired('/connect');assert.equal(h.mounted(),1);assert.equal(h.ready(),1);
}
const automaticTool=harness({auto:true});for(let i=0;i<8;i++)await Promise.resolve();assert.equal(automaticTool.loader.completed,true);assert.equal(automaticTool.mounted(),1);
for(const options of [
 {referrer:''},
 {referrer:'https://other.example/tools/'},
 {navigationType:'reload'},
 {navigationType:'back_forward'}
]){
 const h=harness(options);h.loader.mount();h.loader.requireData();
 assert.equal(h.mounted(),0,'Only a fresh Tools entry may mount an animation');
 h.loader.done();h.loader.done();assert.equal(h.ready(),1,'A transfer without a loader still reports readiness once');
}
// Tool transfers (Miguel, 12 Dec 2026): a move between tool pages mounts the same gate as the entry
// loader (is-transfer), once, and still reports readiness once.
{
 const h=harness({referrer:'https://astrixparadox.com/astrix-app/pages/vault/'});h.loader.mount();h.loader.requireData();
 assert.equal(h.mounted(),1,'A tool transfer mounts the transfer screen once');
 h.loader.done();h.loader.done();assert.equal(h.ready(),1,'A transfer reports readiness once');
}
assert.match(read(portal),/entryPortal\?'is-entry':internalTransfer\?'is-transfer':'is-recovery'/,'The transfer screen is the entry gate in its transfer state');
assert.doesNotMatch(read(portal),/holdForBreach|hasWarmPage/);
// Forge entry loader (12 Dec 2026, replaces the breach entry skin): D2 key art, a loading bar driven by
// set(), the stage label, the Bungie credit, and no breach module.
assert.doesNotMatch(read(portal),/createBreach|import\(/,'The entry loader loads no skin module');
assert.match(read(portal),/class="apx-art"/,'The entry loader shows the Destiny 2 key art');
assert.match(read('astrix-app/shared/astrix-portal-loader.css'),/--apx-entry-art:url\("\/img\/games\/D2_JB\.jpg"\)/,'The key art is /img/games/D2_JB.jpg');
assert.match(read(portal),/class="apx-prog" role="progressbar"/,'The entry loader has a real progress bar');
assert.match(read(portal),/Destiny 2 content and materials are trademarks and copyrights of Bungie, Inc\. ASTRIX PARADOX is not affiliated with or endorsed by Bungie\./,'The loader carries the Bungie credit');
{
 const h=harness();const fill=h.elements.get('.apx-prog'),label=h.elements.get('.apx-pct');
 const values=[];fill.style.setProperty=(name,value)=>{if(name==='--p')values.push(Number(value));};
 h.loader.set(42);assert.equal(values.at(-1),42,'set() drives the bar');assert.equal(label.textContent,'42%','set() drives the percentage');
 h.loader.set(18);assert.equal(values.at(-1),42,'The bar never moves backwards');
}
assert.match(read(portal),/apx-retry-button apx-recovery-primary" type="button">Retry</);assert.match(read(portal),/>Continue without live data</);
console.log(`SINGLE_LOADER=PASS tool-pages=${checked} public-pages-without-loader=${publicPages} duplicate-components-rejected lifecycle-once recovery-preserved`);
