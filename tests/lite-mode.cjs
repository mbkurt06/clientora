const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const a=fs.readFileSync('app.js','utf8'),w=fs.readFileSync('worker.js','utf8');
new vm.Script(a);new vm.Script(w);
const code=a.slice(a.indexOf('/* Lite view helpers'),a.indexOf('/* Shared customer heading'));
const ctx=vm.createContext({data:{settings:{viewMode:'lite'}},page:'calendar',section:'notes',filter:'overdue',path:[],t:x=>x});
vm.runInContext(code,ctx);
assert.equal(vm.runInContext('liteMode()',ctx),true);
assert.equal(vm.runInContext('litePages().join(",")',ctx),'clients,tasks,siteLibrary,settings');
assert.equal(vm.runInContext('liteSections().join(",")',ctx),'customerInfo,files,tasks,notes,sites,credentials');
vm.runInContext('normalizeLiteRoute()',ctx);assert.equal(ctx.page,'clients');assert.equal(ctx.section,'notes');assert.equal(ctx.filter,'all');
vm.runInContext("page='documentStatus';section='documents';filter='review';normalizeLiteRoute()",ctx);assert.equal(ctx.page,'documentStatus');assert.equal(ctx.section,'files');assert.equal(ctx.filter,'all');assert.equal(ctx.path.join(','),'Dokumente');assert.equal(vm.runInContext("customerSectionLabel('documents')",ctx),'liteDocuments');
vm.runInContext("path=[];normalizeLiteRoute()",ctx);assert.equal(ctx.path.length,0,'File manager root remains reachable');
assert(a.includes("return div('lite-documents-layout',details,fileView(c))"));assert(a.includes("!liteDocumentClosed.has(c.id)?{open:''}"));assert(a.includes("section==='files'?liteDocumentsView(c)"));assert(a.includes('function liteDashboard()'));assert(!a.includes('function dashboard(){'));
vm.runInContext("data.settings.viewMode='full';page='calendar';section='notes';normalizeLiteRoute()",ctx);assert.equal(ctx.page,'clients');assert.equal(ctx.section,'notes');
assert(w.includes("settings:{viewMode:'lite'"));assert(w.includes("!['lite','full'].includes(q.patch.viewMode)"));assert(!w.includes("id:'template-page'"));
assert(a.includes('else content=liteSettings()'));assert(!a.includes('function viewModeCard('));assert(!a.includes('function templatePicker('));
for(const p of ['app.js','worker.js','i18n.js','style.css'])assert.equal(fs.readFileSync(p,'utf8'),fs.readFileSync('Firefox-Erweiterung/'+p,'utf8'));
console.log('PASS: Lite navigation, legacy routes forced into Lite, shared Firefox files');

assert.equal(vm.runInContext("data.settings.viewMode='lite';customerSectionLabel('customerInfo')",ctx),'customerInfo');
assert(a.includes('return [liteBasicInfo(c),'));assert(a.includes("await api('edit',{cid:c.id,patch})"));assert(a.includes("mutate('fieldAdd',{cid:c.id,item,defaultField:def})"));assert(a.includes("await api('fieldValues',{cid:c.id,values:submitted})"));

assert(a.includes("field('status','text','missing',statuses)"));assert(a.includes("status:statuses.includes(v.status)?v.status:'missing'"));

// Shared fixed sidebar in both view modes; Firefox uses its native title only.
assert(a.includes('renderPanelShell(globalThis.CLIENTORA_FIREFOX?null:head,content[0],content.slice(1)'));assert(a.includes("scroll.scrollTop=top"));assert(a.includes("panelScrollKey===key"));assert(!a.includes("k==='sites'&&isPanel&&!c.archived?b(t('saveCurrentSite')"));assert(a.includes("'primary panel-save-site'"));
const css=fs.readFileSync('style.css','utf8');assert(css.includes('.panel #app.panel-shell>.panel-scroll'));assert(css.includes('overflow:auto;overscroll-behavior:contain'));assert.equal(JSON.parse(fs.readFileSync('firefox/manifest.json','utf8')).sidebar_action.default_title,'◈ Clientora');

