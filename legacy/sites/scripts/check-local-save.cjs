const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),crypto=require('node:crypto').webcrypto;
const values=new Map();const written=[];const nodes={};
const context={console,crypto,TextEncoder,setTimeout,clearTimeout,localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},window:{addEventListener(){}},document:{addEventListener(){},querySelector:s=>nodes[s]||null},location:{hash:''}};
vm.createContext(context);vm.runInContext(fs.readFileSync('site/progress-store.js','utf8'),context);
const source=fs.readFileSync('site/app.js','utf8').split("$('#export').addEventListener")[0];vm.runInContext(source,context);
(async()=>{
 // Use the same context for all mutations and queued file writes.
 context.testWrites=written;
 vm.runInContext(`progressHandle={name:'progress.jsonl',createWritable:async()=>({write:async content=>{await new Promise(resolve=>setTimeout(resolve,5));testWrites.push(content)},close:async()=>{}})};state.participant.name='Engineer';state.checks.plugin=true;flushProgress('first');state.notes.plugin='Installed';flushProgress('second');`,context);
 await vm.runInContext('writeQueue',context);
 assert.equal(written.length,2);const last=context.ProgressLog.parse(written.at(-1));assert.equal(last.state.checks.plugin,true);assert.equal(last.state.notes.plugin,'Installed');assert.equal(last.records.length,2);
 vm.runInContext(`progressHandle={name:'unwritable.jsonl',createWritable:async()=>{throw new Error('Denied')}};state.notes.plugin='Changed';flushProgress();`,context);
 // Failure notification uses a minimal DOM status mock.
 nodes['#toast']={textContent:'',classList:{add(){},remove(){}}};await vm.runInContext('writeQueue',context);assert.equal(vm.runInContext('progressHandle',context),null);assert.match(vm.runInContext('fileStatus',context),/failed/);
 console.log('PASS: sequential local file writes preserve latest state; failures detach and report.');
})().catch(e=>{console.error(e);process.exitCode=1});
