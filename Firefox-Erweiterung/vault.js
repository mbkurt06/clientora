/* Local mode is convenience, not protection against access to the Chrome profile. */
const Vault={
 key:null,revision:null,mode:null,timer:null,epoch:0,enc:new TextEncoder(),dec:new TextDecoder(),
 b64:b=>btoa(String.fromCharCode(...new Uint8Array(b))),
 unb64:s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0)),
 modeOf(config){return config?(config.mode==='local'?'local':'master'):null},
 revisionOf(config){return config?.check?.cipher||null},
 async derive(password,salt){const k=await crypto.subtle.importKey('raw',this.enc.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])},
 async encryptWith(key,value,aad='vault'){if(!key)throw Error('Vault locked');const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:this.enc.encode(aad)},key,this.enc.encode(JSON.stringify(value)));return {iv:this.b64(iv),cipher:this.b64(cipher)}},
 async decryptWith(key,record,aad='vault'){if(!key)throw Error('Vault locked');const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:this.unb64(record.iv),additionalData:this.enc.encode(aad)},key,this.unb64(record.cipher));return JSON.parse(this.dec.decode(plain))},
 async openKey(config,password){
  if(!config)throw Error('Vault missing');
  try{
   const key=this.modeOf(config)==='local'?await crypto.subtle.importKey('raw',this.unb64(config.keyMaterial),{name:'AES-GCM'},false,['encrypt','decrypt']):await this.derive(password,this.unb64(config.salt));
   const check=await this.decryptWith(key,config.check);
   if(check.check!=='Clientora-v1')throw Error('Invalid vault');return key;
  }catch{throw Error(this.modeOf(config)==='master'?'Invalid password':'Invalid local vault')}
 },
 async createConfig(mode,password=''){
  let key,config;
  if(mode==='master'){
   if(typeof password!=='string'||password.length<12)throw Error('Minimum 12 characters');
   const salt=crypto.getRandomValues(new Uint8Array(16));key=await this.derive(password,salt);config={mode,salt:this.b64(salt)};
  }else if(mode==='local'){
   const raw=crypto.getRandomValues(new Uint8Array(32));key=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt','decrypt']);config={mode,keyMaterial:this.b64(raw)};
  }else throw Error('Invalid vault mode');
  config.check=await this.encryptWith(key,{check:'Clientora-v1'});return {config,key};
 },
 touch(){clearTimeout(this.timer);if(this.key&&this.mode==='master')this.timer=setTimeout(()=>this.lock(),5*60000)},
 clear(){this.epoch++;this.key=null;clearTimeout(this.timer)},
 lock(){if(this.mode!=='master')return;this.clear();if(typeof dialog!=='undefined'&&dialog.open){dialog.close();dialog.replaceChildren()}if(typeof refresh==='function')refresh()},
 async sync(config){
  const revision=this.revisionOf(config),mode=this.modeOf(config);
  if(revision!==this.revision||mode!==this.mode){this.clear();this.revision=revision;this.mode=mode}
  if(mode==='local'&&!this.key){const epoch=this.epoch,key=await this.openKey(config);if(epoch===this.epoch&&revision===this.revision)this.key=key}
 },
 async encrypt(value,aad='vault'){const key=this.key,epoch=this.epoch;const record=await this.encryptWith(key,value,aad);if(epoch!==this.epoch||key!==this.key)throw Error('Vault changed');this.touch();return record},
 async decrypt(record,aad='vault'){const key=this.key,epoch=this.epoch;const value=await this.decryptWith(key,record,aad);if(epoch!==this.epoch||key!==this.key)throw Error('Vault changed');this.touch();return value},
 async unlock(password,config){const revision=this.revisionOf(config),epoch=this.epoch;if(revision!==this.revision||this.mode!=='master')throw Error('Vault changed');const key=await this.openKey(config,password);if(epoch!==this.epoch||revision!==this.revision)throw Error('Vault changed');this.key=key;this.touch()}
};
function vaultRecords(s){
 const records=[];
 for(const c of s.clients||[])for(const record of c.credentials||[])records.push({cid:c.id,record});
 for(const entry of s.trash||[]){
  if(entry.kind==='credentials')records.push({cid:entry.cid,record:entry.item});
  if(entry.kind==='client')for(const record of entry.item.credentials||[])records.push({cid:entry.item.id,record});
 }
 return records;
}
async function switchVaultMode(s,mode,oldPassword='',newPassword=''){
 if(!['local','master'].includes(mode))throw Error('Invalid vault mode');
 const records=vaultRecords(s),old=s.vault;
 if(old&&Vault.modeOf(old)===mode)return false;
 if(!old&&records.length)throw Error('Vault missing');
 const oldKey=old?await Vault.openKey(old,oldPassword):null;
 const {config,key}=await Vault.createConfig(mode,newPassword);
 const replacements=[];
 for(const {cid,record} of records){
  const plain=await Vault.decryptWith(oldKey,record,cid);
  replacements.push({record,encrypted:await Vault.encryptWith(key,plain,cid)});
 }
 for(const {record,encrypted} of replacements)Object.assign(record,encrypted);
 s.vault=config;return true;
}
function generateClientPassword(length=20){
 if(!Number.isInteger(length)||length<12||length>64)throw Error('Invalid password length');
 const sets=['abcdefghijkmnopqrstuvwxyz','ABCDEFGHJKLMNPQRSTUVWXYZ','23456789','!@#$%&*+-_'];
 const all=sets.join(''),pick=n=>{const b=new Uint8Array(1),limit=256-256%n;do{crypto.getRandomValues(b)}while(b[0]>=limit);return b[0]%n};
 const out=sets.map(s=>s[pick(s.length)]);while(out.length<length)out.push(all[pick(all.length)]);
 for(let i=out.length-1;i>0;i--){const j=pick(i+1);[out[i],out[j]]=[out[j],out[i]]}
 return out.join('');
}

// The password history is inside the same AES-GCM encrypted record, never separate plaintext storage.
function credentialPasswordHistory(previous,nextPassword,now=Date.now()){
 const history=Array.isArray(previous?.passwordHistory)?previous.passwordHistory:[];
 const prior=typeof previous?.password==='string'&&previous.password&&previous.password!==nextPassword?[{password:previous.password,changedAt:now},...history]:history;
 const seen=new Set([nextPassword]),out=[];
 for(const entry of prior){
  if(!entry||typeof entry.password!=='string'||!entry.password||seen.has(entry.password))continue;
  seen.add(entry.password);out.push({password:entry.password,changedAt:Number.isFinite(entry.changedAt)?entry.changedAt:0});
  if(out.length===5)break;
 }
 return out;
}
