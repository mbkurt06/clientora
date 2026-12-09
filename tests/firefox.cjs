const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');const root=path.resolve(__dirname,'..');const m=JSON.parse(fs.readFileSync(path.join(root,'Firefox-Erweiterung/manifest.json')));
assert(m.permissions.includes('contextualIdentities')&&m.permissions.includes('cookies'));assert(!m.permissions.includes('sidePanel'));
for(const file of m.background.scripts)new vm.Script(fs.readFileSync(path.join(root,'Firefox-Erweiterung',file),'utf8'),{filename:file});
assert.equal(m.version,JSON.parse(fs.readFileSync(path.join(root,'firefox/manifest.json'))).version);
const source=fs.readFileSync(path.join(root,'firefox/firefox-workspace.js'),'utf8');
(async()=>{
 const a={id:'a',number:1,name:'A',sites:[{id:'one',url:'https://a.example/'}]},b={id:'b',number:2,name:'B',sites:[{id:'two',url:'https://a.example/'}]};let state={data:{clients:[a,b]}},tabs=[],windows=[],counter=0,created=0;
 const browser={storage:{local:{get:async k=>({[k]:state[k]}),set:async v=>Object.assign(state,v)}},contextualIdentities:{create:async()=>({cookieStoreId:'firefox-container-'+(++counter)}),get:async s=>({cookieStoreId:s})},tabs:{onCreated:{addListener(){}},query:async q=>tabs.filter(t=>(!q.cookieStoreId||t.cookieStoreId===q.cookieStoreId)&&(!q.windowId||t.windowId===q.windowId)&&(!q.active||t.active)),update:async(id,o)=>Object.assign(tabs.find(t=>t.id===id),o),create:async o=>{tabs.push({...o,id:tabs.length+1});return tabs.at(-1)}},windows:{create:async o=>{created++;const id=windows.length+1;windows.push({id});tabs.push({id:tabs.length+1,windowId:id,active:true,url:o.url,cookieStoreId:o.cookieStoreId});return{id}},get:async id=>({id,state:'normal'}),update:async()=>{},remove:async()=>{throw Error('unexpected window removal')}}};
 const f=new Function('browser','workspaceURLs',source+'\nreturn {ffOpenWorkspace,ffContext}')(browser,c=>c.sites.map(x=>x.url));
 const wa=await f.ffOpenWorkspace(a,{}),wb=await f.ffOpenWorkspace(b,{});assert.notEqual(wa,wb);assert.notEqual(tabs[0].cookieStoreId,tabs[1].cookieStoreId);
 await f.ffOpenWorkspace(a,{});assert.equal(created,2);assert.equal(await f.ffContext(wa),a.id);assert.equal(await f.ffContext(wb),b.id);
 tabs[0].active=false;tabs.push({id:99,windowId:wa,active:true,cookieStoreId:'firefox-default'});assert.equal(await f.ffContext(wa),null);console.log('Firefox container isolation routing, focus, and default-tab guard PASS');
})().catch(e=>{console.error(e);process.exitCode=1});

 // Regression: explicit credential fill may target a different HTTPS site,
 // but it must still be bound to the selected client, record and active tab.
