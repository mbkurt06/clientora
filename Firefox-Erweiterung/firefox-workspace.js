/* Persistent mapping is independent of browser window IDs. Never fall back to default cookies. */
async function ffBindings(){return (await browser.storage.local.get('clientoraFirefoxContainers')).clientoraFirefoxContainers||{}}
async function ffContext(wid,tabId){
 const [active]=await browser.tabs.query({windowId:wid,active:true});if(!active||active.incognito||tabId!=null&&active.id!==tabId)return null;
 const bindings=await ffBindings(),matches=Object.keys(bindings).filter(cid=>bindings[cid]===active.cookieStoreId);
 if(matches.length!==1)return null;
 const {data}=await browser.storage.local.get('data');
 return data?.clients?.some(c=>c.id===matches[0]&&!c.archived)?matches[0]:null;
}
async function ffWindowContexts(){
 const out={};for(const w of await browser.windows.getAll({windowTypes:['normal']})){const cid=await ffContext(w.id);if(cid)out[w.id]=cid}return out;
}
async function ffContainer(c){
 const bindings=await ffBindings();let store=bindings[c.id];
 const name=c.name.slice(0,60)+' · '+String(c.number).padStart(6,'0');
 if(store&&Object.values(bindings).filter(v=>v===store).length===1){
  try{const identity=await browser.contextualIdentities.get(store);if(identity?.cookieStoreId===store){if(identity.name!==name&&browser.contextualIdentities.update)try{await browser.contextualIdentities.update(store,{name})}catch(e){console.warn('Clientora container label:',e.message)}return store}}catch{}
 }
 const identity=await browser.contextualIdentities.create({name,color:'blue',icon:'briefcase'});
 store=identity?.cookieStoreId;if(!store||!store.startsWith('firefox-container-'))throw Error('Container creation failed');
 await browser.storage.local.set({clientoraFirefoxContainers:{...bindings,[c.id]:store}});return store;
}
async function ffOpenWorkspace(c,s,itemId=null){
 if(c.archived)throw Error('Client archived');
 const store=await ffContainer(c),urls=workspaceURLs(c);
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

browser.contextualIdentities.onRemoved?.addListener(({contextualIdentity})=>{
 if(!contextualIdentity?.cookieStoreId)return;
 run(async()=>{const bindings=await ffBindings();let changed=false;for(const [cid,store] of Object.entries(bindings))if(store===contextualIdentity.cookieStoreId){delete bindings[cid];changed=true}if(changed)await browser.storage.local.set({clientoraFirefoxContainers:bindings})}).catch(console.warn);
});
