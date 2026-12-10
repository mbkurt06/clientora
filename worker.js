/* Shared civil clock: stored timestamps remain absolute. */
let clientClockMode='berlin';
function setClientClock(mode){clientClockMode=mode==='local'?'local':'berlin'}
function clientTimeZone(){return clientClockMode==='local'?(new Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'):'Europe/Berlin'}
const clockFormatters=new Map();
function clockCivil(value=Date.now()){
 const instant=new Date(value);if(!Number.isFinite(+instant))throw Error('Invalid date');
 const zone=clientTimeZone();if(!clockFormatters.has(zone))clockFormatters.set(zone,new Intl.DateTimeFormat('en-GB',{timeZone:zone,calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}));
 const parts=Object.fromEntries(clockFormatters.get(zone).formatToParts(instant).filter(p=>p.type!=='literal').map(p=>[p.type,+p.value]));
 const d=new Date(0);d.setUTCFullYear(parts.year,parts.month-1,parts.day);d.setUTCHours(parts.hour,parts.minute,parts.second,instant.getUTCMilliseconds());return d;
}
function clockResolve(wall,allowGap=false){
 const target=+wall;if(!Number.isFinite(target))throw Error('Invalid date');
 const offsets=new Set([-36,0,36].map(h=>{const sample=target+h*3600000;return +clockCivil(sample)-sample}));
 let best=Infinity,forward=Infinity,deltaMin=Infinity;
 for(const offset of offsets){const candidate=target-offset,delta=+clockCivil(candidate)-target;if(delta===0)best=Math.min(best,candidate);else if(delta>0&&delta<deltaMin){forward=candidate;deltaMin=delta}}
 if(Number.isFinite(best))return best;
 if(allowGap&&Number.isFinite(forward))return forward;
 throw Error('Invalid local time');
}
function clockInputString(value){return clockCivil(value).toISOString().slice(0,16)}
function clockInput(value,previous){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))throw Error('Invalid date');
 const wall=new Date(value+':00.000Z');if(!Number.isFinite(+wall)||wall.toISOString().slice(0,16)!==value)throw Error('Invalid date');
 if(Number.isFinite(previous)&&clockInputString(previous)===value)return previous;
 return clockResolve(wall);
}
function clockDayKey(value=Date.now()){return clockCivil(value).toISOString().slice(0,10)}
function clockDate(year,month,day,hour=0,minute=0){const wall=new Date(0);wall.setUTCFullYear(year,month,day);wall.setUTCHours(hour,minute,0,0);return new Date(clockResolve(wall,true))}
function clockAddDays(value,n){const d=clockCivil(value);d.setUTCDate(d.getUTCDate()+n);return new Date(clockResolve(d,true))}
function clockDayStart(value=Date.now()){const d=clockCivil(value);return clockDate(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())}
function clockFormat(value,locale,options={}){return new Intl.DateTimeFormat(locale,{...options,timeZone:clientTimeZone()}).format(new Date(value))}
function clockTime(value,locale){return clockFormat(value,locale,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}
function clockRepeat(value,repeat){
 const d=clockCivil(value),orig=d.getUTCDate();
 if(repeat==='daily')d.setUTCDate(orig+1);
 else if(repeat==='weekly')d.setUTCDate(orig+7);
 else if(repeat==='monthly'){d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);const last=new Date(+d);last.setUTCMonth(last.getUTCMonth()+1,0);d.setUTCDate(Math.min(orig,last.getUTCDate()))}
 else if(repeat==='yearly')d.setUTCFullYear(d.getUTCFullYear()+1);
 else return null;
 return clockResolve(d,true);
}
/* End shared civil clock. */

/* Clientora customer container colors: stable, shared palette. */
const CLIENT_COLORS=Object.freeze({"blue":"#37adff","orange":"#ff9f00","turquoise":"#00c79a","purple":"#af51f5","green":"#51cd00","red":"#ff613d","pink":"#ff4bda","yellow":"#ffcb00"});
function validClientColor(color){return typeof color==='string'&&Object.hasOwn(CLIENT_COLORS,color)}
function chooseClientColor(clients,legacy){
 const counts=Object.fromEntries(Object.keys(CLIENT_COLORS).map(k=>[k,0]));
 for(const c of clients)if(!c.archived&&validClientColor(c.containerColor))counts[c.containerColor]++;
 const min=Math.min(...Object.values(counts)),available=Object.keys(counts).filter(k=>counts[k]===min);
 if(typeof legacy==='string'&&/^#[0-9a-f]{6}$/i.test(legacy)&&legacy.toLowerCase()!=='#4f46e5'){
  const rgb=v=>[1,3,5].map(i=>parseInt(v.slice(i,i+2),16)),target=rgb(legacy),distance=k=>rgb(CLIENT_COLORS[k]).reduce((sum,v,i)=>sum+(v-target[i])**2,0);
  available.sort((a,b)=>distance(a)-distance(b));
 }
 return available[0];
}
function ensureClientColors(clients){
 let changed=false;
 // Existing explicit choices are retained. Missing legacy colors are assigned
 // in customer-number order, active customers before archived ones.
 for(const c of [...clients].sort((a,b)=>Number(!!a.archived)-Number(!!b.archived)||(Number(a.number)||0)-(Number(b.number)||0))){
  if(!validClientColor(c.containerColor)){c.containerColor=chooseClientColor(clients,c.color);changed=true}
  if(c.color!==CLIENT_COLORS[c.containerColor]){c.color=CLIENT_COLORS[c.containerColor];changed=true}
 }
 return changed;
}
/* End Clientora customer container colors. */


const BASE={clients:[],next:1,settings:{viewMode:'lite',lang:'de',theme:'auto',clockMode:'berlin',detail:'sameTab',panel:true,autoBackupEnabled:false,customerReports:true,downloads:'auto',relative:false,dashboardView:'today',notificationsEnabled:false,notifyAppointments:true,notifyTasks:true,notifyStandalone:true,backgroundNotifications:false},siteGroups:[],vault:null,history:[],trash:[]};
let queue=Promise.resolve();
const run=f=>{const p=queue.then(f);queue=p.catch(console.error);return p};
async function state(){const {data}=await chrome.storage.local.get('data');const s={...BASE,...data,settings:{...BASE.settings,...data?.settings}};let changed=false;if(s.settings.viewMode!=='lite'||s.settings.detail!=='sameTab'||s.settings.panel!==true||s.settings.notificationsEnabled!==false||s.settings.backgroundNotifications!==false){s.settings.viewMode='lite';s.settings.detail='sameTab';s.settings.panel=true;s.settings.notificationsEnabled=false;s.settings.backgroundNotifications=false;changed=true}setClientClock(s.settings.clockMode);if(!s.germanContentMigrated){if(!data?.settings?.lang||data.settings.lang==='auto')s.settings.lang='de';changed=true}if(!s.demoInitialized){s.demoInitialized=true;changed=true}if(!s.siteLibraryInitialized||!Array.isArray(s.siteGroups)||!s.defaultFieldsMigrated||!s.templatePresetsInitialized||!Array.isArray(s.defaultFields)||s.clients.some(c=>!Array.isArray(c.fields)||!Array.isArray(c.documents)||typeof c.firstName!=='string'||typeof c.lastName!=='string'||!Array.isArray(c.emails)||!Array.isArray(c.phones)))changed=true;if(ensureClientColors(s.clients))changed=true;upgradeSchema(s);if(!s.germanContentMigrated){migrateGermanContent(s);s.germanContentMigrated=true;changed=true}if(changed)await save(s);return s}
async function maps(){return {}}
async function save(s,publish=true){
 setClientClock(s.settings.clockMode);ensureClientColors(s.clients);
 const previous=(await chrome.storage.local.get('data')).data;
 const retire=s.settings.backgroundNotifications===true||previous?.settings?.backgroundNotifications===true||previous?.notificationShutdownPending===true||s.notificationShutdownPending===true;
 s.settings.notificationsEnabled=false;s.settings.backgroundNotifications=false;
 if(retire){try{await disableLegacyNotifications(s);delete s.notificationShutdownPending}catch(e){console.warn('Clientora old notification shutdown:',e.message);s.notificationShutdownPending=true}}
 await chrome.storage.local.set({data:s});
 if(globalThis.CLIENTORA_FIREFOX){const old=new Map((previous?.clients||[]).map(c=>[c.id,c]));const changed=s.clients.filter(c=>{const p=old.get(c.id);return !p||p.name!==c.name||p.containerColor!==c.containerColor||p.color!==c.color});if(changed.length)try{await ffSyncClientContainers(changed)}catch(e){console.warn('Clientora container colors:',e.message)}}
 if(publish)try{await publishBoundViews(s)}catch(e){console.warn('Clientora Hub:',e.message)}
}
const id=()=>crypto.randomUUID();
function log(s,cid,text){s.history.unshift({id:id(),cid,text,at:Date.now()});s.history=s.history.slice(0,3000)}
const clean=s=>String(s).normalize('NFKD').replace(/[^\p{L}\p{N}_-]+/gu,'_').replace(/^_+|_+$/g,'').slice(0,70)||'Client';
const urlOK=u=>{try{return ['http:','https:'].includes(new URL(u).protocol)}catch{return false}};
const client=(s,cid)=>{const c=s.clients.find(x=>x.id===cid);if(!c)throw Error('Client not found');return c};
const allowed=['tasks','notes','sites','credentials','documents'];

