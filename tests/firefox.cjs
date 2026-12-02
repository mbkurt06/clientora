const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');const root=path.resolve(__dirname,'..');const m=JSON.parse(fs.readFileSync(path.join(root,'Firefox-Erweiterung/manifest.json')));
assert(m.permissions.includes('contextualIdentities')&&m.permissions.includes('cookies'));assert(!m.permissions.includes('sidePanel'));
for(const file of m.background.scripts)new vm.Script(fs.readFileSync(path.join(root,'Firefox-Erweiterung',file),'utf8'),{filename:file});
assert.equal(m.version,JSON.parse(fs.readFileSync(path.join(root,'manifest.json'))).version);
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
  const run=async({active=tab,client=c,permission=true,record=x}={})=>{
   const calls=[],errors=[],vault={key:true,revision:1,epoch:1,touch(){}};
   const chrome={scripting:{executeScript:async request=>{calls.push(request);return [{result:{user:true,password:true}}]}}};
   const context=vm.createContext({el:(_tag,opts)=>opts,t:k=>k,err:e=>errors.push(e.message),toast:()=>{},Vault:vault,current:()=>client,chrome,fillLoginFields:()=>{},fillPermissionFor:()=>async()=>permission,currentWorkspaceTab:async()=>active});
   const button=vm.runInContext(src.slice(begin,end)+'\nloginFillButton',context)(c,record,secret,tab,null);
   await button.onclick();return {calls,errors};
  };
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
