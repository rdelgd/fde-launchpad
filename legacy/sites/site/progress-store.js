/* Portable JSONL format. No network, authentication, or shared server state. */
(function(root){
 const format='fde-launchpad-progress',version=1;
 const keys=['cohort','entra','databricks','admin','repo','openai','vscode','codex','api-auth','node','npm','plugin','cli','auth','skills','mcp','tools','identity','discovery','permissions'];
 const conformanceKeys=['conformance-app','conformance-repo','conformance-repo-url','conformance-branch','conformance-provider','conformance-scan-time','conformance-verdict','structure','bundle','identity','data','api','experience','quality','operations'].flatMap(key=>key.startsWith('conformance-')?[key]:['conformance-'+key+'-status','conformance-'+key+'-evidence']);
 keys.push(...Array.from({length:20},(_,index)=>'FDE-PROV-'+String(index+1).padStart(3,'0')),'provisioning-runtime-evidence');
 const text=(v,max)=>typeof v==='string'?v.slice(0,max):'';
 function normalize(value){
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Progress must be an object.');
  const checks={},notes={};for(const key of keys)checks[key]=value.checks?.[key]===true;for(const key of [...keys,...conformanceKeys])notes[key]=text(value.notes?.[key],20000)
  const participant=value.participant||{};
  return {checks,notes,os:value.os==='windows'?'windows':'mac',results:{},participant:{id:text(participant.id,100),name:text(participant.name,200),cohort:text(participant.cohort,200)},tasks:(Array.isArray(value.tasks)?value.tasks:[]).slice(0,1000).filter(t=>t&&typeof t.title==='string'&&typeof t.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(t.id)).map(t=>({id:t.id,title:text(t.title,200),done:t.done===true}))};
 }
 function record(state,action='update'){return {format,version,timestamp:new Date().toISOString(),action,selfReported:true,state:normalize(state)}}
 function serialize(records){return records.map(r=>JSON.stringify(r)).join('\n')+'\n'}
 function parse(content){
  if(typeof content!=='string'||content.length>10*1024*1024)throw new Error('Choose a JSONL file smaller than 10 MB.');
  const lines=content.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());
  if(!lines.length)throw new Error('The progress file is empty.');
  let identity=null;
  const records=lines.map((line,i)=>{
   let r;try{r=JSON.parse(line)}catch{throw new Error('Invalid JSON on line '+(i+1)+'.')}
   if(r?.format!==format||r.version!==version||!r.state||!r.state.checks||!r.state.notes||typeof r.timestamp!=='string'||!Number.isFinite(Date.parse(r.timestamp)))throw new Error('Unsupported progress record on line '+(i+1)+'.');
   const state=normalize(r.state);
   if(!state.participant.id)throw new Error('Missing participant ID on line '+(i+1)+'.');
   if(identity&&identity!==state.participant.id)throw new Error('This file contains multiple participants. Import one participant per file.');identity=state.participant.id;
   return {format,version,timestamp:r.timestamp,action:text(r.action,100),selfReported:true,state};
  });return {records,state:records[records.length-1].state};
 }
 root.ProgressLog={normalize,record,serialize,parse};
})(globalThis);
