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
const $=s=>document.querySelector(s), app=$('#app'), dialog=$('#dialog'), isPanel=location.pathname.endsWith('panel.html');if(isPanel)document.body.classList.add('panel');let folderState='loading', helperStatus={code:'',version:'',message:''}, backupStatus={enabled:false,last:0,error:''}, backupTimer;let data, cid=null, page='dashboard', section='general', query='', filter='all', path=[], wid, fileGeneration=0;
const el=(tag,props={},...children)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k==='class')n.className=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else if(k==='checked'||k==='disabled'||k==='value')n[k]=v;else n.setAttribute(k,v)}for(const x of children.flat(Infinity)){if(x!==null&&x!==undefined)n.append(x instanceof Node?x:document.createTextNode(String(x)))}return n};
const div=(cls,...x)=>el('div',{class:cls},...x), row=(...x)=>div('row',...x), card=(...x)=>div('card',...x), sp=()=>div('spacer'), small=x=>el('small',{},x), h=(x,tag='h2')=>el(tag,{},x), b=(label,fn,cls='')=>el('button',{type:'button',class:cls,onclick:()=>{try{Promise.resolve(fn()).catch(err)}catch(e){err(e)}}},label), pill=x=>el('span',{class:'pill'},t(x)), empty=()=>small(t('empty'));
let toastTimer;function toast(s){const n=$('#toast');n.textContent=localError(s);n.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.style.display='none',4500)}function err(e){console.error(e);if(e?.name!=='AbortError')toast(/^(siteGroup|siteLibrary|vaultChanged|credentialEditConflict|isolatedHelperRequired)/.test(e.message||'')?t(e.message):localError(e.message||String(e)))}
async function api(type,extra={}){const r=await chrome.runtime.sendMessage({type,...extra});if(!r?.ok)throw Error(r?.error||'Extension service unavailable');return r.value}async function mutate(type,extra){const r=await api(type,extra);await refresh();return r}const current=()=>data?.clients.find(c=>c.id===cid);const active=()=>data.clients.filter(c=>!c.archived);const openItems=(c,k)=>c[k].filter(x=>k==='tasks'?x.status!=='done':!x.done);const stamp=x=>x?clockFormat(x,lang,{year:'numeric',month:'numeric',day:'numeric'}):'—';
let taskFocus=null,taskFocusPending=false;const completedTaskGroups=new Set();
function taskRouteHash(cid,taskId){return '#task:'+encodeURIComponent(cid)+':'+encodeURIComponent(taskId)}
function parseTaskRoute(hash){const m=/^task:([^:]+):([^:]+)$/.exec(hash.replace(/^#/,''));if(!m)return null;try{return {cid:decodeURIComponent(m[1]),taskId:decodeURIComponent(m[2])}}catch{return null}}
function openCustomerTask(c,x){return chrome.tabs.create({url:chrome.runtime.getURL('index.html')+taskRouteHash(c.id,x.id)})}
function dashboardRoute(){taskFocus=parseTaskRoute(location.hash);taskFocusPending=!!taskFocus;if(taskFocus){section='tasks';filter='all';path=[];return taskFocus.cid}const hash=decodeURIComponent(location.hash.slice(1));section='general';return hash||null}
function navigate(p){taskFocus=null;taskFocusPending=false;page=p;cid=null;section='general';query='';filter='all';if(!isPanel)history.replaceState(null,'',location.pathname);render();if(p==='updates'&&!isPanel)refreshLocalPanelInventory(true).catch(console.warn)}function detail(id){taskFocus=null;taskFocusPending=false;cid=id;section='customerInfo';path=[];filter='all';if(!isPanel)history.replaceState(null,'','#'+id);render()}
let refreshGeneration=0;
async function refresh(){const generation=++refreshGeneration,next=await api('get');if(!next.vault)next.vault=await api('vaultLocal');if(generation!==refreshGeneration)return;await Vault.sync(next.vault);if(generation!==refreshGeneration)return;data=next;setLang(data.settings.lang);setClientClock(data.settings.clockMode);document.documentElement.dataset.theme=data.settings.theme==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):data.settings.theme;render()}
/* Clientora date/time picker: shared by Chrome and Firefox, never uses a native date control. */
function cpDate(y,m,d){const x=new Date(0);x.setUTCFullYear(y,m,d);x.setUTCHours(0,0,0,0);return x}
const cpPad=n=>String(n).padStart(2,'0');
function cpISO(d){return String(d.getUTCFullYear()).padStart(4,'0')+'-'+cpPad(d.getUTCMonth()+1)+'-'+cpPad(d.getUTCDate())}
function cpParse(value,type){
 const v=String(value??''),dateType=type!=='time',timeType=type!=='date';
 const r=(type==='date'?/^(\d{4})-(\d{2})-(\d{2})$/:type==='time'?/^(\d{2}):(\d{2})$/:/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/).exec(v);
 if(!r)return null;
 let date=null,hour=0,minute=0;
 if(dateType){date=cpDate(+r[1],+r[2]-1,+r[3]);if(+r[1]<1||cpISO(date)!==v.slice(0,10))return null}
 if(timeType){hour=+r[dateType?4:1];minute=+r[dateType?5:2];if(hour>23||minute>59)return null}
 return {date,hour,minute}
}
function cpValue(type,date,hour,minute){const tm=cpPad(hour)+':'+cpPad(minute);return type==='date'?cpISO(date):type==='time'?tm:cpISO(date)+'T'+tm}
function cpMonthDays(y,m){const first=cpDate(y,m,1),offset=(first.getUTCDay()+6)%7;return Array.from({length:42},(_,i)=>cpDate(y,m,i-offset+1))}
function cpLocale(l){return ({de:'de-DE',tr:'tr-TR',en:'en-GB'})[l]||'de-DE'}
function cpDisplay(value,type,l){const p=cpParse(value,type);if(!p)return value||'';const date=p.date?new Intl.DateTimeFormat(cpLocale(l),{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'}).format(p.date):'';const tm=cpPad(p.hour)+':'+cpPad(p.minute);return type==='date'?date:type==='time'?tm:date+'  '+tm}
function cpWords(l){return ({de:{date:'Datum wählen',time:'Uhrzeit wählen',both:'Datum und Uhrzeit wählen',prev:'Vorheriger Monat',next:'Nächster Monat',month:'Monat',year:'Jahr',hour:'Stunde',minute:'Minute',today:'Heute',now:'Jetzt',clear:'Leeren',apply:'Übernehmen',cancel:'Abbrechen',invalid:'Diese lokale Uhrzeit existiert nicht.'},tr:{date:'Tarih seç',time:'Saat seç',both:'Tarih ve saat seç',prev:'Önceki ay',next:'Sonraki ay',month:'Ay',year:'Yıl',hour:'Saat',minute:'Dakika',today:'Bugün',now:'Şimdi',clear:'Temizle',apply:'Uygula',cancel:'Vazgeç',invalid:'Bu yerel saat geçerli değil.'},en:{date:'Choose date',time:'Choose time',both:'Choose date and time',prev:'Previous month',next:'Next month',month:'Month',year:'Year',hour:'Hour',minute:'Minute',today:'Today',now:'Now',clear:'Clear',apply:'Apply',cancel:'Cancel',invalid:'This local time does not exist.'}})[l]||cpWords('de')}
function cpIsType(type){return ['date','time','datetime-local'].includes(type)}
function cpPicker(type,attrs={}){
 const l=lang,w=cpWords(l),locale=cpLocale(l),dateType=type!=='time',timeType=type!=='date',prompt=w[type==='date'?'date':type==='time'?'time':'both'];
 const canonical=el('input',{...attrs,type:'hidden',value:attrs.value??''});
 const root=div('cp-picker'),caption=el('span',{class:'cp-value'}),trigger=el('button',{type:'button',class:'cp-trigger','aria-label':attrs['aria-label']||prompt,'aria-expanded':'false'},caption,el('span',{'aria-hidden':'true'},dateType?'▦':'◷'));
 const pop=div('cp-pop'),status=el('div',{class:'cp-error','aria-live':'polite'});pop.hidden=true;root.append(canonical,trigger,pop);
 let selected,y,m,hour,minute;
 const button=(label,fn,cls='',aria)=>el('button',{type:'button',class:cls,...(aria?{'aria-label':aria}:{}),onclick:fn},label);
 function sync(){caption.textContent=cpDisplay(canonical.value,type,l)||prompt;trigger.classList.toggle('cp-empty',!canonical.value)}
 function today(){const d=clockCivil();return cpDate(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())}
 function reset(){const p=cpParse(canonical.value,type),now=clockCivil();selected=p?.date||today();y=selected.getUTCFullYear();m=selected.getUTCMonth();hour=p?.hour??now.getUTCHours();minute=p?.minute??now.getUTCMinutes()}
 function close(focus=true){pop.hidden=true;trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus()}
 function commit(v){canonical.value=v;sync();close();canonical.dispatchEvent(new Event('input',{bubbles:true}));canonical.dispatchEvent(new Event('change',{bubbles:true}))}
 function chooseMonth(yy,mm){const next=cpDate(yy,mm,1);if(next.getUTCFullYear()<1||next.getUTCFullYear()>9999)return;y=next.getUTCFullYear();m=next.getUTCMonth();paint()}
 function paint(){
  const nodes=[];status.textContent='';
  if(dateType){
   const month=el('select',{'aria-label':w.month});for(let i=0;i<12;i++)month.append(el('option',{value:i},new Intl.DateTimeFormat(locale,{month:'long',timeZone:'UTC'}).format(cpDate(2024,i,1))));month.value=String(m);
   month.addEventListener('change',()=>chooseMonth(y,+month.value));
   const year=el('input',{type:'number',min:1,max:9999,step:1,value:y,'aria-label':w.year});year.addEventListener('change',()=>{if(Number.isInteger(+year.value)&&+year.value>=1&&+year.value<=9999)chooseMonth(+year.value,m);else year.value=y});year.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();year.blur()}});
   const prev=button('‹',()=>chooseMonth(y,m-1),'cp-arrow',w.prev),next=button('›',()=>chooseMonth(y,m+1),'cp-arrow',w.next);prev.disabled=y===1&&m===0;next.disabled=y===9999&&m===11;
   nodes.push(div('cp-nav',prev,month,year,next));
   const grid=div('cp-days');for(let i=0;i<7;i++)grid.append(el('span',{class:'cp-weekday'},new Intl.DateTimeFormat(locale,{weekday:'short',timeZone:'UTC'}).format(cpDate(2024,0,i+1))));
   const current=cpISO(today()),chosen=cpISO(selected);
   for(const day of cpMonthDays(y,m)){const iso=cpISO(day),same=iso===chosen,other=day.getUTCMonth()!==m;const dayButton=button(String(day.getUTCDate()),()=>{selected=day;y=day.getUTCFullYear();m=day.getUTCMonth();paint();pop.querySelector('[aria-pressed="true"]')?.focus()},'cp-day'+(other?' cp-other':'')+(iso===current?' cp-today':'')+(same?' cp-selected':''),new Intl.DateTimeFormat(locale,{dateStyle:'full',timeZone:'UTC'}).format(day));dayButton.setAttribute('aria-pressed',String(same));dayButton.disabled=day.getUTCFullYear()<1||day.getUTCFullYear()>9999;grid.append(dayButton)}nodes.push(grid);
  }
  if(timeType){const select=(n,max,label,change)=>{const s=el('select',{'aria-label':label});for(let i=0;i<=max;i++)s.append(el('option',{value:i},cpPad(i)));s.value=String(n);s.addEventListener('change',()=>{change(+s.value);status.textContent=''});return s};nodes.push(div('cp-time',select(hour,23,w.hour,n=>hour=n),el('span',{},':'),select(minute,59,w.minute,n=>minute=n)))}
  const actions=div('cp-actions',button(dateType?w.today:w.now,()=>{const now=clockCivil();selected=today();y=selected.getUTCFullYear();m=selected.getUTCMonth();if(timeType){hour=now.getUTCHours();minute=now.getUTCMinutes()}paint()}),button(w.clear,()=>commit('')),button(w.cancel,()=>close()),button(w.apply,()=>{const v=cpValue(type,selected,hour,minute);if(type==='datetime-local'){try{clockInput(v)}catch{status.textContent=t('clockInvalidTime');return}}commit(v)},'cp-confirm'));
  pop.replaceChildren(...nodes,status,actions)
 }
 trigger.addEventListener('click',()=>{if(!pop.hidden){close();return}reset();paint();pop.hidden=false;trigger.setAttribute('aria-expanded','true')});
 root.addEventListener('keydown',e=>{if(e.key==='Escape'&&!pop.hidden){e.preventDefault();e.stopPropagation();close()}});
 sync();return root
}
/* End Clientora date/time picker. */
function field(key,type='text',value='',opts){if(!opts&&cpIsType(type))return div('cp-field',el('span',{class:'cp-label'},t(key)),cpPicker(type,{name:key,value,'aria-label':t(key)}));let control;if(opts){control=el('select',{name:key});for(const [v,l] of opts.map(x=>Array.isArray(x)?x:[x,t(x)]))control.append(el('option',{value:v},l));control.value=value}else if(type==='textarea')control=el('textarea',{name:key},value||'');else control=el('input',{name:key,type,value:value??'',...(type==='password'?{autocomplete:'new-password'}:{})});return el('label',{},t(key),control)}
function requestDialogDismiss(){const current=dialog.querySelector('form');if(current?.querySelector('button[type=submit]:disabled'))return;if(current?.clientoraDismiss){current.clientoraDismiss();return}dialog.close()}
function form(title,fields,submit,button='save'){dialog.replaceChildren(h(title),el('form',{},fields,row(sp(),b(t('cancel'),requestDialogDismiss),el('button',{class:'primary',type:'submit'},t(button)))));const f=dialog.querySelector('form');f.querySelectorAll('button').forEach(x=>{if(x.className!=='primary')x.type='button'});f.addEventListener('submit',async e=>{e.preventDefault();const values=Object.fromEntries(new FormData(f));const btn=f.querySelector('[type=submit]');btn.disabled=true;try{await submit(values);dialog.close()}catch(e){err(e);btn.disabled=false}});if(!dialog.open)dialog.showModal()}
function datetime(n){return n?clockInputString(n):''}
function contactFormFields(key,type,values=[]){
 const rows=div('contact-form-rows');let serial=0;
 const add=(value='')=>{const input=el('input',{type,name:key+'_'+serial++,'aria-label':t(key),autocomplete:'off',value});const line=div('contact-form-line',input,b('×',()=>{line.remove();if(!rows.children.length)add()},'danger compact'));rows.append(line);return input};
 for(const value of values.length?values:[''])add(value);
 return div('contact-form-group',small(t(key)),rows,b('+ '+t(key),()=>add().focus(),'compact'))
}
function readContactForm(v){const out={...v,emails:[],phones:[]};for(const [k,value] of Object.entries(v)){if(k.startsWith('email_')){out.emails.push(value);delete out[k]}else if(k.startsWith('phone_')){out.phones.push(value);delete out[k]}}return out}
async function createClient(){form(t('newClient'),[field('firstName'),field('lastName'),contactFormFields('email','email'),contactFormFields('phone','tel'),field('street'),field('postalCode'),field('city'),field('country')],async v=>{const patch=readContactForm(v),name=[v.firstName.trim(),v.lastName.trim()].filter(Boolean).join(' ');if(!name)throw Error('Name required');if(data.clients.some(c=>c.name.toLowerCase()===name.toLowerCase())&&!confirm(t('duplicate')))return;const c=await mutate('create',{...patch,name});try{if(await FS.get())await FS.client(c)}catch(e){toast(e.message)}detail(c.id)})}
const CLIENT_COLORS=Object.freeze({"blue":"#37adff","orange":"#ff9f00","turquoise":"#00c79a","purple":"#af51f5","green":"#51cd00","red":"#ff613d","pink":"#ff4bda","yellow":"#ffcb00"});
function clientColorHex(c){return Object.hasOwn(CLIENT_COLORS,c.containerColor)?CLIENT_COLORS[c.containerColor]:/^#[0-9a-f]{6}$/i.test(c.color||'')?c.color:CLIENT_COLORS.blue}
function clientColorTitle(c,tag='h1'){return el(tag,{class:'client-color-title',style:'--client-color:'+clientColorHex(c)},c.name)}
function clientColorField(c){
 const selected=Object.hasOwn(CLIENT_COLORS,c.containerColor)?c.containerColor:'blue',swatch=el('span',{class:'client-color-swatch',style:'background:'+CLIENT_COLORS[selected],'aria-hidden':'true'});
 const select=el('select',{name:'containerColor','aria-label':t('color'),onchange:e=>{swatch.style.background=CLIENT_COLORS[e.target.value]}},...Object.keys(CLIENT_COLORS).map(k=>el('option',{value:k},t('clientColor_'+k))));select.value=selected;
 return el('label',{},t('color'),div('client-color-select',swatch,select))
}
function editClient(c){form(t('edit'),[field('firstName','text',c.firstName),field('lastName','text',c.lastName),contactFormFields('email','email',c.emails||[]),contactFormFields('phone','tel',c.phones||[]),field('street','text',c.street||''),field('postalCode','text',c.postalCode||''),field('city','text',c.city||''),field('country','text',c.country||''),field('tags','text',c.tags),field('custom','textarea',c.info),clientColorField(c)],v=>mutate('edit',{cid:c.id,patch:{...readContactForm(v),info:v.custom}}))}
function browserBrand(){return 'Clientora'}
async function ffLaunch(c,itemId=null){
 if(!c||c.archived)throw Error('Client archived');
 const item=itemId===null?null:(c.sites||[]).find(x=>x.id===itemId);
 if(itemId!==null&&!item)throw Error('Site unavailable');
 return openIsolatedWorkspace(c,item);
}
async function workspace(c){return ffLaunch(c)}
function siteStartupField(value=true){return el('label',{class:'site-startup-choice'},el('input',{type:'checkbox',name:'openOnStartup',value:'yes',checked:value!==false}),el('span',{},t('siteOpenOnStartup')))}
let siteMoveBusy=false;
let siteDrag=null;
async function saveSiteOrder(c,itemId,change){
 if(siteMoveBusy||c.archived||current()?.id!==c.id)return;
 siteMoveBusy=true;
 try{if(isPanel&&await api('context',{windowId:wid})!==c.id)throw Error('Workspace mismatch');await mutate('siteMove',{cid:c.id,itemId,...change,...(isPanel?{windowId:wid}:{})})}catch(e){err(e)}finally{siteMoveBusy=false}
}
function siteStartupToggle(c,x){return el('input',{type:'checkbox',class:'compact-site-startup',checked:x.openOnStartup!==false,disabled:!!c.archived,title:t('siteOpenOnStartup'),'aria-label':t('siteOpenOnStartup')+': '+x.title,onchange:async e=>{const box=e.target,wanted=box.checked;box.disabled=true;try{await mutate('update',{cid:c.id,kind:'sites',itemId:x.id,item:{openOnStartup:wanted},...(isPanel?{windowId:wid}:{})})}catch(error){box.checked=!wanted;box.disabled=false;err(error)}}})}
function compactSitesView(c){
 const items=c.sites||[];
 const list=div('compact-sites-list',div('compact-sites-row compact-sites-header',el('span',{}),el('span',{}),el('span',{}),el('span',{class:'compact-sites-start-label'},t('siteOpenOnStartup')),el('span',{})));
 for(const [index,x] of items.entries()){
  const open=()=>isPanel?openPanelSite(c,x):ffLaunch(c,x.id);
  const actions=[b(t('librarySave'),()=>siteLibrarySaveForm(x)),b(t('open'),open),b(t('edit'),()=>taskForm(c,'sites',x)),...(!c.archived?[...(index>0?[b(t('siteMoveUp'),()=>saveSiteOrder(c,x.id,{direction:-1}))]:[]),...(index<items.length-1?[b(t('siteMoveDown'),()=>saveSiteOrder(c,x.id,{direction:1}))]:[])]:[]),b('×',()=>{if(confirm(t('confirm')))return mutate('remove',{cid:c.id,kind:'sites',itemId:x.id})},'danger')];
  const handle=el('button',{type:'button',class:'compact-site-grip',disabled:!!c.archived,draggable:String(!c.archived),title:t('siteDragHint'),'aria-label':t('siteDragHint')+': '+x.title},'⠿');
  const label=div('compact-site-text',c.archived?el('strong',{},x.title):el('button',{type:'button',class:'compact-site-link',title:x.title,onclick:()=>Promise.resolve(open()).catch(err)},x.title),el('small',{title:x.url},String(x.url||'').replace(/^https?:\/\/(?:www\.)?/i,'').replace(/\/$/,'')),x.description?el('small',{title:x.description},x.description):null);
  const r=div('compact-sites-row',handle,div('credential-site-mark',credentialIcon('globe')),label,siteStartupToggle(c,x),panelMenu(actions));
  const clear=()=>{r.classList.remove('site-drop-before','site-drop-after')};
  const valid=()=>!c.archived&&!siteMoveBusy&&siteDrag?.cid===c.id&&siteDrag.id!==x.id;
  handle.addEventListener('dragstart',e=>{if(c.archived||siteMoveBusy){e.preventDefault();return}siteDrag={cid:c.id,id:x.id};e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',x.id);r.classList.add('site-dragging')});
  handle.addEventListener('dragend',()=>{siteDrag=null;r.classList.remove('site-dragging');for(const node of list.querySelectorAll('.site-drop-before,.site-drop-after'))node.classList.remove('site-drop-before','site-drop-after')});
  handle.addEventListener('keydown',e=>{if(!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();saveSiteOrder(c,x.id,{direction:e.key==='ArrowUp'?-1:1})});
  const after=e=>{const bounds=r.getBoundingClientRect();return e.clientY>bounds.top+bounds.height/2};
  r.addEventListener('dragover',e=>{if(!valid())return;e.preventDefault();e.dataTransfer.dropEffect='move';clear();r.classList.add(after(e)?'site-drop-after':'site-drop-before')});
  r.addEventListener('dragleave',e=>{if(!r.contains(e.relatedTarget))clear()});
  r.addEventListener('drop',e=>{if(!valid())return;e.preventDefault();const source=siteDrag.id,placeAfter=after(e);clear();siteDrag=null;saveSiteOrder(c,source,{targetId:x.id,after:placeAfter})});
  list.append(r);
 }
 return card(row(h(t('sites')),sp(),!c.archived?b(t('libraryChoose'),()=>siteLibraryAssignForm(c)):null,b('+ '+t('add'),()=>taskForm(c,'sites'),'primary')),list,!items.length?empty():null);
}
async function openPanelSite(c,x){if(c.archived)throw Error('Workspace mismatch');return api('panelOpenSite',{cid:c.id,windowId:wid,itemId:x.id})}
function liteTaskForm(c,item){const x=item||{},customers=active();if(!c&&!customers.length){toast(t('liteNoCustomers'));return}form(t('tasks'),[...(!c?[field('clients','text',customers[0].id,customers.map(y=>[y.id,y.name]))]:[]),field('title','text',x.title||''),field('description','textarea',x.description||''),field('due','datetime-local',datetime(x.due))],v=>{if(!v.title.trim())throw Error('Title required');const value={title:v.title.trim(),description:v.description||'',due:v.due?clockInput(v.due,x.due):null,status:x.status||'todo',priority:x.priority||'normal',completed:x.completed||null};return mutate(item?'update':'add',{cid:c?.id||v.clients,kind:'tasks',item:value,itemId:x.id})})}
function taskForm(c,k,item){if(k==='tasks')return liteTaskForm(c,item);if(k!=='sites')throw Error('Unsupported collection');const x=item||{};form(t('sites'),[field('title','text',x.title||''),field('origin','url',x.url||''),siteStartupField(x.openOnStartup)],async v=>{if(!v.title.trim())throw Error('Title required');await mutate(item?'update':'add',{cid:c.id,kind:'sites',item:{title:v.title.trim(),description:x.description||'',url:v.origin,openOnStartup:v.openOnStartup==='yes'},itemId:x.id})})}
function collection(c,k){if(k==='sites')return compactSitesView(c);if(k==='tasks')return liteTaskList(c);throw Error('Unsupported collection')}
function groupLiteTasks(items){
 const date=x=>Number.isFinite(x.due)&&x.due>0?x.due:Infinity;
 return {open:items.filter(({x})=>x.status!=='done').sort((a,b)=>date(a.x)-date(b.x)||(b.x.created||0)-(a.x.created||0)),completed:items.filter(({x})=>x.status==='done').sort((a,b)=>(b.x.completed||b.x.created||0)-(a.x.completed||a.x.created||0))};
}
async function ensureNoteCustomer(c){
 if(current()?.id!==c.id||current()?.archived)throw Error('Workspace mismatch');
 if(isPanel&&await api('context',{windowId:wid})!==c.id)throw Error('Workspace mismatch');
 if(current()?.id!==c.id||current()?.archived)throw Error('Workspace mismatch');
}
function customerNoteForm(c,n=null){
 if(c.archived)return;
 form(t(n?'editNote':'newNote'),[field('title','text',n?.title||''),field('noteText','textarea',n?.description||'')],async v=>{
  const title=String(v.title||'').trim(),description=String(v.noteText||'').trim();
  if(!title&&!description)throw Error(t('noteEmpty'));
  await ensureNoteCustomer(c);
  await mutate(n?'update':'add',{cid:c.id,kind:'notes',itemId:n?.id,item:{title,description}});
 });
}
function customerNotesView(c){
 const notes=[...(c.notes||[])].sort((a,b)=>(b.created||0)-(a.created||0));
 const rows=notes.map(n=>div('customer-note-row',
  div('customer-note-content',n.title?el('strong',{},n.title):null,n.created?small(stamp(n.created)):null,n.description?div('customer-note-text',n.description):null),
  !c.archived?panelMenu([b(t('edit'),()=>customerNoteForm(c,n)),b(t('remove'),async()=>{if(!confirm(t('confirm')))return;await ensureNoteCustomer(c);await mutate('remove',{cid:c.id,kind:'notes',itemId:n.id})},'danger')]):null));
 return div('card customer-notes',row(h(t('notes')),sp(),!c.archived?b('+ '+t('add'),()=>customerNoteForm(c),'primary'):null),...rows,!rows.length?small(t('empty')):null);
}
function liteTaskList(c){
 const items=(c?[c]:active()).flatMap(c=>(c.tasks||[]).map(x=>({c,x})));
 const {open,completed}=groupLiteTasks(items),key=c?'client:'+c.id:'global';
 if(c&&taskFocusPending&&taskFocus?.cid===c.id&&completed.some(({x})=>x.id===taskFocus.taskId))completedTaskGroups.add(key);
 const expanded=completedTaskGroups.has(key);
 const content=div('completed-task-content',...completed.map(({c:owner,x})=>itemRow(owner,'tasks',x,!c)),!completed.length?small(t('empty')):null);content.hidden=!expanded;
 const toggle=el('button',{type:'button',class:'completed-task-toggle','aria-expanded':String(expanded),onclick:()=>{const show=content.hidden;content.hidden=!show;toggle.setAttribute('aria-expanded',String(show));if(show)completedTaskGroups.add(key);else completedTaskGroups.delete(key)}},el('span',{class:'completed-task-chevron','aria-hidden':'true'},'›'),el('strong',{},t('completedTasks')+' ('+completed.length+')'),sp(),el('span',{class:'completed-task-check','aria-hidden':'true'},'✓'));
 return div('card lite-task-list',div('lite-task-heading',h(t('tasks')+' ('+open.length+')'),sp(),b('+ '+t('add'),()=>liteTaskForm(c),'primary')),div('open-task-content',...open.map(({c:owner,x})=>itemRow(owner,'tasks',x,!c)),!open.length?small(t('empty')):null),div('completed-task-group',toggle,content))
}
function itemRow(c,k,x,global=false){const done=k==='tasks'?x.status==='done':x.done;let overdue=x.due&&x.due<Date.now()&&!done;const main=div('spacer',global&&k==='tasks'?el('button',{type:'button',class:'task-title-link '+(done?'done':overdue?'overdue':''),title:t('open')+' · '+c.name,onclick:()=>openCustomerTask(c,x).catch(err)},x.title):k==='sites'&&isPanel&&!c.archived?b(x.title,()=>openPanelSite(c,x),'panel-site-link'):el('strong',{class:done?'done':overdue?'overdue':''},x.title),global?div('muted',b(c.name,()=>k==='tasks'?openCustomerTask(c,x):detail(c.id))):null,x.description?div('muted',x.description):null,x.due?(k==='tasks'&&liteMode()?div('lite-task-date',small(fmt(x.due)),overdue?el('span',{class:'overdue lite-task-overdue'},t('overdue')):null):small(fmt(x.due))):k==='notes'?small(fmt(x.created)):null,k==='tasks'&&!liteMode()?div('',pill(x.status),' ',pill(x.priority||'normal')):null,k==='sites'?small(x.url):null);const actions=[];if(k==='tasks')actions.push(el('input',{type:'checkbox',checked:done,'aria-label':t('done'),onchange:e=>mutate('update',{cid:c.id,kind:k,itemId:x.id,item:{status:e.target.checked?'done':'todo',completed:e.target.checked?Date.now():null}}).catch(err)}));if(k==='sites')actions.push(b(t('librarySave'),()=>siteLibrarySaveForm(x)));if(k==='sites')actions.push(b(t('open'),()=>isPanel?openPanelSite(c,x):ffLaunch(c,x.id)));const check=k==='tasks'?actions.shift():null,edit=b(t('edit'),()=>taskForm(c,k,x)),remove=b('×',()=>{if(confirm(t('confirm')))return mutate('remove',{cid:c.id,kind:k,itemId:x.id})},'danger');if(k==='tasks'&&liteMode()){const node=div('lite-task-row',check,main,panelMenu([...actions,edit,b(t('remove'),()=>{if(confirm(t('confirm')))return mutate('remove',{cid:c.id,kind:k,itemId:x.id})},'danger')]));if(!global&&taskFocus?.cid===c.id&&taskFocus.taskId===x.id){node.classList.add('task-focused-row');node.tabIndex=-1}return node}if(isPanel){return div('row panel-item',div('panel-item-head',check,main,panelMenu([...actions,edit,remove])))}const node=row(check,main,...actions,edit,remove);if(!global&&k==='tasks'&&taskFocus?.cid===c.id&&taskFocus.taskId===x.id){node.classList.add('task-focused-row');node.tabIndex=-1}return node}
function filterBar(options){const s=el('select',{'aria-label':t('filter'),onchange:e=>{filter=e.target.value;render()}});for(const x of options)s.append(el('option',{value:x},t(x)));s.value=filter;return s}
function customerFilterMatch(c,key){return key==='archive'?!!c.archived:key==='allClients'?true:key==='favorite'?!!c.favorite&&!c.archived:!c.archived}
function customerListFilters(){const keys=[['all','active'],['favorite','clientFilterFavorites'],['archive','archive'],['allClients','all']];return div('customer-list-filters',...keys.map(([key,label])=>el('button',{type:'button',class:'customer-filter-tab'+(filter===key?' active':''),'aria-pressed':String(filter===key),onclick:()=>{filter=key;render()}},t(label)+' ('+data.clients.filter(c=>customerFilterMatch(c,key)).length+')')))}
function workspaceListIcon(){const svg=settingsListIcon('workspace');svg.classList.add('workspace-browser-icon');return svg}
function customerWorkspaceButton(c){return el('button',{type:'button',class:'customer-workspace-button',title:t('openSession'),'aria-label':t('openSession')+': '+c.name,onclick:()=>Promise.resolve(workspace(c)).catch(err)},workspaceListIcon(),el('span',{},t('openSession')),el('span',{class:'workspace-external','aria-hidden':'true'},'↗'))}
function clientsList(){
 let list=data.clients.filter(c=>customerFilterMatch(c,filter)).filter(c=>!query||JSON.stringify([c.name,c.firstName,c.lastName,c.email,c.phone,c.emails,c.phones,c.street,c.postalCode,c.city,c.country,c.tags,c.info,c.tasks,c.notes,c.fields,c.documents]).toLowerCase().includes(query.toLowerCase()));
 list.sort((a,b)=>Number(b.favorite)-Number(a.favorite)||b.created-a.created);
 return card(row(h(t('clients')),sp(),b('+ '+t('newClient'),createClient,'primary')),customerListFilters(),...list.map(c=>{
 const open=()=>detail(c.id);
 const favorite=el('button',{type:'button',class:'customer-favorite-button',title:t('favorite'),'aria-label':t('favorite')+': '+c.name,'aria-pressed':String(!!c.favorite),onclick:()=>mutate('edit',{cid:c.id,patch:{favorite:!c.favorite}}).catch(err)},c.favorite?'★':'☆');
 const name=el('button',{type:'button',class:'compact-client-name',title:t('open')+': '+c.name,onclick:open},c.name);
 const session=c.archived?b(t('reactivateClient'),()=>changeArchive(c,false)):customerWorkspaceButton(c);
 return el('div',{class:'compact-client-row customer-click-row',onclick:e=>{if(!e.target.closest('button'))open()}},favorite,name,div('compact-client-actions',session));
 }),!list.length?empty():null)
}
function allItems(k){if(k==='tasks')return liteTaskList(null);throw Error('Unsupported collection')}
/* Document checklist dashboard metrics. */
function documentBucket(doc){
 if(doc.status==='verified')return 'verified';
 if(doc.status==='received')return 'review';
 return 'outstanding';
}
function documentCounts(clients){
 const counts={outstanding:0,review:0,verified:0,total:0};
 for(const c of clients)for(const d of c.documents||[]){counts[documentBucket(d)]++;counts.total++}
 return counts;
}
function documentGroups(clients,mode='all'){
 return clients.map(c=>({c,counts:documentCounts([c]),items:(c.documents||[]).filter(d=>mode==='all'||documentBucket(d)===mode)})).filter(g=>mode==='all'||g.items.length>0);
}
function documentMetricButtons(clients,onOpen,compact=false){
 const counts=documentCounts(clients);
 return ['outstanding','review'].map(k=>{
  const label=t(k==='outstanding'?'docOutstanding':'docReview');
  return el('button',{type:'button',class:'metric doc-metric doc-'+k,title:label,'aria-label':counts[k]+' '+label,onclick:()=>onOpen(k)},div('number',String(counts[k])),small(compact?t(k==='outstanding'?'shortDocument_missing':'shortDocument_received'):label));
 });
}
function openDocumentDashboard(mode='all'){navigate('documentStatus');filter=mode;render()}
function documentRowId(c,d){return 'document-row-'+encodeURIComponent(c.id)+':'+encodeURIComponent(d.id)}
function openCustomerDocuments(c,documentId=null){
 if(cid!==c.id)detail(c.id);
 liteDocumentClosed.delete(c.id);
 if(section!=='files')path=['Dokumente'];
 section='files';filter='all';render();
 const target=documentId==null?null:document.getElementById(documentRowId(c,{id:documentId}));
 if(target){
  target.classList.add('document-focused-row');
  target.setAttribute('tabindex','-1');
  target.scrollIntoView({block:'center',behavior:'auto'});
  target.focus({preventScroll:true});
 }else document.getElementById('lite-document-status')?.scrollIntoView({block:'nearest'});
}
function documentStatusSelect(c,x){
 const statuses=['missing','requested','received','verified'],status=statuses.includes(x.status)?x.status:'missing';
 const select=el('select',{class:'document-status-select doc-status-'+status,'aria-label':t('status')+': '+x.title,onchange:async e=>{
  const control=e.target,next=control.value;
  if(!statuses.includes(next)||next===status){control.value=status;return}
  control.disabled=true;
  try{await mutate('update',{cid:c.id,kind:'documents',itemId:x.id,item:{status:next}})}
  catch(error){control.value=status;err(error)}
  finally{control.disabled=false}
 }},...statuses.map(s=>el('option',{value:s},t('shortDocument_'+s))));
 select.value=status;return select;
}
function documentDashboardRow(c,d){
 return div('document-dashboard-row',el('button',{type:'button',class:'document-dashboard-link',title:t('open')+' · '+d.title,onclick:()=>openCustomerDocuments(c,d.id)},el('strong',{},d.title),d.description?small(d.description):null),documentStatusSelect(c,d));
}
function documentDashboard(){
 const cs=active(),groups=documentGroups(cs,filter),labels={all:'all',outstanding:'docOutstanding',review:'docReview',verified:'verified'};
 const select=el('select',{'aria-label':t('filter'),onchange:e=>{filter=e.target.value;render()}},...Object.keys(labels).map(k=>el('option',{value:k},t(labels[k]))));select.value=Object.hasOwn(labels,filter)?filter:'all';
 const counts=documentCounts(cs);
 const summary=div('document-dashboard-metrics',...documentMetricButtons(cs,mode=>{filter=mode;render()}),el('button',{type:'button',class:'metric doc-metric doc-verified',onclick:()=>{filter='verified';render()}},div('number',String(counts.verified)),small(t('verified'))));
 return [row(b('‹ '+t('clients'),()=>navigate('clients')),sp(),select),h(t('docDashboard'),'h1'),summary,...groups.map(({c,counts,items})=>card(row(clientColorTitle(c,'h2'),sp(),b(t('documents'),()=>openCustomerDocuments(c),'primary')),div('doc-group-counts',el('span',{class:'doc-count-outstanding'},counts.outstanding+' · '+t('docOutstanding')),el('span',{class:'doc-count-review'},counts.review+' · '+t('docReview')),el('span',{class:'doc-count-verified'},counts.verified+' · '+t('verified'))),...items.map(d=>documentDashboardRow(c,d)),!items.length?empty():null)),!groups.length?card(empty()):null];
}
/* End document checklist dashboard metrics. */
function liteDashboard(){const cs=active(),tasks=cs.flatMap(c=>openItems(c,'tasks'));const metrics=div('dashboard-metrics unified-overview-metrics',...[[cs.length,'clients','clients','all'],[tasks.length,'tasks','tasks','todo']].map(([n,k,target,f])=>el('button',{class:'metric',onclick:()=>{navigate(target);filter=f;render()}},div('number',n),small(t(k)))),...documentMetricButtons(cs,openDocumentDashboard));return [h(t('clients'),'h1'),metrics,clientsList()]}
/* Lite view helpers are display-only; full data and permissions stay intact. */
function liteMode(){return true}
function litePages(){return ['clients','tasks','siteLibrary','settings','updates']}
function liteSections(){return ['customerInfo','files','tasks','notes','sites','credentials']}
function customerSectionLabel(k){return t(k==='credentials'?'profileRegistration':k==='documents'?'liteDocuments':k)}
function normalizeLiteRoute(){if(!litePages().includes(page)&&page!=='documentStatus'){page='clients';filter='all'}if(section==='documents'){section='files';path=['Dokumente'];filter='all'}if(!liteSections().includes(section)){section='customerInfo';filter='all'}if(filter==='progress'||filter==='waiting')filter='all'}
/* Shared customer heading, actions and metrics across all full-page sections. */
function selectCustomerSection(k){taskFocus=null;taskFocusPending=false;section=k;filter='all';if(k==='files')path=['Dokumente'];render()}
function customerHeaderMetrics(c,compact=false){
 const items=['tasks'].map(k=>el('button',{type:'button',class:'metric'+(section===k?' customer-metric-selected':''),'aria-pressed':String(section===k),onclick:()=>selectCustomerSection(k)},div('number',openItems(c,k).length),small(t(k==='sites'?'panelSites':k))));
 const docs=documentMetricButtons([c],()=>openCustomerDocuments(c),compact);
 for(const btn of docs){const selected=section==='files';btn.setAttribute('aria-pressed',String(selected));if(selected)btn.classList.add('customer-metric-selected')}
 return div('dashboard-metrics unified-overview-metrics customer-header-metrics',...items,...docs);
}


function customerPageHeader(c){
 const tabs=liteSections();
 const actions=[b(t('edit'),()=>editClient(c)),b(c.archived?t('reactivateClient'):t('archiveClient'),()=>changeArchive(c,!c.archived)),!c.archived?b(t('hubPairCode'),()=>issueHubCode(c)):null,b(t('deleteCustomerProfile'),()=>deleteCustomer(c),'danger')].filter(Boolean);
 return div('customer-page-header',
  div('customer-title-row',
   el('button',{type:'button',class:'customer-back',title:t('clients'),'aria-label':t('clients'),onclick:()=>navigate('clients')},'‹'),
   div('customer-title-main',clientColorTitle(c),small('#'+String(c.number).padStart(6,'0'))),
   customerHeaderMetrics(c,true),
   div('customer-page-actions',!c.archived?customerWorkspaceButton(c):null,panelMenu(actions,t('customerOptions')))),
  el('nav',{class:'customer-section-nav','aria-label':t('section')},...tabs.map(k=>el('button',{type:'button',class:section===k?'active':'','aria-current':section===k?'page':'false',onclick:()=>selectCustomerSection(k)},customerSectionLabel(k)))));
}
/* End shared customer heading. */
function detailView(c){
 if(isPanel)return panelDetail(c);
 return div('customer-page-scroll',customerPageHeader(c),div('customer-page-body',c.archived?div('archive-notice',t('archiveNotice'),c.archivedAt?' · '+stamp(c.archivedAt):''):null,liteCustomerContent(c)));
}
// Account for the actual height of both responsive navigation rows.
let customerTitleObserver;
function updateCustomerTitleOffset(head,title){
 customerTitleObserver?.disconnect();
 customerTitleObserver=null;
 if(!head||!title)return;
 const measure=()=>{
  const top=Math.ceil(head.getBoundingClientRect().height);
  title.style.setProperty('--customer-title-top',top+'px');
  title.parentElement?.style.setProperty('--customer-scroll-offset',Math.ceil(top+title.getBoundingClientRect().height+8)+'px');
 };
 measure();
 if(typeof ResizeObserver==='function'){
  customerTitleObserver=new ResizeObserver(measure);
  customerTitleObserver.observe(head);
  customerTitleObserver.observe(title);
 }
}
function liteCustomerContent(c){return section==='customerInfo'?customerInfoView(c):section==='files'?liteDocumentsView(c):section==='credentials'?vaultView(c):section==='tasks'?liteTaskList(c):section==='notes'?customerNotesView(c):compactSitesView(c)}
async function syncClientFolders(){for(const c of data.clients)if(!c.archived)await FS.client(c)}
async function readStorageStatus(){
 try{const connected=await FS.connectHelper();folderState='ready';helperStatus={code:'',version:connected.version,message:''}}
 catch(e){helperStatus={code:e.helperCode||'helperFolderError',version:'',message:e.message};folderState=helperStatus.code==='helperPermission'?'permission':'missing'}
 try{backupStatus=await FS.backupStatus()}catch{}
}
function storageStatusText(){return folderState==='ready'?t('storageReady')+' · Helper '+helperStatus.version:t(helperStatus.code||'storageMissing')}
function setupDownload(){return chrome.tabs.create({url:'https://github.com/mbkurt06/clientora/releases'})}
function helperErrorDialog(e,retry,title='isolatedProfileTitle'){
 const code=e.helperCode||'helperOperationError';
 const detail=e.message===code?null:small(t('nativeError')+': '+localError(String(e.message||e)));
 const setup=['helperMissing','isolatedHelperOld'].includes(code);
 dialog.replaceChildren(h(t(title)),small(t(code)),detail,row(setup?b(t('setupPackages'),setupDownload):null,code==='helperFolderChanged'?b(t('settings'),()=>{dialog.close();navigate('settings')}):null,b(t('retryHelper'),()=>{dialog.close();return retry()},'primary'),b(t('cancel'),()=>dialog.close())));
 if(!dialog.open)dialog.showModal();
}
async function backupRun(force=false){try{await FS.autoBackup(force)}catch(e){console.warn('Automatic backup:',e.message);if(force)toast(e.message)}try{await FS.customerReports()}catch(e){console.warn('Customer reports:',e.message)}await readStorageStatus();if(!cid&&page==='settings'&&!dialog.open)render()}
function scheduleBackup(){clearTimeout(backupTimer);backupTimer=setTimeout(()=>backupRun(),1500)}
async function selectStorage(){try{if(await FS.get()&&!confirm(t('folderChange')))return;await FS.choose();await syncClientFolders();await readStorageStatus();render();toast(t('saved'))}catch(e){helperErrorDialog(e,selectStorage,'nativeSetup')}}
async function reconnectStorage(){try{await FS.connectHelper(true);await syncClientFolders();await readStorageStatus();render();toast(t('saved'))}catch(e){helperErrorDialog(e,reconnectStorage,'nativeSetup')}}
function storageCard(){return card(h(t('storageSetup')),small(storageStatusText()),row(b(t('retryHelper'),reconnectStorage,'primary'),helperStatus.code==='helperFolderChanged'?b(t('settingsChangeFolder'),selectStorage):null))}
function settingsListIcon(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'20',height:'20',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 const shapes={workspace:'M3 5h18v14H3ZM3 9h18M6 7h.1M9 7h.1',assign:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M19 8v6m-3-3h6',language:'M3 5h12M9 3v2M5 8c2 5 5 7 9 9M13 5c-1 6-5 10-10 12M14 21l4-10 4 10M16 17h4',theme:'M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z',folder:'M3 7V5h6l2 2h10v13H3Z',shield:'M12 3 21 7v5c0 5-5 8-9 10-4-2-9-5-9-10V7ZM8 12l3 3 5-5',backup:'M3 6a9 3 0 1 0 18 0 9 3 0 1 0-18 0ZM3 6v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0',restore:'M3 12a9 9 0 1 1 3 7M3 5v7h7',trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7'};
 const p=document.createElementNS(ns,'path');p.setAttribute('d',shapes[name]);svg.append(p);return svg
}
function settingsListRow(icon,title,detail,control){return div('settings-list-row',div('settings-list-icon',settingsListIcon(icon)),div('settings-list-title',el('strong',{},title),detail),div('settings-list-control',control))}
function settingsListSelect(key,values){const label=t(key==='lang'?'language':key),s=el('select',{'aria-label':label,onchange:e=>mutate('settings',{patch:{[key]:e.target.value}}).catch(err)},...values.map(x=>{const [v,l]=Array.isArray(x)?x:[x,t(x)];return el('option',{value:v},l)}));s.value=data.settings[key];return s}
let updateCenter={busy:false,result:null,error:'',checkedAt:0};
let panelLocal={inventory:null,checkedAt:0,error:'',unsupported:false},panelInventoryBusy=false,panelInventoryEpoch=0;
function updatesVisible(){return !isPanel&&!cid&&page==='updates'&&!document.hidden}
function displayPanelScan(){
 if(!updatesVisible()||dialog.open)return;
 const node=document.getElementById('panel-inventory-checked');
 if(node)node.textContent=panelScanText();
}
function panelScanText(){return panelLocal.checkedAt?t('updatesInventoryChecked')+': '+fmt(panelLocal.checkedAt):t('updatesInventoryWaiting')}
function clearPreparedPanelNotice(inventory){
 const v=updateCenter.panelPrepared?.version;
 if(v&&inventory?.profiles?.length&&inventory.profiles.every(p=>p.status==='active'&&[0,1].includes(compareUpdateVersions(p.version,v))))updateCenter={...updateCenter,panelPrepared:null};
}
async function refreshLocalPanelInventory(force=false){
 if(!updatesVisible()||panelInventoryBusy||updateCenter.busy||dialog.open||panelLocal.unsupported&&!force)return;
 panelInventoryBusy=true;const epoch=++panelInventoryEpoch;
 try{
  // Automatic scans are read-only and local. Never prompt for permissions
  // or perform HTTP update requests from the timer.
  if(!await browser.permissions.contains({permissions:['nativeMessaging']}))return;
  const r=await browser.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'getPanelInventory'});
  if(epoch!==panelInventoryEpoch||updateCenter.busy)return;
  if(!r?.ok||!Array.isArray(r.file?.profiles)){
   if(compareUpdateVersions(r?.version,'0.2.10')===-1){
    const changed=!panelLocal.unsupported;panelLocal={...panelLocal,unsupported:true,error:''};if(changed&&updatesVisible())render();return;
   }
   throw Error(localError(r?.error||t('helperConnection')));
  }
  const changed=JSON.stringify(panelLocal.inventory)!==JSON.stringify(r.file)||!!panelLocal.error||panelLocal.unsupported;
  panelLocal={inventory:r.file,checkedAt:Date.now(),error:'',unsupported:false};
  if(updateCenter.result)updateCenter.result={...updateCenter.result,panels:r.file,installedHelper:r.version||updateCenter.result.installedHelper};
  clearPreparedPanelNotice(r.file);
  // Keep the user's focus and scroll position when only the scan time changes.
  if(updatesVisible()&&!dialog.open){if(changed)render();else displayPanelScan()}
 }catch(e){
  if(epoch!==panelInventoryEpoch||updateCenter.busy)return;
  const changed=panelLocal.error!==e.message;
  panelLocal={...panelLocal,error:e.message};if(changed&&updatesVisible()&&!dialog.open)render();
 }finally{panelInventoryBusy=false}
}

function compareUpdateVersions(a,b){
 if(!/^\d+\.\d+\.\d+$/.test(a||'')||!/^\d+\.\d+\.\d+$/.test(b||''))return null;
 const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++){if(x[i]!==y[i])return Math.sign(x[i]-y[i])}return 0;
}
async function checkClientoraUpdates(){
 if(updateCenter.busy)return;panelInventoryEpoch++;updateCenter={...updateCenter,busy:true,error:''};render();
 try{
  const permission={permissions:['nativeMessaging']};
  if(!await browser.permissions.contains(permission)&&!await browser.permissions.request(permission))throw Error(t('helperPermission'));
  const ping=await browser.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'ping'});
  if(!ping?.ok)throw Error(ping?.error||t('helperConnection'));
  if(compareUpdateVersions(ping.version,'0.2.3')===-1)throw Error(t('updatesHelperRequired'));
  const r=await browser.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'updateStatus'});
  if(!r?.ok||!r.file)throw Error(localError(r?.error||t('helperConnection')));
  panelLocal={inventory:r.file.panels,checkedAt:Date.now(),error:'',unsupported:!r.file.localPanelInventory};
  updateCenter={...updateCenter,busy:false,result:r.file,error:'',checkedAt:Date.now()};
  clearPreparedPanelNotice(r.file.panels);
 }catch(e){updateCenter={...updateCenter,busy:false,error:e.message}}
 if(page==='updates'&&!cid)render();
}
async function installHelperFromUpdates(version){
 if(updateCenter.busy||!updateCenter.result?.canSelfUpdate||!confirm(t('helperUpdateConfirm')+' '+version+'?'))return;
 updateCenter={...updateCenter,busy:true,installing:true,error:''};render();
 try{
  const r=await browser.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'installHelperUpdate',updateVersion:version});
  if(!r?.ok||r.file?.version!==version)throw Error(localError(r?.error||'Helper update failed'));
  const ping=await browser.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'ping'});
  if(!ping?.ok||ping.version!==version)throw Error(t('helperUpdatePingFailed'));
  helperStatus={code:'',version,message:''};
  updateCenter={...updateCenter,busy:false,installing:false,result:{...updateCenter.result,installedHelper:version}};
  toast(t('helperUpdateInstalled'));await checkClientoraUpdates();return;
 }catch(e){updateCenter={...updateCenter,busy:false,installing:false,error:e.message}}
 if(page==='updates'&&!cid)render();
}
async function prepareAllPanelUpdates(version){
 if(updateCenter.busy||!confirm(t('panelBulkConfirm')))return;
 updateCenter={...updateCenter,busy:true,preparingPanels:true,error:'',panelPrepared:null};render();
 try{
  const r=await browser.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'preparePanelUpdate',updateVersion:version});
  if(!r?.ok||r.file?.version!==version)throw Error(r?.error||t('helperConnection'));
  updateCenter={...updateCenter,busy:false,preparingPanels:false,panelPrepared:r.file};
 }catch(e){updateCenter={...updateCenter,busy:false,preparingPanels:false,error:e.message}}
 if(page==='updates'&&!cid)render();
}
function updatesView(){
 const r=updateCenter.result,installed=browser.runtime.getManifest().version;
 const status=(have,latest)=>{const c=compareUpdateVersions(have,latest);return t(c===null?'updatesUnknown':c<0?'updatesAvailable':'updatesCurrent')};
 const entry=(name,have,item,extra=null)=>div('card',h(name,'h3'),div('update-status-lines',row(small(t('updatesInstalled')+': '+(have||'—')),sp(),small(t('updatesLatest')+': '+(item?.version||'—'))),div('update-state '+(compareUpdateVersions(have,item?.version)===0?'update-current':compareUpdateVersions(have,item?.version)===-1?'update-available':''),status(have,item?.version)),item?.error?small(item.error):null,extra));
 const inventory=panelLocal.inventory||r?.panels,versions=inventory?.versions||{},counts=Object.entries(versions).sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true}));
 const panelOld=counts.filter(([v])=>compareUpdateVersions(v,r?.panel?.version)===-1).reduce((n,[,count])=>n+count,0);
 const panelStatus=!inventory||!r?.panel?.version||!inventory.total?t('updatesUnknown'):panelOld?t('updatesAvailable'):inventory.missing||inventory.unknown?t('updatesUnknown'):t('updatesCurrent');
 const profileRows=(inventory?.profiles||[]).map(p=>{
  const c=p.main?null:data.clients.find(x=>String(x.id).toLowerCase()===p.clientId);
  const title=p.main?'Clientora-Main':c?.name||t('updatesUnassignedProfile');
  const stale=compareUpdateVersions(p.version,r?.panel?.version)===-1;
  const label=p.status==='active'?status(p.version,r?.panel?.version):t(p.status==='pending'?'updatesInventoryPending':p.status==='disabled'?'updatesDisabled':p.status==='missing'?'updatesMissing':'updatesUnknown');
  const action=c&&!c.archived&&(stale||p.status!=='active')?b(t('openSession'),()=>openIsolatedWorkspace(c),'compact'):null;
  return div('update-profile-row',div('update-status-lines',el('strong',{},title),small((p.version||'—')+' · '+label),p.packageVersion&&p.recordedVersion!==p.packageVersion?small(t('updatesRecordedVersion')+': '+(p.recordedVersion||'—')):null,p.backgroundUpdates===0?small(t('updatesAutoDisabled')):null),action);
 });
 const bulk=b(t(updateCenter.preparingPanels?'updatesChecking':'panelBulkUpdate'),()=>prepareAllPanelUpdates(r.panel.version),'primary');bulk.disabled=updateCenter.busy||!r?.panel?.version||![0,1].includes(compareUpdateVersions(r?.installedHelper,'0.2.9'));
 const panelCard=div('card',h('Clientora Panel','h3'),div('update-status-lines',small(t('updatesLatest')+': '+(r?.panel?.version||'—')),div('update-state '+(panelOld?'update-available':panelStatus===t('updatesCurrent')?'update-current':''),panelStatus),inventory?div('update-status-lines',small(t('updatesProfiles')+': '+inventory.total),...counts.map(([v,n])=>small(v+' · '+n)),small(t('updatesMissing')+': '+inventory.missing+' · '+t('updatesUnknown')+': '+inventory.unknown),small(t('updatesInventoryHint')),el('small',{id:'panel-inventory-checked'},panelScanText()),...profileRows,profileRows.length&&panelOld?small(t('updatesPerProfileHint')):null):null,r?.panel?.error?small(r.panel.error):null,panelLocal.unsupported?small(t('updatesInventoryHelperRequired')):panelLocal.error?small(t('updatesInventoryError')+': '+panelLocal.error):null,r?.panel?.version?row(bulk):null,updateCenter.panelPrepared?small(t(updateCenter.panelPrepared.policyApprovalRequired?'panelBulkApprove':'panelBulkRestart')):null,r?.panel?.version&&bulk.disabled&&!updateCenter.busy?small(t('panelBulkHelperRequired')):null));
 const check=b(t(updateCenter.installing?'helperUpdateInstalling':updateCenter.busy?'updatesChecking':'updatesCheck'),checkClientoraUpdates,'primary');check.disabled=updateCenter.busy;
 const helperAvailable=compareUpdateVersions(r?.installedHelper,r?.helper?.version)===-1;
 const install=b(t('helperUpdateInstall'),()=>installHelperFromUpdates(r.helper.version),'primary');install.disabled=updateCenter.busy;
 const helper=entry('Clientora Helper',r?.installedHelper||helperStatus.version,r?.helper,helperAvailable?(r.canSelfUpdate?row(install):small(t('helperUpdateBootstrap'))):null);
 return [h(t('updates'),'h1'),card(div('update-status-lines',row(check,b(t('updatesFirefoxGuide'),()=>{dialog.replaceChildren(h(t('updatesFirefoxGuide')),small(t('updatesFirefoxSteps')),row(b(t('cancel'),()=>dialog.close())));if(!dialog.open)dialog.showModal()})),updateCenter.checkedAt?small(t('updatesLastCheck')+': '+fmt(updateCenter.checkedAt)):null,updateCenter.error?div('update-error',updateCenter.error):null)),entry('Clientora Manager',installed,r?.manager),panelCard,helper,card(div('update-status-lines',h(t('updatesRestart'),'h3'),small(t('helperUpdateRestartHint')),r&&!r.canSelfUpdate?small(t('helperUpdateBootstrap')):null))];
}
async function createTestCustomers(){if(!confirm(t('demoCustomersConfirm')))return;const ids=await mutate('addTestCustomers',{confirmed:true});try{if(await FS.get())for(const c of data.clients.filter(c=>ids.includes(c.id)))await FS.client(c)}catch(e){toast(e.message)}navigate('clients');toast(t('demoCustomersCreated')+': '+ids.length)}
function liteSettings(){
 const languages=[['de','Deutsch'],['en','English'],['tr','Türkçe'],['auto',t('auto')]];
 const storageState=small(storageStatusText());
 const storageActions=div('settings-list-buttons',b(t('retryHelper'),reconnectStorage,folderState!=='ready'?'primary':''),helperStatus.code==='helperFolderChanged'?b(t('settingsChangeFolder'),selectStorage):null);
 const permissions=settingsListRow('shield',t('profileNativePasswords'),small(t('profileNativePasswordsHint')),null);
 const auto=el('input',{type:'checkbox',class:'settings-switch',role:'switch','aria-label':t('autoBackupEnabled'),checked:data.settings.autoBackupEnabled!==false,onchange:e=>{if(e.target.checked&&!confirm(t('plainBackupWarning'))){e.target.checked=false;return}mutate('settings',{patch:{autoBackupEnabled:e.target.checked}}).catch(err)}});
 const backupDetails=div('settings-list-detail',small(t('plainBackupShortWarning')),backupStatus.last?small(t('lastBackup')+': '+fmt(backupStatus.last)):null,folderState==='ready'?null:small(t('storageMissing')),backupStatus.error?small(t('backupError')+': '+backupStatus.error):null);
 const trash=el('details',{class:'settings-trash'},el('summary',{},settingsListIcon('trash'),el('strong',{},t('trash')),sp(),small(String(data.trash.length)),el('span',{class:'settings-trash-chevron'},'›')),div('settings-trash-items',...data.trash.map((x,i)=>row(div('spacer',x.item.name||x.item.title||x.kind),small(fmt(x.at)),b(t('restore'),()=>mutate('restoreTrash',{index:i})))),!data.trash.length?small(t('empty')):null));
 return [h(t('settings'),'h1'),div('card settings-list',
 settingsListRow('language',t('language'),null,settingsListSelect('lang',languages)),
 settingsListRow('theme',t('theme'),null,settingsListSelect('theme',['auto','light','dark'])),
 settingsListRow('folder',t('storageSetup'),storageState,storageActions),
 settingsListRow('shield',t('privacyNotice'),small(t('privacyNoticeHint')),b(t('open'),()=>chrome.tabs.create({url:chrome.runtime.getURL('privacy.html')}))),
 permissions,
 settingsListRow('backup',t('autoBackupEnabled'),backupDetails,auto),
 settingsListRow('restore',t('import'),small(t('plainBackupShortWarning')),b(t('settingsChooseFile'),importBackup)),
 settingsListRow('folder',t('demoCustomers'),small(t('demoCustomersHint')),b(t('demoCustomers'),createTestCustomers)),
 settingsListRow('trash',t('resetCustomers'),small(t('resetCustomersHint')),b(t('resetCustomers'),resetCustomerRecords,'danger')),
 trash)];
}
async function resetCustomerRecords(){
 if(!confirm(t('resetCustomersConfirm')))return;
 await mutate('resetCustomerData',{confirmed:true});
 customerFieldDrafts.clear();liteBasicDrafts.clear();liteDocumentClosed.clear();completedTaskGroups.clear();
 navigate('clients');toast(t('resetCustomersDone'));
}
async function importBackup(){const [handle]=await showOpenFilePicker({multiple:false});const blob=JSON.parse(await (await handle.getFile()).text());const restore=async restored=>{if(!confirm(t('confirm')))return;Vault.clear();await mutate('import',{data:restored});try{if(await FS.get())await syncClientFolders()}catch(e){toast(e.message)}navigate('clients')};if(blob.version===2&&blob.format==='clientora-plain'&&blob.data)return restore(blob.data);if(blob.version===1&&blob.salt&&blob.iv&&blob.cipher){form(t('import'),[field('backupPassword','password')],async v=>{const key=await Vault.derive(v.backupPassword,Vault.unb64(blob.salt));const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:Vault.unb64(blob.iv)},key,Vault.unb64(blob.cipher));await restore(JSON.parse(Vault.dec.decode(plain)))});return}throw Error('Invalid backup')}
function documentIcon(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'20',height:'20',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 const shapes={folder:'M3 7V5h6l2 2h10v13H3Z',folderOpen:'M3 19V5h6l2 2h10v4M3 19l3-8h16l-3 8Z',folderPlus:'M3 7V5h6l2 2h10v13H3ZM12 10v7m-3-3.5h6',refresh:'M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 14-1l1 5M19 16a8 8 0 0 1-14 1l-1-5',upload:'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',filePlus:'M5 3h9l5 5v13H5ZM14 3v5h5M12 11v7m-3.5-3.5h7',file:'M5 3h9l5 5v13H5ZM14 3v5h5M8 12h8m-8 4h8',home:'M3 10 12 3l9 7M5 9v12h14V9M10 21v-7h4v7'};
 const p=document.createElementNS(ns,'path');p.setAttribute('d',shapes[name]||shapes.file);svg.append(p);return svg
}
function documentAction(icon,label,fn,cls='',showLabel=false){return el('button',{type:'button',class:'document-action '+cls,title:label,'aria-label':label,onclick:()=>{try{Promise.resolve(fn()).catch(err)}catch(e){err(e)}}},documentIcon(icon),showLabel?el('span',{},label):null)}
function fileView(c){
 const generation=++fileGeneration,list=div('filelist compact-file-list',small(t('refresh')+'…'));
 const applySearch=()=>{for(const r of list.querySelectorAll('[data-file]'))r.hidden=!r.dataset.file.toLowerCase().includes(search.value.toLowerCase())};
 const search=el('input',{class:'document-search',placeholder:t('searchFiles'),'aria-label':t('searchFiles'),oninput:applySearch});
 const drop=div('drop compact-file-drop',documentIcon('upload'),small(t('drop')));
 drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('file-drag-over')});drop.addEventListener('dragleave',()=>drop.classList.remove('file-drag-over'));drop.addEventListener('drop',async e=>{e.preventDefault();drop.classList.remove('file-drag-over');try{await uploadFiles(c,[...e.dataTransfer.files]);render()}catch(e){err(e)}});
 const storage=folderState==='ready'?null:div('document-storage-repair',small(storageStatusText()),row(b(t('retryHelper'),reconnectStorage,'compact'),helperStatus.code==='helperFolderChanged'?b(t('settingsChangeFolder'),selectStorage,'compact'):null));
 const out=div('card compact-file-manager',div('document-file-heading',h(t('files')),sp(),documentAction('folderOpen',t('openFileManager'),()=>openNativeFolder(c,[...path])),documentAction('refresh',t('refresh'),render)),storage,
 div('document-navigation-tools',div('document-breadcrumb',documentAction('home',t('files'),()=>{path=[];render()}),...path.map((p,i)=>[el('span',{class:'breadcrumb-divider'},'›'),b(folderDisplay(p),()=>{path=path.slice(0,i+1);render()},'compact')])),
 div('document-file-toolbar',documentAction('folderPlus',t('folder'),async()=>{const n=prompt(t('folder'));if(n&&validName(n)){const h=await FS.path(c,path,true);await h.getDirectoryHandle(n,{create:true});await api('history',{cid:c.id,text:'Ordner erstellt: '+n});render()}},'',true),documentAction('upload',t('uploadShort'),()=>importLocalFiles(c),'',true),documentAction('filePlus',t('newDocument'),()=>createDocumentForm(c),'primary',true))),search,list,drop);
 (async()=>{try{const handle=await FS.path(c,path),entries=await FS.entries(handle);if(generation!==fileGeneration)return;list.replaceChildren(...entries.map(entry=>{
 const folder=entry.handle.kind==='directory',ext=entry.name.split('.').pop().toLowerCase(),kind=folder?'folder':ext==='pdf'?'pdf':['doc','docx','odt','rtf'].includes(ext)?'word':['xls','xlsx','ods','csv'].includes(ext)?'sheet':'other';
 const label=folder?folderDisplay(entry.name):entry.name,open=()=>{if(folder){path.push(entry.name);render()}else return openNativeFile(c,entry)};
 const r=div('compact-file-row',div('file-type-icon file-type-'+kind,documentIcon(folder?'folder':'file')),div('compact-file-name',el('button',{type:'button',class:'document-file-link',title:label,onclick:()=>Promise.resolve(open()).catch(err)},label),small(folder?t('folder'):entry.info)),el('button',{type:'button',class:'panel-more',title:t('fieldOptions'),'aria-label':t('fieldOptions')+': '+label,onclick:()=>fileActions(c,handle,entry)},'⋯'));r.dataset.file=entry.name;return r}),...(!entries.length?[empty()]:[]));applySearch()}catch(e){if(generation===fileGeneration)list.replaceChildren(small(localError(e.message)))}})();return out
}