const fieldTypes=['text','textarea','date','number','email','tel','url'];
const standardFields=[['birthDate','date'],['nationality','text'],['maritalStatus','text'],['preferredLanguage','text'],['occupation','text'],['contactPreference','text']];
const norm=v=>String(v||'').trim().normalize('NFKC').toLowerCase();
const requiredText=(v,max=300)=>{const t=String(v||'').trim();if(!t||t.length>max)throw Error('Invalid name or title');return t};
function fieldDef(x){return {label:requiredText(x.label,100),type:fieldTypes.includes(x.type)?x.type:'text'}}
function appendField(a,x,withValue=false){const d=fieldDef(x);let old=a.find(y=>norm(y.label)===norm(d.label));if(!old){old={id:id(),...d,...(withValue?{value:''}:{})};a.push(old)}return old}
/* Keep legacy primary fields for existing integrations and backup compatibility. */
function splitClientName(name){const parts=String(name??'').trim().split(/\s+/).filter(Boolean);return parts.length>1?[parts.slice(0,-1).join(' '),parts.at(-1)]:[parts[0]||'','']}
function contactValues(value){return [...new Set((Array.isArray(value)?value:[value]).map(x=>String(x??'').trim()).filter(Boolean))]}
function normalizeClientContacts(c){
 if(typeof c.firstName!=='string'||typeof c.lastName!=='string'){[c.firstName,c.lastName]=splitClientName(c.name)}
 for(const [key,plural] of [['email','emails'],['phone','phones']]){c[plural]=contactValues(Array.isArray(c[plural])?c[plural]:c[key]);c[key]=c[plural][0]||''}
 return c
}
function applyClientContactPatch(c,p){
 normalizeClientContacts(c);
 if(Object.hasOwn(p,'firstName')||Object.hasOwn(p,'lastName')){
  const first=String(p.firstName??c.firstName).trim(),last=String(p.lastName??c.lastName).trim(),name=[first,last].filter(Boolean).join(' ');
  if(!name)throw Error('Name required');c.firstName=first;c.lastName=last;c.name=name;
 }else if(Object.hasOwn(p,'name')){const name=String(p.name??'').trim();if(!name)throw Error('Name required');c.name=name;[c.firstName,c.lastName]=splitClientName(name)}
 for(const [key,plural] of [['email','emails'],['phone','phones']]){
  if(Object.hasOwn(p,plural)){if(!Array.isArray(p[plural])||p[plural].some(x=>typeof x!=='string'))throw Error('Invalid item');c[plural]=contactValues(p[plural])}
  else if(Object.hasOwn(p,key))c[plural]=contactValues([p[key],...c[plural].slice(1)]);
  c[key]=c[plural][0]||'';
 }
 return c
}
function normalizeClient(c){normalizeClientContacts(c);c.activities=Array.isArray(c.activities)?c.activities:[];c.fields=Array.isArray(c.fields)?c.fields:[];c.documents=Array.isArray(c.documents)?c.documents:[];c.folders=Array.isArray(c.folders)?c.folders:[];return c}
const uiText=(l,en,de,tr)=>{if(l==='auto')l=(chrome.i18n?.getUILanguage?.()||'de').slice(0,2);return l==='en'?en:l==='tr'?tr:de};
function upgradeSchema(s){
 initSiteLibrary(s);
 s.defaultFields=Array.isArray(s.defaultFields)?s.defaultFields:[];
 if(!s.defaultFieldsMigrated){for(const [label,type] of standardFields)appendField(s.defaultFields,{label,type});for(const c of [...s.clients,...(s.trash||[]).filter(x=>x.kind==='client').map(x=>x.item)]){normalizeClient(c);for(const [label,type] of standardFields)appendField(c.fields,{label,type},true)}s.defaultFieldsMigrated=true}
 // Keep stored templates and customer records for backup and report compatibility.
 // Existing retired-module data is preserved verbatim.
 s.templatePresetsInitialized=true;
 for(const c of s.clients)normalizeClient(c);
 return s;
}
/* Explicit customer-data reset; preserve the website catalogue and public saved URLs. */
function resetCustomerData(s){
 const customers=[...s.clients,...s.trash.filter(x=>x.kind==='client').map(x=>x.item)];
 for(const c of customers)for(const site of c.sites||[])collectClientWebsite(s,site);
 for(const entry of s.trash)if(entry.kind==='sites'&&entry.item)collectClientWebsite(s,entry.item);
 const count=s.clients.length;
 s.clients=[];s.trash=[];s.history=[];if(Object.hasOwn(s,'templates'))s.templates=[];s.activityTypes=[];
 s.defaultFields=[];for(const [label,type] of standardFields)appendField(s.defaultFields,{label,type});
 s.defaultFieldsMigrated=true;s.demoInitialized=true;s.demoTasksReduced=true;s.templatePresetsInitialized=true;
 // Do not reuse existing on-disk customer numbers/folders or change settings and vault keys.
 return {removed:count};
}