assert.equal(JSON.parse(fs.readFileSync('firefox/manifest.json','utf8')).sidebar_action.open_at_install,false);assert(w.includes('async function panelCustomerTab(tab)'));assert(w.includes('if(!tab||tab.incognito)return false'));assert(w.includes('await chrome.sidePanel.setOptions({enabled:false})'));assert(a.includes('async function openManagementFromPanel(c)'));assert(a.includes('if(!isPanel&&!existing.length'));

assert(a.includes("if(globalThis.CLIENTORA_FIREFOX&&!isPanel)document.addEventListener('click'"));
(async()=>{const src=w.slice(w.indexOf('async function panelCustomerTab('),w.indexOf('async function syncPanelTab('));const ff={CLIENTORA_FIREFOX:true};const data={clients:[{id:'one',archived:false},{id:'two',archived:true}]};const fn=new Function('globalThis','urlOK','ffBindings','chrome','maps',src+'\nreturn panelCustomerTab')(ff,u=>/^https?:/.test(u),async()=>({one:'firefox-container-1',two:'firefox-container-2'}),{storage:{local:{get:async()=>({data})}}},async()=>({1:'one'}));assert.equal(await fn({url:'moz-extension://abc/index.html',cookieStoreId:'firefox-container-1'}),false);assert.equal(await fn({url:'https://example.com',cookieStoreId:'firefox-default'}),false);assert.equal(await fn({url:'https://example.com',cookieStoreId:'firefox-container-2'}),false);assert.equal(await fn({url:'https://example.com',cookieStoreId:'firefox-container-1'}),true);assert.equal(await fn({url:'https://example.com',cookieStoreId:'firefox-container-1',incognito:true}),false);for(const url of ['about:newtab','about:blank']){assert.equal(await fn({url,cookieStoreId:'firefox-container-1'}),true);assert.equal(await fn({url,cookieStoreId:'firefox-default'}),false);assert.equal(await fn({url,cookieStoreId:'firefox-container-2'}),false)}assert.equal(await fn({url:'about:newtab',pendingUrl:'moz-extension://abc/index.html',cookieStoreId:'firefox-container-1'}),false);console.log('PASS: sidebar scope rejects management, normal and archived tabs')})().catch(e=>{console.error(e);process.exitCode=1});

// Firefox must request native sidebar opening before any asynchronous work.
(async()=>{const src=w.slice(w.indexOf('function firefoxPanelGesture('),w.indexOf('chrome.action.onClicked.addListener(tab=>panelAction'));const calls=[];const browser={sidebarAction:{open:()=>{calls.push('sidebar');return Promise.resolve()},close:()=>{calls.push('close');return Promise.resolve()}}};const fn=new Function('globalThis','urlOK','browser','openDashboard','panelCustomerTab','console',src+'\nreturn panelAction')({CLIENTORA_FIREFOX:true},u=>/^https?:/.test(u),browser,()=>{calls.push('dashboard');return Promise.resolve()},()=>{throw Error('Must not await lookup before Firefox gesture')},console);const tab={url:'https://example.com',cookieStoreId:'firefox-container-1'};const opening=fn(tab);assert.deepEqual(calls,['sidebar']);await opening;for(const url of ['about:newtab','about:blank']){calls.length=0;const blank=fn({...tab,url});assert.deepEqual(calls,['sidebar']);await blank}calls.length=0;await fn({url:'about:newtab',cookieStoreId:'firefox-default'});assert.deepEqual(calls,['close','dashboard']);calls.length=0;await fn({url:'moz-extension://abc/index.html',cookieStoreId:'firefox-container-1'});assert.deepEqual(calls,['close','dashboard']);calls.length=0;await fn({url:'https://example.com',cookieStoreId:'firefox-default'});assert.deepEqual(calls,['close','dashboard']);calls.length=0;browser.sidebarAction.open=()=>{calls.push('sidebar');return Promise.reject(Error('gesture unavailable'))};await fn(tab);assert.deepEqual(calls,['sidebar'],'No dashboard fallback from a customer web tab');console.log('PASS: Firefox toolbar gesture opens sidebar directly; management retains dashboard routing')})().catch(e=>{console.error(e);process.exitCode=1});

