'use strict';
const host='com.clientora.profileviewer';let port=null,connecting=false,reconnectTimer=null;
function validURL(s){try{const u=new URL(s);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}}
async function focus(m){
 const urls=(m.focus||[]).filter(validURL);
 const wins=await browser.windows.getAll({windowTypes:['normal']});const w=wins.find(x=>x.focused)||wins[0];
 if(!w){await browser.windows.create({type:'normal',focused:true,url:urls.length?urls:'about:newtab'});return}
 await browser.windows.update(w.id,{focused:true,...(w.state==='minimized'?{state:'normal'}:{})});
 if(m.openSite&&m.focus?.length===1&&validURL(m.focus[0])){
  const url=m.focus[0],tabs=await browser.tabs.query({windowId:w.id}),old=tabs.find(x=>x.url===url);
  if(old)await browser.tabs.update(old.id,{active:true});else await browser.tabs.create({windowId:w.id,url,active:true});
 }
}
async function connect(){
 if(port||connecting)return;connecting=true;
 try{
  const {binding}=await browser.storage.local.get('binding');
  if(!binding?.token||!await browser.permissions.contains({permissions:['nativeMessaging']}))return;
  const p=browser.runtime.connectNative(host);port=p;
  p.onDisconnect.addListener(()=>{if(port===p){port=null;scheduleReconnect()}void browser.runtime.lastError});
  p.onMessage.addListener(m=>{if(!m.ok){p.disconnect();return}if(m.focusId)handleFocus(m,binding.token).catch(console.warn)});
  p.postMessage({action:'hubWatch',token:binding.token});
 }finally{connecting=false}
}
async function handleFocus(m,token){
 await focus(m);
 if(m.focusAck){
  const r=await browser.runtime.sendNativeMessage(host,{action:'focusAck',token,focusId:m.focusId});
  if(!r?.ok)throw Error(r?.error||'Fensterbestätigung fehlgeschlagen');
 }
}
function scheduleReconnect(){
 if(reconnectTimer!==null)return;
 reconnectTimer=setTimeout(()=>{reconnectTimer=null;connect().catch(console.warn)},1000);
}
browser.action.onClicked.addListener(()=>browser.sidebarAction.open());
async function autoPair(){
 const {binding}=await browser.storage.local.get('binding');
 if(binding?.token||!await browser.permissions.contains({permissions:['nativeMessaging']}))return false;
 const r=await browser.runtime.sendNativeMessage(host,{action:'hubAutoPair'});
 if(!r?.ok||!r.token||!r.snapshot?.cid||r.snapshot.archived||r.snapshot.expiresAt<=Date.now())return false;
 await browser.storage.local.set({binding:{token:r.token,cid:r.snapshot.cid}});
 return true;
}
browser.runtime.onMessage.addListener(m=>{if(m?.action==='autoPair')return autoPair()});
browser.windows.onCreated?.addListener(()=>connect().catch(console.warn));
browser.storage.onChanged.addListener((c,area)=>{if(area==='local'&&c.binding){if(port)port.disconnect();port=null;connect().catch(console.warn)}});
browser.alarms.create('connect',{periodInMinutes:1});
browser.alarms.onAlarm.addListener(a=>{if(a.name==='connect')connect().catch(console.warn)});
connect().catch(console.warn);

autoPair().then(()=>connect()).catch(()=>{});
