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
if(typeof importScripts==='function')importScripts('files.js','google-calendar.js','vault.js');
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
/* Activity records: customer-scoped, versioned schema snapshots, explicit import. */
const ACT_FIELD_TYPES=['text','textarea','date','time','number','url','email','select','checkbox','file'];
const ACT_ID=/^[a-zA-Z0-9_-]{1,80}$/;
const ACT_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function actFail(k='actInvalid'){throw Error(k)}
function actText(v,max=2000){if(typeof v!=='string'||v.length>max)actFail();return v.trim()}
function actObject(v){return v&&typeof v==='object'&&!Array.isArray(v)}
function actTypeName(type){return type.label||type.id}
function actDefaults(){
 const field=(id,label,kind='text',required=false,options=[])=>({id,label,kind,required,options});
 const channel=()=>field('channel','Kontaktweg','select',false,['E-Mail','Online','Telefon','Persönlich','Post']);
 const outcome=()=>field('outcome','Ergebnis','select',false,['Offen','Gesendet','Bestätigt','Einladung','Zusage','Absage','Erledigt']);
 const link=()=>field('link','Webseite','url');
 const person=()=>field('person','Ansprechpartner');
 const type=(id,label,fields)=>({id,label,fields,archived:false,version:1});
 return [
 type('job','Bewerbung',[field('employer','Unternehmen','text',true),field('position','Stellenbezeichnung','text',true),person(),channel(),link(),outcome()]),
 type('housing','Wohnungsbewerbung',[field('provider','Anbieter','text',true),field('address','Adresse'),field('rent','Warmmiete (€)','number'),field('rooms','Zimmer','number'),person(),channel(),link(),outcome()]),
 type('email','E-Mail',[field('recipient','Empfänger','text',true),field('email','E-Mail-Adresse','email'),field('message','Nachricht','textarea'),outcome()]),
 type('call','Telefonat',[field('recipient','Gesprächspartner','text',true),field('phone','Telefon'),field('result','Gesprächsergebnis','textarea')]),
 type('authority','Behördenkontakt',[field('office','Behörde','text',true),person(),channel(),field('reference','Aktenzeichen'),outcome()]),
 type('request','Antrag',[field('recipient','Empfänger','text',true),field('reference','Aktenzeichen'),channel(),outcome()]),
 type('other','Sonstiges',[field('recipient','Empfänger'),channel(),outcome()])
 ];
}
function actInit(s){
 let changed=false;
 if(!Array.isArray(s.activityTypes)){s.activityTypes=actDefaults();changed=true}
 for(const c of s.clients||[])if(!Array.isArray(c.activities)){c.activities=[];changed=true}
 return changed;
}
function actGetType(s,typeId){const t=s.activityTypes.find(t=>t.id===typeId);if(!t)actFail('actTypeMissing');return t}
function actTypeSave(s,input){
 if(!actObject(input)||!Array.isArray(input.fields)||input.fields.length>50)actFail();
 const existing=input.id?s.activityTypes.find(t=>t.id===input.id):null;
 if(input.id&&!existing)actFail('actTypeMissing');
 if(existing&&input.version!==existing.version)actFail('actConflict');
 const label=actText(input.label,100);if(!label)actFail('actRequired');
 if(s.activityTypes.some(t=>t!==existing&&t.label.toLocaleLowerCase()===label.toLocaleLowerCase()))actFail('actDuplicateType');
 if(!existing&&s.activityTypes.length>=100)actFail('actLimit');
 const seen=new Set(),labels=new Set();
 const fields=input.fields.map(f=>{
  if(!actObject(f)||!ACT_FIELD_TYPES.includes(f.kind))actFail();
  const fid=f.id||id(),label=actText(f.label,100);
  if(!ACT_ID.test(fid)||seen.has(fid)||!label||labels.has(label.toLocaleLowerCase()))actFail();
  const old=existing?.fields.find(x=>x.id===fid);
  if(f.id&&!old)actFail();
  if(old&&old.kind!==f.kind)actFail('actFieldTypeLocked');
  seen.add(fid);labels.add(label.toLocaleLowerCase());
  let options=[];
  if(f.kind==='select'){if(!Array.isArray(f.options)||f.options.length>50)actFail();options=[...new Set(f.options.map(x=>actText(x,100)).filter(Boolean))];if(!options.length)actFail('actRequired')}
  return {id:fid,label,kind:f.kind,required:f.required===true,options};
 });
 const next={id:existing?.id||id(),label,fields,archived:existing?.archived||false,version:(existing?.version||0)+1};
 if(existing)s.activityTypes[s.activityTypes.indexOf(existing)]=next;else s.activityTypes.push(next);
 return next;
}
function actAttachmentNames(v){
 if(!Array.isArray(v)||v.length>30)actFail();
 return [...new Set(v.map(name=>{if(typeof name!=='string'||!validName(name))actFail();return name}))];
}
function actFieldValue(f,v,importing=false){
 if(v===undefined||v===null||v===''){if(f.required&&!(importing&&f.kind==='file'))actFail('actRequired');return null}
 if(f.kind==='file'){if(importing)actFail('actImportFiles');const files=actAttachmentNames(v);if(f.required&&!files.length)actFail('actRequired');return files}
 if(f.kind==='checkbox'){if(typeof v!=='boolean')actFail();return v}
 if(f.kind==='number'){if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>1e12)actFail();return v}
 const str=actText(v,f.kind==='textarea'?20000:2000);if(!str&&f.required)actFail('actRequired');
 if(f.kind==='select'&&!f.options.includes(str))actFail('actOption');
 if(f.kind==='date'){if(!/^\d{4}-\d{2}-\d{2}$/.test(str))actFail();const d=new Date(str+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==str)actFail()}
 if(f.kind==='time'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(str))actFail();
 if(f.kind==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str))actFail();
 if(f.kind==='url'){let u;try{u=new URL(str)}catch{actFail()}if(!['http:','https:'].includes(u.protocol)||u.username||u.password)actFail()}
 return str;
}
function actBuild(s,c,input,old=null,importing=false){
 if(!actObject(input)||!actObject(input.values))actFail();
 const type=old?old.schema:actGetType(s,input.typeId);
 if(!old&&(type.archived||input.schemaVersion!==type.version))actFail('actConflict');
 if(old&&(input.typeId!==old.typeId||input.revision!==old.revision))actFail('actConflict');
 const title=actText(input.title,250);if(!title)actFail('actRequired');
 const dateOnly=typeof input.at==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(input.at)?input.at:null;
 const at=dateOnly?clockInput(dateOnly+'T00:00'):typeof input.at==='number'&&!importing?input.at:typeof input.at==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.at)?clockInput(input.at,old?.at):NaN;
 if(!Number.isSafeInteger(at)||at< -2208988800000||at>4102444800000)actFail('actDate');
 if(Object.keys(input.values).some(k=>!type.fields.some(f=>f.id===k)))actFail('actUnknownField');
 const values=Object.fromEntries(type.fields.map(f=>[f.id,actFieldValue(f,input.values[f.id],importing)]));
 const sourceUrl=input.sourceUrl?actFieldValue({kind:'url',required:false},input.sourceUrl):'';
 const attachments=importing?[]:actAttachmentNames(input.attachments||[]);
 if(importing&&input.attachments)actFail('actImportFiles');
 const rid=old?.id||input.id||id();if(!ACT_UUID.test(rid))actFail();
 const now=Date.now();
 return {id:rid,typeId:type.id,schema:structuredClone(type),title,at,dateOnly,sourceUrl,values,notes:actText(input.notes||'',20000),attachments,source:old?.source||(importing?'import':input.source==='tab'?'tab':'manual'),archived:old?.archived||false,created:old?.created||now,updated:now,revision:(old?.revision||0)+1};
}
function actKey(r){return JSON.stringify([r.typeId,r.title.trim().toLocaleLowerCase(),r.dateOnly||r.at,Object.entries(r.values).filter(([,v])=>v!==null&&v!=='').sort(([a],[b])=>a.localeCompare(b)),r.notes])}
function actImportPlan(s,c,packet){
 if(!actObject(packet)||packet.format!=='clientora.activities.v1'||!Array.isArray(packet.records)||!packet.records.length||packet.records.length>200||JSON.stringify(packet).length>2000000)actFail('actImportInvalid');
 if(Object.keys(packet).some(k=>!['format','records'].includes(k)))actFail('actImportInvalid');
 const seen=new Set((c.activities||[]).map(actKey));
 const rows=packet.records.map((item,index)=>{
  try{
   if(!actObject(item)||Object.keys(item).some(k=>!['typeId','schemaVersion','title','at','sourceUrl','values','notes'].includes(k)))actFail('actImportInvalid');
   const record=actBuild(s,c,item,null,true),key=actKey(record),duplicate=seen.has(key);seen.add(key);
   return {index,record,duplicate};
  }catch(e){return {index,error:e.message}}
 });
 return rows;
}
function actOperate(s,c,q){
 if(q.type==='actTypeSave')return actTypeSave(s,q.item);
 if(q.type==='actTypeArchive'){const type=actGetType(s,q.typeId);if(q.version!==type.version)actFail('actConflict');type.archived=q.archived===true;type.version++;return true}
 if(!c||c.archived)actFail('actCustomerArchived');
 if(q.type==='actPreviewImport'||q.type==='actImport'){
  const rows=actImportPlan(s,c,q.packet);
  if(q.type==='actPreviewImport')return rows;
  if(rows.some(r=>r.error))actFail('actImportInvalid');
  const added=rows.filter(r=>!r.duplicate).map(r=>r.record);
  if(c.activities.length+added.length>10000)actFail('actLimit');
  c.activities.unshift(...added);if(added.length)log(s,c.id,'Aktivitäten – importiert: '+added.length);return {added:added.length,duplicates:rows.length-added.length};
 }
 if(q.type==='actSave'){
  const old=q.item?.id?c.activities.find(r=>r.id===q.item.id):null;
  if(q.item?.revision&&!old)actFail('actConflict');
  if(old?.archived)actFail('actConflict');
  if(!old&&c.activities.length>=10000)actFail('actLimit');
  if(old&&q.item.revision!==old.revision)actFail('actConflict');
  const next=actBuild(s,c,q.item,old);if(old)c.activities[c.activities.indexOf(old)]=next;else c.activities.unshift(next);
  log(s,c.id,'Aktivität – '+(old?'geändert: ':'hinzugefügt: ')+next.title.slice(0,200));return next;
 }
 if(q.type==='actArchive'){
  const record=c.activities.find(r=>r.id===q.recordId);if(!record)actFail('actConflict');
  record.archived=q.archived===true;record.revision++;record.updated=Date.now();log(s,c.id,'Aktivität – '+(record.archived?'archiviert: ':'reaktiviert: ')+record.title.slice(0,200));return true;
 }
 actFail();
}
/* End activity records. */

