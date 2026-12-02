const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const a=fs.readFileSync('app.js','utf8'),w=fs.readFileSync('worker.js','utf8');
new vm.Script(a);new vm.Script(w);
const code=a.slice(a.indexOf('/* Lite view helpers'),a.indexOf('/* Shared customer heading'));
const ctx=vm.createContext({data:{settings:{viewMode:'lite'}},page:'calendar',section:'notes',filter:'overdue',path:[],t:x=>x});
vm.runInContext(code,ctx);
assert.equal(vm.runInContext('liteMode()',ctx),true);
assert.equal(vm.runInContext('litePages().join(",")',ctx),'clients,tasks,siteLibrary,settings');
assert.equal(vm.runInContext('liteSections().join(",")',ctx),'customerInfo,files,tasks,sites,credentials');
vm.runInContext('normalizeLiteRoute()',ctx);assert.equal(ctx.page,'clients');assert.equal(ctx.section,'customerInfo');assert.equal(ctx.filter,'all');
vm.runInContext("page='documentStatus';section='documents';filter='review';normalizeLiteRoute()",ctx);assert.equal(ctx.page,'documentStatus');assert.equal(ctx.section,'files');assert.equal(ctx.filter,'all');assert.equal(ctx.path.join(','),'Dokumente');assert.equal(vm.runInContext("customerSectionLabel('documents')",ctx),'liteDocuments');
vm.runInContext("path=[];normalizeLiteRoute()",ctx);assert.equal(ctx.path.length,0,'File manager root remains reachable');
assert(a.includes('return [details,fileView(c)]'));assert(a.includes("!liteDocumentClosed.has(c.id)?{open:''}"));assert(a.includes("section==='files'?(liteMode()?liteDocumentsView(c):fileView(c))"));assert(a.includes('function liteDashboard()'));assert(a.includes('if(liteMode())return liteDashboard()'));
vm.runInContext("data.settings.viewMode='full';page='calendar';section='notes';normalizeLiteRoute()",ctx);assert.equal(ctx.page,'calendar');assert.equal(ctx.section,'notes');
assert(w.includes("settings:{viewMode:'full'"));assert(w.includes("!['lite','full'].includes(q.patch.viewMode)"));assert(w.includes("if(viewMode!=='lite')chrome.contextMenus.create({id:'template-page'"));
assert(a.includes('if(liteMode())return liteSettings()'));assert(a.includes('if(liteMode())return null;return b('));assert(a.includes('if(pending&&!liteMode())'));
for(const p of ['app.js','worker.js','i18n.js','style.css'])assert.equal(fs.readFileSync(p,'utf8'),fs.readFileSync('Firefox-Erweiterung/'+p,'utf8'));
console.log('PASS: Lite navigation, mode fallback, full mode preservation, shared Firefox files');

assert.equal(vm.runInContext("data.settings.viewMode='lite';customerSectionLabel('customerInfo')",ctx),'customerInfo');
assert(a.includes('liteMode()?liteBasicInfo(c):card('));assert(a.includes("await api('edit',{cid:c.id,patch})"));assert(a.includes("mutate('fieldAdd',{cid:c.id,item,defaultField:def})"));assert(a.includes("await api('fieldValues',{cid:c.id,values:submitted})"));

assert(a.includes("field('status','text','missing',statuses)"));assert(a.includes("status:statuses.includes(v.status)?v.status:'missing'"));

// Shared fixed sidebar in both view modes; Firefox uses its native title only.
assert(a.includes('renderPanelShell(globalThis.CLIENTORA_FIREFOX?null:head,content[0],content.slice(1)'));assert(a.includes("scroll.scrollTop=top"));assert(a.includes("panelScrollKey===key"));assert(!a.includes("k==='sites'&&isPanel&&!c.archived?b(t('saveCurrentSite')"));assert(a.includes("'primary panel-save-site'"));
const css=fs.readFileSync('style.css','utf8');assert(css.includes('.panel #app.panel-shell>.panel-scroll'));assert(css.includes('overflow:auto;overscroll-behavior:contain'));assert.equal(JSON.parse(fs.readFileSync('firefox/manifest.json','utf8')).sidebar_action.default_title,'Clientora');

