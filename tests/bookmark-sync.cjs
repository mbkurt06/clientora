const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const event={addListener(){}},browser={runtime:{onMessage:event},alarms:{create(){},onAlarm:event},permissions:{contains:async()=>false},storage:{onChanged:event}};
const ctx=vm.createContext({browser,URL,crypto:webcrypto,TextEncoder,console,setTimeout,clearTimeout});
vm.runInContext(fs.readFileSync('profile-panel/bookmark-sync.js','utf8')+'\nthis.test={bookmarkValue,bookmarkPlan,bookmarkImportRows,bookmarkBatch,bookmarkAck,bookmarkMatches,bookmarkToolbarScope,bookmarkMigrate,bookmarkChildren,bookmarkEnable};',ctx);
const {bookmarkValue:v,bookmarkPlan:plan,bookmarkImportRows:imports,bookmarkBatch:batch,bookmarkAck:ack,bookmarkMatches:matches}=ctx.test;
const site=(id,title='A',url='https://example.com/')=>({id,title,url,description:'keep',openOnStartup:false});
const bm=(id,title='A',url='https://example.com/')=>({id,title,url,parentId:'folder'});
const snapshot=(sites,extras={})=>({sites,bookmarkComplete:true,bookmarkExcluded:[],...extras});
const x=site('s1'),y=bm('b1'),linked={links:{s1:{bid:'b1',site:v(x),bookmark:v(y)}}};
assert.equal(plan({links:{}},snapshot([x]),[]).local[0].op,'add');
assert.equal(plan({links:{}},snapshot([]),[y]).remote[0].op,'add');
assert.equal(plan({links:{}},snapshot([x]),[y]).links.s1.bid,'b1');
assert.equal(plan(linked,snapshot([x]),[y]).local.length,0);
assert.equal(plan(linked,snapshot([x]),[y]).remote.length,0);
assert.equal(plan(linked,snapshot([site('s1','New')]),[y]).local[0].op,'update');
assert.equal(plan(linked,snapshot([x]),[bm('b1','New')]).remote[0].op,'update');
assert.equal(plan(linked,snapshot([]),[y]).local[0].op,'remove');
assert.equal(plan(linked,snapshot([x]),[]).remote[0].op,'remove');
assert.equal(Object.keys(plan(linked,snapshot([]),[]).links).length,0);
assert(plan(linked,snapshot([site('s1','New')]),[bm('b1','Different')]).conflict);
assert(plan(linked,snapshot([]),[bm('b1','Different')]).conflict);
assert(plan(linked,snapshot([site('s1','New')]),[]).conflict);
assert(plan(linked,snapshot([],{bookmarkExcluded:['s1']}),[y]).conflict);
assert(plan(linked,snapshot([x]),[bm('b1','A','https://example.com/?token=fake')]).conflict);
assert(plan({links:{}},snapshot([x,site('s2')]),[]).conflict);
assert.throws(()=>plan(linked,snapshot([],{bookmarkComplete:false}),[]));
for(const u of ['file:///tmp/x','javascript:alert(1)','https://name:password@example.com/','https://example.com/?token=fake','https://example.com/#secret'])assert.equal(v({url:u,title:'X'}),null);
const tree=[{id:'root',children:[y,bm('b2'),bm('b3','B','https://example.org/'),bm('unsafe','X','https://example.com/?x=1'),{id:'folder',children:[bm('private','P','https://example.net/')]},{id:'old',title:'Clientora',children:[bm('oldPrivate','P','https://example.edu/')]}]}];
assert.equal(imports(tree,{folderId:'folder'}).map(x=>x.id).join(','),'b1,b3');
assert.equal(batch(Array.from({length:25},(_,i)=>({op:'add',bid:String(i),title:'A',url:'https://example.com/'}))).wire.length,20);
assert.equal(batch([{op:'add',bid:'b1',title:'A',url:'https://example.com/'}]).wire[0].bid,undefined);
assert.equal(matches({cid:'a',scope:'1'},{cid:'a',scope:'2'}),false);
assert.equal(matches({cid:'a',scope:'1'},{cid:'b',scope:'1'}),false);
assert.equal(ack({links:{},pending:{ops:[{op:'add',bid:'b1',title:'A',url:x.url}]}},snapshot([x]),[y]).s1.bid,'b1');
assert.equal(ack({links:linked.links,pending:{ops:[{op:'remove',base:x,bid:'b1'}]}},snapshot([x]),[]),null);
console.log('PASS: bookmark add/update/delete in both directions, URL deduplication, conflict pauses, excluded and partial data protection, import isolation, bounded batches and binding checks');

