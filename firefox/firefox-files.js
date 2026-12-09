/* Adapt the existing file API to the shared native Helper, with scoped local paths. */
async function ffFileMessage(action,extra={}){
 const r=await browser.runtime.sendNativeMessage('com.clientora.profilemanager',{action,...extra});
 if(!r?.ok){const e=Error(r?.error||'Firefox Helper unavailable');if(r?.code)e.name=r.code;throw e}
 return r.file;
}
class FFHandle{
 constructor(root,parts=[],kind='directory',info={}){this.rootPath=root;this.parts=parts;this.kind=kind;this.name=parts.at(-1)||'Clientora-Firefox-Profiles';this.info=info}
 async call(action,extra={}){return ffFileMessage(action,{root:this.rootPath,parts:this.parts,...extra})}
 async queryPermission(){try{const r=await ffFileMessage('fsRoot');return r.root===this.rootPath?'granted':'denied'}catch{return 'denied'}}
 async requestPermission(){return this.queryPermission()}
 async isSameEntry(h){return h instanceof FFHandle&&this.rootPath===h.rootPath&&JSON.stringify(this.parts)===JSON.stringify(h.parts)}
 async resolve(h){if(!(h instanceof FFHandle)||h.rootPath!==this.rootPath||!this.parts.every((x,i)=>h.parts[i]===x))return null;return h.parts.slice(this.parts.length)}
 async child(name,kind,opts={}){if(!validName(name))throw Error('Invalid file name');const h=new FFHandle(this.rootPath,[...this.parts,name],kind);h.info=await h.call(kind==='directory'?'fsMkdir':'fsFile',{create:!!opts.create});return h}
 getDirectoryHandle(name,opts){return this.child(name,'directory',opts)}
 getFileHandle(name,opts){return this.child(name,'file',opts)}
 async *entries(){const items=await this.call('fsList');for(const item of items)yield [item.name,new FFHandle(this.rootPath,[...this.parts,item.name],item.kind,item)]}
 async getFile(){
  const info=await this.call('fsStat');if(info.size>64*1024*1024)throw Error('File exceeds 64 MB');
  let offset=0,parts=[];for(;;){const r=await this.call('fsRead',{offset});const bytes=Uint8Array.from(atob(r.chunk),x=>x.charCodeAt(0));parts.push(bytes);offset+=bytes.length;if(r.done)break;if(!bytes.length||offset>64*1024*1024)throw Error('Invalid file stream')}
  return new File(parts,this.name,{lastModified:info.modified});
 }
 async createWritable(){
  const h=this,upload=await h.call('fsBegin');let offset=0,closed=false;
  return {async write(value){if(closed)throw Error('Closed file');const blob=value instanceof Blob?value:new Blob([value]);if(offset+blob.size>64*1024*1024)throw Error('File exceeds 64 MB');for(let p=0;p<blob.size;p+=24000){const bytes=new Uint8Array(await blob.slice(p,p+24000).arrayBuffer());await h.call('fsChunk',{upload,offset,chunk:backup64(bytes)});offset+=bytes.length}},async close(){if(closed)return;await h.call('fsCommit',{upload});closed=true},async abort(){if(closed)return;closed=true;await h.call('fsAbort',{upload})}};
 }
 async removeEntry(name,opts={}){const h=new FFHandle(this.rootPath,[...this.parts,name]);return h.call('fsRemove',{recursive:!!opts.recursive})}
}
const ffGet=FS.get.bind(FS),ffPut=FS.put.bind(FS);
function ffEncode(v){if(v instanceof FFHandle)return {__clientoraFirefoxHandle:true,root:v.rootPath,parts:v.parts,kind:v.kind,info:v.info};if(v&&v.root instanceof FFHandle)return {...v,root:ffEncode(v.root)};return v}
function ffDecode(v){if(v?.__clientoraFirefoxHandle)return new FFHandle(v.root,v.parts,v.kind,v.info);if(v?.root?.__clientoraFirefoxHandle)return {...v,root:ffDecode(v.root)};return v}
FS.get=async function(key='root'){return ffDecode(await ffGet(key))};
FS.put=async function(v,key='root'){return ffPut(ffEncode(v),key)};
// Permission prompts occur only from explicit user gestures. Existing folder
// bindings are never silently switched to a different Helper configuration.
function ffHelperError(code,message=code){const e=Error(message);e.helperCode=code;return e}
async function ffCheckHelper(ask=false){
 const permission={permissions:['nativeMessaging']};
 if(!await browser.permissions.contains(permission)){
  if(!ask||!await browser.permissions.request(permission))throw ffHelperError('helperPermission');
 }
 let ping;
 try{ping=await browser.runtime.sendNativeMessage('com.clientora.profilemanager',{action:'ping'})}
 catch(e){throw ffHelperError(/no such native application|not found|not installed/i.test(e.message||'')?'helperMissing':'helperConnection',e.message||'Helper connection failed')}
 if(!ping?.ok)throw ffHelperError('helperConnection',ping?.error||'Helper did not respond');
 if(!/^0\.2\.\d+$/.test(ping.version||''))throw ffHelperError('isolatedHelperOld');
 return ping.version;
}
async function ffConfiguredRoot(){
 try{
  const config=await ffFileMessage('fsRoot');
  if(typeof config?.root!=='string'||!config.root)throw Error('Invalid configured folder');
  const root=new FFHandle(config.root);
  const info=await root.call('fsStat');
  if(info?.kind!=='directory')throw Error('Configured folder is not a directory');
  return root;
 }catch(e){throw ffHelperError('helperFolderError',e.message)}
}
FS.connectHelper=async function(ask=false,allowChange=false){
 const version=await ffCheckHelper(ask);
 const root=await ffConfiguredRoot(),saved=await this.get();
 if(saved&&saved.rootPath!==root.rootPath&&!allowChange)throw ffHelperError('helperFolderChanged');
 if(!saved||saved.rootPath!==root.rootPath){
  for(const name of ['Kunden','Sicherungen'])await root.getDirectoryHandle(name,{create:true});
  await this.put(root);
 }
 return {root,version};
};
FS.choose=async function(){return (await this.connectHelper(true,true)).root};
FS.root=async function(ask=false){
 const saved=await this.get();
 if(saved&&await saved.queryPermission()==='granted')return saved;
 return (await this.connectHelper(ask,false)).root;
};
FS.layoutDir=async function(root,german){return root.getDirectoryHandle(german,{create:true})};
FS.entries=async function(h){const list=[];for await(const [name,handle] of h.entries()){const f=handle.info;list.push({name,handle,info:handle.kind==='file'?Math.round(f.size/1024)+' KB · '+new Date(f.modified).toLocaleDateString():''})}return list.sort((a,b)=>a.handle.kind===b.handle.kind?a.name.localeCompare(b.name):a.handle.kind==='directory'?-1:1)};
if(typeof document!=='undefined'&&typeof globalThis.showOpenFilePicker!=='function')globalThis.showOpenFilePicker=({multiple=false}={})=>new Promise((resolve,reject)=>{
 const input=document.createElement('input');input.type='file';input.multiple=multiple;input.style.display='none';document.body.append(input);
 const finish=()=>input.remove();input.addEventListener('change',()=>{const files=[...input.files];finish();if(files.length)resolve(files.map(f=>({getFile:async()=>f})));else reject(new DOMException('Cancelled','AbortError'))},{once:true});
 input.addEventListener('cancel',()=>{finish();reject(new DOMException('Cancelled','AbortError'))},{once:true});input.click();
});
