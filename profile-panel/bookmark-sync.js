'use strict';
// Optional, customer-scoped direct toolbar sync. Existing unrelated toolbar
// bookmarks are excluded at activation; only linked/new/explicitly imported
// entries participate. Migration preserves bookmark IDs and never removes a tree.
const bookmarkHost='com.clientora.profileviewer';
const bookmarkStore='clientoraBookmarkSync';
const bookmarkPermission={permissions:['bookmarks']};
const bookmarkFolderTitle='Clientora'; // legacy folder name, not created anymore
const bookmarkToolbar='toolbar_____';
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
 if(!f||f.url||f.type==='separator'||st.folderId!==bookmarkToolbar&&f.parentId!==bookmarkToolbar)throw Error('Lesezeichen-Speicher fehlt oder wurde verschoben. Keine Einträge gelöscht.');
 return f;
}
function bookmarkToolbarScope(st,s,children){
 const ignored=new Set(st.ignored||[]),linked=new Set(Object.values(st.links||{}).map(x=>x.bid));
 const urls=new Set(bookmarkSource(s).map(x=>bookmarkValue(x).url));
 return children.filter(x=>linked.has(x.id)||bookmarkValue(x)&&(!ignored.has(x.id)||urls.has(bookmarkValue(x).url)));
}
async function bookmarkChildren(st,s){
 await bookmarkFolder(st);
 const children=await browser.bookmarks.getChildren(st.folderId);
 if(st.folderId!==bookmarkToolbar)return children;
 const ids=new Set(children.map(x=>x.id));
 // Moving a linked bookmark into another folder is not a deletion.
 for(const l of Object.values(st.links||{}))if(!ids.has(l.bid)){
  let found;try{[found]=await browser.bookmarks.get(l.bid)}catch{}
  if(found)throw Error('Verknüpftes Lesezeichen wurde verschoben. Bitte zurück in die Symbolleiste verschieben oder neu abgleichen.');
 }
 return bookmarkToolbarScope(st,s,children);
}
async function bookmarkMigrate(b,st,s){
 if(st.folderId===bookmarkToolbar&&!st.legacyFolderId)return st;
 if(st.folderId!==bookmarkToolbar){
  await bookmarkFolder(st);
  const old=st.folderId,toolbar=await browser.bookmarks.getChildren(bookmarkToolbar);
  st.ignored=toolbar.map(x=>x.id);
  st.legacyFolderId=old;st.folderId=bookmarkToolbar;await bookmarkWrite(st);
 }
 // Persist the legacy ID before moving; retries are idempotent.
 await bookmarkStill(b,st);
 let folder;try{[folder]=await browser.bookmarks.get(st.legacyFolderId)}catch{}
 if(folder){
  if(folder.url||folder.parentId!==bookmarkToolbar)throw Error('Alter Clientora-Ordner wurde verschoben. Bitte manuell prüfen.');
  const children=await browser.bookmarks.getChildren(folder.id),toolbar=await browser.bookmarks.getChildren(bookmarkToolbar);
  const urls=new Set(toolbar.map(x=>bookmarkValue(x)?.url).filter(Boolean));
  for(const x of children){
   const v=bookmarkValue(x);
   if(v&&urls.has(v.url))throw Error('Doppelte URL in der Symbolleiste und im alten Clientora-Ordner. Bitte prüfen.');
   if(v)urls.add(v.url);
  }
  for(const x of children){
   if(!bookmarkValue(x))continue;
   await bookmarkStill(b,st);
   const [current]=await browser.bookmarks.get(x.id);
   if(current.parentId!==folder.id||!bookmarkSame(bookmarkValue(current),bookmarkValue(x)))throw Error('Lesezeichen wurde geändert. Erneut abgleichen.');
   await browser.bookmarks.move(x.id,{parentId:bookmarkToolbar});
  }
  // Non-web bookmarks and nested folders are deliberately left untouched.
  await bookmarkStill(b,st);
  const [lastFolder]=await browser.bookmarks.get(folder.id);
  if(lastFolder.parentId!==bookmarkToolbar||lastFolder.url)throw Error('Alter Clientora-Ordner wurde verschoben. Bitte manuell prüfen.');
  if(!(await browser.bookmarks.getChildren(folder.id)).length)await browser.bookmarks.remove(folder.id);
 }else{
  // If the old folder disappeared during migration, do not infer deletion.
  const ids=new Set((await browser.bookmarks.getChildren(bookmarkToolbar)).map(x=>x.id));
  if(Object.values(st.links||{}).some(x=>!ids.has(x.bid)))throw Error('Alter Clientora-Ordner fehlt. Verknüpfungen manuell prüfen.');
 }
 delete st.legacyFolderId;await bookmarkWrite(st);return st;
}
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
 if(duplicate(sites)||duplicate(bookmarks))return conflict('Doppelte URL in synchronisierten Lesezeichen oder in Webseiten. Bitte Duplikate prüfen.');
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
  const children=await bookmarkChildren(st,fresh);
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
  await bookmarkMigrate(b,st,s);
  const children=await bookmarkChildren(st,s);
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
 const {b,s}=await bookmarkContext();let st=await bookmarkRead();
 if(bookmarkMatches(st,b)){
  // Re-enable without inferring deletions that occurred while disabled.
  if(!st.enabled){
   if(st.pending)throw Error('Ausstehende Änderung zuerst im Hauptprofil prüfen.');
   st.enabled=true;st.links={};st.conflict=false;st.error='';
   if(st.folderId===bookmarkToolbar&&!st.legacyFolderId)st.ignored=(await browser.bookmarks.getChildren(bookmarkToolbar)).map(x=>x.id);
   await bookmarkWrite(st);
  }
 }else{
  await browser.bookmarks.get(bookmarkToolbar);
  const children=await browser.bookmarks.getChildren(bookmarkToolbar);
  st={cid:b.cid,scope:b.scope,folderId:bookmarkToolbar,ignored:children.map(x=>x.id),enabled:true,links:{},pending:null,conflict:false,error:'',lastSync:0};
  await bookmarkWrite(st);
 }
 await bookmarkMigrate(b,st,s);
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
 // Non-destructive relink, without inferring deletion from a missing folder.
 if(st.folderId!==bookmarkToolbar||st.legacyFolderId)await bookmarkMigrate(b,st);
 const children=await browser.bookmarks.getChildren(bookmarkToolbar);
 const previouslyIgnored=new Set(st.ignored||[]);
 st.ignored=children.filter(x=>previouslyIgnored.has(x.id)).map(x=>x.id);
 st.links={};st.pending=null;st.conflict=false;st.error='';await bookmarkWrite(st);bookmarkSchedule();return bookmarkStatus(st,b);
}
function bookmarkImportRows(tree,st){
 const out=[],seen=new Set();
 function visit(x){
  if(x.id===st.legacyFolderId||st.folderId!==bookmarkToolbar&&x.id===st.folderId||!x.url&&x.title===bookmarkFolderTitle)return;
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
 await bookmarkMigrate(b,st,s);
 const children=await bookmarkChildren(st,s),existing=new Set([...s.sites,...children].map(x=>bookmarkValue(x)?.url).filter(Boolean));
 return bookmarkImportRows(await browser.bookmarks.getTree(),st).filter(x=>!existing.has(x.url));
}
async function bookmarkImport(ids){
 const {b,s}=await bookmarkContext(),st=await bookmarkRead();
 if(!bookmarkMatches(st,b)||!st.enabled||st.conflict||st.pending)throw Error('Synchronisierung nicht bereit');
 if(!Array.isArray(ids)||ids.length>120||ids.some(x=>typeof x!=='string'))throw Error('Ungültige Auswahl');
 const candidates=await bookmarkImportCandidates(),selected=candidates.filter(x=>ids.includes(x.id));
 if(selected.length!==new Set(ids).size)throw Error('Auswahl wurde geändert. Bitte erneut auswählen.');
 const existing=await bookmarkChildren(st,s);
 const urls=new Set([...s.sites,...existing].map(x=>bookmarkValue(x)?.url).filter(Boolean));
 if(urls.size+selected.length>120)throw Error('Maximal 120 Webseiten in dieser Kundenansicht');
 for(const x of selected){
  await bookmarkStill(b,st);await bookmarkFolder(st);
  if(!urls.has(x.url)){
   const [source]=await browser.bookmarks.get(x.id);
   if(!bookmarkSame(bookmarkValue(source),x))throw Error('Auswahl wurde geändert. Bitte erneut auswählen.');
   const direct=(await browser.bookmarks.getChildren(bookmarkToolbar)).filter(y=>bookmarkValue(y)?.url===x.url);
   if(direct.length>1)throw Error('Doppelte URL in der Symbolleiste. Bitte prüfen.');
   if(direct.length){st.ignored=(st.ignored||[]).filter(id=>id!==direct[0].id);await bookmarkWrite(st)}
   else await browser.bookmarks.create({parentId:bookmarkToolbar,title:x.title,url:x.url});
   urls.add(x.url);
  }
 }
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