// Migration only: deactivate any schedule created by an old Full-mode release.
async function disableLegacyNotifications(s){
 const key='clientoraNotificationOwner';
 let owner=(await chrome.storage.local.get(key))[key];
 if(typeof owner!=='string'||!markerLike(owner)){owner=crypto.randomUUID();await chrome.storage.local.set({[key]:owner})}
 const reply=await chrome.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'notificationSync',notification:{owner,enabled:false,automatic:false,lang:s.settings.lang,items:[]}});
 if(!reply?.ok||!reply.notification||reply.notification.enabled===true)throw Error(reply?.error||'notificationHelperUnavailable');
}
function markerLike(v){return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)}
async function retryLegacyNotificationShutdown(){if((await chrome.storage.local.get('clientoraCompanion')).clientoraCompanion)return;const s=await state();if(s.notificationShutdownPending===true)await save(s)}
async function panelCustomerTab(){return false}
async function openDashboard(cid=''){return chrome.tabs.create({url:chrome.runtime.getURL('index.html')+(cid?'#'+encodeURIComponent(cid):'')})}
// Workspace deduplication is independent of credential-origin security checks.
// Only explicitly saved websites are opened. Previous browsing sessions are ignored.
// Reorder by stable site ID, not by an index supplied by a potentially stale panel.
function moveClientSite(c,itemId,direction){
 if(!c||c.archived||!Array.isArray(c.sites))throw Error('Workspace mismatch');
 if(direction!==-1&&direction!==1)throw Error('Invalid item');
 const i=c.sites.findIndex(x=>x.id===itemId);if(i<0)throw Error('Item not found');
 const j=i+direction;if(j<0||j>=c.sites.length)return false;
 [c.sites[i],c.sites[j]]=[c.sites[j],c.sites[i]];return true;
}
function reorderClientSite(c,itemId,targetId,after=false){
 if(!c||c.archived||!Array.isArray(c.sites))throw Error('Workspace mismatch');
 const from=c.sites.findIndex(x=>x.id===itemId),to=c.sites.findIndex(x=>x.id===targetId);
 if(from<0||to<0)throw Error('Item not found');
 if(from===to)return false;
 const destination=to+(after?1:0)-(from<to?1:0);
 if(destination===from)return false;
 const [item]=c.sites.splice(from,1);c.sites.splice(destination,0,item);return true;
}
function workspaceURLs(c,startupOnly=false){
 const seen=new Set(),urls=[];
 for(const item of c.sites||[]){
  if(startupOnly&&item.openOnStartup===false)continue;
  try{
   const u=new URL(item.url);
   if(!['http:','https:'].includes(u.protocol)||u.username||u.password||seen.has(u.href))continue;
   seen.add(u.href);urls.push(u.href);
  }catch{}
 }
 return urls;
}
// User-triggered fictional records only. Repeated clicks fill missing slots,
// never replace real customers or existing demo edits.
async function addTestCustomers(s){
 const topics=[
  ['Anna','Weber','Wohnungssuche','Mietvertrag prüfen','Wohnungsangebot vergleichen','Mietvertrag','Wohnungsbesichtigung'],
  ['Thomas','Fischer','Arbeitsuche','Lebenslauf aktualisieren','Bewerbung prüfen','Lebenslauf','Bewerbungsunterlagen'],
  ['Julia','Schneider','Unterlagenprüfung','Dokumente sortieren','Fehlende Angaben prüfen','Ausweiskopie','Antragsformular'],
  ['Michael','Hoffmann','Allgemeine Beratung','Checkliste vorbereiten','Rückfrage dokumentieren','Nachweis','Gesprächsnotiz'],
  ['Daniel','Wagner','Antragsübersicht','Bearbeitungsstand prüfen','Rückmeldung erfassen','Antrag','Bestätigung']
 ];
 const added=[],now=Date.now();
 let key=null;if(!s.vault)await switchVaultMode(s,'local');if(Vault.modeOf(s.vault)==='local')key=await Vault.openKey(s.vault);
 for(const [i,[first,last,subject,task1,task2,doc1,doc2]] of topics.entries()){
  const demoKey='clientora-test-v1-'+(i+1);
  if(s.clients.some(c=>c.demoKey===demoKey)||s.trash.some(x=>x.kind==='client'&&x.item?.demoKey===demoKey))continue;
  const number=s.next++,firstName='TEST '+first,lastName=last,name=firstName+' '+lastName;
  const item=(title,extra={})=>({id:id(),title,created:now,...extra});
  const c={id:id(),number,name,firstName,lastName,folder:String(number).padStart(6,'0')+'_'+clean(name),email:'test'+(i+1)+'@example.invalid',emails:['test'+(i+1)+'@example.invalid'],phones:[],phone:'',street:'',postalCode:'',city:'',country:'',status:'active',tags:'TEST',info:'Fiktiver Testkunde – keine echte Person. '+subject,favorite:false,archived:false,demo:true,demoKey,created:now,lastTabs:[],tasks:[item(task1,{description:'Simulierte Aufgabe',status:'todo',priority:'normal',due:now+(i+1)*86400000}),item(task2,{description:'Nur Testdaten',status:'done',priority:'normal',completed:now,due:null})],notes:[item('Erstgespräch',{description:'Fiktiver Vorgang: '+subject+'. Keine echte Anfrage.'}),item('Testnotiz',{description:'Panel-Bearbeitung und Synchronisierung prüfen.'})],documents:[item(doc1,{status:'missing',description:'Fiktive Unterlage'}),item(doc2,{status:'received',description:'Test – Prüfung'}),item('Checkliste',{status:'verified',description:'Test – erledigt'})],sites:[item('Beispiel-Webseite',{url:'https://example.com/',description:'Öffentliche Beispielseite',openOnStartup:false}),item('Test-Webseite',{url:'https://example.org/',description:'Keine echten Zugangsdaten',openOnStartup:false})],credentials:[]};
  c.containerColor=chooseClientColor(s.clients);c.color=CLIENT_COLORS[c.containerColor];normalizeClient(c);for(const x of s.defaultFields)appendField(c.fields,x,true);
  if(key)c.credentials.push({id:id(),created:now,...await Vault.encryptWith(key,{title:'Testzugang',origin:'',user:c.email,password:'DEMO-ONLY-'+(i+1),passwordHistory:[]},c.id)});
  s.clients.push(c);log(s,c.id,'Testkunde erstellt');added.push(c.id);
 }
 return added;
}
async function dispatch(q){if(q.type==='profilePoll'){await processProfileEdits(true);return true}if((await chrome.storage.local.get('clientoraCompanion')).clientoraCompanion)throw Error('Companion profile: use the scoped customer view');if(q.type==='hubPublishView'){const s=await state(),local=await chrome.storage.local.get('clientoraHubBindings'),binding=local.clientoraHubBindings?.[q.cid];if(!binding?.token||binding.marker!==q.marker||JSON.stringify(binding.parts)!==JSON.stringify(q.parts))throw Error('Profile connection unavailable');const snapshot=await profileSnapshot(s,q.cid,binding.token);if(snapshot.archived)throw Error('Client unavailable');const result=await chrome.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'hubPublish',clientId:q.cid,marker:q.marker,parts:q.parts,snapshot});if(!result?.ok)throw Error(result?.error||'Hub unavailable');hubPublished.set(q.cid,JSON.stringify(snapshot));return true}if(q.type==='get')return state();if(q.type==='workspaceSaveSite')return workspaceSaveSite(q.windowId,q.cid,q.url,q.title,q.openOnStartup);if(q.type==='ffNewTab')throw Error('No customer profile bound');if(q.type==='context')return null;const s=await state();let c=q.cid?client(s,q.cid):null;let result;
switch(q.type){case 'addTestCustomers':{if(q.confirmed!==true)throw Error('Permission denied');result=await addTestCustomers(s);break}case 'resetCustomerData':{if(q.confirmed!==true)throw Error('Permission denied');result=resetCustomerData(s);break}
case 'create':{const name=(Object.hasOwn(q,'firstName')||Object.hasOwn(q,'lastName'))?[String(q.firstName??'').trim(),String(q.lastName??'').trim()].filter(Boolean).join(' '):String(q.name||'').trim();if(!name)throw Error('Name required');const number=s.next++;c={id:id(),number,name,folder:String(number).padStart(6,'0')+'_'+clean(name),email:String(q.email||''),phone:String(q.phone||''),street:String(q.street||''),postalCode:String(q.postalCode||''),city:String(q.city||''),country:String(q.country||''),status:'active',tags:'',info:'',favorite:false,archived:false,tasks:[],notes:[],sites:[],credentials:[],lastTabs:[],created:Date.now()};c.containerColor=chooseClientColor(s.clients);c.color=CLIENT_COLORS[c.containerColor];normalizeClient(c);applyClientContactPatch(c,q);for(const x of s.defaultFields)appendField(c.fields,x,true);s.clients.push(c);log(s,c.id,'Kunde erstellt');result=c;break}
case 'edit':if(Object.hasOwn(q.patch,'containerColor')){if(!validClientColor(q.patch.containerColor))throw Error('Invalid item');c.containerColor=q.patch.containerColor;c.color=CLIENT_COLORS[c.containerColor]}applyClientContactPatch(c,q.patch);for(const k of ['street','postalCode','city','country','status','tags','info','favorite','archived','restore'])if(Object.hasOwn(q.patch,k))c[k]=q.patch[k];log(s,c.id,'Kundendaten geändert');break;
case 'openCustomerProfile':{
 const m=q.message;if(!c||c.archived||m?.action!=='openProfile'||m.clientId!==c.id||!Array.isArray(m.parts)||m.parts.length!==2||m.parts[1]!==c.folder)throw Error('Client unavailable');
 const r=await chrome.runtime.sendNativeMessage('com.clientora.profilemanager',m);if(!r?.ok)throw Error(r?.error||'Helper unavailable');return r;
}
case 'deleteCustomerProfile':{
 if(!c||q.confirmed!==true||!Array.isArray(q.parts)||q.parts.length!==2||!['Kunden','Musteriler'].includes(q.parts[0])||q.parts[1]!==c.folder)throw Error('Permission denied');
 const local=await chrome.storage.local.get('clientoraHubBindings'),bindings=local.clientoraHubBindings||{},binding=bindings[c.id];
 if(binding&&(binding.marker!==q.marker||JSON.stringify(binding.parts)!==JSON.stringify(q.parts)))throw Error('Profile connection unavailable');
 const r=await chrome.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'deleteProfile',marker:q.marker,parts:q.parts,clientId:c.id,recursive:true});
 if(!r?.ok)throw Error(r?.error||'Helper unavailable');
 // Remove the record only after the native profile deletion succeeds. Preserve
 // documents on disk, historic backups and the shared website library.
 for(const site of c.sites||[])collectClientWebsite(s,site);
 s.clients=s.clients.filter(x=>x.id!==c.id);
 s.history=s.history.filter(x=>x.cid!==c.id);
 s.trash=s.trash.filter(x=>x.cid!==c.id&&!(x.kind==='client'&&x.item?.id===c.id));
 delete bindings[c.id];await chrome.storage.local.set({clientoraHubBindings:bindings});hubPublished.delete(c.id);
 result=true;break;
}
case 'archiveClient':case 'deleteClient':{if(!c.archived){c.archived=true;c.archivedAt=Date.now();log(s,c.id,'Kunde archiviert');}break}
case 'reactivateClient':{if(c.archived){c.archived=false;c.reactivatedAt=Date.now();if(c.status==='done')c.status='active';log(s,c.id,'Kunde reaktiviert');}break}
case 'fieldValues':{if(!Array.isArray(q.values))throw Error('Invalid field values');for(const x of q.values){const field=c.fields.find(y=>y.id===x.id);if(!field)throw Error('Field not found');field.value=String(x.value??'').slice(0,20000)}log(s,c.id,'Kundenfelder aktualisiert');break}
case 'restoreTrash':{const t=s.trash[q.index];if(!t)break;if(t.kind==='client'){if(!s.clients.some(x=>x.id===t.item.id))s.clients.push(normalizeClient(t.item))}else{if(!allowed.includes(t.kind))throw Error('Legacy collection is read-only');const target=client(s,t.cid);target[t.kind].push(t.item)}s.trash.splice(q.index,1);break}
case 'add':case 'update':case 'remove':{if(!allowed.includes(q.kind))throw Error('Invalid collection');if(q.kind==='credentials'&&q.type!=='remove'&&(!s.vault||q.vaultRevision!==Vault.revisionOf(s.vault)))throw Error('vaultChanged');const a=c[q.kind];let historyItem=q.item;if(q.type==='add'){const item={...q.item,id:id(),created:Date.now()};if(q.kind==='sites'){item.url=cleanWorkspaceURL(item.url);item.openOnStartup=item.openOnStartup!==false;const previous=a.find(x=>{try{return cleanWorkspaceURL(x.url)===item.url}catch{return false}});if(previous){collectClientWebsite(s,previous);result=previous;break}}if(q.kind==='sites'){a.push(item);collectClientWebsite(s,item)}else a.unshift(item);result=item}else{const i=a.findIndex(x=>x.id===q.itemId);if(i<0)throw Error('Item not found');if(q.kind==='credentials'&&q.type==='update'&&q.expectedCipher!==undefined&&a[i].cipher!==q.expectedCipher)throw Error('credentialEditConflict');if(q.type==='remove'){const [item]=a.splice(i,1);historyItem=item;s.trash.push({kind:q.kind,cid:c.id,item,at:Date.now()})}else{const item={...a[i],...q.item,id:a[i].id};if(q.kind==='sites'&&!urlOK(item.url))throw Error('Invalid URL');a[i]=item;historyItem=item}}log(s,c.id,({tasks:'Aufgaben',notes:'Notizen',sites:'Webseiten',credentials:'Zugangsdaten',documents:'Unterlagen'}[q.kind]||q.kind)+' – '+({add:'hinzugefügt',update:'geändert',remove:'entfernt'}[q.type]||q.type)+(q.kind!=='credentials'&&historyItem?.title?': '+String(historyItem.title).slice(0,200)+(historyItem.status?' ['+String(historyItem.status).slice(0,50)+']':''):''));break}
case 'settings':{
 if(Object.hasOwn(q.patch,'viewMode')&&!['lite','full'].includes(q.patch.viewMode))throw Error('Invalid view mode');
 if(Object.hasOwn(q.patch,'clockMode')&&!['berlin','local'].includes(q.patch.clockMode))throw Error('Invalid clock mode');
 for(const k of Object.keys(BASE.settings))if(Object.hasOwn(q.patch,k))s.settings[k]=q.patch[k];s.settings.viewMode='lite';s.settings.detail='sameTab';s.settings.panel=true;s.settings.notificationsEnabled=false;s.settings.backgroundNotifications=false;
 if((Object.hasOwn(q.patch,'lang')||Object.hasOwn(q.patch,'viewMode'))&&chrome.contextMenus.removeAll)updateMenus(s.settings.lang);break;
}
case 'vaultLocal':if(!s.vault)await switchVaultMode(s,'local');result=s.vault;break;
case 'vaultMode':{if(q.mode!=='local')throw Error('Invalid vault mode');if(q.revision!==Vault.revisionOf(s.vault))throw Error('vaultChanged');await switchVaultMode(s,'local',q.oldPassword);result=true;break}
case 'siteGroupCreate':case 'siteGroupRename':case 'siteGroupDelete':case 'siteLibraryAdd':case 'siteLibraryEdit':case 'siteLibraryRemove':case 'siteLibraryAssign':{result=siteLibraryOperation(s,q);break}
case 'fieldAdd':{const field=appendField(c.fields,q.item,true);if(q.item.value!==undefined&&!field.value)field.value=String(q.item.value).slice(0,20000);if(q.defaultField)appendField(s.defaultFields,field);result=field;break}
case 'fieldValue':{const field=c.fields.find(x=>x.id===q.fieldId);if(!field)throw Error('Field not found');field.value=String(q.value??'').slice(0,20000);break}
case 'fieldDefault':{const field=c.fields.find(x=>x.id===q.fieldId);if(!field)throw Error('Field not found');appendField(s.defaultFields,field);break}
case 'fieldDefaultAdd':appendField(s.defaultFields,q.item);break;
case 'fieldDefaultRemove':{if(q.label!==undefined)s.defaultFields=s.defaultFields.filter(x=>norm(x.label)!==norm(q.label));else s.defaultFields=s.defaultFields.filter(x=>x.id!==q.fieldId);break}
case 'fieldRemove':c.fields=c.fields.filter(x=>x.id!==q.fieldId);break;
case 'open':throw Error('Use the native profile launcher');
case 'siteMove':{
 if(q.windowId!==undefined){if(!Number.isInteger(q.windowId)||!c||(await maps())[q.windowId]!==c.id)throw Error('Workspace mismatch')}
 result=q.targetId!==undefined?reorderClientSite(c,q.itemId,q.targetId,q.after===true):moveClientSite(c,q.itemId,q.direction);if(result)log(s,c.id,'Webseiten – Reihenfolge geändert');break;
}
case 'panelOpenSite':return panelOpenSavedSite(c,q.windowId,q.itemId);
case 'openSavedSite':throw Error('Use the native profile launcher');
case 'snapshot':return true; // Legacy request; session history is no longer recorded.
case 'history':log(s,c.id,String(q.text).slice(0,500));break;
case 'import':{const d=q.data;if(!d||!Array.isArray(d.clients)||!Number.isInteger(d.next)||!d.clients.every(x=>typeof x.id==='string'&&typeof x.name==='string'&&typeof x.folder==='string'&&/^[\p{L}\p{N}_-]+$/u.test(x.folder)&&allowed.filter(k=>k!=='documents').every(k=>Array.isArray(x[k]))))throw Error('Invalid backup');const restored=upgradeSchema({...BASE,...d,settings:{...BASE.settings,...d.settings,viewMode:'lite',detail:'sameTab',panel:true,notificationsEnabled:false,backgroundNotifications:false}});if(!restored.germanContentMigrated){if(!d.settings?.lang||d.settings.lang==='auto')restored.settings.lang='de';migrateGermanContent(restored);restored.germanContentMigrated=true}await save(restored);await chrome.storage.session.remove('windows');return true}
default:throw Error('Unknown operation')}
await save(s);return result??true}
let profilePollInFlight=null;
chrome.runtime.onMessage.addListener((q,sender,respond)=>{
 if(sender.id!==chrome.runtime.id)return;if(!sender.url?.startsWith(chrome.runtime.getURL('')))return;
 let job;
 if(q.type==='profilePoll'){
  if(!profilePollInFlight)profilePollInFlight=run(()=>dispatch(q)).finally(()=>{profilePollInFlight=null});
  job=profilePollInFlight;
 }else job=run(()=>dispatch(q));
 job.then(value=>respond({ok:true,value}),e=>respond({ok:false,error:e.message}));return true
});
function updateMenus(lang){chrome.contextMenus.removeAll(()=>chrome.contextMenus.create({id:'ff-open-sidebar',title:uiText(lang,'Clientora: Open manager','Clientora: Verwaltung öffnen','Clientora: Yönetimi aç'),contexts:['all']}))}
chrome.runtime.onInstalled.addListener(()=>{run(async()=>{const s=await state();if(globalThis.CLIENTORA_FIREFOX)await ffSyncClientContainers(s.clients).catch(console.warn);updateMenus(s.settings.lang);if(!s.isolatedProfilesMigration){await chrome.storage.session.set({windows:{},clientoraPanelHidden:{}});s.isolatedProfilesMigration=true;await save(s)}}).catch(console.error);chrome.alarms.create('tick',{periodInMinutes:1})});
chrome.runtime.onStartup.addListener(()=>{openDashboard().catch(console.warn);chrome.alarms.create('tick',{periodInMinutes:1});run(async()=>{if(globalThis.CLIENTORA_FIREFOX){const s=await state();await ffSyncClientContainers(s.clients).catch(console.warn)}await retryLegacyNotificationShutdown();await processProfileEdits();await publishBoundViews(await state());if(typeof FS!=='undefined'){try{await FS.autoBackup()}catch(e){console.warn('Automatic backup:',e.message)}try{await FS.customerReports()}catch(e){console.warn('Customer reports:',e.message)}}})});
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='tick')run(async()=>{if((await chrome.storage.local.get('clientoraCompanion')).clientoraCompanion)return;await retryLegacyNotificationShutdown();await processProfileEdits();await publishBoundViews(await state());if(typeof FS!=='undefined'){try{await FS.autoBackup()}catch(e){console.warn('Automatic backup:',e.message)}try{await FS.customerReports()}catch(e){console.warn('Customer reports:',e.message)}}})});
// Manager opens its own dashboard; isolated customer profiles use profile-panel.
async function panelAction(tab,forcePanel=false){if(!forcePanel)await openDashboard()}
chrome.action.onClicked.addListener(tab=>panelAction(tab).catch(console.warn));
chrome.commands.onCommand.addListener(command=>{if(command==='open-dashboard')openDashboard().catch(console.warn)});
chrome.contextMenus.onClicked.addListener(info=>{if(info.menuItemId==='ff-open-sidebar')openDashboard().catch(console.warn)});