vm.runInContext("data.settings.viewMode='lite';page='dashboard';filter='all';normalizeLiteRoute()",ctx);assert.equal(ctx.page,'clients');assert(a.includes("else if(page==='clients')content=liteDashboard()"));assert(a.includes("return [h(t('clients'),'h1'),metrics,clientsList()]"));

assert(css.includes('body:not(.panel) header>nav>button{font-size:16px'));

const compactVault=a.slice(a.indexOf('function credentialCard('),a.indexOf('function normalizeCredentialInput('));assert(compactVault.includes("div('credential-entry credential-list-item'"));assert(compactVault.includes("div('credential-footer',historyBox,isPanel?loginFillButton"));assert(!compactVault.includes("small(t('user'))"));assert(!compactVault.includes("small(t('password'))"));assert(compactVault.includes("const masked='••••••••••••'"));assert(compactVault.includes("()=>copy(secret.password)"));assert(compactVault.includes("()=>copy(secret.user)"));assert(compactVault.includes("credentialIconButton('edit'"));assert(css.includes('.credential-vault .credential-list-item{border:0;border-top:'));assert(css.includes('.credential-footer>.credential-history[open]{flex-basis:100%}'));

assert(!a.includes('vaultSettingsCard'));assert(!a.includes("t('vaultLocalOn')"));assert(!a.includes("t('vaultMasterOn')"));assert(!a.includes("field('master','password')"));assert(!a.includes('Vault.unlock('));assert(a.includes("mode:'local',oldPassword:v.legacyPassword"));assert(w.includes("if(q.mode!=='local')throw Error('Invalid vault mode')"));assert(a.includes("field('backupPassword','password')"));assert(a.includes("small(t('vaultLegacyNotice'))"));

assert(w.includes("s.settings.viewMode='lite';s.settings.detail='sameTab'"));assert(a.includes("const open=()=>detail(c.id)"));const liteSettingsSource=a.slice(a.indexOf('function liteSettings('),a.indexOf('async function importBackup('));for(const unwanted of ['viewModeCard','edgePanelSetting','pairCompanionDialog','defaultFieldsCard','profileAutofillCard','downloads','firefoxAutofillCard','sitePermissionCard'])assert(!liteSettingsSource.includes(unwanted));assert(liteSettingsSource.includes('requiredPermissionsCard(true)'));assert(a.includes("permissions:['privacy'],origins:['https://*/*']"));const backupSource=fs.readFileSync('files.js','utf8');assert(backupSource.includes("format:'clientora-plain'"));assert(backupSource.includes("autoBackupEnabled===false"));assert(a.includes("blob.version===1&&blob.salt"));assert(a.includes("blob.version===2&&blob.format==='clientora-plain'"));

assert(!a.includes('clientFormData(c):'));assert(!a.includes('...customerInfoView(c),clientFormData(c)'));assert(!a.includes("['general','formData','customerInfo','tasks'"));

const fileUI=a.slice(a.indexOf('function fileView('),a.indexOf('async function uploadFiles('));assert(fileUI.includes("folderState==='ready'?null:"));assert(fileUI.includes("t('searchFiles')"));assert(fileUI.includes("()=>importLocalFiles(c)"));assert(fileUI.includes("()=>createDocumentForm(c)"));assert(fileUI.includes("await uploadFiles(c,[...e.dataTransfer.files])"));assert(fileUI.includes("fileActions(c,handle,entry)"));assert(css.includes('.panel .lite-documents-layout{grid-template-columns:minmax(0,1fr)'));assert(a.includes("t('shortDocument_'+s)"));assert(a.includes("t('plainBackupShortWarning')"));assert(a.includes("t('requiredPermissionsShort')"));

