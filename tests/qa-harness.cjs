const fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
function manager(){
 const values={local:{},session:{}};let rejectWrite=false;
 const nativeCalls=[];let nativeReply={ok:true};
 const ev=()=>({addListener(){}});
 const area=name=>({get:async key=>structuredClone(Object.fromEntries((Array.isArray(key)?key:[key]).map(k=>[k,values[name][k]]))),set:async x=>{if(name==='local'&&rejectWrite&&Object.hasOwn(x,'data')){rejectWrite=false;throw Error('simulated storage failure')}Object.assign(values[name],structuredClone(x))},remove:async k=>delete values[name][k]});
 const chrome={storage:{local:area('local'),session:area('session')},runtime:{onMessage:ev(),onInstalled:ev(),onStartup:ev(),sendNativeMessage:async(host,q)=>{nativeCalls.push(structuredClone(q));if(nativeReply instanceof Error)throw nativeReply;return structuredClone(nativeReply)}},alarms:{onAlarm:ev()},action:{onClicked:ev()},commands:{onCommand:ev()},windows:{onRemoved:ev()},tabs:{onUpdated:ev(),onRemoved:ev(),onMoved:ev()},notifications:{onClicked:ev(),onButtonClicked:ev()},contextMenus:{onClicked:ev()},sidePanel:{}};
 const ctx=vm.createContext({chrome,crypto:webcrypto,console,structuredClone,TextEncoder,TextDecoder,btoa,atob,setTimeout,clearTimeout,URL,URLSearchParams});
 vm.runInContext(fs.readFileSync('worker.js','utf8')+'\n'+fs.readFileSync('vault.js','utf8'),ctx);
 const dispatch=vm.runInContext('(q)=>run(()=>dispatch(q))',ctx);
 return {ctx,dispatch:async q=>structuredClone(await dispatch(q)),nativeCalls,setNativeReply:r=>nativeReply=r,failWrite:()=>rejectWrite=true,stored:()=>structuredClone(values.local.data)};
}
module.exports={manager};