(async()=>{
 for(const file of ['app.js','Firefox-Erweiterung/app.js']){
  const src=fs.readFileSync(path.join(root,file),'utf8');
  const begin=src.indexOf('function loginFillButton('),end=src.indexOf('function fillLoginFields(',begin);
  assert(begin>=0&&end>begin);
  const x={id:'login',cipher:'encrypted-record'},c={id:'client-a',credentials:[x]};
  const secret={origin:'https://saved.example',user:'demo-user',password:'demo-password'};
  const tab={id:12,origin:'https://other.example'};
  const run=async({active=tab,client=c,permission=true,record=x,consent=true}={})=>{
   const calls=[],errors=[],vault={key:true,revision:1,epoch:1,touch(){}};
   const chrome={scripting:{executeScript:async request=>{calls.push(request);return [{result:{user:true,password:true}}]}}};
   const context=vm.createContext({el:(_tag,opts)=>opts,t:k=>k,err:e=>errors.push(e.message),toast:()=>{},Vault:vault,current:()=>client,chrome,fillLoginFields:()=>{},fillPermissionFor:()=>async()=>permission,currentWorkspaceTab:async()=>active,confirm:()=>consent});
   const button=vm.runInContext(src.slice(begin,end)+'\nloginFillButton',context)(c,record,secret,tab);
   await button.onclick();return {calls,errors};
  };
  const cancelled=await run({consent:false});assert.equal(cancelled.calls.length,0);assert.equal(cancelled.errors.length,0);
  const allowed=await run();assert.equal(allowed.errors.length,0);assert.equal(allowed.calls.length,1);assert.equal(allowed.calls[0].target.tabId,tab.id);assert.equal(allowed.calls[0].args[0],tab.origin);assert.equal(allowed.calls[0].args[1],secret.user);assert.equal(allowed.calls[0].args[2],secret.password);
  for(const options of [{active:{id:13,origin:tab.origin}},{active:{id:tab.id,origin:'https://navigated.example'}},{client:{id:'client-b',credentials:[x]}},{permission:false},{record:{id:x.id,cipher:'stale'}}]){
   const rejected=await run(options);assert.equal(rejected.calls.length,0);assert.equal(rejected.errors.length,1);
  }
 }
 console.log('Chrome and Firefox: explicit cross-origin login fill, client, record, tab and permission guards PASS');
})().catch(e=>{console.error(e);process.exitCode=1});

for(const folder of ['', 'Firefox-Erweiterung']){
 const app=fs.readFileSync(path.join(root,folder,'app.js'),'utf8');
 const lang=fs.readFileSync(path.join(root,folder,'i18n.js'),'utf8');
 assert(!app.includes("b(t('fillForgetTrust')"));
 assert(app.includes("b(t('libraryAssignGroup'),()=>siteLibraryAssignForm(null,g.id,null,true)"));
 assert(app.includes("form(t('libraryAssignGroup'),[c?small(c.name):cf,gf,"));
 assert(lang.includes('libraryAssignGroup:["Assign customer websites","Kunden-Webseiten zuordnen","Müşteri web sitelerini ata"]'));
}
console.log('Chrome and Firefox: credential menu and website assignment labels PASS');

for(const folder of ['', 'Firefox-Erweiterung']){
 const lang=fs.readFileSync(path.join(root,folder,'i18n.js'),'utf8');
 const worker=fs.readFileSync(path.join(root,folder,'worker.js'),'utf8');
 assert(!/Bibliothek|kütüphane/i.test(lang));
 assert(lang.includes('In Webseiten-Gruppe speichern'));
 assert(worker.includes('Kunden-Webseiten hinzugefügt: '));
 assert(!worker.includes('Webseiten aus Bibliothek hinzugefügt: '));
}
console.log('Chrome and Firefox: website terminology PASS');

