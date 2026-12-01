/* Persistent mapping is independent of browser window IDs. Never fall back to default cookies. */
async function ffBindings(){return (await browser.storage.local.get('clientoraFirefoxContainers')).clientoraFirefoxContainers||{}}
async function ffContext(wid,tabId){
 let [active]=await browser.tabs.query({windowId:wid,active:true});
 // Wait for a known blank-tab replacement; never authorize the default store.
 if(tabId==null&&active&&ffPendingTabs.has(active.id)){await ffPendingTabs.get(active.id);[active]=await browser.tabs.query({windowId:wid,active:true})}if(!active||active.incognito||tabId!=null&&active.id!==tabId)return null;
 const bindings=await ffBindings(),matches=Object.keys(bindings).filter(cid=>bindings[cid]===active.cookieStoreId);
 if(matches.length!==1)return null;
 const {data}=await browser.storage.local.get('data');
 return data?.clients?.some(c=>c.id===matches[0]&&!c.archived)?matches[0]:null;
}
async function ffWindowContexts(){
 const out={};for(const w of await browser.windows.getAll({windowTypes:['normal']})){const cid=await ffContext(w.id);if(cid)out[w.id]=cid}return out;
}
function ffContainerAppearance(c){
 const valid=['blue','orange','turquoise','purple','green','red','pink','yellow'];
 return {name:c.name.slice(0,60)+' · '+String(c.number).padStart(6,'0'),color:valid.includes(c.containerColor)?c.containerColor:'blue'};
}
async function ffUpdateAppearance(c,identity){
 const appearance=ffContainerAppearance(c),actual=identity.color==='cyan'?'turquoise':identity.color;
 if((identity.name!==appearance.name||actual!==appearance.color)&&browser.contextualIdentities.update)await browser.contextualIdentities.update(identity.cookieStoreId,appearance);
}
async function ffSyncClientContainers(clients){
 const bindings=await ffBindings();
 for(const c of clients){
  const store=bindings[c.id];if(!store||Object.values(bindings).filter(v=>v===store).length!==1)continue;
  try{const identity=await browser.contextualIdentities.get(store);if(identity?.cookieStoreId===store)await ffUpdateAppearance(c,identity)}catch(e){console.warn('Clientora container appearance:',e.message)}
 }
}
async function ffContainer(c){
 const bindings=await ffBindings();let store=bindings[c.id];
 const appearance=ffContainerAppearance(c);
 if(store&&Object.values(bindings).filter(v=>v===store).length===1){
  try{const identity=await browser.contextualIdentities.get(store);if(identity?.cookieStoreId===store){try{await ffUpdateAppearance(c,identity)}catch(e){console.warn('Clientora container appearance:',e.message)}return store}}catch{}
 }
 const identity=await browser.contextualIdentities.create({...appearance,icon:'briefcase'});
 store=identity?.cookieStoreId;if(!store||!store.startsWith('firefox-container-'))throw Error('Container creation failed');
 await browser.storage.local.set({clientoraFirefoxContainers:{...bindings,[c.id]:store}});return store;
}
async function ffOpenWorkspace(c,s,itemId=null){
 if(c.archived)throw Error('Client archived');
 const store=await ffContainer(c),urls=workspaceURLs(c,true);
 const item=itemId!=null?c.sites.find(x=>x.id===itemId):null;
 const selected=item?workspaceURLs({sites:[item]})[0]:null;
 if(itemId!=null&&!selected)throw Error('Invalid website');
 const tabs=await browser.tabs.query({cookieStoreId:store});const valid=tabs.filter(t=>!t.incognito&&t.cookieStoreId===store);
 if(valid.length){
  const target=selected?valid.find(t=>t.url===selected||t.pendingUrl===selected):null;
  const tab=target||valid.find(t=>t.active)||valid[0],win=await browser.windows.get(tab.windowId);
  await browser.windows.update(win.id,{focused:true,...(win.state==='minimized'?{state:'normal'}:{})});
  if(selected&&!target)await browser.tabs.create({windowId:win.id,cookieStoreId:store,url:selected,active:true});
  else await browser.tabs.update(tab.id,{active:true});
  return win.id;
 }
 // Start with a container about:blank and verify its identity before loading any customer sites.
 const win=await browser.windows.create({type:'normal',focused:true,url:'about:blank',cookieStoreId:store});
 const initial=(await browser.tabs.query({windowId:win.id}))[0];
 if(!initial||initial.cookieStoreId!==store){await browser.windows.remove(win.id);throw Error('Firefox container isolation unavailable')}
 try{
  const list=selected?[selected,...urls.filter(u=>u!==selected)]:urls;
  if(list.length){await browser.tabs.update(initial.id,{url:list[0]});for(const u of list.slice(1))await browser.tabs.create({windowId:win.id,cookieStoreId:store,url:u,active:false})}
  return win.id;
 }catch(e){await browser.windows.remove(win.id).catch(()=>{});throw e}
}

