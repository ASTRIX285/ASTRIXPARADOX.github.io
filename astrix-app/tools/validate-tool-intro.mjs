import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {toolIntroConfig} from '../pages/tool-intro/tool-intro-config.mjs';
const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const html=read('astrix-app/pages/tool-intro/index.html'),runtime=read('astrix-app/pages/tool-intro/tool-intro.mjs');
assert.match(html,/http-equiv="refresh" content="0;url=\.\.\/journey\//);
assert.doesNotMatch(html,/toolIntroCta|tool-intro-panel|astrix-portal-loader/);
const routes=[];runInNewContext(runtime,{URL,location:{href:'https://astrixparadox.com/astrix-app/pages/tool-intro/?game=destiny-2',replace:url=>routes.push(url)}});
assert.deepEqual(routes,['https://astrixparadox.com/astrix-app/pages/journey/']);
assert.doesNotMatch(runtime,/fetch|preload|authStartUrl/);
const welcome=read('astrix-app/shared/tool-welcome.mjs');
assert.match(welcome,/forge:portal-ready/);assert.match(welcome,/config.purpose,config.limitations/);
assert.ok(toolIntroConfig('destiny-2').purpose);assert.ok(toolIntroConfig('destiny-2').limitations);
assert.match(welcome,/astrix_intro_seen_\$\{gameId\}/);
assert.match(read('hub/index.html'),/href:'\.\.\/astrix-app\/pages\/home\/'/);
// Forge entry loader (12 Dec 2026): Enter The Forge skips the tool-intro hop and opens Journey; the
// redirect stays for old links, and both count as a fresh entry for the entry loader.
assert.match(read('tools/destiny-2/index.html'),/href="\/astrix-app\/pages\/journey\/">Enter The Forge<\/a>/,'Enter The Forge opens Journey directly');
assert.doesNotMatch(read('tools/destiny-2/index.html'),/pages\/tool-intro\//,'No tool-intro hop from the landing page');
{
  const portal=read('astrix-app/shared/astrix-portal-loader.js');
  const pattern=new RegExp(portal.match(/entryPortal=source\.origin===window\.location\.origin&&\/(.+?)\/\.test\(source\.pathname\)/)[1]);
  for(const path of ['/hub/','/tools/','/tools/destiny-2/','/astrix-app/pages/tool-intro/'])assert.ok(pattern.test(path),`${path} is a fresh entry`);
  for(const path of ['/astrix-app/pages/vault/','/tools/destiny-2/dim-companion/','/','/pages/games.html'])assert.ok(!pattern.test(path),`${path} is not an entry`);
}
console.log('TOOLS_DIRECT_ROUTE_AND_POST_LOAD_WELCOME=PASS');
