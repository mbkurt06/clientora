const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks'),{manager}=require('./qa-harness.cjs');
(async()=>{
 const m=manager(),d=m.dispatch;const start=performance.now();
 const clients=[];for(let i=1;i<=250;i++){clients.push(await d({type:'create',name:'QA Customer '+i}));if([25,100,250].includes(i)){const s=await d({type:'get'});assert.equal(s.clients.length,i);assert.equal(new Set(s.clients.map(x=>x.id)).size,i);assert.equal(new Set(s.clients.map(x=>x.folder)).size,i);console.log('BENCH: '+i+' customers created in '+Math.round(performance.now()-start)+' ms (mock storage)')}}
 const a=clients[0],b=clients[249];await d({type:'edit',cid:a.id,patch:{firstName:'QA',lastName:'Changed',city:'Teststadt',emails:['a@example.invalid','b@example.invalid']}});
 let s=await d({type:'get'});assert.equal(s.clients[0].name,'QA Changed');assert.equal(s.clients[0].folder,a.folder);assert.equal(s.clients[0].city,'Teststadt');assert.equal(s.clients[249].name,b.name);
 let t0=performance.now();const [task,note]=await Promise.all([d({type:'add',cid:a.id,kind:'tasks',item:{title:'Task',status:'todo'}}),d({type:'add',cid:a.id,kind:'notes',item:{title:'Note',description:'test'}})]);console.log('BENCH: serialized note + task save at 250 customers '+Math.round(performance.now()-t0)+' ms (mock storage)');
 await d({type:'archiveClient',cid:a.id});s=await d({type:'get'});assert.equal(s.clients[0].archived,true);assert.equal(s.clients[0].tasks[0].id,task.id);
 await d({type:'reactivateClient',cid:a.id});s=await d({type:'get'});assert.equal(s.clients[0].archived,false);assert.equal(s.clients[0].notes[0].id,note.id);
 await d({type:'remove',cid:a.id,kind:'notes',itemId:note.id});s=await d({type:'get'});assert.equal(s.clients[0].notes.length,0);const index=s.trash.findIndex(x=>x.item.id===note.id);assert(index>=0);await d({type:'restoreTrash',index});assert.equal((await d({type:'get'})).clients[0].notes[0].id,note.id);
 const before=m.stored();m.failWrite();await assert.rejects(d({type:'edit',cid:a.id,patch:{city:'not saved'}}),/simulated storage failure/);assert.deepEqual(m.stored(),before);
 await assert.rejects(d({type:'import',data:{clients:[],next:'invalid'}}),/Invalid backup/);assert.deepEqual(m.stored(),before);
 const del={type:'deleteCustomerProfile',cid:a.id,parts:['Kunden',a.folder],marker:'test-marker',confirmed:true};
 await assert.rejects(d({...del,confirmed:false}),/Permission denied/);await assert.rejects(d({...del,parts:['Kunden',b.folder]}),/Permission denied/);
 m.setNativeReply(new Error('Helper offline'));await assert.rejects(d(del),/Helper offline/);assert.deepEqual(m.stored(),before);
 m.setNativeReply({ok:false,error:'profile active'});await assert.rejects(d(del),/profile active/);assert.deepEqual(m.stored(),before);
 m.setNativeReply({ok:true});await d(del);s=await d({type:'get'});assert.equal(s.clients.length,249);assert(!s.clients.some(x=>x.id===a.id));assert(s.clients.some(x=>x.id===b.id));
 await d({type:'import',data:before});s=await d({type:'get'});assert.equal(s.clients.length,250);const restored=s.clients.find(x=>x.id===a.id);assert.equal(restored.folder,a.folder);assert.equal(restored.notes[0].id,note.id);assert.equal(restored.tasks[0].id,task.id);assert.equal(s.clients.find(x=>x.id===b.id).name,b.name);
 console.log('PASS: 250 customers, contact edit, archive/reactivate, trash restore, failed storage/import, failed native deletion preserves records, successful scoped deletion, record backup round-trip');
})().catch(e=>{console.error(e);process.exitCode=1});
