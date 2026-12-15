const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const manifest=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const manager=manifest('Firefox-Erweiterung/manifest.json'),panel=manifest('profile-panel/manifest.json');
assert.deepEqual(manager,manifest('firefox/manifest.json'));
assert.notEqual(manager.browser_specific_settings.gecko.id,panel.browser_specific_settings.gecko.id);
for(const [m,dir] of [[manager,'Firefox-Erweiterung'],[panel,'profile-panel']]){
 for(const permission of ['contextualIdentities','cookies','scripting','downloads'])assert(!m.permissions.includes(permission),dir+' requests '+permission);
 assert.equal(m.incognito,'not_allowed');assert(!m.host_permissions);assert(!m.optional_host_permissions);
 for(const script of m.background.scripts)new vm.Script(fs.readFileSync(dir+'/'+script,'utf8'),{filename:dir+'/'+script});
}
assert.equal(manager.name,'Clientora Manager');assert.equal(manager.action.default_title,manager.name);assert.equal(panel.name,'Clientora Panel');assert.equal(panel.sidebar_action.default_title,'Clientora');
assert(fs.existsSync('Firefox-Erweiterung/privacy.html'));
console.log('PASS: independent profile extensions, syntax, least privilege and privacy');

{
 const app=fs.readFileSync('app.js','utf8'),worker=fs.readFileSync('worker.js','utf8');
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

 console.log('PASS: cross-group assignment, duplicate preservation and atomic rollback');
}