const customerMetrics=a.slice(a.indexOf('function customerHeaderMetrics('),a.indexOf('function customerPageHeader('));assert(customerMetrics.includes("['tasks'].map"));assert(!a.includes("checkboxSetting('panel')"));assert(!a.includes("field('panel','text'"));assert(!a.includes('c.panel??data.settings.panel'));assert(w.includes("s.settings.panel=true"));assert(w.includes("viewMode:'lite',detail:'sameTab',panel:true,notificationsEnabled:false,backgroundNotifications:false"));assert(a.includes("kinds.slice(1).filter(k=>k!=='documents'&&k!=='sites')"));

const dashboardUI=a.slice(a.indexOf('function liteDashboard('),a.indexOf('/* Lite view helpers'));assert(!dashboardUI.includes("'overdue'"));assert(dashboardUI.includes('const cs=active()'));const getActive=new Function('data',a.slice(a.indexOf('const active='),a.indexOf(';const openItems='))+';return active()');assert.equal(getActive({clients:[{id:1,archived:false},{id:2,archived:true},{id:3,status:'done'}]}).length,2);assert(css.includes('.lite-documents-layout{display:grid;grid-template-columns:minmax(0,1fr)'));assert(a.includes("div('document-status-grid',...items"));assert(css.includes('.document-status-grid{display:grid;grid-template-columns:repeat(2'));assert(a.includes("div('document-navigation-tools'"));

assert(liteSettingsSource.includes("div('card settings-list'"));assert(liteSettingsSource.includes("class:'settings-switch'"));assert(liteSettingsSource.includes("class:'settings-trash'"));assert(liteSettingsSource.includes("b(t('settingsChooseFile'),importBackup)"));assert(w.includes('s.settings.notificationsEnabled=false;s.settings.backgroundNotifications=false'));assert(w.includes('s.notificationShutdownPending=true'));assert(css.includes('.settings-list-row{display:grid'));

const customerListSource=a.slice(a.indexOf('function clientsList('),a.indexOf('function allItems('));assert(customerListSource.includes("class:'compact-client-name'"));assert(!customerListSource.includes("pill(c.archived"));assert(!customerListSource.includes("padStart(6"));assert(!dashboardUI.includes('defaultFieldsCard'));assert(a.includes("mutate('fieldDefault',{cid:c.id,fieldId:x.id})"));assert(a.includes("defaultField:def"));const libraryUI=a.slice(a.indexOf('function siteLibraryView('),a.indexOf('function siteLibraryAssignForm('));assert(libraryUI.includes("libraryGroupExpansion.set(g.id,open)"));assert(libraryUI.includes("siteLibraryAssignForm(null,g.id,null,true)"));assert(libraryUI.includes("siteLibraryAssignForm(null,g.id,x.id)"));assert(libraryUI.includes("siteGroupDelete"));assert(libraryUI.includes("siteLibraryRemove"));assert(css.includes('.library-group-content[hidden]{display:none}'));

const filterSource=a.slice(a.indexOf('function customerFilterMatch('),a.indexOf('function customerListFilters('));const matches=new Function(filterSource+'\nreturn customerFilterMatch')();assert(matches({status:'done'},'all'));assert(!matches({archived:true},'all'));assert(matches({archived:true},'allClients'));assert(matches({archived:true},'archive'));assert(!matches({archived:true,favorite:true},'favorite'));assert(matches({favorite:true},'favorite'));assert(customerListSource.includes('customerListFilters()'));assert(customerListSource.includes("if(!e.target.closest('button'))open()"));assert(customerListSource.includes("customerWorkspaceButton(c)"));assert(a.includes("Promise.resolve(workspace(c)).catch(err)"));assert(!customerListSource.includes("b(t('open'),"));assert(css.includes('.customer-filter-tab.active'));console.log('PASS: customer filters and separate management/workspace actions');

const panelHeading=a.slice(a.indexOf('function panelDetail('),a.indexOf('async function currentWorkspaceTab('));assert(!panelHeading.includes('panel-open-customer'));assert(!panelHeading.includes("pill(c.archived?'archive':c.status)"));assert(panelHeading.includes("()=>openManagementFromPanel(c).catch(err)"));

assert(!panelHeading.includes("String(c.number).padStart"));

