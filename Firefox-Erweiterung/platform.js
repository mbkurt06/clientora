/* Firefox-only compatibility adapter; never loaded by Chrome. */
globalThis.CLIENTORA_FIREFOX=true;
const chrome=new Proxy(browser,{get(target,key){
 if(key==='sidePanel')return {open:()=>browser.sidebarAction.open(),close:()=>browser.sidebarAction.close(),setPanelBehavior:async()=>{}};
 if(key==='contextMenus')return new Proxy(browser.contextMenus,{get(t,k){if(k==='removeAll')return cb=>browser.contextMenus.removeAll().then(cb).catch(console.warn);return t[k]}});
 if(key==='notifications')return new Proxy(browser.notifications,{get(t,k){if(k==='getPermissionLevel'&&!t[k])return async()=>await browser.permissions.contains({permissions:['notifications']})?'granted':'denied';return t[k]}});
 return target[key];
}});
