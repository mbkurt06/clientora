const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const values={local:{},session:{}},calls=[],tabs=[];let nativeFailure=false;
const ev=()=>({addListener(){}});
const area=name=>({get:async k=>Object.fromEntries((Array.isArray(k)?k:[k]).map(x=>[x,structuredClone(values[name][x])])),set:async x=>{if(name==='local'&&Object.hasOwn(x,'data'))calls.push('store');Object.assign(values[name],structuredClone(x))},remove:async k=>delete values[name][k]});
const chrome={storage:{local:area('local'),session:area('session')},runtime:{onMessage:ev(),onInstalled:ev(),onStartup:ev(),getURL:p=>'extension://clientora/'+p,sendNativeMessage:async(host,q)=>{calls.push(q.action);if(nativeFailure)return {ok:false,error:'helper unavailable'};return {ok:true,notification:{enabled:q.notification.enabled,actions:[],receipts:[]}}}},alarms:{onAlarm:ev()},action:{onClicked:ev()},commands:{onCommand:ev()},windows:{onRemoved:ev()},tabs:{onUpdated:ev(),onRemoved:ev(),onMoved:ev(),create:async x=>tabs.push(x)},notifications:{onClicked:ev(),onButtonClicked:ev(),getPermissionLevel:async()=>{calls.push('browserPermission');return 'granted'},create:async()=>calls.push('browserNotification')},contextMenus:{onClicked:ev()},sidePanel:{}};
const ctx=vm.createContext({chrome,crypto:webcrypto,console,structuredClone,TextEncoder,TextDecoder,btoa,atob,setTimeout,clearTimeout,URL,URLSearchParams});
vm.runInContext(fs.readFileSync('worker.js','utf8')+'\n'+fs.readFileSync('vault.js','utf8'),ctx);
(async()=>{
 const s=vm.runInContext("({settings:{...BASE.settings,backgroundNotifications:true,notifyTasks:false},clients:[{id:'A',name:'PRIVATE NAME',credentials:[{cipher:'PRIVATE CIPHER'}],tasks:[{id:'T'}],events:[{id:'E'}],reminders:[{id:'R',title:'PRIVATE TITLE',due:1700000000000,before:5,linked:'E'},{id:'T1',due:1700000000000,linked:'T'},{id:'D',due:1700000000000,done:true}]},{id:'B',archived:true,tasks:[],events:[],reminders:[{id:'R',due:1700000000000}]}]})",ctx);
 ctx.sample=s;
 const p=vm.runInContext('notificationProjection(sample)',ctx);
 assert.equal(p.items.length,1);assert.equal(p.items[0].fireAt,1699999700000);assert(!JSON.stringify(p).includes('PRIVATE'));
 const action={id:'0123456789abcdef0123456789abcdef',kind:'snooze',cid:'A',rid:'R',due:1700000000000,nextDue:1700003600000,nextFireAt:1700003600000};
 ctx.reply={actions:[action],receipts:[{cid:'A',rid:'R',due:1700003600000}]};
 assert(vm.runInContext('applyNotificationReply(sample,reply).changed',ctx));assert.equal(s.clients[0].reminders[0].due,1700003600000);assert.equal(s.clients[0].reminders[0].fired,true);
 ctx.reply={actions:[{...action,kind:'done'}],receipts:[]};assert.equal(vm.runInContext('applyNotificationReply(sample,reply).changed',ctx),false);
 ctx.reply={actions:[{...action,kind:'done',due:1700003600000,nextDue:0,nextFireAt:0}],receipts:[]};assert(vm.runInContext('applyNotificationReply(sample,reply).changed',ctx));assert(s.clients[0].reminders[0].done);
 // Use a real upgraded state to exercise the save/notify paths.
 const initial=await vm.runInContext('state()',ctx);initial.settings.backgroundNotifications=true;ctx.full=initial;calls.length=0;
 await vm.runInContext('save(full)',ctx);
 assert(calls.indexOf('notificationSync')>=0&&calls.indexOf('notificationSync')<calls.indexOf('store'));
 calls.length=0;await vm.runInContext('notifyDue()',ctx);assert(calls.includes('notificationSync'));assert(!calls.includes('browserNotification'));
 const before=structuredClone(values.local.data);nativeFailure=true;ctx.off=structuredClone(before);ctx.off.settings.notificationsEnabled=false;calls.length=0;
 await assert.rejects(vm.runInContext('save(off)',ctx),/notificationSyncFailed/);
 assert.equal(values.local.data.settings.notificationsEnabled,true);assert(!calls.includes('store'));
 nativeFailure=false;await vm.runInContext('save(off)',ctx);assert.equal(values.local.data.settings.notificationsEnabled,false);
 console.log('PASS: notification privacy, category selection, action reconciliation, stale-action rejection, sync before save, fail-closed disable and single delivery owner');
})().catch(e=>{console.error(e);process.exitCode=1});
