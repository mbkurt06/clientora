'use strict';
// A separate optional feature, never enabled automatically. All mutations are
// limited to the folder ID created for this exact customer binding.
// Existing unrelated bookmarks are read only for explicit, selected imports.
const bookmarkHost='com.clientora.profileviewer';
const bookmarkStore='clientoraBookmarkSync';
const bookmarkPermission={permissions:['bookmarks']};
const bookmarkFolderTitle='Clientora';
let bookmarkQueue=Promise.resolve(),bookmarkTimer=null,bookmarkListeners=false;
function bookmarkSerial(fn){const p=bookmarkQueue.then(fn);bookmarkQueue=p.catch(()=>{});return p}
function bookmarkValue(x){
 if(!x||typeof x.url!=='string'||x.url.length>8192)return null;
 try{
  const u=new URL(x.url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||u.href.endsWith('?')||u.href.endsWith('#'))return null;
  const title=String(x.title||u.hostname).trim()||u.hostname;if(title.length>250)return null;
  return {title,url:u.href}
 }catch{return null}
}
function bookmarkSame(a,b){return !!a&&!!b&&a.title===b.title&&a.url===b.url}
function bookmarkDigest(token){return crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)).then(a=>Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join(''))}
async function bookmarkNative(b,action,extra={}){
 const r=await browser.runtime.sendNativeMessage(bookmarkHost,{action,token:b.token,...extra});
 if(!r?.ok)throw Error(r?.error||'Clientora Helper nicht verbunden');return r;
}
async function bookmarkBinding(){
 const {binding:b}=await browser.storage.local.get('binding');
 if(!b?.cid||!b.token||!await browser.permissions.contains({permissions:['nativeMessaging']}))throw Error('Keine aktive Kundenverbindung');
 return {...b,scope:await bookmarkDigest(b.token)};
}
async function bookmarkContext(requireComplete=true){
 const b=await bookmarkBinding();
 if(!await browser.permissions.contains(bookmarkPermission))throw Error('Lesezeichen-Zugriff nicht erlaubt');
 const {snapshot:s}=await bookmarkNative(b,'hubGet');
 if(!s||s.cid!==b.cid||s.archived||!Number.isFinite(s.expiresAt)||s.expiresAt<=Date.now())throw Error('Hauptprofil öffnen und Kundenverbindung prüfen');
 if(s.bookmarkSyncSchema!==1)throw Error('Bitte Clientora Manager aktualisieren');
 if(requireComplete&&!s.bookmarkComplete)throw Error('Webseitenansicht unvollständig – Synchronisierung pausiert');
 return {b,s};
}
async function bookmarkRead(){return (await browser.storage.local.get(bookmarkStore))[bookmarkStore]||null}
async function bookmarkWrite(st){await browser.storage.local.set({[bookmarkStore]:st});return st}
function bookmarkMatches(st,b){return st?.cid===b.cid&&st.scope===b.scope}
async function bookmarkStill(b,st){
 const {b:fresh,s}=await bookmarkContext(),current=await bookmarkRead();
 if(fresh.scope!==b.scope||fresh.cid!==b.cid||!bookmarkMatches(current,b)||current.folderId!==st.folderId||!current.enabled||!await browser.permissions.contains(bookmarkPermission))throw Error('Lesezeichen-Synchronisierung nicht aktiv');
 return s;
}
async function bookmarkFolder(st){
 let f;
 try{[f]=await browser.bookmarks.get(st.folderId)}catch{}
 if(!f||f.url||f.type==='separator'||f.parentId!=='toolbar_____')throw Error('Clientora-Lesezeichenordner fehlt oder wurde verschoben. Keine Einträge gelöscht.');
 return f;
}
async function bookmarkChildren(st){await bookmarkFolder(st);return browser.bookmarks.getChildren(st.folderId)}
function bookmarkStatus(st,b){return bookmarkMatches(st,b)?{enabled:!!st.enabled,folderId:st.folderId,linked:Object.keys(st.links||{}).length,pending:!!st.pending,error:st.error||'',lastSync:st.lastSync||0,conflict:!!st.conflict}:{enabled:false,linked:0,pending:false,error:'',conflict:false}}
function bookmarkSource(s){
 const excluded=new Set(s.bookmarkExcluded||[]);
 return (s.sites||[]).filter(x=>!excluded.has(x.id)&&bookmarkValue(x));
}
// Pure planner: detect three-way changes using the last observed values on
// each side; never infer deletions from a partial snapshot or a missing folder.
function bookmarkPlan(st,s,children){
 if(!s.bookmarkComplete)throw Error('Webseitenansicht unvollständig');
 const sites=bookmarkSource(s),siteMap=new Map(sites.map(x=>[x.id,x]));
 const rawBookmarks=new Map(children.map(x=>[x.id,x]));
 const bookmarks=children.filter(x=>bookmarkValue(x)),bmMap=new Map(bookmarks.map(x=>[x.id,x]));
 const links={...st.links},usedSites=new Set(),usedBookmarks=new Set(),local=[],remote=[];
 const conflict=message=>({conflict:message,links,local:[],remote:[]});
 const duplicate=(xs)=>{const seen=new Set();for(const x of xs){const u=bookmarkValue(x).url;if(seen.has(u))return true;seen.add(u)}return false};
 if(duplicate(sites)||duplicate(bookmarks))return conflict('Doppelte URL im Clientora-Ordner oder in Webseiten. Bitte Duplikate prüfen.');
 for(const [sid,l] of Object.entries(links)){
  const site=siteMap.get(sid),bm=bmMap.get(l.bid),sv=bookmarkValue(site),bv=bookmarkValue(bm);
  if((s.bookmarkExcluded||[]).includes(sid)||rawBookmarks.has(l.bid)&&!bv)return conflict('Ein verknüpfter Eintrag enthält eine nicht unterstützte URL. Bitte prüfen.');
  if(usedBookmarks.has(l.bid))return conflict('Doppelte Verknüpfung. Bitte neu abgleichen.');
  usedSites.add(sid);usedBookmarks.add(l.bid);
  if(!site&&!bm){delete links[sid];continue}
  const sc=!!site&&!bookmarkSame(sv,l.site),bc=!!bm&&!bookmarkSame(bv,l.bookmark);
  if(!site){
   if(bc)return conflict('Eintrag wurde gleichzeitig geändert und gelöscht. Bitte manuell prüfen.');
   local.push({op:'remove',sid,bid:l.bid,before:bv});continue;
  }
  if(!bm){
   if(sc)return conflict('Eintrag wurde gleichzeitig geändert und gelöscht. Bitte manuell prüfen.');
   remote.push({op:'remove',base:site,bid:l.bid});continue;
  }
  if(sc&&bc&&!bookmarkSame(sv,bv))return conflict('Gleichzeitige Änderungen an '+sv.title+'. Bitte beide Einträge prüfen.');
  if(sc&&!bc){if(bookmarks.some(x=>x.id!==l.bid&&bookmarkValue(x).url===sv.url))return conflict('Ziel-URL bereits als Lesezeichen vorhanden');local.push({op:'update',sid,bid:l.bid,before:bv,value:sv});continue}
  if(bc&&!sc){if(sites.some(x=>x.id!==sid&&bookmarkValue(x).url===bv.url))return conflict('Ziel-URL bereits in Webseiten vorhanden');remote.push({op:'update',base:site,bid:l.bid,...bv});continue}
  if(sc&&bc)links[sid]={bid:l.bid,site:sv,bookmark:bv};
 }
 for(const site of sites.filter(x=>!usedSites.has(x.id))){
  const sv=bookmarkValue(site),bm=bookmarks.find(x=>!usedBookmarks.has(x.id)&&bookmarkValue(x).url===sv.url);
  if(bm){usedBookmarks.add(bm.id);links[site.id]={bid:bm.id,site:sv,bookmark:bookmarkValue(bm)}}
  else local.push({op:'add',sid:site.id,value:sv});
 }
 for(const bm of bookmarks.filter(x=>!usedBookmarks.has(x.id))){
  const v=bookmarkValue(bm);
  if(s.sites?.some(x=>x.url===v.url&&!siteMap.has(x.id)))return conflict('URL kollidiert mit einem ausgeschlossenen Eintrag');
  remote.push({op:'add',bid:bm.id,...v});
 }
 return {links,local,remote};
}
async function bookmarkSetError(st,e,conflict=false){
 if(!st?.enabled)return;
 const message=e?.message||String(e);
 if(st.error!==message||conflict&&!st.conflict){st.error=message;if(conflict)st.conflict=true;await bookmarkWrite(st)}
}
async function bookmarkSetHealthy(st){
 const now=Date.now();if(st.error||!st.lastSync||now-st.lastSync>60000){st.error='';st.lastSync=now;await bookmarkWrite(st)}
}
async function bookmarkUpdateLocal(b,st,x){
 const fresh=await bookmarkStill(b,st);await bookmarkFolder(st);
 const site=bookmarkSource(fresh).find(y=>y.id===x.sid);
 if(x.op==='remove'?(fresh.sites?.some(y=>y.id===x.sid)||(fresh.bookmarkExcluded||[]).includes(x.sid)):!bookmarkSame(bookmarkValue(site),x.value))throw Error('Webseiten wurden geändert. Erneut abgleichen.');
 if(x.op==='add'){
  const children=await bookmarkChildren(st);
  const old=children.find(y=>bookmarkValue(y)?.url===x.value.url);
  const bm=old||await browser.bookmarks.create({parentId:st.folderId,...x.value});
  st.links[x.sid]={bid:bm.id,site:x.value,bookmark:bookmarkValue(bm)};
 }else{
  let bm;try{[bm]=await browser.bookmarks.get(x.bid)}catch{}
  if(!bm||bm.parentId!==st.folderId||!bookmarkSame(bookmarkValue(bm),x.before))throw Error('Lesezeichen wurde verschoben oder geändert. Erneut abgleichen.');
  if(x.op==='remove'){await browser.bookmarks.remove(x.bid);delete st.links[x.sid]}
  else{const updated=await browser.bookmarks.update(x.bid,x.value);st.links[x.sid]={bid:x.bid,site:x.value,bookmark:bookmarkValue(updated)}}
 }
 await bookmarkWrite(st);
}
function bookmarkBatch(ops){
 const out=[],wire=[];
 for(const o of ops){
  const {bid,...x}=o;
  const next=[...wire,x];if(next.length>20||new TextEncoder().encode(JSON.stringify({bookmarkSyncBatch:next})).length>15000)break;
  wire.push(x);out.push(o);
 }
 return {out,wire};
}
async function bookmarkSend(b,st,ops){
 const {out,wire}=bookmarkBatch(ops);if(!wire.length)throw Error('Lesezeichen-Eintrag zu groß');
 const {pendingEdit}=await browser.storage.local.get('pendingEdit');if(pendingEdit?.cid===b.cid)return;
 await bookmarkStill(b,st);
 const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
 // Store the intended operation first. A crash or uncertain reply cannot
 // turn an acknowledged add/update into an unintended deletion.
 st.pending={id,ops:out,created:Date.now()};await bookmarkWrite(st);
 try{const r=await bookmarkNative(b,'customerCollectionEdit',{snapshot:{id,kind:'sites',operation:'add',base:null,patch:{bookmarkSyncBatch:wire}}});if(r.file?.id!==id)throw Error('Unbekannte Bestätigung')}
 catch(e){if(String(e.message).includes('Eine Änderung wartet noch auf das Hauptprofil')){st.pending=null;await bookmarkWrite(st)}await bookmarkSetError(st,e);return}
}
function bookmarkAck(st,s,children){
 const sites=bookmarkSource(s),byID=new Map(sites.map(x=>[x.id,x]));
 const links={...st.links};
 for(const o of st.pending.ops){
  if(o.op==='remove'){if(byID.has(o.base.id)||(s.bookmarkExcluded||[]).includes(o.base.id))return null;delete links[o.base.id];continue}
  const sv=o.op==='add'?sites.find(x=>bookmarkValue(x).url===o.url):byID.get(o.base.id);
  if(!sv||bookmarkValue(sv).url!==o.url||o.op==='update'&&bookmarkValue(sv).title!==o.title)return null;
  // Preserve the submitted bookmark baseline even if it changed after submission.
  // The next pass handles that later change rather than overwriting it.
  links[sv.id]={bid:o.bid,site:bookmarkValue(sv),bookmark:{title:o.title,url:o.url}};
 }
 return links;
}
async function bookmarkRun(){
 let st=await bookmarkRead();if(!st?.enabled||st.conflict)return;
 try{
  const {b,s}=await bookmarkContext();if(!bookmarkMatches(st,b))return;
  const children=await bookmarkChildren(st);
  if(st.pending){
   const {file:r}=await bookmarkNative(b,'customerEditStatus');
   if(r?.id===st.pending.id&&r.status!=='saved'){
    st.pending=null;await bookmarkWrite(st);await bookmarkSetError(st,'Änderung nicht übernommen. Bitte beide Seiten prüfen und neu abgleichen.',true);return;
   }
   if(r?.id===st.pending.id&&r.status==='saved'){
    const links=bookmarkAck(st,s,children);if(!links){if(Date.now()-st.pending.created>180000)await bookmarkSetError(st,'Bestätigung erhalten, Datenstand nicht eindeutig. Bitte neu abgleichen.',true);return}
    st.links=links;st.pending=null;await bookmarkWrite(st);
   }else{
    if(Date.now()-st.pending.created>180000)await bookmarkSetError(st,'Keine Bestätigung vom Manager. Bitte Hauptprofil öffnen und neu abgleichen.',true);
    return;
   }
  }
  const plan=bookmarkPlan(st,s,children);
  if(plan.conflict){await bookmarkSetError(st,plan.conflict,true);return}
  if(JSON.stringify(st.links)!==JSON.stringify(plan.links)){st.links=plan.links;await bookmarkWrite(st)}
  // Local mutations first, then submit at most one bounded manager transaction.
  for(const x of plan.local.slice(0,20))await bookmarkUpdateLocal(b,st,x);
  if(plan.remote.length)await bookmarkSend(b,st,plan.remote);
  else if(plan.local.length<=20)await bookmarkSetHealthy(st);
 }catch(e){await bookmarkSetError(st,e)}
}
function bookmarkSchedule(){
 if(bookmarkTimer!==null)return;
 bookmarkTimer=setTimeout(()=>{bookmarkTimer=null;bookmarkSerial(bookmarkRun).catch(console.warn)},350);
}
function bookmarkObserve(){
 if(bookmarkListeners||!browser.bookmarks)return;
 bookmarkListeners=true;
 for(const k of ['onCreated','onChanged','onRemoved','onMoved'])browser.bookmarks[k]?.addListener(bookmarkSchedule);
}
async function bookmarkEnable(){
 const {b}=await bookmarkContext();let st=await bookmarkRead();
 if(bookmarkMatches(st,b)){
  await bookmarkFolder(st);
  // Re-enable without inferring deletions that occurred while disabled.
  if(!st.enabled){st.enabled=true;st.links={};st.conflict=false;st.error='';await bookmarkWrite(st)}
 }else{
  await browser.bookmarks.get('toolbar_____');
  const folder=await browser.bookmarks.create({parentId:'toolbar_____',title:bookmarkFolderTitle});
  st={cid:b.cid,scope:b.scope,folderId:folder.id,enabled:true,links:{},pending:null,conflict:false,error:'',lastSync:0};
  await bookmarkWrite(st);
 }
 bookmarkObserve();bookmarkSchedule();return bookmarkStatus(st,b);
}
async function bookmarkDisable(){
 const b=await bookmarkBinding(),st=await bookmarkRead();
 if(bookmarkMatches(st,b)&&st.enabled){st.enabled=false;await bookmarkWrite(st)}
 return bookmarkStatus(st,b);
}
async function bookmarkReset(){
 const {b}=await bookmarkContext(),st=await bookmarkRead();
 if(!bookmarkMatches(st,b)||!st.enabled)throw Error('Synchronisierung nicht aktiv');
 if(st.pending){const {file:r}=await bookmarkNative(b,'customerEditStatus');if(r?.id!==st.pending.id&&Date.now()-st.pending.created<180000)throw Error('Änderung wartet noch auf Manager')}
 // Explicit non-destructive relink: if folder was moved/deleted, make a new
 // folder. Never adopt or remove an unrelated folder with the same title.
 try{await bookmarkFolder(st)}catch{const f=await browser.bookmarks.create({parentId:'toolbar_____',title:bookmarkFolderTitle});st.folderId=f.id}
 st.links={};st.pending=null;st.conflict=false;st.error='';await bookmarkWrite(st);bookmarkSchedule();return bookmarkStatus(st,b);
}
function bookmarkImportRows(tree,st){
 const out=[],seen=new Set();
 function visit(x){
  if(x.id===st.folderId||!x.url&&x.title===bookmarkFolderTitle)return;
  const v=bookmarkValue(x);
  if(v&&!seen.has(v.url)){seen.add(v.url);out.push({id:x.id,...v})}
  for(const child of x.children||[])visit(child);
 }
 for(const root of tree)visit(root);
 return out.slice(0,500);
}
async function bookmarkImportCandidates(){
 const {b,s}=await bookmarkContext(),st=await bookmarkRead();
 if(!bookmarkMatches(st,b)||!st.enabled||st.conflict||st.pending)throw Error('Synchronisierung zuerst aktivieren und laufende Änderungen abwarten');
 const children=await bookmarkChildren(st),existing=new Set([...s.sites,...children].map(x=>bookmarkValue(x)?.url).filter(Boolean));
 return bookmarkImportRows(await browser.bookmarks.getTree(),st).filter(x=>!existing.has(x.url));
}
async function bookmarkImport(ids){
 const {b,s}=await bookmarkContext(),st=await bookmarkRead();
 if(!bookmarkMatches(st,b)||!st.enabled||st.conflict||st.pending)throw Error('Synchronisierung nicht bereit');
 if(!Array.isArray(ids)||ids.length>120||ids.some(x=>typeof x!=='string'))throw Error('Ungültige Auswahl');
 const candidates=await bookmarkImportCandidates(),selected=candidates.filter(x=>ids.includes(x.id));
 if(selected.length!==new Set(ids).size)throw Error('Auswahl wurde geändert. Bitte erneut auswählen.');
 const existing=await bookmarkChildren(st);
 const urls=new Set([...s.sites,...existing].map(x=>bookmarkValue(x)?.url).filter(Boolean));
 if(urls.size+selected.length>120)throw Error('Maximal 120 Webseiten in dieser Kundenansicht');
 for(const x of selected){await bookmarkStill(b,st);await bookmarkFolder(st);if(!urls.has(x.url)){await browser.bookmarks.create({parentId:st.folderId,title:x.title,url:x.url});urls.add(x.url)}}
 bookmarkSchedule();return selected.length;
}
browser.runtime.onMessage.addListener(m=>{
 if(!m||typeof m.action!=='string'||!m.action.startsWith('bookmarkSync'))return;
 return bookmarkSerial(async()=>{
  switch(m.action){
   case 'bookmarkSyncStatus':{const b=await bookmarkBinding();return bookmarkStatus(await bookmarkRead(),b)}
   case 'bookmarkSyncEnable':return bookmarkEnable();
   case 'bookmarkSyncDisable':return bookmarkDisable();
   case 'bookmarkSyncReset':return bookmarkReset();
   case 'bookmarkSyncImportList':return bookmarkImportCandidates();
   case 'bookmarkSyncImport':return bookmarkImport(m.ids);
   case 'bookmarkSyncNow':await bookmarkRun();return bookmarkStatus(await bookmarkRead(),await bookmarkBinding());
   default:throw Error('Unbekannte Lesezeichen-Aktion');
  }
 }).then(value=>({ok:true,value}),e=>({ok:false,error:e.message}));
});
browser.alarms.create('clientoraBookmarkSync',{periodInMinutes:1});
browser.alarms.onAlarm.addListener(a=>{if(a.name==='clientoraBookmarkSync')bookmarkSchedule()});
browser.permissions.onAdded?.addListener(p=>{if(p.permissions?.includes('bookmarks')){bookmarkObserve();bookmarkSchedule()}});
browser.permissions.onRemoved?.addListener(p=>{if(p.permissions?.includes('bookmarks'))bookmarkSchedule()});
browser.storage.onChanged.addListener((c,area)=>{if(area==='local'&&(c.binding||c.pendingEdit))bookmarkSchedule()});
browser.permissions.contains(bookmarkPermission).then(granted=>{if(granted){bookmarkObserve();bookmarkSchedule()}}).catch(()=>{});