async function uploadFiles(c,files,dest=path.length?[...path]:['Dokumente']){const h=await FS.path(c,dest,true);for(const f of files){const n=await FS.write(h,f);await api('history',{cid:c.id,text:'Datei hinzugefügt: '+n})}if(current()?.id===c.id&&section==='files'&&!path.length)path=dest;toast(t('saved'))}
async function importLocalFiles(c){const dest=path.length?[...path]:['Dokumente'];try{const hs=await showOpenFilePicker({multiple:true});await uploadFiles(c,await Promise.all(hs.map(h=>h.getFile())),dest);render()}catch(e){if(e?.name!=='AbortError')throw e}}
function canPreview(name){return /\.(pdf|png|jpe?g|gif|webp|bmp|txt|csv)$/i.test(name)}
async function preview(entry){if(!canPreview(entry.name))throw Error(t('previewUnavailable'));const f=await entry.handle.getFile(),ext=f.name.split('.').pop().toLowerCase(),types={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',bmp:'image/bmp',txt:'text/plain;charset=utf-8',csv:'text/plain;charset=utf-8'},url=URL.createObjectURL(new Blob([f],{type:types[ext]}));try{await chrome.tabs.create({url});if(dialog.open)dialog.close()}finally{setTimeout(()=>URL.revokeObjectURL(url),5*60000)}}
function fileActions(c,parent,entry){dialog.replaceChildren(h(entry.name),row(globalThis.CLIENTORA_FIREFOX&&entry.handle.kind==='directory'?null:b(t('rename'),async()=>{const n=prompt(t('rename'),entry.name);if(n&&n!==entry.name){const actual=await FS.copy(entry.handle,parent,n);if(actual!==n){toast(actual)}await parent.removeEntry(entry.name,{recursive:entry.handle.kind==='directory'});dialog.close();render()}}),entry.handle.kind==='directory'?b(t('openFileManager'),()=>openNativeFolder(c,[...path,entry.name])):b(t('openOriginal'),()=>openNativeFile(c,entry)),entry.handle.kind==='file'&&canPreview(entry.name)?b(t('browserPreview'),()=>preview(entry)):null,b(t('copy'),()=>chooseDest(c,entry,parent,false)),globalThis.CLIENTORA_FIREFOX&&entry.handle.kind==='directory'?null:b(t('move'),()=>chooseDest(c,entry,parent,true)),globalThis.CLIENTORA_FIREFOX&&entry.handle.kind==='directory'?null:b(t('remove'),async()=>{if(confirm(t('confirm'))){await parent.removeEntry(entry.name,{recursive:entry.handle.kind==='directory'});await api('history',{cid:c.id,text:'Datei entfernt: '+entry.name});dialog.close();render()}},'danger'),b(t('cancel'),()=>dialog.close())));dialog.showModal()}
async function chooseDest(c,entry,parent,move){const root=await FS.client(c,true);const dests=[{name:'/',handle:root}];async function scan(h,p){for await(const [n,child] of h.entries())if(child.kind==='directory'){if(entry.handle.kind==='directory'&&await child.isSameEntry(entry.handle))continue;dests.push({name:p+'/'+n,handle:child});await scan(child,p+'/'+n)}}await scan(root,'');form(t(move?'move':'copy'),[field('folder','text','0',dests.map((d,i)=>[String(i),d.name]))],async v=>{const target=dests[Number(v.folder)].handle;if(await target.isSameEntry(parent)&&move)throw Error('Same folder');await FS.copy(entry.handle,target);if(move)await parent.removeEntry(entry.name,{recursive:entry.handle.kind==='directory'});render()})}
let credentialDraft=null;
function activeCredentialDraft(c,x,revision,epoch){const d=credentialDraft;return d&&d.cid===c.id&&d.id===x.id&&d.revision===revision&&d.epoch===epoch?d:null}
function vaultView(c){
 if(!Vault.key){if(Vault.modeOf(data.vault)==='master')return card(h(t('credentials')),small(t('vaultLegacyNotice')),b(t('vaultLegacyConvert'),()=>form(t('vaultLegacyConvert'),[small(t('vaultDisableWarning')),field('legacyPassword','password')],async v=>{await mutate('vaultMode',{revision:Vault.revisionOf(data.vault),mode:'local',oldPassword:v.legacyPassword});toast(t('saved'))}),'primary'));return card(h(t('credentials')),small(t('vaultLocalUnavailable')),b(t('refresh'),()=>refresh(),'primary'))}
 const content=div('credential-list'),revision=Vault.revision,epoch=Vault.epoch;
 (async()=>{try{
  const entries=await Promise.all(c.credentials.map(async x=>({x,secret:await Vault.decrypt(x,c.id)})));const tab=null;
  if(!content.isConnected||!Vault.key||Vault.revision!==revision||Vault.epoch!==epoch||current()?.id!==c.id||section!=='credentials')return;
  content.replaceChildren(...entries.map(({x,secret})=>credentialCard(c,x,secret,revision,epoch,tab)),!entries.length?empty():el('span',{}));
 }catch(e){if(content.isConnected)content.replaceChildren(small(e.message))}})();
 return div('card credential-vault',div('credential-vault-heading',h(t('profileRegistration')),!c.archived?b('+ '+t('add'),()=>newCredential(c),'primary'):null),small(t('profileRegistrationHint')),div('credential-list',...credentialEmailChoices(c).map(email=>row(div('spacer',email),credentialIconButton('copy',t('clipboardCopy'),async()=>{if(current()?.id!==c.id||section!=='credentials')throw Error('Workspace mismatch');await navigator.clipboard.writeText(email);toast(t('clipboardCopied'))})))),content);
}
function credentialIcon(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'17',height:'17',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 const path=d=>{const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p)};
 if(name==='copy'){path('M8 8h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10a2 2 0 0 1 1-2Z');path('M16 8V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3')}
 else if(name==='globe'){path('M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0');path('M2 12h20M12 2c5 5 5 15 0 20M12 2c-5 5-5 15 0 20')}
 else if(name==='key'){path('M14 7a5 5 0 1 1-3.5 8.6L3 23v-5l7-7A5 5 0 0 1 14 7Z');path('M14 12h.01')}
 else if(name==='edit'){path('M12 20h9');path('M16.5 3.5a2.1 2.1 0 0 1 3 3L9 17l-4 1 1-4Z')}
 else{path('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z');const circle=document.createElementNS(ns,'circle');for(const [k,v] of Object.entries({cx:'12',cy:'12',r:'3'}))circle.setAttribute(k,v);svg.append(circle);if(name==='eyeOff')path('M3 3l18 18')}
 return svg;
}
function credentialIconButton(name,label,fn){
 return el('button',{type:'button',class:'credential-icon',title:label,'aria-label':label,onclick:()=>Promise.resolve().then(fn).catch(err)},credentialIcon(name));
}
function credentialCard(c,x,secret,revision,epoch,tab=null){
 const ensure=()=>{if(!Vault.key||Vault.revision!==revision||Vault.epoch!==epoch||current()?.id!==c.id||current()?.archived||!current()?.credentials.some(r=>r.id===x.id&&r.cipher===x.cipher)||section!=='credentials')throw Error('vaultChanged');Vault.touch()};
 const copy=async value=>{ensure();await navigator.clipboard.writeText(String(value));toast(t('clipboardCopied'))};
 const masked='••••••••••••',value=el('span',{class:'credential-password'},masked);
 let shown=false,timer;
 const setToggle=()=>{const label=t(shown?'vaultHide':'vaultShow');toggle.replaceChildren(credentialIcon(shown?'eyeOff':'eye'));toggle.title=label;toggle.setAttribute('aria-label',label);toggle.setAttribute('aria-pressed',String(shown))};
 const hide=()=>{shown=false;value.textContent=masked;setToggle();clearTimeout(timer)};
 const toggle=credentialIconButton('eye',t('vaultShow'),()=>{try{ensure();if(shown){hide();return}shown=true;value.textContent=secret.password;setToggle();timer=setTimeout(hide,20000)}catch(e){hide();err(e)}});toggle.setAttribute('aria-pressed','false');
 const draft=activeCredentialDraft(c,x,revision,epoch);if(draft)return credentialInlineEditor(c,x,draft,ensure);
 const startEdit=(previous=null)=>{ensure();hide();credentialDraft={cid:c.id,id:x.id,revision,epoch,expectedCipher:x.cipher,original:{password:secret.password,passwordHistory:credentialPasswordHistory(secret,secret.password)},values:{title:secret.title||'',origin:secret.origin||'',user:secret.user||'',password:previous?.password??secret.password??''},saving:false};render()};
 const edit=!c.archived?credentialIconButton('edit',t('edit'),()=>startEdit()):null;
 const history=credentialPasswordHistory(secret,secret.password);
 const historyBox=el('details',{class:'credential-history'},el('summary',{title:t('credentialHistoryHint')},t('credentialHistory')+' ('+history.length+'/5)'),history.length?div('credential-history-list',...history.map((entry,i)=>{
  const old=el('span',{class:'credential-password'},masked);let visible=false,timeout;
  const conceal=()=>{visible=false;old.textContent=masked;reveal.replaceChildren(credentialIcon('eye'));reveal.setAttribute('aria-pressed','false');clearTimeout(timeout)};
  const reveal=credentialIconButton('eye',t('vaultShowHide'),()=>{ensure();if(visible){conceal();return}visible=true;old.textContent=entry.password;reveal.replaceChildren(credentialIcon('eyeOff'));reveal.setAttribute('aria-pressed','true');timeout=setTimeout(conceal,20000)});reveal.setAttribute('aria-pressed','false');
  return div('credential-history-item',small(t('credentialPreviousPassword')+' '+(i+1)+(entry.changedAt?' · '+fmt(entry.changedAt):'')),div('credential-line',div('credential-value',old),reveal,credentialIconButton('copy',t('clipboardCopy'),()=>copy(entry.password)),b(t('restore'),()=>{startEdit(entry);toast(t('credentialHistoryDraft'))},'compact')))
 })):small(t('credentialHistoryEmpty')));
 const actions=[b('×',async()=>{ensure();if(confirm(t('confirm'))){await mutate('remove',{cid:c.id,kind:'credentials',itemId:x.id});await chrome.storage.local.remove(credentialTrustKey(c,x))}},'danger')];
 return div('credential-entry credential-list-item',div('credential-heading',div('credential-site-mark',credentialIcon('globe')),div('credential-site',el('strong',{title:secret.title||secret.origin},secret.title||secret.origin),el('small',{title:secret.origin},String(secret.origin||'').replace(/^https:\/\/(?:www\.)?/i,''))),div('credential-heading-actions',edit,!c.archived?panelMenu(actions):null)),
 div('credential-line credential-user-line',div('credential-value',el('span',{title:t('user'),'aria-label':t('user')+': '+(secret.user||'—')},secret.user||'—')),credentialIconButton('copy',t('user')+' · '+t('clipboardCopy'),()=>copy(secret.user))),
 div('credential-line credential-password-line',div('credential-value',value),toggle,credentialIconButton('copy',t('password')+' · '+t('clipboardCopy'),()=>copy(secret.password))),
 div('credential-footer',historyBox));
}
function normalizeCredentialInput(v,previous=null){
 const raw=String(v.origin||'').trim(),title=String(v.title||'').trim(),user=String(v.user||'').trim(),password=String(v.password||'');
 let origin='';if(raw){const url=new URL(raw);if(url.protocol!=='https:'||url.username||url.password)throw Error('HTTPS required for credentials');origin=url.origin}
 if(!title||(!user&&!password))throw Error('Name and username or password required');
 return {title,origin,user,password,passwordHistory:credentialPasswordHistory(previous,password)};
}
function credentialInlineEditor(c,x,draft,ensure){
 const conflict=x.cipher!==draft.expectedCipher;
 const inputFor=(key,type='text')=>{
  const input=el('input',{type,value:draft.values[key]||'','aria-label':t(key),autocomplete:type==='password'?'new-password':'off',disabled:draft.saving||conflict,oninput:e=>{draft.values[key]=e.target.value;Vault.touch()}});
  return {input,label:el('label',{class:'credential-edit-field'},small(t(key)),input)};
 };
 const title=inputFor('title'),origin=inputFor('origin','url'),user=inputFor('user'),password=inputFor('password','password');
 const eye=credentialIconButton('eye',t('vaultShowHide'),()=>{ensure();password.input.type=password.input.type==='password'?'text':'password';eye.replaceChildren(credentialIcon(password.input.type==='password'?'eye':'eyeOff'))});
  const generate=el('button',{type:'button',class:'compact',disabled:draft.saving||conflict,onclick:()=>{try{ensure();if(credentialDraft!==draft||draft.saving||conflict)return;const next=generateClientPassword(20);draft.values.password=next;password.input.value=next;password.input.type='text';eye.replaceChildren(credentialIcon('eyeOff'));Vault.touch()}catch(e){err(e)}}},t('vaultGenerate'));
 const history=draft.original.passwordHistory;
 const historySelect=el('select',{'aria-label':t('credentialHistory'),disabled:draft.saving||conflict},el('option',{value:''},t('credentialHistorySelect')),...history.map((entry,i)=>el('option',{value:String(i)},t('credentialPreviousPassword')+' '+(i+1)+(entry.changedAt?' · '+fmt(entry.changedAt):''))));
 const restore=el('button',{type:'button',class:'compact',disabled:true,onclick:()=>{try{ensure();if(draft.saving||conflict||credentialDraft!==draft)return;const old=history[Number(historySelect.value)];if(historySelect.value===''||!old)return;draft.values.password=old.password;password.input.value=old.password;password.input.type='password';eye.replaceChildren(credentialIcon('eye'));Vault.touch();toast(t('credentialHistoryDraft'))}catch(e){err(e)}}},t('restore'));
 historySelect.addEventListener('change',()=>{restore.disabled=draft.saving||conflict||historySelect.value===''});
 const historyBox=el('details',{class:'credential-history'},el('summary',{title:t('credentialHistoryHint')},t('credentialHistory')+' ('+history.length+'/5)'),history.length?div('credential-history-controls',historySelect,restore):small(t('credentialHistoryEmpty')));
 const cancel=el('button',{type:'button',disabled:draft.saving,onclick:()=>{if(credentialDraft===draft)credentialDraft=null;render()}},t('cancel'));
 const save=el('button',{type:'button',class:'primary',disabled:draft.saving||conflict,onclick:async()=>{
  try{
   ensure();if(credentialDraft!==draft||draft.saving||conflict)throw Error('vaultChanged');
   const value=normalizeCredentialInput(draft.values,draft.original);
   draft.saving=true;save.disabled=true;cancel.disabled=true;generate.disabled=true;historySelect.disabled=true;restore.disabled=true;for(const f of [title,origin,user,password])f.input.disabled=true;
   const item=await Vault.encrypt(value,c.id);ensure();
   await api('update',{cid:c.id,kind:'credentials',itemId:x.id,item,vaultRevision:draft.revision,expectedCipher:draft.expectedCipher});
   if(credentialDraft===draft)credentialDraft=null;await refresh();toast(t('saved'));
  }catch(e){draft.saving=false;if(credentialDraft===draft)render();err(e)}
 }},t('save'));
 return div('credential-entry credential-editing',el('strong',{},t('edit')),conflict?small(t('credentialEditConflict')):null,title.label,origin.label,user.label,div('credential-edit-field',small(t('password')),div('credential-line',password.input,eye)),historyBox,row(cancel,save));
}
function credentialEmailChoices(c){
 return [...new Set([...(Array.isArray(c.emails)?c.emails:[]),c.email].filter(v=>typeof v==='string').map(v=>v.trim()).filter(Boolean))];
}
function shortCredentialTitle(tab){
 const host=new URL(tab.origin).hostname.replace(/^www\./i,'');
 const brands={'immobilienscout24.de':'ImmobilienScout24','immoscout24.de':'ImmobilienScout24','immowelt.de':'Immowelt','kleinanzeigen.de':'Kleinanzeigen','wg-gesucht.de':'WG-Gesucht','gmx.net':'GMX','gmx.de':'GMX','web.de':'WEB.DE','arbeitsagentur.de':'Arbeitsagentur','jobcenter.digital':'Jobcenter','bund.de':'Bund'};
 for(const [domain,brand] of Object.entries(brands))if(host===domain||host.endsWith('.'+domain))return brand;
 const title=String(tab.title||'').trim();
 const short=title.split(/\s+[–—|:-]\s+|\s*\|\s*/)[0].trim();
 return short&&short.length<=36?short:host;
}
async function newCredential(c){
 const emails=credentialEmailChoices(c);
 let secret={user:emails.length===1?emails[0]:''};const epoch=Vault.epoch,revision=Vault.revision;
 // Registration data is manually entered; never read Firefox password storage.
 if(!Vault.key||Vault.epoch!==epoch||Vault.revision!==revision||current()?.id!==c.id||section!=='credentials')return;
 if(isPanel&&await api('context',{windowId:wid})!==c.id)return;
 if(!Vault.key||Vault.epoch!==epoch||Vault.revision!==revision||current()?.id!==c.id||section!=='credentials')return;
 credentialForm(c,null,secret);
}
// Recheck the live customer, encrypted record and form after every asynchronous operation.
function credentialFormGuard(c,revision,epoch,formNode){
 return async (record=null)=>{
  const check=()=>{
   const owner=current();
   if(!Vault.key||Vault.revision!==revision||Vault.epoch!==epoch||owner?.id!==c.id||owner.archived||section!=='credentials'||!formNode.isConnected||!dialog.open||dialog.querySelector('form')!==formNode)throw Error('vaultChanged');
   if(record&&!owner.credentials.some(x=>x.id===record.id&&x.cipher===record.cipher&&x.iv===record.iv))throw Error('credentialEditConflict');
  };
  check();
  if(isPanel&&await api('context',{windowId:wid})!==c.id)throw Error('Workspace mismatch');
  check();
 };
}
function credentialForm(c,x,secret={}){
 const revision=Vault.revision,epoch=Vault.epoch;
 const userInput=el('input',{name:'user',type:'text',value:secret.user||'',autocomplete:'off','aria-label':t('user')});
 const input=el('input',{name:'password',type:'password',value:secret.password||'',autocomplete:'new-password','aria-label':t('password')});
 let guard,formNode,version=0;
 const conceal=()=>{input.type='password';reveal.replaceChildren(credentialIcon('eye'));reveal.setAttribute('aria-pressed','false')};
 const generate=credentialIconButton('key',t('vaultGenerate'),async()=>{await guard();version++;input.value=generateClientPassword(20);conceal()});
 const reveal=credentialIconButton('eye',t('vaultShowHide'),async()=>{await guard();input.type=input.type==='password'?'text':'password';reveal.replaceChildren(credentialIcon(input.type==='password'?'eye':'eyeOff'));reveal.setAttribute('aria-pressed',String(input.type==='text'))});
 reveal.setAttribute('aria-pressed','false');
 userInput.addEventListener('input',()=>{version++});input.addEventListener('input',()=>{version++});
 // Select options contain only display labels and opaque identifiers, never passwords.
 const records=new Map(),emails=credentialEmailChoices(c);
 const emailGroup=el('optgroup',{label:t('credentialChooseEmail')},...emails.map((email,i)=>el('option',{value:'email:'+i},email)));
 const savedUsers=el('optgroup',{label:t('credentialReuse')});
 const apply=async(mode,picker)=>{
  const token=picker.value,request=++version;
  if(!token)return;
  try{
   if(mode==='user'&&token.startsWith('email:')){
    await guard();
    const email=emails[Number(token.slice(6))];
    if(request===version&&picker.value===token&&credentialEmailChoices(current()).includes(email))userInput.value=email;
    return;
   }
   const selected=records.get(token);if(!selected)return;
   await guard(selected);
   const value=await Vault.decrypt(selected,c.id);
   await guard(selected);
   if(request!==version||picker.value!==token)return;
   if(mode==='user'||mode==='both')userInput.value=value.user||'';
   if(mode==='password'||mode==='both'){input.value=value.password||'';conceal()}
   Vault.touch();
  }catch(e){err(e)}
  finally{if(picker.value===token)picker.value=''}
 };
 const choose=(mode,label)=>{
  const picker=el('select',{class:'credential-choose','aria-label':label,title:label,onchange:()=>apply(mode,picker)},el('option',{value:''},mode==='both'?t('credentialUseLogin'):t('credentialChoose')));
  picker.disabled=true;return picker;
 };
 const users=choose('user',t('credentialUse_user')),passwords=choose('password',t('credentialUse_password')),both=choose('both',t('credentialUseLogin'));
 if(emails.length){users.append(emailGroup);users.disabled=false}
 users.append(savedUsers);
 const userField=div('credential-compact-field',div('credential-field-caption',el('span',{},t('user')),users),userInput);
 const passwordField=div('credential-compact-field',div('credential-field-caption',el('span',{},t('password')),passwords),div('credential-compact-password',input,reveal));
 const footer=div('credential-compact-footer',both);
 form(t('credentials'),[field('title','text',secret.title||''),field('origin','url',secret.origin||''),userField,passwordField],async v=>{
  version++;await guard();
  const record=await Vault.encrypt(normalizeCredentialInput(v),c.id);
  await guard();
  await mutate(x?'update':'add',{cid:c.id,kind:'credentials',itemId:x?.id,item:record,vaultRevision:revision});
 });
 formNode=dialog.querySelector('form');guard=credentialFormGuard(c,revision,epoch,formNode);
 formNode.classList.add('credential-compact-form');
 const buttons=formNode.lastElementChild;buttons.classList.add('credential-compact-actions');buttons.prepend(footer);
 footer.hidden=true;passwords.hidden=true;users.hidden=!emails.length;
 if(x||!c.credentials.length)return;
 (async()=>{
  try{
   await guard();
   for(const record of c.credentials){
    await guard(record);const value=await Vault.decrypt(record,c.id);await guard(record);
    const token='login:'+record.id;
    records.set(token,record);
    const label=[value.title||value.origin,value.user].filter(Boolean).join(' · ');
    if(value.user)savedUsers.append(el('option',{value:token},label));
    if(value.password){passwords.append(el('option',{value:token},label));both.append(el('option',{value:token},label))}
   }
   await guard();
   users.disabled=!emails.length&&!savedUsers.children.length;users.hidden=users.disabled;
   passwords.disabled=passwords.options.length<2;passwords.hidden=passwords.disabled;
   both.disabled=both.options.length<2;footer.hidden=both.disabled;
  }catch(e){if(formNode.isConnected&&dialog.open)console.warn('Clientora login reuse:',e.message)}
 })();
}

function credentialTrustKey(c,x){return 'clientora-fill-trust:'+c.id+':'+x.id}
// Cache only the browser's permission result, not credentials. Recheck a known
// grant before injection; a fresh request is made directly in a user gesture.
function fillPermissionFor(tab){
 if(!tab)return ()=>Promise.resolve(false);
 const permission={origins:[tab.origin+'/*']};let granted=false;
 chrome.permissions.contains(permission).then(value=>{granted=value}).catch(()=>{});
 return ()=>{
  if(granted)return chrome.permissions.contains(permission).then(value=>{granted=value;return value});
  return chrome.permissions.request(permission).then(value=>{granted=value;return value});
 };
}
function loginFillButton(){throw Error('Use Firefox password manager')}
function fillLoginFields(origin,user,password,mode='both'){
 const result={user:false,password:false,reason:'missing'};
 if(location.origin!==origin||location.protocol!=='https:')return result;
 const eligible=e=>e instanceof HTMLInputElement&&!e.disabled&&!e.readOnly&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&getComputedStyle(e).display!=='none'&&e.getAttribute('aria-hidden')!=='true';
 const auto=e=>(e.getAttribute('autocomplete')||'').toLowerCase().split(/\s+/);
 const inputs=[...document.querySelectorAll('input')].filter(eligible);
 const passwords=inputs.filter(e=>e.type==='password');
 const loginPasswords=passwords.filter(e=>!auto(e).includes('new-password')&&!auto(e).includes('one-time-code')&&!/(?:confirm|repeat|newpassword|new_password|password2|passwortwiederhol)/i.test((e.name||'')+' '+(e.id||'')));
 const pw=passwords.length===1&&loginPasswords.length===1?loginPasswords[0]:null;
 if(mode!=='email'&&passwords.length&&!pw){result.reason='ambiguous';return result}
 const rank=e=>{
  if(!['text','email','tel'].includes(e.type)||auto(e).some(x=>['new-password','one-time-code'].includes(x)))return 0;
  if(mode==='email')return e.type==='email'||auto(e).includes('email')?3:0;
  if(auto(e).includes('username'))return 4;
  if(e.type==='email'||auto(e).includes('email'))return 3;
  const hint=[e.name,e.id,e.getAttribute('aria-label'),e.getAttribute('placeholder'),...(Array.from(e.labels||[]).map(x=>x.textContent))].filter(Boolean).join(' ');
  if(/(?:user.?name|benutzer.?name|e.?mail|login|account.?name|anmelde.?name|kennung|kullanıcı|kullanici)/i.test(hint)&&!/(?:search|suche|confirm|repeat|wiederhol|newsletter)/i.test(hint))return 2;
  return 0;
 };
 const scope=pw?.form?inputs.filter(e=>e.form===pw.form):inputs;
 const ranked=scope.map(e=>({e,score:rank(e)})).filter(x=>x.score>0);
 const best=Math.max(0,...ranked.map(x=>x.score)),candidates=ranked.filter(x=>x.score===best).map(x=>x.e);
 const u=candidates.includes(document.activeElement)?document.activeElement:candidates.length===1?candidates[0]:null;
 if((mode==='both'||mode==='username'||mode==='email')&&candidates.length>1&&!u){result.reason='ambiguous';return result}
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
 const write=(e,v)=>{if(!e||!e.isConnected||!eligible(e)||location.origin!==origin||typeof v!=='string'||!v)return false;setter.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return e.value===v};
 if(mode==='both'||mode==='username'||mode==='email')result.user=write(u,user);
 if((mode==='both'||mode==='password')&&pw&&eligible(pw)&&location.origin===origin)result.password=write(pw,password);
 return result;
}

let panelScrollKey=null;
function renderPanelShell(head,heading,body,key){const previous=app.querySelector('.panel-scroll');const top=panelScrollKey===key&&previous?previous.scrollTop:0;const scroll=div('wrap panel-scroll',...body);app.classList.add('panel-shell');app.replaceChildren(div('panel-fixed',head,heading),scroll);panelScrollKey=key;scroll.scrollTop=top}
function render(){if(!data)return;updateCustomerTitleOffset(null,null);normalizeLiteRoute();if(isPanel&&!dialog.open&&!credentialDraft)panelRefreshPending=false;fileGeneration++;const c=current();if(credentialDraft&&(!Vault.key||Vault.epoch!==credentialDraft.epoch||Vault.revision!==credentialDraft.revision||c?.id!==credentialDraft.cid||section!=='credentials'||!c.credentials.some(x=>x.id===credentialDraft.id)))credentialDraft=null;const nav=el('nav',{},...litePages().map(k=>b(t(k),()=>navigate(k),!cid&&(page===k||k==='clients'&&page==='documentStatus')?'active':'')));const search=el('input',{placeholder:t('search'),value:query,style:'max-width:280px',oninput:e=>{query=e.target.value;if(cid){cid=null;page='clients';history.replaceState(null,'',location.pathname)}if(page!=='clients'&&page!=='dashboard'&&page!=='siteLibrary')page='clients';const focused=e.target;render();const next=$('#global-search');next?.focus();next?.setSelectionRange(focused.selectionStart,focused.selectionEnd)}});search.id='global-search';const head=el('header',{},el('span',{class:'brand'},isPanel?'◈ Clientora':'◈ '+browserBrand()),!isPanel?nav:null,sp(),!isPanel?search:null,isPanel&&c?el('button',{type:'button',class:'panel-hide',title:t('hidePanel'),'aria-label':t('hidePanel'),onclick:()=>hideClientPanel(c).catch(err)},globalThis.CLIENTORA_FIREFOX?'‹':'›'):null);let content;if(isPanel&&!c)content=card(t('noContext'),globalThis.CLIENTORA_FIREFOX?null:b(t('hubConnectProfile'),()=>pairCompanionDialog(),'primary'),b(t('clients'),()=>openManagementFromPanel(null)));else if(c)content=detailView(c);else if(page==='documentStatus')content=documentDashboard();else if(page==='clients')content=liteDashboard();else if(page==='tasks')content=liteTaskList(null);else if(page==='siteLibrary')content=siteLibraryView();else if(page==='updates')content=updatesView();else content=liteSettings();if(isPanel&&!c&&globalThis.CLIENTORA_FIREFOX){content=card(small(t('panelOutsideWorkspace')),b(t('hidePanel'),()=>browser.sidebarAction.close()),b(t('clients'),()=>openManagementFromPanel(null)));}if(isPanel&&c){renderPanelShell(globalThis.CLIENTORA_FIREFOX?null:head,content[0],content.slice(1),JSON.stringify([cid,section]));return}app.classList.remove('panel-shell');panelScrollKey=null;app.replaceChildren(...(isPanel&&globalThis.CLIENTORA_FIREFOX?[]:[head]),div('wrap',!isPanel&&!cid&&page!=='settings'&&['missing','permission'].includes(folderState)?storageCard():null,content));if(!isPanel&&c)updateCustomerTitleOffset(head,content.querySelector('.customer-page-header'));revealFocusedTask()}
function clearTaskHighlight(){
 if(!taskFocus)return;
 taskFocus=null;taskFocusPending=false;
 for(const node of app.querySelectorAll('.task-focused-row')){
  node.classList.remove('task-focused-row');
  if(document.activeElement===node)node.blur();
  node.removeAttribute('tabindex');
 }
}
function installTaskHighlightDismiss(){
 if(isPanel)return;
 document.addEventListener('click',clearTaskHighlight,{capture:true});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')clearTaskHighlight()},{capture:true});
}
function revealFocusedTask(){if(!taskFocusPending||isPanel||section!=='tasks'||taskFocus?.cid!==cid)return;const node=app.querySelector('.task-focused-row');if(!node)return;taskFocusPending=false;node.scrollIntoView({block:'center',behavior:'auto'});node.focus({preventScroll:true})}
function installDialogDismiss(){let outsideDown=false;const outside=e=>{if(e.target!==dialog)return false;const r=dialog.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom};const busy=()=>!!dialog.querySelector('form button[type=submit]:disabled');dialog.addEventListener('pointerdown',e=>{outsideDown=outside(e)});dialog.addEventListener('click',e=>{if(outsideDown&&outside(e)&&dialog.open&&!busy())requestDialogDismiss();outsideDown=false});dialog.addEventListener('pointercancel',()=>{outsideDown=false});dialog.addEventListener('cancel',e=>{if(busy()){e.preventDefault();return}if(dialog.querySelector('form')?.clientoraDismiss){e.preventDefault();requestDialogDismiss()}});dialog.addEventListener('close',()=>{outsideDown=false;if(dialog.open)return;dialog.replaceChildren();if(isPanel&&panelRefreshPending&&!credentialDraft){panelRefreshPending=false;render()}})}
let managerEditPollBusy=false;
async function pollManagerEdits(){if(managerEditPollBusy)return;managerEditPollBusy=true;try{await api('profilePoll')}catch(e){console.warn(e)}finally{managerEditPollBusy=false}}
async function init(){installDialogDismiss();installTaskHighlightDismiss();document.title=isPanel?'Clientora':browserBrand();if(globalThis.CLIENTORA_FIREFOX&&!isPanel)document.addEventListener('click',e=>{if(e.isTrusted)browser.sidebarAction.close().catch(()=>{})},{capture:true});const w=await chrome.windows.getCurrent();wid=w.id;cid=isPanel?await api('context',{windowId:wid}):dashboardRoute();if(isPanel)section='credentials';await refresh();if(!isPanel){pollManagerEdits();setInterval(pollManagerEdits,750);setInterval(()=>refreshLocalPanelInventory().catch(console.warn),10000);window.addEventListener('focus',()=>refreshLocalPanelInventory(true).catch(console.warn));}if(isPanel){chrome.tabs.onActivated.addListener(info=>{if(info.windowId===wid){panelBrowserChanged().catch(err)}});chrome.tabs.onUpdated.addListener((id,change,tab)=>{if(tab.windowId===wid&&tab.active&&(change.url||change.status==='complete')){panelBrowserChanged().catch(err)}})}await readStorageStatus();if(!isPanel){try{if(folderState==='ready')await syncClientFolders()}catch(e){console.warn('Clientora folder access:',e.message)}}render();scheduleBackup();chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.data){refresh().catch(err);scheduleBackup()}if(isPanel&&globalThis.CLIENTORA_FIREFOX&&area==='local'&&changes.clientoraFirefoxContainers)panelBrowserChanged().catch(err);});window.addEventListener('hashchange',()=>{if(!isPanel){cid=dashboardRoute();render()}});matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>refresh().catch(err));document.addEventListener('visibilitychange',()=>{if(!document.hidden&&section==='files')render();if(!document.hidden&&!isPanel)refreshLocalPanelInventory(true).catch(console.warn)})}init().catch(err);