assert(a.includes("if(isPanel)section='credentials';"));assert(a.includes("cid=next;section='credentials';filter='all'"));assert(a.includes('if(isPanel)return [liteBasicInfo(c),panelCustomFields(c)]'));assert(a.includes("(c.fields||[]).filter(x=>String(x.value??'').trim()!=='' )".replace("!=='' )","!=='')")));assert(!a.includes("b(t('liteMoreSettings')"));assert(a.includes("b(t('edit'),()=>editClient(c))"));

assert(!panelHeading.includes('panelMenu(actions)'));assert(panelHeading.includes('panel-customer-name'));assert(!w.includes('function seedDemo('));assert(!w.includes('function reduceDemoOpenTasks('));assert(a.includes("mutate('resetCustomerData',{confirmed:true})"));

const contactSource=w.slice(w.indexOf('function splitClientName('),w.indexOf('function normalizeClient(c)'));const {normalizeClientContacts,applyClientContactPatch}=new Function(contactSource+'\nreturn {normalizeClientContacts,applyClientContactPatch}')();const contact={name:'Anna Maria Weber',email:'one@example.invalid',phone:'123',folder:'original'};normalizeClientContacts(contact);assert.equal(contact.firstName,'Anna Maria');assert.equal(contact.lastName,'Weber');assert.deepEqual(contact.emails,['one@example.invalid']);applyClientContactPatch(contact,{emails:['one@example.invalid','two@example.invalid'],phones:['123','456'],lastName:'Schmidt'});assert.equal(contact.name,'Anna Maria Schmidt');assert.equal(contact.email,'one@example.invalid');assert.deepEqual(contact.phones,['123','456']);assert.equal(contact.folder,'original');applyClientContactPatch(contact,{email:'new@example.invalid'});assert.deepEqual(contact.emails,['new@example.invalid','two@example.invalid']);applyClientContactPatch(contact,{emails:['two@example.invalid']});assert.equal(contact.email,'two@example.invalid');assert.throws(()=>applyClientContactPatch(contact,{firstName:'',lastName:''}),/Name required/);assert(a.includes("function customerCopyButton("));assert(a.includes("contactFormFields('email','email'"));assert(a.includes("['firstName','firstName','text']"));assert(a.includes("['phones','phone','tel']"));assert(a.includes('customer-custom-copy-row'));assert(a.includes("await navigator.clipboard.writeText(value)"));

const taskRouteSource=a.slice(a.indexOf('function taskRouteHash('),a.indexOf('function openCustomerTask('));const {taskRouteHash,parseTaskRoute}=new Function(taskRouteSource+'\nreturn {taskRouteHash,parseTaskRoute}')();assert.deepEqual(parseTaskRoute(taskRouteHash('customer:1','task:2')),{cid:'customer:1',taskId:'task:2'});assert.equal(parseTaskRoute('#customer-id'),null);assert.equal(parseTaskRoute('#task:%xx:task'),null);assert(a.includes("section='tasks';filter='all';path=[];return taskFocus.cid"));assert(a.includes("global&&k==='tasks'?el('button'"));assert(a.includes("taskFocus?.cid===c.id&&taskFocus.taskId===x.id"));assert(a.includes("node.scrollIntoView({block:'center',behavior:'auto'})"));assert(css.includes('.task-focused-row'));

const groupTaskSource=a.slice(a.indexOf('function groupLiteTasks('),a.indexOf('function liteTaskList('));const groupTasks=new Function(groupTaskSource+'\nreturn groupLiteTasks')();const grouped=groupTasks([{x:{id:'undated',status:'todo'}},{x:{id:'later',status:'progress',due:200}},{x:{id:'early',status:'waiting',due:100}},{x:{id:'doneOld',status:'done',completed:50}},{x:{id:'doneNew',status:'done',completed:300}}]);assert.deepEqual(grouped.open.map(({x})=>x.id),['early','later','undated']);assert.deepEqual(grouped.completed.map(({x})=>x.id),['doneNew','doneOld']);assert(a.includes("if(k==='tasks')return liteTaskList(c)"));assert(a.includes("if(k==='tasks')return liteTaskList(null)"));assert(a.includes("content.hidden=!expanded"));assert(a.includes("completed.some(({x})=>x.id===taskFocus.taskId)"));assert(a.includes("completedTaskGroups.add(key)"));assert(css.includes('.completed-task-content[hidden]{display:none}'));

