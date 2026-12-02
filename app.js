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
const $=s=>document.querySelector(s), app=$('#app'), dialog=$('#dialog'), isPanel=location.pathname.endsWith('panel.html');if(isPanel)document.body.classList.add('panel');let googleStatus={configured:false,connected:false,links:[]},googleRemote=null;let folderState='loading', backupStatus={enabled:false,last:0,error:''},customerReportStatus={last:0,error:'',clients:{}}, backupTimer;let data, cid=null, page='dashboard', section='general', query='', filter='all', path=[], calendarDate=new Date(), calendarMode='month', wid, fileGeneration=0;
const el=(tag,props={},...children)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k==='class')n.className=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else if(k==='checked'||k==='disabled'||k==='value')n[k]=v;else n.setAttribute(k,v)}for(const x of children.flat(Infinity)){if(x!==null&&x!==undefined)n.append(x instanceof Node?x:document.createTextNode(String(x)))}return n};
const div=(cls,...x)=>el('div',{class:cls},...x), row=(...x)=>div('row',...x), card=(...x)=>div('card',...x), sp=()=>div('spacer'), small=x=>el('small',{},x), h=(x,tag='h2')=>el(tag,{},x), b=(label,fn,cls='')=>el('button',{type:'button',class:cls,onclick:()=>{try{Promise.resolve(fn()).catch(err)}catch(e){err(e)}}},label), pill=x=>el('span',{class:'pill'},t(x)), empty=()=>small(t('empty'));
let toastTimer;function toast(s){const n=$('#toast');n.textContent=localError(s);n.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.style.display='none',4500)}function err(e){console.error(e);if(e?.name!=='AbortError')toast(/^(google|siteGroup|siteLibrary|vaultChanged|credentialEditConflict|templateSelectRequired|reminderPermissionDenied|isolatedHelperRequired|notificationSyncFailed|notificationEnableFailed|notificationScheduleTooLarge|notificationHelperUnavailable)/.test(e.message||'')?t(e.message):localError(e.message||String(e)))}
async function api(type,extra={}){const r=await chrome.runtime.sendMessage({type,...extra});if(!r?.ok)throw Error(r?.error||'Extension service unavailable');return r.value}async function mutate(type,extra){const r=await api(type,extra);await refresh();return r}const current=()=>data?.clients.find(c=>c.id===cid);const active=()=>data.clients.filter(c=>!c.archived);const openItems=(c,k)=>c[k].filter(x=>k==='tasks'?x.status!=='done':!x.done);const stamp=x=>x?clockFormat(x,lang,{year:'numeric',month:'numeric',day:'numeric'}):'—';
let taskFocus=null,taskFocusPending=false;const completedTaskGroups=new Set();
function taskRouteHash(cid,taskId){return '#task:'+encodeURIComponent(cid)+':'+encodeURIComponent(taskId)}
function parseTaskRoute(hash){const m=/^task:([^:]+):([^:]+)$/.exec(hash.replace(/^#/,''));if(!m)return null;try{return {cid:decodeURIComponent(m[1]),taskId:decodeURIComponent(m[2])}}catch{return null}}
function openCustomerTask(c,x){return chrome.tabs.create({url:chrome.runtime.getURL('index.html')+taskRouteHash(c.id,x.id)})}
function dashboardRoute(){taskFocus=parseTaskRoute(location.hash);taskFocusPending=!!taskFocus;if(taskFocus){section='tasks';filter='all';path=[];return taskFocus.cid}const hash=decodeURIComponent(location.hash.slice(1));section=hash.startsWith('reminder:')?'reminders':'general';return (section==='reminders'?hash.slice(9):hash)||null}
function navigate(p){taskFocus=null;taskFocusPending=false;page=p;cid=null;section='general';query='';filter='all';if(!isPanel)history.replaceState(null,'',location.pathname);render()}function detail(id,newTab=false){if(newTab){chrome.tabs.create({url:chrome.runtime.getURL('index.html')+'#'+id});return}taskFocus=null;taskFocusPending=false;cid=id;section=liteMode()?'customerInfo':'general';path=[];filter='all';if(!isPanel)history.replaceState(null,'','#'+id);render()}
let refreshGeneration=0;
async function refresh(){const generation=++refreshGeneration,next=await api('get');if(!next.vault)next.vault=await api('vaultLocal');if(generation!==refreshGeneration)return;await Vault.sync(next.vault);if(generation!==refreshGeneration)return;data=next;try{googleStatus=await api('googleStatus')}catch{googleStatus={configured:false,connected:false,links:[]}}setLang(data.settings.lang);setClientClock(data.settings.clockMode);document.documentElement.dataset.theme=data.settings.theme==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):data.settings.theme;render()}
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
function form(title,fields,submit,button='save'){dialog.replaceChildren(h(title),el('form',{},fields,row(sp(),b(t('cancel'),()=>dialog.close()),el('button',{class:'primary',type:'submit'},t(button)))));const f=dialog.querySelector('form');f.querySelectorAll('button').forEach(x=>{if(x.className!=='primary')x.type='button'});f.addEventListener('submit',async e=>{e.preventDefault();const values=Object.fromEntries(new FormData(f));const btn=f.querySelector('[type=submit]');btn.disabled=true;try{await submit(values);dialog.close()}catch(e){err(e);btn.disabled=false}});if(!dialog.open)dialog.showModal()}
function datetime(n){return n?clockInputString(n):''}
function contactFormFields(key,type,values=[]){
 const rows=div('contact-form-rows');let serial=0;
 const add=(value='')=>{const input=el('input',{type,name:key+'_'+serial++,'aria-label':t(key),autocomplete:'off',value});const line=div('contact-form-line',input,b('×',()=>{line.remove();if(!rows.children.length)add()},'danger compact'));rows.append(line);return input};
 for(const value of values.length?values:[''])add(value);
 return div('contact-form-group',small(t(key)),rows,b('+ '+t(key),()=>add().focus(),'compact'))
}
function readContactForm(v){const out={...v,emails:[],phones:[]};for(const [k,value] of Object.entries(v)){if(k.startsWith('email_')){out.emails.push(value);delete out[k]}else if(k.startsWith('phone_')){out.phones.push(value);delete out[k]}}return out}
async function createClient(){const picker=liteMode()?null:templateMultiPicker(data.templates);form(t('newClient'),[field('firstName'),field('lastName'),contactFormFields('email','email'),contactFormFields('phone','tel'),field('street'),field('postalCode'),field('city'),field('country'),...(picker?[picker.node,field('templateStartDate','date',localDateInput())]:[])],async v=>{const patch=readContactForm(v),name=[v.firstName.trim(),v.lastName.trim()].filter(Boolean).join(' ');if(!name)throw Error('Name required');if(data.clients.some(c=>c.name.toLowerCase()===name.toLowerCase())&&!confirm(t('duplicate')))return;const c=await mutate('create',{...patch,name,tids:picker?.ids()||[],baseDate:v.templateStartDate});try{if(await FS.get())await FS.client(c)}catch(e){toast(e.message)}detail(c.id)})}
const CLIENT_COLORS=Object.freeze({"blue":"#37adff","orange":"#ff9f00","turquoise":"#00c79a","purple":"#af51f5","green":"#51cd00","red":"#ff613d","pink":"#ff4bda","yellow":"#ffcb00"});
function clientColorHex(c){return Object.hasOwn(CLIENT_COLORS,c.containerColor)?CLIENT_COLORS[c.containerColor]:/^#[0-9a-f]{6}$/i.test(c.color||'')?c.color:CLIENT_COLORS.blue}
function clientColorTitle(c,tag='h1'){return el(tag,{class:'client-color-title',style:'--client-color:'+clientColorHex(c)},c.name)}
function clientColorField(c){
 const selected=Object.hasOwn(CLIENT_COLORS,c.containerColor)?c.containerColor:'blue',swatch=el('span',{class:'client-color-swatch',style:'background:'+CLIENT_COLORS[selected],'aria-hidden':'true'});
 const select=el('select',{name:'containerColor','aria-label':t('color'),onchange:e=>{swatch.style.background=CLIENT_COLORS[e.target.value]}},...Object.keys(CLIENT_COLORS).map(k=>el('option',{value:k},t('clientColor_'+k))));select.value=selected;
 return el('label',{},t('color'),div('client-color-select',swatch,select))
}
function editClient(c){form(t('edit'),[field('firstName','text',c.firstName),field('lastName','text',c.lastName),contactFormFields('email','email',c.emails||[]),contactFormFields('phone','tel',c.phones||[]),field('street','text',c.street||''),field('postalCode','text',c.postalCode||''),field('city','text',c.city||''),field('country','text',c.country||''),field('status','text',c.status,['active','progress','waiting','missing','done']),field('tags','text',c.tags),field('custom','textarea',c.info),clientColorField(c)],v=>mutate('edit',{cid:c.id,patch:{...readContactForm(v),info:v.custom}}))}
function browserBrand(){return globalThis.CLIENTORA_FIREFOX?'Clientora Firefox':'Clientora Chrome'}
async function ffLaunch(c,itemId=null){
 // Do not open the sidebar in the dashboard window before launching.
 // Firefox requires a user gesture for sidebar operations; the worker may
 // create/focus a different window, so only try opening for a new workspace.
 if(c.archived)throw Error('Client archived');
 const bindings=(await browser.storage.local.get('clientoraFirefoxContainers')).clientoraFirefoxContainers||{};
 const existing=bindings[c.id]?await browser.tabs.query({cookieStoreId:bindings[c.id]}):[];
 const target=await api(itemId===null?'open':'openSavedSite',{cid:c.id,...(itemId===null?{}:{itemId})});
 if(!isPanel&&!existing.length){try{const win=await browser.windows.getLastFocused();if(win.id===target)await browser.sidebarAction.open()}catch(e){console.warn('Clientora sidebar: user gesture required',e.message)}}
 return target;
}
async function workspace(c){if(globalThis.CLIENTORA_FIREFOX)return ffLaunch(c);return openIsolatedWorkspace(c)}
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
  const open=()=>isPanel?openPanelSite(c,x):globalThis.CLIENTORA_FIREFOX?ffLaunch(c,x.id):openIsolatedWorkspace(c,x);
  const actions=[b(t('librarySave'),()=>siteLibrarySaveForm(x)),b(t('open'),open),...(!liteMode()?[b(t('addToTemplate'),()=>templatePicker('sites',x))]:[]),b(t('edit'),()=>taskForm(c,'sites',x)),...(!c.archived?[...(index>0?[b(t('siteMoveUp'),()=>saveSiteOrder(c,x.id,{direction:-1}))]:[]),...(index<items.length-1?[b(t('siteMoveDown'),()=>saveSiteOrder(c,x.id,{direction:1}))]:[])]:[]),b('×',()=>{if(confirm(t('confirm')))return mutate('remove',{cid:c.id,kind:'sites',itemId:x.id})},'danger')];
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
 return card(row(h(t('sites')),sp(),sectionTemplateButton(c,'sites'),!c.archived?b(t('libraryChoose'),()=>siteLibraryAssignForm(c)):null,b('+ '+t('add'),()=>taskForm(c,'sites'),'primary')),list,!items.length?empty():null);
}
async function openPanelSite(c,x){if(c.archived)throw Error('Workspace mismatch');return api('panelOpenSite',{cid:c.id,windowId:wid,itemId:x.id})}
function liteTaskForm(c,item){const x=item||{},customers=active();if(!c&&!customers.length){toast(t('liteNoCustomers'));return}form(t('tasks'),[...(!c?[field('clients','text',customers[0].id,customers.map(y=>[y.id,y.name]))]:[]),field('title','text',x.title||''),field('description','textarea',x.description||''),field('due','datetime-local',datetime(x.due))],v=>{if(!v.title.trim())throw Error('Title required');const value={title:v.title.trim(),description:v.description||'',due:v.due?clockInput(v.due,x.due):null,status:x.status||'todo',priority:x.priority||'normal',completed:x.completed||null};return mutate(item?'update':'add',{cid:c?.id||v.clients,kind:'tasks',item:value,itemId:x.id})})}
function taskForm(c,k,item){if(liteMode()&&k==='tasks')return liteTaskForm(c,item);const x=item||{}, fields=[field('title','text',x.title||'')];if(k==='tasks'){fields.push(field('description','textarea',x.description||''),field('due','datetime-local',datetime(x.due)),field('priority','text',x.priority||'normal',['low','normal','high']),field('status','text',x.status||'todo',['todo','progress','waiting','done']))}if(k==='notes')fields.push(field('description','textarea',x.description||''));if(k==='events'||k==='reminders'){fields.push(field('date','datetime-local',datetime(x.due||Date.now())),field('description','textarea',x.description||''));if(k==='reminders')fields.push(field('before','number',x.before||0),field('repeat','text',x.repeat||'none',['none','daily','weekly','monthly','yearly']))}if(k==='sites')fields.push(field('origin','url',x.url||''),siteStartupField(x.openOnStartup));form(t(k),fields,async v=>{if(!v.title.trim())throw Error('Title required');let a={title:v.title.trim(),description:v.description||''};if(k==='tasks')Object.assign(a,{due:v.due?clockInput(v.due,x.due):null,priority:v.priority,status:v.status,completed:v.status==='done'?Date.now():null});if(k==='events'||k==='reminders'){if(!v.date)throw Error('Date required');a.due=clockInput(v.date,x.due);if(k==='reminders')Object.assign(a,{before:Math.max(0,Number(v.before)||0),repeat:v.repeat,done:false,fired:false})}if(k==='sites')Object.assign(a,{url:v.origin,openOnStartup:v.openOnStartup==='yes'});await mutate(item?'update':'add',{cid:c.id,kind:k,item:a,itemId:x.id})})}
function collection(c,k){if(k==='sites')return compactSitesView(c);if(k==='tasks'&&liteMode())return liteTaskList(c);let items=c[k];if(k==='tasks'&&filter!=='all')items=items.filter(x=>filter==='overdue'?x.status!=='done'&&x.due&&x.due<Date.now():(liteMode()&&filter==='todo'?x.status!=='done':x.status===filter));return card(row(h(t(k)),sp(),section===k?sectionTemplateButton(c,k):null,k==='sites'&&!c.archived?b(t('libraryChoose'),()=>siteLibraryAssignForm(c)):null,b('+ '+t('add'),()=>taskForm(c,k),'primary')),k==='tasks'?filterBar(liteMode()?['all','todo','done','overdue']:['all','todo','progress','waiting','done','overdue']):null,...items.map(x=>itemRow(c,k,x)),!items.length?empty():null)}
function groupLiteTasks(items){
 const date=x=>Number.isFinite(x.due)&&x.due>0?x.due:Infinity;
 return {open:items.filter(({x})=>x.status!=='done').sort((a,b)=>date(a.x)-date(b.x)||(b.x.created||0)-(a.x.created||0)),completed:items.filter(({x})=>x.status==='done').sort((a,b)=>(b.x.completed||b.x.created||0)-(a.x.completed||a.x.created||0))};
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
function itemRow(c,k,x,global=false){const done=k==='tasks'?x.status==='done':x.done;let overdue=x.due&&x.due<Date.now()&&!done;const main=div('spacer',global&&k==='tasks'?el('button',{type:'button',class:'task-title-link '+(done?'done':overdue?'overdue':''),title:t('open')+' · '+c.name,onclick:()=>openCustomerTask(c,x).catch(err)},x.title):k==='sites'&&isPanel&&!c.archived?b(x.title,()=>openPanelSite(c,x),'panel-site-link'):el('strong',{class:done?'done':overdue?'overdue':''},x.title),global?div('muted',b(c.name,()=>k==='tasks'?openCustomerTask(c,x):detail(c.id))):null,x.description?div('muted',x.description):null,x.due?(k==='tasks'&&liteMode()?div('lite-task-date',small(fmt(x.due)),overdue?el('span',{class:'overdue lite-task-overdue'},t('overdue')):null):small(fmt(x.due))):k==='notes'?small(fmt(x.created)):null,k==='tasks'&&!liteMode()?div('',pill(x.status),' ',pill(x.priority||'normal')):null,k==='sites'?small(x.url):null,k==='reminders'?small(t(x.repeat||'none')+' · '+(x.fired?'🔔':'')):null);const actions=[];if(k==='tasks')actions.push(el('input',{type:'checkbox',checked:done,'aria-label':t('done'),onchange:e=>mutate('update',{cid:c.id,kind:k,itemId:x.id,item:{status:e.target.checked?'done':'todo',completed:e.target.checked?Date.now():null}}).catch(err)}));if(k==='reminders'&&!done)actions.push(b(t('complete'),()=>mutate('completeReminder',{cid:c.id,itemId:x.id})),b(t('snooze'),()=>mutate('snooze',{cid:c.id,itemId:x.id,minutes:60})));if(k==='sites')actions.push(b(t('librarySave'),()=>siteLibrarySaveForm(x)));if(k==='sites')actions.push(b(t('open'),()=>isPanel?openPanelSite(c,x):globalThis.CLIENTORA_FIREFOX?ffLaunch(c,x.id):openIsolatedWorkspace(c,x)));if(!liteMode()&&['tasks','sites','notes','events','reminders'].includes(k))actions.push(b(t('addToTemplate'),()=>templatePicker(k,x)));if(k==='events'&&!c.demo&&!c.archived&&googleStatus.connected){const linked=googleStatus.links.includes(c.id+':'+x.id);actions.push(b(t(linked?'googleSyncEvent':'googleExportEvent'),async()=>{if(!linked&&!confirm(t('googleExportConfirm')))return;await mutate('googleSyncOne',{cid:c.id,itemId:x.id});toast(t('googleSynced'))}));if(linked)actions.push(b(t('googleUnlink'),async()=>{if(confirm(t('googleUnlinkConfirm')))await mutate('googleUnlink',{cid:c.id,itemId:x.id})}))}if(!liteMode()&&(k==='tasks'||k==='events'))actions.push(b('🔔',()=>{form(t('reminders'),[field('title','text',x.title),field('date','datetime-local',datetime(x.due||Date.now())),field('before','number',0),field('repeat','text','none',['none','daily','weekly','monthly','yearly'])],v=>mutate('add',{cid:c.id,kind:'reminders',item:{title:v.title,due:clockInput(v.date,x.due),before:Number(v.before)||0,repeat:v.repeat,linked:x.id,linkedKind:k,done:false,fired:false}}))}));const check=k==='tasks'?actions.shift():null,edit=b(t('edit'),()=>taskForm(c,k,x)),remove=b('×',()=>{if(confirm(t('confirm')))return mutate('remove',{cid:c.id,kind:k,itemId:x.id})},'danger');if(k==='tasks'&&liteMode()){const node=div('lite-task-row',check,main,panelMenu([...actions,edit,b(t('remove'),()=>{if(confirm(t('confirm')))return mutate('remove',{cid:c.id,kind:k,itemId:x.id})},'danger')]));if(!global&&taskFocus?.cid===c.id&&taskFocus.taskId===x.id){node.classList.add('task-focused-row');node.tabIndex=-1}return node}if(isPanel){return div('row panel-item',div('panel-item-head',check,main,panelMenu([...actions,edit,remove])))}const node=row(check,main,...actions,edit,remove);if(!global&&k==='tasks'&&taskFocus?.cid===c.id&&taskFocus.taskId===x.id){node.classList.add('task-focused-row');node.tabIndex=-1}return node}
function filterBar(options){const s=el('select',{'aria-label':t('filter'),onchange:e=>{filter=e.target.value;render()}});for(const x of options)s.append(el('option',{value:x},t(x)));s.value=filter;return s}
function customerFilterMatch(c,key){return key==='archive'?!!c.archived:key==='allClients'?true:key==='favorite'?!!c.favorite&&!c.archived:!c.archived}
function customerListFilters(){const keys=[['all','active'],['favorite','clientFilterFavorites'],['archive','archive'],['allClients','all']];return div('customer-list-filters',...keys.map(([key,label])=>el('button',{type:'button',class:'customer-filter-tab'+(filter===key?' active':''),'aria-pressed':String(filter===key),onclick:()=>{filter=key;render()}},t(label)+' ('+data.clients.filter(c=>customerFilterMatch(c,key)).length+')')))}
function workspaceListIcon(){const svg=settingsListIcon('workspace');svg.classList.add('workspace-browser-icon');return svg}
function customerWorkspaceButton(c){return el('button',{type:'button',class:'customer-workspace-button',title:t('openSession'),'aria-label':t('openSession')+': '+c.name,onclick:()=>Promise.resolve(workspace(c)).catch(err)},workspaceListIcon(),el('span',{},t('openSession')),el('span',{class:'workspace-external','aria-hidden':'true'},'↗'))}
function clientsList(){
 let list=data.clients.filter(c=>customerFilterMatch(c,filter)).filter(c=>!query||JSON.stringify([c.name,c.firstName,c.lastName,c.email,c.phone,c.emails,c.phones,c.street,c.postalCode,c.city,c.country,c.tags,c.info,c.tasks,c.notes,c.fields,c.documents]).toLowerCase().includes(query.toLowerCase()));
 list.sort((a,b)=>Number(b.favorite)-Number(a.favorite)||b.created-a.created);
 return card(row(h(t('clients')),sp(),b('+ '+t('newClient'),createClient,'primary')),customerListFilters(),...list.map(c=>{
 const open=()=>detail(c.id,true);
 const favorite=el('button',{type:'button',class:'customer-favorite-button',title:t('favorite'),'aria-label':t('favorite')+': '+c.name,'aria-pressed':String(!!c.favorite),onclick:()=>mutate('edit',{cid:c.id,patch:{favorite:!c.favorite}}).catch(err)},c.favorite?'★':'☆');
 const name=el('button',{type:'button',class:'compact-client-name',title:t('open')+': '+c.name,onclick:open},c.name);
 const session=c.archived?b(t('reactivateClient'),()=>changeArchive(c,false)):customerWorkspaceButton(c);
 return el('div',{class:'compact-client-row customer-click-row',onclick:e=>{if(!e.target.closest('button'))open()}},favorite,name,div('compact-client-actions',session));
 }),!list.length?empty():null)
}
function allItems(k){if(k==='tasks'&&liteMode())return liteTaskList(null);let items=active().flatMap(c=>c[k].map(x=>({c,x})));if(k==='tasks')items=items.filter(({x})=>filter==='all'||(filter==='overdue'?x.due&&x.due<Date.now()&&x.status!=='done':(liteMode()&&filter==='todo'?x.status!=='done':x.status===filter)));else if(filter==='overdue')items=items.filter(({x})=>!x.done&&x.due<Date.now());else if(filter==='done')items=items.filter(({x})=>x.done);else if(filter==='upcoming')items=items.filter(({x})=>!x.done);items.sort((a,b)=>(a.x.due||Infinity)-(b.x.due||Infinity));return card(row(h(t(k)),sp(),liteMode()&&k==='tasks'?b('+ '+t('add'),()=>liteTaskForm(null),'primary'):null),filterBar(k==='tasks'?(liteMode()?['all','todo','done','overdue']:['all','todo','progress','waiting','done','overdue']):['all','upcoming','overdue','done']),...items.map(({c,x})=>itemRow(c,k,x,true)),!items.length?empty():null)}
/* Compact panel calendar: date grid and readable agenda are separate. */
function pcDayKey(d){return clockDayKey(d)}
function pcDate(d,offset=0){return clockAddDays(clockDayStart(d),offset)}
function pcDays(d,mode){if(mode==='day')return [pcDate(d)];const wall=clockCivil(d),first=mode==='week'?pcDate(d,-(wall.getUTCDay()+6)%7):clockDate(wall.getUTCFullYear(),wall.getUTCMonth(),1),weekday=(clockCivil(first).getUTCDay()+6)%7,start=pcDate(first,-weekday),count=mode==='week'?7:Math.ceil((weekday+clockCivil(clockDate(wall.getUTCFullYear(),wall.getUTCMonth()+1,0)).getUTCDate())/7)*7;return Array.from({length:count},(_,i)=>pcDate(start,i))}
function pcStep(d,mode,n){if(mode!=='month')return pcDate(d,n*(mode==='week'?7:1));const wall=clockCivil(d),first=clockCivil(clockDate(wall.getUTCFullYear(),wall.getUTCMonth()+n,1)),last=clockCivil(clockDate(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();return clockDate(first.getUTCFullYear(),first.getUTCMonth(),Math.min(wall.getUTCDate(),last))}
function pcEntries(clients){const result=new Map();for(const c of clients)for(const k of ['events','reminders','tasks'])for(const x of c[k]||[]){if(!x.due||!Number.isFinite(+new Date(x.due))||(k==='reminders'&&x.done)||(k==='tasks'&&x.status==='done'))continue;const key=pcDayKey(new Date(x.due));if(!result.has(key))result.set(key,[]);result.get(key).push({c,x,k})}for(const items of result.values())items.sort((a,b)=>a.x.due-b.x.due||String(a.x.title).localeCompare(String(b.x.title)));return result}
function panelCalendar(c){
 const mode=['month','week','day'].includes(calendarMode)?calendarMode:'month',d=pcDate(calendarDate),days=pcDays(d,mode),selected=pcDayKey(d),today=pcDayKey(new Date()),items=pcEntries(c?[c]:active()),locale=cpLocale(lang);
 const fmtDate=(date,opts)=>clockFormat(date,locale,opts),full=date=>fmtDate(date,{dateStyle:'full'});
 const label=mode==='month'?fmtDate(d,{month:'long',year:'numeric'}):mode==='week'?fmtDate(days[0],{day:'numeric',month:'short'})+' – '+fmtDate(days[6],{day:'numeric',month:'short',year:'numeric'}):full(d);
 const words=({de:{prev:'Zurück',next:'Weiter',entries:'Einträge'},tr:{prev:'Önceki',next:'Sonraki',entries:'kayıt'},en:{prev:'Previous',next:'Next',entries:'entries'}})[lang]||{prev:'Zurück',next:'Weiter',entries:'Einträge'};
 const navBtn=(text,aria,fn)=>el('button',{type:'button',class:'pc-nav-btn','aria-label':aria,onclick:fn},text);
 function change(date){calendarDate=date;render()}
 const nav=div('pc-header',div('pc-navigation',navBtn('‹',words.prev,()=>change(pcStep(d,mode,-1))),el('h2',{},label),navBtn('›',words.next,()=>change(pcStep(d,mode,1)))),b(t('today'),()=>change(new Date())));
 const modes=div('pc-modes',...['month','week','day'].map(m=>el('button',{type:'button',class:m===mode?'primary':'','aria-pressed':String(m===mode),onclick:()=>{calendarMode=m;render()}},t(m))));
 let grid=null;
 if(mode!=='day'){
  grid=div('pc-grid');for(let i=0;i<7;i++)grid.append(el('span',{class:'pc-weekday'},fmtDate(clockDate(2024,0,1+i),{weekday:'short'})));
  for(const day of days){const key=pcDayKey(day),n=(items.get(key)||[]).length,chosen=key===selected,other=mode==='month'&&clockCivil(day).getUTCMonth()!==clockCivil(d).getUTCMonth();
   const btn=el('button',{type:'button',class:'pc-day'+(chosen?' pc-chosen':'')+(key===today?' pc-today':'')+(other?' pc-other':''),'aria-label':full(day)+' · '+n+' '+words.entries,'aria-pressed':String(chosen),'data-pc-date':key,onclick:()=>{change(day);document.querySelector('[data-pc-date="'+key+'"]')?.focus()}},el('span',{class:'pc-day-number'},clockCivil(day).getUTCDate()),n?el('span',{class:'pc-count','aria-hidden':'true'},n>99?'99+':n):el('span',{class:'pc-no-count','aria-hidden':'true'},'·'));
   grid.append(btn)
  }
 }
 const list=items.get(selected)||[];
 const agenda=div('pc-agenda',div('pc-agenda-heading',el('strong',{},full(d)),small(String(list.length)+' '+words.entries)),...(list.length?list.map(({c:owner,x,k})=>el('button',{type:'button',class:'pc-entry pc-'+k,onclick:()=>{if(cid!==owner.id)detail(owner.id);section=k;render()}},el('span',{class:'pc-entry-time'},clockTime(x.due,locale)),div('pc-entry-main',el('strong',{},x.title),small((c?'':owner.name+' · ')+t(k)),x.description?el('span',{class:'pc-entry-desc'},x.description):null))):[div('pc-empty',t('empty'))]));
 return div('card pc-calendar',nav,modes,grid,agenda,c?div('pc-templates',sectionTemplateButton(c,'events'),sectionTemplateButton(c,'reminders')):null)
}
/* End compact panel calendar. */
function calendar(c,dash=false){if(isPanel)return panelCalendar(c);const mode=dash?data.settings.dashboardView:calendarMode;const items=(c?[c]:active()).flatMap(c=>[...c.events,...c.reminders.filter(x=>!x.done),...c.tasks.filter(x=>x.due&&x.status!=='done')].map(x=>({c,x})));const d=pcDate(calendarDate),days=pcDays(d,mode);function step(n){calendarDate=pcStep(d,mode,n);render()}const grid=div('calendar');if(mode==='day')grid.style.gridTemplateColumns='1fr';else for(let i=0;i<7;i++)grid.append(div('dayhead',clockFormat(clockDate(2024,0,1+i),lang,{weekday:'short'})));for(const day of days){const today=clockDayKey(day)===clockDayKey();grid.append(div('day'+(today?' today':''),el('strong',{},clockCivil(day).getUTCDate()),...items.filter(({x})=>x.due&&clockDayKey(x.due)===clockDayKey(day)).map(({c,x})=>b((cid?'':c.name+' · ')+x.title,()=>{detail(c.id);section=c.events.some(e=>e.id===x.id)?'events':c.reminders.some(e=>e.id===x.id)?'reminders':'tasks';render()}))))}return card(row(b('‹',()=>step(-1)),h(mode==='day'?clockFormat(d,lang,{dateStyle:'full'}):mode==='week'?clockFormat(days[0],lang,{day:'numeric',month:'short'})+' – '+clockFormat(days[6],lang,{day:'numeric',month:'short',year:'numeric'}):clockFormat(d,lang,{month:'long',year:'numeric'})),b('›',()=>step(1)),sp(),b(t('today'),()=>{calendarDate=new Date();render()})),!dash?row(...['month','week','day'].map(m=>b(t(m),()=>{calendarMode=m;render()},m===mode?'primary':'')),c?sectionTemplateButton(c,'events'):null,c?sectionTemplateButton(c,'reminders'):null):null,grid)}
function dashboardEntries(cs){return cs.flatMap(c=>['events','tasks','reminders'].flatMap(k=>c[k].filter(x=>x.due&&(k==='tasks'?x.status!=='done':k==='reminders'?!x.done:true)).map(x=>({c,k,x})))).sort((a,b)=>a.x.due-b.x.due)}
function dashboardAgenda(items,mode){const start=clockDayStart(),end=clockAddDays(start,mode==='agenda7'?7:1);const inRange=items.filter(({x})=>x.due>=+start&&x.due<+end),overdue=items.filter(({k,x})=>k==='tasks'&&x.due<+start);const list=(title,entries)=>div('agenda-section',h(title,'h3'),...entries.map(({c,k,x})=>div('agenda-item',k==='tasks'?el('input',{type:'checkbox',checked:false,'aria-label':t('done'),onchange:()=>mutate('update',{cid:c.id,kind:k,itemId:x.id,item:{status:'done',completed:Date.now()}}).catch(err)}):el('span',{class:'agenda-icon','aria-hidden':'true'},k==='events'?'◷':'◉'),div('spacer',el('strong',{},x.title),div('muted',c.name+' · '+(mode==='agenda7'?clockFormat(x.due,lang,{weekday:'short',day:'numeric',month:'short'})+' · ':'')+clockTime(x.due,lang))),b(t('open'),()=>{detail(c.id);section=k;render()}))),!entries.length?empty():null);return div('agenda-grid',list(t('events'),inRange.filter(e=>e.k==='events')),list(t('tasks'),inRange.filter(e=>e.k==='tasks')),list(t('reminders'),inRange.filter(e=>e.k==='reminders')),overdue.length?list(t('overdue'),overdue):null)}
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
function documentMetricButtons(clients,onOpen){
 const counts=documentCounts(clients);
 return ['outstanding','review'].map(k=>el('button',{type:'button',class:'metric doc-metric doc-'+k,onclick:()=>onOpen(k)},div('number',String(counts[k])),small(t(k==='outstanding'?'docOutstanding':'docReview'))));
}
function openDocumentDashboard(mode='all'){navigate('documentStatus');filter=mode;render()}
function openCustomerDocuments(c){if(cid!==c.id)detail(c.id);if(typeof liteMode==='function'&&liteMode()){liteDocumentClosed.delete(c.id);if(section!=='files')path=['Dokumente'];section='files';filter='all';render();document.getElementById('lite-document-status')?.scrollIntoView({block:'nearest'});return}section='documents';filter='all';render()}
function documentDashboard(){
 const cs=active(),groups=documentGroups(cs,filter),labels={all:'all',outstanding:'docOutstanding',review:'docReview',verified:'verified'};
 const select=el('select',{'aria-label':t('filter'),onchange:e=>{filter=e.target.value;render()}},...Object.keys(labels).map(k=>el('option',{value:k},t(labels[k]))));select.value=Object.hasOwn(labels,filter)?filter:'all';
 const counts=documentCounts(cs);
 const summary=div('document-dashboard-metrics',...documentMetricButtons(cs,mode=>{filter=mode;render()}),el('button',{type:'button',class:'metric doc-metric doc-verified',onclick:()=>{filter='verified';render()}},div('number',String(counts.verified)),small(t('verified'))));
 return [row(b('‹ '+t(liteMode()?'clients':'dashboard'),()=>navigate(liteMode()?'clients':'dashboard')),sp(),select),h(t('docDashboard'),'h1'),summary,...groups.map(({c,counts,items})=>card(row(clientColorTitle(c,'h2'),sp(),b(t('documents'),()=>openCustomerDocuments(c),'primary')),div('doc-group-counts',el('span',{class:'doc-count-outstanding'},counts.outstanding+' · '+t('docOutstanding')),el('span',{class:'doc-count-review'},counts.review+' · '+t('docReview')),el('span',{class:'doc-count-verified'},counts.verified+' · '+t('verified'))),...items.map(d=>row(div('spacer',el('strong',{},d.title),d.description?small(d.description):null),pill(d.status||'missing'))),!items.length?empty():null)),!groups.length?card(empty()):null];
}
/* End document checklist dashboard metrics. */
function liteDashboard(){const cs=active(),tasks=cs.flatMap(c=>openItems(c,'tasks'));const metrics=div('dashboard-metrics unified-overview-metrics',...[[cs.length,'clients','clients','all'],[tasks.length,'tasks','tasks','todo']].map(([n,k,target,f])=>el('button',{class:'metric',onclick:()=>{navigate(target);filter=f;render()}},div('number',n),small(t(k)))),...documentMetricButtons(cs,openDocumentDashboard));return [h(t('clients'),'h1'),metrics,clientsList()]}
function dashboard(){if(liteMode())return liteDashboard();const cs=active(),tasks=cs.flatMap(c=>openItems(c,'tasks')),rem=cs.flatMap(c=>openItems(c,'reminders')),items=dashboardEntries(cs),today=items.filter(({x})=>clockDayKey(x.due)===clockDayKey()),mode=data.settings.dashboardView||'today';const choices=['today','agenda7','week','month','off'];const metrics=div('dashboard-metrics unified-overview-metrics',...[[cs.length,'clients','clients'],[tasks.length,'tasks','tasks'],[tasks.filter(x=>x.due&&x.due<Date.now()).length,'overdue','tasks'],[today.length,'today','calendar'],[rem.length,'reminders','reminders']].map(([n,k,target])=>el('button',{class:'metric',onclick:()=>{navigate(target);if(k==='overdue'){filter='overdue';render()}if(k==='today'){calendarMode='day';calendarDate=new Date();render()}}},div('number',n),small(t(k)))),...documentMetricButtons(cs,openDocumentDashboard));const controls=div('dashboard-controls',row(h(t('agenda')),sp(),small(t('dashboardView'))),div('actions',...choices.map(m=>b(t(m),()=>{calendarDate=new Date();return mutate('settings',{patch:{dashboardView:m}})},mode===m?'primary':''))));const schedule=div('dashboard-schedule',card(controls,mode==='today'||mode==='agenda7'?dashboardAgenda(items,mode):mode==='off'?null:calendar(undefined,true)));return [h(t('dashboard'),'h1'),metrics,schedule,clientsList()]}
function clientOverview(c){
 if(isPanel)return panelOverview(c);
 return [customerReportsCard(c),card(row(h(t('info')),sp(),b(t('customerInfo'),()=>{section='customerInfo';render()})),div('customer-info-list',...[['email',c.email||'—'],['phone',c.phone||'—']].map(([k,v])=>div('customer-info-row overview-info-row',el('span',{class:'customer-field-label'},t(k)),el('span',{class:'customer-info-value'},v))))),collection(c,'tasks'),collection(c,'notes')];
}
/* Lite view helpers are display-only; full data and permissions stay intact. */
function liteMode(){return typeof data!=='undefined'&&data?.settings?.viewMode==='lite'}
function litePages(){return ['clients','tasks','siteLibrary','settings']}
function liteSections(){return ['customerInfo','files','tasks','sites','credentials']}
function customerSectionLabel(k){return t(liteMode()&&k==='customerInfo'?'customerInfo':liteMode()&&k==='credentials'?'litePasswords':liteMode()&&k==='documents'?'liteDocuments':k)}
function normalizeLiteRoute(){if(!liteMode())return;if(!litePages().includes(page)&&page!=='documentStatus'){page='clients';filter='all'}if(section==='documents'){section='files';path=['Dokumente'];filter='all'}if(!liteSections().includes(section)){section='customerInfo';filter='all'}if(filter==='progress'||filter==='waiting')filter='all'}
/* Shared customer heading, actions and metrics across all full-page sections. */
function selectCustomerSection(k){taskFocus=null;taskFocusPending=false;section=k;filter='all';if(k==='files')path=['Dokumente'];render()}
function customerHeaderMetrics(c){
 const items=(typeof liteMode==='function'&&liteMode()?['tasks']:['tasks','notes','events','reminders']).map(k=>el('button',{type:'button',class:'metric'+(section===k?' customer-metric-selected':''),'aria-pressed':String(section===k),onclick:()=>selectCustomerSection(k)},div('number',k==='tasks'||k==='reminders'?openItems(c,k).length:c[k].length),small(t(k==='sites'?'panelSites':k))));
 const docs=documentMetricButtons([c],()=>openCustomerDocuments(c));
 for(const btn of docs){const selected=section==='documents'||(typeof liteMode==='function'&&liteMode()&&section==='files');btn.setAttribute('aria-pressed',String(selected));if(selected)btn.classList.add('customer-metric-selected')}
 return div('dashboard-metrics unified-overview-metrics customer-header-metrics',...items,...docs);
}
/* Activities & evidence UI. All capture/import is explicitly user initiated. */
const actKinds=['text','textarea','date','time','number','url','email','select','checkbox','file'];
const actKindLabel=k=>t(({time:'actTime',select:'actSelect',checkbox:'actCheckbox',file:'actFile'})[k]||'type_'+k);
const actLabel=r=>data.activityTypes.find(x=>x.id===r.typeId)?.label||r.schema.label;
const actDateText=r=>r.dateOnly?cpDisplay(r.dateOnly,'date',lang):clockFormat(r.at,cpLocale(lang),{dateStyle:'short',timeStyle:'short',hourCycle:'h23'});
const actDay=r=>r.dateOnly||clockDayKey(r.at);
const actValue=v=>Array.isArray(v)?v.join(', '):typeof v==='boolean'?t(v?'yes':'no'):v??'';
const actScope=c=>({cid:c.id,...(isPanel?{windowId:wid}:{})});
function actCheckPanel(c){if(!isPanel)return Promise.resolve();return api('context',{windowId:wid}).then(x=>{if(x!==c.id)throw Error('Workspace mismatch')})}
function actDownload(name,contents,type){const url=URL.createObjectURL(new Blob([contents],{type}));const link=el('a',{href:url,download:name});document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function actModal(title,body,actions){dialog.replaceChildren(h(title),body,div('actions act-dialog-actions',...actions));if(!dialog.open)dialog.showModal()}
function actSelect(name,choices,value,change){const s=el('select',{'aria-label':name,onchange:e=>change?.(e.target.value)},...choices.map(([v,label])=>el('option',{value:v},label)));s.value=value;return s}
function actTypesView(){
 return [row(h(t('actTypes'),'h1'),sp(),b('+ '+t('actNewType'),()=>actTypeEditor(),'primary')),card(...data.activityTypes.map(type=>row(div('spacer',el('strong',{},type.label),small(' · '+type.fields.length+' '+t('actFields')),type.archived?pill('archive'):null),b(t('edit'),()=>actTypeEditor(type)),b(t(type.archived?'reactivateClient':'archiveClient'),async()=>{if(!type.archived&&!confirm(t('actArchiveType')))return;await mutate('actTypeArchive',{typeId:type.id,version:type.version,archived:!type.archived})}))))];
}
function actTypeEditor(type){
 const label=el('input',{value:type?.label||'',placeholder:t('name'),'aria-label':t('name')});
 const fields=(type?.fields||[]).map(x=>({...x,options:[...(x.options||[])]}));
 const host=div('act-field-editor');
 function draw(){
  host.replaceChildren(...fields.map((f,index)=>{
   const name=el('input',{value:f.label,placeholder:t('fieldName'),'aria-label':t('fieldName'),oninput:e=>f.label=e.target.value});
   const kind=actSelect(t('fieldType'),actKinds.map(k=>[k,actKindLabel(k)]),f.kind,v=>{f.kind=v;draw()});kind.disabled=!!f.id;if(f.id)kind.title=t('actFieldTypeLocked');
   const required=el('label',{class:'act-required'},el('input',{type:'checkbox',checked:f.required,onchange:e=>f.required=e.target.checked}),t('actRequiredLabel'));
   return div('act-field-row',name,kind,required,f.kind==='select'?el('label',{},t('actOptions'),el('textarea',{oninput:e=>f.options=e.target.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)},f.options.join('\n'))):null,row(b('↑',()=>{if(index>0){[fields[index-1],fields[index]]=[fields[index],fields[index-1]];draw()}},'compact'),b('↓',()=>{if(index<fields.length-1){[fields[index+1],fields[index]]=[fields[index],fields[index+1]];draw()}},'compact'),b('×',()=>{if(!f.id||confirm(t('actRemoveField'))){fields.splice(index,1);draw()}},'danger compact')));
  }));
 }
 draw();
 actModal(t(type?'actNewFields':'actNewType'),div('act-dialog-content',el('label',{},t('name'),label),host,b('+ '+t('actAddField'),()=>{fields.push({label:'',kind:'text',required:false,options:[]});draw()})),[b(t('cancel'),()=>dialog.close()),b(t('save'),async()=>{await mutate('actTypeSave',{item:{id:type?.id,version:type?.version,label:label.value,fields}});dialog.close()},'primary')]);
}
function actRecordForm(c,existing=null,prefill={}){
 const types=existing?[existing.schema]:data.activityTypes.filter(x=>!x.archived);if(!types.length){toast(t('actNoType'));return}
 const rid=existing?.id||crypto.randomUUID();
 let type=types.find(x=>x.id===prefill.typeId)||types[0],source=existing?.source||(prefill.source==='tab'?'tab':'manual');
 const title=el('input',{value:existing?.title||prefill.title||'',placeholder:t('title'),'aria-label':t('title')});
 const sourceUrl=el('input',{type:'url',value:existing?.sourceUrl||prefill.url||'','aria-label':t('actSourceURL')});
 const initial=existing?(existing.dateOnly||clockInputString(existing.at)):clockInputString(Date.now()),date=cpPicker('date',{name:'actDay',value:initial.slice(0,10)}),time=cpPicker('time',{name:'actHour',value:initial.length>10?initial.slice(11,16):''});
 const notes=el('textarea',{'aria-label':t('notes')},existing?.notes||'');
 const attachments=el('input',{type:'file',multiple:'multiple','aria-label':t('actAttachments')});
 let attached=[...(existing?.attachments||[])],controls=[];
 const host=div('act-values'),files=div('act-existing-files');
 function refreshFiles(){files.replaceChildren(...attached.map(name=>row(div('spacer',name),b(t('open'),()=>actOpenEvidence(c,rid,name),'compact'),b('×',()=>{attached=attached.filter(x=>x!==name);refreshFiles()},'compact'))))}
 refreshFiles();
 function draw(){
  controls=type.fields.map(f=>{
   const value=existing?.values?.[f.id]??(f.kind==='url'&&prefill.url?prefill.url:null),label=f.label+(f.required?' *':'');let ctrl,root,prior=[];
   if(f.kind==='file'){prior=Array.isArray(value)?[...value]:[];ctrl=el('input',{type:'file',multiple:'multiple','aria-label':label});const old=div('act-existing-files');const redraw=()=>old.replaceChildren(...prior.map(name=>row(div('spacer',name),b(t('open'),()=>actOpenEvidence(c,rid,name),'compact'),b('×',()=>{prior=prior.filter(x=>x!==name);redraw()},'compact'))));redraw();root=div('act-value',el('label',{},label,ctrl),old)}
   else if(f.kind==='checkbox'){ctrl=el('input',{type:'checkbox',checked:value===true});root=el('label',{class:'act-required'},ctrl,label)}
   else if(f.kind==='select'){ctrl=actSelect(label,[['','—'],...(f.options||[]).map(v=>[v,v])],value??'');root=el('label',{},label,ctrl)}
   else if(f.kind==='date'||f.kind==='time'){root=div('act-value',el('label',{},label),cpPicker(f.kind,{name:'activityValue',value:value??'','aria-label':label}));ctrl=root.querySelector('input[type=hidden]')}
   else{ctrl=f.kind==='textarea'?el('textarea',{'aria-label':label},value??''):el('input',{type:f.kind==='number'?'number':f.kind==='url'?'url':f.kind==='email'?'email':'text',value:value??'',...(f.kind==='number'?{step:'any'}:{}),'aria-label':label});root=el('label',{},label,ctrl)}
   return {f,ctrl,root,prior:()=>prior,appendNames:names=>{prior=[...prior,...names]}};
  });host.replaceChildren(...controls.map(x=>x.root));
 }
 const typeSelect=actSelect(t('actType'),types.map(x=>[x.id,x.label]),type.id,v=>{type=types.find(x=>x.id===v);draw()});typeSelect.disabled=!!existing;draw();
 const save=el('button',{type:'button',class:'primary',onclick:async()=>{
  save.disabled=true;
  try{
   await actCheckPanel(c);
   const d=date.querySelector('input').value,tm=time.querySelector('input').value;if(!d||!title.value.trim())throw Error(t('actRequired'));
   const at=tm?d+'T'+tm:d; if(tm)clockInput(at,existing?.at);if(!sourceUrl.checkValidity())throw Error(t('actInvalid'));
   const values={};
   // Validate common inputs before local file copies.
   for(const {f,ctrl,prior} of controls){if(f.kind==='file'){if(f.required&&!prior().length&&!ctrl.files.length)throw Error(f.label+': '+t('actRequired'));continue}const v=f.kind==='checkbox'?ctrl.checked:f.kind==='number'?(ctrl.value===''?null:Number(ctrl.value)):ctrl.value;if(f.required&&(v===null||v===''))throw Error(f.label+': '+t('actRequired'));if(typeof ctrl.checkValidity==='function'&&!ctrl.checkValidity())throw Error(f.label+': '+t('actInvalid'));values[f.id]=v}
   for(const x of controls.filter(x=>x.f.kind==='file')){if(x.ctrl.files.length){x.appendNames(await actCopyEvidence(c,rid,[...x.ctrl.files]));x.ctrl.value=''}values[x.f.id]=x.prior()}
   if(attachments.files.length){attached.push(...await actCopyEvidence(c,rid,[...attachments.files]));attachments.value='';refreshFiles()}
   await actCheckPanel(c);
   await mutate('actSave',{...actScope(c),item:{id:rid,typeId:type.id,schemaVersion:type.version,revision:existing?.revision,title:title.value,at,sourceUrl:sourceUrl.value,values,notes:notes.value,attachments:attached,source}});dialog.close();
  }catch(e){err(e);save.disabled=false}
 }},t('save'));
 actModal(t(existing?'edit':'actNew'),div('act-dialog-content',el('label',{},t('actType'),typeSelect),el('label',{},t('title')+' *',title),div('act-date-row',div('',small(t('date')+' *'),date),div('',small(t('actTime')),time)),host,el('label',{},t('actSourceURL'),sourceUrl),el('label',{},t('notes'),notes),el('label',{},t('actAttachments'),attachments),files,source==='tab'?small(t('actUnverified')):null),[b(t('cancel'),()=>dialog.close()),save]);
}
async function actCopyEvidence(c,rid,files){
 if(!/^[a-f0-9-]{36}$/i.test(rid)||files.length>30)throw Error(t('actLimit'));
 await actCheckPanel(c);const customer=await FS.client(c,true),docs=await customer.getDirectoryHandle('Dokumente',{create:true}),evidence=await docs.getDirectoryHandle('Nachweise',{create:true}),dir=await evidence.getDirectoryHandle(rid,{create:true});const names=[];
 try{for(const file of files){await actCheckPanel(c);names.push(await FS.write(dir,file))}}catch(e){throw Error(t('actFilePartial')+' '+localError(e.message))}
 return names;
}
async function actOpenEvidence(c,rid,name){await actCheckPanel(c);if(!/^[a-f0-9-]{36}$/i.test(rid)||!validName(name))throw Error(t('actInvalid'));const dir=await FS.path(c,['Dokumente','Nachweise',rid]);const handle=await dir.getFileHandle(name);if(nativeDocumentAllowed(name))return openNativeFile(c,{name,handle});if(canPreview(name))return preview({name,handle});const file=await handle.getFile();actDownload(name,file,file.type||'application/octet-stream')}
async function actCaptureTab(c){
 const tab=await currentWorkspaceTab(c);const source=await chrome.tabs.get(tab.id);await actCheckPanel(c);if(await api('context',{windowId:wid,tabId:tab.id})!==c.id)throw Error('Workspace mismatch');const u=new URL(source.url);if(!['http:','https:'].includes(u.protocol)||u.origin!==tab.origin)throw Error('Workspace mismatch');u.username='';u.password='';u.search='';u.hash='';
 actRecordForm(c,null,{title:String(source.title||u.hostname).slice(0,250),url:u.href,source:'tab'});
}
function actRecordDetails(c,r){actModal(r.title,div('act-dialog-content',small(actLabel(r)+' · '+actDateText(r)),...r.schema.fields.filter(f=>r.values[f.id]!=null&&r.values[f.id]!=='').map(f=>div('act-detail-value',el('strong',{},f.label),f.kind==='file'?div('',...r.values[f.id].map(name=>b(name,()=>actOpenEvidence(c,r.id,name),'compact'))):div('',actValue(r.values[f.id])))),r.sourceUrl?div('act-detail-value',el('strong',{},t('actSourceURL')),div('',r.sourceUrl)):null,r.notes?div('act-detail-value',el('strong',{},t('notes')),div('',r.notes)):null,div('act-detail-value',el('strong',{},t('actAttachments')),...r.attachments.map(name=>b(name,()=>actOpenEvidence(c,r.id,name),'compact'))),small(t('actSource')+': '+t(r.source==='import'?'actAI':r.source==='tab'?'actTab':'actManual'))),[b(t('close'),()=>dialog.close()),!c.archived&&!r.archived?b(t('edit'),()=>actRecordForm(c,r),'primary'):null])}
let actViewFilters=new Map();
function activitiesView(c){
 let state=actViewFilters.get(c.id);if(!state){state={type:'all',archive:'active',query:''};actViewFilters.set(c.id,state)}
 const typeOptions=[['all',t('actAllTypes')],...data.activityTypes.map(x=>[x.id,x.label])],type=actSelect(t('actType'),typeOptions,state.type,v=>{state.type=v;render()}),arch=actSelect(t('filter'),[['active',t('active')],['archive',t('archive')],['all',t('all')]],state.archive,v=>{state.archive=v;render()});
 const search=el('input',{value:state.query,placeholder:t('search'),oninput:e=>{state.query=e.target.value;draw()}});
 const list=div('act-list');
 function draw(){
  const records=(c.activities||[]).filter(r=>(state.type==='all'||r.typeId===state.type)&&(state.archive==='all'||!!r.archived===(state.archive==='archive'))&&(!state.query||JSON.stringify([r.title,r.notes,r.values,actLabel(r)]).toLowerCase().includes(state.query.toLowerCase()))).sort((a,b)=>b.at-a.at||b.created-a.created);
  if(!isPanel){
   const columns=state.type==='all'?[]:actReportColumns(records,data.activityTypes,state.type).filter(col=>col.key.includes(':'));
   const summary=r=>r.schema.fields.filter(f=>f.kind!=='file'&&r.values[f.id]!=null&&r.values[f.id]!==''&&typeof r.values[f.id]!=='boolean').slice(0,3).map(f=>actValue(r.values[f.id])).join(' · ');
   const table=el('table',{class:'act-table act-record-table'},el('thead',{},el('tr',{},...([t('date'),t('actType'),t('title'),...(columns.length?columns.map(col=>col.label):[t('description')]),t('actAttachments'),t('status'),''].map(x=>el('th',{},x))))),el('tbody',{},...records.map(r=>el('tr',{},el('td',{},actDateText(r)),el('td',{},actLabel(r)),el('td',{},b(r.title,()=>actRecordDetails(c,r),'act-record-title')),...(columns.length?columns.map(col=>el('td',{},actValue(col.value(r)))):[el('td',{},summary(r))]),el('td',{},String(r.attachments.length+r.schema.fields.filter(f=>f.kind==='file').reduce((n,f)=>n+(Array.isArray(r.values[f.id])?r.values[f.id].length:0),0))),el('td',{},t(r.archived?'archive':'active')),el('td',{},div('act-record-actions',!c.archived&&!r.archived?b(t('edit'),()=>actRecordForm(c,r),'compact'):null,!c.archived?b(t(r.archived?'reactivateClient':'archiveClient'),async()=>{if(!r.archived&&!confirm(t('actArchiveRecord')))return;await mutate('actArchive',{...actScope(c),recordId:r.id,archived:!r.archived})},'compact'):null))))));
   list.replaceChildren(records.length?div('act-table-wrap',table):empty());return;
  }
  list.replaceChildren(...records.map(r=>div('act-record',div('act-record-main',small(actDateText(r)+' · '+actLabel(r)),b(r.title,()=>actRecordDetails(c,r),'act-record-title'),small(r.schema.fields.filter(f=>f.kind!=='file'&&r.values[f.id]!==null&&r.values[f.id]!==''&&typeof r.values[f.id]!=='boolean').slice(0,3).map(f=>actValue(r.values[f.id])).join(' · '))),r.archived?pill('archive'):null,div('act-record-actions',!c.archived&&!r.archived?b(t('edit'),()=>actRecordForm(c,r),'compact'):null,!c.archived?b(t(r.archived?'reactivateClient':'archiveClient'),async()=>{if(!r.archived&&!confirm(t('actArchiveRecord')))return;await mutate('actArchive',{...actScope(c),recordId:r.id,archived:!r.archived})},'compact'):null))),!records.length?empty():null);
 }
 draw();return card(row(h(t('activities')),sp(),!c.archived?b('+ '+t('actNew'),()=>actRecordForm(c),'primary'):null),div('actions',!c.archived&&isPanel?b(t('actCapture'),()=>actCaptureTab(c)):null,!c.archived?b(t('actImport'),()=>actImportDialog(c)):null,b(t('actReport'),()=>actReportDialog(c)),!isPanel?b(t('actTypes'),()=>navigate('activityTypes')):null),div('act-filter-row',type,arch,search),list);
}
function actTemplatePacket(types){return {format:'clientora.activities.v1',records:types.map(type=>({typeId:type.id,schemaVersion:type.version,title:'',at:'YYYY-MM-DD or YYYY-MM-DDTHH:mm',sourceUrl:'',values:Object.fromEntries(type.fields.filter(f=>f.kind!=='file').map(f=>[f.id,null])),notes:''}))}}
function actPromptText(types){
 const schema=types.map(x=>({typeId:x.id,label:x.label,schemaVersion:x.version,fields:x.fields.filter(f=>f.kind!=='file').map(f=>({id:f.id,label:f.label,type:f.kind,required:f.required,options:f.options}))}));
 return 'Convert only supplied evidence into Clientora JSON. Never invent missing dates, submission, contact details, outcomes or required values. Use ISO dates YYYY-MM-DD or YYYY-MM-DDTHH:mm (local time '+clientTimeZone()+'). Use null for unknown optional values; leave records with unknown required values for manual review. Preserve exact select choices, use numbers for number fields and booleans for checkboxes. Do not include passwords, tokens, customer identifiers, or attachments. Return ONLY JSON with format and records, no markdown. Each record: typeId, schemaVersion, title, at, sourceUrl (optional public HTTP(S) URL), values keyed by exact field IDs, notes. Use only these schemas:\n'+JSON.stringify(schema,null,2)+'\nOutput structure:\n'+JSON.stringify(actTemplatePacket(types),null,2);
}
function actImportDialog(c){
 const types=data.activityTypes.filter(x=>!x.archived);if(!types.length){toast(t('actNoType'));return}
 const selected=actSelect(t('actType'),[['all',t('actAllTypes')],...types.map(x=>[x.id,x.label])],'all'),getTypes=()=>selected.value==='all'?types:types.filter(x=>x.id===selected.value);
 const input=el('textarea',{placeholder:t('actPaste'),'aria-label':t('actPaste'),class:'act-json'}),file=el('input',{type:'file',accept:'.json,application/json',onchange:async e=>{try{const file=e.target.files[0];if(file){if(file.size>2000000)throw Error(t('actLimit'));input.value=await file.text();invalidate()}}catch(e){err(e)}}}),preview=div('act-import-preview');
 let packet=null;
 const commit=el('button',{type:'button',class:'primary',disabled:true,onclick:async()=>{if(!packet||!confirm(t('actImportConfirm')))return;commit.disabled=true;try{await actCheckPanel(c);const result=await mutate('actImport',{...actScope(c),packet});dialog.close();toast(t('actImported')+': '+result.added+' · '+t('actDuplicate')+': '+result.duplicates)}catch(e){err(e);commit.disabled=false}}},t('actImport'));
 function invalidate(){packet=null;commit.disabled=true;preview.replaceChildren()}
 input.addEventListener('input',invalidate);
 const check=b(t('actPreview'),async()=>{invalidate();try{await actCheckPanel(c);if(input.value.length>2000000)throw Error(t('actLimit'));const parsed=JSON.parse(input.value);const rows=await api('actPreviewImport',{...actScope(c),packet:parsed});preview.replaceChildren(...rows.map(r=>row(div('spacer',el('strong',{},'#'+(r.index+1)+' · '+(r.record?.title||t('actInvalid'))),r.record?small(actDateText(r.record)+' · '+actLabel(r.record)):null,r.record?div('act-preview-values',...r.record.schema.fields.filter(f=>r.record.values[f.id]!=null&&r.record.values[f.id]!=='').map(f=>small(f.label+': '+actValue(r.record.values[f.id]))),r.record.sourceUrl?small(r.record.sourceUrl):null,r.record.notes?small(r.record.notes):null):null),small(r.error?localError(r.error):r.duplicate?t('actDuplicate'):t('actPreview')))));if(rows.every(r=>!r.error)&&rows.some(r=>!r.duplicate)){packet=parsed;commit.disabled=false}}catch(e){preview.replaceChildren(small(t('actImportInvalid')+' '+localError(e.message))) }});
 actModal(t('actImport'),div('act-dialog-content',small(t('actImportPrivacy')),selected,div('actions',b(t('actPrompt'),async()=>{await navigator.clipboard.writeText(actPromptText(getTypes()));toast(t('saved'))}),b(t('actTemplate'),()=>actDownload('clientora-aktivitaeten-vorlage.json',JSON.stringify(actTemplatePacket(getTypes()),null,2),'application/json'))),input,file,check,preview),[b(t('cancel'),()=>dialog.close()),commit]);
}
function actReportRecords(records,type,from,to,includeArchived=false){return records.filter(r=>(includeArchived||!r.archived)&&(type==='all'||r.typeId===type)&&(!from||actDay(r)>=from)&&(!to||actDay(r)<=to)).sort((a,b)=>a.at-b.at)}
function actReportColumns(records,types,type){
 const cols=[{key:'date',label:t('date'),value:actDateText},{key:'type',label:t('actType'),value:actLabel},{key:'title',label:t('title'),value:r=>r.title},{key:'notes',label:t('notes'),value:r=>r.notes},{key:'sourceUrl',label:t('actSourceURL'),value:r=>r.sourceUrl||''},{key:'attachments',label:t('actAttachments'),value:r=>r.attachments.join(', ')}];
 const seen=new Set();for(const schema of [...types.filter(x=>type==='all'||x.id===type),...records.map(r=>r.schema)])for(const f of schema.fields){const key=schema.id+':'+f.id;if(seen.has(key))continue;seen.add(key);cols.push({key,label:(type==='all'?schema.label+' · ':'')+f.label,value:r=>r.typeId===schema.id?actValue(r.values[f.id]):''})}return cols;
}
function actCSVText(headers,rows){const cell=v=>{let s=String(v??'');if(/^[\s\u0000-\u001f]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};return '\ufeff'+[headers,...rows].map(r=>r.map(cell).join(';')).join('\r\n')}
function actReportDialog(c){
 const type=actSelect(t('actType'),[['all',t('actAllTypes')],...data.activityTypes.map(x=>[x.id,x.label])],'all',()=>draw());
 const from=cpPicker('date',{name:'from'}),to=cpPicker('date',{name:'to'}),arch=el('input',{type:'checkbox',onchange:()=>draw()});
 const choices=div('act-report-columns'),preview=div('act-report-preview'),selected=new Map();let cols=[],records=[];
 const getDate=x=>x.querySelector('input').value;
 function selection(){return cols.filter(col=>selected.get(col.key)!==false)}
 function drawPreview(){const columns=selection();preview.replaceChildren(small(records.length+' '+t('activities')),records.length&&columns.length?actReportTable(columns.map(x=>x.label),records.slice(0,10).map(r=>columns.map(col=>col.value(r)))):small(t('actReportEmpty')))}
 function draw(){records=actReportRecords(c.activities||[],type.value,getDate(from),getDate(to),arch.checked);cols=actReportColumns(records,data.activityTypes,type.value);choices.replaceChildren(...cols.map(col=>el('label',{class:'act-required'},el('input',{type:'checkbox',checked:selected.get(col.key)!==false,onchange:e=>{selected.set(col.key,e.target.checked);drawPreview()}}),col.label)));drawPreview()}
 from.addEventListener('change',draw);to.addEventListener('change',draw);draw();
 async function run(kind){
  await actCheckPanel(c);if(getDate(from)&&getDate(to)&&getDate(from)>getDate(to))throw Error(t('actDate'));draw();
  const columns=selection();if(!columns.length)throw Error(t('actNoColumns'));if(!records.length)throw Error(t('actReportEmpty'));if(!confirm(t('actReportConfirm')))return;
  const headers=columns.map(x=>x.label),rows=records.map(r=>columns.map(col=>String(col.value(r)??''))),filename='Aktivitaetsnachweis_'+String(c.number).padStart(6,'0')+'_'+clockDayKey();
  if(kind==='csv')actDownload(filename+'.csv',actCSVText(headers,rows),'text/csv;charset=utf-8');
  else if(kind==='xlsx')actDownload(filename+'.xlsx',activityReportXLSX(c.name,headers,rows,t('actReport')),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  else if(kind==='word')actDownload(filename+'.docx',activityReportDOCX(c.name,headers,rows,t('actReport'),[getDate(from)||'—',getDate(to)||'—'].join(' – ')),'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  else{const page=div('act-print-sheet',h(t('actReport'),'h1'),el('p',{},c.name+' · '+(getDate(from)||'—')+' – '+(getDate(to)||'—')),actReportTable(headers,rows));document.body.append(page);document.body.classList.add('act-printing');try{window.print()}finally{document.body.classList.remove('act-printing');page.remove()}}
 }
 actModal(t('actReport'),div('act-dialog-content',type,div('act-date-row',div('',small(t('actFrom')),from),div('',small(t('actTo')),to)),el('label',{class:'act-required'},arch,t('actIncludeArchived')),h(t('actColumns'),'h3'),choices,preview),[b(t('close'),()=>dialog.close()),b(t('actXLSX'),()=>run('xlsx')),b(t('actCSV'),()=>run('csv')),b(t('actWord'),()=>run('word')),b(t('actPrint'),()=>run('print'),'primary')]);
}
function actReportTable(headers,rows){return div('act-table-wrap',el('table',{class:'act-table'},el('thead',{},el('tr',{},...headers.map(x=>el('th',{},x)))),el('tbody',{},...rows.map(r=>el('tr',{},...r.map(x=>el('td',{},String(x??''))))))))}
/* End activities & evidence UI. */

function customerPageHeader(c){
 const lite=typeof liteMode==='function'&&liteMode();
 const tabs=lite?liteSections():['general','customerInfo','tasks','notes','activities','documents','files','events','reminders','calendar','sites','credentials','history'];
 return div('customer-page-header',
  row(b('‹ '+t('clients'),()=>navigate('clients'),'customer-back')),
  div('customer-title-row',div('customer-title-main',clientColorTitle(c),small('#'+String(c.number).padStart(6,'0'))),pill(c.archived?'archive':c.status)),
  div('customer-page-actions',!c.archived?customerWorkspaceButton(c):null,!globalThis.CLIENTORA_FIREFOX&&!c.archived?b(t('hubPairCode'),()=>issueHubCode(c)):null,...(lite?[]:[b(t('applyTemplate'),()=>applyTemplateForm(c))]),b(t('edit'),()=>editClient(c)),b(c.archived?t('reactivateClient'):t('archiveClient'),()=>changeArchive(c,!c.archived))),
  c.archived?div('archive-notice',t('archiveNotice'),c.archivedAt?' · '+stamp(c.archivedAt):''):null,
  customerHeaderMetrics(c),
  el('nav',{class:'customer-section-nav','aria-label':t('section')},...tabs.map(k=>el('button',{type:'button',class:section===k?'active':'','aria-current':section===k?'page':'false',onclick:()=>selectCustomerSection(k)},lite?customerSectionLabel(k):t(k)))));
}
/* End shared customer heading. */
function detailView(c){if(isPanel)return panelDetail(c);return [customerPageHeader(c),section==='general'?clientOverview(c):section==='customerInfo'?customerInfoView(c):section==='activities'?activitiesView(c):section==='documents'?documentsView(c):section==='files'?(liteMode()?liteDocumentsView(c):fileView(c)):section==='credentials'?vaultView(c):section==='calendar'?calendar(c):section==='history'?card(h(t('history')),...data.history.filter(x=>x.cid===c.id).map(x=>row(div('spacer',historyText(x.text)),small(fmt(x.at))))):collection(c,section)]}
function checkboxSetting(key,label){return el('label',{},row(el('input',{type:'checkbox',checked:!!data.settings[key],onchange:e=>mutate('settings',{patch:{[key]:e.target.checked}}).catch(err)}),t(label||key)))}
function choiceSetting(key,values){const s=el('select',{onchange:e=>mutate('settings',{patch:{[key]:e.target.value}}).catch(err)});for(const [v,l] of values.map(x=>Array.isArray(x)?x:[x,t(x)]))s.append(el('option',{value:v},l));s.value=data.settings[key];return el('label',{},t(key==='lang'?'language':key),s)}
async function syncClientFolders(){for(const c of data.clients)if(!c.archived)await FS.client(c)}
async function readStorageStatus(){try{const root=await FS.get();folderState=!root?'missing':await root.queryPermission({mode:'readwrite'})==='granted'?'ready':'permission';backupStatus=await FS.backupStatus();customerReportStatus=await FS.customerReportStatus()}catch{folderState='permission'}}
async function backupRun(force=false){try{await FS.autoBackup(force)}catch(e){console.warn('Automatic backup:',e.message);if(force)toast(e.message)}try{await FS.customerReports()}catch(e){console.warn('Customer reports:',e.message)}await readStorageStatus();if(!cid&&page==='settings'&&!dialog.open)render()}
function scheduleBackup(){clearTimeout(backupTimer);backupTimer=setTimeout(()=>backupRun(),1500)}
async function selectStorage(){if(folderState!=='missing'&&folderState!=='loading'&&!confirm(t('folderChange')))return;await FS.choose();await api('settings',{patch:{relative:false}});await syncClientFolders();await readStorageStatus();await backupRun(true);render();toast(t('saved'))}
async function reconnectStorage(){await FS.root(true);await syncClientFolders();await readStorageStatus();await backupRun(true);render();toast(t('saved'))}
function storageCard(){return card(h(t('storageSetup')),small(t(folderState==='ready'?'storageReady':folderState==='permission'?'storagePermission':'storageMissing')),row(b(t('root'),selectStorage,'primary'),folderState==='permission'?b(t('permission'),reconnectStorage):null))}
function autoBackupCard(){return div('card settings-compact-card',h(t('plainBackup')),div('settings-compact-line',checkboxSetting('autoBackupEnabled','autoBackupEnabled'),b(t('import'),importBackup)),folderState==='ready'?null:small(t('storageMissing')),backupStatus.last?small(t('lastBackup')+': '+fmt(backupStatus.last)):null,backupStatus.error?div('muted',t('backupError')+': '+backupStatus.error):null,small(t('plainBackupShortWarning')))}

function showAppHelp(){const keys=[globalThis.CLIENTORA_FIREFOX?'ffWorkspaceHint':'isolatedProfileNotice',globalThis.CLIENTORA_FIREFOX?'ffAutofillHint':'profileAutofillWarning','reportHint','reportPrivacy','storageHint','autoBackupHint','savedSitesOnlyHint','notificationMasterHint','folderWarning',...(globalThis.CLIENTORA_FIREFOX?['ffStorageHint','ffDownloadHint','ffGoogleHint','ffPasswordManual']:['hubPairProfileHint','downloadHelp','googlePrivacyHint','googleManualHint'])];dialog.replaceChildren(h(t('optionalHelp')),...keys.map(k=>div('muted',t(k))),row(b(t('close'),()=>dialog.close())));if(!dialog.open)dialog.showModal()}
function settingsListIcon(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'20',height:'20',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 const shapes={workspace:'M3 5h18v14H3ZM3 9h18M6 7h.1M9 7h.1',assign:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M19 8v6m-3-3h6',language:'M3 5h12M9 3v2M5 8c2 5 5 7 9 9M13 5c-1 6-5 10-10 12M14 21l4-10 4 10M16 17h4',theme:'M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z',folder:'M3 7V5h6l2 2h10v13H3Z',shield:'M12 3 21 7v5c0 5-5 8-9 10-4-2-9-5-9-10V7ZM8 12l3 3 5-5',backup:'M3 6a9 3 0 1 0 18 0 9 3 0 1 0-18 0ZM3 6v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0',restore:'M3 12a9 9 0 1 1 3 7M3 5v7h7',trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7'};
 const p=document.createElementNS(ns,'path');p.setAttribute('d',shapes[name]);svg.append(p);return svg
}
function settingsListRow(icon,title,detail,control){return div('settings-list-row',div('settings-list-icon',settingsListIcon(icon)),div('settings-list-title',el('strong',{},title),detail),div('settings-list-control',control))}
function settingsListSelect(key,values){const label=t(key==='lang'?'language':key),s=el('select',{'aria-label':label,onchange:e=>mutate('settings',{patch:{[key]:e.target.value}}).catch(err)},...values.map(x=>{const [v,l]=Array.isArray(x)?x:[x,t(x)];return el('option',{value:v},l)}));s.value=data.settings[key];return s}
function liteSettings(){
 const languages=[['de','Deutsch'],['en','English'],['tr','Türkçe'],['auto',t('auto')]];
 const storageState=small(t(folderState==='ready'?'storageReady':folderState==='permission'?'storagePermission':'storageMissing'));
 const storageActions=div('settings-list-buttons',b(t(folderState==='ready'?'settingsChangeFolder':'root'),selectStorage,folderState==='missing'?'primary':''),folderState==='permission'?b(t('permission'),reconnectStorage,'primary'):null);
 const permissions=requiredPermissionsCard(true);
 const auto=el('input',{type:'checkbox',class:'settings-switch',role:'switch','aria-label':t('autoBackupEnabled'),checked:data.settings.autoBackupEnabled!==false,onchange:e=>mutate('settings',{patch:{autoBackupEnabled:e.target.checked}}).catch(err)});
 const backupDetails=div('settings-list-detail',backupStatus.last?small(t('lastBackup')+': '+fmt(backupStatus.last)):null,folderState==='ready'?null:small(t('storageMissing')),backupStatus.error?small(t('backupError')+': '+backupStatus.error):null);
 const trash=el('details',{class:'settings-trash'},el('summary',{},settingsListIcon('trash'),el('strong',{},t('trash')),sp(),small(String(data.trash.length)),el('span',{class:'settings-trash-chevron'},'›')),div('settings-trash-items',...data.trash.map((x,i)=>row(div('spacer',x.item.name||x.item.title||x.kind),small(fmt(x.at)),b(t('restore'),()=>mutate('restoreTrash',{index:i})))),!data.trash.length?small(t('empty')):null));
 return [h(t('settings'),'h1'),div('card settings-list',
 settingsListRow('language',t('language'),null,settingsListSelect('lang',languages)),
 settingsListRow('theme',t('theme'),null,settingsListSelect('theme',['auto','light','dark'])),
 settingsListRow('folder',t('storageSetup'),storageState,storageActions),
 permissions,
 settingsListRow('backup',t('autoBackupEnabled'),backupDetails,auto),
 settingsListRow('restore',t('import'),small(t('plainBackupShortWarning')),b(t('settingsChooseFile'),importBackup)),
 trash)];
}
function viewModeCard(){return card(choiceSetting('viewMode',[['lite',t('viewLite')],['full',t('viewFull')]]),small(t('viewModeHint')))}
function settings(){if(liteMode())return liteSettings();return [viewModeCard(),row(h(t('settings'),'h1'),sp(),b(t('optionalHelp'),showAppHelp,'compact')),card(choiceSetting('lang',[['de','Deutsch'],['en','English'],['tr','Türkçe'],['auto',t('auto')]]),choiceSetting('theme',['auto','light','dark']),choiceSetting('clockMode',[['berlin',t('clockBerlin')],['local',t('clockComputer')]]),choiceSetting('dashboardView',['today','agenda7','week','month','off']),choiceSetting('detail',['same','newTab']),globalThis.CLIENTORA_FIREFOX?null:edgePanelSetting()),reminderSettingsCard(),globalThis.CLIENTORA_FIREFOX?null:card(h(t('hubConnection')),b(t('hubConnectProfile'),()=>pairCompanionDialog())),storageCard(),globalThis.CLIENTORA_FIREFOX?firefoxAutofillCard():profileAutofillCard(),sitePermissionCard(),globalThis.CLIENTORA_FIREFOX?card(h(t('googleCalendar')),null):googleCalendarCard(),globalThis.CLIENTORA_FIREFOX?card(h(t('files')),null):card(h(t('files')),choiceSetting('downloads',['auto','manual','off']),checkboxSetting('relative')),card(h(t('demoTitle')),b(t('demoAdd'),async()=>{if(!confirm(t('demoConfirm')))return;await mutate('demo',{});try{await syncClientFolders()}catch(e){toast(e.message)}render()})),card(h(t('templates')),b(t('manageTemplates'),()=>navigate('templates')),b(t('actTypes'),()=>navigate('activityTypes'))),defaultFieldsCard(),customerReportsCard(),autoBackupCard(),card(h(t('backup')),small(t('folderWarning')),small(t('vaultLocalWarning')),row(b(t('import'),importBackup))),card(h(t('trash')),...data.trash.map((x,i)=>row(div('spacer',x.item.name||x.item.title||x.kind),small(fmt(x.at)),b(t('restore'),()=>mutate('restoreTrash',{index:i})))))]}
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
 const storage=folderState==='ready'?null:div('document-storage-repair',small(t(folderState==='missing'?'storageMissing':'storagePermission')),row(folderState==='missing'?b(t('root'),selectStorage,'compact'):b(t('permission'),reconnectStorage,'compact'),folderState!=='missing'?b(t('root'),selectStorage,'compact'):null));
 const out=div('card compact-file-manager',div('document-file-heading',h(t('files')),sp(),sectionTemplateButton(c,'files'),documentAction('folderOpen',t('openFileManager'),()=>openNativeFolder(c,[...path])),documentAction('refresh',t('refresh'),render)),storage,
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
function fileActions(c,parent,entry){dialog.replaceChildren(h(entry.name),row(globalThis.CLIENTORA_FIREFOX&&entry.handle.kind==='directory'?null:b(t('rename'),async()=>{const n=prompt(t('rename'),entry.name);if(n&&n!==entry.name){const actual=await FS.copy(entry.handle,parent,n);if(actual!==n){toast(actual)}await parent.removeEntry(entry.name,{recursive:entry.handle.kind==='directory'});dialog.close();render()}}),entry.handle.kind==='directory'?b(t('openFileManager'),()=>openNativeFolder(c,[...path,entry.name])):b(t('openOriginal'),()=>openNativeFile(c,entry)),entry.handle.kind==='file'&&canPreview(entry.name)?b(t('browserPreview'),()=>preview(entry)):null,...(liteMode()?[]:[b(t('addToTemplate'),()=>entry.handle.kind==='directory'?templatePicker('folders',{name:entry.name}):fileTemplatePicker(entry))]),b(t('copy'),()=>chooseDest(c,entry,parent,false)),globalThis.CLIENTORA_FIREFOX&&entry.handle.kind==='directory'?null:b(t('move'),()=>chooseDest(c,entry,parent,true)),globalThis.CLIENTORA_FIREFOX&&entry.handle.kind==='directory'?null:b(t('remove'),async()=>{if(confirm(t('confirm'))){await parent.removeEntry(entry.name,{recursive:entry.handle.kind==='directory'});await api('history',{cid:c.id,text:'Datei entfernt: '+entry.name});dialog.close();render()}},'danger'),b(t('cancel'),()=>dialog.close())));dialog.showModal()}
async function chooseDest(c,entry,parent,move){const root=await FS.client(c,true);const dests=[{name:'/',handle:root}];async function scan(h,p){for await(const [n,child] of h.entries())if(child.kind==='directory'){if(entry.handle.kind==='directory'&&await child.isSameEntry(entry.handle))continue;dests.push({name:p+'/'+n,handle:child});await scan(child,p+'/'+n)}}await scan(root,'');form(t(move?'move':'copy'),[field('folder','text','0',dests.map((d,i)=>[String(i),d.name]))],async v=>{const target=dests[Number(v.folder)].handle;if(await target.isSameEntry(parent)&&move)throw Error('Same folder');await FS.copy(entry.handle,target);if(move)await parent.removeEntry(entry.name,{recursive:entry.handle.kind==='directory'});render()})}
let credentialDraft=null;
function activeCredentialDraft(c,x,revision,epoch){const d=credentialDraft;return d&&d.cid===c.id&&d.id===x.id&&d.revision===revision&&d.epoch===epoch?d:null}
function vaultView(c){
 if(!Vault.key){if(Vault.modeOf(data.vault)==='master')return card(h(t('credentials')),small(t('vaultLegacyNotice')),b(t('vaultLegacyConvert'),()=>form(t('vaultLegacyConvert'),[small(t('vaultDisableWarning')),field('legacyPassword','password')],async v=>{await mutate('vaultMode',{revision:Vault.revisionOf(data.vault),mode:'local',oldPassword:v.legacyPassword});toast(t('saved'))}),'primary'));return card(h(t('credentials')),small(t('vaultLocalUnavailable')),b(t('refresh'),()=>refresh(),'primary'))}
 const content=div('credential-list'),revision=Vault.revision,epoch=Vault.epoch;
 (async()=>{try{
  const entries=await Promise.all(c.credentials.map(async x=>({x,secret:await Vault.decrypt(x,c.id),trust:await credentialFillTrust(c,x)})));const tab=isPanel?await currentWorkspaceTab(c).catch(()=>null):null;
  if(!content.isConnected||!Vault.key||Vault.revision!==revision||Vault.epoch!==epoch||current()?.id!==c.id||section!=='credentials')return;
  content.replaceChildren(...entries.map(({x,secret,trust})=>credentialCard(c,x,secret,revision,epoch,tab,trust)),!entries.length?empty():el('span',{}));
 }catch(e){if(content.isConnected)content.replaceChildren(small(e.message))}})();
 return div('card credential-vault',div('credential-vault-heading',h(t('credentials')),b('+ '+t('add'),()=>newCredential(c),'primary')),small(c.name),content);
}
function credentialIcon(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'17',height:'17',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 const path=d=>{const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p)};
 if(name==='copy'){path('M8 8h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10a2 2 0 0 1 1-2Z');path('M16 8V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3')}
 else if(name==='globe'){path('M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0');path('M2 12h20M12 2c5 5 5 15 0 20M12 2c-5 5-5 15 0 20')}
 else if(name==='edit'){path('M12 20h9');path('M16.5 3.5a2.1 2.1 0 0 1 3 3L9 17l-4 1 1-4Z')}
 else{path('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z');const circle=document.createElementNS(ns,'circle');for(const [k,v] of Object.entries({cx:'12',cy:'12',r:'3'}))circle.setAttribute(k,v);svg.append(circle);if(name==='eyeOff')path('M3 3l18 18')}
 return svg;
}
function credentialIconButton(name,label,fn){
 return el('button',{type:'button',class:'credential-icon',title:label,'aria-label':label,onclick:()=>Promise.resolve().then(fn).catch(err)},credentialIcon(name));
}
function credentialCard(c,x,secret,revision,epoch,tab=null,trust=null){
 const ensure=()=>{if(!Vault.key||Vault.revision!==revision||Vault.epoch!==epoch||current()?.id!==c.id||section!=='credentials')throw Error('vaultChanged');Vault.touch()};
 const copy=async value=>{ensure();await navigator.clipboard.writeText(String(value));toast(t('clipboardCopied'))};
 const masked='••••••••••••',value=el('span',{class:'credential-password'},masked);
 let shown=false,timer;
 const setToggle=()=>{const label=t(shown?'vaultHide':'vaultShow');toggle.replaceChildren(credentialIcon(shown?'eyeOff':'eye'));toggle.title=label;toggle.setAttribute('aria-label',label);toggle.setAttribute('aria-pressed',String(shown))};
 const hide=()=>{shown=false;value.textContent=masked;setToggle();clearTimeout(timer)};
 const toggle=credentialIconButton('eye',t('vaultShow'),()=>{try{ensure();if(shown){hide();return}shown=true;value.textContent=secret.password;setToggle();timer=setTimeout(hide,20000)}catch(e){hide();err(e)}});toggle.setAttribute('aria-pressed','false');
 const draft=activeCredentialDraft(c,x,revision,epoch);if(draft)return credentialInlineEditor(c,x,draft,ensure);
 const startEdit=(previous=null)=>{ensure();hide();credentialDraft={cid:c.id,id:x.id,revision,epoch,expectedCipher:x.cipher,original:{password:secret.password,passwordHistory:credentialPasswordHistory(secret,secret.password)},values:{title:secret.title||'',origin:secret.origin||'',user:secret.user||'',password:previous?.password??secret.password??''},saving:false};render()};
 const edit=credentialIconButton('edit',t('edit'),()=>startEdit());
 const history=credentialPasswordHistory(secret,secret.password);
 const historyBox=el('details',{class:'credential-history'},el('summary',{title:t('credentialHistoryHint')},t('credentialHistory')+' ('+history.length+'/5)'),history.length?div('credential-history-list',...history.map((entry,i)=>{
  const old=el('span',{class:'credential-password'},masked);let visible=false,timeout;
  const conceal=()=>{visible=false;old.textContent=masked;reveal.replaceChildren(credentialIcon('eye'));reveal.setAttribute('aria-pressed','false');clearTimeout(timeout)};
  const reveal=credentialIconButton('eye',t('vaultShowHide'),()=>{ensure();if(visible){conceal();return}visible=true;old.textContent=entry.password;reveal.replaceChildren(credentialIcon('eyeOff'));reveal.setAttribute('aria-pressed','true');timeout=setTimeout(conceal,20000)});reveal.setAttribute('aria-pressed','false');
  return div('credential-history-item',small(t('credentialPreviousPassword')+' '+(i+1)+(entry.changedAt?' · '+fmt(entry.changedAt):'')),div('credential-line',div('credential-value',old),reveal,credentialIconButton('copy',t('clipboardCopy'),()=>copy(entry.password)),b(t('restore'),()=>{startEdit(entry);toast(t('credentialHistoryDraft'))},'compact')))
 })):small(t('credentialHistoryEmpty')));
 const actions=[b(t('fillForgetTrust'),async()=>{ensure();await chrome.storage.local.remove(credentialTrustKey(c,x));await refresh();toast(t('saved'))}),b('×',async()=>{ensure();if(confirm(t('confirm'))){await mutate('remove',{cid:c.id,kind:'credentials',itemId:x.id});await chrome.storage.local.remove(credentialTrustKey(c,x))}},'danger')];
 return div('credential-entry credential-list-item',div('credential-heading',div('credential-site-mark',credentialIcon('globe')),div('credential-site',el('strong',{title:secret.title||secret.origin},secret.title||secret.origin),el('small',{title:secret.origin},String(secret.origin||'').replace(/^https:\/\/(?:www\.)?/i,''))),div('credential-heading-actions',edit,panelMenu(actions))),
 div('credential-line credential-user-line',div('credential-value',el('span',{title:t('user'),'aria-label':t('user')+': '+(secret.user||'—')},secret.user||'—')),credentialIconButton('copy',t('user')+' · '+t('clipboardCopy'),()=>copy(secret.user))),
 div('credential-line credential-password-line',div('credential-value',value),toggle,credentialIconButton('copy',t('password')+' · '+t('clipboardCopy'),()=>copy(secret.password))),
 div('credential-footer',historyBox,isPanel?loginFillButton(c,x,secret,tab,trust,'compact credential-fill',ensure):null));
}
function normalizeCredentialInput(v,previous=null){
 const url=new URL(String(v.origin||'').trim());if(url.protocol!=='https:'||url.username||url.password)throw Error('HTTPS required for credentials');
 if(!v.password)throw Error('Password required');
 return {title:String(v.title||'').trim()||url.hostname,origin:url.origin,user:String(v.user||''),password:v.password,passwordHistory:credentialPasswordHistory(previous,v.password)};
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
 return div('credential-entry credential-editing',el('strong',{},t('edit')),conflict?small(t('credentialEditConflict')):null,title.label,origin.label,user.label,div('credential-edit-field',small(t('password')),div('credential-line',password.input,eye)),generate,historyBox,row(cancel,save));
}
async function newCredential(c){
 let secret={};const epoch=Vault.epoch,revision=Vault.revision;
 if(isPanel)try{const tab=await currentWorkspaceTab(c);secret={origin:tab.origin,user:c.email||''}}catch{}
 if(!Vault.key||Vault.epoch!==epoch||Vault.revision!==revision||current()?.id!==c.id||section!=='credentials')return;
 if(isPanel&&await api('context',{windowId:wid})!==c.id)return;
 if(!Vault.key||Vault.epoch!==epoch||Vault.revision!==revision||current()?.id!==c.id)return;
 credentialForm(c,null,secret);
}
function credentialForm(c,x,secret={}){
 const pass=field('password','password',secret.password||''),input=pass.querySelector('input');
 const generate=el('button',{type:'button',class:'compact',onclick:()=>{input.value=generateClientPassword(20);input.type='text'}},t('vaultGenerate'));
 const reveal=credentialIconButton('eye',t('vaultShowHide'),()=>{input.type=input.type==='password'?'text':'password';reveal.replaceChildren(credentialIcon(input.type==='password'?'eye':'eyeOff'))});
 form(t('credentials'),[field('title','text',secret.title||''),field('origin','url',secret.origin||''),field('user','text',secret.user||''),pass,row(generate,reveal)],async v=>{
  if(isPanel&&(current()?.id!==c.id||await api('context',{windowId:wid})!==c.id))throw Error('Workspace mismatch');
  const vaultRevision=Vault.revision,record=await Vault.encrypt(normalizeCredentialInput(v),c.id);
  await mutate(x?'update':'add',{cid:c.id,kind:'credentials',itemId:x?.id,item:record,vaultRevision});
 });
}
function credentialTrustKey(c,x){return 'clientora-fill-trust:'+c.id+':'+x.id}
async function credentialFillTrust(c,x){
 const key=credentialTrustKey(c,x);return (await chrome.storage.local.get(key))[key]||null;
}
function isTrustedLogin(secret,tab,trust){
 if(!tab?.origin?.startsWith('https://'))return false;
 return tab.origin===secret.origin||trust?.source===secret.origin&&Array.isArray(trust.targets)&&trust.targets.includes(tab.origin);
}
async function rememberLoginTarget(c,x,secret,tab){
 const old=await credentialFillTrust(c,x),targets=old?.source===secret.origin&&Array.isArray(old.targets)?old.targets:[];
 await chrome.storage.local.set({[credentialTrustKey(c,x)]:{source:secret.origin,targets:[...new Set([tab.origin,...targets])].slice(0,20)}});
}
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
function loginFillButton(c,x,secret,tab,trust,cls='compact',guard=()=>{}){
 const requestPermission=fillPermissionFor(tab);
 const button=el('button',{type:'button',class:cls,onclick:async()=>{
  try{
   guard();
   if(!tab)throw Error(t('formHttps'));
   if(!Vault.key)throw Error('Vault locked');
   const revision=Vault.revision,epoch=Vault.epoch;
   const ensure=()=>{guard();if(!Vault.key||Vault.revision!==revision||Vault.epoch!==epoch||current()?.id!==c.id||current()?.credentials.find(r=>r.id===x.id)?.cipher!==x.cipher)throw Error('vaultChanged')};
   const perform=async(permission,remember=false)=>{
    if(!await permission)throw Error(t('fillPermissionDenied'));
    const now=await currentWorkspaceTab(c);ensure();
    if(now.id!==tab.id||now.origin!==tab.origin)throw Error(t('fillTabChanged'));
    if(remember){await rememberLoginTarget(c,x,secret,tab);trust=await credentialFillTrust(c,x);const latest=await currentWorkspaceTab(c);ensure();if(latest.id!==tab.id||latest.origin!==tab.origin)throw Error(t('fillTabChanged'))}
    const result=await chrome.scripting.executeScript({target:{tabId:tab.id},func:fillLoginFields,args:[tab.origin,secret.user,secret.password,'both']});
    const outcome=result?.[0]?.result;
    if(!outcome?.user&&!outcome?.password)throw Error(t(outcome?.reason==='ambiguous'?'fillAmbiguous':'formFieldMissing'));
    Vault.touch();toast(t(outcome.user&&outcome.password?'fillBothDone':outcome.user?'fillUserDone':'fillPasswordDone'));
   };
   if(isTrustedLogin(secret,tab,trust)){
    // Reuse existing browser grants; request directly from this click if needed.
    ensure();await perform(requestPermission());return;
   }
   const now=await currentWorkspaceTab(c);ensure();if(now.id!==tab.id||now.origin!==tab.origin)throw Error(t('fillTabChanged'));
   const submit=el('button',{type:'button',class:'primary',onclick:async()=>{
    try{ensure();submit.disabled=true;await perform(requestPermission(),true);if(dialog.open)dialog.close();render()}catch(e){submit.disabled=false;err(e)}
   }},t('fill'));
   dialog.replaceChildren(h(t('fill')),small(c.name),div('credential-target',small(t('fillTargetOrigin')),el('strong',{},tab.origin)),small(t('fillSavedOrigin')+' '+secret.origin),small(t('fillTrustOnceWarning')),row(sp(),b(t('cancel'),()=>dialog.close()),submit));
   if(!dialog.open)dialog.showModal();
  }catch(e){err(e)}
 }},t('fill'));
 return button;
}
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
function render(){if(!data)return;normalizeLiteRoute();if(isPanel&&!dialog.open&&!credentialDraft)panelRefreshPending=false;fileGeneration++;const c=current();if(credentialDraft&&(!Vault.key||Vault.epoch!==credentialDraft.epoch||Vault.revision!==credentialDraft.revision||c?.id!==credentialDraft.cid||section!=='credentials'||!c.credentials.some(x=>x.id===credentialDraft.id)))credentialDraft=null;const nav=el('nav',{},...(liteMode()?litePages():['dashboard','clients','calendar','tasks','reminders','siteLibrary','templates','settings']).map(k=>b(t(k),()=>navigate(k),!cid&&(page===k||(liteMode()?k==='clients':k==='dashboard')&&page==='documentStatus'||k==='settings'&&page==='activityTypes')?'active':'')));const search=el('input',{placeholder:t('search'),value:query,style:'max-width:280px',oninput:e=>{query=e.target.value;if(cid){cid=null;page='clients';history.replaceState(null,'',location.pathname)}if(page!=='clients'&&page!=='dashboard'&&page!=='siteLibrary')page='clients';const focused=e.target;render();const next=$('#global-search');next?.focus();next?.setSelectionRange(focused.selectionStart,focused.selectionEnd)}});search.id='global-search';const head=el('header',{},el('span',{class:'brand'},isPanel?'◈ Clientora':'◈ '+(globalThis.CLIENTORA_FIREFOX?'Clientora':browserBrand())),!isPanel?nav:null,sp(),!isPanel?search:null,isPanel&&c?el('button',{type:'button',class:'panel-hide',title:t('hidePanel'),'aria-label':t('hidePanel'),onclick:()=>hideClientPanel(c).catch(err)},globalThis.CLIENTORA_FIREFOX?'‹':'›'):null);let content;if(isPanel&&!c)content=card(t('noContext'),globalThis.CLIENTORA_FIREFOX?null:b(t('hubConnectProfile'),()=>pairCompanionDialog(),'primary'),b(t(liteMode()?'clients':'dashboard'),()=>openManagementFromPanel(null)));else if(c)content=detailView(c);else if(page==='dashboard')content=dashboard();else if(page==='documentStatus')content=documentDashboard();else if(page==='clients')content=liteMode()?liteDashboard():[h(t('clients'),'h1'),clientsList()];else if(page==='calendar')content=[calendar(),globalThis.CLIENTORA_FIREFOX?null:googleCalendarCard(true)];else if(page==='tasks'||page==='reminders')content=allItems(page);else if(page==='siteLibrary')content=siteLibraryView();else if(page==='templates')content=templatesView();else if(page==='activityTypes')content=actTypesView();else content=settings();if(isPanel&&!c&&globalThis.CLIENTORA_FIREFOX){content=card(small(t('panelOutsideWorkspace')),b(t('hidePanel'),()=>browser.sidebarAction.close()),b(t(liteMode()?'clients':'dashboard'),()=>openManagementFromPanel(null)));}if(isPanel&&c){renderPanelShell(globalThis.CLIENTORA_FIREFOX?null:head,content[0],content.slice(1),JSON.stringify([cid,section]));return}app.classList.remove('panel-shell');panelScrollKey=null;app.replaceChildren(...(isPanel&&globalThis.CLIENTORA_FIREFOX?[]:[head]),div('wrap',!isPanel&&!cid&&page!=='settings'&&['missing','permission'].includes(folderState)?storageCard():null,!isPanel&&!cid&&!liteMode()?el('div',{id:'due-reminder-host'},overdueReminderBanner()):null,content));revealFocusedTask()}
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
function installDialogDismiss(){let outsideDown=false;const outside=e=>{if(e.target!==dialog)return false;const r=dialog.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom};const busy=()=>!!dialog.querySelector('form button[type=submit]:disabled');dialog.addEventListener('pointerdown',e=>{outsideDown=outside(e)});dialog.addEventListener('click',e=>{if(outsideDown&&outside(e)&&dialog.open&&!busy())dialog.close();outsideDown=false});dialog.addEventListener('pointercancel',()=>{outsideDown=false});dialog.addEventListener('cancel',e=>{if(busy())e.preventDefault()});dialog.addEventListener('close',()=>{outsideDown=false;if(dialog.open)return;dialog.replaceChildren();if(isPanel&&panelRefreshPending&&!credentialDraft){panelRefreshPending=false;render()}})}
async function init(){installDialogDismiss();installTaskHighlightDismiss();document.title=isPanel?'Clientora':browserBrand();if(globalThis.CLIENTORA_FIREFOX&&!isPanel)document.addEventListener('click',e=>{if(e.isTrusted)browser.sidebarAction.close().catch(()=>{})},{capture:true});if(!globalThis.CLIENTORA_FIREFOX&&await initCompanionView())return;const w=await chrome.windows.getCurrent();wid=w.id;cid=isPanel?await api('context',{windowId:wid}):dashboardRoute();if(isPanel)section='credentials';let pending=null;if(!isPanel&&cid?.startsWith('template-site:')){pending=await api('pendingTemplateSite',{token:cid.slice(14)});cid=null;page='templates';history.replaceState(null,'',location.pathname)}await refresh();if(isPanel){chrome.tabs.onActivated.addListener(info=>{if(info.windowId===wid){panelBrowserChanged().catch(err)}});chrome.tabs.onUpdated.addListener((id,change,tab)=>{if(tab.windowId===wid&&tab.active&&(change.url||change.status==='complete')){panelBrowserChanged().catch(err)}})}await readEdgePermission();await readStorageStatus();if(!isPanel){try{if(folderState==='ready')await syncClientFolders()}catch(e){console.warn('Clientora folder access:',e.message)}}render();if(pending&&!liteMode())templatePicker('sites',pending);scheduleBackup();chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.data){refresh().catch(err);scheduleBackup()}if(area==='local'&&changes.clientoraGoogleCalendar)refresh().catch(err);if(isPanel&&globalThis.CLIENTORA_FIREFOX&&area==='local'&&changes.clientoraFirefoxContainers)panelBrowserChanged().catch(err);if(isPanel&&!globalThis.CLIENTORA_FIREFOX&&area==='session'&&changes.windows)panelBrowserChanged().catch(err)});window.addEventListener('hashchange',()=>{if(!isPanel){cid=dashboardRoute();render()}});matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>refresh().catch(err));document.addEventListener('visibilitychange',()=>{if(!document.hidden&&section==='files')render()})}init().catch(err);setInterval(()=>{const host=document.getElementById('due-reminder-host');if(host&&data){const next=overdueReminderBanner();host.replaceChildren(...(next?[next]:[]))}},30000);

function customLabel(x){return t(x.label)}
function fieldTypeChoices(){return ['text','textarea','date','number','email','tel','url'].map(x=>[x,t('type_'+x)])}
function fieldDefinitionForm(title,callback,withValue=false){const type=field('fieldType','text','text',fieldTypeChoices()),value=div('cp-definition-value',field('fieldValue','textarea'));if(withValue)type.querySelector('select').addEventListener('change',e=>{const old=value.querySelector('[name=fieldValue]')?.value||'',kind=e.target.value;value.replaceChildren(field('fieldValue',cpIsType(kind)?kind:'textarea',old))});form(title,[field('fieldName'),type,...(withValue?[value,field('makeDefault','text','no',[['no',t('no')],['yes',t('yes')]])]:[])],v=>callback({label:v.fieldName,type:v.fieldType,value:v.fieldValue},v.makeDefault==='yes'))}
function defaultFieldsCard(){return card(row(h(t('defaultFields')),sp(),b('+ '+t('newField'),()=>fieldDefinitionForm(t('newField'),item=>mutate('fieldDefaultAdd',{item})))),...data.defaultFields.map(x=>row(div('spacer',customLabel(x),' · ',small(t('type_'+x.type))),b('×',()=>{if(confirm(t('removeDefaultConfirm')))return mutate('fieldDefaultRemove',{fieldId:x.id})},'danger'))))}
const liteDocumentClosed=new Set();
function liteDocumentsView(c){const details=el('details',{class:'card lite-document-status',id:'lite-document-status',...(!liteDocumentClosed.has(c.id)?{open:''}:{}),ontoggle:e=>{if(!e.currentTarget.isConnected)return;if(e.currentTarget.open)liteDocumentClosed.delete(c.id);else liteDocumentClosed.add(c.id)}},el('summary',{},t('liteDocumentStatus')),documentsView(c,true));return div('lite-documents-layout',details,fileView(c))}
function documentsView(c,embedded=false){
 const statuses=['missing','requested','received','verified'],title=embedded?t('liteDocumentStatus'):customerSectionLabel('documents');
 const add=()=>form(title,[field('title'),field('description','textarea'),field('status','text','missing',statuses)],v=>mutate('add',{cid:c.id,kind:'documents',item:{title:v.title,description:v.description,status:statuses.includes(v.status)?v.status:'missing'}}));
 const items=c.documents.map(x=>{
  const status=statuses.includes(x.status)?x.status:'missing';
  const select=el('select',{class:'document-status-select doc-status-'+status,'aria-label':t('status')+': '+x.title,onchange:e=>mutate('update',{cid:c.id,kind:'documents',itemId:x.id,item:{status:e.target.value}}).catch(err)},...statuses.map(s=>el('option',{value:s},t('shortDocument_'+s))));select.value=status;
  const actions=[b(t('edit'),()=>form(title,[field('title','text',x.title),field('description','textarea',x.description||'')],v=>mutate('update',{cid:c.id,kind:'documents',itemId:x.id,item:v}))),...(liteMode()?[]:[b(t('addToTemplate'),()=>templatePicker('documents',x))]),b('×',()=>{if(confirm(t('confirm')))return mutate('remove',{cid:c.id,kind:'documents',itemId:x.id})},'danger')];
  return div('document-status-row',div('document-status-name',el('strong',{},x.title),x.description?small(x.description):null),select,panelMenu(actions));
 });
 return div('card compact-document-status',div('document-status-toolbar',embedded?null:h(title),sp(),sectionTemplateButton(c,'documents'),b('+ '+t('add'),add,'primary compact')),div('document-status-grid',...items,!items.length?empty():null));
}

function templateOptions(){return data.templates.map(x=>[x.id,x.name])}

function scheduleFields(){return [field('templateDays','number',1),field('templateTime','time','09:00')]}
function templatePicker(kind,item,initial=[]){
 if(!data.templates.length){toast(t('newTemplate'));return}
 const picker=templateMultiPicker(data.templates,initial);let fields=[picker.node];
 if(kind==='sites'){let u=new URL(item.url);u.username='';u.password='';u.search='';u.hash='';fields.push(field('title','text',item.title||u.hostname),field('origin','url',u.href),siteStartupField(item.openOnStartup),small(t('genericLinkHint')))}
 else if(['tasks','documents','notes','events','reminders'].includes(kind)){fields.push(field('title','text',item.title),small(t('genericLinkHint')));if(kind==='notes')fields.push(field('description','textarea',''),small(t('genericNoteHint')));if(kind==='events'||kind==='reminders')fields.push(...scheduleFields())}
 form(t('addToTemplate'),fields,v=>mutate('templateEntry',{tids:picker.ids(true),kind,item:kind==='sites'?{title:v.title,url:v.origin,openOnStartup:v.openOnStartup==='yes'}:kind==='notes'?{title:v.title,description:v.description}:kind==='events'||kind==='reminders'?{title:v.title,days:v.templateDays,time:v.templateTime}:kind==='tasks'||kind==='documents'?{title:v.title}:item}));
}
async function copyTemplateAssetBatch(tids,file){
 // Copy each blank file into its own template directory, preserving existing files.
 // Register completed copies even if a later filesystem operation fails.
 const entries=[];let failure=null;
 for(const tid of tids){try{const name=await FS.addTemplateFile(tid,file);entries.push({tid,name})}catch(e){failure=e;break}}
 if(entries.length)await mutate('templateAssetBatch',{entries});
 if(failure)throw Error(t('templateAssetPartial')+' ('+entries.length+'/'+tids.length+'): '+failure.message);
}
function fileTemplatePicker(entry){
 if(!data.templates.length){toast(t('newTemplate'));return}
 const picker=templateMultiPicker(data.templates);
 form(t('addToTemplate'),[picker.node,field('fileTemplateMode','text','documents',[['documents',t('checklistOnly')],['assets',t('copyBlankFile')]]),field('title','text',entry.name),small(t('genericLinkHint'))],async v=>{
 const tids=picker.ids(true);
 if(v.fileTemplateMode==='documents'){await mutate('templateEntry',{tids,kind:'documents',item:{title:v.title}});return}
 if(!confirm(t('blankFileWarning')))return;
 await copyTemplateAssetBatch(tids,await entry.handle.getFile());
 });
}

const templateScopeList=['fields','documents','tasks','notes','sites','files','events','reminders'];
function scopeLabel(scope){return t(scope==='fields'?'customerInfo':scope)}
function scopeCount(tpl,scope){return scope==='files'?(tpl.folders?.length||0)+(tpl.assets?.length||0):(tpl[scope]?.length||0)}
function localDateInput(){return clockDayKey()}
function sectionTemplateButton(c,scope){if(liteMode())return null;return b(t('applyTemplate')+' · '+scopeLabel(scope),()=>applyTemplateForm(c,scope),'compact')}
function applyTemplateForm(c,scope='all'){
 const candidates=data.templates.filter(tpl=>scope==='all'?templateScopeList.some(k=>scopeCount(tpl,k)):scopeCount(tpl,scope));
 if(!candidates.length){toast(t('noSectionTemplates'));return}
 const picker=templateMultiPicker(candidates,[],scope),summary=div('muted'),date=field('templateStartDate','date',localDateInput());
 const update=()=>{const selected=candidates.filter(x=>picker.ids().includes(x.id)),kinds=templateScopeList.filter(k=>(scope==='all'||k===scope)&&selected.some(tpl=>scopeCount(tpl,k)));
 summary.replaceChildren(...kinds.map(k=>div('',scopeLabel(k)+': '+selected.reduce((n,tpl)=>n+scopeCount(tpl,k),0))));
 date.hidden=!kinds.some(k=>k==='events'||k==='reminders');date.style.display=date.hidden?'none':''};
 picker.onChange(update);update();
 form(scope==='all'?t('applyTemplate'):t('applyTemplate')+' · '+scopeLabel(scope),[picker.node,summary,date],async v=>{
  const updated=await mutate('templateApply',{cid:c.id,tids:picker.ids(true),scope,baseDate:v.templateStartDate});
  if(scope==='all'||scope==='files')try{if(await FS.get())await FS.client(updated)}catch(e){toast(e.message)}
  render();
 });
}
function createTemplateForm(){form(t('newTemplate'),[field('name')],v=>mutate('template',{item:{name:v.name}}))}
function templateAddForm(tpl,kind){
 const picker=templateMultiPicker(data.templates,[tpl.id]);
 const save=item=>mutate('templateEntry',{tids:picker.ids(true),kind,item});
 let fields=[];
 let submit;
 if(kind==='fields'){fields=[field('fieldName'),field('fieldType','text','text',fieldTypeChoices())];submit=v=>save({label:v.fieldName,type:v.fieldType})}
 else if(kind==='sites'){fields=[field('title'),field('origin','url'),siteStartupField(),small(t('genericLinkHint'))];submit=v=>save({title:v.title,url:v.origin,openOnStartup:v.openOnStartup==='yes'})}
 else if(kind==='folders'){fields=[field('name')];submit=v=>save({name:v.name})}
 else if(kind==='assets'){
  const input=el('input',{type:'file',required:'required'});fields=[el('label',{},t('templateFiles'),input),small(t('blankFileWarning'))];
  submit=async()=>{const tids=picker.ids(true),file=input.files?.[0];if(!file)throw Error(t('templateFileRequired'));if(!confirm(t('blankFileWarning')))return;await copyTemplateAssetBatch(tids,file)};
 }
 else if(kind==='notes'){fields=[field('title'),field('description','textarea'),small(t('genericNoteHint'))];submit=v=>save({title:v.title,description:v.description})}
 else if(kind==='events'||kind==='reminders'){fields=[field('title'),...scheduleFields()];submit=v=>save({title:v.title,days:v.templateDays,time:v.templateTime})}
 else{fields=[field('title')];submit=v=>save({title:v.title})}
 form(t('addToTemplate'),[picker.node,...fields],submit);
}
function templatesView(){return [row(h(t('templates'),'h1'),sp(),b('+ '+t('newTemplate'),createTemplateForm,'primary')),...data.templates.map(tpl=>card(row(h(tpl.name),sp(),b(t('edit'),()=>form(t('edit'),[field('name','text',tpl.name)],v=>mutate('templateRename',{tid:tpl.id,name:v.name})))),...['fields','documents','sites','tasks','notes','events','reminders','folders','assets'].map(kind=>div('',row(el('strong',{},t(kind==='fields'?'customFields':kind==='folders'?'folder':kind==='assets'?'templateFiles':kind)),sp(),b('+ '+t('add'),()=>templateAddForm(tpl,kind))),...tpl[kind].map((x,i)=>row(div('spacer',kind==='folders'?x:kind==='fields'?customLabel(x):kind==='assets'?x.name:x.title,kind==='sites'?small(x.url):kind==='events'||kind==='reminders'?small('+'+x.days+' '+t('templateDaysShort')+' · '+x.time):kind==='notes'&&x.description?small(x.description):null),b('×',()=>{if(confirm(t('confirm')))return mutate('templateRemoveEntry',{tid:tpl.id,kind,index:i})},'danger')))))))]}

const customerFieldDrafts=new Map();
async function changeArchive(c,archive){
 if(archive&&!confirm(t('archiveConfirm')))return;
 await mutate(archive?'archiveClient':'reactivateClient',{cid:c.id});
 toast(t(archive?'archivedMessage':'reactivatedMessage'));
}
function fieldDraft(c){if(!customerFieldDrafts.has(c.id))customerFieldDrafts.set(c.id,new Map());return customerFieldDrafts.get(c.id)}
function fieldOptions(c,x){
 const saved=data.defaultFields.some(y=>y.label.trim().normalize('NFKC').toLowerCase()===x.label.trim().normalize('NFKC').toLowerCase());
 dialog.replaceChildren(h(customLabel(x)),div('field-menu',small(t(saved?'alreadyDefault':'notDefault')),saved?b(t('removeDefault'),async()=>{if(!confirm(t('removeDefaultConfirm')))return;await mutate('fieldDefaultRemove',{label:x.label});dialog.close();toast(t('saved'))}):b(t('saveDefault'),async()=>{await mutate('fieldDefault',{cid:c.id,fieldId:x.id});dialog.close();toast(t('saved'))}),...(liteMode()?[]:[b(t('addToTemplate'),()=>templatePicker('fields',x))]),b(t('remove'),async()=>{if(!confirm(t('removeLocalFieldConfirm')))return;await mutate('fieldRemove',{cid:c.id,fieldId:x.id});fieldDraft(c).delete(x.id);dialog.close();render()},'danger'),b(t('cancel'),()=>dialog.close())));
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
 return card(row(h(t('customerInfo')),sp(),!isPanel?b(t('liteMoreSettings'),()=>editClient(c),'compact'):null),frm)
}
function panelCustomFields(c){
 const fields=(c.fields||[]).filter(x=>String(x.value??'').trim()!=='');
 if(!fields.length)return null;
 return card(h(t('customFields')),...fields.map(x=>div('panel-custom-field',div('panel-custom-field-text',small(customLabel(x)),el('span',{},String(x.value))),credentialIconButton('copy',customLabel(x)+' · '+t('clipboardCopy'),async()=>{if(current()?.id!==c.id||section!=='customerInfo'||await api('context',{windowId:wid})!==c.id||current()?.id!==c.id||section!=='customerInfo')throw Error('Workspace mismatch');await navigator.clipboard.writeText(String(x.value));toast(t('clipboardCopied'))}))));
}
function customerInfoView(c){
 if(isPanel&&liteMode())return [liteBasicInfo(c),panelCustomFields(c)];
 const rows=[['name',c.name],['email',c.email],['phone',c.phone],['street',c.street],['postalCode',c.postalCode],['city',c.city],['country',c.country],['tags',c.tags],['custom',c.info]];
 const drafts=fieldDraft(c);const save=el('button',{type:'button',class:'primary compact',disabled:!drafts.size,onclick:async()=>{save.disabled=true;const submitted=[...drafts].map(([id,value])=>({id,value}));try{await api('fieldValues',{cid:c.id,values:submitted});for(const x of submitted)if(drafts.get(x.id)===x.value)drafts.delete(x.id);await refresh();toast(t('saved'))}catch(e){save.disabled=false;err(e)}}},t('save'));
 const fields=c.fields.map(x=>{
  const value=drafts.has(x.id)?drafts.get(x.id):(x.value??'');
  const attrs={'aria-label':customLabel(x),placeholder:t('enterFieldValue'),oninput:e=>{const v=e.target.value;if(v===String(x.value??''))drafts.delete(x.id);else drafts.set(x.id,v);save.disabled=!drafts.size;pending.textContent=drafts.size?t('unsavedFields'):''}};
  const control=cpIsType(x.type)?cpPicker(x.type,{...attrs,value}):x.type==='textarea'?el('textarea',attrs,value):el('input',{...attrs,type:x.type,value});
  const more=el('button',{type:'button',class:'field-more',title:t('fieldOptions'),'aria-label':t('fieldOptions')+': '+customLabel(x),onclick:()=>fieldOptions(c,x)},'⋯');
  const copy=customerCopyButton(c,customLabel(x),()=>drafts.has(x.id)?drafts.get(x.id):x.value);control.addEventListener('input',()=>{copy.disabled=!String(drafts.has(x.id)?drafts.get(x.id):x.value??'').trim()});return div('customer-field-row customer-custom-copy-row',el('span',{class:'customer-field-label'},customLabel(x)),control,copy,more);
 });
 const pending=el('span',{class:'muted','aria-live':'polite'},drafts.size?t('unsavedFields'):'');
 return [liteMode()?liteBasicInfo(c):card(row(h(t('customerInfo')),sp(),sectionTemplateButton(c,'fields'),b(t('edit'),()=>editClient(c),'primary compact')),div('customer-info-list',...rows.map(([k,v])=>div('customer-info-row',el('span',{class:'customer-field-label'},t(k)),el('span',{class:'customer-info-value'},v||'—'))))),
 card(row(h(t('customFields')),sp(),b('+ '+t('newField'),()=>fieldDefinitionForm(t('newField'),(item,def)=>mutate('fieldAdd',{cid:c.id,item,defaultField:def}),true),'compact'),save),div('customer-field-list',...fields),div('field-save-status',pending)),
 liteMode()?null:card(row(h(t('appliedTemplates')),sp(),b(t('applyTemplate'),()=>applyTemplateForm(c))),...c.templateIds.map(id=>row(div('spacer',data.templates.find(x=>x.id===id)?.name||id,div('muted',(c.templateSections?.[id]||[]).map(scopeLabel).join(' · '))))),!c.templateIds.length?empty():null)];
}


function nativeDocumentAllowed(name){return /\.(docx|doc|odt|rtf|pdf|xlsx|xls|ods|pptx|ppt|odp|txt|csv|png|jpe?g|gif|webp|bmp|tiff?)$/i.test(name)}
async function openNativeFolder(c,parts){return nativeOpen(c,()=>FS.path(c,parts),'openFolder')}
async function openNativeFile(c,entry){
 if(!nativeDocumentAllowed(entry.name)){toast(t('unsupportedNativeFile'));return}
 return nativeOpen(c,async()=>entry.handle,'openFile',entry)
}
async function nativeOpen(c,getHandle,action,entry,permission){
 try{
  const granted=permission===undefined?await chrome.permissions.request({permissions:['nativeMessaging']}):permission;
  if(!granted)throw Error(t('nativePermissionDenied'));
  const handle=await getHandle(),root=await FS.root(),relative=await root.resolve(handle);
  if(!relative||!['Kunden','Musteriler'].includes(relative[0])||relative[1]!==c.folder||action==='openFile'&&relative.length<3)throw Error(t('nativeWrongFolder'));
  const marker=await FS.nativeFolderMarker(root);
  const result=await chrome.runtime.sendNativeMessage('com.clientora.filemanager',{action,marker,parts:relative});
  if(!result?.ok)throw Error(result?.error||'No response from helper');
  if(dialog.open)dialog.close();
 }catch(e){
  if(e?.name==='AbortError')return;
  dialog.replaceChildren(h(t('nativeSetup')),small(t('nativeHelpUpdated')),small(t('nativeError')+': '+localError(String(e.message||e))),el('label',{},t('extensionId'),el('input',{value:chrome.runtime.id,readonly:'readonly'})),b(t('setupPackages'),()=>chrome.tabs.create({url:'https://github.com/mbkurt06/clientora/releases'})),small(t('setupDevFallback')),el('code',{},'python3 native/install.py'),row(entry&&canPreview(entry.name)?b(t('browserPreview'),()=>preview(entry)):null,b(t('copyId'),async()=>{await navigator.clipboard.writeText(chrome.runtime.id);toast(t('saved'))}),b(t('cancel'),()=>dialog.close())));
  if(!dialog.open)dialog.showModal();
 }
}
function folderDisplay(n){return ({'01_Kimlik_Belgeleri':'01_Ausweisdokumente','02_Basvurular':'02_Anträge','03_Gelen_Belgeler':'03_Eingegangene_Dokumente','04_Gonderilen_Belgeler':'04_Gesendete_Dokumente','05_Indirilenler':'05_Downloads','06_Diger':'06_Sonstiges','Musteriler':'Kunden','Yedekler':'Sicherungen','Sablonlar':'Vorlagen'})[n]||n}
function historyText(v){if(typeof v!=='string')return v;for(const [en,de] of [["Client created","Kunde erstellt"],["Client updated","Kundendaten geändert"],["Client archived","Kunde archiviert"],["Client reactivated","Kunde reaktiviert"],["Client fields updated","Kundenfelder aktualisiert"],["Template applied: ","Vorlage angewendet: "],["Download requested #","Download angefordert #"],["DEMO client created","Demokunde erstellt"],["Folder created: ","Ordner erstellt: "],["File added: ","Datei hinzugefügt: "],["File removed: ","Datei entfernt: "]])if(v.startsWith(en))return de+v.slice(en.length);const m=/^(tasks|notes|events|reminders|sites|credentials|documents) (add|update|remove)$/.exec(v);return m?t(m[1])+' – '+t(m[2]==='add'?'add':m[2]==='update'?'edit':'remove'):v.replace(/\s\[(missing|requested|received|verified|active|todo|progress|waiting|done|low|normal|high)\]$/,' ['+t(v.match(/\[([^\]]+)\]$/)?.[1])+']')}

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

function googleCalendarCard(onCalendar=false){
 const configured=googleStatus.configured,connected=googleStatus.connected;
 const connect=async()=>{if(!configured)return;if(!confirm(t('googleConsentHint')))return;const granted=await chrome.permissions.request({origins:['https://www.googleapis.com/*']});if(!granted)throw Error(t('googlePermissionMissing'));await api('googleConnect');googleRemote=null;await refresh();toast(t('googleConnected'))};
 const list=async()=>{googleRemote=await api('googleList');render()};
 return card(row(h(t('googleCalendar')),sp(),small(t(connected?'googleConnected':configured?'googleNotConnected':'googleNotConfigured'))),
 !configured?div('',small(t('googleSetupHint')),row(el('input',{value:chrome.runtime.id,readonly:'readonly'}),b(t('copyId'),async()=>{await navigator.clipboard.writeText(chrome.runtime.id);toast(t('saved'))}))):null,
 configured?row(b(t(connected?'googleReconnect':'googleConnect'),connect,'primary'),connected?b(t('googleDisconnect'),async()=>{if(!confirm(t('googleDisconnectHint')))return;await api('googleDisconnect');googleRemote=null;await refresh()}):null):null,
 connected?row(b(t('googleSyncAll'),async()=>{const result=await api('googleSyncAll');googleRemote=null;await refresh();toast(t('googleSynced')+': '+result.ok+' · '+t('googleErrors')+': '+result.errors)}),b(t('googleLoad'),list),b(t('open'),()=>chrome.tabs.create({url:'https://calendar.google.com/'}))):null,
 connected&&googleStatus.lastSync?small(t('googleLastSync')+': '+fmt(googleStatus.lastSync)):null,
 connected&&googleRemote?div('',small(t('googleListRange')),googleRemote.truncated?small(t('googleTruncated')):null,...googleRemote.items.map(x=>row(div('spacer',el('strong',{},x.title),small(x.start?fmt(x.start):'')),x.importable&&active().some(c=>!c.demo)?b(t('googleImportEvent'),()=>form(t('googleImportEvent'),[field('clients','text',active().find(c=>!c.demo).id,active().filter(c=>!c.demo).map(c=>[c.id,c.name]))],async v=>{await mutate('googleImport',{cid:v.clients,remoteId:x.id});googleRemote=await api('googleList');render()})):null)),!googleRemote.items.length?empty():null):null);
}

async function saveCurrentSite(c){
 if(!isPanel||await api('context',{windowId:wid})!==c.id)throw Error('Workspace mismatch');
 const [tab]=await chrome.tabs.query({active:true,windowId:wid});if(globalThis.CLIENTORA_FIREFOX&&await api('context',{windowId:wid,tabId:tab?.id})!==c.id)throw Error('Workspace mismatch');if(!tab?.url||!/^https?:\/\//i.test(tab.url)){toast(t('siteNotSupported'));return}
 const u=new URL(tab.url);u.username='';u.password='';u.search='';u.hash='';
 form(t('saveCurrentSite'),[field('title','text',tab.title||u.hostname),field('origin','url',u.href),siteStartupField(),small(t('saveSitePrivacy')),small(t('libraryAutoHint'))],async v=>{
 const result=await api('workspaceSaveSite',{windowId:wid,cid:c.id,title:v.title,url:v.origin,openOnStartup:v.openOnStartup==='yes'});section='sites';await refresh();toast(t(result.duplicate?'siteAlreadySaved':'saved')+(result.libraryAdded?' · '+t('libraryAutoSaved'):''));
 });
}
const EDGE_ORIGINS=['https://*/*','http://*/*'];
let edgePermissionGranted=false;
async function readEdgePermission(){try{edgePermissionGranted=await chrome.permissions.contains({origins:EDGE_ORIGINS})}catch{edgePermissionGranted=false}return edgePermissionGranted}
chrome.permissions.onAdded?.addListener(()=>readEdgePermission());
chrome.permissions.onRemoved?.addListener(()=>readEdgePermission());
async function enableEdgePanel(){
 // Invoke the browser permission request directly on a real click when needed.
 // Existing grants are reused and do not trigger another permission prompt.
 const granted=edgePermissionGranted||await chrome.permissions.request({origins:EDGE_ORIGINS});
 edgePermissionGranted=!!granted;
 if(!granted){toast(t('edgePermissionDenied'));return false}
 await mutate('settings',{patch:{panelEdge:true}});return true;
}
function edgePanelSetting(){
 return div('',row(el('input',{type:'checkbox',checked:!!data.settings.panelEdge,onchange:async e=>{try{if(e.target.checked){if(!await enableEdgePanel())e.target.checked=false}else await mutate('settings',{patch:{panelEdge:false}})}catch(error){e.target.checked=!!data.settings.panelEdge;err(error)}}}),el('span',{},t('edgePanel'))),small(t('edgePermissionHint')));
}
function edgePermissionDialog(c){
 const allow=el('button',{type:'button',class:'primary',onclick:async()=>{
 allow.disabled=true;try{if(await enableEdgePanel()){if(dialog.open)dialog.close();await hideClientPanel(c)}else allow.disabled=false}catch(e){allow.disabled=false;err(e)}
 }},t('edgeAllow'));
 dialog.replaceChildren(h(t('edgePanel')),small(t('edgePermissionHint')),row(sp(),b(t('cancel'),()=>dialog.close()),allow));
 if(!dialog.open)dialog.showModal();
}
async function hideClientPanel(c){if(globalThis.CLIENTORA_FIREFOX){await browser.sidebarAction.close();return}
 const hasPermission=await readEdgePermission();
 if(!data.settings.panelEdge){if(hasPermission){await api('settings',{patch:{panelEdge:true}});await refresh()}else{edgePermissionDialog(c);return}}
 const result=await api('panelHidden',{windowId:wid,cid:c.id});
 if(!result?.ok){
  if(result?.reason==='edgePermissionDenied'){if(!await readEdgePermission()){edgePermissionDialog(c);return}toast(t('edgeRestricted'));return}
  toast(t(result?.reason||'edgeUnavailable'));return
 }
 if(typeof chrome.sidePanel.close==='function'){try{await chrome.sidePanel.close({windowId:wid});return}catch(e){console.warn('Clientora panel close:',e.message)}}
 toast(t('panelManualClose'));
}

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
function siteLibraryAssignForm(c=null,gid=null,siteId=null,all=false){
 const groups=(data.siteGroups||[]).filter(g=>g.sites.length),clients=active();
 if(!groups.length){toast(t('libraryNoSites'));return}
 if(!c&&!clients.length){toast(t('libraryNoClients'));return}
 const gf=field('libraryGroup','text',groups.some(g=>g.id===gid)?gid:groups[0].id,groups.map(g=>[g.id,g.name+' ('+g.sites.length+')']));
 const select=gf.querySelector('select'),list=div('library-selection');let checks=[];
 const update=(initial=false)=>{
 const group=groups.find(g=>g.id===select.value);
 checks=group.sites.map(x=>({id:x.id,control:el('input',{type:'checkbox',checked:initial&&(all||siteId===x.id)}) ,site:x}));
 list.replaceChildren(...checks.map(({site,control})=>row(control,div('spacer',el('strong',{},site.title),div('muted',site.url)))));
 };
 select.addEventListener('change',()=>update(false));update(true);
 const cf=c?null:field('clients','text',clients[0].id,clients.map(x=>[x.id,x.name]));
 form(t('libraryAssign'),[c?small(c.name):cf,gf,row(b(t('librarySelectAll'),()=>checks.forEach(x=>x.control.checked=true)),b(t('librarySelectNone'),()=>checks.forEach(x=>x.control.checked=false))),list],async v=>{
 const ids=checks.filter(x=>x.control.checked).map(x=>x.id);
 if(!ids.length)throw Error(t('siteLibrarySelect'));
 const result=await mutate('siteLibraryAssign',{cid:c?.id||v.clients,gid:select.value,siteIds:ids});
 toast(t('libraryAdded')+': '+result.added+' · '+t('librarySkipped')+': '+result.skipped);
 });
}

async function writeCustomerReports(c=null){
 if(folderState!=='ready'){await FS.root(true);await readStorageStatus()}
 const result=await FS.customerReports(true,c?.id||null);await readStorageStatus();render();
 toast(t('reportCreated')+': '+result.written+(result.errors?' · '+t('backupError')+': '+result.errors:''));
}
function customerReportsCard(c=null){
 const status=c?customerReportStatus.clients[c.id]||{}:customerReportStatus;
 const enabled=data.settings.customerReports!==false;
 return card(row(h(t('customerReports')),sp(),small(t(enabled?'reportEnabled':'reportDisabled'))),
 
 status.last?small(t('lastBackup')+': '+fmt(status.last)):null,
 status.error?div('muted',t('backupError')+': '+status.error):null,
 !c?checkboxSetting('customerReports'):null,
 row(b(t('reportNow'),()=>writeCustomerReports(c),'primary'),
 c?b(t('reportFolder'),async()=>{const dir=await FS.client(c,true);await dir.getDirectoryHandle('Kundenakte',{create:true});await openNativeFolder(c,['Kundenakte'])}):null));
}

/* Compact panel: keep text independent from action buttons. */
function panelMenu(actions){
 const trigger=el('button',{type:'button',class:'panel-more','aria-label':t('fieldOptions'),title:t('fieldOptions'),onclick:()=>{
  const menu=div('field-menu',...actions.map(action=>{const label=action.textContent;return b(label==='×'?t('remove'):label,()=>{dialog.close();action.click()},action.classList.contains('danger')?'danger':'')}));
  dialog.replaceChildren(h(t('fieldOptions')),menu,b(t('cancel'),()=>dialog.close()));if(!dialog.open)dialog.showModal()
 }},'⋯');return trigger;
}
async function openManagementFromPanel(c){if(globalThis.CLIENTORA_FIREFOX){try{await browser.sidebarAction.close()}catch(e){console.warn('Clientora sidebar:',e.message)}}return chrome.tabs.create({url:chrome.runtime.getURL('index.html')+(c?'#'+c.id:'')})}
function panelDetail(c){
 const tabs=liteMode()?liteSections():['general','customerInfo','tasks','notes','activities','documents','files','events','reminders','calendar','sites','credentials','history'];
 const labels={general:'panelOverview',formData:'formData',customerInfo:'panelCustomerInfo',documents:'panelChecklist',sites:'panelSites',credentials:'panelCredentials'};
 const select=el('select',{class:'panel-section-select',id:'panel-section-select','aria-label':t('section'),onchange:e=>{section=e.target.value;if(section==='files')path=['Dokumente'];filter='all';render()}},...tabs.map(k=>el('option',{value:k},liteMode()?customerSectionLabel(k):t(labels[k]||k))));
 select.value=section;

 return [div('panel-client-heading',el('h1',{class:'client-color-title panel-customer-name',style:'--client-color:'+clientColorHex(c)},el('button',{type:'button',title:t('open')+' · '+t('customerInfo'),'aria-label':t('open')+' · '+c.name,onclick:()=>openManagementFromPanel(c).catch(err)},c.name)),!c.archived?b('+ '+t('saveCurrentSite'),()=>saveCurrentSite(c),'primary panel-save-site'):null,div('panel-section-picker',el('label',{class:'panel-section-label',for:'panel-section-select'},t('section')),select)),
 c.archived?div('archive-notice',t('archiveNotice')):null,
 liteMode()?customerHeaderMetrics(c):null,
 section==='general'?panelOverview(c):section==='customerInfo'?customerInfoView(c):section==='activities'?activitiesView(c):section==='documents'?documentsView(c):section==='files'?(liteMode()?liteDocumentsView(c):fileView(c)):section==='credentials'?vaultView(c):section==='calendar'?calendar(c):section==='history'?card(h(t('history')),...data.history.filter(x=>x.cid===c.id).map(x=>div('row panel-item',div('spacer',historyText(x.text),small(fmt(x.at)))))):collection(c,section)];
}
function panelOverview(c){
 const go=k=>{section=k;filter='all';if(k==='files')path=['Dokumente'];render()};
 return [b(t('openClientVault')+' · '+c.credentials.length,()=>go('credentials'),'primary panel-vault-shortcut'),div('panel-metrics',...documentMetricButtons([c],()=>go('documents')),...['tasks','notes','events','reminders'].map(k=>el('button',{type:'button',onclick:()=>go(k)},el('strong',{},k==='tasks'||k==='reminders'?openItems(c,k).length:c[k].length),small(t(k==='sites'?'panelSites':k))))),collection(c,'tasks'),collection(c,'notes')];
}
async function currentWorkspaceTab(c){
 if(!isPanel||c.archived||await api('context',{windowId:wid})!==c.id)throw Error('Workspace mismatch');
 const [tab]=await chrome.tabs.query({windowId:wid,active:true});
 if(!tab?.url||!/^https:\/\//i.test(tab.url))throw Error(t('formHttps'));if(globalThis.CLIENTORA_FIREFOX&&await api('context',{windowId:wid,tabId:tab.id})!==c.id)throw Error('Workspace mismatch');
 return {id:tab.id,origin:new URL(tab.url).origin};
}
function matchingCredentials(entries,origin){return entries.filter(({secret,trust})=>isTrustedLogin(secret,{origin},trust))}
function clientFormData(c){
 const host=div('panel-login-data'),dataRows=[['name',c.name],['email',c.email],['phone',c.phone],['street',c.street],['postalCode',c.postalCode],['city',c.city],['country',c.country]].filter(([,v])=>v);
 const details=el('details',{class:'panel-form-details'},el('summary',{},t('formContact')), ...dataRows.map(([key,value])=>div('panel-data-row',div('spacer',small(t(key)),el('div',{},value)),credentialIconButton('copy',t('clipboardCopy'),async()=>{if(await api('context',{windowId:wid})!==c.id)throw Error('Workspace mismatch');await navigator.clipboard.writeText(String(value));toast(t('saved'))},'compact'))));
 if(c.archived)return card(h(t('formData')),small(t('archiveNotice')));
 (async()=>{
 try{
  const tab=await currentWorkspaceTab(c);
  const email=c.email?div('panel-data-row',div('spacer',small(t('email')),el('div',{},c.email)),credentialIconButton('copy',t('clipboardCopy'),async()=>{await currentWorkspaceTab(c);await navigator.clipboard.writeText(c.email);toast(t('saved'))},'compact'),formFillButton(c,tab,'email',c.email)):null;
  if(!host.isConnected)return;
  host.replaceChildren(small(tab.origin),...(email?[email]:[]));
  if(!Vault.key){host.append(small(t('formVaultLocked')),b(t('unlock'),()=>{section='credentials';render()},'compact'));return}
  const entries=matchingCredentials(await Promise.all(c.credentials.map(async x=>({x,secret:await Vault.decrypt(x,c.id),trust:await credentialFillTrust(c,x)}))),tab.origin);
  if(!host.isConnected||!Vault.key||current()?.id!==c.id)return;
  host.append(...entries.map(({x,secret,trust})=>div('panel-login-entry',el('strong',{},secret.title),small(secret.user),row(formFillButton(c,tab,'username',secret.user,true),formFillButton(c,tab,'password',secret.password,true),loginFillButton(c,x,secret,tab,trust)))));if(!entries.length)host.append(small(t('formNoLogin')));
 }catch(e){if(host.isConnected)host.replaceChildren(small(t('formHttps')))}
 })();
 return card(h(t('formData')),host,details);
}
function formFillButton(c,tab,kind,value,requiresVault=false){
 const label=kind==='password'?'formFillPassword':kind==='username'?'formFillUser':'fill';const revision=Vault.revision,epoch=Vault.epoch,requestPermission=fillPermissionFor(tab);
 return el('button',{type:'button',class:'compact',onclick:async()=>{
 try{
  if(requiresVault&&(!Vault.key||Vault.revision!==revision||Vault.epoch!==epoch))throw Error('vaultChanged');
  // Ask for host access from the direct user gesture. Only send a value after
  // validating the exact active origin and the assigned customer again.
  const granted=await requestPermission();
  if(!granted)throw Error('Permission denied');
  const now=await currentWorkspaceTab(c);if(now.id!==tab.id||now.origin!==tab.origin||requiresVault&&(!Vault.key||Vault.revision!==revision||Vault.epoch!==epoch))throw Error('Workspace changed');
  const result=await chrome.scripting.executeScript({target:{tabId:tab.id},func:fillLoginFields,args:[tab.origin,kind==='password'?'':value,kind==='password'?value:'',kind]});
  const outcome=result?.[0]?.result;if(!outcome?.user&&!outcome?.password)throw Error(t(outcome?.reason==='ambiguous'?'fillAmbiguous':'formFieldMissing'));if(requiresVault)Vault.touch();toast(t(outcome.password?'fillPasswordDone':'fillUserDone'));
 }catch(e){err(e)}
 }},t(label));
}
function fillSingleClientField(origin,kind,value){
 if(location.origin!==origin||location.protocol!=='https:'||!['email','username','password'].includes(kind)||typeof value!=='string'||!value)return false;
 const eligible=e=>e instanceof HTMLInputElement&&!e.disabled&&!e.readOnly&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&e.getAttribute('autocomplete')!=='new-password';
 const selectors={email:'input[type=email],input[autocomplete=email]',username:'input[autocomplete=username],input[type=email],input[autocomplete=email],input[name=username],input[name=login]',password:'input[type=password]'};
 const fields=[...document.querySelectorAll(selectors[kind])].filter(eligible);
 // Do not guess among several fields. Filling is explicitly requested by the user.
 const field=fields.includes(document.activeElement)?document.activeElement:fields.length===1?fields[0]:null;
 if(!field||(kind!=='password'&&field.type==='password'))return false;
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
 setter.call(field,value);field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));return true;
}
function requiredPermissionsCard(compact=false){
 const permission=globalThis.CLIENTORA_FIREFOX?{permissions:['privacy'],origins:['https://*/*']}:{origins:['https://*/*']},status=small(t('permissionUnknown'));
 const setup=el('button',{type:'button',class:'primary',onclick:async()=>{try{if(!await chrome.permissions.request(permission)){toast(t('fillPermissionDenied'));return}if(globalThis.CLIENTORA_FIREFOX){const setting=chrome.privacy?.services?.passwordSavingEnabled;if(setting){const info=await setting.get({});if(info.value&&['controllable_by_this_extension','controlled_by_this_extension'].includes(info.levelOfControl))await setting.set({value:false})}}}catch(e){err(e)}finally{await update()}}},t('requiredPermissions'));
 async function update(){try{const granted=await chrome.permissions.contains(permission);if(!granted){status.textContent=t('requiredPermissionsPending');setup.disabled=false;return}const passwordOff=!globalThis.CLIENTORA_FIREFOX||(await chrome.privacy.services.passwordSavingEnabled.get({})).value===false;status.textContent=t(passwordOff?'requiredPermissionsReady':'requiredPermissionsPartial');setup.disabled=passwordOff}catch{status.textContent=t('permissionUnknown');setup.disabled=false}}
 update();if(compact)return settingsListRow('shield',t('requiredPermissions'),status,setup);return div('card settings-compact-card',h(t('requiredPermissions')),div('settings-compact-line',div('settings-compact-text',small(t('requiredPermissionsShort')),status),setup))
}
function sitePermissionCard(){
 const permission={origins:['https://*/*']},status=small(t('permissionUnknown'));
 const allow=b(t('sitePermissionAllow'),async()=>{try{if(await chrome.permissions.request(permission))toast(t('saved'));else toast(t('fillPermissionDenied'))}finally{await update()}},'primary');
 const revoke=b(t('sitePermissionRevoke'),async()=>{if(!confirm(t('sitePermissionRevokeConfirm')))return;await chrome.permissions.remove(permission);await update()});
 async function update(){try{const granted=await chrome.permissions.contains(permission);status.textContent=t(granted?'sitePermissionAll':'sitePermissionIndividual');allow.disabled=granted;revoke.disabled=!granted}catch{status.textContent=t('permissionUnknown');revoke.disabled=true}}
 update();return card(h(t('sitePermissionTitle')),small(t('sitePermissionHint')),status,row(allow,revoke),b(t('refresh'),update,'compact'));
}
function firefoxAutofillCard(){
 const status=small(t('permissionUnknown')),permission={permissions:['privacy']};
 const disable=b(t('ffPasswordDisable'),async()=>{
  if(!await chrome.permissions.request(permission)){await update();return}
  const setting=chrome.privacy?.services?.passwordSavingEnabled;
  if(!setting){toast(t('permissionUnknown'));return}
  const info=await setting.get({});
  if(!['controllable_by_this_extension','controlled_by_this_extension'].includes(info.levelOfControl)){toast(t('profileAutofillManaged'));await update();return}
  if(!await setting.set({value:false}))toast(t('profileAutofillManaged'));
  await update();
 },'primary');
 const restore=b(t('ffPasswordRestore'),async()=>{
  if(!await chrome.permissions.contains(permission))return;
  const setting=chrome.privacy?.services?.passwordSavingEnabled;
  if(setting&&(await setting.get({})).levelOfControl==='controlled_by_this_extension')await setting.clear({});
  await update();
 });
 async function update(){
  restore.disabled=true;disable.disabled=false;
  try{if(!await chrome.permissions.contains(permission)){status.textContent=t('permissionUnknown');return}
   const info=await chrome.privacy.services.passwordSavingEnabled.get({});
   status.textContent=t(info.value?'ffPasswordOn':'ffPasswordOff');disable.disabled=!info.value||!['controllable_by_this_extension','controlled_by_this_extension'].includes(info.levelOfControl);restore.disabled=info.levelOfControl!=='controlled_by_this_extension';
  }catch{status.textContent=t('permissionUnknown')}
 }
 update();return card(h(t('profileAutofill')),status,row(disable,restore),b(t('refresh'),update,'compact'));
}
function profileAutofillCard(){
 const status=small(t('profileAutofillUnknown')),toggle=el('button',{type:'button',class:'primary',onclick:()=>{
 const yes=el('button',{type:'button',class:'primary',onclick:async()=>{
 try{
  if(!await chrome.permissions.request({permissions:['privacy']}))return;
  const setting=chrome.privacy.services.autofillAddressEnabled,info=await setting.get({});
  if(!['controllable_by_this_extension','controlled_by_this_extension'].includes(info.levelOfControl)){toast(t('profileAutofillManaged'));return}
  await setting.set({value:false,scope:'regular'});dialog.close();await update();toast(t('saved'));
 }catch(e){err(e)}
 }},t('profileDisableAddress'));
 dialog.replaceChildren(h(t('profileAutofill')),small(t('profileDisableConfirm')),row(sp(),b(t('cancel'),()=>dialog.close()),yes));if(!dialog.open)dialog.showModal();
 }},t('profileDisableAddress'));
 const restore=b(t('profileRestoreAddress'),async()=>{if(!await chrome.permissions.contains({permissions:['privacy']}))return;await chrome.privacy.services.autofillAddressEnabled.clear({scope:'regular'});await update();toast(t('saved'))});
 async function update(){try{if(!await chrome.permissions.contains({permissions:['privacy']})){status.textContent=t('profileAutofillUnknown');restore.disabled=true;return}const info=await chrome.privacy.services.autofillAddressEnabled.get({});status.textContent=t(info.value?'profileAutofillOn':'profileAutofillOff');restore.disabled=info.levelOfControl!=='controlled_by_this_extension'}catch{status.textContent=t('profileAutofillUnknown')}}
 update();return card(h(t('profileAutofill')),status,row(toggle,restore),row(b(t('profileAddressSettings'),()=>chrome.tabs.create({url:'chrome://settings/addresses'})),b(t('profilePasswordSettings'),()=>chrome.tabs.create({url:'chrome://password-manager/settings'}))));
}


function templateMultiPicker(candidates,initial=[],scope=null){
 const picked=new Set(initial),listeners=[],checks=[];
 const title=el('strong',{},t('templates')),count=small('');
 const update=()=>{count.textContent=t('templateSelected')+': '+checks.filter(x=>x.box.checked).length+' / '+checks.length;listeners.forEach(fn=>fn())};
 for(const tpl of candidates){
  const box=el('input',{type:'checkbox',checked:picked.has(tpl.id),onchange:update});
  checks.push({id:tpl.id,box});
 }
 const node=div('template-multi-picker',title,row(b(t('librarySelectAll'),()=>{for(const x of checks)x.box.checked=true;update()},'compact'),b(t('librarySelectNone'),()=>{for(const x of checks)x.box.checked=false;update()},'compact')),div('template-choice-list',...checks.map(({box},i)=>{const tpl=candidates[i];return el('label',{class:'template-choice'},box,div('',el('strong',{},tpl.name),scope?small(scope==='all'?templateScopeList.filter(k=>scopeCount(tpl,k)).map(k=>scopeLabel(k)+': '+scopeCount(tpl,k)).join(' · '):String(scopeCount(tpl,scope))+' '+scopeLabel(scope)):null))}),!checks.length?small(t('noSectionTemplates')):null),count);
 update();
 return {node,ids(required=false){const ids=checks.filter(x=>x.box.checked).map(x=>x.id);if(required&&!ids.length)throw Error(t('templateSelectRequired'));return ids},onChange(fn){listeners.push(fn)}};
}

async function openNativeNotificationSettings(){
 try{
  // Permission request starts directly from this explicit user action.
  if(!await chrome.permissions.request({permissions:['nativeMessaging']})){toast(t('nativePermissionDenied'));return}
  const result=await chrome.runtime.sendNativeMessage('com.clientora.filemanager',{action:'notificationSettings'});
  if(!result?.ok)throw Error(result?.error||'Notification settings unavailable');
  toast(t('notificationSettingsOpened'));
 }catch(e){console.warn('Clientora notification settings:',e.message);toast(t('notificationSettingsFallback'))}
}
function notificationCheckbox(key){
 return el('label',{},row(el('input',{type:'checkbox',checked:!!data.settings[key],onchange:async e=>{
  const checked=e.target.checked;e.target.disabled=true;
  try{
   if(key==='backgroundNotifications'&&checked&&!await chrome.permissions.request({permissions:['nativeMessaging']}))throw Error(t('nativePermissionDenied'));
   await mutate('settings',{patch:{[key]:checked}});
  }catch(error){err(error);await refresh().catch(console.warn)}
  finally{e.target.disabled=false}
 }}),t(key)));
}
async function resetBackgroundNotificationSchedule(){
 if(!await chrome.permissions.request({permissions:['nativeMessaging']})){toast(t('nativePermissionDenied'));return}
 try{await mutate('notificationReset',{});toast(t('saved'))}catch(e){err(e)}
}
async function notificationSetup(){
 let platform='unknown';try{platform=(await chrome.runtime.getPlatformInfo()).os}catch{}
 const platformKey={mac:'reminderSetupMac',win:'reminderSetupWindows',linux:'reminderSetupLinux'}[platform]||'reminderSetupOther';
 dialog.replaceChildren(h(t('reminderActivate')),div('',small(t('reminderSetupExplain'))),div('',el('strong',{},data.settings.backgroundNotifications?'Clientora':browserBrand()),div('',t(platformKey))),div('',small(t('reminderSetupFocus'))),row(b(t('notificationOpenSystem'),openNativeNotificationSettings,'primary'),sp(),b(t('reminderSetupDone'),()=>dialog.close())));
 if(!dialog.open)dialog.showModal();
}
function reminderSettingsCard(){
 const status=div('reminder-test-result',small(t('reminderChecking')));
 async function update(){
  try{
   const s=await api('reminderStatus');
   const lines=[small(t(s.permission==='granted'?'reminderPermissionGranted':'reminderPermissionDenied')+' · '+t(s.scheduled?'reminderScheduleOn':'reminderScheduleOff'))];
   if(data.settings.backgroundNotifications){
    lines.push(el('strong',{},t(s.helper?.enabled?'notificationHelperActive':'notificationHelperUnavailable')));
    if(s.helper?.error||s.helperError)lines.push(small(t('notificationHelperIssue')),small(s.helper?.error||s.helperError));
   }
   status.replaceChildren(...lines);
  }catch(e){status.replaceChildren(small(t('reminderStatusUnknown')))}
 }
 const diagnostic=div('reminder-test-result');
 const test=b(t('reminderTest'),async()=>{
  diagnostic.replaceChildren(small(t('reminderChecking')));
  try{
   const result=await api('reminderTest');
   diagnostic.replaceChildren(el('strong',{},t(result.helper?'notificationHelperTestAccepted':'reminderTestAccepted')),small(t(result.helper?'notificationHelperTestHint':result.listed===null?'reminderTestUnknown':result.listed?'reminderTestListed':'reminderTestUnlisted')),small(t(result.helper?'reminderSetupFocus':'reminderTestOSHint')));
  }catch(e){diagnostic.replaceChildren(el('strong',{},t('reminderTestFailed')),small(e.message==='reminderPermissionDenied'?t(e.message):localError(String(e.message||e))))}
  await update();
 },'primary');
 update();
 return card(h(t('notificationSettings')),notificationCheckbox('notificationsEnabled'),notificationCheckbox('notifyAppointments'),notificationCheckbox('notifyTasks'),notificationCheckbox('notifyStandalone'),notificationCheckbox('backgroundNotifications'),status,row(b(t('reminderActivate'),notificationSetup,'primary')),row(test,b(t('refresh'),update)),diagnostic,b(t('notificationResetSchedule'),resetBackgroundNotificationSchedule));
}

async function openIsolatedWorkspace(c,item=null){
 if(c.archived){toast(t('archiveNotice'));return}
 try{
  // Never open customer websites in the dashboard's shared Chrome profile.
  const granted=await chrome.permissions.request({permissions:['nativeMessaging']});
  if(!granted)throw Error(t('nativePermissionDenied'));
  const ping=await chrome.runtime.sendNativeMessage('com.clientora.filemanager',{action:'ping'});
  if(!ping?.ok||!/^0\.1\.(?:3[4-9]|[4-9]\d|\d{3,})$/.test(ping.version||''))throw Error(t('isolatedHelperOld'));
  const root=await FS.root(),handle=await FS.client(c),parts=await root.resolve(handle);
  if(!parts||parts.length!==2||!['Kunden','Musteriler'].includes(parts[0])||parts[1]!==c.folder)throw Error(t('nativeWrongFolder'));
  const marker=await FS.nativeFolderMarker(root),urls=(item?[item]:(c.sites||[]).filter(x=>x.openOnStartup!==false)).map(x=>x.url);
  const message={action:'openProfile',marker,parts,clientId:c.id,urls,openSite:!!item};
  if(new TextEncoder().encode(JSON.stringify(message)).length>65536)throw Error(t('isolatedTooManySites'));
  const result=await chrome.runtime.sendNativeMessage('com.clientora.filemanager',message);
  if(!result?.ok)throw Error(result?.error||t('isolatedHelperOld'));
  toast(t(result.connected?'hubFocusRequested':'isolatedLaunched'));
 }catch(e){
  dialog.replaceChildren(h(t('isolatedProfileTitle')),small(t('isolatedProfileNotice')),small(t('nativeError')+': '+localError(String(e.message||e))),small(t('isolatedSetupHint')),row(b(t('setupPackages'),()=>chrome.tabs.create({url:'https://github.com/mbkurt06/clientora/releases'})),b(t('cancel'),()=>dialog.close())));
  if(!dialog.open)dialog.showModal();
 }
}
function overdueReminderBanner(){
 const due=active().flatMap(c=>(c.reminders||[]).filter(r=>!r.done&&Number.isFinite(r.due)&&r.due-Math.max(0,Number(r.before)||0)*60000<=Date.now()).map(r=>({c,r})));
 if(!due.length)return null;
 return div('reminder-banner',row(div('spacer',el('strong',{},t('reminderPending')+' ('+due.length+')'),small(due.slice(0,3).map(({c,r})=>c.name+' – '+r.title).join(' · '))),b(t('reminders'),()=>{cid=null;page='reminders';filter='all';history.replaceState(null,'',location.pathname);render()})));
}


async function hubNative(message){
 const result=await chrome.runtime.sendNativeMessage('com.clientora.filemanager',message);
 if(!result?.ok)throw Error(result?.error||t('isolatedHelperOld'));return result;
}
async function issueHubCode(c){
 if(c.archived)return;
 if(!await chrome.permissions.request({permissions:['nativeMessaging']}))throw Error(t('nativePermissionDenied'));
 const root=await FS.root(),handle=await FS.client(c),parts=await root.resolve(handle),marker=await FS.nativeFolderMarker(root);
 if(!parts||parts.length!==2||parts[1]!==c.folder)throw Error(t('nativeWrongFolder'));
 // Ask the worker to publish from its authoritative state, not a stale UI copy.
 const binding={marker,parts};
 const existing=(await chrome.storage.local.get('clientoraHubBindings')).clientoraHubBindings||{};
 if(existing[c.id]&&!confirm(t('hubRotateConfirm')))return;
 await chrome.storage.local.set({clientoraHubBindings:{...existing,[c.id]:binding}});
 try{await api('hubPublishView',{cid:c.id,marker,parts})}catch(e){throw Error(e.message)}
 const r=await hubNative({action:'hubPairCode',clientId:c.id,marker,parts});
 const value=el('input',{type:'text',readonly:'readonly',value:r.token});
 dialog.replaceChildren(h(t('hubPairCode')),small(c.name),small(t('hubCodeHint')),value,row(b(t('clipboardCopy'),async()=>{await navigator.clipboard.writeText(r.token);toast(t('clipboardCopied'))}),b(t('cancel'),()=>dialog.close())));
 if(!dialog.open)dialog.showModal();
}
function pairCompanionDialog(){
 const code=el('input',{type:'password',autocomplete:'off',placeholder:t('hubPairCode')});
 const submit=el('button',{type:'button',class:'primary',onclick:async()=>{
  submit.disabled=true;
  try{
   const token=code.value.trim();if(!/^[0-9a-f]{64}$/i.test(token))throw Error(t('hubInvalidCode'));
   if(!await chrome.permissions.request({permissions:['nativeMessaging']}))throw Error(t('nativePermissionDenied'));
   const {data:local}=await chrome.storage.local.get('data');
   if(local?.clients?.some(c=>!c.demo||c.credentials?.length)||local?.trash?.length)throw Error(t('hubRealDataGuard'));
   const {snapshot}=await hubNative({action:'hubGet',token});
   if(snapshot?.archived||!snapshot?.cid)throw Error(t('hubInvalidCode'));
   if(!confirm(t('hubConfirmPair')+' '+snapshot.name)){submit.disabled=false;return}
   await chrome.storage.local.set({clientoraCompanion:{token,cid:snapshot.cid}});
   await api('hubConnect');location.reload();
  }catch(e){submit.disabled=false;err(e)}
 }},t('hubConnectProfile'));
 dialog.replaceChildren(h(t('hubConnection')),small(t('hubPairProfileHint')),code,row(b(t('cancel'),()=>dialog.close()),submit));if(!dialog.open)dialog.showModal();
}
async function initCompanionView(){
 const {clientoraCompanion:binding}=await chrome.storage.local.get('clientoraCompanion');
 if(!binding?.token)return false;
 let selected='general',generation=0,last=null;
 const refresh=async()=>{
  const g=++generation;let snapshot,error;
  try{({snapshot}=await hubNative({action:'hubGet',token:binding.token}));if(snapshot.cid!==binding.cid)throw Error(t('hubInvalidCode'));if(snapshot.archived)throw Error(t('archiveNotice'))}catch(e){error=e.message}
  if(g!==generation)return;
  const fingerprint=JSON.stringify([selected,snapshot,error]);if(fingerprint===last)return;last=fingerprint;
  if(snapshot?.lang)setLang(snapshot.lang);setClientClock(snapshot?.clockMode);
  document.documentElement.dataset.theme=snapshot?.theme==='dark'?'dark':snapshot?.theme==='light'?'light':matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
  const header=el('header',{},el('span',{class:'brand'},isPanel?'◈ Clientora':'◈ '+(globalThis.CLIENTORA_FIREFOX?'Clientora':browserBrand())),sp(),b(t('refresh'),refresh));
  const info=error?card(h(t('hubConnection')),small(error),small(t('hubPairProfileHint'))):renderSnapshot(snapshot);
  if(isPanel&&!error){renderPanelShell(header,div('panel-client-heading',...info.slice(0,5)),info.slice(5),JSON.stringify([snapshot.cid,selected]));return}app.classList.remove('panel-shell');panelScrollKey=null;app.replaceChildren(header,div('wrap',info));
 };
 function renderSnapshot(s){
  const kinds=s.viewMode==='lite'?['general','tasks','documents','sites']:['general','tasks','notes','documents','events','reminders','sites'];
  if(!kinds.includes(selected))selected='general';
  const select=el('select',{class:'panel-section-select','aria-label':t('section'),value:selected,onchange:e=>{selected=e.target.value;refresh()}},...kinds.map(k=>el('option',{value:k},t(k))));select.value=selected;
  const items=s[selected]||[];
  const rows=selected==='general'?[card(h(t('customerInfo')),small(s.email||'—'),small(s.phone||'—'),small(s.address||'—')),div('panel-metrics',...documentMetricButtons([s],()=>{selected='documents';refresh()}),...kinds.slice(1).filter(k=>k!=='documents'&&k!=='sites').map(k=>el('button',{type:'button',onclick:()=>{selected=k;refresh()}},el('strong',{},String(s[k]?.length||0)),small(t(k)))))]:
   [card(h(t(selected)),...items.map(x=>div('row panel-item',div('spacer',selected==='sites'?b(x.title,async()=>{const win=await chrome.windows.getCurrent();return chrome.tabs.create({windowId:win.id,url:x.url,active:true})},'panel-site-link'):el('strong',{},x.title),x.description?div('muted',x.description):null,x.status?small(t(x.status)):null,x.due?small(fmt(x.due)):null,x.url?small(x.url):null,selected==='sites'?small(t(x.openOnStartup===false?'siteStartupOff':'siteStartupOn')):null))),!items.length?empty():null)];
  return [clientColorTitle(s),small('#'+String(s.number??'').padStart(6,'0')),small(t('hubReadOnly')),s.partial?small(t('hubPartial')):null,div('panel-section-picker',el('span',{class:'panel-section-label'},t('section')),select),...rows];
 }
 await api('hubConnect').catch(console.warn);await refresh();setInterval(refresh,3000);
 return true;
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
