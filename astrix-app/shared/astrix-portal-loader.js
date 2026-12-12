/* =====================================================================
   ASTRIX PARADOX — GLOBAL PORTAL LOADER controller
   Include on tool pages only, after astrix-portal-loader.css.
   API:
     ForgeLoader.mount()        // shows the portal as soon as <body> exists
     ForgeLoader.set(pct)       // 0..100, updates the loading bar + %
     ForgeLoader.status(text)   // stage label above the bar
     ForgeLoader.done()         // fade out — call when the page is RENDERED
     ForgeLoader.ready(root)    // wait for fonts/images + final paint, then fade
   Set the logo path once:  window.APX_LOGO = '/img/logo.png';
   ===================================================================== */
(function(){
  if(window.ForgeLoader?.owner==='astrix-portal')return;
  // Only a fresh navigation from the public entry can show the entry loader: The Hub (/hub/, formerly
  // /tools/), the Destiny 2 landing page (/tools/destiny-2/, its "Enter The Forge" button) and the old
  // tool-intro redirect that older links still use. Reloads, bookmarks, history and transfers between
  // tools never mount it.
  var entryPortal=false;
  try{
    var source=new URL(document.referrer);
    var navigationType=window.performance?.getEntriesByType('navigation')[0]?.type;
    entryPortal=source.origin===window.location.origin&&/^\/(?:(?:hub|tools|tools\/destiny-2)(?:\/|\/index\.html)?|astrix-app\/pages\/tool-intro\/(?:index\.html)?)$/.test(source.pathname)&&(!navigationType||navigationType==='navigate');
  }catch{}
  // Seamless tool transitions (4 Oct 2026). A move from one tool page to another never shows
  // the page half-built: the destination stays under a cover until it reports ready once with
  // forge:portal-ready. Since 12 Dec 2026 (Miguel) that cover is the entry loader's screen: the key
  // art at once, then the gate with its real stage label, bar and percentage if the wait passes
  // 150 ms. With a native view transition the outgoing page is held on screen over it; a
  // prerendered page is ready before it is shown, so the cover is already gone. Reloads, history
  // and direct links are untouched.
  var internalTransfer=false;
  try{
    var from=new URL(document.referrer),kind=window.performance?.getEntriesByType('navigation')[0]?.type;
    internalTransfer=!entryPortal&&from.origin===window.location.origin&&/^\/astrix-app\/pages\//.test(from.pathname)&&from.pathname!==window.location.pathname&&(!kind||kind==='navigate');
  }catch{}
  if(internalTransfer){
    document.documentElement.classList.add('apx-transfer');
    setTimeout(function(){if(!pendingDone&&document.documentElement.classList.contains('apx-transfer'))window.ForgeLoader?.blocked?.('This page could not finish loading. Retry to continue.');},30000);
  }
  function uncover(){document.documentElement.classList.remove('apx-transfer');}
  // Prerender the tool pages a player is about to open (hover or touch start). Same-origin tool
  // pages only: never sign-in, sign-out or the Worker's auth routes, which are not in this list.
  var TOOL_PAGES=['/astrix-app/pages/home/','/astrix-app/pages/journey/','/astrix-app/pages/guardian-workspace-v2/','/astrix-app/pages/guardian-workspace-v2/paradox-build-space/','/astrix-app/pages/forge-loader/','/astrix-app/pages/reports/','/astrix-app/pages/vault/','/astrix-app/pages/loadout/'];
  function installSpeculationRules(){
    if(!document.head||!window.HTMLScriptElement?.supports?.('speculationrules')||document.querySelector('script[data-tool-prerender]'))return;
    var targets=TOOL_PAGES.filter(function(path){return path!==window.location.pathname;});
    if(!targets.length||TOOL_PAGES.indexOf(window.location.pathname)<0)return;
    var rules=document.createElement('script');rules.type='speculationrules';rules.dataset.toolPrerender='';
    rules.textContent=JSON.stringify({prerender:[{where:{or:targets.map(function(path){return {href_matches:{pathname:path}};})},eagerness:'moderate'}]});
    document.head.appendChild(rules);
  }
  installSpeculationRules();
  // Forge entry loader (12 Dec 2026): Destiny 2 key art, the ASTRIX PARADOX lockup and a loading bar
  // with the current stage label and a percentage. It replaces the breach X on the entry path; the
  // breach module (astrix-breach-loader.mjs) is no longer loaded by anything.
  // The bar always moves: between the real stages a page reports through set(), the shown value eases
  // towards the next stage but stops short of it, so real progress always lands as a visible step.
  // The eased value is cosmetic only. Reduced motion shows the real values only, with no easing.
  var ENTRY_STAGES=[8,18,42,72,92,96,100],ENTRY_EASE_MS=6000;
  var shownPct=0,easeFrame=0,easeAt=0,easeBusy=false;
  function reducedMotion(){return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);}
  function nextStage(value){for(var i=0;i<ENTRY_STAGES.length;i++)if(ENTRY_STAGES[i]>value)return ENTRY_STAGES[i];return 100;}
  function paintProgress(){
    var value=Math.max(pendingPct,Math.floor(shownPct));
    if(prog)prog.style.setProperty('--p',value);
    if(pct)pct.textContent=value+'%';
  }
  function easeStep(now){
    if(easeBusy)return;
    easeFrame=0;
    if(!gate||pendingDone||pendingAuthUrl||pendingBlockedMessage||reducedMotion())return;
    easeBusy=true;
    now=Number(now);
    var dt=isFinite(now)&&easeAt?Math.min(250,Math.max(0,now-easeAt)):0;easeAt=isFinite(now)?now:0;
    // Stop one point short of the next real stage: only the page's own report may reach it.
    var cap=nextStage(pendingPct)-1;
    if(shownPct<pendingPct)shownPct=pendingPct;
    if(shownPct<cap)shownPct=Math.min(cap,shownPct+(cap-shownPct)*(1-Math.exp(-dt/ENTRY_EASE_MS)));
    paintProgress();
    easeFrame=requestAnimationFrame(easeStep);
    easeBusy=false;
  }
  function startEasing(){
    if(easeFrame||!(entryPortal||internalTransfer)||typeof requestAnimationFrame!=='function')return;
    easeAt=0;easeFrame=requestAnimationFrame(easeStep);
  }
  function stopEasing(){if(easeFrame&&typeof cancelAnimationFrame==='function')cancelAnimationFrame(easeFrame);easeFrame=0;}
  // Keep the outgoing browser snapshot visible until the destination has
  // rendered its data and decoded the images actually inside the viewport.
  var navigationTransition=null,navigationRendered=false,navigationAssets=null,navigationTimer=null,navigationRecovering=false,headerRendered=false;
  // A slow but healthy page is revealed at 1.2 s (Miguel, 12 Dec 2026; was 4 s, which left a frozen
  // gap before Builder): the transfer screen then shows its real stage, bar and percentage. Only a
  // page that has still not rendered after 30 s is treated as a failure.
  var NAVIGATION_REVEAL_MS=1200,NAVIGATION_FAILURE_MS=30000,navigationFailureTimer=null;
  function navigationImageReady(image){
    if(image.complete)return image.decode?image.decode().catch(function(){}):Promise.resolve();
    return new Promise(function(resolve){
      var finish=function(){
        image.removeEventListener('load',finish);image.removeEventListener('error',finish);
        resolve(image.decode?image.decode().catch(function(){}):undefined);
      };
      image.addEventListener('load',finish,{once:true});image.addEventListener('error',finish,{once:true});
    });
  }
  document.addEventListener?.('forge:hero-cards-render-complete',function(){headerRendered=true;});
  function navigationVisibleAssets(){
    if(navigationAssets)return navigationAssets;
    var headerReady=headerRendered||!document.querySelector('[data-forge-hero-cards]')||document.querySelector('[data-forge-hero-cards] .guardian-character-card')
      ?Promise.resolve():new Promise(function(resolve){document.addEventListener('forge:hero-cards-render-complete',resolve,{once:true});});
    navigationAssets=headerReady.then(function(){
    var images=Array.prototype.slice.call(document.querySelectorAll('img')).filter(function(image){
      if(image.closest('[hidden],.apx-gate'))return false;
      var rect=image.getBoundingClientRect();
      return rect.width>0&&rect.height>0&&rect.bottom>0&&rect.right>0&&rect.top<window.innerHeight&&rect.left<window.innerWidth;
    });
    var backgrounds=[];
    if(typeof Image==='function'){
      var urls=new Set();
      [document.body].concat(Array.prototype.slice.call(document.querySelectorAll('.scene.immersive,[data-forge-hero-cards] .guardian-character-card'))).forEach(function(node){
        if(!node)return;
        [null,'::before','::after'].forEach(function(pseudo){
          var value=getComputedStyle(node,pseudo).backgroundImage||'';
          var densities=Array.from(value.matchAll(/url\(["']?([^"')]+)["']?\)\s*([0-9.]+)(?:dppx|x)/g));
          if(value.includes('image-set(')&&densities.length){
            densities.sort(function(a,b){return Number(a[2])-Number(b[2]);});
            var choice=densities.find(function(row){return Number(row[2])>=(window.devicePixelRatio||1);})||densities[densities.length-1];
            urls.add(choice[1]);return;
          }
          var pattern=/url\(["']?([^"')]+)["']?\)/g,match;
          while((match=pattern.exec(value)))urls.add(match[1]);
        });
      });
      urls.forEach(function(url){var image=new Image();image.src=url;backgrounds.push(navigationImageReady(image));});
    }
    var fonts=document.fonts&&document.fonts.ready?document.fonts.ready.catch(function(){}):Promise.resolve();
    return Promise.race([
      Promise.all([fonts,Promise.all(images.map(navigationImageReady)),Promise.all(backgrounds)]),
      new Promise(function(resolve){setTimeout(resolve,1800);})
    ]);
    });
    return navigationAssets;
  }
  function revealNavigation(terminal,state){
    if(!navigationTransition)return;
    var transition=navigationTransition;
    if(terminal)navigationRecovering=true;
    Promise.resolve(terminal?undefined:navigationVisibleAssets()).then(function(){
      if(navigationTransition!==transition||(!terminal&&navigationRecovering))return;
      clearTimeout(navigationTimer);
      document.documentElement.classList.remove('apx-navigation-waiting');
      document.documentElement.classList.add('apx-navigation-ready');
      document.documentElement.dataset.navigationState=state||(terminal?'recovery':'ready');
    });
  }
  function navigationRenderComplete(){navigationRendered=true;clearTimeout(navigationFailureTimer);revealNavigation(false);}
  if(typeof window.addEventListener==='function')window.addEventListener('pagereveal',function(event){
    if(!event.viewTransition)return;
    navigationTransition=event.viewTransition;navigationRecovering=false;
    document.documentElement.classList.remove('apx-navigation-ready');
    document.documentElement.classList.add('apx-navigation-waiting');
    document.documentElement.dataset.navigationState='rendering';
    navigationTimer=setTimeout(function(){
      // Slow is not failed: show the destination and let it report its own progress.
      revealNavigation(true,'loading');
    },NAVIGATION_REVEAL_MS);
    clearTimeout(navigationFailureTimer);
    navigationFailureTimer=setTimeout(function(){
      if(navigationRendered||pendingDone)return;
      window.ForgeLoader?.workerUnreachable?.();
      document.documentElement.dataset.navigationState='recovery';
    },NAVIGATION_FAILURE_MS);
    var cleanup=function(){
      clearTimeout(navigationTimer);navigationTransition=null;
      document.documentElement.classList.remove('apx-navigation-waiting');
      document.documentElement.classList.remove('apx-navigation-ready');
    };
    event.viewTransition.finished.then(cleanup,cleanup);
    if(navigationRendered)revealNavigation(false);
  });
  var warmNavigation=false;
  if(entryPortal)document.documentElement.classList.add('apx-booting');
  // The landing page warm-up (forge-entry-warmup.mjs) leaves the real stage it reached. The bar starts
  // there, not at 0. Read once, then cleared, so it never carries over to a later visit.
  var warmStart=0;
  if(entryPortal){try{var warm=JSON.parse(sessionStorage.getItem('astrix:forge-entry-progress:v1')||'null');sessionStorage.removeItem('astrix:forge-entry-progress:v1');if(warm&&Date.now()-Number(warm.at||0)<10*60*1000)warmStart=Math.max(0,Math.min(96,Math.round(Number(warm.percent)||0)));}catch{}}
  // Start the key art download while the head is still parsing, so the gate opens on the art.
  if((entryPortal||internalTransfer)&&typeof Image==='function'){try{new Image().src='/img/games/D2_JB.jpg';}catch{}}
  var LOGO = (window.APX_LOGO || '/img/logo.png');
  var SLOW_LOAD_NOTICE_MS=2800,ASSET_WAIT_MS=1800;
  var gate, prog, pct, status, notice, authPanel, authButton, failurePanel, failureMessage, retryButton, continueButton, noticeTimer, pendingPct=warmStart, pendingStatus='', pendingDone=false, pendingAuthUrl='', pendingBlockedMessage='', pendingRecoveryKind='';
  var BUNGIE_CREDIT='Destiny 2 content and materials are trademarks and copyrights of Bungie, Inc. ASTRIX PARADOX is not affiliated with or endorsed by Bungie.';
  // One recovery panel for every tool page (4 Oct 2026): three states, three messages.
  var RECOVERY_MESSAGES={
    'signed-out':'Sign in with Bungie to load your Guardian.',
    'bungie':"Bungie isn't responding right now.",
    'worker':"Can't reach ASTRIX PARADOX right now."
  };
  function markup(){
    return ''+
    // Every state is one screen: the Destiny 2 key art under a crimson to black shade, the ASTRIX
    // PARADOX lockup, then either the loading bar or the recovery panel, and the Bungie credit.
    '<div class="apx-gate '+(entryPortal?'is-entry':internalTransfer?'is-transfer':'is-recovery')+'" role="status" aria-live="polite" aria-label="Loading">'+
      '<div class="apx-art" aria-hidden="true"></div>'+
      '<div class="apx-stage">'+
        '<div class="apx-brand"><img class="apx-logo" src="'+LOGO+'" alt=""><span class="apx-brand-lockup"><span class="apx-brand-kicker">GAMING INTELLIGENCE</span><span class="apx-brand-word"><span class="apx-brand-chrome">ASTRI</span><b>X</b></span><em>PARADOX</em></span></div>'+
        '<div class="apx-meter">'+
          '<p class="apx-stage-label"></p>'+
          '<div class="apx-meter-row">'+
            '<div class="apx-prog" role="progressbar" aria-label="Loading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="apx-prog-fill"></span></div>'+
            '<span class="apx-pct" aria-hidden="true">0%</span>'+
          '</div>'+
          '<p class="apx-slow-notice" hidden></p>'+
        '</div>'+
        '<div class="apx-auth-panel apx-recovery-panel" data-recovery="signed-out" hidden>'+
          '<p class="apx-recovery-message">'+RECOVERY_MESSAGES['signed-out']+'</p>'+
          '<div class="apx-recovery-actions"><button class="apx-auth-button apx-recovery-primary" type="button">Sign in with Bungie</button></div>'+
        '</div>'+
        '<div class="apx-failure-panel apx-recovery-panel" hidden>'+
          '<p class="apx-recovery-message"></p>'+
          '<div class="apx-recovery-actions">'+
            '<button class="apx-auth-button apx-retry-button apx-recovery-primary" type="button">Retry</button>'+
            '<button class="apx-auth-button apx-continue-button" type="button">Continue without live data</button>'+
          '</div>'+
        '</div>'+
      '</div>'+
      '<p class="apx-credit">'+BUNGIE_CREDIT+'</p>'+
    '</div>';
  }
  function cache(){
    gate=document.querySelector('.apx-gate');
    if(!gate)return;
    prog=gate.querySelector('.apx-prog');pct=gate.querySelector('.apx-pct');status=gate.querySelector('.apx-stage-label');notice=gate.querySelector('.apx-slow-notice');
    authPanel=gate.querySelector('.apx-auth-panel');authButton=authPanel&&authPanel.querySelector('.apx-auth-button');
    failurePanel=gate.querySelector('.apx-failure-panel');failureMessage=failurePanel&&failurePanel.querySelector('.apx-recovery-message');retryButton=failurePanel&&failurePanel.querySelector('.apx-retry-button');continueButton=failurePanel&&failurePanel.querySelector('.apx-continue-button');
  }
  // A transfer that cannot finish becomes the still recovery screen: no bar, no animation.
  function toRecovery(){if(gate&&gate.classList.contains('is-transfer')){stopEasing();gate.classList.remove('is-transfer');gate.classList.add('is-recovery');}}
  function applyAuth(){
    if(!gate||!authPanel||!authButton)return;
    var required=Boolean(pendingAuthUrl);
    gate.classList.toggle('is-auth-required',required);
    if(required)toRecovery();
    authPanel.hidden=!required;
    authButton.onclick=required?function(){window.location.href=pendingAuthUrl;}:null;
  }
  function applyBlocked(){
    if(!gate||!failurePanel)return;
    var blocked=Boolean(pendingBlockedMessage);
    gate.classList.toggle('is-live-blocked',blocked);
    if(blocked)toRecovery();
    failurePanel.hidden=!blocked;
    failurePanel.dataset.recovery=blocked?pendingRecoveryKind:'';
    if(failureMessage)failureMessage.textContent=blocked?RECOVERY_MESSAGES[pendingRecoveryKind]:'';
    if(retryButton)retryButton.onclick=blocked?function(){window.location.reload();}:null;
    // Without live Bungie data the page can still show what it holds; when our own service is down there is nothing to continue with.
    if(continueButton){continueButton.hidden=!blocked||pendingRecoveryKind!=='bungie';continueButton.onclick=blocked?function(){pendingBlockedMessage='';pendingAuthUrl='';pendingRecoveryKind='';applyBlocked();applyAuth();done();}:null;}
  }
  function apply(){
    paintProgress();
    if(prog)prog.setAttribute?.('aria-valuenow',String(pendingPct));
    if(status)status.textContent=pendingStatus||'Loading';
    applyAuth();applyBlocked();
    if(pendingDone)finish();
  }
  function mount(){
    if(warmNavigation||pendingDone||(!entryPortal&&!internalTransfer&&!pendingAuthUrl&&!pendingBlockedMessage))return;
    if(gate||document.querySelector('.apx-gate')){
      cache();gate.classList.remove('is-done');document.body.classList.add('apx-loading');apply();document.documentElement.classList.remove('apx-booting');return;
    }
    if(!document.body)return;
    var wrap=document.createElement('div');wrap.innerHTML=markup();
    gate=wrap.firstElementChild;document.body.appendChild(gate);
    document.body.classList.add('apx-loading');cache();apply();startEasing();
    clearTimeout(noticeTimer);noticeTimer=setTimeout(function(){
      if(pendingAuthUrl||pendingBlockedMessage||pendingDone)return;
      // Its own line under the bar, so the real stage label stays readable above it.
      if(notice){notice.textContent='Still loading Guardian data';notice.hidden=false;}
    },SLOW_LOAD_NOTICE_MS);
    document.documentElement.classList.remove('apx-booting');
  }
  function set(v){
    v=Math.max(0,Math.min(100,Math.round(Number(v)||0)));
    pendingPct=Math.max(pendingPct,v);
    // Real progress always wins: a reported stage replaces the eased value at once.
    if(shownPct<pendingPct)shownPct=pendingPct;
    paintProgress();
    if(prog)prog.setAttribute?.('aria-valuenow',String(pendingPct));
  }
  function setStatus(t){
    pendingStatus=String(t||'Opening portal');
    if(status)status.textContent=pendingStatus;
  }
  function requireData(){
    if(pendingDone)return;
    warmNavigation=false;mount();
  }
  function authRequired(url){
    if(pendingDone)return;
    if(!url){authResolved();bungieDown();return;}
    pendingAuthUrl=String(url||'');pendingBlockedMessage='';pendingDone=false;
    warmNavigation=false;uncover();mount();setStatus('Sign in to Bungie');applyAuth();revealNavigation(true);
  }
  function authResolved(){pendingAuthUrl='';applyAuth();}
  // blocked(detail, kind): kind is 'bungie' (default) or 'worker'. The panel always shows that state's
  // own message; a page's detail is kept on the gate for support only, never shown.
  function blocked(detail,kind){
    if(pendingDone)return;
    pendingRecoveryKind=kind==='worker'?'worker':'bungie';
    pendingBlockedMessage=String(detail||RECOVERY_MESSAGES[pendingRecoveryKind]);pendingDone=false;
    warmNavigation=false;uncover();mount();setStatus(RECOVERY_MESSAGES[pendingRecoveryKind]);applyBlocked();revealNavigation(true);
    if(gate)gate.dataset.recoveryDetail=pendingBlockedMessage;
  }
  function bungieDown(detail){blocked(detail,'bungie');}
  function workerUnreachable(detail){blocked(detail,'worker');}
  // Which state a failure belongs to. No answer from our Worker (network error, timeout, a non-JSON
  // or Cloudflare 52x reply) means ASTRIX PARADOX is unreachable; an answer that says Bungie or its
  // data is unavailable means Bungie is down.
  function recoveryKind(error){
    if(!error)return 'bungie';
    var code=String(error.code||error.error||'');
    if(code==='worker_unreachable')return 'worker';
    if(code==='bungie_unavailable')return 'bungie';
    if(error.name==='TypeError'||error.name==='AbortError')return 'worker';
    if(Number(error.status)>=520&&Number(error.status)<=530)return 'worker';
    if(/failed to fetch|networkerror|load failed|timed out|timeout|could not be reached/i.test(String(error.message||error)))return 'worker';
    return 'bungie';
  }
  function recover(error){var kind=recoveryKind(error);blocked(error&&error.message,kind);return kind;}
  function settleImage(image){
    if(image.complete)return image.decode?image.decode().catch(function(){}):Promise.resolve();
    var load=new Promise(function(resolve){
      var finish=function(){resolve();};
      image.addEventListener('load',finish,{once:true});
      image.addEventListener('error',finish,{once:true});
    }).then(function(){return image.decode?image.decode().catch(function(){}):undefined;});
    return Promise.race([load,new Promise(function(resolve){setTimeout(resolve,ASSET_WAIT_MS);})]);
  }
  function ready(root){
    if(warmNavigation){done();return Promise.resolve();}
    var target=root&&root.querySelectorAll?root:document;
    var fonts=document.fonts&&document.fonts.ready?document.fonts.ready.catch(function(){}):Promise.resolve();
    var images=Array.prototype.slice.call(target.querySelectorAll('img')).filter(function(image){
      return !image.closest('[hidden]')&&getComputedStyle(image).display!=='none';
    });
    var assets=Promise.all([fonts,Promise.all(images.map(settleImage))]);
    return Promise.race([assets,new Promise(function(resolve){setTimeout(resolve,ASSET_WAIT_MS);})]).then(function(){
      return new Promise(function(resolve){requestAnimationFrame(function(){requestAnimationFrame(function(){done();resolve();});});});
    });
  }
  function finish(){
    stopEasing();
    if(!gate||gate.classList.contains('is-done'))return;
    clearTimeout(noticeTimer);pendingPct=100;shownPct=100;
    paintProgress();
    gate.classList.add('is-done');document.body.classList.remove('apx-loading');
    if(navigationTransition){gate.remove();gate=null;return;}
    var removeGate=function(event){
      if(event.target!==gate||!pendingDone)return;
      gate.removeEventListener('transitionend',removeGate);

      if(gate&&gate.parentNode)gate.remove();
    };
    gate.addEventListener('transitionend',removeGate);
  }
  window.addEventListener?.('pageshow',function(event){
    if(!event.persisted)return;
    entryPortal=false;stopEasing();clearTimeout(noticeTimer);
    uncover();
    document.documentElement.classList.remove('apx-booting');
    if(!gate)return;
    gate.classList.remove('is-entry','is-transfer');
    if(pendingAuthUrl||pendingBlockedMessage){gate.classList.add('is-recovery');return;}
    gate.remove();gate=null;document.body.classList.remove('apx-loading');
  });
  // The bar fills to 100% while the gate fades: the page is revealed as soon as it is ready, never held.
  function done(){if(pendingAuthUrl||pendingBlockedMessage||pendingDone)return;pendingDone=true;uncover();set(100);if(gate)finish();document.dispatchEvent?.(new CustomEvent('forge:portal-ready'));navigationRenderComplete();}
  if(document.body)mount();
  else{
    var bodyObserver=new MutationObserver(function(){
      if(!document.body)return;
      bodyObserver.disconnect();mount();
    });
    bodyObserver.observe(document.documentElement,{childList:true});
    document.addEventListener('DOMContentLoaded',function(){bodyObserver.disconnect();mount();},{once:true});
  }
  window.ForgeLoader={owner:'astrix-portal',get completed(){return pendingDone;},requireData:requireData,mount:mount,set:set,status:setStatus,done:done,ready:ready,authRequired:authRequired,authResolved:authResolved,blocked:blocked,bungieDown:bungieDown,workerUnreachable:workerUnreachable,recover:recover,recoveryKind:recoveryKind,messages:RECOVERY_MESSAGES};
  if(window.APX_AUTO_READY===true){if(document.readyState==='complete')void ready();else window.addEventListener('load',function(){void ready();},{once:true});}
})();
