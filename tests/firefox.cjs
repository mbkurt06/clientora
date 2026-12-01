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
