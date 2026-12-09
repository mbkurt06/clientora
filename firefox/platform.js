/* Firefox API alias for retained shared API call sites. */
globalThis.CLIENTORA_FIREFOX=true;
const chrome=new Proxy(browser,{get(target,key){
 if(key==='contextMenus')return new Proxy(browser.contextMenus,{get(t,k){if(k==='removeAll')return cb=>browser.contextMenus.removeAll().then(cb).catch(console.warn);return t[k]}});
 return target[key];
}});