const toolbar='toolbar_____',direct=(id,title,url)=>({id,title,url,parentId:toolbar});
const personal=direct('personal','Personal','https://personal.example/');
const existing=direct('existing','A',x.url);
const added=direct('new','New','https://new.example/');
const scoped={folderId:toolbar,ignored:['personal','existing'],links:{}};
assert.equal(ctx.test.bookmarkToolbarScope(scoped,snapshot([x]),[personal,existing,added]).map(x=>x.id).join(','),'existing,new');
assert.equal(ctx.test.bookmarkToolbarScope(scoped,snapshot([]),[personal,existing,added]).map(x=>x.id).join(','),'new');
assert.equal(ctx.test.bookmarkToolbarScope({...scoped,links:{s1:{bid:'existing'}}},snapshot([]),[personal,existing]).map(x=>x.id).join(','),'existing');
assert.equal(imports([{id:toolbar,children:[personal,existing]}],scoped).map(x=>x.id).join(','),'personal,existing');

(async()=>{
 const token='test-token',scope=Buffer.from(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
 const binding={cid:'customer',token};
 const legacy={id:'legacy',parentId:toolbar,title:'Clientora',type:'folder'};
 const old={...bm('b1'),parentId:'legacy'};
 const nested={id:'nested',parentId:'legacy',title:'Keep',type:'folder'};
 const nodes=new Map([[toolbar,{id:toolbar,type:'folder'}],[legacy.id,legacy],[old.id,old],[personal.id,personal]]);
 let state={cid:binding.cid,scope,folderId:'legacy',enabled:true,links:linked.links};
 browser.storage.local={get:async k=>k==='binding'?{binding}:{clientoraBookmarkSync:structuredClone(state)},set:async o=>{state=structuredClone(o.clientoraBookmarkSync)}};
 browser.permissions.contains=async()=>true;
 browser.runtime.sendNativeMessage=async()=>({ok:true,snapshot:{...snapshot([x]),cid:binding.cid,expiresAt:Date.now()+60000,bookmarkSyncSchema:1}});
 browser.bookmarks={
  get:async id=>{if(!nodes.has(id))throw Error('missing');return [structuredClone(nodes.get(id))]},
  getChildren:async id=>[...nodes.values()].filter(x=>x.parentId===id).map(x=>structuredClone(x)),
  move:async(id,{parentId})=>{nodes.get(id).parentId=parentId;return structuredClone(nodes.get(id))},
  remove:async id=>{assert(![...nodes.values()].some(x=>x.parentId===id));nodes.delete(id)}
 };
 const b={...binding,scope};
 await ctx.test.bookmarkMigrate(b,structuredClone(state),snapshot([x]));
 assert.equal(state.folderId,toolbar);assert.equal(state.legacyFolderId,undefined);assert.equal(nodes.get(old.id).parentId,toolbar);
 assert.equal(nodes.has(legacy.id),false);assert.equal(nodes.get(personal.id).parentId,toolbar);
 assert.equal((await ctx.test.bookmarkChildren(state,snapshot([x]))).map(x=>x.id).join(','),'b1');
 nodes.set(legacy.id,{...legacy});nodes.set(nested.id,{...nested});nodes.get(old.id).parentId=legacy.id;
 state={cid:binding.cid,scope,folderId:legacy.id,enabled:true,links:linked.links};
 await ctx.test.bookmarkMigrate(b,structuredClone(state),snapshot([x]));
 assert(nodes.has(legacy.id));assert.equal(nodes.get(nested.id).parentId,legacy.id);
 nodes.get(old.id).parentId=legacy.id;
 await assert.rejects(()=>ctx.test.bookmarkChildren(state,snapshot([x])),/verschoben/);
 nodes.set(existing.id,{...existing});
 state={cid:binding.cid,scope,folderId:legacy.id,enabled:true,links:linked.links};
 await assert.rejects(()=>ctx.test.bookmarkMigrate(b,structuredClone(state),snapshot([x])),/Doppelte URL/);
 assert.equal(nodes.get(old.id).parentId,legacy.id);assert(nodes.has(existing.id));
 console.log('PASS: direct toolbar scope, existing unrelated bookmarks, migration preserves IDs, empty legacy folder cleanup, nested folder protection and duplicate/move safeguards');
})().catch(e=>{console.error(e);process.exitCode=1});