assert.equal(JSON.parse(fs.readFileSync('firefox/manifest.json','utf8')).sidebar_action.open_at_install,false);assert(w.includes('async function panelCustomerTab(tab)'));assert(w.includes('if(!tab||tab.incognito)return false'));assert(w.includes('await chrome.sidePanel.setOptions({enabled:false})'));assert(a.includes('async function openManagementFromPanel(c)'));assert(a.includes('if(!isPanel&&!existing.length'));

assert(a.includes("if(globalThis.CLIENTORA_FIREFOX&&!isPanel)document.addEventListener('click'"));
(async()=>{const src=w.slice(w.indexOf('async function panelCustomerTab('),w.indexOf('async function syncPanelTab('));const ff={CLIENTORA_FIREFOX:true};const data={clients:[{id:'one',archived:false},{id:'two',archived:true}]};const fn=new Function('globalThis','urlOK','ffBindings','chrome','maps',src+'\nreturn panelCustomerTab')(ff,u=>/^https?:/.test(u),async()=>({one:'firefox-container-1',two:'firefox-container-2'}),{storage:{local:{get:async()=>({data})}}},async()=>({1:'one'}));assert.equal(await fn({url:'moz-extension://abc/index.html',cookieStoreId:'firefox-container-1'}),false);assert.equal(await fn({url:'https://example.com',cookieStoreId:'firefox-default'}),false);assert.equal(await fn({url:'https://example.com',cookieStoreId:'firefox-container-2'}),false);assert.equal(await fn({url:'https://example.com',cookieStoreId:'firefox-container-1'}),true);assert.equal(await fn({url:'https://example.com',cookieStoreId:'firefox-container-1',incognito:true}),false);for(const url of ['about:newtab','about:blank']){assert.equal(await fn({url,cookieStoreId:'firefox-container-1'}),true);assert.equal(await fn({url,cookieStoreId:'firefox-default'}),false);assert.equal(await fn({url,cookieStoreId:'firefox-container-2'}),false)}assert.equal(await fn({url:'about:newtab',pendingUrl:'moz-extension://abc/index.html',cookieStoreId:'firefox-container-1'}),false);console.log('PASS: sidebar scope rejects management, normal and archived tabs')})().catch(e=>{console.error(e);process.exitCode=1});

// Firefox must request native sidebar opening before any asynchronous work.
(async()=>{const src=w.slice(w.indexOf('function firefoxPanelGesture('),w.indexOf('chrome.action.onClicked.addListener(tab=>panelAction'));const calls=[];const browser={sidebarAction:{open:()=>{calls.push('sidebar');return Promise.resolve()},close:()=>{calls.push('close');return Promise.resolve()}}};const fn=new Function('globalThis','urlOK','browser','openDashboard','panelCustomerTab','console',src+'\nreturn panelAction')({CLIENTORA_FIREFOX:true},u=>/^https?:/.test(u),browser,()=>{calls.push('dashboard');return Promise.resolve()},()=>{throw Error('Must not await lookup before Firefox gesture')},console);const tab={url:'https://example.com',cookieStoreId:'firefox-container-1'};const opening=fn(tab);assert.deepEqual(calls,['sidebar']);await opening;for(const url of ['about:newtab','about:blank']){calls.length=0;const blank=fn({...tab,url});assert.deepEqual(calls,['sidebar']);await blank}calls.length=0;await fn({url:'about:newtab',cookieStoreId:'firefox-default'});assert.deepEqual(calls,['close','dashboard']);calls.length=0;await fn({url:'moz-extension://abc/index.html',cookieStoreId:'firefox-container-1'});assert.deepEqual(calls,['close','dashboard']);calls.length=0;await fn({url:'https://example.com',cookieStoreId:'firefox-default'});assert.deepEqual(calls,['close','dashboard']);calls.length=0;browser.sidebarAction.open=()=>{calls.push('sidebar');return Promise.reject(Error('gesture unavailable'))};await fn(tab);assert.deepEqual(calls,['sidebar'],'No dashboard fallback from a customer web tab');console.log('PASS: Firefox toolbar gesture opens sidebar directly; management retains dashboard routing')})().catch(e=>{console.error(e);process.exitCode=1});

vm.runInContext("data.settings.viewMode='lite';page='dashboard';filter='all';normalizeLiteRoute()",ctx);assert.equal(ctx.page,'clients');assert(a.includes("else if(page==='clients')content=liteMode()?liteDashboard():"));assert(a.includes("return [h(t('clients'),'h1'),metrics,clientsList()]"));

assert(css.includes('body:not(.panel) header>nav>button{font-size:16px'));