function customLabel(x){return t(x.label)}
function fieldTypeChoices(){return ['text','textarea','date','number','email','tel','url'].map(x=>[x,t('type_'+x)])}
function fieldDefinitionForm(title,callback,withValue=false){const type=field('fieldType','text','text',fieldTypeChoices()),value=div('cp-definition-value',field('fieldValue','textarea'));if(withValue)type.querySelector('select').addEventListener('change',e=>{const old=value.querySelector('[name=fieldValue]')?.value||'',kind=e.target.value;value.replaceChildren(field('fieldValue',cpIsType(kind)?kind:'textarea',old))});form(title,[field('fieldName'),type,...(withValue?[value,field('makeDefault','text','no',[['no',t('no')],['yes',t('yes')]])]:[])],v=>callback({label:v.fieldName,type:v.fieldType,value:v.fieldValue},v.makeDefault==='yes'))}
const liteDocumentClosed=new Set();
function liteDocumentsView(c){const details=el('details',{class:'card lite-document-status',id:'lite-document-status',...(!liteDocumentClosed.has(c.id)?{open:''}:{}),ontoggle:e=>{if(!e.currentTarget.isConnected)return;if(e.currentTarget.open)liteDocumentClosed.delete(c.id);else liteDocumentClosed.add(c.id)}},el('summary',{},t('liteDocumentStatus')),documentsView(c,true));return div('lite-documents-layout',details,fileView(c))}
function documentsView(c,embedded=false){
 const statuses=['missing','requested','received','verified'],title=embedded?t('liteDocumentStatus'):customerSectionLabel('documents');
 const add=()=>form(title,[field('title'),field('description','textarea'),field('status','text','missing',statuses)],v=>mutate('add',{cid:c.id,kind:'documents',item:{title:v.title,description:v.description,status:statuses.includes(v.status)?v.status:'missing'}}));
 const items=c.documents.map(x=>{
  const select=documentStatusSelect(c,x);
  const actions=[b(t('edit'),()=>form(title,[field('title','text',x.title),field('description','textarea',x.description||'')],v=>mutate('update',{cid:c.id,kind:'documents',itemId:x.id,item:v}))),b('×',()=>{if(confirm(t('confirm')))return mutate('remove',{cid:c.id,kind:'documents',itemId:x.id})},'danger')];
  return el('div',{class:'document-status-row',id:documentRowId(c,x)},div('document-status-name',el('strong',{},x.title),x.description?small(x.description):null),select,panelMenu(actions));
 });
 return div('card compact-document-status',div('document-status-toolbar',embedded?null:h(title),sp(),b('+ '+t('add'),add,'primary compact')),div('document-status-grid',...items,!items.length?empty():null));
}