const BASE={clients:[],next:1,settings:{viewMode:'lite',lang:'de',theme:'auto',clockMode:'berlin',detail:'newTab',panel:true,autoBackupEnabled:true,panelEdge:false,customerReports:true,downloads:'auto',relative:false,dashboardView:'today',notificationsEnabled:false,notifyAppointments:true,notifyTasks:true,notifyStandalone:true,backgroundNotifications:false},templates:[],siteGroups:[],vault:null,history:[],trash:[]};
let queue=Promise.resolve();
const run=f=>{const p=queue.then(f);queue=p.catch(console.error);return p};
async function state(){const {data}=await chrome.storage.local.get('data');const s={...BASE,...data,settings:{...BASE.settings,...data?.settings}};let changed=actInit(s);if(s.settings.viewMode!=='lite'||s.settings.detail!=='newTab'||s.settings.panel!==true||s.settings.notificationsEnabled!==false||s.settings.backgroundNotifications!==false){s.settings.viewMode='lite';s.settings.detail='newTab';s.settings.panel=true;s.settings.notificationsEnabled=false;s.settings.backgroundNotifications=false;changed=true}setClientClock(s.settings.clockMode);if(!s.germanContentMigrated){if(!data?.settings?.lang||data.settings.lang==='auto')s.settings.lang='de';changed=true}if(!s.demoInitialized){s.demoInitialized=true;if(!s.clients.length&&!s.trash.length&&s.next===1)seedDemo(s);changed=true}if(!s.siteLibraryInitialized||!Array.isArray(s.siteGroups)||!s.defaultFieldsMigrated||!s.templatePresetsInitialized||!Array.isArray(s.defaultFields)||s.clients.some(c=>!Array.isArray(c.fields)||!Array.isArray(c.documents)||typeof c.firstName!=='string'||typeof c.lastName!=='string'||!Array.isArray(c.emails)||!Array.isArray(c.phones)))changed=true;if(ensureClientColors(s.clients))changed=true;upgradeSchema(s);if(!s.germanContentMigrated){migrateGermanContent(s);s.germanContentMigrated=true;changed=true}if(!s.demoTasksReduced){reduceDemoOpenTasks(s);s.demoTasksReduced=true;changed=true}if(changed)await save(s);return s}
async function maps(){if(globalThis.CLIENTORA_FIREFOX)return ffWindowContexts();return (await chrome.storage.session.get('windows')).windows||{}}
async function save(s,syncOnly=false){
 setClientClock(s.settings.clockMode);ensureClientColors(s.clients);
 const previous=(await chrome.storage.local.get('data')).data;
 let reply=null;
 if(s.settings.backgroundNotifications===true||previous?.settings?.backgroundNotifications===true||previous?.notificationShutdownPending===true||s.notificationShutdownPending===true){
  try{reply=await syncBackgroundNotifications(s);delete s.notificationShutdownPending}
  catch(e){
   console.warn('Clientora background notifications:',e.message);
   // Fail closed on schedule/setting changes: never show a setting as saved while
   // the local agent would continue with an obsolete schedule.
   if(s.settings.backgroundNotifications===false&&s.settings.notificationsEnabled===false){s.notificationShutdownPending=true}else{if(!previous||JSON.stringify(notificationProjection(previous))!==JSON.stringify(notificationProjection(s)))throw Error('notificationSyncFailed');if(syncOnly)return;}
  }
 }
 const applied=reply?await reconcileBackgroundNotifications(s,reply):null;
 if(!syncOnly||applied?.changed){
  await chrome.storage.local.set({data:s});
  if(globalThis.CLIENTORA_FIREFOX){const old=new Map((previous?.clients||[]).map(c=>[c.id,c]));const changed=s.clients.filter(c=>{const p=old.get(c.id);return !p||p.name!==c.name||p.containerColor!==c.containerColor||p.color!==c.color});if(changed.length)try{await ffSyncClientContainers(changed)}catch(e){console.warn('Clientora container colors:',e.message)}}
  try{await publishBoundViews(s)}catch(e){console.warn('Clientora Hub:',e.message)}
 }
 if(applied)await acknowledgeBackgroundNotifications(s,applied);
}
const id=()=>crypto.randomUUID();
function log(s,cid,text){s.history.unshift({id:id(),cid,text,at:Date.now()});s.history=s.history.slice(0,3000)}
const clean=s=>String(s).normalize('NFKD').replace(/[^\p{L}\p{N}_-]+/gu,'_').replace(/^_+|_+$/g,'').slice(0,70)||'Client';
const urlOK=u=>{try{return ['http:','https:'].includes(new URL(u).protocol)}catch{return false}};
const client=(s,cid)=>{const c=s.clients.find(x=>x.id===cid);if(!c)throw Error('Client not found');return c};
const allowed=['tasks','notes','events','reminders','sites','credentials','documents'];