const demoGermanPairs=[["Ahmet Yılmaz","Michael Weber"],["Ayşe Demir","Julia Schneider"],["Mehmet Kaya","Thomas Fischer"],["Elif Çelik","Anna Hoffmann"],["Deniz Arslan","Daniel Wagner"],["Jobcenter online follow-up","Rücksprache mit dem Jobcenter"],["Check application receipt","Antragseingang prüfen"],["Collect account statements","Kontoauszüge sammeln"],["Submit missing documents","Fehlende Unterlagen nachreichen"],["Review benefit notice","Leistungsbescheid prüfen"],["Call client","Kunden anrufen"],["Housing allowance application","Wohngeldantrag"],["Housing allowance appointment","Termin bei der Wohngeldstelle"],["Wohngeld information","Informationen zum Wohngeld"],["Check rental contract","Mietvertrag prüfen"],["Collect income statements","Einkommensnachweise sammeln"],["Complete application form","Antragsformular ausfüllen"],["Request landlord confirmation","Vermieterbescheinigung anfordern"],["Follow up with office","Bei der Behörde nachfragen"],["Residence permit renewal","Verlängerung des Aufenthaltstitels"],["Residence permit consultation","Beratung zum Aufenthaltstitel"],["Review passport expiry","Gültigkeit des Reisepasses prüfen"],["Prepare appointment checklist","Checkliste für den Termin vorbereiten"],["Collect insurance evidence","Versicherungsnachweis sammeln"],["Track application response","Bearbeitungsstand prüfen"],["Confirm appointment","Termin bestätigen"],["Tax return preparation","Vorbereitung der Steuererklärung"],["Tax document review","Steuerunterlagen prüfen"],["Collect wage statements","Lohnsteuerbescheinigungen sammeln"],["Sort deductible expenses","Absetzbare Ausgaben sortieren"],["Review tax identification details","Steuer-ID prüfen"],["Prepare draft return","Entwurf der Steuererklärung vorbereiten"],["Review documents with client","Unterlagen mit dem Kunden besprechen"],["Child benefit application","Kindergeldantrag"],["Child benefit case review","Kindergeldvorgang prüfen"],["Review application receipt","Antragsbestätigung prüfen"],["Check supporting documents","Nachweise prüfen"],["Record decision","Entscheidung dokumentieren"],["File correspondence","Schriftverkehr ablegen"],["Schedule final follow-up","Abschlusstermin vereinbaren"],["No real customer or account.","Keine echte Person und kein echtes Konto."],["Initial consultation","Erstberatung"],["Client provided preliminary details. Verify all requirements before submitting anything.","Erste Angaben wurden aufgenommen. Vor einer Einreichung alle Anforderungen prüfen."],["Follow-up note","Verlaufsnotiz"],["No real application has been submitted.","Es wurde kein echter Antrag gestellt."],["Document checklist","Unterlagen-Checkliste"],["Example files are available in the client folder after selecting local storage.","Beispieldateien stehen nach Auswahl des Speicherordners im Kundenordner bereit."],["simulated appointment, not booked.","Simulierter Termin, keine echte Buchung."],["Document review","Unterlagen prüfen"],["simulated follow-up.","Simulierte Wiedervorlage."],["Example reminder; no real action required.","Beispielerinnerung, keine echte Handlung erforderlich."],["Weekly case check","Wöchentliche Vorgangsprüfung"],["Example recurring reminder.","Beispiel für eine wiederkehrende Erinnerung."]];
function translateDemoText(v){if(typeof v!=='string')return v;for(const [en,de] of demoGermanPairs)v=v.split(en).join(de);return v}
function migrateGermanContent(s){
 for(const c of [...s.clients,...(s.trash||[]).filter(x=>x.kind==='client').map(x=>x.item)]){
  if(!c.demo)continue;
  const oldName=c.name;const replacement=demoGermanPairs.slice(0,5).find(x=>x[0]===oldName);if(replacement){c.name=replacement[1];[c.firstName,c.lastName]=splitClientName(c.name)}
  for(const k of ['demoSubject','info'])c[k]=translateDemoText(c[k]);
  for(const k of ['tasks','notes','events','reminders','sites'])for(const item of c[k]||[])for(const prop of ['title','description'])if(item[prop])item[prop]=translateDemoText(item[prop]);
 }

}

