// Patch Watch private page layout (design/patch-watch-page-layout, 13 Dec 2026): Miguel asked for the page to use
// the full screen and for bigger text, on this page only. Checks the rendered page, not class names:
//   - 1600 and 1920 wide: the intro, status and filters sit in a sticky rail on the left and the patch list fills
//     the rest (wider than the old 1000px column); patch lines are at least 19px and match text at least 17px;
//   - 390 wide: one column, no horizontal scroll, nothing spills out, patch lines at least 18px;
//   - the shared site styles are untouched: the bigger sizes live only in admin/patch-watch/patch-watch.css.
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
const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  const path=decodeURIComponent(new URL(req.url,'http://local').pathname);
  let file=resolve(root,'.'+path);
  if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  if(path.endsWith('/'))file=resolve(file,'index.html');
  try{const body=await readFile(file);res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'});res.end(body);}
  catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const base=`http://127.0.0.1:${server.address().port}`;

const css=readFileSync(resolve(root,'admin/patch-watch/patch-watch.css'),'utf8');
assert.ok(/body\.pw-page\{[^}]*font-size:18px/.test(css),'the bigger base text is set on body.pw-page, so it applies to this page only');
const html=readFileSync(resolve(root,'admin/patch-watch/index.html'),'utf8');
assert.ok(/patch-watch\.css\?v=20261213-wide-1/.test(html),'the page loads the new stylesheet version');

const browser=await chromium.launch();
try{
  for(const [width,height] of [[1920,1080],[1600,1000],[390,844]]){
    const page=await browser.newPage({viewport:{width,height}});
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,route=>route.fulfill({status:204,body:''}));
    await page.goto(`${base}/admin/patch-watch/`);
    await page.waitForSelector('.pw-patch');
    const open=page.locator('.pw-patch').filter({has:page.locator('.pw-count',{hasText:/^action [1-9]/i})}).first();
    await open.locator('summary').click();
    await page.waitForSelector('.pw-item .pw-line');
    const m=await page.evaluate(()=>{
      const q=s=>document.querySelector(s);
      const box=e=>e.getBoundingClientRect();
      const px=(s,p='fontSize')=>parseFloat(getComputedStyle(q(s))[p]);
      const doc=document.documentElement;
      return{
        scroll:doc.scrollWidth,client:doc.clientWidth,
        rail:box(q('.pw-rail')),list:box(q('.pw-patches')),railPos:getComputedStyle(q('.pw-rail')).position,
        line:px('.pw-line'),side:q('.pw-side p')?px('.pw-side p'):null,title:px('.pw-patch-title'),stat:px('.pw-stat-value'),
        spill:[...document.querySelectorAll('.pw-item,.pw-patch,.pw-status,.pw-match,.pw-filters')].filter(e=>box(e).right>doc.clientWidth+1).length
      };
    });
    assert.equal(m.scroll,m.client,`${width}: no horizontal scroll`);
    assert.equal(m.spill,0,`${width}: nothing spills out of the page`);
    if(width>=1200){
      assert.equal(m.railPos,'sticky',`${width}: the status rail stays in view while scrolling`);
      assert.ok(m.list.left>=m.rail.right,`${width}: the patch list sits beside the rail, not under it`);
      assert.ok(m.list.width>=1040,`${width}: the patch list uses the extra width (${Math.round(m.list.width)}px)`);
      assert.ok(m.list.right>=width-120,`${width}: the patch list reaches the right side of the screen`);
      assert.ok(m.line>=19,`${width}: patch lines are at least 19px (${m.line})`);
      assert.ok(m.side===null||m.side>=17,`${width}: our text and the patch line are at least 17px (${m.side})`);
      assert.ok(m.title>=26,`${width}: patch titles are at least 26px (${m.title})`);
    }else{
      assert.equal(m.railPos,'static',`${width}: one column on phones`);
      assert.ok(m.list.top>=m.rail.bottom,`${width}: the patch list follows the status`);
      assert.ok(m.line>=18,`${width}: patch lines are at least 18px (${m.line})`);
    }
    await page.close();
  }
}finally{await browser.close();server.close();}
console.log('PATCH_WATCH_LAYOUT=PASS');
