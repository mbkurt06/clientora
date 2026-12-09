'use strict';
const host='com.clientora.profileviewer',root=document.getElementById('app');
let section='credentials',generation=0,stamp='',timer=null,editing=false,pending=null,docPath=[];
function node(tag,text='',cls=''){const e=document.createElement(tag);e.textContent=String(text);if(cls)e.className=cls;return e}
function button(text,fn){const b=node('button',text);b.type='button';b.onclick=()=>Promise.resolve(fn()).catch(showError);return b}
function showError(e){stamp='';root.replaceChildren(node('p',e.message||e,'error'),button('Erneut versuchen',refresh))}
async function native(action,token,extra={}){const r=await browser.runtime.sendNativeMessage(host,{action,token,...extra});if(!r?.ok)throw Error(r?.error||'Clientora Helper nicht verbunden');return r}
function checked(s,b){if(!s||s.cid!==b.cid||s.archived||s.expiresAt<=Date.now())throw Error('Kundenansicht abgelaufen oder archiviert');return s}
async function decryptRegistration(s,token){
 if(!s.registration)return [];
 const key=await crypto.subtle.importKey('raw',Uint8Array.from(token.match(/../g),v=>parseInt(v,16)),{name:'AES-GCM'},false,['decrypt']);
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:Uint8Array.from(atob(s.registration.iv),x=>x.charCodeAt(0)),additionalData:new TextEncoder().encode('clientora-profile-registration-v1:'+s.cid)},key,Uint8Array.from(atob(s.registration.cipher),x=>x.charCodeAt(0)));
 return JSON.parse(new TextDecoder().decode(raw));
}
async function liveCopy(b,value,kind,record=null){
 const {binding}=await browser.storage.local.get('binding');if(binding?.token!==b.token||binding?.cid!==b.cid)throw Error('Kundenverbindung geändert');
 const latest=checked((await native('hubGet',b.token)).snapshot,b);
 let valid=false;
 if(record!==null){const records=await decryptRegistration(latest,b.token);valid=records.some(r=>r.title===record.title&&r.user===record.user&&r.password===record.password&&r[kind]===value)}
 else if(kind==='email')valid=[...(latest.emails||[]),latest.email].includes(value);
 else if(kind==='phone'||kind==='address')valid=latest[kind]===value;
 if(!valid)throw Error('Daten geändert. Bitte aktualisieren.');
 await navigator.clipboard.writeText(String(value||''));
}
function copyLine(label,value,b,kind,record=null){const line=node('div','','line'),text=node('span',label+': '+(kind==='password'?'••••••••':value||'—'));const copy=button('Kopieren',()=>liveCopy(b,value,kind,record));copy.disabled=!value;line.append(text,copy);return line}
function pair(){
 document.getElementById('panel-title').textContent='◈ Clientora';
 root.replaceChildren(node('h2','Kundenprofil verbinden'),node('p','Einmalig den lokalen Helper erlauben, um dieses gestartete Kundenprofil automatisch zu verbinden.','muted'));
 const auto=button('Automatisch verbinden',async()=>{
  if(!await browser.permissions.request({permissions:['nativeMessaging']}))throw Error('Berechtigung fehlt');
  if(await browser.runtime.sendMessage({action:'autoPair'})){stamp='';return refresh()}
  alert('Keine verifizierte Startverbindung verfügbar. Kundenprofil neu starten oder privaten Verbindungscode verwenden.');
 });auto.className='primary';root.append(auto,node('p','Alternativ: Verbindungscode aus dem Hauptprofil','muted'));
 const input=node('input');input.type='password';input.autocomplete='off';input.placeholder='Verbindungscode';
 const submit=button('Verbinden',async()=>{
  const token=input.value.trim().toLowerCase();if(!/^[a-f0-9]{64}$/.test(token))throw Error('Ungültiger Verbindungscode');
  if(!await browser.permissions.request({permissions:['nativeMessaging']}))throw Error('Berechtigung fehlt');
  const {snapshot:s}=await native('hubGet',token);
  if(!s?.cid||s.archived||s.expiresAt<=Date.now())throw Error('Kundenansicht nicht verfügbar');
  if(!confirm('Dieses Profil mit '+s.name+' verbinden?'))return;
  await browser.storage.local.set({binding:{token,cid:s.cid}});input.value='';stamp='';await refresh();
 });
 root.append(input,submit);
}
async function refresh(){
 if(editing)return;

 const g=++generation,{binding:b}=await browser.storage.local.get('binding');if(g!==generation)return;
 if(!b?.token){if(stamp!=='unpaired'){stamp='unpaired';pair()}return}
 let s,records=[];
 try{s=checked((await native('hubGet',b.token)).snapshot,b);if(section==='credentials')records=await decryptRegistration(s,b.token)}catch(e){if(g===generation)showError(e);return}
 if(g!==generation)return;
 // Refresh expiry checks but avoid rebuilding unchanged contents.
 if(pending){const status=(await native('customerEditStatus',b.token)).file;if(status?.id===pending){pending=null;stamp='';alert(status.status==='saved'?'Gespeichert':status.status==='conflict'?'Daten wurden im Hauptprofil geändert. Bitte erneut bearbeiten.':'Änderung abgelehnt.')} }
 const fingerprint=JSON.stringify([section,s.contact,docPath,pending,s.cid,s.name,s.email,s.emails,s.phone,s.address,s.tasks,s.documents,s.notes,s.sites,s.partial,section==='credentials'?records:null,s.registrationUnavailable]);
 if(fingerprint===stamp&&section!=='documents')return;stamp=fingerprint;
 const nav=node('nav','','section-nav');nav.setAttribute('aria-label','Kundenbereiche');
 const sections=[['general','Kundendaten'],['documents','Dokumente'],['tasks','Aufgaben'],['sites','Webseiten'],['credentials','Passwörter'],['notes','Notizen']];
 for(const [v,l] of sections){const tab=button(l,()=>{section=v;docPath=[];stamp='';return refresh()});tab.className=section===v?'active':'';tab.setAttribute('aria-current',section===v?'page':'false');nav.append(tab)}
 document.getElementById('panel-title').textContent='◈ Clientora – '+s.name;
 document.title='Clientora – '+s.name;
 browser.sidebarAction.setTitle({title:'Clientora – '+s.name}).catch(()=>{});
 root.replaceChildren(node('p','#'+String(s.number||'').padStart(6,'0'),'muted'),nav,node('p',(sections.find(x=>x[0]===section)?.[1]||'')+' · mit Hauptprofil verbunden','muted'));
 if(s.partial)root.append(node('p','Teilansicht – vollständige Daten im Hauptprofil.','muted'));
 if(section==='general'||section==='credentials'){
  for(const mail of [...new Set([...(s.emails||[]),s.email].filter(Boolean))])root.append(copyLine('E-Mail',mail,b,'email'));
  if(section==='general'){if(s.contact)root.append(button(pending?'Speicherung ausstehend':'Kundendaten bearbeiten',()=>{if(!pending)editContact(s,b)}));if(s.phone)root.append(copyLine('Telefon',s.phone,b,'phone'));if(s.address)root.append(copyLine('Adresse',s.address,b,'address'));}
  else{
   root.append(node('p','Manuelle Zugangsdaten. Firefox-Passwörter bleiben getrennt.','muted'));
   for(const r of records){const box=node('div','','item');box.append(node('h3',r.title),copyLine('Benutzername',r.user,b,'user',r),copyLine('Passwort',r.password,b,'password',r));root.append(box)}
   if(s.registrationUnavailable)root.append(node('p','Zugangsdaten im Hauptprofil verfügbar.','muted'));
  }
 }else{
  for(const x of s[section]||[]){const item=node('div','','item');item.append(node('h3',x.title),node('p',x.description||x.status||''));if(section==='sites'&&x.url){item.append(button('Öffnen',async()=>{const u=new URL(x.url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Ungültige Webseite');checked((await native('hubGet',b.token)).snapshot,b);await browser.tabs.create({url:u.href})}))}root.append(item)}
  if(!(s[section]||[]).length)root.append(node('p','Keine Einträge','muted'));
  if(section==='documents')await renderFiles(b,g);
 }
 root.append(button('Verbindung trennen',async()=>{if(confirm('Verbindung zu diesem Kunden trennen?')){await browser.storage.local.remove('binding');stamp='';section='credentials';browser.sidebarAction.setTitle({title:'Clientora'}).catch(()=>{});refresh()}}));
}
function editContact(s,b){
 editing=true;generation++;root.replaceChildren(node('h2','Kundendaten bearbeiten'));
 const inputs={},labels={firstName:'Vorname',lastName:'Nachname',emails:'E-Mail-Adressen (eine pro Zeile)',phones:'Telefonnummern (eine pro Zeile)',street:'Straße',postalCode:'PLZ',city:'Ort',country:'Land'};
 for(const k of Object.keys(labels)){const label=node('label',labels[k]),multi=['emails','phones'].includes(k),input=node(multi?'textarea':'input');input.value=multi?s.contact[k].join('\n'):s.contact[k];input.maxLength=multi?6000:500;inputs[k]=input;label.append(input);root.append(label)}
 const close=()=>{editing=false;stamp='';refresh().catch(showError)};
 root.append(button('Abbrechen',close),button('Speichern',async()=>{
  const patch={};for(const [k,input] of Object.entries(inputs))patch[k]=['emails','phones'].includes(k)?input.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean):input.value.trim();
  if(!patch.firstName&&!patch.lastName){alert('Name erforderlich');return}
  const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  try{const r=await native('customerEdit',b.token,{snapshot:{id,base:s.contact,patch}});pending=r.file.id;close()}catch(e){alert(e.message)}
 }));
}
async function renderFiles(b,g){
 const folder=[...docPath],box=node('div','','item');box.append(node('h3','Dateien · '+(['Dokumente',...folder].join(' / '))));
 if(folder.length)box.append(button('‹ Zurück',()=>{docPath=folder.slice(0,-1);stamp='';refresh()}));
 try{
  const {file}=await native('customerList',b.token,{parts:folder});if(g!==generation)return;
  for(const x of file||[]){const line=node('div','','line');line.append(node('span',x.name),button(x.kind==='directory'?'Öffnen ›':'Datei öffnen',async()=>{
   if(x.kind==='directory'){docPath=[...folder,x.name];stamp='';return refresh()}
   await native('customerOpen',b.token,{parts:[...folder,x.name]});
  }));box.append(line)}
  if(!file?.length)box.append(node('p','Keine Dateien','muted'));
 }catch(e){box.append(node('p',e.message,'error'))}
 if(g===generation)root.append(box);
}
document.getElementById('refresh').onclick=()=>{stamp='';refresh().catch(showError)};
refresh().catch(showError);timer=setInterval(()=>refresh().catch(showError),3000);
