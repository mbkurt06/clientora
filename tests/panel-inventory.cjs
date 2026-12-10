const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('app.js','utf8');
let calls=[],rendered=0,mode='ok',deferred=null;
const file={profiles:[{main:true,version:'0.2.7',status:'active'}],versions:{'0.2.7':1},total:1,unknown:0,missing:0};
const browser={permissions:{contains:async()=>true,request:async()=>{throw Error('unexpected permission prompt')}},runtime:{sendNativeMessage:async(host,q)=>{
 calls.push(q.action);
 if(q.action==='getPanelInventory'){
  if(mode==='old')return {ok:false,version:'0.2.9',error:'Unknown action'};
  if(mode==='error')return {ok:false,version:'0.2.10',error:'Read error'};
  if(mode==='defer')return new Promise(resolve=>{deferred=resolve});
  return {ok:true,version:'0.2.10',file};
 }
 if(q.action==='ping')return {ok:true,version:'0.2.10'};
 if(q.action==='updateStatus')return {ok:true,file:{panels:{...file,profiles:[{main:true,version:'0.2.8',status:'active'}]},localPanelInventory:true,installedHelper:'0.2.10',panel:{version:'0.2.8'}}};
 throw Error('unexpected action');
}}};
const context=vm.createContext({browser,document:{hidden:false,getElementById:()=>null},dialog:{open:false},page:'updates',cid:null,isPanel:false,render:()=>rendered++,t:x=>x,fmt:String,localError:x=>x,console});
vm.runInContext(source.slice(source.indexOf('let updateCenter='),source.indexOf('async function installHelperFromUpdates('))+'\nthis.test={refresh:refreshLocalPanelInventory,check:checkClientoraUpdates,local:()=>panelLocal,remote:()=>updateCenter};',context);
(async()=>{
 const x=context.test;
 await x.refresh();assert.equal(x.local().inventory.profiles[0].version,'0.2.7');assert.equal(calls.join(','),'getPanelInventory');const before=rendered;
 await x.refresh();assert.equal(rendered,before);
 context.document.hidden=true;calls=[];await x.refresh();assert.equal(calls.length,0);
 context.document.hidden=false;context.page='clients';await x.refresh();assert.equal(calls.length,0);
 context.page='updates';context.dialog.open=true;await x.refresh();assert.equal(calls.length,0);context.dialog.open=false;
 mode='error';await x.refresh();assert.equal(x.local().inventory.profiles[0].version,'0.2.7');assert.equal(x.local().error,'Read error');
 mode='old';await x.refresh();assert.equal(x.local().unsupported,true);calls=[];await x.refresh();assert.equal(calls.length,0);
 mode='ok';await x.refresh(true);assert.equal(x.local().unsupported,false);assert.equal(x.local().error,'');
 mode='defer';const slow=x.refresh();await new Promise(r=>setImmediate(r));await x.check();deferred({ok:true,version:'0.2.10',file});await slow;
 assert.equal(x.local().inventory.profiles[0].version,'0.2.8');assert.equal(x.remote().result.panel.version,'0.2.8');
 assert.equal(calls.filter(x=>x==='updateStatus').length,1);
 console.log('PASS: local-only auto refresh, visibility guard, old Helper fallback, stale result protection and unchanged-render suppression');
})().catch(e=>{console.error(e);process.exitCode=1});
