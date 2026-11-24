const assert=require('node:assert/strict');
require('../site/progress-store.js');
const {normalize,record,serialize,parse}=globalThis.ProgressLog;
const state=normalize({participant:{id:'fde-123',name:'Engineer',cohort:'1'},checks:{plugin:true},notes:{plugin:'Installed\nEnabled'},tasks:[{id:'task-1',title:'Test',done:false}]});
const first=record(state,'initial');state.checks.cli=true;state.notes.cli='Authenticated';const second=record(state);
const content=serialize([first,second]);assert.equal(content.trim().split('\n').length,2);assert.deepEqual(parse(content).state,state);assert.equal(parse('\uFEFF'+content.replace(/\n/g,'\r\n')).records.length,2);
assert.throws(()=>parse('{bad}\n'),/line 1/);assert.throws(()=>parse(''),/empty/);assert.throws(()=>parse(JSON.stringify({...first,version:9})),/Unsupported/);assert.throws(()=>parse(content+serialize([record({...state,participant:{id:'someone-else'}})])),/multiple participants/);
const hostile=normalize({participant:{id:'test'},checks:{plugin:'true'},tasks:[{id:'\" onclick="bad',title:'unsafe'}],notes:{plugin:{secret:'x'}}});assert.equal(hostile.checks.plugin,false);assert.deepEqual(hostile.tasks,[]);assert.equal(hostile.notes.plugin,'');
const fs=require('node:fs');const html=fs.readFileSync('site/FDE-Launchpad.html','utf8');assert.ok(!html.includes('src="app.js"'));assert.ok(!html.includes('href="style.css"'));assert.ok(html.includes('root.ProgressLog='));assert.ok(!html.includes('QA sample'));assert.ok(!html.includes('QA test task'));
// Check the exact scripts embedded in the portable HTML, not just their source files.
const vm=require('node:vm');const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);assert.equal(scripts.length,4);scripts.forEach(s=>new vm.Script(s));
console.log('PASS: JSONL round trip, latest state, validation, participant isolation, and portable script integrity.');
