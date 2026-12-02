const FS={async db(){return new Promise((res,rej)=>{const r=indexedDB.open('clientora-handles',1);r.onupgradeneeded=()=>r.result.createObjectStore('handles');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})},async get(key='root'){const db=await this.db();return new Promise((res,rej)=>{const t=db.transaction('handles'),r=t.objectStore('handles').get(key);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);t.oncomplete=()=>db.close()})},async put(h,key='root'){const db=await this.db();return new Promise((res,rej)=>{const t=db.transaction('handles','readwrite');t.objectStore('handles').put(h,key);t.oncomplete=()=>{db.close();res()};t.onerror=()=>rej(t.error)})},async choose(){const parent=await showDirectoryPicker({mode:'readwrite'});const root=parent.name==='Clientora'?parent:await parent.getDirectoryHandle('Clientora',{create:true});await this.layoutDir(root,'Kunden','Musteriler');await this.layoutDir(root,'Sicherungen','Yedekler');await this.layoutDir(root,'Vorlagen','Sablonlar');await this.put(root);return root},async root(ask=false){const h=await this.get();if(!h)throw Error('Select Clientora folder in Settings');if(await h.queryPermission({mode:'readwrite'})!=='granted'&&(!ask||await h.requestPermission({mode:'readwrite'})!=='granted'))throw Error('Folder permission required');return h},async client(c,ask=false){const root=await this.root(ask),parent=await this.layoutDir(root,'Kunden','Musteriler');const h=await parent.getDirectoryHandle(c.folder,{create:true});for(const n of ['Dokumente',...(c.folders||[])]){if(validName(n))await h.getDirectoryHandle(n,{create:true})}await this.demoFiles(c,h);await this.copyTemplateAssets(c,h);return h},async path(c,parts,ask=false){let h=await this.client(c,ask);for(const p of parts)h=await h.getDirectoryHandle(p);return h},async entries(h){const list=[];for await(const [name,handle] of h.entries()){let info='';if(handle.kind==='file'){const f=await handle.getFile();info=Math.round(f.size/1024)+' KB · '+new Date(f.lastModified).toLocaleDateString()}list.push({name,handle,info})}return list.sort((a,b)=>a.handle.kind===b.handle.kind?a.name.localeCompare(b.name):a.handle.kind==='directory'?-1:1)},async write(h,file,name=file.name){if(!validName(name))throw Error('Invalid file name');const job=async()=>{let target=name,i=1;const names=new Set();for await(const [existing] of h.entries())names.add(existing.toLowerCase());while(names.has(target.toLowerCase())){const dot=name.lastIndexOf('.');target=dot>0?name.slice(0,dot)+' ('+i+++')'+name.slice(dot):name+' ('+i+++')'}if(!validName(target))throw Error('Invalid file name');const f=await h.getFileHandle(target,{create:true}),w=await f.createWritable();try{await w.write(file);await w.close()}catch(e){try{await w.abort()}catch{}throw e}return target};return typeof navigator!=='undefined'&&navigator.locks?navigator.locks.request('clientora-file-write',job):job()},async copy(source,target,name){if(source.kind==='file')return this.write(target,await source.getFile(),name||source.name);const n=name||source.name;if(!validName(n))throw Error('Invalid name');for await(const [existing] of target.entries())if(existing===n)throw Error('Destination exists');const d=await target.getDirectoryHandle(n,{create:true});for await(const [,h] of source.entries())await this.copy(h,d);return n}};
function validName(s){return typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<180&&!/[\\/:*?"<>|\x00-\x1f]/.test(s)&&!['.','..'].includes(s)&&!/[. ]$/.test(s)&&!/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(s)}


function demoPDF(lines){
 const esc=s=>Array.from(String(s).replace(/–/g,'-').replace(/—/g,'-')).map(ch=>{const n=ch.charCodeAt(0);if(n>=32&&n<=126)return /[\\()]/.test(ch)?'\\'+ch:ch;return n>=160&&n<=255?'\\'+n.toString(8).padStart(3,'0'):'?'}).join('');
 const stream='BT /F1 12 Tf 48 790 Td 18 TL '+lines.map((l,i)=>(i?'T* ':'')+'('+esc(l)+') Tj').join('\n')+' ET\n';
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream'];
 let pdf='%PDF-1.4\n',offsets=[0];for(let i=0;i<objs.length;i++){offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+objs[i]+'\nendobj\n'}
 const start=pdf.length;pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';return pdf;
}
FS.demoFiles=async function(c,h){
 if(!c.demo)return;
 const marker='demo-files-de-v2:'+c.id,old=await this.get(marker);
 if(old&&await old.isSameEntry(h).catch(()=>false))return;
 const title='CLIENTORA – MUSTER, KEIN ECHTES DOKUMENT',subject=c.demoSubject||'Beispielvorgang';
 const records=[
 ['Dokumente','MUSTER_Antrag.pdf',demoPDF([title,'Übersicht zum Musterantrag','Kundennummer: '+c.number,'Vorgang: '+subject,'Status: Musterentwurf','Es wurde kein Antrag eingereicht.'])],
 ['Dokumente','MUSTER_Eingang.pdf',demoPDF([title,'Beispiel für Schriftverkehr','Kundennummer: '+c.number,'Vorgang: '+subject,'Nur ein Muster, kein amtlicher Bescheid.'])],
 ['Dokumente','MUSTER_Begleitschreiben.docx',demoDOCX('Begleitschreiben',['Kunde: '+c.name,'Kundennummer: '+c.number,'Betreff: '+subject,'Sehr geehrte Damen und Herren,','anbei erhalten Sie die beispielhaft zusammengestellten Unterlagen zum oben genannten Vorgang. Bitte bestätigen Sie den Eingang und teilen Sie uns mit, falls weitere Nachweise erforderlich sind.','Mit freundlichen Grüßen','Clientora – Musterberatung'])],
 ['Dokumente','MUSTER_Checkliste.csv','Aufgabe,Status\n'+c.tasks.map(x=>'"'+x.title.replace(/"/g,'""')+'","'+({todo:'Offen',progress:'In Arbeit',waiting:'Wartet',done:'Erledigt'}[x.status]||x.status)+'"').join('\n')+'\n'],
 ['Dokumente','MUSTER_Hinweise.docx',demoDOCX('Beratungsnotiz',['Kunde: '+c.name,'Vorgang: '+subject,'Gesprächsnotiz','Die Angaben wurden beispielhaft aufgenommen. Vor einer tatsächlichen Antragstellung sind alle Anforderungen der zuständigen Stelle zu prüfen.','Nächste Schritte: Unterlagen prüfen, fehlende Nachweise anfordern und einen Folgetermin vereinbaren.','Alle Angaben sind frei erfunden. Keine echten Ausweisdokumente oder Zugangsdaten enthalten.'])]
 ];
 for(const [folder,name,body] of records){
 const dir=await h.getDirectoryHandle(folder,{create:true});
 let exists=false;try{await dir.getFileHandle(name);exists=true}catch(e){if(e.name!=='NotFoundError')throw e}
 if(!exists){const file=await dir.getFileHandle(name,{create:true}),w=await file.createWritable();await w.write(body);await w.close()}
 }
 await this.put(h,marker);
};

/* Automatic encrypted metadata snapshots. Key stays in this Chrome profile's IndexedDB. */
const backup64=b=>{let s='';for(let i=0;i<b.length;i+=16384)s+=String.fromCharCode(...b.subarray(i,i+16384));return btoa(s)};
FS.enableBackup=async function(password){
 if(password.length<12)throw Error('Minimum 12 characters');
 await this.root();
 const salt=crypto.getRandomValues(new Uint8Array(16)),enc=new TextEncoder();
 const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt']);
 await this.put({key,salt:backup64(salt),device:crypto.randomUUID(),last:0,digest:''},'auto-backup');return this.autoBackup(true);
};
FS.backupStatus=async function(){const cfg=await this.get('auto-backup');return cfg?{enabled:true,last:cfg.last||0,error:cfg.error||''}:{enabled:false,last:0,error:''}};
FS.disableBackup=async function(){const job=()=>this.put(null,'auto-backup');return typeof navigator!=='undefined'&&navigator.locks?navigator.locks.request('clientora-auto-backup',job):job()};
FS.autoBackup=async function(force=false){
 const self=this;
 const job=async()=>{
  const cfg=await self.get('auto-backup');if(!cfg)return false;
  if(!force&&Date.now()-(cfg.lastAttempt||0)<60000)return false;
  cfg.lastAttempt=Date.now();
  try{
   const root=await self.root(),{data}=await chrome.storage.local.get('data');if(!data)return false;
   const bytes=new TextEncoder().encode(JSON.stringify(data));
   const digest=backup64(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
   const same=cfg.root&&await cfg.root.isSameEntry(root).catch(()=>false);
   if(!force&&same&&cfg.digest===digest){cfg.error='';await self.put(cfg,'auto-backup');return false}
   const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},cfg.key,bytes);
   const payload={version:1,salt:cfg.salt,iv:backup64(iv),cipher:backup64(new Uint8Array(cipher))};
   const date=new Date().toISOString().slice(0,10),dir=await self.layoutDir(root,'Sicherungen','Yedekler');
   const handle=await dir.getFileHandle('Clientora-auto-'+date+'-'+cfg.device+'.clientora',{create:true});
   const writable=await handle.createWritable();try{await writable.write(JSON.stringify(payload));await writable.close()}catch(e){try{await writable.abort()}catch{}throw e}
   cfg.digest=digest;cfg.last=Date.now();cfg.root=root;cfg.error='';await self.put(cfg,'auto-backup');return true;
  }catch(e){cfg.error=String(e.message||e);await self.put(cfg,'auto-backup');throw e}
 };
 return typeof navigator!=='undefined'&&navigator.locks?navigator.locks.request('clientora-auto-backup',job):job();
};

FS.templateDir=async function(tid,create=false){if(!/^[a-zA-Z0-9_-]+$/.test(tid))throw Error('Invalid template ID');const root=await this.root(),base=await this.layoutDir(root,'Vorlagen','Sablonlar');return base.getDirectoryHandle(tid,{create})};
FS.addTemplateFile=async function(tid,file){const dir=await this.templateDir(tid,true);return this.write(dir,file)};
FS.copyTemplateAssets=async function(c,h){for(const asset of c.templateAssets||[]){
 if(!validName(asset.name)||! /^[a-zA-Z0-9_-]+$/.test(asset.templateId))continue;
 const key='template-copy:'+c.id+':'+asset.templateId+':'+asset.name,old=await this.get(key);
 if(old&&await old.isSameEntry(h).catch(()=>false))continue;
 try{const src=await this.templateDir(asset.templateId),file=await(await src.getFileHandle(asset.name)).getFile();const dest=await(await(await h.getDirectoryHandle('Dokumente',{create:true})).getDirectoryHandle('Vorlagen',{create:true})).getDirectoryHandle(asset.templateId,{create:true});
 let exists=false;try{await dest.getFileHandle(asset.name);exists=true}catch(e){if(e.name!=='NotFoundError')throw e}
 if(!exists){const target=await dest.getFileHandle(asset.name,{create:true}),w=await target.createWritable();await w.write(file);await w.close()}
 await this.put(h,key);
 }catch(e){if(e.name==='NotFoundError'){console.warn('Missing template file:',asset.name);continue}throw e}
}};

FS.nativeFolderMarker=async function(root){
 const name='.clientora-filemanager-id';
 let handle;try{handle=await root.getFileHandle(name)}catch(e){if(e.name!=='NotFoundError')throw e;handle=await root.getFileHandle(name,{create:true})}
 const file=await handle.getFile();
 if(file.size>128)throw Error('Invalid Clientora folder marker');
 let marker=(await file.text()).trim();
 if(!marker){marker=crypto.randomUUID();const w=await handle.createWritable();await w.write(marker);await w.close()}
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(marker))throw Error('Invalid Clientora folder marker');
 return marker;
};

FS.layoutDir=async function(root,german,legacy){try{return await root.getDirectoryHandle(legacy)}catch(e){if(e.name!=='NotFoundError')throw e}return root.getDirectoryHandle(german,{create:true})};

function docxZip(files){
 const enc=new TextEncoder(),chunks=[],central=[];let offset=0,centralSize=0;
 const crc32=bytes=>{let crc=0xffffffff;for(const b of bytes){crc^=b;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return (crc^0xffffffff)>>>0};
 const header=n=>{const bytes=new Uint8Array(n);return {bytes,v:new DataView(bytes.buffer)}};
 const u16=(v,o,n)=>v.setUint16(o,n,true),u32=(v,o,n)=>v.setUint32(o,n>>>0,true);
 for(const [name,xml] of Object.entries(files)){
  const nb=enc.encode(name),data=enc.encode(xml),crc=crc32(data),lh=header(30),ch=header(46);
  u32(lh.v,0,0x04034b50);u16(lh.v,4,20);u16(lh.v,6,0x800);u16(lh.v,12,0x21);u32(lh.v,14,crc);u32(lh.v,18,data.length);u32(lh.v,22,data.length);u16(lh.v,26,nb.length);
  u32(ch.v,0,0x02014b50);u16(ch.v,4,20);u16(ch.v,6,20);u16(ch.v,8,0x800);u16(ch.v,14,0x21);u32(ch.v,16,crc);u32(ch.v,20,data.length);u32(ch.v,24,data.length);u16(ch.v,28,nb.length);u32(ch.v,42,offset);
  chunks.push(lh.bytes,nb,data);central.push(ch.bytes,nb);offset+=30+nb.length+data.length;centralSize+=46+nb.length;
 }
 const end=header(22);u32(end.v,0,0x06054b50);u16(end.v,8,Object.keys(files).length);u16(end.v,10,Object.keys(files).length);u32(end.v,12,centralSize);u32(end.v,16,offset);
 const out=new Uint8Array(offset+centralSize+22);let at=0;for(const part of [...chunks,...central,end.bytes]){out.set(part,at);at+=part.length}return out;
}
function demoDOCX(title,paragraphs){
 const esc=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const p=(text,size=22,bold=false,color='243247',after=180)=>'<w:p><w:pPr><w:spacing w:after="'+after+'" w:line="276" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>'+(bold?'<w:b/>':'')+'<w:color w:val="'+color+'"/><w:sz w:val="'+size+'"/><w:szCs w:val="'+size+'"/><w:lang w:val="de-DE"/></w:rPr><w:t xml:space="preserve">'+esc(text)+'</w:t></w:r></w:p>';
 const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const document=xml+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+p('CLIENTORA  |  MUSTERDOKUMENT',20,true,'52657D',240)+p(title,36,true,'243247',360)+paragraphs.map(x=>p(x)).join('')+p('Fiktive Beispieldaten – kein amtliches Dokument.',18,false,'64748B',0)+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>';
 return docxZip({'[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>','_rels/.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>','word/document.xml':document});
}

const newDocumentTypes=['docx','xlsx','txt','csv'];
function newDocumentName(raw,type){
 if(!newDocumentTypes.includes(type))throw Error('Invalid document type');
 let n=String(raw||'').trim();if(n.toLowerCase().endsWith('.'+type))n=n.slice(0,-type.length-1);
 if(!validName(n)||!validName(n+'.'+type))throw Error('Invalid file name');return n+'.'+type;
}
function emptyDocument(type){
 const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const ct='http://schemas.openxmlformats.org/package/2006/content-types',rel='http://schemas.openxmlformats.org/package/2006/relationships',office='http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
 const types=(overrides)=>xml+'<Types xmlns="'+ct+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+overrides.map(([path,mime])=>'<Override PartName="/'+path+'" ContentType="'+mime+'"/>').join('')+'</Types>';
 const relationships=(items)=>xml+'<Relationships xmlns="'+rel+'">'+items.map(([id,kind,target])=>'<Relationship Id="'+id+'" Type="'+office+kind+'" Target="'+target+'"/>').join('')+'</Relationships>';
 if(type==='docx')return docxZip({
  '[Content_Types].xml':types([['word/document.xml','application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml']]),
  '_rels/.rels':relationships([['rId1','officeDocument','word/document.xml']]),
  'word/document.xml':xml+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:rPr><w:lang w:val="de-DE"/></w:rPr></w:pPr></w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>'
 });
 if(type==='xlsx')return docxZip({
  '[Content_Types].xml':types([['xl/workbook.xml','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'],['xl/worksheets/sheet1.xml','application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml']]),
  '_rels/.rels':relationships([['rId1','officeDocument','xl/workbook.xml']]),
  'xl/workbook.xml':xml+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="'+office.slice(0,-1)+'"><sheets><sheet name="Tabelle1" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':relationships([['rId1','worksheet','worksheets/sheet1.xml']]),
  'xl/worksheets/sheet1.xml':xml+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>'
 });
 if(type==='txt'||type==='csv')return new Uint8Array(0);
 throw Error('Invalid document type');
}
FS.createDocument=async function(c,parts,raw,type){
 const name=newDocumentName(raw,type),body=emptyDocument(type),dir=await this.path(c,parts,true);
 const actual=await this.write(dir,body,name);
 return {name:actual,handle:await dir.getFileHandle(actual)};
};


/* Readable, unencrypted per-client recovery reports. Never read or decrypt credentials. */
const REPORT_INTERVAL=5*60*1000;
const reportLabels={birthDate:'Geburtsdatum',nationality:'Staatsangehörigkeit',maritalStatus:'Familienstand',preferredLanguage:'Bevorzugte Sprache',occupation:'Beruf',contactPreference:'Kontaktpräferenz',active:'Aktiv',progress:'In Arbeit',waiting:'Wartet',missing:'Fehlt',done:'Erledigt',todo:'Offen',requested:'Angefordert',received:'Erhalten',verified:'Geprüft',low:'Niedrig',normal:'Normal',high:'Hoch',none:'Einmalig',daily:'Täglich',weekly:'Wöchentlich',monthly:'Monatlich',yearly:'Jährlich'};
const reportLabel=v=>reportLabels[v]||String(v??'');
function reportDate(v){if(v===undefined||v===null||v==='')return '—';const d=new Date(v);return Number.isFinite(+d)?d.toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'}):String(v)}
function reportSiteURL(raw){try{const u=new URL(raw);if(!['http:','https:'].includes(u.protocol))return '—';u.username='';u.password='';u.search='';u.hash='';return u.href}catch{return '—'}}
function customerReportRows(c,s,files=[]){
 const lines=[],heading=text=>lines.push({kind:'heading',text}),body=text=>lines.push({kind:'body',text:String(text??'')}),sub=text=>lines.push({kind:'sub',text:String(text??'')});
 const value=(label,x)=>body(label+': '+(x===undefined||x===null||x===''?'—':String(x))),list=(xs,fn)=>{if(!xs?.length)body('Keine Einträge.');else xs.forEach(fn)};
 const tasks=c.tasks||[],docs=c.documents||[],reminders=c.reminders||[],events=c.events||[];
 heading('1. Kundenübersicht');value('Name',c.name);value('Kundennummer',String(c.number??'').padStart(6,'0'));value('Status',c.archived?'Archiviert':reportLabel(c.status));value('Kunde seit',reportDate(c.created));value('E-Mail',c.email);value('Telefon',c.phone);value('Anschrift',[c.street,[c.postalCode,c.city].filter(Boolean).join(' '),c.country].filter(Boolean).join(', '));value('Stichwörter',c.tags);value('Allgemeine Informationen',c.info);
 for(const x of c.fields||[])value(reportLabel(x.label),x.value);
 heading('2. Bearbeitungsstand und nächste Schritte');
 value('Erledigte Aufgaben',tasks.filter(x=>x.status==='done').length+' / '+tasks.length);
 value('Offene Aufgaben',tasks.filter(x=>x.status!=='done').length);value('Fehlende oder angeforderte Unterlagen',docs.filter(x=>!['received','verified'].includes(x.status)).length);
 list(tasks.filter(x=>x.status!=='done').sort((a,b)=>(a.due||Infinity)-(b.due||Infinity)),x=>body('• '+x.title+' | '+reportLabel(x.status)+(x.due?' | Fällig: '+reportDate(x.due):'')));
 heading('3. Aufgaben (vollständig)');
 list(tasks,x=>{sub(x.title);value('Status',reportLabel(x.status));value('Priorität',reportLabel(x.priority||'normal'));value('Fällig',reportDate(x.due));if(x.completed)value('Abgeschlossen',reportDate(x.completed));if(x.description)value('Beschreibung',x.description)});
 heading('4. Unterlagen-Checkliste');
 list(docs,x=>{sub(x.title);value('Status',reportLabel(x.status));if(x.description)value('Hinweise',x.description)});
 heading('5. Notizen');
 list(c.notes||[],x=>{sub(x.title);value('Erstellt',reportDate(x.created));body(x.description||'—')});
 heading('6. Termine');
 list([...events].sort((a,b)=>(a.due||0)-(b.due||0)),x=>{sub(x.title);value('Datum und Uhrzeit',reportDate(x.due));if(x.googleDuration)value('Dauer (Minuten)',x.googleDuration);if(x.description)value('Beschreibung',x.description)});
 heading('Aktivitäten & Nachweise');
 list((c.activities||[]).filter(r=>!r.archived).sort((a,b)=>b.at-a.at),r=>{sub(r.title);value('Typ',r.schema?.label);value('Datum und Uhrzeit',r.dateOnly||reportDate(r.at));if(r.sourceUrl)value('Quelladresse',r.sourceUrl);for(const field of r.schema?.fields||[])value(field.label,Array.isArray(r.values?.[field.id])?r.values[field.id].join(', '):typeof r.values?.[field.id]==='boolean'?(r.values[field.id]?'Ja':'Nein'):r.values?.[field.id]);if(r.notes)value('Notizen',r.notes);value('Nachweise',(r.attachments||[]).join(', '))});
 heading('7. Erinnerungen');
 list(reminders,x=>{sub(x.title);value('Status',x.done?'Erledigt':'Offen');value('Fällig',reportDate(x.due));value('Vorlauf (Minuten)',x.before||0);value('Wiederholung',reportLabel(x.repeat||'none'));if(x.description)value('Beschreibung',x.description)});
 heading('8. Gespeicherte Webseiten');
 list(c.sites||[],x=>{sub(x.title);body(reportSiteURL(x.url));if(x.description)value('Notiz',x.description)});
 heading('9. Dokumente und Ordner');
 body('Die Originaldateien liegen weiterhin im Kundenordner. Dieser Bericht enthält keine Kopie der Originaldokumente.');
 list(files,x=>body('• '+x));
 const templates=(c.templateIds||[]).map(id=>(s.templates||[]).find(t=>t.id===id)?.name).filter(Boolean);
 if(templates.length)value('Angewendete Vorlagen',templates.join(', '));
 heading('10. Bearbeitungsverlauf');
 body('Gespeicherte Clientora-Protokolle, neueste zuerst. Ältere Einträge können durch die Protokollbegrenzung fehlen.');
 list((s.history||[]).filter(x=>x.cid===c.id).sort((a,b)=>b.at-a.at),x=>body(reportDate(x.at)+' – '+x.text));
 const deleted=(s.trash||[]).filter(x=>x.cid===c.id&&['tasks','notes','events','reminders','sites','documents'].includes(x.kind));
 if(deleted.length){heading('11. Entfernte Einträge (Papierkorb)');list(deleted,x=>body(reportDate(x.at)+' – '+(x.item?.title||'—')+' ('+({tasks:'Aufgabe',notes:'Notiz',events:'Termin',reminders:'Erinnerung',sites:'Webseite',documents:'Unterlage'}[x.kind])+')'))}
 heading('Sicherheit und Wiederherstellung');
 body('Zugangsdaten und Passwörter aus dem verschlüsselten Tresor werden nicht exportiert. Webseiten-Adressen enthalten keine URL-Parameter oder Fragmente. Der Word-Bericht ist lesbar und bearbeitbar, aber nicht verschlüsselt und kein vollständiger Clientora-Datenimport. Vertraulich aufbewahren. Für eine technische Wiederherstellung zusätzlich die verschlüsselte Clientora-Sicherung verwenden.');
 return lines;
}
function customerReportDOCX(c,rows,generated=Date.now()){
 const esc=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
 const p=(text,kind='body')=>{
  const styles={title:[36,true,'243247',220],heading:[27,true,'243247',160],sub:[23,true,'243247',70],body:[21,false,'243247',100],meta:[19,false,'64748B',140]},[size,bold,color,after]=styles[kind]||styles.body;
  const keep=['title','heading','sub'].includes(kind)?'<w:keepNext/>':'';
  const parts=String(text??'').split(/\r\n|\r|\n/).map(t=>'<w:t xml:space="preserve">'+esc(t)+'</w:t>').join('<w:br/>');
  return '<w:p><w:pPr>'+keep+'<w:spacing w:after="'+after+'" w:line="276" w:lineRule="auto"/>'+(kind==='heading'?'<w:outlineLvl w:val="0"/>':'')+'</w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>'+(bold?'<w:b/>':'')+'<w:color w:val="'+color+'"/><w:sz w:val="'+size+'"/><w:szCs w:val="'+size+'"/><w:lang w:val="de-DE"/></w:rPr>'+parts+'</w:r></w:p>';
 };
 const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',main=xml+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+p('CLIENTORA  |  VERTRAULICH','meta')+p('Kundenakte – '+c.name,'title')+p('Stand: '+reportDate(generated)+(c.demo?'  |  Fiktive Beispieldaten':''),'meta')+rows.map(r=>p(r.text,r.kind)).join('')+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>';
 return docxZip({'[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>','_rels/.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>','word/document.xml':main});
}
async function reportFileInventory(folder){
 const result=[];let truncated=false;
 async function visit(dir,prefix='',depth=0){
  if(depth>12){truncated=true;return}
  const entries=[];for await(const [name,h] of dir.entries()){
   if(!prefix&&name==='Kundenakte')continue;
   entries.push([name,h]);if(entries.length>3000){truncated=true;break}
  }
  entries.sort((a,b)=>a[0].localeCompare(b[0]));
  for(const [name,h] of entries){if(result.length>=3000){truncated=true;return}
   const path=prefix+name;result.push(path+(h.kind==='directory'?'/':''));
   if(h.kind==='directory')await visit(h,path+'/',depth+1);
  }
 }
 await visit(folder);if(truncated)result.push('[Dateiliste begrenzt – weitere Dateien können vorhanden sein.]');return result;
}
FS.customerReportStatus=async function(){const x=await this.get('customer-report-state');return {last:x?.last||0,error:x?.error||'',clients:x?.clients||{}}};
FS.customerReports=async function(force=false,onlyCid=null){
 const self=this;
 const job=async()=>{
  const {data:s}=await chrome.storage.local.get('data');if(!s||(!force&&s.settings?.customerReports===false))return {written:0,errors:0};
  const old=await self.get('customer-report-state')||{},now=Date.now();
  // Global scan throttle across worker and UI; manual reports bypass it.
  if(!force&&now-(old.lastAttempt||0)<60000)return {written:0,errors:0};
  let root;try{root=await self.root()}catch(e){await self.put({...old,lastAttempt:now,error:String(e.message||e)},'customer-report-state');throw e}
  const same=old.root&&await old.root.isSameEntry(root).catch(()=>false);
  const cfg={root,lastAttempt:now,last:same?old.last||0:0,error:'',clients:same?{...old.clients}:{}};
  let written=0,errors=0;
  const parent=await self.layoutDir(root,'Kunden','Musteriler');
  for(const c of s.clients||[]){
   if(onlyCid&&c.id!==onlyCid)continue;
   const prev=cfg.clients[c.id]||{};
   if(!force&&now-(prev.last||0)<REPORT_INTERVAL)continue;
   try{
    if(!validName(c.folder))throw Error('Invalid customer folder');
    const folder=await parent.getDirectoryHandle(c.folder,{create:true}),inventory=await reportFileInventory(folder),rows=customerReportRows(c,s,inventory);
    const digest=backup64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(rows)))));
    const reportDir=await folder.getDirectoryHandle('Kundenakte',{create:true});
    if(!force&&prev.digest===digest&&prev.file){
     try{await reportDir.getFileHandle(prev.file);cfg.clients[c.id]={...prev,error:''};continue}catch(e){if(e.name!=='NotFoundError')throw e}
    }
    const stamp=new Date().toISOString().replace(/:/g,'-').replace(/\.\d{3}Z$/,'Z');
    const filename=await self.write(reportDir,customerReportDOCX(c,rows),'Kundenakte_'+stamp+'.docx');
    cfg.clients[c.id]={digest,file:filename,last:Date.now(),error:''};cfg.last=Date.now();written++;
   }catch(e){errors++;cfg.clients[c.id]={...prev,error:String(e.message||e)};cfg.error='Mindestens eine Kundenakte konnte nicht gesichert werden.'}
   await self.put(cfg,'customer-report-state');
  }
  await self.put(cfg,'customer-report-state');return {written,errors};
 };
 return typeof navigator!=='undefined'&&navigator.locks?navigator.locks.request('clientora-customer-reports',job):job();
};

function activityReportDOCX(name,headers,rows,title,period){
 const esc=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const p=(s,bold=false)=>'<w:p><w:pPr><w:spacing w:after="80"/></w:pPr><w:r><w:rPr><w:sz w:val="20"/>'+(bold?'<w:b/>':'')+'</w:rPr>'+String(s??'').split(/\r\n|\r|\n/).map(x=>'<w:t xml:space="preserve">'+esc(x)+'</w:t>').join('<w:br/>')+'</w:r></w:p>';
 const row=(cells,head=false)=>'<w:tr>'+(head?'<w:trPr><w:tblHeader/></w:trPr>':'')+cells.map(x=>'<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/>'+(head?'<w:shd w:fill="E7EAF3"/>':'')+'</w:tcPr>'+p(x,head)+'</w:tc>').join('')+'</w:tr>';
 const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',main=xml+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+p(title,true)+p(name+' · '+period)+'<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(k=>'<w:'+k+' w:val="single" w:sz="4" w:color="CBD5E1"/>').join('')+'</w:tblBorders></w:tblPr><w:tblGrid>'+headers.map(()=>'<w:gridCol w:w="'+Math.max(300,Math.floor(15398/headers.length))+'"/>').join('')+'</w:tblGrid>'+row(headers,true)+rows.map(x=>row(x)).join('')+'</w:tbl><w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>';
 return docxZip({'[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>','_rels/.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>','word/document.xml':main});
}

function activityReportXLSX(name,headers,rows,title){
 const esc=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 function col(n){let out='';for(n++;n>0;n=Math.floor((n-1)/26))out=String.fromCharCode(65+(n-1)%26)+out;return out}
 const all=[headers,...rows],xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rels='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const sheet=xml+'<worksheet xmlns="'+ns+'"><dimension ref="A1:'+col(headers.length-1)+all.length+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+headers.map((_,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="25" customWidth="1"/>').join('')+'</cols><sheetData>'+all.map((r,j)=>'<row r="'+(j+1)+'">'+r.map((v,k)=>'<c r="'+col(k)+(j+1)+'" t="inlineStr"><is><t xml:space="preserve">'+esc(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData><autoFilter ref="A1:'+col(headers.length-1)+all.length+'"/></worksheet>';
 return docxZip({'[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>','_rels/.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rels+'/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>','docProps/core.xml':xml+'<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>'+esc(title)+'</dc:title><dc:subject>'+esc(name)+'</dc:subject></cp:coreProperties>','xl/workbook.xml':xml+'<workbook xmlns="'+ns+'" xmlns:r="'+rels+'"><sheets><sheet name="Nachweise" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rels+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':sheet});
}
