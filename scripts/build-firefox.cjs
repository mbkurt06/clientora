// Generated test package: same shared source as Chrome plus Firefox adapters.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'Firefox-Erweiterung');
fs.mkdirSync(out,{recursive:true});
fs.rmSync(path.join(out,'google-calendar.js'),{force:true});
for(const name of ['app.js','worker.js','files.js','i18n.js','vault.js','style.css','icon.png','privacy.html'])fs.copyFileSync(path.join(root,name),path.join(out,name));
for(const name of ['platform.js','firefox-files.js','firefox-workspace.js'])fs.copyFileSync(path.join(root,'firefox',name),path.join(out,name));
const m=JSON.parse(fs.readFileSync(path.join(root,'firefox','manifest.json'),'utf8')),shared=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
m.version=shared.version;
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(m,null,2)+'\n');
for(const name of ['index.html','panel.html']){
 let html=fs.readFileSync(path.join(root,name),'utf8').replace('<title>Clientora Chrome</title>','<title>Clientora Firefox</title>');
 html=html.replace('<script src="i18n.js">','<script src="platform.js"></script><script src="i18n.js">').replace('<script src="vault.js">','<script src="firefox-files.js"></script><script src="vault.js">');
 fs.writeFileSync(path.join(out,name),html);
}
console.log('Firefox extension built:',m.version);