const dismissSource=a.slice(a.indexOf('function clearTaskHighlight('),a.indexOf('function revealFocusedTask('));const fakeRow={highlighted:true,blurred:false,tabIndexRemoved:false,classList:{remove(k){assert.equal(k,'task-focused-row');fakeRow.highlighted=false}},blur(){this.blurred=true},removeAttribute(k){assert.equal(k,'tabindex');this.tabIndexRemoved=true}};const fakeApp={querySelectorAll(k){assert.equal(k,'.task-focused-row');return [fakeRow]}};const listeners={};const fakeDoc={activeElement:fakeRow,addEventListener(k,fn){listeners[k]=fn}};const dismissal=new Function('app','document','isPanel',"let taskFocus={cid:'c',taskId:'t'},taskFocusPending=true;"+dismissSource+";return {installTaskHighlightDismiss,getState:()=>[taskFocus,taskFocusPending]}")(fakeApp,fakeDoc,false);dismissal.installTaskHighlightDismiss();listeners.click();assert.deepEqual(dismissal.getState(),[null,false]);assert(!fakeRow.highlighted&&fakeRow.blurred&&fakeRow.tabIndexRemoved);assert(a.includes('installDialogDismiss();installTaskHighlightDismiss();'));

const sessionSource=a.slice(a.indexOf('function customerWorkspaceButton('),a.indexOf('function clientsList('));const sessionCalls=[];const sessionButton=new Function('el','t','workspace','workspaceListIcon','err',sessionSource+'\nreturn customerWorkspaceButton')((tag,props,...children)=>({tag,props,children}),x=>x,c=>sessionCalls.push(c.id),()=>({icon:'browser'}),e=>{throw e});const sessionNode=sessionButton({id:'demo',name:'Demo'});assert.equal(sessionNode.props.class,'customer-workspace-button');assert.equal(sessionNode.props.title,'openSession');assert.equal(sessionNode.children[1].children[0],'openSession');assert(!sessionSource.includes('CLIENTORA_FIREFOX'));sessionNode.props.onclick();assert.deepEqual(sessionCalls,['demo']);assert(a.includes("!c.archived?customerWorkspaceButton(c):null"));assert(a.includes("c.archived?b(t('reactivateClient'),()=>changeArchive(c,false)):customerWorkspaceButton(c)"));

// Compact sidebar metrics remain within the fixed header and outside panel-scroll.
{
 const source=a.slice(a.indexOf('function panelDetail(c){'),a.indexOf('async function currentWorkspaceTab(c){'));
 const node=(tag,props,...children)=>({tag,props,children:children.filter(x=>x!=null)});
 const el=node,div=(cls,...children)=>node('div',{class:cls},...children),b=(label,fn,cls)=>node('button',{class:cls},label);
 const calls=[],metrics=node('div',{class:'customer-header-metrics'}),body=node('div',{class:'page-content'});
 const detail=new Function('el','div','b','t','liteSections','customerSectionLabel','clientColorHex','customerHeaderMetrics','liteCustomerContent','section',source+'\nreturn panelDetail')(el,div,b,x=>x,()=>['customerInfo','files','tasks','notes','sites','credentials'],x=>x,()=> '#37adff',(c,compact)=>{calls.push([c.id,compact]);return metrics},()=>body,'files');
 const c={id:'a',name:'Example',archived:false},result=detail(c);
 assert.equal(result[0].props.class,'panel-client-heading');
 assert(result[0].children.includes(metrics));
 assert(!result.slice(1).includes(metrics));
 assert.equal(result.at(-1),body);
 assert.deepEqual(calls,[['a',true]]);
 const archived=detail({...c,archived:true});assert(archived[0].children.includes(metrics));assert.equal(archived[1].props.class,'archive-notice');
 assert(css.includes('.panel .customer-header-metrics.unified-overview-metrics{grid-template-columns:repeat(3,minmax(0,1fr))'));
 assert(!css.includes('.panel .customer-header-metrics>.metric:first-child:nth-last-child(3){grid-column:1/-1}'));
 assert(css.includes('.panel .panel-fixed .customer-header-metrics>.metric{display:flex;'));
 console.log('PASS: three slim sidebar metrics in fixed header, compact labels and scrolling content separation');
}

