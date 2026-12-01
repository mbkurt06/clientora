/* Local-only Google Calendar integration. OAuth tokens remain in Chrome Identity. */
const GC_SCOPE='https://www.googleapis.com/auth/calendar.app.created';
const GC_ORIGIN='https://www.googleapis.com/*';
const GC_KEY='clientoraGoogleCalendar';
function gcConfigured(){const cfg=chrome.runtime.getManifest().oauth2;return !!(cfg&&/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(cfg.client_id)&&cfg.scopes?.length===1&&cfg.scopes[0]===GC_SCOPE)}
async function gcConfig(){const x=(await chrome.storage.local.get(GC_KEY))[GC_KEY];return {enabled:false,calendarId:'',links:{},lastSync:0,...x}}
async function gcSave(cfg){await chrome.storage.local.set({[GC_KEY]:cfg})}
async function gcStatus(){const cfg=await gcConfig();return {configured:gcConfigured(),connected:cfg.enabled&&!!cfg.calendarId,lastSync:cfg.lastSync,links:Object.keys(cfg.links),extensionId:chrome.runtime.id}}
async function gcToken(interactive=false){
 if(!gcConfigured())throw Error('googleNotConfigured');
 if(!await chrome.permissions.contains({origins:[GC_ORIGIN]}))throw Error('googlePermissionMissing');
 const auth=await chrome.identity.getAuthToken({interactive});
 const token=typeof auth==='string'?auth:auth?.token;
 if(!token||auth?.grantedScopes&&!auth.grantedScopes.includes(GC_SCOPE))throw Error('googlePermissionMissing');
 return token;
}
async function gcRequest(path,{method='GET',body,token,etag,allowMissing=false}={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 let response;try{response=await fetch('https://www.googleapis.com/calendar/v3'+path,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{}),...(etag?{'If-Match':etag}:{})},body:body?JSON.stringify(body):undefined,signal:controller.signal,cache:'no-store',redirect:'error'})}finally{clearTimeout(timer)}
 if(response.status===401){await chrome.identity.removeCachedAuthToken({token});throw Error('googleReconnect')}
 if(allowMissing&&[404,410].includes(response.status))return null;
 if(response.status===412)throw Error('googleConflict');
 if(!response.ok)throw Error('Google Calendar HTTP '+response.status);
 return response.status===204?null:response.json();
}
const gcCalendarPath=cfg=>'/calendars/'+encodeURIComponent(cfg.calendarId);
async function gcConnect(){
 const cfg=await gcConfig(),token=await gcToken(true);
 if(cfg.calendarId){await gcRequest(gcCalendarPath(cfg),{token})}
 else{const result=await gcRequest('/calendars',{method:'POST',token,body:{summary:'Clientora',timeZone:clientTimeZone()}});if(!result?.id)throw Error('googleCalendarMissing');cfg.calendarId=result.id}
 cfg.enabled=true;await gcSave(cfg);return gcStatus();
}
async function gcDisconnect(){
 const cfg=await gcConfig();cfg.enabled=false;await gcSave(cfg);
 if(chrome.identity?.clearAllCachedAuthTokens)await chrome.identity.clearAllCachedAuthTokens();
 return gcStatus();
}
async function gcSession(){const cfg=await gcConfig();if(!cfg.enabled||!cfg.calendarId)throw Error('googleNotConnected');const token=await gcToken(false);return {cfg,token}}
function gcLocal(item){
 const due=Number(item.due),duration=Number(item.googleDuration||30),title=String(item.title||'').trim();
 if(!title||title.length>1024||!Number.isFinite(due)||due<=0||!Number.isFinite(duration)||duration<1||duration>10080)throw Error('googleInvalidEvent');
 return {title,due,duration};
}
function gcRemote(item){
 if(!item||item.status==='cancelled'||!item.start?.dateTime||!item.end?.dateTime||item.recurringEventId||item.recurrence?.length)return null;
 const due=Date.parse(item.start.dateTime),duration=(Date.parse(item.end.dateTime)-due)/60000,title=String(item.summary||'').trim();
 if(!title||title.length>1024||!Number.isFinite(due)||!Number.isFinite(duration)||duration<1||duration>10080)return null;
 return {title,due,duration};
}
const gcSame=(a,b)=>!!a&&!!b&&a.title===b.title&&a.due===b.due&&a.duration===b.duration;
const gcLinkKey=(cid,itemId)=>cid+':'+itemId;
const gcEventId=item=>{const raw=String(item.id).replace(/-/g,'').toLowerCase();if(!/^[0-9a-f]{32}$/.test(raw))throw Error('googleInvalidEvent');return 'c'+raw};
function gcPayload(value){return {summary:value.title,start:{dateTime:new Date(value.due).toISOString(),timeZone:clientTimeZone()},end:{dateTime:new Date(value.due+value.duration*60000).toISOString(),timeZone:clientTimeZone()}}}
function gcFind(s,cid,itemId){const c=s.clients.find(x=>x.id===cid&&!x.archived&&!x.demo),item=c?.events.find(x=>x.id===itemId);if(!item)throw Error('googleInvalidEvent');return {c,item}}
async function gcSyncOne(s,cid,itemId){
 const {c,item}=gcFind(s,cid,itemId),{cfg,token}=await gcSession(),key=gcLinkKey(cid,itemId),local=gcLocal(item),link=cfg.links[key],path=gcCalendarPath(cfg)+'/events';
 let remote,updated;
 if(!link){
  // Deterministic IDs prevent repeated creation after a network interruption.
  const rid=gcEventId(item);remote=await gcRequest(path+'/'+encodeURIComponent(rid),{token,allowMissing:true});
  if(remote){if(remote.extendedProperties?.private?.clientoraLink!==item.id||!gcSame(gcRemote(remote),local))throw Error('googleConflict')}
  else remote=await gcRequest(path,{method:'POST',token,body:{id:rid,...gcPayload(local),extendedProperties:{private:{clientoraLink:item.id}}}});
  if(!gcSame(gcRemote(remote),local))throw Error('googleConflict');
  updated={remoteId:remote.id,base:local};
 }else{
  remote=await gcRequest(path+'/'+encodeURIComponent(link.remoteId),{token,allowMissing:true});
  const value=gcRemote(remote);
  if(!value)throw Error('googleRemoteUnavailable');
  const localChanged=!gcSame(local,link.base),remoteChanged=!gcSame(value,link.base);
  if(localChanged&&remoteChanged&&!gcSame(local,value))throw Error('googleConflict');
  if(localChanged&&!remoteChanged){
   if(!remote.etag)throw Error('googleConflict');
   remote=await gcRequest(path+'/'+encodeURIComponent(link.remoteId),{method:'PATCH',token,etag:remote.etag,body:gcPayload(local)});
   if(!gcSame(gcRemote(remote),local))throw Error('googleConflict');
   updated={...link,base:local};
  }else if(remoteChanged&&!localChanged){
   item.title=value.title;item.due=value.due;item.googleDuration=value.duration;
   await save(s);updated={...link,base:value};
  }else updated={...link,base:local};
 }
 cfg.links[key]=updated;cfg.lastSync=Date.now();await gcSave(cfg);return true;
}
async function gcList(){
 const {cfg,token}=await gcSession(),items=[],path=gcCalendarPath(cfg)+'/events';let cursor='';
 const start=new Date(Date.now()-30*86400000).toISOString(),end=new Date(Date.now()+365*86400000).toISOString();
 for(let i=0;i<4;i++){
  const params=new URLSearchParams({singleEvents:'true',orderBy:'startTime',timeMin:start,timeMax:end,maxResults:'250',showDeleted:'false'});
  if(cursor)params.set('pageToken',cursor);const result=await gcRequest(path+'?'+params,{token});
  for(const r of result.items||[]){const value=gcRemote(r);items.push({id:r.id,title:r.summary||'—',start:r.start?.dateTime||r.start?.date||'',importable:!!value&&!r.extendedProperties?.private?.clientoraLink&&!Object.values(cfg.links).some(x=>x.remoteId===r.id)})}
  cursor=result.nextPageToken;if(!cursor)break;
 }
 return {items,truncated:!!cursor};
}
async function gcImport(s,cid,remoteId){
 const c=s.clients.find(x=>x.id===cid&&!x.archived&&!x.demo);if(!c||typeof remoteId!=='string'||remoteId.length>1024)throw Error('googleInvalidEvent');
 const {cfg,token}=await gcSession();
 if(Object.values(cfg.links).some(x=>x.remoteId===remoteId))throw Error('googleAlreadyLinked');
 const remote=await gcRequest(gcCalendarPath(cfg)+'/events/'+encodeURIComponent(remoteId),{token}),value=gcRemote(remote);
 if(!value||remote.extendedProperties?.private?.clientoraLink)throw Error('googleInvalidEvent');
 const item={id:id(),title:value.title,due:value.due,description:'',googleDuration:value.duration,created:Date.now()};
 c.events.unshift(item);await save(s);
 cfg.links[gcLinkKey(c.id,item.id)]={remoteId,base:value};cfg.lastSync=Date.now();await gcSave(cfg);return true;
}
async function gcUnlink(cid,itemId){const cfg=await gcConfig();delete cfg.links[gcLinkKey(cid,itemId)];await gcSave(cfg);return true}
async function gcSyncAll(s){
 const cfg=await gcConfig(),results={ok:0,errors:0};
 for(const [key,link] of Object.entries(cfg.links)){
  const [cid,itemId]=key.split(':');if(!s.clients.some(c=>c.id===cid&&!c.archived&&!c.demo&&c.events.some(e=>e.id===itemId)))continue;
  try{await gcSyncOne(s,cid,itemId);results.ok++}catch(e){results.errors++}
 }
 return results;
}
