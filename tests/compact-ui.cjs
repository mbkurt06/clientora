const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const a=fs.readFileSync(path.resolve(__dirname,'../app.js'),'utf8');
const form=a.slice(a.indexOf('function clientFormData('),a.indexOf('function formFillButton('));
assert(!form.includes("ffAutofillHint"));assert(!form.includes("profileAutofillWarning"));
assert(form.includes("formNoLogin"));assert(form.includes("formVaultLocked"));assert(form.includes("formHttps"));
assert(a.includes('function showAppHelp()'));assert(!a.includes('optionalHelp('));
assert(a.includes("'reportHint','reportPrivacy'"));
assert(a.includes("small(t('vaultLocalWarning'))"));assert(a.includes("confirm(t('blankFileWarning'))"));
assert(a.includes("small(t('fillTrustOnceWarning'))"));assert(a.includes("small(t('folderWarning'))"));
for(const k of ['singleFolderHint','inlineFieldHint','siteOrderHint','templateHelp','documentHint','clientColorHint','templateCreateHint'])assert(!a.includes("small(t('"+k+"'))"));
console.log('PASS: compact daily screens, optional settings help, essential warnings retained');

const dict=fs.readFileSync(path.resolve(__dirname,'../i18n.js'),'utf8'),words=new Function(dict.slice(0,dict.indexOf("let lang='de';"))+'\nreturn words')();
const keys=[...a.matchAll(/\bt\(['"]([^'"]+)['"]\)/g)].map(x=>x[1]);
for(const key of keys)assert(words[key]?.[1], 'Missing German translation: '+key);
for(const key of ['missing','requested','received','verified','active','todo','progress','waiting','done'])assert(words[key][1]!==key);
assert(!a.includes("small(t('reportHint'))"));assert(!a.includes("small(t('ffWorkspaceHint'))"));
console.log('PASS: German literal translation coverage and no repeated explanatory blocks');

assert(!a.includes("b(t('ffOpenSidebar')"));assert(a.includes('browser.sidebarAction.open()'));console.log('PASS: redundant sidebar buttons removed; workspace sidebar action retained');