{
 const code=w.slice(w.indexOf('function resetCustomerData('),w.indexOf('function nextDate('));
 const reset=new Function('collectClientWebsite','standardFields','appendField',code+'\nreturn resetCustomerData')((s,site)=>{if(!s.siteGroups[0].sites.some(x=>x.url===site.url))s.siteGroups[0].sites.push({url:site.url})},[['standard','text']],(list,f)=>list.push(f));
 const s={clients:[{id:'demo',demo:true,sites:[{url:'https://demo.example/'}],credentials:[{cipher:'secret'}]},{id:'real',archived:true,sites:[{url:'https://real.example/'}]}],trash:[{kind:'client',item:{sites:[{url:'https://old.example/'}]}}],history:[{cid:'demo'}],templates:[{}],activityTypes:[{}],defaultFields:[{label:'custom'}],siteGroups:[{id:'g',name:'Existing',sites:[{url:'https://existing.example/'}]}],next:9,settings:{lang:'de'},vault:{key:'keep'}};
 const originalSettings=s.settings,originalVault=s.vault;
 assert.deepEqual(reset(s),{removed:2});
 assert.deepEqual(s.clients,[]);assert.deepEqual(s.history,[]);assert.deepEqual(s.trash,[]);assert.deepEqual(s.templates,[]);assert.deepEqual(s.defaultFields,[{label:'standard',type:'text'}]);
 assert.deepEqual(s.siteGroups[0].sites.map(x=>x.url),['https://existing.example/','https://demo.example/','https://real.example/','https://old.example/']);assert.equal(s.next,9);assert.equal(s.settings,originalSettings);assert.equal(s.vault,originalVault);assert(s.demoInitialized);
 assert(!backupSource.includes('this.demoFiles(c,h)'));assert(!backupSource.includes('function demoPDF('));
 console.log('PASS: explicit customer reset preserves websites, settings, vault configuration and folder numbering; no automatic demo generation');
}

(async()=>{
 const source=w.slice(w.indexOf('async function addTestCustomers('),w.indexOf('function resetCustomerData('));
 let seq=0;const Vault={modeOf:()=> 'local',openKey:async()=>({}),encryptWith:async(_key,_value,cid)=>({cipher:'mock-'+cid,iv:'test'})};
 const add=new Function('Vault','id','clean','chooseClientColor','CLIENT_COLORS','normalizeClient','appendField','log',source+'\nreturn addTestCustomers')(Vault,()=>String(++seq),s=>s.replace(/[^a-z]/gi,'_'),()=> 'blue',{blue:'#37adff'},c=>{c.fields=[]},()=>{},()=>{});
 const real={id:'real',name:'Michael Weber',sites:[]},s={clients:[real],trash:[],next:2,vault:{mode:'local'},siteGroups:[{id:'g',sites:[]}],defaultFields:[]};
 const before=JSON.stringify(real),groups=JSON.stringify(s.siteGroups);
 assert.deepEqual(await add(s),{added:5,credentials:10});
 assert.equal(s.clients.length,6);assert.equal(JSON.stringify(real),before);assert.equal(JSON.stringify(s.siteGroups),groups);assert.equal(s.next,7);
 assert(s.clients.slice(1).every(c=>c.demo&&c.emails.length===2&&c.tasks.length===3&&c.documents.length>=3&&c.sites.length===5&&c.credentials.length===2));
 assert.deepEqual(await add(s),{added:0,credentials:0});assert.equal(s.next,7);
 assert(!JSON.stringify(s).includes('DEMO-ONLY-'));
 assert(a.includes("mutate('addTestCustomers',{})"));
 console.log('PASS: opt-in test customers, no duplicates, existing data and website groups unchanged');
})().catch(e=>{console.error(e);process.exitCode=1});

