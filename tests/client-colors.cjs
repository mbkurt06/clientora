const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),w=fs.readFileSync(path.join(root,'worker.js'),'utf8'),a=fs.readFileSync(path.join(root,'app.js'),'utf8'),ff=fs.readFileSync(path.join(root,'firefox/firefox-workspace.js'),'utf8');
const colors=new Function(w.slice(w.indexOf('/* Clientora customer container colors:'),w.indexOf('/* End Clientora customer container colors. */'))+'\nreturn {CLIENT_COLORS,chooseClientColor,ensureClientColors}')();
const clients=Array.from({length:8},(_,i)=>({id:String(i),number:i+1}));assert(colors.ensureClientColors(clients));assert.equal(new Set(clients.map(c=>c.containerColor)).size,8);assert(!colors.ensureClientColors(clients));
assert.equal(colors.chooseClientColor(clients),'blue');clients[0].archived=true;assert.equal(colors.chooseClientColor(clients),'blue');
clients[1].containerColor='pink';colors.ensureClientColors(clients);assert.equal(clients[1].color,colors.CLIENT_COLORS.pink);assert.equal(clients[1].containerColor,'pink');
assert(a.includes(JSON.stringify(colors.CLIENT_COLORS)));assert(a.includes('clientColorField(c)'));assert(a.includes('clientColorTitle(c)'));
assert(!ff.includes('contextualIdentities.create'));console.log('PASS: shared client colors retained; no container creation in profile edition');
