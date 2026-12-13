const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const calls=[];let windows=[];let binding=null,granted=false,clickHandler;
const event={addListener(){}};
const browser={windows:{getAll:async()=>windows,create:async x=>calls.push(['create',x]),update:async(id,x)=>calls.push(['update',id,x])},tabs:{query:async()=>[],create:async x=>calls.push(['tab',x])},storage:{local:{get:async()=>({binding}),set:async v=>{binding=v.binding}},onChanged:event},permissions:{contains:async()=>granted,request:async()=>{calls.push(['permission']);granted=true;return true}},action:{onClicked:{addListener:fn=>{clickHandler=fn}}},sidebarAction:{open:async()=>calls.push(['sidebar'])},runtime:{onMessage:event,sendNativeMessage:async(h,m)=>{if(m.action==='hubAutoPair'){calls.push(['pair']);return {ok:true,token:'token',snapshot:{cid:'customer',expiresAt:Date.now()+10000}}}calls.push(['ack',m]);return {ok:true}},connectNative:()=>({onDisconnect:event,onMessage:event,postMessage(){}})},alarms:{create(){},onAlarm:event}};
const context=vm.createContext({browser,URL,console});vm.runInContext(fs.readFileSync('profile-panel/background.js','utf8')+'\nthis.focusTest=focus;this.handleFocusTest=handleFocus;',context);
(async()=>{await context.focusTest({focus:[]});assert.equal(calls[0][0],'create');assert.equal(calls[0][1].url,'about:newtab');assert.equal(calls[0][1].focused,true);
 calls.length=0;await context.focusTest({focus:['https://example.org/','file:///tmp/x'],openSite:true});assert.equal(calls[0][1].url.length,1);assert.equal(calls[0][1].url[0],'https://example.org/');
 calls.length=0;windows=[{id:7,state:'minimized'}];await context.focusTest({focus:[]});assert.equal(calls[0][0],'update');assert.equal(calls[0][1],7);assert.equal(calls[0][2].state,'normal');
 calls.length=0;windows=[];await context.handleFocusTest({focusId:'request',focusAck:true,focus:[]},'token');assert.equal(calls[0][0],'create');assert.equal(calls[1][0],'ack');assert.equal(calls[1][1].focusId,'request');assert.equal(calls[1][1].token,'token');
 calls.length=0;clickHandler();await new Promise(r=>setImmediate(r));assert.equal(calls[0][0],'permission');assert.equal(calls[1][0],'sidebar');assert.equal(binding.cid,'customer');
 console.log('PASS: no-window recovery, scoped URL, minimized restore');
})().catch(e=>{console.error(e);process.exitCode=1});