const customerFieldDrafts=new Map();
async function changeArchive(c,archive){
 if(archive&&!confirm(t('archiveConfirm')))return;
 await mutate(archive?'archiveClient':'reactivateClient',{cid:c.id});
 toast(t(archive?'archivedMessage':'reactivatedMessage'));
}
async function deleteCustomer(c){
 if(!confirm(c.name+' · #'+String(c.number).padStart(6,'0')+'\n\n'+t('deleteCustomerProfileConfirm')))return;
 try{
  const {root,version}=await FS.connectHelper(true);
  if(Number(version.split('.')[2])<4)throw ffHelperError('isolatedHelperOld',t('deleteCustomerHelperRequired'));
  const handle=await FS.client(c),parts=await root.resolve(handle),marker=await FS.nativeFolderMarker(root);
  if(!parts||parts.length!==2||parts[1]!==c.folder)throw Error(t('nativeWrongFolder'));
  await api('deleteCustomerProfile',{cid:c.id,marker,parts,confirmed:true});
  customerFieldDrafts.delete(c.id);liteBasicDrafts.delete(c.id);
  navigate('clients');await refresh();toast(t('deleteCustomerProfileDone'));
 }catch(e){helperErrorDialog(e,()=>deleteCustomer(c),'deleteCustomerProfile')}
}
function fieldDraft(c){if(!customerFieldDrafts.has(c.id))customerFieldDrafts.set(c.id,new Map());return customerFieldDrafts.get(c.id)}
function fieldOptions(c,x){
 const saved=data.defaultFields.some(y=>y.label.trim().normalize('NFKC').toLowerCase()===x.label.trim().normalize('NFKC').toLowerCase());
 dialog.replaceChildren(h(customLabel(x)),div('field-menu',small(t(saved?'alreadyDefault':'notDefault')),saved?b(t('removeDefault'),async()=>{if(!confirm(t('removeDefaultConfirm')))return;await mutate('fieldDefaultRemove',{label:x.label});dialog.close();toast(t('saved'))}):b(t('saveDefault'),async()=>{await mutate('fieldDefault',{cid:c.id,fieldId:x.id});dialog.close();toast(t('saved'))}),b(t('remove'),async()=>{if(!confirm(t('removeLocalFieldConfirm')))return;await mutate('fieldRemove',{cid:c.id,fieldId:x.id});fieldDraft(c).delete(x.id);dialog.close();render()},'danger'),b(t('cancel'),()=>dialog.close())));
 if(!dialog.open)dialog.showModal();
}
const liteBasicDrafts=new Map();
function customerCopyButton(c,label,getValue){
 const btn=credentialIconButton('copy',label+' · '+t('clipboardCopy'),async()=>{
  if(current()?.id!==c.id||section!=='customerInfo')throw Error('Workspace mismatch');
  if(isPanel&&(await api('context',{windowId:wid})!==c.id||current()?.id!==c.id||section!=='customerInfo'))throw Error('Workspace mismatch');
  const value=String(getValue()??'');if(!value.trim())return;await navigator.clipboard.writeText(value);toast(t('clipboardCopied'))
 });
 btn.disabled=!String(getValue()??'').trim();return btn
}
function liteBasicInfo(c){
 const draft=liteBasicDrafts.get(c.id)||new Map();liteBasicDrafts.set(c.id,draft);
 const defs=[['firstName','firstName','text'],['lastName','lastName','text'],['emails','email','email'],['phones','phone','tel'],['street','street','text'],['postalCode','postalCode','text'],['city','city','text'],['country','country','text'],['tags','tags','text'],['info','custom','textarea']];
 const save=el('button',{type:'submit',class:'primary compact',disabled:!draft.size},t('save')),pending=small(draft.size?t('unsavedFields'):'');
 const original=key=>['emails','phones'].includes(key)?(Array.isArray(c[key])?c[key]:[]):String(c[key]??'');
 const get=key=>draft.has(key)?draft.get(key):original(key);
 const update=(key,value)=>{if(JSON.stringify(value)===JSON.stringify(original(key)))draft.delete(key);else draft.set(key,value);save.disabled=!draft.size;pending.textContent=draft.size?t('unsavedFields'):''};
 const controls=defs.map(([key,label,type])=>{
  if(['emails','phones'].includes(key)){
   const values=[...get(key)];if(!values.length)values.push('');
   const list=div('customer-contact-values');
   const draw=()=>{list.replaceChildren(...values.map((value,i)=>{
    const title=t(label)+(values.length>1?' '+(i+1):''),input=el('input',{type,value,autocomplete:'off','aria-label':title,oninput:e=>{values[i]=e.target.value;update(key,[...values]);copy.disabled=!input.value.trim()}});
    const copy=customerCopyButton(c,title,()=>input.value);
    return div('customer-contact-line',input,copy,values.length>1?el('button',{type:'button',class:'contact-remove',title:t('remove'),'aria-label':t('remove')+' '+title,onclick:()=>{values.splice(i,1);update(key,[...values]);draw()}},'×'):null);
   }),b('+ '+t(label),()=>{values.push('');update(key,[...values]);draw();list.querySelectorAll('input')[values.length-1]?.focus()},'compact contact-add'))};
   draw();return div('customer-info-row customer-contact-group',el('span',{class:'customer-field-label'},t(label)),list)
  }
  const value=String(get(key)??''),attrs={name:key,'aria-label':t(label),autocomplete:'off',oninput:e=>{update(key,e.target.value);copy.disabled=!input.value.trim()}};
  const input=type==='textarea'?el('textarea',attrs,value):el('input',{...attrs,type,value});
  const copy=customerCopyButton(c,t(label),()=>input.value);
  return div('customer-info-row customer-copy-row',el('span',{class:'customer-field-label'},t(label)),input,copy)
 });
 const frm=el('form',{onsubmit:async e=>{e.preventDefault();if(!draft.size)return;const patch=Object.fromEntries(draft);if(!String(get('firstName')).trim()&&!String(get('lastName')).trim()){err(Error('Name required'));return}save.disabled=true;const submitted=[...draft];try{await api('edit',{cid:c.id,patch});for(const [k,v] of submitted)if(draft.get(k)===v)draft.delete(k);await refresh();toast(t('saved'))}catch(e){save.disabled=false;err(e)}}},div('customer-info-list',...controls),row(pending,sp(),save));
 return card(h(t('customerInfo')),frm)
}
function panelCustomFields(c){
 const fields=(c.fields||[]).filter(x=>String(x.value??'').trim()!=='');
 if(!fields.length)return null;
 return card(h(t('customFields')),...fields.map(x=>div('panel-custom-field',div('panel-custom-field-text',small(customLabel(x)),el('span',{},String(x.value))),credentialIconButton('copy',customLabel(x)+' · '+t('clipboardCopy'),async()=>{if(current()?.id!==c.id||section!=='customerInfo'||await api('context',{windowId:wid})!==c.id||current()?.id!==c.id||section!=='customerInfo')throw Error('Workspace mismatch');await navigator.clipboard.writeText(String(x.value));toast(t('clipboardCopied'))}))));
}
function customerInfoView(c){
 if(isPanel)return [liteBasicInfo(c),panelCustomFields(c)];
  const drafts=fieldDraft(c);const save=el('button',{type:'button',class:'primary compact',disabled:!drafts.size,onclick:async()=>{save.disabled=true;const submitted=[...drafts].map(([id,value])=>({id,value}));try{await api('fieldValues',{cid:c.id,values:submitted});for(const x of submitted)if(drafts.get(x.id)===x.value)drafts.delete(x.id);await refresh();toast(t('saved'))}catch(e){save.disabled=false;err(e)}}},t('save'));
 const fields=c.fields.map(x=>{
  const value=drafts.has(x.id)?drafts.get(x.id):(x.value??'');
  const attrs={'aria-label':customLabel(x),placeholder:t('enterFieldValue'),oninput:e=>{const v=e.target.value;if(v===String(x.value??''))drafts.delete(x.id);else drafts.set(x.id,v);save.disabled=!drafts.size;pending.textContent=drafts.size?t('unsavedFields'):''}};
  const control=cpIsType(x.type)?cpPicker(x.type,{...attrs,value}):x.type==='textarea'?el('textarea',attrs,value):el('input',{...attrs,type:x.type,value});
  const more=el('button',{type:'button',class:'field-more',title:t('fieldOptions'),'aria-label':t('fieldOptions')+': '+customLabel(x),onclick:()=>fieldOptions(c,x)},'⋯');
  const copy=customerCopyButton(c,customLabel(x),()=>drafts.has(x.id)?drafts.get(x.id):x.value);control.addEventListener('input',()=>{copy.disabled=!String(drafts.has(x.id)?drafts.get(x.id):x.value??'').trim()});return div('customer-field-row customer-custom-copy-row',el('span',{class:'customer-field-label'},customLabel(x)),control,copy,more);
 });
 const pending=el('span',{class:'muted','aria-live':'polite'},drafts.size?t('unsavedFields'):'');
 return [liteBasicInfo(c),
 card(row(h(t('customFields')),sp(),b('+ '+t('newField'),()=>fieldDefinitionForm(t('newField'),(item,def)=>mutate('fieldAdd',{cid:c.id,item,defaultField:def}),true),'compact'),save),div('customer-field-list',...fields),div('field-save-status',pending))];
}


