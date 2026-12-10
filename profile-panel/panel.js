'use strict';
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
const host='com.clientora.profileviewer',root=document.getElementById('app'),dialog=document.getElementById('dialog');
let inlineDirty=false,draggedSite=null;let section='credentials',generation=0,stamp='',editing=false,pending=null,docPath=[],documentFilter='all',scrollKey='',completedOpen=false,docsOpen=true,credentialEpoch=0,lastPairAttempt=0,refreshBusy=false,refreshQueued=false;
const sections=[['general','Kundendaten'],['documents','Dokumente'],['tasks','Aufgaben'],['notes','Notizen'],['sites','Webseiten'],['credentials','Passwörter']];
const statuses={missing:'Fehlend',requested:'Angefordert',received:'Prüfung',verified:'Erledigt'};
function node(tag,text='',cls=''){const e=document.createElement(tag);e.textContent=String(text);if(cls)e.className=cls;return e}
function div(cls,...children){const e=node('div','',cls);e.append(...children.filter(Boolean));return e}
function small(text){return node('small',text??'')}
function card(...children){return div('card',...children)}
function h(text){return node('h2',text)}
function button(text,fn,cls='',label=''){const b=node('button',text,cls);b.type='button';if(label){b.title=label;b.setAttribute('aria-label',label)}b.onclick=()=>{try{Promise.resolve(fn()).catch(showError)}catch(e){showError(e)}};return b}
function icon(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'17',height:'17',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 const path=d=>{const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p)};
 if(name==='copy'){path('M8 8h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10a2 2 0 0 1 1-2Z');path('M16 8V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3')}
 else if(name==='globe')path('M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M2 12h20M12 2c5 5 5 15 0 20M12 2c-5 5-5 15 0 20');
 else if(name==='edit')path('M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L9 17l-4 1 1-4Z');
 else if(name==='folder')path('M3 5h6l2 3h10v12H3Z');
 else if(name==='file')path('M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8M8 16h8');
 else if(name==='refresh')path('M20 11a8 8 0 1 0-2 7M20 3v8h-8');
 else if(name==='external')path('M13 5h6v6M19 5l-9 9M19 13v6H5V5h6');
 else{path('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z');const circle=document.createElementNS(ns,'circle');for(const [k,v] of Object.entries({cx:'12',cy:'12',r:'3'}))circle.setAttribute(k,v);svg.append(circle);if(name==='eyeOff')path('M3 3l18 18')}
 return svg;
}
function iconButton(name,label,fn){const b=button('',fn,'credential-icon',label);b.append(icon(name));return b}
function showError(e){const text=e?.message||String(e);if(dialog.open){let error=dialog.querySelector('.profile-error');if(!error){error=node('p','','profile-error');dialog.append(error)}error.textContent=text;return}stamp='';const prev=root.querySelector('.profile-error');if(prev)prev.remove();const msg=div('profile-error',node('p',text),button('Erneut versuchen',()=>refresh(true)));root.prepend(msg)}
async function native(action,token,extra={}){const r=await browser.runtime.sendNativeMessage(host,{action,token,...extra});if(!r?.ok)throw Error(r?.error||'Clientora Helper nicht verbunden');return r}
function checked(s,b){if(!s||s.cid!==b.cid||s.archived||s.expiresAt<=Date.now())throw Error('Kundenansicht abgelaufen oder archiviert; Hauptprofil öffnen');return s}
async function live(b){const {binding}=await browser.storage.local.get('binding');if(binding?.token!==b.token||binding?.cid!==b.cid)throw Error('Kundenverbindung geändert');return checked((await native('hubGet',b.token)).snapshot,b)}
async function transportKey(token){return crypto.subtle.importKey('raw',Uint8Array.from(token.match(/../g),v=>parseInt(v,16)),{name:'AES-GCM'},false,['encrypt','decrypt'])}
const unb64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
function b64(a){let s='';for(const n of new Uint8Array(a))s+=String.fromCharCode(n);return btoa(s)}
async function decryptRegistration(s,token){
 if(!s.registration)return [];
 const key=await transportKey(token),raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(s.registration.iv),additionalData:new TextEncoder().encode('clientora-profile-registration-v1:'+s.cid)},key,unb64(s.registration.cipher));
 return JSON.parse(new TextDecoder().decode(raw));
}
async function liveCredential(b,r){const latest=await live(b),records=await decryptRegistration(latest,b.token);if(!records.some(x=>JSON.stringify(x)===JSON.stringify(r)))throw Error('Zugangsdaten geändert. Bitte aktualisieren.');return r}
async function liveCopy(b,value,kind,record=null){
 const latest=await live(b);let valid=false;
 if(kind==='email')valid=[...(latest.emails||[]),latest.email,...(latest.contact?.emails||[])].includes(value);
 else if(kind==='phone')valid=[latest.phone,...(latest.contact?.phones||[])].includes(value);
 else if(kind==='contact')valid=latest.contact?.[record]===value;
 else if(kind==='field')valid=latest.fields?.some(x=>x.id===record&&String(x.value)===String(value));
 else if(kind==='extra')valid=['tags','info'].includes(record)&&latest[record]===value;
 if(!valid)throw Error('Daten geändert. Bitte aktualisieren.');
 await navigator.clipboard.writeText(String(value??''));
}
function pair(){
 document.title='Clientora';browser.sidebarAction.setTitle({title:'Clientora'}).catch(()=>{});
 root.classList.remove('panel-shell');
 const allow=button('Zugriff erlauben',async()=>{
  if(!await browser.permissions.request({permissions:['nativeMessaging']}))return;
  const ok=await browser.runtime.sendMessage({action:'autoPair'});
  if(!ok){stamp='';await refresh(true);return}
  stamp='';await refresh(true);
 },'primary');
 const hint=small('Einmalig den Zugriff auf Clientora Helper erlauben. Die Kundenverbindung wird automatisch eingerichtet.');
 const input=node('input');input.type='password';input.autocomplete='off';input.placeholder='Verbindungscode';
 const submit=button('Verbinden',async()=>{
  const token=input.value.trim().toLowerCase();if(!/^[a-f0-9]{64}$/.test(token))throw Error('Ungültiger Verbindungscode');
  if(!await browser.permissions.request({permissions:['nativeMessaging']}))return;
  const {snapshot:s}=await native('hubGet',token);
  if(!s?.cid||s.archived||s.expiresAt<=Date.now())throw Error('Kundenansicht nicht verfügbar');
  if(!confirm('Dieses Profil mit '+s.name+' verbinden?'))return;
  await browser.storage.local.set({binding:{token,cid:s.cid}});input.value='';stamp='';await refresh(true);
 });
 const fallback=node('details');fallback.append(node('summary','Manuelle Verbindung'),small('Nur falls die automatische Verbindung nicht möglich ist.'),input,submit);
 const box=card(h('Clientora'),hint,allow,fallback);box.classList.add('profile-pair');root.replaceChildren(div('wrap',box));
 browser.permissions.contains({permissions:['nativeMessaging']}).then(granted=>{if(granted&&allow.isConnected){allow.textContent='Erneut verbinden';hint.textContent='Keine automatische Startverbindung verfügbar. Öffnen Sie das Kundenprofil erneut über Clientora Manager.'}}).catch(()=>{});
}
function selectSection(v,filter='all'){if(inlineDirty&&!confirm('Ungespeicherte Änderungen verwerfen?')){const select=document.getElementById('panel-section-select');if(select)select.value=section;return}inlineDirty=false;section=v;docPath=[];documentFilter=filter;stamp='';credentialEpoch++;return refresh(true)}
function metric(value,label,cls,active,fn){const m=button('',fn,'metric '+cls+(active?' customer-metric-selected':''));m.setAttribute('aria-pressed',String(active));m.append(div('number',String(value)),small(label));return m}
function metrics(s){const counts=s.metrics||{tasks:(s.tasks||[]).filter(x=>x.status!=='done').length,outstanding:(s.documents||[]).filter(x=>!['verified','received'].includes(x.status)).length,review:(s.documents||[]).filter(x=>x.status==='received').length};return div('dashboard-metrics unified-overview-metrics customer-header-metrics',metric(counts.tasks,'Aufgaben','',section==='tasks',()=>selectSection('tasks')),metric(counts.outstanding,'Fehlende','doc-metric doc-outstanding',section==='documents'&&documentFilter==='outstanding',()=>selectSection('documents','outstanding')),metric(counts.review,'Prüfung','doc-metric doc-review',section==='documents'&&documentFilter==='review',()=>selectSection('documents','review')))}
function heading(s,b){
 const name=node('h1',s.name,'client-color-title panel-customer-name');
 const colors={blue:'#2563eb',turquoise:'#0d9488',green:'#16a34a',yellow:'#ca8a04',orange:'#ea580c',red:'#dc2626',pink:'#db2777',purple:'#9333ea',gray:'#64748b'};
 name.style.setProperty('--client-color',/^#[0-9a-f]{6}$/i.test(s.color||'')?s.color:colors[s.containerColor]||colors.blue);
 const select=node('select','','panel-section-select');select.id='panel-section-select';select.setAttribute('aria-label','Bereich');
 for(const [v,label] of sections){const option=node('option',label);option.value=v;select.append(option)}select.value=section;select.onchange=()=>selectSection(select.value);
 const label=node('label','Bereich','panel-section-label');label.htmlFor=select.id;
 const save=button('+ Aktuelle Webseite speichern',()=>saveCurrentSite(s,b),'primary panel-save-site');save.disabled=!!pending||s.panelEditSchema!==2;
 const refreshButton=iconButton('refresh','Aktualisieren',()=>{if(inlineDirty&&!confirm('Ungespeicherte Änderungen verwerfen?'))return;inlineDirty=false;return refresh(true)});
 const hide=button('‹',()=>browser.sidebarAction.close(),'panel-hide','Seitenleiste ausblenden');
 return div('panel-client-heading',name,div('profile-heading-actions',save,refreshButton,hide),div('panel-section-picker',label,select),metrics(s));
}
function menu(actions){const trigger=button('⋯',()=>{
 dialog.replaceChildren(h('Optionen'),div('field-menu',...actions.map(([label,fn,danger])=>button(label,()=>{dialog.close();return fn()},danger?'danger':''))),button('Abbrechen',()=>dialog.close()));dialog.showModal();
 },'panel-more','Optionen');trigger.disabled=!!pending;return trigger}
function empty(text='Keine Einträge'){return small(text)}
function formatted(value,s){if(!Number.isFinite(value)||!value)return '';try{return new Intl.DateTimeFormat(s.lang==='tr'?'tr-TR':'de-DE',{dateStyle:'short',timeStyle:'short',...(s.clockMode==='local'?{}:{timeZone:'Europe/Berlin'})}).format(new Date(value))}catch{return ''}}
function beginEdit(title,fields,onSave){
 editing=true;generation++;const frm=node('form','','profile-editor'),inputs={};
 for(const f of fields){
  const [key,label,type,value,opts,max]=f,lab=node('label',label),input=node(type==='textarea'?'textarea':type==='select'?'select':'input');input.name=key;
  if(type==='select'){for(const [v,text] of opts){const o=node('option',text);o.value=v;input.append(o)}}
  else if(type!=='textarea')input.type=type;
  if(type==='checkbox')input.checked=!!value;else input.value=value??'';
  if(max)input.maxLength=max;input.autocomplete='off';inputs[key]=input;lab.append(input);frm.append(lab);
 }
 const save=node('button','Speichern','primary');save.type='submit';frm.append(div('row',div('spacer'),button('Abbrechen',()=>dialog.close()),save));
 frm.onsubmit=async ev=>{ev.preventDefault();save.disabled=true;const values=Object.fromEntries(Object.entries(inputs).map(([k,input])=>[k,input.type==='checkbox'?input.checked:input.value]));try{await onSave(values);dialog.close()}catch(e){save.disabled=false;showError(e)}};
 dialog.replaceChildren(h(title),frm);dialog.showModal();
}
async function submitEdit(b,kind,operation,item,patch,baseOverride){
 if(pending)throw Error('Eine Änderung wartet noch auf Clientora Manager.');
 const local=await browser.storage.local.get('clientoraBookmarkSync');
 if(local.clientoraBookmarkSync?.cid===b.cid&&local.clientoraBookmarkSync?.pending)throw Error('Lesezeichen-Synchronisierung wartet auf Clientora Manager. Bitte kurz erneut versuchen.');
 const fresh=await live(b);if(kind&&fresh.panelEditSchema!==2)throw Error('Bitte Clientora Manager aktualisieren.');
 const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join(''),itemId=item?.id||'';
 let base=baseOverride===undefined?(item||null):baseOverride;
 if(kind==='credentials'){
  if(item)await liveCredential(b,item);
  const digest=item?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(item)))),x=>x.toString(16).padStart(2,'0')).join(''):null;
  const key=await transportKey(b.token),iv=crypto.getRandomValues(new Uint8Array(12)),aad='clientora-profile-edit-v1:'+b.cid+':'+id+':'+operation+':'+itemId;
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(aad)},key,new TextEncoder().encode(JSON.stringify({base:digest,value:patch})));
  base=null;patch={iv:b64(iv),cipher:b64(cipher)};
 }
 const request={id,base,patch,...(kind?{kind,operation,...(itemId?{itemId}:{})}:{})};
 const r=await native(kind?'customerCollectionEdit':'customerEdit',b.token,{snapshot:request});pending=r.file.id;await browser.storage.local.set({pendingEdit:{id:pending,cid:b.cid}});stamp='';if(!editing)await refresh(true);
}
function removeItem(s,b,kind,x){if(confirm('Eintrag wirklich entfernen?'))return submitEdit(b,kind,'remove',x,{});}
function contactCopy(s,b,key,label,value,kind='contact',record=key){const copy=iconButton('copy',label+' · Kopieren',()=>liveCopy(b,value,kind,record));copy.disabled=!value;const input=node('input');input.value=value||'';input.readOnly=true;input.setAttribute('aria-label',label);return div('customer-info-row customer-copy-row',node('span',label,'customer-field-label'),input,copy)}
function general(s,b){
 const c=s.contact;if(!c)return [card(h('Kundendaten'),small('Kundendaten im Hauptprofil prüfen.'))];
 const full=s.panelEditSchema===2,base=Object.fromEntries(Object.entries(full?{...c,tags:s.tags||'',info:s.info||''}:c).map(([k,v])=>[k,Array.isArray(v)?[...v]:v]));
 const draft=Object.fromEntries(Object.entries(base).map(([k,v])=>[k,Array.isArray(v)?[...v]:v]));
 const defs=[['firstName','Vorname','text'],['lastName','Nachname','text'],['emails','E-Mail','email'],['phones','Telefon','tel'],['street','Straße','text'],['postalCode','PLZ','text'],['city','Ort','text'],['country','Land','text'],['tags','Stichwörter','text'],['info','Weitere Informationen','textarea']];
 const frm=node('form'),save=node('button','Speichern','primary compact');save.type='submit';save.disabled=true;
 const state=small('');
 const update=()=>{inlineDirty=Object.keys(base).some(k=>JSON.stringify(base[k])!==JSON.stringify(draft[k]));save.disabled=!!pending||!inlineDirty;state.textContent=inlineDirty?'Ungespeicherte Änderungen':''};
 const copyInput=(label,input)=>{const copy=iconButton('copy',label+' · Kopieren',async()=>{await live(b);if(input.value)await navigator.clipboard.writeText(input.value)});copy.disabled=!input.value;return copy};
 const lines=[];
 for(const [key,label,type] of defs){
  if(['emails','phones'].includes(key)){
   const list=div('customer-contact-values'),values=draft[key];if(!values.length)values.push('');
   const draw=()=>{list.replaceChildren(...values.map((value,i)=>{
    const input=node('input');input.type=type;input.value=value;input.autocomplete='off';input.maxLength=300;input.disabled=!!pending;input.setAttribute('aria-label',label);
    const copy=copyInput(label,input);input.oninput=()=>{values[i]=input.value;copy.disabled=!input.value;update()};
    const remove=button('×',()=>{values.splice(i,1);draw();update()},'contact-remove','Entfernen');remove.disabled=!!pending;
    return div('customer-contact-line',input,copy,values.length>1?remove:null);
   }),button('+ '+label,()=>{if(pending)return;values.push('');draw();update();list.querySelectorAll('input')[values.length-1]?.focus()},'compact contact-add'))};
   draw();lines.push(div('customer-info-row customer-contact-group',node('span',label,'customer-field-label'),list));continue;
  }
  const input=node(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;input.value=draft[key]??s[key]??'';input.autocomplete='off';input.maxLength=['tags','info'].includes(key)?1500:500;input.disabled=!!pending||(!full&&['tags','info'].includes(key));input.setAttribute('aria-label',label);
  const copy=copyInput(label,input);input.oninput=()=>{draft[key]=input.value;copy.disabled=!input.value;update()};
  lines.push(div('customer-info-row customer-copy-row',node('span',label,'customer-field-label'),input,copy));
 }
 // Empty placeholder lines are not changes until the user actually edits.
 for(const k of ['emails','phones'])if(!base[k].length&&draft[k].length===1&&!draft[k][0])base[k]=[''];
 frm.append(div('customer-info-list',...lines),div('row',state,div('spacer'),save));
 frm.onsubmit=async ev=>{ev.preventDefault();if(!inlineDirty||pending)return;const patch=Object.fromEntries(Object.entries(draft).map(([k,v])=>[k,Array.isArray(v)?v.map(x=>x.trim()).filter(Boolean):String(v).trim()]));const original=Object.fromEntries(Object.entries(base).map(([k,v])=>[k,Array.isArray(v)?v.filter(Boolean):v]));if(!patch.firstName&&!patch.lastName){showError(Error('Name erforderlich'));return}
  save.disabled=true;inlineDirty=false;try{await submitEdit(b,full?'details':'','update',null,patch,original)}catch(e){inlineDirty=true;save.disabled=false;showError(e)}
 };
 const out=[card(h('Kundendaten'),frm)];
 const custom=(s.fields||[]).filter(x=>String(x.value??'').trim()!=='');
 if(custom.length)out.push(card(h('Zusätzliche Felder'),...custom.map(x=>div('panel-custom-field',div('panel-custom-field-text',small(x.label),node('span',x.value)),iconButton('copy',x.label+' · Kopieren',()=>liveCopy(b,x.value,'field',x.id))))));
 return out;
}
function credentialPasswordLine(b,r,password,label){
 const masked='••••••••••••',value=node('span',masked,'credential-password');let shown=false,timer=null;const epoch=credentialEpoch;
 const hide=()=>{shown=false;value.textContent=masked;toggle.replaceChildren(icon('eye'));toggle.setAttribute('aria-pressed','false');clearTimeout(timer)};
 const toggle=iconButton('eye','Passwort anzeigen / ausblenden',async()=>{if(shown){hide();return}await liveCredential(b,r);if(epoch!==credentialEpoch||!value.isConnected)return;shown=true;value.textContent=password;toggle.replaceChildren(icon('eyeOff'));toggle.setAttribute('aria-pressed','true');timer=setTimeout(hide,20000)});toggle.setAttribute('aria-pressed','false');toggle.disabled=!password;
 const copy=iconButton('copy',label+' · Kopieren',async()=>{await liveCredential(b,r);await navigator.clipboard.writeText(password)});copy.disabled=!password;
 return div('credential-line credential-password-line',div('credential-value',value),toggle,copy);
}
function credentialEditor(s,b,r=null,restorePassword=null){
 beginEdit(r?'Passwort bearbeiten':'Passwort hinzufügen',[['title','Bezeichnung','text',r?.title||'',null,250],['origin','Webseite (optional)','url',r?.origin||'',null,8192],['user','Benutzername','text',r?.user||'',null,500],['password','Passwort','password',restorePassword??r?.password??'',null,2000]],async v=>{
  if(!v.title.trim()||(!v.user.trim()&&!v.password))throw Error('Bezeichnung und Benutzername oder Passwort erforderlich');
  if(v.origin){const u=new URL(v.origin);if(u.protocol!=='https:'||u.username||u.password)throw Error('HTTPS erforderlich');v.origin=u.origin}
  await submitEdit(b,'credentials',r?'update':'add',r,v);
 });
}
function credentials(s,b,records){
 const add=button('+ Hinzufügen',()=>credentialEditor(s,b),'primary');add.disabled=!!pending||!s.credentialsEditable||s.panelEditSchema!==2;
 const list=div('credential-list');
 for(const r of records){
  const userCopy=iconButton('copy','Benutzername · Kopieren',async()=>{await liveCredential(b,r);await navigator.clipboard.writeText(r.user||'')});userCopy.disabled=!r.user;
  const title=div('credential-site',node('strong',r.title),small(String(r.origin||'').replace(/^https:\/\/(?:www\.)?/i,'')));
  const edit=iconButton('edit','Bearbeiten',()=>credentialEditor(s,b,r));edit.disabled=!!pending||!s.credentialsEditable||s.panelEditSchema!==2||!r.id;
  const more=menu([['Entfernen',()=>removeItem(s,b,'credentials',r),true]]);more.disabled=!!pending||!s.credentialsEditable||s.panelEditSchema!==2||!r.id;
  const history=node('details','','credential-history');history.append(node('summary','Passwortverlauf ('+(r.passwordHistory?.length||0)+'/5)'));
  if(r.passwordHistory?.length)for(const [i,x] of r.passwordHistory.entries())history.append(div('credential-history-item',small('Vorheriges Passwort '+(i+1)+(x.changedAt?' · '+formatted(x.changedAt,s):'')),credentialPasswordLine(b,r,x.password,'Vorheriges Passwort'),button('Wiederherstellen',()=>credentialEditor(s,b,r,x.password),'compact')));
  else history.append(small('Keine früheren Passwörter'));
  list.append(div('credential-entry credential-list-item',div('credential-heading',div('credential-site-mark',icon('globe')),title,div('credential-heading-actions',edit,more)),div('credential-line credential-user-line',div('credential-value',node('span',r.user||'—')),userCopy),credentialPasswordLine(b,r,r.password||'','Passwort'),div('credential-footer',history)));
 }
 if(!records.length)list.append(empty());
 const box=div('card credential-vault',div('credential-vault-heading',h('Passwörter'),add),small(s.name),list);
 if(s.registrationUnavailable)box.append(small('Einige Zugangsdaten sind nur im Hauptprofil verfügbar.'));
 return [box];
}
function collectionEditor(s,b,kind,x=null,preset={}){
 const label={tasks:'Aufgabe',documents:'Unterlage',notes:'Notiz',sites:'Webseite'}[kind],v=x||preset;
 const fields=[['title','Titel','text',v.title||'',null,250],['description','Beschreibung','textarea',v.description||'',null,1500]];
 if(kind==='documents')fields.push(['status','Status','select',v.status||'missing',Object.entries(statuses)]);
 if(kind==='tasks'){let due='';if(v.due)due=clockInputString(v.due);fields.push(['due','Fällig am','datetime-local',due])}
 if(kind==='sites')fields.push(['url','Webseite','url',v.url||'',null,8192],['openOnStartup','Beim Profilstart öffnen','checkbox',v.openOnStartup!==false]);
 beginEdit(label+(x?' bearbeiten':' hinzufügen'),fields,async p=>{
  if(!p.title.trim())throw Error('Titel erforderlich');
  if(kind==='tasks')p.due=p.due?clockInput(p.due,x?.due):null;
  if(kind==='sites'){const u=new URL(p.url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Ungültige Webseite');u.search='';u.hash='';p.url=u.href}
  // Only changed fields are sent; don't truncate an unchanged long field.
  if(x)for(const k of Object.keys(p))if(p[k]===(x[k]??(typeof p[k]==='string'?'':null)))delete p[k];
  if(Object.keys(p).length)await submitEdit(b,kind,x?'update':'add',x,p);
 });
}
function addButton(s,b,kind){const a=button('+ Hinzufügen',()=>collectionEditor(s,b,kind),'primary compact');a.disabled=!!pending||s.panelEditSchema!==2;return a}
function actions(s,b,kind,x,extra=[]){const m=menu([...extra,['Bearbeiten',()=>collectionEditor(s,b,kind,x)],['Entfernen',()=>removeItem(s,b,kind,x),true]]);m.disabled=!!pending||s.panelEditSchema!==2;return m}
function taskRow(s,b,x){
 const done=x.status==='done',check=node('input');check.type='checkbox';check.checked=done;check.disabled=!!pending||s.panelEditSchema!==2;check.setAttribute('aria-label','Erledigt');check.onchange=()=>{const wanted=check.checked;check.checked=done;submitEdit(b,'tasks','update',x,{status:wanted?'done':'todo'}).catch(showError)};
 const title=node('strong',x.title,done?'done':x.due&&x.due<Date.now()?'overdue':''),body=div('spacer',title,x.description?div('muted',node('span',x.description)):null,x.due?div('lite-task-date',small(formatted(x.due,s)),!done&&x.due<Date.now()?node('span','Überfällig','overdue lite-task-overdue'):null):null);
 return div('lite-task-row',check,body,actions(s,b,'tasks',x))
}
function tasks(s,b){const items=s.tasks||[],open=items.filter(x=>x.status!=='done'),closed=items.filter(x=>x.status==='done');const detail=node('details','','completed-task-group');detail.open=completedOpen;detail.ontoggle=()=>{if(detail.isConnected)completedOpen=detail.open};detail.append(node('summary','Erledigte Aufgaben ('+closed.length+')','completed-task-toggle'),div('completed-task-content',...closed.map(x=>taskRow(s,b,x)),!closed.length?empty():null));return [div('card lite-task-list',div('lite-task-heading',h('Aufgaben ('+open.length+')'),div('spacer'),addButton(s,b,'tasks')),div('open-task-content',...open.map(x=>taskRow(s,b,x)),!open.length?empty():null),detail)]}
function documents(s,b){
 const items=(s.documents||[]).filter(x=>documentFilter==='all'||(documentFilter==='review'?x.status==='received':!['verified','received'].includes(x.status)));
 const details=node('details','','card lite-document-status');details.open=docsOpen;details.ontoggle=()=>{if(details.isConnected)docsOpen=details.open};
 const grid=div('document-status-grid');
 for(const x of items){const select=node('select','','document-status-select');for(const [v,label] of Object.entries(statuses)){const o=node('option',label);o.value=v;select.append(o)}select.value=x.status||'missing';select.disabled=!!pending||s.panelEditSchema!==2;select.onchange=()=>{const status=select.value;select.value=x.status||'missing';submitEdit(b,'documents','update',x,{status}).catch(showError)};grid.append(div('document-status-row',div('document-status-name',node('strong',x.title),x.description?small(x.description):null),select,actions(s,b,'documents',x)))}
 details.append(node('summary','Unterlagenstatus'),div('card compact-document-status',div('document-status-toolbar',documentFilter!=='all'?button('Alle anzeigen',()=>selectSection('documents')):null,div('spacer'),addButton(s,b,'documents')),grid,!items.length?empty():null));return [details];
}
function notes(s,b){const items=[...(s.notes||[])].sort((a,b)=>(b.created||0)-(a.created||0));return [div('card customer-notes',div('row',h('Notizen'),div('spacer'),addButton(s,b,'notes')),...items.map(x=>div('customer-note-row',div('customer-note-content',node('strong',x.title),x.created?small(formatted(x.created,s)):null,x.description?node('div',x.description,'customer-note-text'):null),actions(s,b,'notes',x))),!items.length?empty():null)]}
async function openSite(b,x){
 const latest=await live(b);if(!latest.sites?.some(y=>y.id===x.id&&y.url===x.url))throw Error('Webseite geändert. Bitte aktualisieren.');
 const u=new URL(x.url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Ungültige Webseite');
 const tabs=await browser.tabs.query({currentWindow:true}),old=tabs.find(t=>t.url===u.href);if(old)await browser.tabs.update(old.id,{active:true});else await browser.tabs.create({url:u.href});
}
function chooseLibrary(s,b){
 editing=true;generation++;const frm=node('form','','profile-editor'),checks=[];
 for(const group of s.siteLibrary||[]){
  const detail=node('details','','card');detail.open=true;detail.append(node('summary',group.name));
  for(const x of group.sites||[]){const input=node('input');input.type='checkbox';input.disabled=(s.sites||[]).some(y=>y.url===x.url);const label=div('row',input,node('span',x.title));detail.append(label);checks.push({input,gid:group.id,id:x.id})}
  frm.append(detail);
 }
 const save=node('button','Übernehmen','primary');save.type='submit';frm.append(div('row',div('spacer'),button('Abbrechen',()=>dialog.close()),save));
 frm.onsubmit=async ev=>{ev.preventDefault();const grouped=new Map();for(const x of checks.filter(x=>x.input.checked)){if(!grouped.has(x.gid))grouped.set(x.gid,[]);grouped.get(x.gid).push(x.id)}if(!grouped.size){showError(Error('Bitte Webseiten auswählen'));return}save.disabled=true;try{await submitEdit(b,'sites','assign',null,{assignments:[...grouped].map(([gid,siteIds])=>({gid,siteIds}))});dialog.close()}catch(e){save.disabled=false;showError(e)}};
 dialog.replaceChildren(h('Webseiten auswählen'),frm);dialog.showModal();
}
function saveLibrary(s,b,x){
 const groups=(s.siteLibrary||[]).map(g=>[g.id,g.name]);if(!groups.length)throw Error('Bitte zuerst eine Gruppe im Hauptprofil erstellen.');
 beginEdit('Webseite speichern',[['title','Bezeichnung','text',x.title,null,250],['gid','Gruppe','select',groups[0][0],groups]],v=>submitEdit(b,'sites','librarySave',x,v));
}
async function bookmarkMessage(action,extra={}){
 const r=await browser.runtime.sendMessage({action,...extra});
 if(!r?.ok)throw Error(r?.error||'Lesezeichen-Synchronisierung nicht verfügbar');
 return r.value;
}
async function bookmarkImportDialog(s,b){
 await live(b);
 const entries=await bookmarkMessage('bookmarkSyncImportList');
 editing=true;generation++;
 const frm=node('form','','profile-editor'),checks=[];
 const status=small('0 ausgewählt');
 const selection=()=>{const n=checks.filter(x=>x.input.checked).length;status.textContent=n+' ausgewählt';submit.disabled=!n||n>120;};
 const list=div('bookmark-import-list');
 for(const x of entries){
  const input=node('input');input.type='checkbox';input.onchange=selection;
  checks.push({id:x.id,input});
  const label=node('label','','bookmark-import-row');label.append(input,div('spacer',node('strong',x.title),small(x.url)));list.append(label);
 }
 const submit=node('button','Auswahl übernehmen','primary');submit.type='submit';submit.disabled=true;
 const all=button('Erste 120 auswählen',()=>{checks.forEach((x,i)=>x.input.checked=i<120);selection()},'compact');
 const none=button('Auswahl aufheben',()=>{checks.forEach(x=>x.input.checked=false);selection()},'compact');
 frm.append(...[small('Ausgewählte öffentliche Webseiten werden direkt in die Firefox-Lesezeichen-Symbolleiste übernommen. Bereits vorhandene Einträge werden verknüpft; Einträge aus anderen Ordnern werden kopiert. Links mit Anmeldeinformationen, URL-Parametern oder Fragmenten werden nicht importiert.'),div('row',all,none,status),list,entries.length?null:empty('Keine weiteren geeigneten Lesezeichen'),div('row',div('spacer'),button('Abbrechen',()=>dialog.close()),submit)].filter(Boolean));
 frm.onsubmit=async e=>{
  e.preventDefault();const ids=checks.filter(x=>x.input.checked).map(x=>x.id);
  if(!ids.length||ids.length>120)return;
  submit.disabled=true;
  try{await live(b);await bookmarkMessage('bookmarkSyncImport',{ids});dialog.close()}catch(e){submit.disabled=false;showError(e)}
 };
 dialog.replaceChildren(h('Firefox-Lesezeichen übernehmen'),frm);dialog.showModal();
}
function bookmarkOptions(s,b,box,state){
 editing=true;generation++;
 const stop=button('Synchronisierung ausschalten',async()=>{
  await live(b);await bookmarkMessage('bookmarkSyncDisable');dialog.close();
 },'compact');
 const imp=button('Vorhandene Lesezeichen übernehmen',async()=>{dialog.close();await bookmarkImportDialog(s,b)},'compact');
 imp.disabled=state.pending||state.conflict||!s.bookmarkComplete;
 const reset=button('Neu abgleichen',async()=>{
  if(!confirm('Verknüpfungen zurücksetzen und beide Seiten neu zusammenführen? Vorhandene Webseiten und Lesezeichen werden dabei nicht gelöscht.'))return;
  await live(b);await bookmarkMessage('bookmarkSyncReset');dialog.close();
 },'compact');
 reset.disabled=!!state.pending||!s.bookmarkComplete;
 dialog.replaceChildren(h('Lesezeichen'),small(state.pending?'Änderung wartet auf Clientora Manager …':state.error||'Synchronisierung aktiv · '+state.linked+' verknüpft'),div('field-menu',imp,reset,stop),button('Schließen',()=>dialog.close()));
 dialog.showModal();
}
async function paintBookmarkControl(box,s,b){
 if(!box.isConnected||box.dataset.cid!==b.cid)return;
 let state;
 try{state=await bookmarkMessage('bookmarkSyncStatus')}catch(e){
  if(box.isConnected)box.replaceChildren(button('Lesezeichen synchronisieren',()=>paintBookmarkControl(box,s,b),'compact',e.message));return;
 }
 if(!box.isConnected||box.dataset.cid!==b.cid)return;
 const sync=button('Lesezeichen synchronisieren',async()=>{
  if(sync.disabled)return;
  sync.disabled=true;
  try{
   if(!state.enabled){
    if(!confirm('Webseiten dieses Kunden direkt mit der Firefox-Lesezeichen-Symbolleiste synchronisieren? Passende und neu hinzugefügte direkte Lesezeichen werden verknüpft und können beidseitig geändert oder entfernt werden. Andere vorhandene Lesezeichen bleiben unverändert.'))return;
    if(!await browser.permissions.request({permissions:['bookmarks']}))return;
    await live(b);state=await bookmarkMessage('bookmarkSyncEnable');
   }
   if(state.conflict){bookmarkOptions(s,b,box,state);return}
   await live(b);state=await bookmarkMessage('bookmarkSyncNow');
   if(state.conflict||state.error){bookmarkOptions(s,b,box,state);return}
   sync.textContent=state.pending?'Synchronisierung läuft …':'Synchronisiert';
  }finally{sync.disabled=false}
 },'compact bookmark-sync-button','Lesezeichen synchronisieren. Weitere Optionen: Rechtsklick oder Umschalt+F10.');
 sync.disabled=s.bookmarkSyncSchema!==1||!s.bookmarkComplete;
 if(sync.disabled)sync.title=s.bookmarkSyncSchema!==1?'Bitte Clientora Manager aktualisieren.':'Webseitenansicht unvollständig – Synchronisierung pausiert.';
 const options=e=>{if(!state.enabled)return;e.preventDefault();bookmarkOptions(s,b,box,state)};
 sync.oncontextmenu=options;
 sync.onkeydown=e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')options(e)};
 box.replaceChildren(sync);
}
function bookmarkControl(s,b){
 const box=div('bookmark-sync-inline',button('Lesezeichen synchronisieren',()=>{},'compact'));box.firstChild.disabled=true;box.dataset.cid=b.cid;
 queueMicrotask(()=>paintBookmarkControl(box,s,b).catch(showError));return box;
}
function sites(s,b){
 const list=div('compact-sites-list',div('compact-sites-row compact-sites-header',node('span'),node('span'),node('span'),node('span','Beim Start','compact-sites-start-label'),node('span')));
 const items=s.sites||[];
 for(const [i,x] of items.entries()){
  const handle=button('⠿',()=>{},'compact-site-grip','Mit Pfeiltasten verschieben');handle.disabled=!!pending||s.panelEditSchema!==2;handle.onkeydown=e=>{if(!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();submitEdit(b,'sites','move',x,{direction:e.key==='ArrowUp'?-1:1}).catch(showError)};
  const check=node('input','','compact-site-startup');check.type='checkbox';check.checked=x.openOnStartup!==false;check.disabled=!!pending||s.panelEditSchema!==2;check.title='Beim Profilstart öffnen';check.onchange=()=>{const wanted=check.checked;check.checked=x.openOnStartup!==false;submitEdit(b,'sites','update',x,{openOnStartup:wanted}).catch(showError)};
  const label=div('compact-site-text',button(x.title,()=>openSite(b,x),'compact-site-link'),small(String(x.url).replace(/^https?:\/\/(?:www\.)?/i,'').replace(/\/$/,'')),x.description?small(x.description):null);
  const extra=[['In Webseiten speichern',()=>saveLibrary(s,b,x)],['Öffnen',()=>openSite(b,x)]];if(i>0)extra.push(['Nach oben',()=>submitEdit(b,'sites','move',x,{direction:-1})]);if(i<items.length-1)extra.push(['Nach unten',()=>submitEdit(b,'sites','move',x,{direction:1})]);
  const row=div('compact-sites-row',handle,div('credential-site-mark',icon('globe')),label,check,actions(s,b,'sites',x,extra));
  handle.draggable=!handle.disabled;
  handle.ondragstart=e=>{draggedSite=x;row.classList.add('site-dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',x.id)};
  handle.ondragend=()=>{draggedSite=null;row.classList.remove('site-dragging');for(const r of list.querySelectorAll('.site-drop-before,.site-drop-after'))r.classList.remove('site-drop-before','site-drop-after')};
  row.ondragover=e=>{if(!draggedSite||draggedSite.id===x.id||pending)return;e.preventDefault();const bounds=row.getBoundingClientRect();row.classList.toggle('site-drop-before',e.clientY<=bounds.top+bounds.height/2);row.classList.toggle('site-drop-after',e.clientY>bounds.top+bounds.height/2)};
  row.ondragleave=e=>{if(!row.contains(e.relatedTarget))row.classList.remove('site-drop-before','site-drop-after')};
  row.ondrop=e=>{e.preventDefault();const source=draggedSite;draggedSite=null;row.classList.remove('site-drop-before','site-drop-after');if(!source||source.id===x.id||pending)return;const bounds=row.getBoundingClientRect();submitEdit(b,'sites','move',source,{targetId:x.id,after:e.clientY>bounds.top+bounds.height/2}).catch(showError)};
  list.append(row);
 }
 const choose=button('Webseiten auswählen',()=>chooseLibrary(s,b));choose.disabled=!!pending||s.panelEditSchema!==2||!s.siteLibrary?.some(g=>g.sites?.length);return [card(div('row',h('Webseiten'),div('spacer'),choose,addButton(s,b,'sites')),list,!items.length?empty():null),bookmarkControl(s,b)];
}
async function saveCurrentSite(s,b){
 await live(b);const [tab]=await browser.tabs.query({currentWindow:true,active:true});if(!tab?.url)throw Error('Keine Webseite ausgewählt');
 const u=new URL(tab.url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Diese Seite kann nicht gespeichert werden.');u.search='';u.hash='';
 collectionEditor(s,b,'sites',null,{title:(tab.title||u.hostname).slice(0,250),url:u.href,openOnStartup:true});
}
const panelFileTypes='.docx,.doc,.odt,.rtf,.pdf,.xlsx,.xls,.ods,.pptx,.ppt,.odp,.txt,.csv,.png,.jpg,.jpeg,.gif,.webp,.bmp,.tif,.tiff';
async function readPanelFiles(b,folder){
 try{const r=await native('customerList',b.token,{parts:folder});return {items:Array.isArray(r.file)?r.file:[],writable:r.code==='customer-files-v1',error:''}}
 catch(e){return {items:[],writable:false,error:e.message||String(e)}}
}
async function panelUploadFile(b,folder,file){
 if(file.size>64*1024*1024)throw Error('Datei größer als 64 MB');
 const parts=[...folder,file.name];await live(b);
 const upload=(await native('customerUploadBegin',b.token,{parts})).file;
 if(typeof upload!=='string')throw Error('Upload nicht verfügbar');
 let offset=0;
 try{
  for(let p=0;p<file.size;p+=24000){
   const bytes=new Uint8Array(await file.slice(p,p+24000).arrayBuffer());
   await native('customerUploadChunk',b.token,{parts,upload,offset,chunk:b64(bytes)});offset+=bytes.length;
  }
  await live(b);await native('customerUploadCommit',b.token,{parts,upload,offset});
 }catch(e){await native('customerUploadAbort',b.token,{parts,upload}).catch(()=>{});throw e}
}
function panelUploadDialog(b,folder){
 editing=true;generation++;
 const input=node('input');input.type='file';input.multiple=true;input.accept=panelFileTypes;
 const status=small('Dateien auswählen (max. 64 MB je Datei).');
 const submit=button('Hochladen',async()=>{
  if(!input.files?.length)return;
  submit.disabled=true;cancel.disabled=true;input.disabled=true;
  const failures=[];const files=Array.from(input.files);
  for(const [i,file] of files.entries()){
   status.textContent=(i+1)+' / '+files.length+' · '+file.name;
   try{await panelUploadFile(b,folder,file)}catch(e){failures.push(file.name+': '+e.message)}
  }
  stamp='';cancel.disabled=false;
  if(failures.length){status.textContent=failures.join('\n');input.disabled=false;return}
  dialog.close();
 },'primary');
 const cancel=button('Schließen',()=>dialog.close());
 const protect=e=>{if(submit.disabled&&cancel.disabled)e.preventDefault()};
 dialog.addEventListener('cancel',protect);dialog.addEventListener('close',()=>dialog.removeEventListener('cancel',protect),{once:true});
 dialog.replaceChildren(h('Dateien hochladen'),input,status,div('row',cancel,submit));dialog.showModal();
}
function panelCreateFile(b,folder){
 beginEdit('Neue Datei',[['name','Dateiname','text','',null,220],['type','Dateityp','select','docx',[['docx','Word (.docx)'],['xlsx','Excel (.xlsx)'],['txt','Text (.txt)'],['csv','CSV (.csv)']]]],async v=>{
  const name=v.name.trim();if(!name||!['docx','xlsx','txt','csv'].includes(v.type))throw Error('Dateiname und Dateityp erforderlich');
  const full=name.toLowerCase().endsWith('.'+v.type)?name:name+'.'+v.type;
  await live(b);await native('customerFileCreate',b.token,{parts:[...folder,full]});stamp='';
 });
}
function renderFiles(b,folder,result){
 const upload=button('Dateien hochladen',()=>panelUploadDialog(b,folder),'compact');
 const create=button('+ Datei',()=>panelCreateFile(b,folder),'compact');
 upload.disabled=create.disabled=!result.writable;
 if(!result.writable)upload.title=create.title='Bitte Clientora Helper aktualisieren';
 const box=card(h('Dateien'),small(['Dokumente',...folder].join(' / ')),div('row',button('Ordner öffnen',()=>native('customerOpenFolder',b.token,{parts:folder}),'compact'),button('+ Ordner',()=>beginEdit('Neuer Ordner',[['name','Ordnername','text','',null,255]],async v=>{if(!v.name.trim())throw Error('Ordnername erforderlich');await native('customerMkdir',b.token,{parts:[...folder,v.name.trim()]});stamp=''}),'compact'),upload,create));
 if(folder.length)box.append(button('‹ Zurück',()=>{docPath=folder.slice(0,-1);stamp='';refresh(true)}));
 if(result.error)box.append(node('p',result.error,'profile-error'));
 else{
  for(const x of result.items){
   const folderEntry=x.kind==='directory';
   const open=async()=>{if(folderEntry){docPath=[...folder,x.name];stamp='';return refresh(true)}await native('customerOpen',b.token,{parts:[...folder,x.name]})};
   const name=button(x.name,open,'document-file-link');name.title=x.name;
   const action=button('',open,'panel-file-open',folderEntry?'Ordner öffnen':'Datei öffnen');
   action.append(icon(folderEntry?'folder':'external'));
   box.append(div('compact-file-row',div('credential-site-mark',icon(folderEntry?'folder':'file')),div('compact-file-name',name),action));
  }
  if(!result.items.length)box.append(empty('Keine Dateien'));
 }
 return box;
}
async function refresh(force=false){
 if(editing||inlineDirty)return;if(refreshBusy){if(force)refreshQueued=true;return}refreshBusy=true;
 try{
  const g=++generation,route=JSON.stringify([section,documentFilter,docPath]),local=await browser.storage.local.get(['binding','pendingEdit']),b=local.binding;if(g!==generation)return;
  if(!b?.token){
   if(Date.now()-lastPairAttempt>1500&&await browser.permissions.contains({permissions:['nativeMessaging']})){lastPairAttempt=Date.now();if(await browser.runtime.sendMessage({action:'autoPair'}).catch(()=>false)){stamp='';queueMicrotask(()=>refresh(true).catch(showError));return}}
   if(stamp!=='unpaired'||force){stamp='unpaired';pair()}return;
  }
  if(local.pendingEdit?.cid===b.cid)pending=local.pendingEdit.id;else pending=null;
  let s,records=[];try{s=checked((await native('hubGet',b.token)).snapshot,b);if(section==='credentials')records=await decryptRegistration(s,b.token)}catch(e){showError(e);return}
  if(g!==generation)return;
  if(pending){const status=(await native('customerEditStatus',b.token)).file;if(status?.id===pending){pending=null;await browser.storage.local.remove('pendingEdit');stamp='';if(status.status!=='saved')alert(status.status==='conflict'?'Daten wurden im Hauptprofil geändert. Bitte erneut bearbeiten.':'Änderung abgelehnt.');s=await live(b);if(section==='credentials')records=await decryptRegistration(s,b.token)}}
  // Fetch files before replacing the old scroll container. Include the
  // directory contents in the fingerprint so unchanged polls do not redraw.
  const folder=[...docPath],files=section==='documents'?await readPanelFiles(b,folder):null;
  if(g!==generation||editing||inlineDirty||route!==JSON.stringify([section,documentFilter,docPath]))return;
  const fingerprint=JSON.stringify([b.cid,section,documentFilter,docPath,pending,{...s,expiresAt:0,registration:null},section==='credentials'?records:null,files]);
  if(!force&&fingerprint===stamp)return;stamp=fingerprint;credentialEpoch++;
  setClientClock(s.clockMode);document.documentElement.dataset.theme=s.theme==='dark'||s.theme==='light'?s.theme:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
  document.title='Clientora – '+s.name;browser.sidebarAction.setTitle({title:document.title}).catch(()=>{});
  const body=section==='general'?general(s,b):section==='credentials'?credentials(s,b,records):section==='documents'?documents(s,b):section==='tasks'?tasks(s,b):section==='notes'?notes(s,b):sites(s,b);
  const previous=root.querySelector('.panel-scroll'),key=JSON.stringify([b.cid,section,documentFilter,docPath]),top=scrollKey===key&&previous?previous.scrollTop:0;
  const scroll=div('wrap panel-scroll',...(s.partial?[small('Teilansicht – vollständige Daten im Hauptprofil.')]:[]),...body,files?renderFiles(b,folder,files):null);
  root.classList.add('panel-shell');root.replaceChildren(div('panel-fixed',heading(s,b),pending?node('div','Wird gespeichert …','profile-pending'):null),scroll);scrollKey=key;
  // All content is mounted before assigning scrollTop, so the browser cannot
  // clamp it to a temporarily shorter document during asynchronous loading.
  scroll.scrollTop=top;
 }finally{refreshBusy=false;if(refreshQueued){refreshQueued=false;queueMicrotask(()=>refresh(true).catch(showError))}}
}
dialog.addEventListener('close',()=>{if(dialog.open)return;editing=false;stamp='';refresh(true).catch(showError)});
browser.storage.onChanged.addListener((c,area)=>{
 if(area!=='local')return;
 if(c.binding||c.pendingEdit){stamp='';refresh(true).catch(showError)}
 else if(c.clientoraBookmarkSync&&section==='sites'&&!editing){stamp='';refresh(true).catch(showError)}
});
refresh().catch(showError);setInterval(()=>refresh().catch(showError),3000);
// Short confirmation polling only while a submitted edit is outstanding.
// The normal idle refresh cadence remains unchanged.
setInterval(()=>{if(pending&&!editing&&!inlineDirty&&!refreshBusy)refresh().catch(showError)},250);