(async()=>{
 const source=fs.readFileSync('profile-panel/panel.js','utf8');
 const refreshStart=source.indexOf('async function refresh(force=false)'),refreshEnd=source.indexOf("dialog.addEventListener('close'",refreshStart);
 assert(refreshStart>=0&&refreshEnd>refreshStart,'refresh function boundaries');
 const refreshCode=source.slice(refreshStart,refreshEnd);
 let current=null,renders=0,files=[{name:'a.pdf',kind:'file'}],defer=null,delay=false;
 const mockRoot={querySelector:()=>current,classList:{add(){}},replaceChildren:(header,scroll)=>{current=scroll;renders++}};
 const mockBrowser={storage:{local:{get:async()=>({binding:{cid:'c',token:'t'}})}},sidebarAction:{setTitle:async()=>{}}};
 const snap={cid:'c',name:'Test',expiresAt:Date.now()+10000,theme:'dark'};
 const div=(cls,...children)=>{const max=children.some(x=>x?.fileBox)?1000:10;let top=0;return {cls,children,get scrollTop(){return top},set scrollTop(v){top=Math.min(v,max)}}};
 const sandbox=vm.createContext({browser:mockBrowser,root:mockRoot,document:{documentElement:{dataset:{}}},div,node:()=>({}),small:()=>({}),heading:()=>({}),documents:()=>[{}],tasks:()=>[{}],setClientClock(){},checked:s=>s,native:async()=>({snapshot:{...snap,expiresAt:Date.now()+10000}}),readPanelFiles:async()=>{if(delay)await new Promise(r=>{defer=r});return {items:files,error:''}},renderFiles:(b,folder,result)=>({fileBox:true,items:result.items}),queueMicrotask,showError:e=>{throw e},console});
 vm.runInContext("let editing=false,inlineDirty=false,refreshBusy=false,refreshQueued=false,generation=0,section='documents',documentFilter='all',docPath=[],pending=null,stamp='',credentialEpoch=0,scrollKey='';"+refreshCode+";this.run=refresh;this.route=(s,p=[])=>{section=s;docPath=p;stamp=''};",sandbox);
 await sandbox.run();assert.equal(renders,1);current.scrollTop=420;
 await sandbox.run();assert.equal(renders,1);assert.equal(current.scrollTop,420);
 files=[...files,{name:'b.pdf',kind:'file'}];delay=true;
 const slow=sandbox.run();await new Promise(r=>setImmediate(r));assert.equal(renders,1);current.scrollTop=550;defer();await slow;
 assert.equal(renders,2);assert.equal(current.scrollTop,550);
 delay=false;await sandbox.run(true);assert.equal(renders,3);assert.equal(current.scrollTop,550);
 sandbox.route('documents',['sub']);await sandbox.run(true);assert.equal(current.scrollTop,0);
 sandbox.route('tasks');await sandbox.run(true);assert.equal(current.scrollTop,0);
 console.log('PASS: document polling avoids unchanged redraw; async files preserve latest scroll; forced refresh preserves scroll; route changes reset scroll');
})().catch(e=>{console.error(e);process.exitCode=1});

(async()=>{
 const w=fs.readFileSync('worker.js','utf8'),code=w.slice(w.indexOf('let lastLegacyEditPoll=0;'),w.indexOf('async function profileSnapshot('));
 const cid='11111111-1111-1111-1111-111111111111',other='22222222-2222-2222-2222-222222222222';
 const bindings={[cid]:{token:'a',marker:'m',parts:['Kunden','A']},[other]:{token:'b',marker:'m',parts:['Kunden','B']}};
 const customer={id:cid,notes:[]},calls=[];
 const edit={id:'a'.repeat(32),created:Date.now(),kind:'notes',operation:'add',base:null,patch:{title:'Note'}};
 let pending=true,failPublish=true;
 const chrome={storage:{local:{get:async()=>({clientoraHubBindings:bindings})}},runtime:{sendNativeMessage:async(host,q)=>{
  calls.push(q.action+':'+(q.clientId||''));
  if(q.action==='customerEditPending')return {ok:true,file:pending?[cid]:[]};
  if(q.action==='customerEditRead')return {ok:true,file:pending?edit:null};
  if(q.action==='customerEditAck'){pending=false;return {ok:true}}
  throw Error('unexpected native request');
 }}};
 const ctx=vm.createContext({chrome,console:{warn(){}},state:async()=>({clients:[customer]}),applyPanelCollectionEdit:(s,c,e)=>{c.notes.push(e.patch);return 'saved'},log(){},save:async(s,publish)=>{assert.equal(publish,false);calls.push('save')},publishCustomerView:async(s,id,b)=>{assert.equal(id,cid);calls.push('publish');if(failPublish)throw Error('temporarily unavailable')},publishBoundViews:async()=>{throw Error('unrelated views must not be published')}});
 vm.runInContext(code+'\nthis.poll=processProfileEdits;',ctx);
 await ctx.poll(true);
 assert.equal(customer.notes.length,1);assert.equal(pending,true);assert(!calls.some(x=>x.startsWith('customerEditAck')));
 assert(!calls.some(x=>x.endsWith(other)));
 failPublish=false;calls.length=0;await ctx.poll(true);
 assert.equal(customer.notes.length,1);assert.equal(pending,false);
 assert.equal(calls.join(','),'customerEditPending:,customerEditRead:'+cid+',publish,customerEditAck:'+cid);
 calls.length=0;await ctx.poll(true);assert.deepEqual(calls,['customerEditPending:']);
 console.log('PASS: fast edit discovery skips idle customers; saved snapshot precedes acknowledgment; publication failure retries without duplicate notes');
})().catch(e=>{console.error(e);process.exitCode=1});