// Only newly created, genuinely blank new-tab pages may be replaced. Firefox
// reports about:blank before ordinary links too, so do not use that as proof.
const ffPendingTabs=new Map();
function ffIsNewTab(t){return t?.url==='about:newtab'&&(!t.pendingUrl||t.pendingUrl==='about:newtab')&&t.cookieStoreId==='firefox-default'&&!t.incognito&&!t.pinned&&t.openerTabId==null&&t.active}
async function ffTabCustomer(wid,excludeId){
 const tabs=(await browser.tabs.query({windowId:wid})).filter(t=>t.id!==excludeId);
 if(!tabs.length||tabs.some(t=>t.incognito))return null;
 const store=tabs[0].cookieStoreId;
 // Mixed or ordinary windows are never automatically changed.
 if(!store?.startsWith('firefox-container-')||tabs.some(t=>t.cookieStoreId!==store))return null;
 const bindings=await ffBindings(),matches=Object.keys(bindings).filter(cid=>bindings[cid]===store);
 if(matches.length!==1)return null;
 const {data}=await browser.storage.local.get('data');
 return data?.clients?.some(c=>c.id===matches[0]&&!c.archived)?{cid:matches[0],store}:null;
}
async function ffOpenPanelSite(c,wid,url){
 if(c.archived||await ffContext(wid)!==c.id)throw Error('Workspace mismatch');
 const bindings=await ffBindings(),store=bindings[c.id];if(!store?.startsWith('firefox-container-')||Object.values(bindings).filter(v=>v===store).length!==1)throw Error('Workspace mismatch');
 const tab=await browser.tabs.create({windowId:wid,cookieStoreId:store,url:'about:blank',active:false});
 try{if(tab.cookieStoreId!==store||tab.windowId!==wid||await ffContext(wid)!==c.id)throw Error('Workspace mismatch');await browser.tabs.update(tab.id,{url,active:true});return tab.id}catch(e){await browser.tabs.remove(tab.id).catch(()=>{});throw e}
}
async function ffNewClientTab(wid,cid){
 if(await ffContext(wid)!==cid)throw Error('Workspace mismatch');
 const bindings=await ffBindings(),store=bindings[cid];
 if(!store?.startsWith('firefox-container-')||Object.values(bindings).filter(v=>v===store).length!==1)throw Error('Workspace mismatch');
 const tab=await browser.tabs.create({windowId:wid,cookieStoreId:store,active:true});
 if(tab.cookieStoreId!==store){await browser.tabs.remove(tab.id).catch(()=>{});throw Error('Firefox container isolation unavailable')}
 return tab.id;
}
async function ffReplaceBlankTab(id,wid){
 let tab;
 // Wait briefly for Firefox to publish the real URL. Never move a loaded site.
 for(let i=0;i<8;i++){
  tab=await browser.tabs.get(id).catch(()=>null);
  if(!tab||tab.windowId!==wid||tab.cookieStoreId!=='firefox-default'||tab.incognito||tab.openerTabId!=null||tab.pinned||!tab.active)return false;
  if(tab.pendingUrl&&!['about:blank','about:newtab'].includes(tab.pendingUrl))return false;
  if(ffIsNewTab(tab))break;
  if(tab.url&&tab.url!=='about:blank')return false;
  await new Promise(resolve=>setTimeout(resolve,50));
 }
 if(!ffIsNewTab(tab))return false;
 const owner=await ffTabCustomer(wid,id);if(!owner)return false;
 const old=await browser.tabs.get(id).catch(()=>null);if(!ffIsNewTab(old)||old.windowId!==wid)return false;
 const fresh=await browser.tabs.create({windowId:wid,index:old.index,cookieStoreId:owner.store,active:false});
 if(fresh.cookieStoreId!==owner.store){await browser.tabs.remove(fresh.id).catch(()=>{});return false}
 // If the user already navigated, keep the original tab; never copy its URL.
 const check=await ffTabCustomer(wid,id),latest=await browser.tabs.get(id).catch(()=>null);
 if(!ffIsNewTab(latest)||latest.windowId!==wid||check?.cid!==owner.cid||check?.store!==owner.store){await browser.tabs.remove(fresh.id).catch(()=>{});return false}
 await browser.tabs.update(fresh.id,{active:true});
 const final=await browser.tabs.get(id).catch(()=>null);
 if(final&&final.windowId===wid&&final.url==='about:newtab'&&(!final.pendingUrl||final.pendingUrl==='about:newtab'))await browser.tabs.remove(id).catch(()=>{});
 return true;
}
browser.tabs.onCreated.addListener(tab=>{
 if(tab.id==null||tab.incognito||tab.cookieStoreId!=='firefox-default'||tab.openerTabId!=null||tab.pinned||tab.url&&!['about:blank','about:newtab'].includes(tab.url))return;
 const pending=ffReplaceBlankTab(tab.id,tab.windowId).catch(e=>{console.warn('Clientora new tab:',e.message);return false});
 ffPendingTabs.set(tab.id,pending);pending.finally(()=>{if(ffPendingTabs.get(tab.id)===pending)ffPendingTabs.delete(tab.id)});
});
browser.contextualIdentities.onRemoved?.addListener(({contextualIdentity})=>{
 if(!contextualIdentity?.cookieStoreId)return;
 run(async()=>{const bindings=await ffBindings();let changed=false;for(const [cid,store] of Object.entries(bindings))if(store===contextualIdentity.cookieStoreId){delete bindings[cid];changed=true}if(changed)await browser.storage.local.set({clientoraFirefoxContainers:bindings})}).catch(console.warn);
});