function cleanWorkspaceURL(raw,strip=false){
 if(typeof raw!=='string'||raw.length>8192||!urlOK(raw))throw Error('Invalid URL');
 const u=new URL(raw);u.username='';u.password='';
 if(strip){u.search='';u.hash=''}
 return u.href;
}
async function workspaceSaveSite(wid,cid,url,title,openOnStartup=true){
 const m=await maps();if(m[wid]!==cid)throw Error('Workspace mismatch');
 const s=await state(),c=s.clients.find(x=>x.id===cid&&!x.archived);
 if(!c)throw Error('Workspace mismatch');
 const canonical=cleanWorkspaceURL(url),same=c.sites.find(x=>{try{return cleanWorkspaceURL(x.url)===canonical}catch{return false}});
 if(same){const libraryAdded=collectClientWebsite(s,same);if(libraryAdded)await save(s);return {duplicate:true,libraryAdded}}
 const item={id:id(),title:String(title||new URL(canonical).hostname).trim().slice(0,250)||new URL(canonical).hostname,url:canonical,openOnStartup:openOnStartup!==false,description:'',created:Date.now()};
 c.sites.push(item);const libraryAdded=collectClientWebsite(s,item);log(s,c.id,'Webseiten – hinzugefügt');await save(s);return {duplicate:false,item,libraryAdded};
}
function libraryURL(raw){
 if(typeof raw!=='string'||raw.length>2000||!urlOK(raw))throw Error('Invalid URL');
 return cleanWorkspaceURL(raw,true);
}
function initSiteLibrary(s){
 s.siteGroups=Array.isArray(s.siteGroups)?s.siteGroups:[];
 if(s.siteLibraryInitialized)return;
 s.siteLibraryInitialized=true;
 const examples=[
 ['Wohnungssuche',[['ImmobilienScout24','https://www.immobilienscout24.de/'],['Immowelt','https://www.immowelt.de/'],['Kleinanzeigen','https://www.kleinanzeigen.de/'],['WG-Gesucht','https://www.wg-gesucht.de/']]],
 ['Arbeitssuche',[['Jobsuche – Bundesagentur für Arbeit','https://www.arbeitsagentur.de/jobsuche/'],['Indeed','https://de.indeed.com/'],['Stepstone','https://www.stepstone.de/'],['LinkedIn Jobs','https://www.linkedin.com/jobs/']]],
 ['Jobcenter und Behörden',[['Jobcenter digital','https://www.jobcenter.digital/'],['BundID','https://id.bund.de/'],['Bundesportal','https://verwaltung.bund.de/']]]
 ];
 for(const [name,sites] of examples)if(!s.siteGroups.some(g=>norm(g.name)===norm(name)))s.siteGroups.push({id:id(),name,sites:sites.map(([title,url])=>({id:id(),title,url:libraryURL(url)}))});
}
function siteLibraryOperation(s,q){
 const groups=s.siteGroups;
 if(q.type==='siteGroupCreate'){
  const name=requiredText(q.name,100);
  if(groups.some(g=>norm(g.name)===norm(name)))throw Error('siteGroupDuplicate');
  const g={id:id(),name,sites:[]};groups.push(g);return g;
 }
 if(q.type==='siteLibraryAssign'){
  const c=client(s,q.cid);if(c.archived)throw Error('siteLibraryArchived');
  const assignments=q.assignments===undefined?[{gid:q.gid,siteIds:q.siteIds}]:q.assignments;
  if(!Array.isArray(assignments)||!assignments.length||assignments.length>1000)throw Error('siteLibrarySelect');
  let total=0;const sites=[];
  // Validate every group and website before touching any client state.
  for(const entry of assignments){
   if(!entry||!Array.isArray(entry.siteIds)||!entry.siteIds.length)throw Error('siteLibrarySelect');
   total+=entry.siteIds.length;if(total>1000)throw Error('siteLibrarySelect');
   const group=groups.find(g=>g.id===entry.gid);if(!group)throw Error('siteGroupMissing');
   const ids=new Set(entry.siteIds),selected=group.sites.filter(x=>ids.has(x.id));
   if(selected.length!==ids.size)throw Error('siteLibraryMissing');
   for(const x of selected)sites.push({title:requiredText(x.title,250),url:libraryURL(x.url)});
  }
  const existing=new Set(c.sites.map(x=>{try{return cleanWorkspaceURL(x.url)}catch{return ''}}));
  let added=0;
  for(const x of sites){if(existing.has(x.url))continue;c.sites.push({id:id(),title:x.title,url:x.url,openOnStartup:true,description:'',created:Date.now()});existing.add(x.url);added++}
  if(added)log(s,c.id,'Kunden-Webseiten hinzugefügt: '+added);
  return {added,skipped:sites.length-added};
 }
 const g=groups.find(x=>x.id===q.gid);
 if(!g)throw Error('siteGroupMissing');
 if(q.type==='siteGroupRename'){
  const name=requiredText(q.name,100);
  if(groups.some(x=>x.id!==g.id&&norm(x.name)===norm(name)))throw Error('siteGroupDuplicate');g.name=name;return true;
 }
 if(q.type==='siteGroupDelete'){s.siteGroups=groups.filter(x=>x.id!==g.id);return true}
 if(q.type==='siteLibraryAdd'||q.type==='siteLibraryEdit'){
  const url=libraryURL(q.item?.url),title=requiredText(q.item?.title||new URL(url).hostname,250);
  const target=q.type==='siteLibraryEdit'?g.sites.find(x=>x.id===q.siteId):null;
  if(q.type==='siteLibraryEdit'&&!target)throw Error('siteLibraryMissing');
  if(g.sites.some(x=>x.id!==target?.id&&libraryURL(x.url)===url))return {duplicate:true};
  if(target){target.title=title;target.url=url}else g.sites.push({id:id(),title,url});
  return {duplicate:false};
 }
 if(q.type==='siteLibraryRemove'){g.sites=g.sites.filter(x=>x.id!==q.siteId);return true}

 throw Error('Unknown operation');
}