function nativeDocumentAllowed(name){return /\.(docx|doc|odt|rtf|pdf|xlsx|xls|ods|pptx|ppt|odp|txt|csv|png|jpe?g|gif|webp|bmp|tiff?)$/i.test(name)}
async function openNativeFolder(c,parts){return nativeOpen(c,()=>FS.path(c,parts),'openFolder')}
async function openNativeFile(c,entry){
 if(!nativeDocumentAllowed(entry.name)){toast(t('unsupportedNativeFile'));return}
 return nativeOpen(c,async()=>entry.handle,'openFile',entry)
}
async function nativeOpen(c,getHandle,action,entry,permission){
 try{
  if(permission===false)throw ffHelperError('helperPermission');
  const {root}=await FS.connectHelper(true);
  const handle=await getHandle(),relative=await root.resolve(handle);
  if(!relative||!['Kunden','Musteriler'].includes(relative[0])||relative[1]!==c.folder||action==='openFile'&&relative.length<3)throw Error(t('nativeWrongFolder'));
  const marker=await FS.nativeFolderMarker(root);
  const result=await chrome.runtime.sendNativeMessage('com.clientora.profilemanager',{action,marker,parts:relative});
  if(!result?.ok)throw Error(result?.error||'No response from helper');
  if(dialog.open)dialog.close();
 }catch(e){
  if(e?.name==='AbortError')return;
  helperErrorDialog(e,()=>nativeOpen(c,getHandle,action,entry),'nativeSetup');
 }
}
function folderDisplay(n){return ({'01_Kimlik_Belgeleri':'01_Ausweisdokumente','02_Basvurular':'02_Anträge','03_Gelen_Belgeler':'03_Eingegangene_Dokumente','04_Gonderilen_Belgeler':'04_Gesendete_Dokumente','05_Indirilenler':'05_Downloads','06_Diger':'06_Sonstiges','Musteriler':'Kunden','Yedekler':'Sicherungen','Sablonlar':'Vorlagen'})[n]||n}
function historyText(v){if(typeof v!=='string')return v;if(v.startsWith("Webseiten aus Bibliothek hinzugefügt: "))return "Kunden-Webseiten hinzugefügt: "+v.slice("Webseiten aus Bibliothek hinzugefügt: ".length);for(const [en,de] of [["Client created","Kunde erstellt"],["Client updated","Kundendaten geändert"],["Client archived","Kunde archiviert"],["Client reactivated","Kunde reaktiviert"],["Client fields updated","Kundenfelder aktualisiert"],["Template applied: ","Vorlage angewendet: "],["Download requested #","Download angefordert #"],["DEMO client created","Demokunde erstellt"],["Folder created: ","Ordner erstellt: "],["File added: ","Datei hinzugefügt: "],["File removed: ","Datei entfernt: "]])if(v.startsWith(en))return de+v.slice(en.length);const m=/^(tasks|notes|events|reminders|sites|credentials|documents) (add|update|remove)$/.exec(v);return m?t(m[1])+' – '+t(m[2]==='add'?'add':m[2]==='update'?'edit':'remove'):v.replace(/\s\[(missing|requested|received|verified|active|todo|progress|waiting|done|low|normal|high)\]$/,' ['+t(v.match(/\[([^\]]+)\]$/)?.[1])+']')}