{
 const app=fs.readFileSync(path.join(root,'app.js'),'utf8'),worker=fs.readFileSync(path.join(root,'worker.js'),'utf8');

{
 const groups=[{id:'home',sites:[{id:'h1',title:'Home1',url:'https://one.example/'},{id:'h2',title:'Home2',url:'https://two.example/'}]},{id:'job',sites:[{id:'j1',title:'Job1',url:'https://three.example/'},{id:'j2',title:'Job2',url:'https://one.example/'}]},{id:'other',sites:[{id:'o1',title:'Other',url:'https://four.example/'}]}];
 const src=app.slice(app.indexOf('function websiteAssignmentDraft('),app.indexOf('function siteLibraryAssignForm('));
 const make=new Function(src+'\nreturn websiteAssignmentDraft')();
 const draft=make(groups,'home',null,true);
 assert.equal(draft.count(),2);draft.set('home','h2',false);draft.set('job','j1',true);draft.setGroup('other',true);draft.setGroup('other',false);
 assert(draft.has('home','h1'));assert(!draft.has('home','h2'));assert(draft.has('job','j1'));
 assert.deepEqual(draft.assignments(),[{gid:'home',siteIds:['h1']},{gid:'job',siteIds:['j1']}]);
 const workerSource=worker.slice(worker.indexOf('function siteLibraryOperation('),worker.indexOf('function collectClientWebsite('));
 let next=0;const operation=new Function('client','requiredText','libraryURL','cleanWorkspaceURL','id','log',workerSource+'\nreturn siteLibraryOperation')((s,id)=>s.clients.find(c=>c.id===id),s=>s,s=>s,s=>s,()=>String(++next),()=>{});
 const initial={siteGroups:groups,clients:[{id:'a',sites:[{id:'old',url:'https://one.example/',description:'keep',openOnStartup:false}]},{id:'b',sites:[]}]};
 const batch={type:'siteLibraryAssign',cid:'a',assignments:draft.assignments()};
 const result=operation(initial,batch);assert.deepEqual(result,{added:1,skipped:1});assert.equal(initial.clients[0].sites[0].description,'keep');assert.equal(initial.clients[0].sites[0].openOnStartup,false);assert.equal(initial.clients[0].sites[1].url,'https://three.example/');assert.equal(initial.clients[1].sites.length,0);
 const snapshot=JSON.stringify(initial);
 assert.throws(()=>operation(initial,{type:'siteLibraryAssign',cid:'a',assignments:[{gid:'other',siteIds:['o1']},{gid:'job',siteIds:['missing']}]}),/siteLibraryMissing/);
 assert.equal(JSON.stringify(initial),snapshot);
 assert.deepEqual(operation(initial,{type:'siteLibraryAssign',cid:'b',gid:'other',siteIds:['o1']}),{added:1,skipped:0});
 assert(app.includes("assignmentForm.clientoraDismiss="));assert(app.includes("assignmentForm.requestSubmit()"));assert(app.includes("if(outsideDown&&outside(e)&&dialog.open&&!busy())requestDialogDismiss()"));
 console.log('PASS: cross-group assignment draft, one atomic batch, duplicate preservation, invalid batch rollback and close guard');
}

}

(async()=>{
 for(const folder of ['', 'Firefox-Erweiterung']){
  const a=fs.readFileSync(path.join(root,folder,'app.js'),'utf8');
  const source=a.slice(a.indexOf('function credentialEmailChoices('),a.indexOf('function credentialTrustKey('));
  let owner={id:'a',emails:['first@example.invalid','second@example.invalid'],email:'first@example.invalid',credentials:[{id:'one',cipher:'encrypted',iv:'iv'}]},context='a',tab={origin:'https://example.invalid',title:'Example Login'},captured=null;
  const vault={key:true,revision:'rev',epoch:1},node={isConnected:true},dialog={open:true,querySelector:()=>node};
  const make=new Function('Vault','current','section','isPanel','api','wid','currentWorkspaceTab','dialog','URL',source+'\nreturn {credentialEmailChoices,newCredential,credentialFormGuard,shortCredentialTitle}');
  const testSource=source.slice(0,source.indexOf('function credentialForm(c,x,secret={}'));
  const api=async()=>context;
  const helper=new Function('Vault','current','section','isPanel','api','wid','currentWorkspaceTab','dialog','URL','credentialForm',testSource+'\nreturn {credentialEmailChoices,newCredential,credentialFormGuard,shortCredentialTitle}')(vault,()=>owner,'credentials',true,api,1,async()=>tab,dialog,URL,(_c,_x,v)=>{captured=v});
  assert.deepEqual(helper.credentialEmailChoices(owner),owner.emails);
  await helper.newCredential(owner);assert.deepEqual(captured,{user:'',origin:tab.origin,title:tab.title});
  owner={...owner,emails:['second@example.invalid'],email:'second@example.invalid'};await helper.newCredential(owner);assert.equal(captured.user,'second@example.invalid');
  const guard=helper.credentialFormGuard(owner,'rev',1,node),record=owner.credentials[0];await guard(record);
  context='b';await assert.rejects(()=>guard(record),/Workspace mismatch/);context='a';
  owner={...owner,credentials:[]};await assert.rejects(()=>guard(record),/credentialEditConflict/);
  node.isConnected=false;await assert.rejects(()=>guard(),/vaultChanged/);
  assert(a.includes("input.type='password'"));assert(a.includes("const value=await Vault.decrypt(selected,c.id);"));assert(a.includes("if(request!==version||picker.value!==token)return;"));assert(a.includes("const token='login:'+record.id"));assert.equal(helper.shortCredentialTitle({origin:'https://www.immobilienscout24.de',title:'ImmoScout24 – Mit über 6,5 Mio. Immobilien'}),'ImmobilienScout24');assert.equal(helper.shortCredentialTitle({origin:'https://example.invalid',title:'Example – A very long descriptive subtitle'}),'Example');assert.equal(helper.shortCredentialTitle({origin:'https://example.invalid',title:'A very long search engine optimization title with no delimiter'}),'example.invalid');assert(a.includes("title:typeof tab.title==='string'"));
 }
 console.log('PASS: active tab title, multiple emails, live customer and vault form guards in both browsers');
})().catch(e=>{console.error(e);process.exitCode=1});

