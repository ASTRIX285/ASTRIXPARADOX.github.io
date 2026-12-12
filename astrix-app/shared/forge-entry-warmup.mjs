// Forge entry warm-up (12 Dec 2026). Loaded by the Destiny 2 landing page (/tools/destiny-2/).
// Once the page has painted and the browser is idle, it does the first steps Journey would do after
// "Enter The Forge": the Bungie session check and the prepared Journey page (public manifest bundle
// plus Guardian data). It uses the same caches Journey reads (guardian-session-cache.mjs for the
// session and page copy, prepared-bundle-cache.mjs through prepared-page-client.mjs for the bundle),
// so Journey opens on what is already here. Nothing here renders, loads a loader or decides anything.
// - Signed out, or never signed in on this browser: it sends nothing more and never redirects.
// - Reads only. No Bungie write and no item action.
// - Save-Data and 2G connections skip it. A prerendered landing page waits until it is shown.
// - Progress it reached is left in sessionStorage (ENTRY_PROGRESS_KEY) as a real stage percentage,
//   so the entry loader starts from there instead of 0.
const AUTH_ORIGIN=globalThis.FORGE_AUTH_ORIGIN||'https://auth.astrixparadox.com';
const CHECK_PREFIX='astrix:bungie-page-check:v1:';
export const ENTRY_PROGRESS_KEY='astrix:forge-entry-progress:v1';
// The same percentages as PREPARED_PAGE_STAGES: session checked, page joined and cached.
const SESSION_PERCENT=18,READY_PERCENT=72;

function constrainedNetwork(){
  const connection=globalThis.navigator?.connection;
  return Boolean(connection?.saveData||/(^|-)2g$/.test(String(connection?.effectiveType||'')));
}
function seenSignIn(){
  try{
    for(let index=0;index<localStorage.length;index++)if(String(localStorage.key(index)||'').startsWith(CHECK_PREFIX))return true;
  }catch{}
  return false;
}
function recordProgress(percent){
  try{sessionStorage.setItem(ENTRY_PROGRESS_KEY,JSON.stringify({percent,at:Date.now()}));}catch{}
}
function whenShown(){
  if(!document.prerendering)return Promise.resolve();
  return new Promise(resolve=>document.addEventListener('prerenderingchange',resolve,{once:true}));
}
function whenPainted(){
  const loaded=document.readyState==='complete'?Promise.resolve():new Promise(resolve=>addEventListener('load',resolve,{once:true}));
  return loaded.then(()=>new Promise(resolve=>typeof requestIdleCallback==='function'?requestIdleCallback(()=>resolve(),{timeout:3000}):setTimeout(resolve,200)));
}
// A verified session only: the same test readCachedBungieSession() applies before it trusts one.
const verified=session=>Boolean(session?.authenticated===true&&session.csrfToken&&session.capabilities?.destinyActions);

async function checkSession(){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{
    const response=await fetch(`${AUTH_ORIGIN}/session`,{credentials:'include',headers:{Accept:'application/json'},signal:controller.signal});
    if(!response.ok)return null;
    const session=await response.json().catch(()=>null);
    return verified(session)?session:null;
  }catch{return null;}
  finally{clearTimeout(timer);}
}

export async function warmForgeEntry(){
  if(constrainedNetwork())return 'skipped';
  const {readCachedBungieSession,cacheBungieSession}=await import('../pages/guardian-workspace-v2/guardian-session-cache.mjs');
  let session=readCachedBungieSession();
  if(!session){
    // Signed out on this browser as far as we know: nothing to warm, and never a sign-in redirect.
    if(!seenSignIn())return 'signed-out';
    session=await checkSession();
    if(!session)return 'signed-out';
    cacheBungieSession(session);
  }
  recordProgress(SESSION_PERCENT);
  const {preparePreparedPage}=await import('../core/prepared-page-client.mjs');
  try{await preparePreparedPage(session,'journey');}
  catch{return 'session';}
  recordProgress(READY_PERCENT);
  return 'ready';
}

if(globalThis.document&&!globalThis.FORGE_ENTRY_WARMUP_MANUAL){
  globalThis.FORGE_ENTRY_WARMUP=whenShown().then(whenPainted).then(warmForgeEntry).catch(()=>'failed');
}
