const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),w=fs.readFileSync(path.join(root,'worker.js'),'utf8'),a=fs.readFileSync(path.join(root,'app.js'),'utf8');
const code=w.slice(w.indexOf('function moveClientSite('),w.indexOf('async function openWorkspace('));
const {moveClientSite,reorderClientSite,workspaceURLs}=new Function(code+'\nreturn {moveClientSite,reorderClientSite,workspaceURLs}')();
const c={id:'a',sites:[{id:'one',url:'https://a.example/'},{id:'two',url:'https://b.example/',openOnStartup:false},{id:'three',url:'https://c.example/',openOnStartup:true}]};
const other={id:'b',sites:[{id:'other',url:'https://d.example/'}]};
const original=c.sites.slice();
assert.equal(moveClientSite(c,'three',-1),true);assert.equal(c.sites.map(x=>x.id).join(','),'one,three,two');
assert.equal(moveClientSite(c,'three',-1),true);assert.equal(workspaceURLs(c,true).join(','),'https://c.example/,https://a.example/');
assert.equal(moveClientSite(c,'three',-1),false);assert.equal(moveClientSite(c,'two',1),false);
assert.equal(moveClientSite(c,'three',1),true);assert.equal(c.sites.map(x=>x.id).join(','),'one,three,two');assert.equal(c.sites[2],original[1]);assert.equal(c.sites[2].openOnStartup,false);
assert.throws(()=>moveClientSite(c,'other',-1),/Item not found/);assert.throws(()=>moveClientSite(c,'one',0),/Invalid item/);assert.throws(()=>moveClientSite({...c,archived:true},'one',1),/Workspace mismatch/);
assert.equal(other.sites[0].id,'other');assert(a.includes("if(k==='sites')return compactSitesView(c)"));assert(a.includes("targetId:x.id,after:placeAfter"));assert(a.includes("handle.addEventListener('dragstart'"));assert(a.includes("handle.addEventListener('keydown'"));assert(a.includes("mutate('siteMove'"));assert(w.includes("case 'siteMove':"));assert(w.includes("await ffContext(q.windowId)"));
console.log('PASS: site order, boundaries, startup sequence, preserved preferences and customer isolation');

// Both add paths must append without reordering or resetting saved preferences.
const addCode=w.slice(w.indexOf("case 'add':case 'update':case 'remove':"),w.indexOf("case 'add':case 'update':case 'remove':")+w.slice(w.indexOf("case 'add':case 'update':case 'remove':")).indexOf('\n'));
const add=new Function('c','q','s','allowed','id','cleanWorkspaceURL','collectClientWebsite','log','let result;switch(q.type){'+addCode+'}return result');
const newSite={title:'New site',url:'https://new.example/'};
add(c,{type:'add',kind:'sites',item:newSite},{},['sites'],()=> 'four',x=>x,()=>{},()=>{});
assert.equal(c.sites.map(x=>x.id).join(','),'one,three,two,four');
assert.equal(c.sites[3].openOnStartup,true);
add(c,{type:'add',kind:'sites',item:newSite},{},['sites'],()=> 'duplicate',x=>x,()=>{},()=>{});
assert.equal(c.sites.length,4);
const notes={id:'a',notes:[{id:'old'}]};
add(notes,{type:'add',kind:'notes',item:{title:'New note'}},{},['notes'],()=> 'new',x=>x,()=>{},()=>{});
assert.equal(notes.notes[0].id,'new');
assert(w.includes('c.sites.push(item);const libraryAdded'));
assert(!w.includes('c.sites.unshift(item)'));
console.log('PASS: new sites append, duplicates preserve order, other collections unchanged');

const drag={id:'a',sites:original.slice()};assert.equal(reorderClientSite(drag,'one','three',true),true);assert.equal(drag.sites.map(x=>x.id).join(','),'two,three,one');assert.equal(reorderClientSite(drag,'one','two',false),true);assert.deepEqual(drag.sites,original);assert.equal(reorderClientSite(drag,'one','two',false),false);assert.equal(reorderClientSite(drag,'one','one',true),false);assert.throws(()=>reorderClientSite(drag,'other','two'),/Item not found/);assert.throws(()=>reorderClientSite(drag,'one','other'),/Item not found/);assert.throws(()=>reorderClientSite({...drag,archived:true},'one','two'),/Workspace mismatch/);assert.equal(drag.sites[1].openOnStartup,false);console.log('PASS: atomic drag ordering and retained startup flags');