(async()=>{
 for(const folder of ['', 'Firefox-Erweiterung']){
  const source=fs.readFileSync(path.join(root,folder,'app.js'),'utf8');
  const short=source.slice(source.indexOf('function shortCredentialTitle('),source.indexOf('async function newCredential('));
  const save=source.slice(source.indexOf('async function saveCurrentSite('),source.indexOf('const EDGE_ORIGINS='));
  let captured;
  const tab={id:1,title:'GMX – E-Mail, Cloud, Nachrichten & Freemail',url:'https://www.gmx.net/mail?secret=1#test'};
  const build=new Function('URL','isPanel','api','wid','chrome','form','field','t','siteStartupField','small','toast',short+save+'\nreturn saveCurrentSite');
  const formFn=build(URL,true,async()=> 'customer-1',1,{tabs:{query:async()=>[tab]}},(title,fields,submit)=>{captured={title,fields,submit}},(name,type,value)=>({name,type,value}),x=>x,()=>({startup:true}),x=>x,()=>{});
  await formFn({id:'customer-1'});
  assert.equal(captured.fields[0].value,'GMX');
  assert.equal(captured.fields[1].value,'https://www.gmx.net/mail');
  assert.equal(captured.fields[2].startup,true);
  tab.url='https://www.immobilienscout24.de/';tab.title='ImmoScout24 – Mit über 6,5 Mio. Immobilien';
  await formFn({id:'customer-1'});assert.equal(captured.fields[0].value,'ImmobilienScout24');
 }
 console.log('PASS: short website save title in both browsers, sanitized full URL and startup setting retained');
})().catch(e=>{console.error(e);process.exitCode=1});

assert.equal(m.browser_specific_settings.gecko.id,'clientora@clientora.local');assert.equal(m.browser_specific_settings.gecko.strict_min_version,'140.0');assert.equal(m.incognito,'not_allowed');assert(m.browser_specific_settings.gecko.data_collection_permissions.required.includes('authenticationInfo'));assert(!m.browser_specific_settings.gecko.data_collection_permissions.required.includes('none'));assert(!m.optional_host_permissions.includes('http://*/*'));assert(!m.permissions.includes('downloads'));assert(fs.existsSync(path.join(root,'Firefox-Erweiterung','privacy.html')));assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'firefox','updates.json'),'utf8')).addons[m.browser_specific_settings.gecko.id].updates,[]);console.log('PASS: signing manifest, no private browsing, local privacy notice and no unsigned updates');

assert.equal(m.name,'Clientora');assert.equal(m.action.default_title,'Clientora');assert(!/mozilla|firefox/i.test(m.name));console.log('PASS: AMO trademark-safe add-on name');
