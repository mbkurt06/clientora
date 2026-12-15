const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const a=fs.readFileSync(path.resolve(__dirname,'../app.js'),'utf8');
assert(!a.includes('function clientFormData('));
assert(!a.includes('function showAppHelp('));
assert(!a.includes("small(t('fillTrustOnceWarning'))"));
assert(a.includes("small(t('vaultLegacyNotice'))"));
assert(a.includes("small(t('plainBackupShortWarning'))"));
assert(a.includes("t('helperPermission')"));
assert(!a.includes('python3 native/install.py'));
console.log('PASS: compact Lite screens and essential backup / credential warnings retained');

const dict=fs.readFileSync(path.resolve(__dirname,'../i18n.js'),'utf8'),words=new Function(dict.slice(0,dict.indexOf("let lang='de';"))+'\nreturn words')();
const keys=[...a.matchAll(/\bt\(['"]([^'"]+)['"]\)/g)].map(x=>x[1]);
for(const key of keys)assert(words[key]?.[1], 'Missing German translation: '+key);
for(const key of ['missing','requested','received','verified','active','todo','progress','waiting','done'])assert(words[key][1]!==key);
assert(!a.includes("small(t('reportHint'))"));assert(!a.includes("small(t('ffWorkspaceHint'))"));
console.log('PASS: German literal translation coverage and no repeated explanatory blocks');

assert(!a.includes("b(t('ffOpenSidebar')"));assert(fs.readFileSync('profile-panel/background.js','utf8').includes('sidebarAction.open('));console.log('PASS: redundant sidebar buttons removed; workspace sidebar action retained');