const fieldTypes=['text','textarea','date','number','email','tel','url'];
const standardFields=[['birthDate','date'],['nationality','text'],['maritalStatus','text'],['preferredLanguage','text'],['occupation','text'],['contactPreference','text']];
const norm=v=>String(v||'').trim().normalize('NFKC').toLowerCase();
const requiredText=(v,max=300)=>{const t=String(v||'').trim();if(!t||t.length>max)throw Error('Invalid name or title');return t};
function fieldDef(x){return {label:requiredText(x.label,100),type:fieldTypes.includes(x.type)?x.type:'text'}}
function appendField(a,x,withValue=false){const d=fieldDef(x);let old=a.find(y=>norm(y.label)===norm(d.label));if(!old){old={id:id(),...d,...(withValue?{value:''}:{})};a.push(old)}return old}
function normalizeTemplate(t){return {...t,fields:Array.isArray(t.fields)?t.fields:[],tasks:Array.isArray(t.tasks)?t.tasks.map(x=>typeof x==='string'?{title:x}:x):[],sites:Array.isArray(t.sites)?t.sites.map(x=>typeof x==='string'?{title:x,url:x}:x):[],documents:Array.isArray(t.documents)?t.documents:[],folders:Array.isArray(t.folders)?t.folders:[],assets:Array.isArray(t.assets)?t.assets:[],notes:Array.isArray(t.notes)?t.notes:[],events:Array.isArray(t.events)?t.events:[],reminders:Array.isArray(t.reminders)?t.reminders:[]}}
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
function normalizeClient(c){normalizeClientContacts(c);c.activities=Array.isArray(c.activities)?c.activities:[];c.fields=Array.isArray(c.fields)?c.fields:[];c.documents=Array.isArray(c.documents)?c.documents:[];c.templateIds=Array.isArray(c.templateIds)?c.templateIds:[];if(!c.templateSections||typeof c.templateSections!=='object'||Array.isArray(c.templateSections))c.templateSections=Object.fromEntries(c.templateIds.map(id=>[id,['fields','tasks','documents','sites','files']]));c.templateAssets=Array.isArray(c.templateAssets)?c.templateAssets:[];c.folders=Array.isArray(c.folders)?c.folders:[];return c}
const uiText=(l,en,de,tr)=>{if(l==='auto')l=(chrome.i18n?.getUILanguage?.()||'de').slice(0,2);return l==='en'?en:l==='tr'?tr:de};
function builtInTemplates(language='de'){const T=(en,de,tr)=>language==='en'?en:language==='tr'?tr:de;
const make=(id,name,fields,documents,sites,tasks,folders)=>normalizeTemplate({id,name,fields:fields.map(([label,type])=>({label,type})),documents:documents.map(title=>({title})),sites:sites.map(([title,url])=>({title,url})),tasks:tasks.map(title=>({title})),folders,assets:[]});
return [
make('preset-jobcenter',T('Jobcenter / benefits','Jobcenter / Bürgergeld','Jobcenter / sosyal yardım'),[[T('Client reference number','Kundennummer','Müşteri numarası'),'text'],[T('BG number','BG-Nummer','BG numarası'),'text']], [T('Identity document','Ausweisdokument','Kimlik belgesi'),T('Rental contract','Mietvertrag','Kira sözleşmesi'),T('Income evidence','Einkommensnachweise','Gelir belgeleri'),T('Bank statements','Kontoauszüge','Banka dökümleri')],[['Jobcenter','https://www.jobcenter.digital/'],['Arbeitsagentur','https://www.arbeitsagentur.de/'],['BundID','https://id.bund.de/']],[T('Confirm required documents','Benötigte Unterlagen prüfen','Gerekli belgeleri doğrula'),T('Prepare application','Antrag vorbereiten','Başvuruyu hazırla'),T('Follow up','Bearbeitungsstand prüfen','Sonucu takip et')],[]),
make('preset-job',T('Job search','Arbeitssuche','İş arama'),[[T('Desired job','Wunschberuf','Hedef meslek'),'text'],[T('Qualifications','Qualifikationen','Nitelikler'),'textarea'],[T('Availability','Verfügbarkeit','Çalışmaya uygunluk'),'text'],[T('Preferred location','Wunschort','Tercih edilen bölge'),'text']], [T('CV','Lebenslauf','Özgeçmiş'),T('Certificates','Zeugnisse','Diploma ve sertifikalar'),T('Cover letter','Anschreiben','Ön yazı')],[['BA Jobsuche','https://www.arbeitsagentur.de/jobsuche/'],['Indeed','https://de.indeed.com/'],['StepStone','https://www.stepstone.de/'],['LinkedIn','https://www.linkedin.com/jobs/']],[T('Review CV','Lebenslauf prüfen','Özgeçmişi kontrol et'),T('Find matching vacancies','Passende Stellen suchen','Uygun ilanları bul'),T('Track applications','Bewerbungen verfolgen','Başvuruları takip et')],[]),
make('preset-home',T('Housing search','Wohnungssuche','Ev arama'),[[T('Household size','Haushaltsgröße','Hane kişi sayısı'),'number'],[T('Rooms','Zimmeranzahl','Oda sayısı'),'number'],[T('Maximum warm rent','Maximale Warmmiete','Azami sıcak kira'),'number'],[T('Preferred area','Wunschgebiet','Tercih edilen bölge'),'text'],[T('Move-in date','Einzugsdatum','Taşınma tarihi'),'date']], [T('Income evidence','Einkommensnachweise','Gelir belgeleri'),T('Tenant self-disclosure','Mieterselbstauskunft','Kiracı bilgi formu'),T('WBS if applicable','WBS falls erforderlich','Gerekiyorsa WBS')],[['ImmoScout24','https://www.immobilienscout24.de/'],['Immowelt','https://www.immowelt.de/'],['Kleinanzeigen','https://www.kleinanzeigen.de/']],[T('Define search criteria','Suchkriterien festlegen','Arama kriterlerini belirle'),T('Contact landlords','Vermieter kontaktieren','Ev sahipleriyle iletişime geç'),T('Track viewings','Besichtigungen verfolgen','Ev randevularını takip et')],[]),
make('preset-residence',T('Residence permit','Aufenthaltstitel','Oturum izni'),[[T('Permit expiry','Ablaufdatum','Geçerlilik sonu'),'date'],[T('Reference number','Aktenzeichen','Dosya numarası'),'text']],[T('Passport','Reisepass','Pasaport'),T('Current permit','Aktueller Aufenthaltstitel','Mevcut oturum kartı'),T('Appointment confirmation','Terminbestätigung','Randevu onayı')],[['BAMF','https://www.bamf.de/'],['Service-BW','https://www.service-bw.de/']],[T('Check authority requirements','Anforderungen der Behörde prüfen','Kurumun şartlarını kontrol et'),T('Prepare appointment','Termin vorbereiten','Randevuyu hazırla')],[])
]}
function upgradeSchema(s){
 actInit(s);initSiteLibrary(s);
 s.defaultFields=Array.isArray(s.defaultFields)?s.defaultFields:[];
 if(!s.defaultFieldsMigrated){for(const [label,type] of standardFields)appendField(s.defaultFields,{label,type});for(const c of [...s.clients,...(s.trash||[]).filter(x=>x.kind==='client').map(x=>x.item)]){normalizeClient(c);for(const [label,type] of standardFields)appendField(c.fields,{label,type},true)}s.defaultFieldsMigrated=true}
 s.templates=(s.templates||[]).map(normalizeTemplate);
 if(!s.templatePresetsInitialized){s.templatePresetsInitialized=true;for(const t of builtInTemplates())if(!s.templates.some(x=>x.id===t.id))s.templates.push(t)}
 for(const c of s.clients)normalizeClient(c);
 return s;
}
function addTemplateEntry(t,kind,x){
 if(kind==='fields'){appendField(t.fields,x);return}
 if(kind==='sites'){const url=requiredText(x.url,2000);if(!urlOK(url))throw Error('Invalid URL');if(!t.sites.some(y=>y.url===url))t.sites.push({title:requiredText(x.title||url),url,openOnStartup:x.openOnStartup!==false});return}
 if(kind==='tasks'||kind==='documents'){const title=requiredText(x.title);if(!t[kind].some(y=>norm(y.title)===norm(title)))t[kind].push({title});return}
 if(kind==='notes'){const title=requiredText(x.title);if(!t.notes.some(y=>norm(y.title)===norm(title)))t.notes.push({title,description:String(x.description||'').slice(0,5000)});return}
 if(kind==='events'||kind==='reminders'){const title=requiredText(x.title);const days=Number(x.days??1),time=String(x.time||'09:00');if(!Number.isInteger(days)||days<0||days>3650||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Invalid template schedule');if(!t[kind].some(y=>norm(y.title)===norm(title)))t[kind].push({title,days,time});return}
 if(kind==='folders'){const name=requiredText(x.name,100);if(!validTemplateName(name))throw Error('Invalid folder name');if(!t.folders.includes(name))t.folders.push(name);return}
 if(kind==='assets'){const name=requiredText(x.name,170);if(!validTemplateName(name))throw Error('Invalid file name');if(!t.assets.some(y=>y.name===name))t.assets.push({name});return}
 throw Error('Invalid template item');
}
function validTemplateName(n){return typeof n==='string'&&n.trim()===n&&n.length>0&&n.length<180&&!/[\\/:*?"<>|\x00-\x1f]/.test(n)&&!['.','..'].includes(n)&&!/[. ]$/.test(n)&&!/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(n)}

const templateScopes=['fields','tasks','documents','sites','files','notes','events','reminders'];
function applyTemplate(c,t,scope='all',baseDate){
 normalizeClient(c);t=normalizeTemplate(t);
 if(scope!=='all'&&!templateScopes.includes(scope))throw Error('Invalid template section');
 const use=k=>scope==='all'||scope===k;
 const applicable=k=>k==='files'?t.folders.length+t.assets.length>0:t[k].length>0;
 if(scope!=='all'&&!applicable(scope))throw Error('Empty template section');
 const scheduled=['events','reminders'].some(k=>use(k)&&t[k].length);
 let base=null;
 if(scheduled){if(baseDate!==undefined&&baseDate!==null&&baseDate!==''){if(!/^\d{4}-\d{2}-\d{2}$/.test(baseDate))throw Error('Invalid template schedule');base=new Date(clockInput(baseDate+'T00:00'))}else{base=clockDayStart()}}
 const makeDate=x=>{const d=clockCivil(base);const days=Number(x.days??1),time=String(x.time||'09:00');if(!Number.isInteger(days)||days<0||days>3650||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Invalid template schedule');const [h,m]=time.split(':').map(Number);d.setUTCDate(d.getUTCDate()+days);d.setUTCHours(h,m,0,0);return clockResolve(d,true)};
 const add=(k,x,fields)=>{if(!c[k].some(y=>norm(y.title)===norm(x.title)))c[k].push({id:id(),title:x.title,created:Date.now(),...fields})};
 if(use('fields'))for(const x of t.fields)appendField(c.fields,x,true);
 if(use('tasks'))for(const x of t.tasks)add('tasks',x,{status:'todo',priority:'normal'});
 if(use('documents'))for(const x of t.documents)add('documents',x,{status:'missing'});
 if(use('sites'))for(const x of t.sites)if(urlOK(x.url)&&!c.sites.some(y=>y.url===x.url))c.sites.push({id:id(),title:x.title,url:x.url,openOnStartup:x.openOnStartup!==false,created:Date.now()});
 if(use('files')){
  for(const n of t.folders)if(validTemplateName(n)&&!c.folders.includes(n))c.folders.push(n);
  for(const x of t.assets)if(validTemplateName(x.name)&&!c.templateAssets.some(y=>y.templateId===t.id&&y.name===x.name))c.templateAssets.push({templateId:t.id,name:x.name});
 }
 if(use('notes'))for(const x of t.notes)add('notes',x,{description:x.description||''});
 for(const k of ['events','reminders'])if(use(k))for(const x of t[k])add(k,x,{due:makeDate(x),description:'',...(k==='reminders'?{before:0,repeat:'none',done:false,fired:false}:{})});
 const applied=templateScopes.filter(k=>use(k)&&applicable(k));
 if(applied.length){if(!c.templateIds.includes(t.id))c.templateIds.push(t.id);c.templateSections[t.id]=[...new Set([...(c.templateSections[t.id]||[]),...applied])]}
}
function getTemplate(s,tid){const t=s.templates.find(x=>x.id===tid);if(!t)throw Error('Template not found');return t}
function templateTargets(s,tids,legacy,optional=false){const values=tids===undefined?(legacy?[legacy]:[]):tids;if(!Array.isArray(values)||values.length>1000||values.some(x=>typeof x!=='string'||!x))throw Error('templateSelectRequired');const ids=[...new Set(values)];if(!optional&&!ids.length)throw Error('templateSelectRequired');return ids.map(tid=>getTemplate(s,tid))}


/* Reduce only original, unchanged sample tasks. Real customer tasks are never touched. */
function reduceDemoOpenTasks(s,now=Date.now()){
 const plans={
  'Michael Weber':[['Leistungsbescheid prüfen','todo'],['Kunden anrufen','todo']],
  'Julia Schneider':[['Antragsformular ausfüllen','waiting'],['Vermieterbescheinigung anfordern','todo'],['Bei der Behörde nachfragen','todo']],
  'Thomas Fischer':[['Versicherungsnachweis sammeln','waiting'],['Bearbeitungsstand prüfen','todo'],['Termin bestätigen','todo']],
  'Anna Hoffmann':[['Entwurf der Steuererklärung vorbereiten','todo'],['Unterlagen mit dem Kunden besprechen','todo']]
 };
 for(const c of s.clients||[]){
  if(c.demo!==true||c.archived||!c.demoSubject||!Object.hasOwn(plans,c.name))continue;
  for(const [title,status] of plans[c.name]){
   const x=(c.tasks||[]).find(x=>x.title===title&&x.description==='DEMO — '+c.demoSubject&&x.status===status&&!x.completed&&x.created<=c.created&&x.created>=c.created-4);
   if(x){x.status='done';x.completed=now}
  }
 }
}
function seedDemo(s){
 const cases=[
 ['Michael Weber','Jobcenter','progress','#4f46e5','Bürgergeld Weiterbewilligung','Rücksprache mit dem Jobcenter',
 [['Jobcenter','https://www.jobcenter.digital/'],['Arbeitsagentur','https://www.arbeitsagentur.de/'],['BundID','https://id.bund.de/'],['Esslingen','https://www.esslingen.de/'],['Bundesportal','https://verwaltung.bund.de/']],
 ['Antragseingang prüfen','Kontoauszüge sammeln','Fehlende Unterlagen nachreichen','Leistungsbescheid prüfen','Kunden anrufen']],
 ['Julia Schneider','Wohngeld','missing','#d97706','Wohngeldantrag','Termin bei der Wohngeldstelle',
 [['Informationen zum Wohngeld','https://www.bmwsb.bund.de/'],['Esslingen','https://www.esslingen.de/'],['Service-BW','https://www.service-bw.de/'],['Bundesportal','https://verwaltung.bund.de/'],['BundID','https://id.bund.de/']],
 ['Mietvertrag prüfen','Einkommensnachweise sammeln','Antragsformular ausfüllen','Vermieterbescheinigung anfordern','Bei der Behörde nachfragen']],
 ['Thomas Fischer','Aufenthalt','waiting','#0891b2','Verlängerung des Aufenthaltstitels','Beratung zum Aufenthaltstitel',
 [['BAMF','https://www.bamf.de/'],['Esslingen','https://www.esslingen.de/'],['Service-BW','https://www.service-bw.de/'],['Bundesportal','https://verwaltung.bund.de/'],['Auswärtiges Amt','https://www.auswaertiges-amt.de/']],
 ['Gültigkeit des Reisepasses prüfen','Checkliste für den Termin vorbereiten','Versicherungsnachweis sammeln','Bearbeitungsstand prüfen','Termin bestätigen']],
 ['Anna Hoffmann','Steuer','active','#16a34a','Vorbereitung der Steuererklärung','Steuerunterlagen prüfen',
 [['ELSTER','https://www.elster.de/'],['Finanzverwaltung BW','https://finanzamt-bw.fv-bwl.de/'],['BZSt','https://www.bzst.de/'],['Bundesfinanzministerium','https://www.bundesfinanzministerium.de/'],['Gesetze im Internet','https://www.gesetze-im-internet.de/']],
 ['Lohnsteuerbescheinigungen sammeln','Absetzbare Ausgaben sortieren','Steuer-ID prüfen','Entwurf der Steuererklärung vorbereiten','Unterlagen mit dem Kunden besprechen']],
 ['Daniel Wagner','Familienkasse','done','#db2777','Kindergeldantrag','Kindergeldvorgang prüfen',
 [['Familienkasse','https://www.arbeitsagentur.de/familie-und-kinder'],['Familienportal','https://familienportal.de/'],['BundID','https://id.bund.de/'],['Bundesportal','https://verwaltung.bund.de/'],['Service-BW','https://www.service-bw.de/']],
 ['Antragsbestätigung prüfen','Nachweise prüfen','Entscheidung dokumentieren','Schriftverkehr ablegen','Abschlusstermin vereinbaren']]
 ];
 const now=Date.now(), day=(offset,hour=10)=>{const d=clockCivil(now);d.setUTCDate(d.getUTCDate()+offset);d.setUTCHours(hour,0,0,0);return clockResolve(d,true)};
 const item=(x)=>({id:id(),created:now,...x});
 for(const [i,[name,tag,status,color,subject,appointment,sites,tasks]] of cases.entries()){
 const number=s.next++,c={id:id(),number,name,folder:String(number).padStart(6,'0')+'_'+clean(name),email:'demo'+(i+1)+'@example.invalid',phone:'',street:'DEMO Musterstraße '+(i+1),postalCode:'00000',city:'DEMO Musterstadt',country:'Deutschland',status,tags:'DEMO, '+tag,info:'DEMO / TEST — Fiktive Beispieldaten. '+subject+'. Keine echte Person und kein echtes Konto.',favorite:i===0,archived:false,demo:true,demoSubject:subject,color,tasks:tasks.map((title,j)=>item({title,description:'DEMO — '+subject,status:j===0||i===4&&j<4?'done':j===1?'progress':j===2?'waiting':'todo',priority:j===2?'high':'normal',due:day(j===0?-3:j===1?-1:j===2?0:j===3?i+1:7),completed:j===0||i===4&&j<4?now:null})),notes:[item({title:'Erstberatung',description:'DEMO — '+subject+'. Erste Angaben wurden aufgenommen. Vor einer Einreichung alle Anforderungen prüfen.'}),item({title:'Verlaufsnotiz',description:'DEMO — '+tasks[2]+'. Es wurde kein echter Antrag gestellt.'}),item({title:'Unterlagen-Checkliste',description:'DEMO — Beispieldateien stehen nach Auswahl des Speicherordners im Kundenordner bereit.'})],events:[item({title:appointment,description:'DEMO — Simulierter Termin, keine echte Buchung.',due:day(i===0?0:i,9+i)}),item({title:'Unterlagen prüfen',description:'DEMO — Simulierte Wiedervorlage.',due:day(i+7,14)})],reminders:[item({title:'DEMO — '+tasks[4],description:'Beispielerinnerung, keine echte Handlung erforderlich.',due:day(i+1,11),before:15,repeat:'none',done:false,fired:false}),item({title:'DEMO — Wöchentliche Vorgangsprüfung',description:'Beispiel für eine wiederkehrende Erinnerung.',due:day(i+7,15),before:0,repeat:'weekly',done:false,fired:false})],sites:sites.map(([title,url])=>item({title,url})),credentials:[],lastTabs:[],folders:[],created:now+i};
 normalizeClient(c);for(const x of s.defaultFields||[])appendField(c.fields,x,true);s.clients.push(c);log(s,c.id,'Demokunde erstellt');
 }
 reduceDemoOpenTasks(s,now);return true;
}

function nextDate(r){return clockRepeat(r.due,r.repeat)}
const notificationSettingKeys=['notificationsEnabled','notifyAppointments','notifyTasks','notifyStandalone','backgroundNotifications'];
function reminderNotificationEnabled(settings,c,r){
 if(settings.notificationsEnabled===false)return false;
 const kind=r.linkedKind==='events'||r.linkedKind==='tasks'?r.linkedKind:r.linked&&c.events.some(x=>x.id===r.linked)?'events':r.linked&&c.tasks.some(x=>x.id===r.linked)?'tasks':null;
 return kind==='events'?settings.notifyAppointments!==false:kind==='tasks'?settings.notifyTasks!==false:settings.notifyStandalone!==false;
}
const notificationOwnerKey='clientoraNotificationOwner';
const notificationProcessedKey='clientoraNotificationProcessed';
async function notificationOwner(){
 const value=(await chrome.storage.local.get(notificationOwnerKey))[notificationOwnerKey];
 if(typeof value==='string'&&/^[0-9a-f-]{36}$/i.test(value))return value;
 const owner=crypto.randomUUID();await chrome.storage.local.set({[notificationOwnerKey]:owner});return owner;
}
async function notificationNative(action,extra={}){
 const owner=await notificationOwner();
 const packet={owner,...extra};
 if(new TextEncoder().encode(JSON.stringify(packet)).length>60000)throw Error('notificationScheduleTooLarge');
 const reply=await chrome.runtime.sendNativeMessage('com.clientora.filemanager',{action,notification:packet});
 if(!reply?.ok||!reply.notification)throw Error(reply?.error||'notificationHelperUnavailable');
 return reply.notification;
}
function notificationProjection(s){
 const settings={...BASE.settings,...s.settings};
 const enabled=settings.backgroundNotifications===true;
 const items=[];
 if(enabled){
  for(const c of s.clients||[]){
   if(c.archived)continue;
   for(const r of c.reminders||[]){
    if(r.done||!Number.isSafeInteger(r.due)||r.due<=0||!reminderNotificationEnabled({...settings,notificationsEnabled:true},c,r))continue;
    const before=Math.max(0,Math.min(366*24*60,Math.trunc(Number(r.before)||0)));
    items.push({cid:c.id,rid:r.id,due:r.due,fireAt:Math.max(0,r.due-before*60000),repeat:['daily','weekly','monthly','yearly'].includes(r.repeat)?r.repeat:'none',clockMode:settings.clockMode==='local'?'local':'berlin',fired:!!r.fired});
   }
  }
 }
 items.sort((x,y)=>(x.cid+':'+x.rid).localeCompare(y.cid+':'+y.rid));
 return {enabled,automatic:settings.notificationsEnabled!==false,lang:settings.lang,items};
}
async function syncBackgroundNotifications(s){return notificationNative('notificationSync',notificationProjection(s))}
function findNoticeReminder(s,x){
 const c=s.clients.find(c=>c.id===x.cid&&!c.archived);if(!c)return null;
 const r=(c.reminders||[]).find(r=>r.id===x.rid&&!r.done&&r.due===x.due);
 return r?{c,r}:null;
}
function applyNotificationReply(s,reply,processed=new Set()){
 const ack=[],opens=[];let changed=false;
 for(const x of reply.actions||[]){
  if(!x||!(/^[a-f0-9]{32}$/).test(x.id)||!['open','snooze','done'].includes(x.kind))continue;
  if(processed.has(x.id)){ack.push(x.id);continue}
  const target=findNoticeReminder(s,x);
  if(!target){ack.push(x.id);continue}
  if(x.kind==='open'){opens.push(x);continue}
  const r=target.r;
  if(Number.isSafeInteger(x.nextDue)&&x.nextDue>0&&Number.isSafeInteger(x.nextFireAt)&&x.nextFireAt>=0&&x.nextFireAt<=x.nextDue){
   r.due=x.nextDue;r.before=(x.nextDue-x.nextFireAt)/60000;r.fired=false;
  }else if(x.kind==='done'){r.done=true}else{continue}
  changed=true;ack.push(x.id);
 }
 for(const x of reply.receipts||[]){
  const target=findNoticeReminder(s,x);if(target&&!target.r.fired){target.r.fired=true;changed=true}
 }
 return {changed,ack,opens};
}
async function reconcileBackgroundNotifications(s,reply){
 const stored=(await chrome.storage.local.get(notificationProcessedKey))[notificationProcessedKey];
 const processed=new Set(Array.isArray(stored)?stored:[]);
 return {...applyNotificationReply(s,reply,processed),processed};
}
async function acknowledgeBackgroundNotifications(s,applied){
 // Acknowledge only after the updated reminder data is persisted.
 const ack=[...applied.ack];
 for(const x of applied.opens){
  try{if(findNoticeReminder(s,x))await openDashboard(x.cid,'reminders');ack.push(x.id)}catch(e){console.warn('Clientora reminder open:',e.message)}
 }
 if(!ack.length)return;
 for(const id of ack)applied.processed.add(id);
 try{
  await chrome.storage.local.set({[notificationProcessedKey]:[...applied.processed].slice(-600)});
  await notificationNative('notificationAck',{ack});
 }catch(e){console.warn('Clientora notification acknowledgement:',e.message)}
}
async function notifyDue(){if((await chrome.storage.local.get('clientoraCompanion')).clientoraCompanion)return;const s=await state();if(s.notificationShutdownPending===true){await save(s);return}if(s.settings.notificationsEnabled===false)return;if(s.settings.backgroundNotifications===true){await save(s,true);return}if(await chrome.notifications.getPermissionLevel()!=='granted')return;if(s.settings.notificationsEnabled===false)return;let dirty=false;for(const c of s.clients){if(c.archived)continue;for(const r of c.reminders){if(!reminderNotificationEnabled(s.settings,c,r)||r.done||r.fired||!Number.isFinite(r.due)||r.due-(r.before||0)*60000>Date.now())continue;try{await chrome.notifications.create('rem:'+c.id+':'+r.id,{type:'basic',iconUrl:chrome.runtime.getURL('icon.png'),title:'Clientora · '+c.name,message:r.title,...(globalThis.CLIENTORA_FIREFOX?{}:{buttons:[{title:uiText(s.settings.lang,'Open','Öffnen','Aç')},{title:uiText(s.settings.lang,'Snooze 1h','1 Stunde später','1 saat ertele')}]})});r.fired=true;dirty=true}catch(e){console.warn(e)}}}if(dirty)await save(s)}
async function panelCustomerTab(tab){if(!tab||tab.incognito)return false;if(globalThis.CLIENTORA_FIREFOX){if(!urlOK(tab.url)&&!['about:newtab','about:blank'].includes(tab.url))return false;if(tab.pendingUrl&&!urlOK(tab.pendingUrl)&&!['about:newtab','about:blank'].includes(tab.pendingUrl))return false;const bindings=await ffBindings(),matches=Object.keys(bindings).filter(cid=>bindings[cid]===tab.cookieStoreId);if(matches.length!==1)return false;const {data}=await chrome.storage.local.get('data');return !!data?.clients?.some(c=>c.id===matches[0]&&!c.archived)}if(!urlOK(tab.url))return false;const {clientoraCompanion}=await chrome.storage.local.get('clientoraCompanion');if(clientoraCompanion?.token)return true;const m=await maps(),{data}=await chrome.storage.local.get('data');return !!data?.clients?.some(c=>c.id===m[tab.windowId]&&!c.archived)}
async function syncPanelTab(tabId){if(globalThis.CLIENTORA_FIREFOX||!chrome.sidePanel.setOptions)return false;try{const tab=await chrome.tabs.get(tabId),enabled=await panelCustomerTab(tab);const now=await chrome.tabs.get(tabId);if(now.url!==tab.url||now.windowId!==tab.windowId)return false;await chrome.sidePanel.setOptions({tabId,enabled,...(enabled?{path:'panel.html'}:{})});return enabled}catch{return false}}
async function syncPanelTabs(){if(globalThis.CLIENTORA_FIREFOX||!chrome.sidePanel.setOptions)return;await chrome.sidePanel.setOptions({enabled:false});for(const tab of await chrome.tabs.query({}))if(tab.id!=null)await syncPanelTab(tab.id)}
async function openDashboard(cid='',section=''){return chrome.tabs.create({url:chrome.runtime.getURL('index.html')+(cid?'#'+(section==='reminders'?'reminder:':'')+encodeURIComponent(cid):'')})}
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
async function openWorkspace(c,s){
 const m=await maps();
 for(const [wid,cid] of Object.entries(m)){
  if(cid!==c.id)continue;
  // Reopening the dashboard entry must not recreate intentionally closed tabs
  // or continually open a saved URL that has redirected in an existing window.
  try{await chrome.windows.update(Number(wid),{focused:true});return Number(wid)}catch{delete m[wid]}
 }
 const urls=workspaceURLs(c,true);
 const w=await chrome.windows.create({url:urls.length?urls:chrome.runtime.getURL('index.html')+'#'+c.id,type:'normal',focused:true});
 m[w.id]=c.id;await chrome.storage.session.set({windows:m});await markPanel(w.id,true);
 await chrome.action.setBadgeText({text:String(c.number),tabId:w.tabs?.[0]?.id}).catch(()=>{});return w.id;
}
async function dispatch(q){if(q.type==='hubConnect'){await startHubWatch();return true}if((await chrome.storage.local.get('clientoraCompanion')).clientoraCompanion)throw Error('Companion profile: use the scoped customer view');if(q.type==='hubPublishView'){const s=await state(),snapshot=hubProjection(s,q.cid);if(snapshot.archived)throw Error('Client unavailable');const result=await chrome.runtime.sendNativeMessage('com.clientora.filemanager',{action:'hubPublish',clientId:q.cid,marker:q.marker,parts:q.parts,snapshot});if(!result?.ok)throw Error(result?.error||'Hub unavailable');hubPublished.set(q.cid,JSON.stringify(snapshot));return true}if(q.type==='get')return state();if(q.type==='reminderStatus')return reminderStatus();if(q.type==='reminderTest')return reminderTest();if(q.type==='workspaceSaveSite')return workspaceSaveSite(q.windowId,q.cid,q.url,q.title,q.openOnStartup);if(q.type==='panelHidden'){const m=await maps();if(!m[q.windowId]||m[q.windowId]!==q.cid)throw Error('Workspace mismatch');const result=await markPanel(q.windowId,true);if(!result?.ok)await markPanel(q.windowId,false);return result}if(q.type==='googleStatus')return gcStatus();if(q.type==='googleConnect')return gcConnect();if(q.type==='googleDisconnect')return gcDisconnect();if(q.type==='googleList')return gcList();if(q.type==='googleSyncOne')return gcSyncOne(await state(),q.cid,q.itemId);if(q.type==='googleImport')return gcImport(await state(),q.cid,q.remoteId);if(q.type==='googleUnlink')return gcUnlink(q.cid,q.itemId);if(q.type==='googleSyncAll')return gcSyncAll(await state());if(q.type==='ffNewTab'){if(!globalThis.CLIENTORA_FIREFOX)throw Error('Unsupported browser');return ffNewClientTab(q.windowId,q.cid)}if(q.type==='context'){const owner=globalThis.CLIENTORA_FIREFOX?await ffContext(q.windowId,q.tabId):null;const [tab]=await chrome.tabs.query({windowId:q.windowId,active:true});if(!tab||q.tabId!=null&&tab.id!==q.tabId||!await panelCustomerTab(tab))return null;if(globalThis.CLIENTORA_FIREFOX)return owner&&await ffContext(q.windowId,tab.id)===owner?owner:null;const m=await maps();return m[q.windowId]||null}if(q.type==='pendingTemplateSite'){const key='template-site:'+q.token;const x=(await chrome.storage.session.get(key))[key];await chrome.storage.session.remove(key);return x||null}const s=await state();let c=q.cid?client(s,q.cid):null;let result;
if(['actTypeSave','actTypeArchive','actSave','actArchive','actPreviewImport','actImport'].includes(q.type)){if(q.windowId!=null&&(!c||!globalThis.CLIENTORA_FIREFOX||await ffContext(q.windowId)!==c.id))throw Error('Workspace mismatch');const value=actOperate(s,c,q);if(q.type!=='actPreviewImport')await save(s);return value}
switch(q.type){case 'demo':{if(!s.clients.some(c=>c.demo)&&!s.trash.some(t=>t.kind==='client'&&t.item.demo))seedDemo(s);break}
case 'create':{const name=(Object.hasOwn(q,'firstName')||Object.hasOwn(q,'lastName'))?[String(q.firstName??'').trim(),String(q.lastName??'').trim()].filter(Boolean).join(' '):String(q.name||'').trim();if(!name)throw Error('Name required');const number=s.next++;c={id:id(),number,name,folder:String(number).padStart(6,'0')+'_'+clean(name),email:String(q.email||''),phone:String(q.phone||''),street:String(q.street||''),postalCode:String(q.postalCode||''),city:String(q.city||''),country:String(q.country||''),status:'active',tags:'',info:'',favorite:false,archived:false,tasks:[],notes:[],events:[],reminders:[],sites:[],credentials:[],lastTabs:[],created:Date.now()};c.containerColor=chooseClientColor(s.clients);c.color=CLIENT_COLORS[c.containerColor];normalizeClient(c);applyClientContactPatch(c,q);for(const x of s.defaultFields)appendField(c.fields,x,true);for(const t of templateTargets(s,q.tids,q.template,true))applyTemplate(c,t,'all',q.baseDate);s.clients.push(c);log(s,c.id,'Kunde erstellt');result=c;break}
case 'edit':if(Object.hasOwn(q.patch,'containerColor')){if(!validClientColor(q.patch.containerColor))throw Error('Invalid item');c.containerColor=q.patch.containerColor;c.color=CLIENT_COLORS[c.containerColor]}applyClientContactPatch(c,q.patch);for(const k of ['street','postalCode','city','country','status','tags','info','favorite','archived','restore'])if(Object.hasOwn(q.patch,k))c[k]=q.patch[k];log(s,c.id,'Kundendaten geändert');break;
case 'archiveClient':case 'deleteClient':{if(!c.archived){c.archived=true;c.archivedAt=Date.now();log(s,c.id,'Kunde archiviert');}break}
case 'reactivateClient':{if(c.archived){c.archived=false;c.reactivatedAt=Date.now();if(c.status==='done')c.status='active';log(s,c.id,'Kunde reaktiviert');}break}
case 'fieldValues':{if(!Array.isArray(q.values))throw Error('Invalid field values');for(const x of q.values){const field=c.fields.find(y=>y.id===x.id);if(!field)throw Error('Field not found');field.value=String(x.value??'').slice(0,20000)}log(s,c.id,'Kundenfelder aktualisiert');break}
case 'restoreTrash':{const t=s.trash[q.index];if(!t)break;if(t.kind==='client'){if(!s.clients.some(x=>x.id===t.item.id))s.clients.push(normalizeClient(t.item))}else{const target=client(s,t.cid);target[t.kind].push(t.item)}s.trash.splice(q.index,1);break}
case 'add':case 'update':case 'remove':{if(!allowed.includes(q.kind))throw Error('Invalid collection');if(q.kind==='credentials'&&q.type!=='remove'&&(!s.vault||q.vaultRevision!==Vault.revisionOf(s.vault)))throw Error('vaultChanged');const a=c[q.kind];let historyItem=q.item;if(q.type==='add'){const item={...q.item,id:id(),created:Date.now()};if(q.kind==='sites'){item.url=cleanWorkspaceURL(item.url);item.openOnStartup=item.openOnStartup!==false;const previous=a.find(x=>{try{return cleanWorkspaceURL(x.url)===item.url}catch{return false}});if(previous){collectClientWebsite(s,previous);result=previous;break}}if(q.kind==='sites'){a.push(item);collectClientWebsite(s,item)}else a.unshift(item);result=item}else{const i=a.findIndex(x=>x.id===q.itemId);if(i<0)throw Error('Item not found');if(q.kind==='credentials'&&q.type==='update'&&q.expectedCipher!==undefined&&a[i].cipher!==q.expectedCipher)throw Error('credentialEditConflict');if(q.type==='remove'){const [item]=a.splice(i,1);historyItem=item;s.trash.push({kind:q.kind,cid:c.id,item,at:Date.now()})}else{const item={...a[i],...q.item,id:a[i].id};if(q.kind==='sites'&&!urlOK(item.url))throw Error('Invalid URL');a[i]=item;historyItem=item}}log(s,c.id,({tasks:'Aufgaben',notes:'Notizen',events:'Termine',reminders:'Erinnerungen',sites:'Webseiten',credentials:'Zugangsdaten',documents:'Unterlagen'}[q.kind]||q.kind)+' – '+({add:'hinzugefügt',update:'geändert',remove:'entfernt'}[q.type]||q.type)+(q.kind!=='credentials'&&historyItem?.title?': '+String(historyItem.title).slice(0,200)+(historyItem.status?' ['+String(historyItem.status).slice(0,50)+']':''):''));break}
case 'completeReminder':{const r=c.reminders.find(x=>x.id===q.itemId);if(!r)break;const next=nextDate(r);if(next){r.due=next;r.fired=false}else r.done=true;break}
case 'snooze':{const r=c.reminders.find(x=>x.id===q.itemId);if(r){r.due=Date.now()+q.minutes*60000;r.before=0;r.fired=false}break}
case 'notificationReset':{
 await notificationNative('notificationReset',{lang:s.settings.lang});
 s.settings.backgroundNotifications=false;break;
}
case 'settings':{
 if(Object.hasOwn(q.patch,'viewMode')&&!['lite','full'].includes(q.patch.viewMode))throw Error('Invalid view mode');
 if(Object.hasOwn(q.patch,'clockMode')&&!['berlin','local'].includes(q.patch.clockMode))throw Error('Invalid clock mode');
 for(const k of notificationSettingKeys)if(Object.hasOwn(q.patch,k)&&typeof q.patch[k]!=='boolean')throw Error('Invalid notification setting');
 if(q.patch.backgroundNotifications===true&&s.settings.backgroundNotifications!==true){
  try{await notificationNative('notificationAuthorize',{lang:s.settings.lang})}catch(e){console.warn('Clientora notification authorization:',e.message);throw Error('notificationEnableFailed')}
 }
 for(const k of Object.keys(BASE.settings))if(Object.hasOwn(q.patch,k))s.settings[k]=q.patch[k];s.settings.viewMode='lite';s.settings.detail='newTab';s.settings.panel=true;s.settings.notificationsEnabled=false;s.settings.backgroundNotifications=false;
 if((Object.hasOwn(q.patch,'lang')||Object.hasOwn(q.patch,'viewMode'))&&chrome.contextMenus.removeAll)updateMenus(s.settings.lang,s.settings.viewMode);break;
}
case 'vaultLocal':if(!s.vault)await switchVaultMode(s,'local');result=s.vault;break;
case 'vaultMode':{if(q.mode!=='local')throw Error('Invalid vault mode');if(q.revision!==Vault.revisionOf(s.vault))throw Error('vaultChanged');await switchVaultMode(s,'local',q.oldPassword);result=true;break}
case 'siteGroupCreate':case 'siteGroupRename':case 'siteGroupDelete':case 'siteLibraryAdd':case 'siteLibraryEdit':case 'siteLibraryRemove':case 'siteLibraryAssign':{result=siteLibraryOperation(s,q);break}
case 'template':{const t=normalizeTemplate({id:id(),name:requiredText(q.item.name,100)});for(const kind of ['fields','tasks','documents','sites','folders','notes','events','reminders'])for(const x of q.item[kind]||[])addTemplateEntry(t,kind,kind==='folders'?{name:x}:kind==='tasks'||kind==='documents'?(typeof x==='string'?{title:x}:x):kind==='sites'?(typeof x==='string'?{url:x,title:x}:x):x);s.templates.push(t);result=t;break}
case 'templateApply':{for(const t of templateTargets(s,q.tids,q.tid)){applyTemplate(c,t,q.scope||'all',q.baseDate);log(s,c.id,'Vorlage angewendet: '+t.name+(q.scope&&q.scope!=='all'?' – '+({fields:'Kundeninformationen',tasks:'Aufgaben',documents:'Unterlagen-Checkliste',sites:'Webseiten',files:'Dokumente',notes:'Notizen',events:'Termine',reminders:'Erinnerungen'}[q.scope]||q.scope):''));}result=c;break}
case 'templateEntry':{for(const t of templateTargets(s,q.tids,q.tid))addTemplateEntry(t,q.kind,q.item);break}
case 'templateAssetBatch':{if(!Array.isArray(q.entries)||!q.entries.length||q.entries.length>1000)throw Error('templateSelectRequired');const entries=q.entries.map(x=>({t:getTemplate(s,x.tid),name:x.name}));for(const x of entries)addTemplateEntry(x.t,'assets',{name:x.name});break}
case 'templateRename':getTemplate(s,q.tid).name=requiredText(q.name,100);break;
case 'templateRemoveEntry':{const t=getTemplate(s,q.tid);if(!['fields','tasks','documents','sites','folders','assets','notes','events','reminders'].includes(q.kind)||!Number.isInteger(q.index)||q.index<0||q.index>=t[q.kind].length)throw Error('Invalid item');t[q.kind].splice(q.index,1);break}
case 'fieldAdd':{const field=appendField(c.fields,q.item,true);if(q.item.value!==undefined&&!field.value)field.value=String(q.item.value).slice(0,20000);if(q.defaultField)appendField(s.defaultFields,field);result=field;break}
case 'fieldValue':{const field=c.fields.find(x=>x.id===q.fieldId);if(!field)throw Error('Field not found');field.value=String(q.value??'').slice(0,20000);break}
case 'fieldDefault':{const field=c.fields.find(x=>x.id===q.fieldId);if(!field)throw Error('Field not found');appendField(s.defaultFields,field);break}
case 'fieldDefaultAdd':appendField(s.defaultFields,q.item);break;
case 'fieldDefaultRemove':{if(q.label!==undefined)s.defaultFields=s.defaultFields.filter(x=>norm(x.label)!==norm(q.label));else s.defaultFields=s.defaultFields.filter(x=>x.id!==q.fieldId);break}
case 'fieldRemove':c.fields=c.fields.filter(x=>x.id!==q.fieldId);break;
case 'open':if(globalThis.CLIENTORA_FIREFOX)return ffOpenWorkspace(c,s);throw Error('isolatedHelperRequired');
case 'siteMove':{
 if(q.windowId!==undefined){if(!Number.isInteger(q.windowId)||!c||((globalThis.CLIENTORA_FIREFOX?await ffContext(q.windowId):(await maps())[q.windowId])!==c.id))throw Error('Workspace mismatch')}
 result=q.targetId!==undefined?reorderClientSite(c,q.itemId,q.targetId,q.after===true):moveClientSite(c,q.itemId,q.direction);if(result)log(s,c.id,'Webseiten – Reihenfolge geändert');break;
}
case 'panelOpenSite':return panelOpenSavedSite(c,q.windowId,q.itemId);
case 'openSavedSite':if(globalThis.CLIENTORA_FIREFOX)return ffOpenWorkspace(c,s,q.itemId);throw Error('isolatedHelperRequired');
case 'snapshot':return true; // Legacy request; session history is no longer recorded.
case 'history':log(s,c.id,String(q.text).slice(0,500));break;
case 'import':{const d=q.data;if(!d||!Array.isArray(d.clients)||!Number.isInteger(d.next)||!d.clients.every(x=>typeof x.id==='string'&&typeof x.name==='string'&&typeof x.folder==='string'&&/^[\p{L}\p{N}_-]+$/u.test(x.folder)&&allowed.filter(k=>k!=='documents').every(k=>Array.isArray(x[k]))))throw Error('Invalid backup');const restored=upgradeSchema({...BASE,...d,settings:{...BASE.settings,...d.settings,viewMode:'lite',detail:'newTab',panel:true,notificationsEnabled:false,backgroundNotifications:false}});if(!restored.germanContentMigrated){if(!d.settings?.lang||d.settings.lang==='auto')restored.settings.lang='de';migrateGermanContent(restored);restored.germanContentMigrated=true}await save(restored);await chrome.storage.session.remove('windows');return true}
default:throw Error('Unknown operation')}
await save(s);return result??true}
chrome.runtime.onMessage.addListener((q,sender,respond)=>{if(sender.id!==chrome.runtime.id)return;if(!globalThis.CLIENTORA_FIREFOX&&q?.type==='clientoraEdgeOpen'&&sender.frameId===0&&sender.tab?.id!=null&&urlOK(sender.url)){chrome.sidePanel.open({windowId:sender.tab.windowId}).then(()=>{run(()=>markPanel(sender.tab.windowId,false)).catch(console.error);respond({ok:true})},()=>respond({ok:false}));return true}if(!sender.url?.startsWith(chrome.runtime.getURL('')))return;run(()=>dispatch(q)).then(value=>respond({ok:true,value}),e=>respond({ok:false,error:e.message}));return true});
function updateMenus(lang,viewMode='full'){chrome.contextMenus.removeAll(()=>{if(globalThis.CLIENTORA_FIREFOX)chrome.contextMenus.create({id:'ff-open-sidebar',title:uiText(lang,'Clientora Firefox: Open sidebar','Clientora Firefox: Seitenleiste öffnen','Clientora Firefox: Yan paneli aç'),contexts:['all']});chrome.contextMenus.create({id:'client-site',title:uiText(lang,'Clientora: Add page to this client','Clientora: Seite zum Kunden hinzufügen','Clientora: Sayfayı bu müşteriye ekle'),contexts:['page','link']});if(!globalThis.CLIENTORA_FIREFOX)chrome.contextMenus.create({id:'client-download',title:uiText(lang,'Clientora: Save link for this client','Clientora: Link für diesen Kunden speichern','Clientora: Bağlantıyı bu müşteriye kaydet'),contexts:['link']});if(viewMode!=='lite')chrome.contextMenus.create({id:'template-page',title:uiText(lang,'Clientora: Add page to template','Clientora: Seite zur Vorlage hinzufügen','Clientora: Sayfayı şablona ekle'),contexts:['page','link']})})}
chrome.runtime.onInstalled.addListener(()=>{run(async()=>{const s=await state();if(globalThis.CLIENTORA_FIREFOX)await ffSyncClientContainers(s.clients).catch(console.warn);updateMenus(s.settings.lang,s.settings.viewMode);if(!s.isolatedProfilesMigration){await chrome.storage.session.set({windows:{},clientoraPanelHidden:{}});s.isolatedProfilesMigration=true;await save(s)}}).catch(console.error);chrome.alarms.create('tick',{periodInMinutes:1})});
chrome.runtime.onStartup.addListener(()=>{startHubWatch().catch(console.warn);chrome.alarms.create('tick',{periodInMinutes:1});run(async()=>{if(globalThis.CLIENTORA_FIREFOX){const s=await state();await ffSyncClientContainers(s.clients).catch(console.warn)}await notifyDue();if(typeof FS!=='undefined'){try{await FS.autoBackup()}catch(e){console.warn('Automatic backup:',e.message)}try{await FS.customerReports()}catch(e){console.warn('Customer reports:',e.message)}}})});
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='tick')run(async()=>{if((await chrome.storage.local.get('clientoraCompanion')).clientoraCompanion){await startHubWatch();return}await notifyDue();if(typeof FS!=='undefined'){try{await FS.autoBackup()}catch(e){console.warn('Automatic backup:',e.message)}try{await FS.customerReports()}catch(e){console.warn('Customer reports:',e.message)}}})});
/* Firefox sidebar.open must run synchronously in the original click handler,
 * before awaiting storage or tab queries. Panel context still validates the
 * unique registered container and active URL before exposing customer data. */
function firefoxPanelGesture(tab,forcePanel=false){
 if(tab&&!tab.incognito&&(urlOK(tab.url)||['about:newtab','about:blank'].includes(tab.url))&&(!tab.pendingUrl||urlOK(tab.pendingUrl)||['about:newtab','about:blank'].includes(tab.pendingUrl))&&tab.cookieStoreId?.startsWith('firefox-container-')){
  return browser.sidebarAction.open().catch(e=>console.warn('Clientora sidebar:',e.message));
 }
 if(forcePanel)return Promise.resolve();
 return browser.sidebarAction.close().catch(()=>{}).then(()=>openDashboard());
}
async function panelAction(tab,forcePanel=false){
 if(globalThis.CLIENTORA_FIREFOX)return firefoxPanelGesture(tab,forcePanel);
 if(await panelCustomerTab(tab)){try{await syncPanelTab(tab.id);await chrome.sidePanel.open({tabId:tab.id});run(()=>markPanel(tab.windowId,false)).catch(console.error)}catch(e){console.warn('Clientora sidebar:',e.message)}return}
 if(!forcePanel)await openDashboard();
}
chrome.action.onClicked.addListener(tab=>panelAction(tab).catch(console.warn));chrome.commands.onCommand.addListener((command,tab)=>{if(command==='open-client-panel'){if(tab)panelAction(tab,true).catch(console.warn);return}if(globalThis.CLIENTORA_FIREFOX)browser.sidebarAction.close().catch(()=>{});openDashboard().catch(console.warn)});
chrome.windows.onRemoved.addListener(wid=>run(async()=>{if(globalThis.CLIENTORA_FIREFOX)return;const m=await maps();delete m[wid];await chrome.storage.session.set({windows:m});const flags=(await chrome.storage.session.get('clientoraPanelHidden')).clientoraPanelHidden||{};delete flags[wid];await chrome.storage.session.set({clientoraPanelHidden:flags})}));
chrome.tabs.onUpdated.addListener((tid,change,tab)=>{if(change.status==='complete'||change.url){syncPanelTab(tid).catch(console.warn);run(()=>refreshEdgeTab(tid)).catch(console.error)}});
chrome.notifications.onClicked.addListener(n=>{if(n.startsWith('rem:'))openDashboard(n.split(':')[1],'reminders')});chrome.notifications.onButtonClicked?.addListener((n,b)=>{if(!n.startsWith('rem:'))return;const [,cid,itemId]=n.split(':');if(b===0)openDashboard(cid,'reminders');else run(()=>dispatch({type:'snooze',cid,itemId,minutes:60}));chrome.notifications.clear(n)});
chrome.contextMenus.onClicked.addListener((info,tab)=>{if(globalThis.CLIENTORA_FIREFOX&&info.menuItemId==='ff-open-sidebar'){panelAction(tab,true).catch(console.warn);return}if(info.menuItemId==='client-site'){if(!tab)return;const u=info.linkUrl||info.pageUrl||tab.url;if(!urlOK(u))return;run(async()=>{const m=await maps();if(!m[tab.windowId]||globalThis.CLIENTORA_FIREFOX&&await ffContext(tab.windowId,tab.id)!==m[tab.windowId])return;const url=cleanWorkspaceURL(u,true);const result=await workspaceSaveSite(tab.windowId,m[tab.windowId],url,info.linkUrl?new URL(url).hostname:tab.title);await chrome.action.setBadgeText({tabId:tab.id,text:result.duplicate?'=':'✓'}).catch(()=>{})}).catch(console.error);return}if(info.menuItemId==='template-page'){const u=info.linkUrl||info.pageUrl||tab?.url;if(!urlOK(u))return;const url=new URL(u);url.username='';url.password='';url.search='';url.hash='';const token=id();chrome.storage.session.set({['template-site:'+token]:{title:info.linkUrl?url.hostname:(tab?.title||url.hostname),url:url.href}}).then(()=>chrome.tabs.create({url:chrome.runtime.getURL('index.html')+'#template-site:'+token})).catch(console.error);return}if(info.menuItemId!=='client-download'||!tab||!urlOK(info.linkUrl))return;if(globalThis.CLIENTORA_FIREFOX)return;run(async()=>{const m=await maps(),s=await state(),c=s.clients.find(x=>x.id===m[tab.windowId]);if(!c)return;let filename='download';try{filename=decodeURIComponent(new URL(info.linkUrl).pathname.split('/').pop()||'download').replace(/[^\p{L}\p{N}._-]/gu,'_').replace(/^\.+/,'')||'download'}catch{}let targetDir=null;try{if(typeof FS!=='undefined'){const root=await FS.root();const dir=await FS.layoutDir(root,'Kunden','Musteriler');targetDir=dir.name}}catch{}const auto=s.settings.downloads==='auto'&&s.settings.relative&&!!targetDir;const opts={url:info.linkUrl,saveAs:!auto,conflictAction:'uniquify'};if(auto)opts.filename='Clientora/'+targetDir+'/'+c.folder+'/Dokumente/'+filename;const downloadId=await chrome.downloads.download(opts);log(s,c.id,'Download angefordert #'+downloadId);await save(s)})});

const demoGermanPairs=[["Ahmet Yılmaz","Michael Weber"],["Ayşe Demir","Julia Schneider"],["Mehmet Kaya","Thomas Fischer"],["Elif Çelik","Anna Hoffmann"],["Deniz Arslan","Daniel Wagner"],["Jobcenter online follow-up","Rücksprache mit dem Jobcenter"],["Check application receipt","Antragseingang prüfen"],["Collect account statements","Kontoauszüge sammeln"],["Submit missing documents","Fehlende Unterlagen nachreichen"],["Review benefit notice","Leistungsbescheid prüfen"],["Call client","Kunden anrufen"],["Housing allowance application","Wohngeldantrag"],["Housing allowance appointment","Termin bei der Wohngeldstelle"],["Wohngeld information","Informationen zum Wohngeld"],["Check rental contract","Mietvertrag prüfen"],["Collect income statements","Einkommensnachweise sammeln"],["Complete application form","Antragsformular ausfüllen"],["Request landlord confirmation","Vermieterbescheinigung anfordern"],["Follow up with office","Bei der Behörde nachfragen"],["Residence permit renewal","Verlängerung des Aufenthaltstitels"],["Residence permit consultation","Beratung zum Aufenthaltstitel"],["Review passport expiry","Gültigkeit des Reisepasses prüfen"],["Prepare appointment checklist","Checkliste für den Termin vorbereiten"],["Collect insurance evidence","Versicherungsnachweis sammeln"],["Track application response","Bearbeitungsstand prüfen"],["Confirm appointment","Termin bestätigen"],["Tax return preparation","Vorbereitung der Steuererklärung"],["Tax document review","Steuerunterlagen prüfen"],["Collect wage statements","Lohnsteuerbescheinigungen sammeln"],["Sort deductible expenses","Absetzbare Ausgaben sortieren"],["Review tax identification details","Steuer-ID prüfen"],["Prepare draft return","Entwurf der Steuererklärung vorbereiten"],["Review documents with client","Unterlagen mit dem Kunden besprechen"],["Child benefit application","Kindergeldantrag"],["Child benefit case review","Kindergeldvorgang prüfen"],["Review application receipt","Antragsbestätigung prüfen"],["Check supporting documents","Nachweise prüfen"],["Record decision","Entscheidung dokumentieren"],["File correspondence","Schriftverkehr ablegen"],["Schedule final follow-up","Abschlusstermin vereinbaren"],["No real customer or account.","Keine echte Person und kein echtes Konto."],["Initial consultation","Erstberatung"],["Client provided preliminary details. Verify all requirements before submitting anything.","Erste Angaben wurden aufgenommen. Vor einer Einreichung alle Anforderungen prüfen."],["Follow-up note","Verlaufsnotiz"],["No real application has been submitted.","Es wurde kein echter Antrag gestellt."],["Document checklist","Unterlagen-Checkliste"],["Example files are available in the client folder after selecting local storage.","Beispieldateien stehen nach Auswahl des Speicherordners im Kundenordner bereit."],["simulated appointment, not booked.","Simulierter Termin, keine echte Buchung."],["Document review","Unterlagen prüfen"],["simulated follow-up.","Simulierte Wiedervorlage."],["Example reminder; no real action required.","Beispielerinnerung, keine echte Handlung erforderlich."],["Weekly case check","Wöchentliche Vorgangsprüfung"],["Example recurring reminder.","Beispiel für eine wiederkehrende Erinnerung."]];
function translateDemoText(v){if(typeof v!=='string')return v;for(const [en,de] of demoGermanPairs)v=v.split(en).join(de);return v}
function migrateGermanContent(s){
 for(const c of [...s.clients,...(s.trash||[]).filter(x=>x.kind==='client').map(x=>x.item)]){
  if(!c.demo)continue;
  const oldName=c.name;const replacement=demoGermanPairs.slice(0,5).find(x=>x[0]===oldName);if(replacement){c.name=replacement[1];[c.firstName,c.lastName]=splitClientName(c.name)}
  for(const k of ['demoSubject','info'])c[k]=translateDemoText(c[k]);
  for(const k of ['tasks','notes','events','reminders','sites'])for(const item of c[k]||[])for(const prop of ['title','description'])if(item[prop])item[prop]=translateDemoText(item[prop]);
 }
 const german=builtInTemplates('de'),english=builtInTemplates('en'),turkish=builtInTemplates('tr');
 for(const t of s.templates){const de=german.find(x=>x.id===t.id),en=english.find(x=>x.id===t.id),tr=turkish.find(x=>x.id===t.id);if(!de)continue;
  if([en.name,tr.name].includes(t.name))t.name=de.name;
  for(const kind of ['fields','tasks','documents','sites']){const prop=kind==='fields'?'label':'title';for(const item of t[kind]||[]){const idx=en[kind].findIndex((x,i)=>[x[prop],tr[kind][i]?.[prop]].includes(item[prop])&&(kind!=='sites'||x.url===item.url));if(idx>=0)item[prop]=de[kind][idx][prop]}}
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
// Native side panel cannot be resized into a strip. Only a tiny button on allowed webpages is injected.
function setClientoraEdge(show,label){
 const key='__clientoraEdgeHandleV1';let host=globalThis[key];
 if(!show){if(host)host.remove();delete globalThis[key];return true}
 if(host?.isConnected)return true;
 host=document.createElement('div');globalThis[key]=host;
 host.style.cssText='all:initial!important;position:fixed!important;right:0!important;top:48%!important;z-index:2147483647!important;width:32px!important;height:48px!important;display:block!important;pointer-events:auto!important;';
 const shadow=host.attachShadow({mode:'closed'}),button=document.createElement('button');
 button.type='button';button.textContent='‹';button.title=label;button.setAttribute('aria-label',label);
 button.style.cssText='all:initial;box-sizing:border-box;display:flex;align-items:center;justify-content:center;width:32px;height:48px;background:#4f46e5;color:#fff;border:1px solid #4338ca;border-right:0;border-radius:9px 0 0 9px;box-shadow:0 2px 8px #0003;cursor:pointer;font:26px/1 system-ui,sans-serif;';
 button.addEventListener('click',e=>{if(!e.isTrusted)return;e.preventDefault();e.stopPropagation();chrome.runtime.sendMessage({type:'clientoraEdgeOpen'}).then(r=>{if(r?.ok){host.remove();delete globalThis[key]}}).catch(()=>{})});
 shadow.append(button);(document.documentElement||document.body).append(host);return host.isConnected;
}
async function refreshEdgeTab(tabId){if(globalThis.CLIENTORA_FIREFOX)return {ok:false,reason:'edgeUnavailable'};
 try{
 const tab=await chrome.tabs.get(tabId);if(!urlOK(tab.url))return {ok:false,reason:'edgeRestricted'};
 const m=await maps(),flags=(await chrome.storage.session.get('clientoraPanelHidden')).clientoraPanelHidden||{},s=await state();
 const c=s.clients.find(x=>x.id===m[tab.windowId]&&!x.archived),show=!!(s.settings.panelEdge&&c&&flags[tab.windowId]);
 const origin=new URL(tab.url).origin+'/*';if(!await chrome.permissions.contains({origins:[origin]}))return {ok:false,reason:'edgePermissionDenied'};
 const current=await chrome.tabs.get(tabId),now=await maps();if(current.windowId!==tab.windowId||current.url!==tab.url||now[current.windowId]!==m[tab.windowId])return {ok:false,reason:'edgeTabChanged'};
 const result=await chrome.scripting.executeScript({target:{tabId},func:setClientoraEdge,args:[show,uiText(s.settings.lang,'Open Clientora panel','Clientora-Seitenleiste öffnen','Clientora panelini aç')]});
 return {ok:!!result?.[0]?.result&&show,reason:'edgeUnavailable'};
 }catch(e){console.warn('Clientora edge:',e?.message);return {ok:false,reason:'edgeRestricted'}}
}
async function refreshEdgeWindow(wid){
 try{
 const tabs=await chrome.tabs.query({windowId:wid}),active=tabs.find(t=>t.active);
 const result=active?.id!=null?await refreshEdgeTab(active.id):{ok:false,reason:'edgeUnavailable'};
 for(const tab of tabs)if(tab.id!=null&&tab.id!==active?.id)await refreshEdgeTab(tab.id);
 return result;
 }catch{return {ok:false,reason:'edgeUnavailable'}}
}
async function markPanel(wid,hidden){
 const m=await maps();if(!m[wid])return {ok:false,reason:'edgeUnavailable'};
 const flags=(await chrome.storage.session.get('clientoraPanelHidden')).clientoraPanelHidden||{};
 flags[wid]=hidden;await chrome.storage.session.set({clientoraPanelHidden:flags});return refreshEdgeWindow(wid);
}
chrome.sidePanel.onClosed?.addListener(info=>run(()=>markPanel(info.windowId,true)).catch(console.error));
chrome.sidePanel.onOpened?.addListener(info=>run(()=>markPanel(info.windowId,false)).catch(console.error));
chrome.tabs.onActivated?.addListener(info=>{syncPanelTab(info.tabId).catch(console.warn);run(()=>refreshEdgeTab(info.tabId)).catch(console.error)});
chrome.tabs.onCreated?.addListener(tab=>{if(tab.id!=null)syncPanelTab(tab.id).catch(console.warn)});
chrome.tabs.onAttached?.addListener(tabId=>run(()=>refreshEdgeTab(tabId)).catch(console.error));
chrome.storage.onChanged?.addListener((changes,area)=>{
 if(area==='local'&&changes.data&&changes.data.oldValue?.settings?.panelEdge!==changes.data.newValue?.settings?.panelEdge)
 run(async()=>{const m=await maps();for(const wid of Object.keys(m))await refreshEdgeWindow(Number(wid))}).catch(console.error);
});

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
 if(q.type==='siteLibraryAssign'){
  const c=client(s,q.cid);if(c.archived)throw Error('siteLibraryArchived');
  if(!Array.isArray(q.siteIds)||!q.siteIds.length||q.siteIds.length>1000)throw Error('siteLibrarySelect');
  const ids=new Set(q.siteIds),selected=g.sites.filter(x=>ids.has(x.id));
  if(selected.length!==ids.size)throw Error('siteLibraryMissing');
  // Validate the entire selection before changing client state.
  const sites=selected.map(x=>({title:requiredText(x.title,250),url:libraryURL(x.url)}));
  const existing=new Set(c.sites.map(x=>{try{return cleanWorkspaceURL(x.url)}catch{return ''}}));
  let added=0;
  for(const x of sites){if(existing.has(x.url))continue;c.sites.push({id:id(),title:x.title,url:x.url,openOnStartup:true,description:'',created:Date.now()});existing.add(x.url);added++}
  if(added)log(s,c.id,'Webseiten aus Bibliothek hinzugefügt: '+added);
  return {added,skipped:sites.length-added};
 }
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

async function reminderStatus(){
 const level=await chrome.notifications.getPermissionLevel();
 let alarm=await chrome.alarms.get('tick');
 if(!alarm){await chrome.alarms.create('tick',{periodInMinutes:1});alarm=await chrome.alarms.get('tick')}
 const s=await state();let helper=null,helperError='';if(s.settings.backgroundNotifications===true){try{helper=await notificationNative('notificationStatus')}catch(e){helperError=String(e.message||e)}}
 return {permission:level,scheduled:!!alarm,helper,helperError};
}
async function reminderTest(){
 const s=await state();if(s.settings.backgroundNotifications===true){await notificationNative('notificationTest',{lang:s.settings.lang});return {accepted:true,listed:null,helper:true}}
 const status=await reminderStatus();if(status.permission!=='granted')throw Error('reminderPermissionDenied');
 const id='clientora-test:'+Date.now();await chrome.notifications.create(id,{type:'basic',iconUrl:chrome.runtime.getURL('icon.png'),title:globalThis.CLIENTORA_FIREFOX?'Clientora Firefox':'Clientora Chrome',message:uiText(s.settings.lang,'Test reminder — notification check.','Test-Erinnerung – Benachrichtigungstest.','Test hatırlatması – bildirim denemesi.')});
 let listed=null;try{const all=await chrome.notifications.getAll();listed=Object.hasOwn(all,id)}catch(e){console.warn('Clientora notification status:',e.message)}return {accepted:true,listed};
}

async function panelOpenSavedSite(c,wid,itemId){
 if(!c||c.archived||!Number.isInteger(wid))throw Error('Workspace mismatch');
 const item=(c.sites||[]).find(x=>x.id===itemId),url=item&&workspaceURLs({sites:[item]})[0];if(!url)throw Error('Invalid URL');
 if(globalThis.CLIENTORA_FIREFOX)return ffOpenPanelSite(c,wid,url);
 const m=await maps();if(m[wid]!==c.id)throw Error('Workspace mismatch');
 const tab=await chrome.tabs.create({windowId:wid,url,active:true});return tab.id;
}
async function openSavedSite(c,s,itemId){
 const item=(c.sites||[]).find(x=>x.id===itemId);
 if(!item||!workspaceURLs({sites:[item]}).length)throw Error('Invalid URL');
 const m=await maps();
 for(const [wid,cid] of Object.entries(m)){
  if(cid!==c.id)continue;
  let tabs;try{tabs=await chrome.tabs.query({windowId:Number(wid)});if(!tabs.length)continue;await chrome.windows.update(Number(wid),{focused:true})}catch{continue}
  const url=new URL(item.url).href,existing=tabs.find(t=>[t.pendingUrl,t.url].includes(url));
  if(existing)await chrome.tabs.update(existing.id,{active:true});else await chrome.tabs.create({windowId:Number(wid),url});
  return Number(wid);
 }
 // A new workspace already opens every saved URL; do not open this site again.
 return openWorkspace(c,s);
}


// Central data stays in the original extension. The local Helper holds only
// explicit, read-only, per-customer projections; never the central vault/key.
function hubProjection(s,cid){
 const c=s.clients.find(x=>x.id===cid);
 if(!c||c.archived)return {cid,archived:true,lang:s.settings.lang};
 const clip=(v,n=1500)=>String(v??'').slice(0,n);
 const safeURL=raw=>{try{const u=new URL(raw);if(!['http:','https:'].includes(u.protocol))return '';u.username='';u.password='';u.search='';u.hash='';return u.href}catch{return ''}};
 const select=(items,keys)=> (items||[]).slice(0,120).map(x=>Object.fromEntries(keys.map(k=>[k,typeof x[k]==='string'?clip(x[k]):x[k]??null])));
 const snapshot={cid,name:clip(c.name,250),number:c.number,color:c.color,containerColor:c.containerColor,lang:s.settings.lang,theme:s.settings.theme,clockMode:s.settings.clockMode,viewMode:s.settings.viewMode||'full',status:c.status,email:clip(c.email,300),phone:clip(c.phone,100),address:clip([c.street,c.postalCode,c.city,c.country].filter(Boolean).join(', '),500),
 tasks:select(c.tasks,['id','title','description','status','due','priority']),
 notes:select(c.notes,['id','title','description','created']),
 documents:select(c.documents,['id','title','description','status']),
 events:select(c.events,['id','title','description','due']),
 reminders:select(c.reminders,['id','title','description','due','done']),
 sites:(c.sites||[]).slice(0,120).map(x=>({title:clip(x.title,250),url:safeURL(x.url),openOnStartup:x.openOnStartup!==false})).filter(x=>x.url),
 partial:['tasks','notes','documents','events','reminders','sites'].some(k=>(c[k]||[]).length>120||c[k]?.some(x=>String(x.description||'').length>1500))};
 const size=()=>new TextEncoder().encode(JSON.stringify(snapshot)).length;
 while(size()>50000){const key=['notes','tasks','documents','events','reminders','sites'].sort((a,b)=>snapshot[b].length-snapshot[a].length)[0];if(!snapshot[key].length)throw Error('Customer view too large');snapshot[key].pop();snapshot.partial=true}
 return snapshot;
}
async function publishBoundViews(s){if(globalThis.CLIENTORA_FIREFOX)return;
 const local=await chrome.storage.local.get(['clientoraCompanion','clientoraHubBindings']);
 if(local.clientoraCompanion||!local.clientoraHubBindings)return;
 for(const [cid,binding] of Object.entries(local.clientoraHubBindings)){
  try{
   const snapshot=hubProjection(s,cid),encoded=JSON.stringify(snapshot);
   if(hubPublished.get(cid)===encoded)continue;
   const r=await chrome.runtime.sendNativeMessage('com.clientora.filemanager',{action:'hubPublish',clientId:cid,marker:binding.marker,parts:binding.parts,snapshot});
   if(!r?.ok)throw Error(r?.error||'Hub unavailable');
   hubPublished.set(cid,encoded);
  }catch(e){console.warn('Clientora customer view:',e.message)}
 }
}
const hubPublished=new Map();
let hubPort=null,hubConnecting=false;
async function focusCompanionWindow(message){
 const urls=(message.focus||[]).filter(urlOK);
 const windows=await chrome.windows.getAll({windowTypes:['normal']});
 if(windows.length){
  let target=windows.find(w=>w.focused);
  if(!target){const last=await chrome.windows.getLastFocused({windowTypes:['normal']}).catch(()=>null);target=windows.find(w=>w.id===last?.id)||windows[0]}
  await chrome.windows.update(target.id,{focused:true,...(target.state==='minimized'?{state:'normal'}:{})});
  if(message.openSite&&urls.length===1){
   const tabs=await chrome.tabs.query({windowId:target.id});const url=new URL(urls[0]).href;
   const old=tabs.find(t=>t.url===url||t.pendingUrl===url);
   if(old)await chrome.tabs.update(old.id,{active:true});else await chrome.tabs.create({windowId:target.id,url});
  }
  return;
 }
 await chrome.windows.create({type:'normal',focused:true,url:urls.length?urls:['about:blank']});
}
async function startHubWatch(){if(globalThis.CLIENTORA_FIREFOX)return;
 if(hubPort||hubConnecting)return;
 hubConnecting=true;
 try{
  const {clientoraCompanion:binding}=await chrome.storage.local.get('clientoraCompanion');
  if(!binding?.token||!await chrome.permissions.contains({permissions:['nativeMessaging']}))return;
  const p=chrome.runtime.connectNative('com.clientora.filemanager');hubPort=p;
  p.onDisconnect.addListener(()=>{if(hubPort===p)hubPort=null;void chrome.runtime.lastError});
  p.onMessage.addListener(message=>{if(!message?.ok){p.disconnect();return}if(message.focusId)focusCompanionWindow(message).catch(console.warn)});
  p.postMessage({action:'hubWatch',token:binding.token});
  await syncPanelTabs().catch(console.warn);await chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(()=>{});
 }finally{hubConnecting=false}
}
startHubWatch().catch(console.warn);syncPanelTabs().catch(console.warn);