function collectClientWebsite(s,item){
 // Only deliberately saved websites, never browsing history. Keep the reusable
 // address separate from client-specific titles, notes and URL parameters.
 let url;try{url=libraryURL(item.url)}catch{return false}
 if(s.siteGroups.some(g=>g.sites.some(x=>{try{return libraryURL(x.url)===url}catch{return false}})))return false;
 let g=s.siteGroups.find(x=>x.autoCollected===true);
 if(!g){
  const existing=s.siteGroups.find(x=>norm(x.name)===norm('Gesammelte Webseiten'));
  if(existing){g=existing;g.autoCollected=true}
  else {g={id:id(),name:'Gesammelte Webseiten',autoCollected:true,sites:[]};s.siteGroups.push(g)}
 }
 g.sites.push({id:id(),title:new URL(url).hostname.replace(/^www\./i,''),url});
 return true;
}

async function panelOpenSavedSite(){throw Error('No customer profile bound')}

// Central data stays in the original extension. The local Helper holds only
// explicit, read-only, per-customer projections; never the central vault/key.
function hubClip(v,n=1500){return String(v??'').slice(0,n)}
function hubSiteURL(raw){try{const u=new URL(raw);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return '';u.search='';u.hash='';return u.href}catch{return ''}}
const profileCollectionKeys={tasks:['id','title','description','status','due','priority','completed'],notes:['id','title','description','created'],documents:['id','title','description','status'],sites:['id','title','description','url','openOnStartup'],fields:['id','label','type','value']};
function profileItem(kind,x){
 const keys=profileCollectionKeys[kind];if(!keys||!x)return null;
 const result=Object.fromEntries(keys.map(k=>[k,typeof x[k]==='string'?hubClip(x[k],k==='title'?250:k==='url'?8192:1500):x[k]??null]));
 if(kind==='sites'){result.url=hubSiteURL(x.url);result.openOnStartup=x.openOnStartup!==false}
 return result;
}
function panelLibrary(s){
 let remaining=160;
 return (s.siteGroups||[]).slice(0,40).map(g=>({id:g.id,name:hubClip(g.name,100),sites:(g.sites||[]).slice(0,remaining).map(x=>{remaining--;return {id:x.id,title:hubClip(x.title,250),url:hubSiteURL(x.url)}}).filter(x=>x.url)}));
}
function hubProjection(s,cid){
 const c=s.clients.find(x=>x.id===cid);
 if(!c||c.archived)return {cid,archived:true,lang:s.settings.lang};
 const contact=profileContact(c);const snapshot={cid,panelEditSchema:2,...(validProfileContact(contact)?{contact}:{}),name:hubClip(c.name,250),number:c.number,color:c.color,containerColor:c.containerColor,lang:s.settings.lang,theme:s.settings.theme,clockMode:s.settings.clockMode,viewMode:s.settings.viewMode||'full',status:c.status,email:hubClip(c.email,300),emails:(c.emails||[]).slice(0,20).map(x=>hubClip(x,300)),phone:hubClip(c.phone,100),address:hubClip([c.street,c.postalCode,c.city,c.country].filter(Boolean).join(', '),500),tags:hubClip(c.tags),info:hubClip(c.info),
 siteLibrary:panelLibrary(s),metrics:{tasks:(c.tasks||[]).filter(x=>x.status!=='done').length,outstanding:(c.documents||[]).filter(x=>!['verified','received'].includes(x.status)).length,review:(c.documents||[]).filter(x=>x.status==='received').length},
 ...Object.fromEntries(Object.keys(profileCollectionKeys).map(k=>[k,(c[k]||[]).slice(0,120).map(x=>profileItem(k,x)).filter(x=>k!=='sites'||x.url)])),
 partial:Object.keys(profileCollectionKeys).some(k=>(c[k]||[]).length>120||c[k]?.some(x=>String(x.description||x.value||'').length>1500))};
 const size=()=>new TextEncoder().encode(JSON.stringify(snapshot)).length;
 while(size()>50000&&snapshot.siteLibrary.length){snapshot.siteLibrary.pop();snapshot.partial=true}
 while(size()>50000){const key=Object.keys(profileCollectionKeys).sort((a,b)=>snapshot[b].length-snapshot[a].length)[0];if(!snapshot[key].length)throw Error('Customer view too large');snapshot[key].pop();snapshot.partial=true}
 // A complete eligible set is mandatory before a missing site can be interpreted
 // as a deletion. Invalid or redacted URLs are explicitly excluded by ID.
 const source=c.sites||[],eligible=source.filter(bookmarkSyncValue);
 snapshot.bookmarkSyncSchema=1;
 snapshot.bookmarkExcluded=source.filter(x=>!bookmarkSyncValue(x)).slice(0,120).map(x=>x.id);
 snapshot.bookmarkComplete=source.length<=120&&eligible.every(x=>snapshot.sites.some(y=>y.id===x.id))&&new Set(source.map(x=>x.id)).size===source.length;
 if(size()>50000){snapshot.bookmarkComplete=false;snapshot.bookmarkExcluded=[];}
 return snapshot;
}
function validPanelCollectionPatch(kind,p,op){
 if(!p||typeof p!=='object'||Array.isArray(p))return false;
 const keys={tasks:['title','description','due','status'],notes:['title','description'],documents:['title','description','status'],sites:['title','description','url','openOnStartup']}[kind];
 if(!keys||!Object.keys(p).length||Object.keys(p).some(k=>!keys.includes(k)))return false;
 if(op==='add'&&(!Object.hasOwn(p,'title')||kind==='sites'&&!Object.hasOwn(p,'url')))return false;
 for(const [k,v] of Object.entries(p)){
  if(k==='title'&&(typeof v!=='string'||!v.trim()||v.length>250))return false;
  if(k==='description'&&(typeof v!=='string'||v.length>1500))return false;
  if(k==='due'&&v!==null&&(!Number.isSafeInteger(v)||v<0||v>8640000000000000))return false;
  if(k==='status'&&!(kind==='tasks'?['todo','done']:['missing','requested','received','verified']).includes(v))return false;
  if(k==='url'&&(typeof v!=='string'||v.length>8192||!hubSiteURL(v)))return false;
  if(k==='openOnStartup'&&typeof v!=='boolean')return false;
 }
 return true;
}
// Bookmark sync is restricted to public HTTP(S) URLs without login data,
 // query strings or fragments. Never publish imported bookmarks to the global library.
