const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const w=fs.readFileSync('worker.js','utf8'),a=fs.readFileSync('app.js','utf8'),v=fs.readFileSync('vault.js','utf8'),panel=fs.readFileSync('profile-panel/panel.js','utf8');
const manager=JSON.parse(fs.readFileSync('firefox/manifest.json')),viewer=JSON.parse(fs.readFileSync('profile-panel/manifest.json'));
assert(!fs.existsSync('manifest.json'),'Do not ship a root Chrome manifest');
const built=JSON.parse(fs.readFileSync('Firefox-Erweiterung/manifest.json','utf8'));
assert.deepEqual(built,manager);assert(!built.background.service_worker);assert(built.background.scripts.length>0);
assert.equal(manager.browser_specific_settings.gecko.id,'clientora-profiles@clientora.local');assert.equal(viewer.browser_specific_settings.gecko.id,'clientora-profile-panel@clientora.local');assert.equal(viewer.action.default_area,'navbar');
for(const m of [manager,viewer]){assert(!m.permissions.includes('scripting'));assert(!m.permissions.includes('contextualIdentities'));assert(!m.permissions.includes('cookies'));assert(!m.optional_permissions.includes('privacy'));assert(!m.host_permissions);assert(!m.optional_host_permissions);assert.equal(m.incognito,'not_allowed')}
assert(!a.includes('passwordSavingEnabled'));assert(!a.includes('isPanel?loginFillButton'));assert(a.includes("return openIsolatedWorkspace(c,item)"));assert(a.includes('FS.connectHelper(true)'));assert(!a.includes("ping.version!=='0.2.0'"));assert(a.includes('profileRegistrationHint'));
assert(!fs.readFileSync('firefox/firefox-workspace.js','utf8').includes('contextualIdentities.create'));
assert(panel.includes("com.clientora.profileviewer"));assert(!panel.includes("com.clientora.profilemanager"));
assert(w.includes('openDashboard().catch(console.warn)'));assert(!w.includes('chrome.scripting'));assert(!w.includes('chrome.sidePanel'));assert(!a.includes('chrome.sidePanel'));assert(w.includes('autoBackupEnabled:false'));assert(fs.readFileSync('style.css','utf8').includes('flex-direction:row'));
const get=(s,k,end)=>s.slice(s.indexOf(k),s.indexOf(end,s.indexOf(k)));
const ctx=vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,URL,btoa,atob,setTimeout,clearTimeout,console});
vm.runInContext(v+'\n'+get(w,'function hubProjection(','async function publishBoundViews(')+'\nthis.testVault=Vault;this.project=profileSnapshot;this.validContact=validProfileContact;this.sameContact=sameProfileContact;',ctx);
(async()=>{
 const base={firstName:'A',lastName:'B',emails:['a@example.invalid'],phones:[],street:'',postalCode:'',city:'',country:''};assert(ctx.validContact(base));assert(!ctx.validContact({...base,archived:true}));assert(!ctx.sameContact(base,{...base,city:'Changed'}));assert(ctx.sameContact(base,{...base}));
 const Vault=ctx.testVault,config=(await Vault.createConfig('local')).config,key=await Vault.openKey(config);
 const tokenA='11'.repeat(32),tokenB='22'.repeat(32),a={id:'a',name:'A',emails:['a@example.invalid'],credentials:[await Vault.encryptWith(key,{title:'Manual',user:'userA',password:'fake-password-A'},'a')]},b={id:'b',name:'B',credentials:[await Vault.encryptWith(key,{title:'Manual',user:'userB',password:'fake-password-B'},'b')]};
 const s={clients:[a,b],vault:config,settings:{lang:'de'}};
 const snap=await ctx.project(s,'a',tokenA);
 assert.equal(snap.cid,'a');assert(snap.expiresAt>Date.now());assert(snap.registration?.cipher);assert(!JSON.stringify(snap).includes('fake-password'));assert(!JSON.stringify(snap).includes('userB'));assert(!JSON.stringify(snap).includes(config.keyMaterial));
 const transport=await webcrypto.subtle.importKey('raw',Buffer.from(tokenA,'hex'),{name:'AES-GCM'},false,['decrypt']);
 const records=await Vault.decryptWith(transport,snap.registration,'clientora-profile-registration-v1:a');assert.equal(records[0].password,'fake-password-A');
 const wrong=await webcrypto.subtle.importKey('raw',Buffer.from(tokenB,'hex'),{name:'AES-GCM'},false,['decrypt']);
 await assert.rejects(()=>Vault.decryptWith(wrong,snap.registration,'clientora-profile-registration-v1:a'));
 await assert.rejects(()=>Vault.decryptWith(transport,snap.registration,'clientora-profile-registration-v1:b'));
 a.archived=true;const archived=await ctx.project(s,'a',tokenA);assert(archived.archived&&!archived.registration);
 const normalize=new Function('credentialPasswordHistory',get(aCode(),'function normalizeCredentialInput(','function credentialInlineEditor(')+'\nreturn normalizeCredentialInput')(()=>[]);
 assert.equal(normalize({title:'Username',user:'copy-me'}).origin,'');assert.equal(normalize({title:'Registration',password:'manual'}).password,'manual');
 assert.throws(()=>normalize({title:'Bad',origin:'http://example.invalid',user:'x'}));
 console.log('PASS: independent extension IDs, no Firefox password access or injection, scoped encrypted registration, wrong-key rejection, archived view, horizontal navigation');
})().catch(e=>{console.error(e);process.exitCode=1});
function aCode(){return fs.readFileSync('app.js','utf8')}