function createDocumentForm(c){
 const dest=path.length?[...path]:['Dokumente'];
 const name=field('documentName'),kind=field('documentType','text','docx',[['docx','Word (.docx)'],['xlsx','Excel (.xlsx)'],['txt',t('plainText')+' (.txt)'],['csv','CSV (.csv)']]);
 const input=name.querySelector('input');input.required=true;input.maxLength=165;
 const frm=el('form',{},kind,name,small(t('saveLocation')+': '+dest.map(folderDisplay).join(' / ')),small(t('newDocumentHint')),row(sp(),el('button',{type:'button',onclick:()=>dialog.close()},t('cancel')),el('button',{type:'submit',value:'create'},t('createDocument')),el('button',{type:'submit',value:'open',class:'primary'},t('createAndOpen'))));
 dialog.replaceChildren(h(t('newDocument')),frm);
 frm.addEventListener('submit',async e=>{
  e.preventDefault();const values=Object.fromEntries(new FormData(frm)),open=e.submitter?.value==='open';
  try{newDocumentName(values.documentName,values.documentType)}catch(err0){err(err0);return}
  const buttons=[...frm.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
  try{
   // Request native permission directly from the submit gesture, before async file operations.
   let granted=false;if(open)try{granted=await chrome.permissions.request({permissions:['nativeMessaging']})}catch{}
   const entry=await FS.createDocument(c,dest,values.documentName,values.documentType);
   try{await api('history',{cid:c.id,text:'Datei hinzugefügt: '+entry.name})}catch(e){console.warn(e)}
   if(dialog.open&&dialog.querySelector('form')===frm)dialog.close();
   if(current()?.id===c.id&&section==='files'){path=dest;render()}
   toast(t('saved')+': '+entry.name);
   if(open)await nativeOpen(c,async()=>entry.handle,'openFile',entry,granted);
  }catch(e){err(e);buttons.forEach(b=>b.disabled=false)}
 });
 if(!dialog.open)dialog.showModal();input.focus();
}

async function saveCurrentSite(c){
 if(!isPanel||await api('context',{windowId:wid})!==c.id)throw Error('Workspace mismatch');
 const [tab]=await chrome.tabs.query({active:true,windowId:wid});if(globalThis.CLIENTORA_FIREFOX&&await api('context',{windowId:wid,tabId:tab?.id})!==c.id)throw Error('Workspace mismatch');if(!tab?.url||!/^https?:\/\//i.test(tab.url)){toast(t('siteNotSupported'));return}
 const u=new URL(tab.url);u.username='';u.password='';u.search='';u.hash='';
 form(t('saveCurrentSite'),[field('title','text',shortCredentialTitle({origin:u.origin,title:tab.title})),field('origin','url',u.href),siteStartupField(),small(t('saveSitePrivacy')),small(t('libraryAutoHint'))],async v=>{
 const result=await api('workspaceSaveSite',{windowId:wid,cid:c.id,title:v.title,url:v.origin,openOnStartup:v.openOnStartup==='yes'});section='sites';await refresh();toast(t(result.duplicate?'siteAlreadySaved':'saved')+(result.libraryAdded?' · '+t('libraryAutoSaved'):''));
 });
}
async function hideClientPanel(){await browser.sidebarAction.close()}

function siteGroupForm(group){
 form(t(group?'edit':'libraryNewGroup'),[field('name','text',group?.name||'')],v=>mutate(group?'siteGroupRename':'siteGroupCreate',{gid:group?.id,name:v.name}));
}
function siteLibraryItemForm(group,item){
 form(t(item?'edit':'libraryNewSite'),[field('title','text',item?.title||''),field('origin','url',item?.url||''),small(t('libraryPrivacy'))],async v=>{
 const result=await mutate(item?'siteLibraryEdit':'siteLibraryAdd',{gid:group.id,siteId:item?.id,item:{title:v.title,url:v.origin}});
 toast(t(result.duplicate?'siteAlreadySaved':'saved'));
 });
}
function siteLibrarySaveForm(item){
 const groups=data.siteGroups||[];
 if(!groups.length){toast(t('libraryCreateFirst'));return}
 form(t('librarySave'),[field('libraryGroup','text',groups[0].id,groups.map(g=>[g.id,g.name])),field('title','text',item.title),field('origin','url',item.url),small(t('libraryPrivacy'))],async v=>{
 const result=await mutate('siteLibraryAdd',{gid:v.libraryGroup,item:{title:v.title,url:v.origin}});toast(t(result.duplicate?'siteAlreadySaved':'saved'));
 });
}
const libraryGroupExpansion=new Map();
function siteLibraryView(){
 const term=query.trim().toLowerCase(),groups=data.siteGroups||[];
 const visibleGroups=groups.filter(g=>!term||g.name.toLowerCase().includes(term)||g.sites.some(x=>(x.title+' '+x.url).toLowerCase().includes(term)));
 return [row(h(t('siteLibrary'),'h1'),sp(),b('+ '+t('libraryNewGroup'),()=>siteGroupForm(),'primary')),
 ...visibleGroups.map((g,index)=>{
 const visible=!term||g.name.toLowerCase().includes(term)?g.sites:g.sites.filter(x=>(x.title+' '+x.url).toLowerCase().includes(term));
 const groupActions=[b(t('edit'),()=>siteGroupForm(g)),b('×',()=>{if(confirm(t('libraryDeleteGroupConfirm')))return mutate('siteGroupDelete',{gid:g.id})},'danger')];
 const expanded=!!term||(libraryGroupExpansion.has(g.id)?libraryGroupExpansion.get(g.id):index===0);
 const content=div('library-group-content',div('library-group-toolbar',b('+ '+t('libraryNewSite'),()=>siteLibraryItemForm(g),'compact'),g.sites.length?b(t('libraryChoose'),()=>siteLibraryAssignForm(null,g.id),'compact'):null,sp(),g.sites.length?b(t('libraryAssignGroup'),()=>siteLibraryAssignForm(null,g.id,null,true),'primary compact'):null),
 ...visible.map(x=>{
 const open=()=>chrome.tabs.create({url:x.url});
 const actions=[b(t('open'),open),b(t('libraryAssign'),()=>siteLibraryAssignForm(null,g.id,x.id)),b(t('edit'),()=>siteLibraryItemForm(g,x)),b('×',()=>{if(confirm(t('libraryDeleteSiteConfirm')))return mutate('siteLibraryRemove',{gid:g.id,siteId:x.id})},'danger')];
 return div('library-site-row',div('credential-site-mark',credentialIcon('globe')),div('library-site-name',el('button',{type:'button',class:'compact-site-link',title:x.title,onclick:()=>open().catch(err)},x.title),el('small',{title:x.url},String(x.url||'').replace(/^https?:\/\/(?:www\.)?/i,'').replace(/\/$/,''))),el('button',{type:'button',class:'library-assign-icon',title:t('libraryAssign'),'aria-label':t('libraryAssign')+': '+x.title,onclick:()=>siteLibraryAssignForm(null,g.id,x.id)},settingsListIcon('assign')),panelMenu(actions));
 }),!visible.length?empty():null);
 content.hidden=!expanded;
 const toggle=el('button',{type:'button',class:'library-group-toggle','aria-expanded':String(expanded),onclick:()=>{const open=content.hidden;content.hidden=!open;toggle.setAttribute('aria-expanded',String(open));if(!term)libraryGroupExpansion.set(g.id,open)}},el('span',{class:'library-group-chevron','aria-hidden':'true'},'›'),documentIcon('folder'),el('strong',{},g.name),small(String(g.sites.length)));
 return div('card compact-library-group',div('library-group-heading',toggle,panelMenu(groupActions)),content);
 }),!visibleGroups.length?empty():null];
}
// A dialog-local draft retains selections independently for every website group.
function websiteAssignmentDraft(groups,initialGid,siteId,all){
 const selected=new Map(groups.map(g=>[g.id,new Set(g.id===initialGid?g.sites.filter(x=>all||x.id===siteId).map(x=>x.id):[])]));
 return {
  has:(gid,id)=>selected.get(gid)?.has(id)===true,
  set(gid,id,checked){const ids=selected.get(gid);if(!ids)return;if(checked)ids.add(id);else ids.delete(id)},
  setGroup(gid,checked){const g=groups.find(g=>g.id===gid);if(g)selected.set(gid,new Set(checked?g.sites.map(x=>x.id):[]))},
  assignments:()=>groups.map(g=>({gid:g.id,siteIds:[...selected.get(g.id)]})).filter(g=>g.siteIds.length),
  count:()=>[...selected.values()].reduce((sum,ids)=>sum+ids.size,0)
 }
}
function siteLibraryAssignForm(c=null,gid=null,siteId=null,all=false){
 const groups=(data.siteGroups||[]).filter(g=>g.sites.length),clients=active();
 if(!groups.length){toast(t('libraryNoSites'));return}
 if(!c&&!clients.length){toast(t('libraryNoClients'));return}
 const first=groups.some(g=>g.id===gid)?gid:groups[0].id;
 const draft=websiteAssignmentDraft(groups,first,siteId,all);
 const gf=field('libraryGroup','text',first,groups.map(g=>[g.id,g.name+' ('+g.sites.length+')']));
 const select=gf.querySelector('select'),list=div('library-selection'),count=small('');
 const updateCount=()=>{count.textContent=t('librarySelectedTotal')+': '+draft.count()};
 const update=()=>{
  const group=groups.find(g=>g.id===select.value);
  list.replaceChildren(...group.sites.map(site=>{
   const control=el('input',{type:'checkbox',checked:draft.has(group.id,site.id),'aria-label':site.title,onchange:e=>{draft.set(group.id,site.id,e.target.checked);updateCount()}});
   return row(control,div('spacer',el('strong',{},site.title),div('muted',site.url)));
  }));
  updateCount();
 };
 select.addEventListener('change',update);update();
 const cf=c?null:field('clients','text',clients[0].id,clients.map(x=>[x.id,x.name]));
 const prompt=div('library-unsaved-prompt');prompt.hidden=true;
 const setAll=checked=>{draft.setGroup(select.value,checked);update()};
 form(t('libraryAssignGroup'),[c?small(c.name):cf,gf,row(b(t('librarySelectAll'),()=>setAll(true)),b(t('librarySelectNone'),()=>setAll(false))),list,count,prompt],async v=>{
  const assignments=draft.assignments();
  if(!assignments.length)return;
  const result=await mutate('siteLibraryAssign',{cid:c?.id||v.clients,assignments});
  toast(t('libraryAdded')+': '+result.added+' · '+t('librarySkipped')+': '+result.skipped);
 });
 const assignmentForm=dialog.querySelector('form');
 const hidePrompt=()=>{prompt.hidden=true;prompt.replaceChildren()};
 assignmentForm.clientoraDismiss=()=>{
  if(!draft.count()){dialog.close();return}
  if(!prompt.hidden)return;
  prompt.hidden=false;
  prompt.replaceChildren(el('strong',{},t('libraryUnsavedQuestion')),row(
   b(t('save'),()=>{hidePrompt();assignmentForm.requestSubmit()},'primary'),
   b(t('libraryDiscard'),()=>dialog.close(),'danger'),
   b(t('cancel'),hidePrompt)));
 };
}

/* Compact panel: keep text independent from action buttons. */
function panelMenu(actions,label=t('fieldOptions')){
 const trigger=el('button',{type:'button',class:'panel-more','aria-label':label,title:label,onclick:()=>{
  const menu=div('field-menu',...actions.map(action=>{const label=action.textContent;return b(label==='×'?t('remove'):label,()=>{dialog.close();action.click()},action.classList.contains('danger')?'danger':'')}));
  dialog.replaceChildren(h(label),menu,b(t('cancel'),()=>dialog.close()));if(!dialog.open)dialog.showModal()
 }},'⋯');return trigger;
}
async function openManagementFromPanel(c){if(globalThis.CLIENTORA_FIREFOX){try{await browser.sidebarAction.close()}catch(e){console.warn('Clientora sidebar:',e.message)}}return chrome.tabs.create({url:chrome.runtime.getURL('index.html')+(c?'#'+c.id:'')})}
function panelDetail(c){
 const tabs=liteSections();
 const select=el('select',{class:'panel-section-select',id:'panel-section-select','aria-label':t('section'),onchange:e=>{section=e.target.value;if(section==='files')path=['Dokumente'];filter='all';render()}},...tabs.map(k=>el('option',{value:k},customerSectionLabel(k))));
 select.value=section;

 return [div('panel-client-heading',el('h1',{class:'client-color-title panel-customer-name',style:'--client-color:'+clientColorHex(c)},el('button',{type:'button',title:t('open')+' · '+t('customerInfo'),'aria-label':t('open')+' · '+c.name,onclick:()=>openManagementFromPanel(c).catch(err)},c.name)),!c.archived?b('+ '+t('saveCurrentSite'),()=>saveCurrentSite(c),'primary panel-save-site'):null,div('panel-section-picker',el('label',{class:'panel-section-label',for:'panel-section-select'},t('section')),select),customerHeaderMetrics(c,true)),
 c.archived?div('archive-notice',t('archiveNotice')):null,
 liteCustomerContent(c)];
}
async function currentWorkspaceTab(c){
 if(!isPanel||c.archived||await api('context',{windowId:wid})!==c.id)throw Error('Workspace mismatch');
 const [tab]=await chrome.tabs.query({windowId:wid,active:true});
 if(!tab?.url||!/^https:\/\//i.test(tab.url))throw Error(t('formHttps'));if(globalThis.CLIENTORA_FIREFOX&&await api('context',{windowId:wid,tabId:tab.id})!==c.id)throw Error('Workspace mismatch');
 return {id:tab.id,origin:new URL(tab.url).origin,title:typeof tab.title==='string'?tab.title.trim().slice(0,250):''};
}
function requiredPermissionsCard(){return small(t('profileNativePasswordsHint'))}
async function openIsolatedWorkspace(c,item=null){
 if(c.archived){toast(t('archiveNotice'));return}
 try{
  // Never open customer websites in the dashboard's Firefox profile.
  const {root,version}=await FS.connectHelper(true);
  folderState='ready';
  const handle=await FS.client(c),parts=await root.resolve(handle);
  if(!parts||parts.length!==2||!['Kunden','Musteriler'].includes(parts[0])||parts[1]!==c.folder)throw Error(t('nativeWrongFolder'));
  const marker=await FS.nativeFolderMarker(root),urls=(item?[item]:(c.sites||[]).filter(x=>x.openOnStartup!==false)).map(x=>x.url);
  const message={action:'openProfile',marker,parts,clientId:c.id,urls,openSite:!!item};
  const existing=(await chrome.storage.local.get('clientoraHubBindings')).clientoraHubBindings||{};
  let binding=existing[c.id];
  if(!binding?.token&&Number(version.split('.')[2])>=1){
   const r=await hubNative({action:'hubPairCode',clientId:c.id,marker,parts});
   binding={marker,parts,token:r.token};
   await chrome.storage.local.set({clientoraHubBindings:{...existing,[c.id]:binding}});
  }
  if(binding?.token){
   if(binding.marker!==marker||JSON.stringify(binding.parts)!==JSON.stringify(parts))throw Error(t('nativeWrongFolder'));
   await api('hubPublishView',{cid:c.id,marker,parts});
   if(Number(version.split('.')[2])>=1)message.token=binding.token;
  }
  if(new TextEncoder().encode(JSON.stringify(message)).length>65536)throw Error(t('isolatedTooManySites'));
  const result=await api('openCustomerProfile',{cid:c.id,message});
  toast(t(result.connected?'hubFocusRequested':'isolatedLaunched'));
 }catch(e){
  helperErrorDialog(e,()=>openIsolatedWorkspace(c,item));
 }
}
async function hubNative(message){
 const result=await chrome.runtime.sendNativeMessage('com.clientora.profilemanager',message);
 if(!result?.ok)throw Error(result?.error||t('isolatedHelperOld'));return result;
}
async function issueHubCode(c){
 if(c.archived)return;
 const {root}=await FS.connectHelper(true),handle=await FS.client(c),parts=await root.resolve(handle),marker=await FS.nativeFolderMarker(root);
 if(!parts||parts.length!==2||parts[1]!==c.folder)throw Error(t('nativeWrongFolder'));
 // Ask the worker to publish from its authoritative state, not a stale UI copy.
 const binding={marker,parts};
 const existing=(await chrome.storage.local.get('clientoraHubBindings')).clientoraHubBindings||{};
 if(existing[c.id]&&!confirm(t('hubRotateConfirm')))return;
 const r=await hubNative({action:'hubPairCode',clientId:c.id,marker,parts});
 await chrome.storage.local.set({clientoraHubBindings:{...existing,[c.id]:{...binding,token:r.token}}});
 await api('hubPublishView',{cid:c.id,marker,parts});
 const value=el('input',{type:'text',readonly:'readonly',value:r.token});
 dialog.replaceChildren(h(t('hubPairCode')),small(c.name),small(t('hubCodeHint')),value,row(b(t('clipboardCopy'),async()=>{await navigator.clipboard.writeText(r.token);toast(t('clipboardCopied'))}),b(t('cancel'),()=>dialog.close())));
 if(!dialog.open)dialog.showModal();
}
let panelContextGeneration=0,panelRefreshPending=false;
async function panelBrowserChanged(){
 const g=++panelContextGeneration;
 let next;
 try{next=await api('context',{windowId:wid})}catch(e){
  if(g!==panelContextGeneration)return;
  // Fail closed when the customer context cannot be verified.
  next=null;console.warn('Clientora panel context:',e.message);
 }
 if(g!==panelContextGeneration)return;
 if(next!==cid){
  cid=next;section='credentials';filter='all';path=[];credentialDraft=null;panelRefreshPending=false;
  if(dialog.open){dialog.close();dialog.replaceChildren()}
  render();return;
 }
 // Page navigation is not a change of customer. Keep the DOM and draft intact.
 // Only the two tab-dependent views need fresh target information.
 if(!cid||!['credentials'].includes(section))return;
 if(dialog.open||credentialDraft){panelRefreshPending=true;return}
 panelRefreshPending=false;render();
}