function bookmarkSyncValue(x){
 if(!x||typeof x.title!=='string'||!x.title.trim()||x.title.length>250||typeof x.url!=='string'||x.url.length>8192)return null;
 try{const u=new URL(x.url);if(!hubSiteURL(x.url)||u.href!==hubSiteURL(x.url))return null;return {title:x.title.trim(),url:u.href}}catch{return null}
}
function applyBookmarkSyncBatch(s,c,e){
 const batch=e.patch?.bookmarkSyncBatch;
 if(e.kind!=='sites'||e.operation!=='add'||e.base!==null||e.itemId||Object.keys(e.patch||{}).length!==1||!Array.isArray(batch)||!batch.length||batch.length>20)return 'rejected';
 const next=[...(c.sites||[])],removed=[];
 for(const x of batch){
  if(!x||!['add','update','remove'].includes(x.op))return 'rejected';
  const keys=x.op==='add'?['op','title','url']:x.op==='update'?['op','base','title','url']:['op','base'];
  if(Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))return 'rejected';
  if(x.op==='add'){
   const v=bookmarkSyncValue(x);if(!v)return 'rejected';
   if(next.some(y=>hubSiteURL(y.url)===v.url)){if(next.some(y=>bookmarkSyncValue(y)?.url===v.url))continue;return 'conflict'}
   if(next.length>=120)return 'rejected';
   next.push({...v,id:id(),created:Date.now(),description:'',openOnStartup:false});continue;
  }
  const i=next.findIndex(y=>y.id===x.base?.id);if(i<0)return 'conflict';
  const old=next[i];if(!bookmarkSyncValue(old)||JSON.stringify(profileItem('sites',old))!==JSON.stringify(x.base))return 'conflict';
  if(x.op==='remove'){removed.push(...next.splice(i,1));continue}
  const v=bookmarkSyncValue(x);if(!v)return 'rejected';
  if(next.some((y,j)=>j!==i&&hubSiteURL(y.url)===v.url))return 'conflict';
  next[i]={...old,...v};
 }
 c.sites=next;
 for(const item of removed)s.trash.push({kind:'sites',cid:c.id,item,at:Date.now()});
 return 'saved';
}
function applyPanelCollectionEdit(s,c,e){
 if(e.kind==='sites'&&e.operation==='add'&&Object.hasOwn(e.patch||{},'bookmarkSyncBatch'))return applyBookmarkSyncBatch(s,c,e);
 const kind=e.kind,op=e.operation,a=c[kind];
 if(!['tasks','notes','documents','sites'].includes(kind)||!Array.isArray(a)||!['add','update','remove','move','assign','librarySave'].includes(op))return 'rejected';
 if(op==='assign'){
  if(kind!=='sites'||e.base!==null||e.itemId||!Array.isArray(e.patch?.assignments)||!e.patch.assignments.length||e.patch.assignments.length>40)return 'rejected';
  const library=panelLibrary(s);let total=0;
  for(const entry of e.patch.assignments){
   const group=library.find(g=>g.id===entry?.gid);if(!group||!Array.isArray(entry.siteIds)||!entry.siteIds.length||!entry.siteIds.every(id=>group.sites.some(x=>x.id===id)))return 'rejected';
   total+=entry.siteIds.length;if(total>160)return 'rejected';
  }
  try{siteLibraryOperation(s,{type:'siteLibraryAssign',cid:c.id,assignments:e.patch.assignments});return 'saved'}catch{return 'conflict'}
 }
 if(op==='add'){
  if(e.base!==null||!validPanelCollectionPatch(kind,e.patch,op))return 'rejected';
  const value={...e.patch,id:id(),created:Date.now()};
  value.title=value.title.trim();
  if(kind==='tasks'){value.status=value.status||'todo';value.priority='normal';value.completed=value.status==='done'?Date.now():null}
  if(kind==='documents')value.status=value.status||'missing';
  if(kind==='sites'){value.url=hubSiteURL(value.url);value.openOnStartup=value.openOnStartup!==false;if(a.some(x=>hubSiteURL(x.url)===value.url))return 'saved';a.push(value);collectClientWebsite(s,value)}else a.unshift(value);
  return 'saved';
 }
 const i=a.findIndex(x=>x.id===e.itemId);if(i<0)return 'conflict';
 const old=a[i];
 if(JSON.stringify(profileItem(kind,old))!==JSON.stringify(e.base))return 'conflict';
 if(op==='librarySave'){
  if(kind!=='sites'||!panelLibrary(s).some(g=>g.id===e.patch?.gid)||typeof e.patch?.title!=='string'||!e.patch.title.trim()||e.patch.title.length>250)return 'rejected';
  try{siteLibraryOperation(s,{type:'siteLibraryAdd',gid:e.patch.gid,item:{title:e.patch.title,url:hubSiteURL(old.url)}});return 'saved'}catch{return 'conflict'}
 }
 if(op==='remove'){a.splice(i,1);s.trash.push({kind,cid:c.id,item:old,at:Date.now()});return 'saved'}
 if(op==='move'){
  if(kind!=='sites'||!e.patch)return 'rejected';
  if(Object.keys(e.patch).length===2&&typeof e.patch.targetId==='string'&&typeof e.patch.after==='boolean'){
   if(!a.some(x=>x.id===e.patch.targetId)||e.patch.targetId===old.id)return 'conflict';
   reorderClientSite(c,old.id,e.patch.targetId,e.patch.after);return 'saved';
  }
  if(Object.keys(e.patch).length!==1||![-1,1].includes(e.patch.direction))return 'rejected';
  const j=i+e.patch.direction;if(j>=0&&j<a.length){[a[i],a[j]]=[a[j],a[i]]}return 'saved';
 }
 if(!validPanelCollectionPatch(kind,e.patch,op))return 'rejected';
 const value={...old,...e.patch,id:old.id};if(Object.hasOwn(e.patch,'title'))value.title=value.title.trim();
 if(kind==='tasks'&&Object.hasOwn(e.patch,'status'))value.completed=value.status==='done'?Date.now():null;
 if(kind==='sites'&&Object.hasOwn(e.patch,'url')){value.url=hubSiteURL(value.url);if(a.some((x,j)=>j!==i&&hubSiteURL(x.url)===value.url))return 'conflict'}
 a[i]=value;return 'saved';
}
function profileCredential(record,value){
 // Never copy a truncated password or username; omit oversized records.
 if(String(value.title||'').length>250||String(value.user||'').length>500||String(value.password||'').length>2000||(value.passwordHistory||[]).some?.(x=>String(x?.password||'').length>2000))return null;
 const origin=String(value.origin||'');let safeOrigin='';try{const u=new URL(origin);if(u.protocol==='https:'&&!u.username&&!u.password)safeOrigin=u.origin}catch{}
 return {id:record.id,title:hubClip(value.title,250),origin:safeOrigin,user:hubClip(value.user,500),password:hubClip(value.password,2000),passwordHistory:(Array.isArray(value.passwordHistory)?value.passwordHistory:[]).slice(0,5).filter(x=>typeof x?.password==='string').map(x=>({password:hubClip(x.password,2000),changedAt:Number.isFinite(x.changedAt)?x.changedAt:0}))};
}
async function panelDigest(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),v=>v.toString(16).padStart(2,'0')).join('')}
async function panelTransportKey(token){return crypto.subtle.importKey('raw',Uint8Array.from(token.match(/../g),v=>parseInt(v,16)),{name:'AES-GCM'},false,['encrypt','decrypt'])}
async function applyPanelCredentialEdit(s,c,e,token){
 if(Vault.modeOf(s.vault)!=='local'||!Array.isArray(c.credentials)||!['add','update','remove'].includes(e.operation)||e.base!==null)return 'rejected';
 let payload,key,previous=null,index=-1;
 try{
  const transport=await panelTransportKey(token);
  payload=await Vault.decryptWith(transport,e.patch,'clientora-profile-edit-v1:'+c.id+':'+e.id+':'+e.operation+':'+(e.itemId||''));
  if(!payload||Object.keys(payload).length!==2||!Object.hasOwn(payload,'base')||!Object.hasOwn(payload,'value'))return 'rejected';
  key=await Vault.openKey(s.vault);
  if(e.operation!=='add'){
   index=c.credentials.findIndex(x=>x.id===e.itemId);if(index<0)return 'conflict';
   previous=await Vault.decryptWith(key,c.credentials[index],c.id);
   const projected=profileCredential(c.credentials[index],previous);if(!projected||await panelDigest(projected)!==payload.base)return 'conflict';
  }else if(payload.base!==null)return 'rejected';
  if(e.operation==='remove'){const [item]=c.credentials.splice(index,1);s.trash.push({kind:'credentials',cid:c.id,item,at:Date.now()});return 'saved'}
  const p=payload.value;
  if(!p||Object.keys(p).length!==4||!['title','origin','user','password'].every(k=>typeof p[k]==='string')||!p.title.trim()||(!p.user.trim()&&!p.password)||p.title.length>250||p.user.length>500||p.password.length>2000||p.origin.length>8192)return 'rejected';
  let origin='';if(p.origin.trim()){const u=new URL(p.origin);if(u.protocol!=='https:'||u.username||u.password)return 'rejected';origin=u.origin}
  const value={title:p.title.trim(),origin,user:p.user.trim(),password:p.password,passwordHistory:credentialPasswordHistory(previous,p.password)};
  const cipher=await Vault.encryptWith(key,value,c.id);
  if(index<0)c.credentials.unshift({id:id(),created:Date.now(),...cipher});else c.credentials[index]={...c.credentials[index],...cipher};
  return 'saved';
 }catch{return 'rejected'}
}
function profileContact(c){
 return {firstName:String(c.firstName??''),lastName:String(c.lastName??''),emails:[...(c.emails||[])],phones:[...(c.phones||[])],street:String(c.street??''),postalCode:String(c.postalCode??''),city:String(c.city??''),country:String(c.country??'')};
}
function validProfileContact(p){
 if(!p||typeof p!=='object'||Array.isArray(p))return false;
 const keys=['firstName','lastName','emails','phones','street','postalCode','city','country'];
 if(Object.keys(p).length!==keys.length||keys.some(k=>!Object.hasOwn(p,k)))return false;
 return keys.every(k=>['emails','phones'].includes(k)?Array.isArray(p[k])&&p[k].length<=20&&p[k].every(v=>typeof v==='string'&&v.length<=300):typeof p[k]==='string'&&p[k].length<=500)&&!!(p.firstName.trim()||p.lastName.trim());
}
function panelContactDetails(c){return {...profileContact(c),tags:hubClip(c.tags),info:hubClip(c.info)}}
function applyPanelDetailsEdit(c,e){
 if(e.operation!=='update'||e.itemId||!e.base||!e.patch)return 'rejected';
 const keys=[...Object.keys(profileContact({})),'tags','info'];
 const valid=p=>p&&Object.keys(p).length===keys.length&&keys.every(k=>Object.hasOwn(p,k))&&typeof p.tags==='string'&&p.tags.length<=1500&&typeof p.info==='string'&&p.info.length<=1500&&validProfileContact(Object.fromEntries(keys.slice(0,-2).map(k=>[k,p[k]])));
 if(!valid(e.base)||!valid(e.patch))return 'rejected';
 const current=panelContactDetails(c);if(!keys.every(k=>JSON.stringify(current[k])===JSON.stringify(e.base[k])))return 'conflict';
 applyClientContactPatch(c,e.patch);for(const k of ['street','postalCode','city','country'])c[k]=e.patch[k].trim();
 for(const k of ['tags','info'])if(e.patch[k]!==e.base[k])c[k]=e.patch[k];
 return 'saved';
}
function sameProfileContact(a,b){return validProfileContact(a)&&validProfileContact(b)&&Object.keys(profileContact({})).every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]));}
let lastLegacyEditPoll=0;
async function processProfileEdits(fast=false){
 const local=await chrome.storage.local.get('clientoraHubBindings'),bindings=local.clientoraHubBindings||{};
 if(!Object.values(bindings).some(b=>b?.token))return;
 let wanted=null;
 if(fast){
  try{
   const r=await chrome.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'customerEditPending'});
   if(r?.ok&&Array.isArray(r.file))wanted=new Set(r.file.filter(x=>typeof x==='string').map(x=>x.toLowerCase()));
  }catch{}
  // Older Helper: retain the previous five-second cadence, not one process
  // per registered customer every 750 ms.
  if(wanted===null){if(Date.now()-lastLegacyEditPoll<5000)return;lastLegacyEditPoll=Date.now()}
 }
 for(const [cid,b] of Object.entries(bindings)){
  if(!b?.token||wanted&&!wanted.has(cid.toLowerCase()))continue;
  const message={token:b.token,clientId:cid,marker:b.marker,parts:b.parts};
  try{
   const r=await chrome.runtime.sendNativeMessage('com.clientora.profilemanager',{...message,action:'customerEditRead'});
   if(!r?.ok||!r.file)continue;
   const e=r.file,s=await state(),c=s.clients.find(x=>x.id===cid);let status='rejected';
   if(c&&!c.archived&&typeof e.id==='string'&&/^[a-f0-9]{32}$/.test(e.id)&&Date.now()-e.created<=120000&&e.created<=Date.now()+1000){
    if(c.lastProfileEditId===e.id){status='saved'}
    else{
     if(e.kind==='credentials')status=await applyPanelCredentialEdit(s,c,e,b.token);
     else if(e.kind==='details')status=applyPanelDetailsEdit(c,e);
     else if(e.kind)status=applyPanelCollectionEdit(s,c,e);
     else if(validProfileContact(e.patch)&&validProfileContact(e.base)){
      if(!sameProfileContact(profileContact(c),e.base))status='conflict';
      else{applyClientContactPatch(c,e.patch);for(const k of ['street','postalCode','city','country'])c[k]=e.patch[k].trim();status='saved'}
     }
     if(status==='saved'){c.lastProfileEditId=e.id;log(s,c.id,'Kundendaten aus Kundenprofil geändert');await save(s,false)}
    }
   }
   // Acknowledge only after the updated customer's snapshot is available.
   // If publishing failed, retry the same edit id without duplicating it.
   if(status==='saved')await publishCustomerView(s,cid,b);
   const ack=await chrome.runtime.sendNativeMessage('com.clientora.profilemanager',{...message,action:'customerEditAck',snapshot:{id:e.id,status}});if(!ack?.ok)throw Error('Profile edit acknowledgment failed');
   // Site operations may also change the shared website library.
   if(status==='saved'&&e.kind==='sites')await publishBoundViews(s,cid);
  }catch(e){console.warn('Clientora profile edit:',e.message)}
 }
}
async function profileSnapshot(s,cid,token){
 const snapshot=hubProjection(s,cid);if(snapshot.contact&&!validProfileContact(snapshot.contact))delete snapshot.contact;snapshot.expiresAt=Date.now()+150000;
 if(snapshot.archived)return snapshot;
 const c=s.clients.find(x=>x.id===cid);if(!c||!token||!(/^[a-f0-9]{64}$/i.test(token)))throw Error('Invalid profile binding');
 // Only manually entered Clientora records; never access Firefox logins.
 snapshot.credentialsEditable=Vault.modeOf(s.vault)==='local';
 if(c.credentials?.length&&!snapshot.credentialsEditable)snapshot.registrationUnavailable=true;
 if(Vault.modeOf(s.vault)==='local'&&c.credentials?.length){
  try{
   const sourceKey=await Vault.openKey(s.vault);
   const transportKey=await crypto.subtle.importKey('raw',Uint8Array.from(token.match(/../g),v=>parseInt(v,16)),{name:'AES-GCM'},false,['encrypt']);
   const records=[];
   if(c.credentials.length>80)snapshot.registrationUnavailable=true;
   for(const record of c.credentials.slice(0,80)){
    const value=await Vault.decryptWith(sourceKey,record,cid);
    const projected=profileCredential(record,value);if(projected)records.push(projected);else snapshot.registrationUnavailable=true;
   }
   // Ciphertext is scoped to the paired customer's random 256-bit token and customer ID.
   // No shared vault key or plaintext passwords are written to the Hub.
   const encrypted=await Vault.encryptWith(transportKey,records,'clientora-profile-registration-v1:'+cid);
   if(new TextEncoder().encode(JSON.stringify({...snapshot,registration:encrypted})).length<53000)snapshot.registration=encrypted;
   else snapshot.registrationUnavailable=true;
  }catch{snapshot.registrationUnavailable=true}
 }
 return snapshot;
}
async function publishCustomerView(s,cid,binding){
 const snapshot=await profileSnapshot(s,cid,binding.token);
 const r=await chrome.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'hubPublish',clientId:cid,marker:binding.marker,parts:binding.parts,snapshot});
 if(!r?.ok)throw Error(r?.error||'Hub unavailable');
 hubPublished.set(cid,JSON.stringify(snapshot));
}
async function publishBoundViews(s,skipCid=null){
 const local=await chrome.storage.local.get(['clientoraCompanion','clientoraHubBindings']);
 if(local.clientoraCompanion||!local.clientoraHubBindings)return;
 for(const [cid,binding] of Object.entries(local.clientoraHubBindings)){
  if(cid===skipCid||!binding?.token)continue;
  try{await publishCustomerView(s,cid,binding)}catch(e){console.warn('Clientora customer view:',e.message)}
 }
}
const hubPublished=new Map();