{
 const source=a.slice(a.indexOf('function detail(id){'),a.indexOf('\n',a.indexOf('function detail(id){')));
 const events=[],state=new Function('history','render','isPanel',"let taskFocus=null,taskFocusPending=false,cid=null,section='general',path=[],filter='all';"+source+";return {detail,state:()=>({cid,section,filter,path})}")({replaceState:(_a,_b,url)=>events.push(url)},()=>events.push('render'),false);
 state.detail('customer-1');
 assert.deepEqual(state.state(),{cid:'customer-1',section:'customerInfo',filter:'all',path:[]});
 assert.deepEqual(events,['#customer-1','render']);
 assert(!source.includes('chrome.tabs.create'));
 const list=a.slice(a.indexOf('function clientsList('),a.indexOf('function allItems('));
 assert(list.includes('const open=()=>detail(c.id);'));
 assert(list.includes('onclick:open'));
 assert(list.includes("if(!e.target.closest('button'))open()"));
 assert(list.includes('customerWorkspaceButton(c)'));
 assert(w.includes("settings.detail!=='sameTab'"));
 console.log('PASS: customer list opens details in same tab; separate session button preserved');
}

(async()=>{
 const src=a.slice(a.indexOf('async function ensureNoteCustomer('),a.indexOf('function liteTaskList('));
 let owner={id:'a',notes:[{id:'old',title:'Previous note',description:'First line\nSecond line',created:1}]},context='a',submitted,mutations=[];
 const node=(tag,props,...children)=>({tag,props,children:children.filter(v=>v!=null)});
 const div=(cls,...children)=>node('div',{class:cls},...children),b=(label,fn)=>node('button',{onclick:fn},label);
 const helper=new Function('current','isPanel','api','wid','form','field','t','mutate','div','el','small','stamp','row','h','sp','b','panelMenu','confirm',src+'\nreturn {ensureNoteCustomer,customerNoteForm,customerNotesView}')(()=>owner,true,async()=>context,1,(_title,fields,submit)=>{submitted={fields,submit}},(key,type,value)=>({key,type,value}),x=>x,async(type,payload)=>mutations.push([type,payload]),div,node,x=>node('small',{},x),x=>String(x),(...x)=>div('row',...x),x=>node('h2',{},x),()=>null,b,actions=>node('menu',{},...actions),()=>true);
 const original=JSON.stringify(owner.notes);
 const view=helper.customerNotesView(owner);
 assert.equal(JSON.stringify(owner.notes),original);
 const noteRow=view.children[1],menu=noteRow.children[1];
 assert.equal(noteRow.children[0].children[2].children[0],'First line\nSecond line');
 helper.customerNoteForm(owner);
 await submitted.submit({title:'',noteText:'New note'});
 assert.equal(mutations[0][0],'add');assert.equal(mutations[0][1].cid,'a');assert.equal(mutations[0][1].kind,'notes');assert.equal(mutations[0][1].item.description,'New note');
 await menu.children[0].props.onclick();assert.equal(submitted.fields[1].value,'First line\nSecond line');
 await submitted.submit({title:'Edited',noteText:'Text'});
 assert.equal(mutations[1][0],'update');assert.equal(mutations[1][1].itemId,'old');
 context='b';await assert.rejects(()=>submitted.submit({title:'Wrong customer',noteText:''}),/Workspace mismatch/);assert.equal(mutations.length,2);
 context='a';await menu.children[1].props.onclick();assert.equal(mutations[2][0],'remove');assert.equal(mutations[2][1].itemId,'old');
 await assert.rejects(()=>submitted.submit({title:'',noteText:' '}),/noteEmpty/);
 assert.equal(helper.customerNotesView({...owner,archived:true}).children[1].children.length,1);
 assert(a.includes("section==='notes'?customerNotesView(c)"));assert(w.includes("const allowed=['tasks','notes'"));assert(css.includes('white-space:pre-wrap'));
 console.log('PASS: existing customer notes, add/edit/delete, multiline content, workspace guard and archived read-only view');
})().catch(e=>{console.error(e);process.exitCode=1});
