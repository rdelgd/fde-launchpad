const $=s=>document.querySelector(s);const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const strictFileMode=globalThis.FDE_LOCAL_APP===true;
let state;
if(strictFileMode)state=ProgressLog.normalize({});
else{try{state=ProgressLog.normalize(JSON.parse(localStorage.getItem('servco-fde-v1'))||{})}catch{state=ProgressLog.normalize({})}}
const newId=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
if(!state.participant.id)state.participant.id=newId();
let journal=[];
if(!strictFileMode){try{const stored=localStorage.getItem('servco-fde-journal-v1');if(stored){const parsed=ProgressLog.parse(stored);if(parsed.state.participant.id===state.participant.id)journal=parsed.records}}catch{}}
let pendingProgress=false,progressTimer=null,progressHandle=null,rememberedHandle=null,writeQueue=Promise.resolve(),writeInFlight=false;
let fileStatus=strictFileMode?'Choose a JSONL progress file to begin.':'No local file connected. Export JSONL to save a portable copy.';
let lastSnapshot=journal.length?JSON.stringify(journal[journal.length-1].state):'';
function persistBrowserState(content){if(strictFileMode)return;try{localStorage.setItem('servco-fde-v1',JSON.stringify(state));localStorage.setItem('servco-fde-journal-v1',content)}catch{fileStatus='Browser storage is full. Export JSONL to back up progress.';updateFileStatus()}}
function save(){
 if(strictFileMode&&!progressHandle){fileStatus='Connect a JSONL progress file before editing.';updateFileStatus();showFileGate();return false}
 if(!strictFileMode){try{localStorage.setItem('servco-fde-v1',JSON.stringify(state))}catch{toast('Browser storage unavailable. Export JSONL before leaving.')}}
 pendingProgress=true;clearTimeout(progressTimer);progressTimer=setTimeout(()=>flushProgress(),250);return true;
}
function queueFileWrite(content){
 const handle=progressHandle;if(!handle)return;
 fileStatus='Saving to '+handle.name+'…';updateFileStatus();writeInFlight=true;
 writeQueue=writeQueue.then(async()=>{
  try{const stream=await handle.createWritable();await stream.write(content);await stream.close();if(progressHandle===handle){fileStatus='Saved to '+handle.name;updateFileStatus()}}
  catch{if(progressHandle===handle){progressHandle=null;fileStatus='Saving failed. Reconnect your JSONL file to continue.';updateFileStatus();showFileGate();toast(fileStatus)}}
 }).finally(()=>{writeInFlight=false});
}
function flushProgress(action='update'){
 clearTimeout(progressTimer);progressTimer=null;const snapshot=JSON.stringify(ProgressLog.normalize(state));
 if(!journal.length||snapshot!==lastSnapshot){journal.push(ProgressLog.record(state,action));lastSnapshot=snapshot;pendingProgress=false;
  let content=ProgressLog.serialize(journal);while(journal.length>1&&new TextEncoder().encode(content).length>8*1024*1024){journal.shift();journal[0].action='history-checkpoint';content=ProgressLog.serialize(journal)}
  persistBrowserState(content);if(progressHandle)queueFileWrite(content);else if(strictFileMode)showFileGate();
 }else pendingProgress=false;
 return ProgressLog.serialize(journal);
}
function updateFileStatus(){const target=$('#file-status');if(target)target.textContent=fileStatus;const gate=$('#file-gate-status');if(gate)gate.textContent=fileStatus}
function progressFilename(){const name=state.participant.name.trim().replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,60);return 'fde-progress-'+(name||state.participant.id.slice(0,8))+'.jsonl'}
function downloadText(text,name,type='application/x-ndjson'){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function exportProgress(){downloadText(flushProgress('export'),progressFilename());toast('JSONL copy downloaded.')}
function applyProgress(parsed){
 state=parsed.state;journal=parsed.records;lastSnapshot=JSON.stringify(state);pendingProgress=false;clearTimeout(progressTimer);
 persistBrowserState(ProgressLog.serialize(journal));render();
}
async function readProgressFile(file){if(file.size>10*1024*1024)throw new Error('Choose a progress file smaller than 10 MB.');return ProgressLog.parse(await file.text())}
function filePickerSupported(){return !!(window.showSaveFilePicker&&window.showOpenFilePicker)}
async function openHandleDatabase(){return new Promise((resolve,reject)=>{if(!indexedDB)return reject(new Error('File memory unavailable'));const request=indexedDB.open('fde-launchpad',1);request.onupgradeneeded=()=>request.result.createObjectStore('settings');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
async function storeRememberedHandle(handle){if(!strictFileMode)return;try{const db=await openHandleDatabase();await new Promise((resolve,reject)=>{const tx=db.transaction('settings','readwrite');tx.objectStore('settings').put(handle,'progress-handle');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close()}catch{}}
async function getRememberedHandle(){try{const db=await openHandleDatabase();const handle=await new Promise((resolve,reject)=>{const tx=db.transaction('settings','readonly');const request=tx.objectStore('settings').get('progress-handle');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});db.close();return handle}catch{return null}}
async function finishConnection(handle,parsed){progressHandle=handle;rememberedHandle=handle;await storeRememberedHandle(handle);if(parsed)applyProgress(parsed);else render();fileStatus='Connected to '+handle.name+'. All changes save automatically.';updateFileStatus();hideFileGate()}
async function connectProgressFile(openExisting){
 if(!filePickerSupported()){fileStatus='Open the local app in current Chrome or Edge to save directly to JSONL.';updateFileStatus();showFileGate();return}
 try{
  if(openExisting){const [handle]=await window.showOpenFilePicker({multiple:false,types:[{description:'FDE progress',accept:{'application/x-ndjson':['.jsonl']}}]});const parsed=await readProgressFile(await handle.getFile());if(await handle.requestPermission({mode:'readwrite'})!=='granted')throw new Error('Write permission was not granted.');await finishConnection(handle,parsed);toast('Progress restored. Changes now save automatically.')}
  else{const handle=await window.showSaveFilePicker({suggestedName:progressFilename(),types:[{description:'FDE progress',accept:{'application/x-ndjson':['.jsonl']}}]});if((await handle.getFile()).size>0)throw new Error('Choose Open existing file to resume a file that already has content.');progressHandle=handle;rememberedHandle=handle;await storeRememberedHandle(handle);flushProgress('initial');await writeQueue;fileStatus='Connected to '+handle.name+'. All changes save automatically.';render();hideFileGate();toast('Progress file created.')}
 }catch(error){if(error.name!=='AbortError'){fileStatus=error.message||'Could not connect the progress file.';updateFileStatus();showFileGate();toast(fileStatus)}}
}
async function reconnectRememberedFile(){
 try{const handle=rememberedHandle;if(!handle)return connectProgressFile(true);if(await handle.requestPermission({mode:'readwrite'})!=='granted')throw new Error('Write permission was not granted.');const parsed=await readProgressFile(await handle.getFile());await finishConnection(handle,parsed);toast('Progress file reconnected.')}
 catch(error){fileStatus=error.message||'Could not reconnect the progress file.';updateFileStatus();showFileGate();toast(fileStatus)}
}
async function restoreRememberedFile(){
 if(!strictFileMode||!filePickerSupported())return showFileGate();rememberedHandle=await getRememberedHandle();if(!rememberedHandle)return showFileGate();
 try{if(await rememberedHandle.queryPermission({mode:'readwrite'})==='granted'){const parsed=await readProgressFile(await rememberedHandle.getFile());await finishConnection(rememberedHandle,parsed)}else{fileStatus='Reconnect '+rememberedHandle.name+' to continue.';showFileGate()}}
 catch{rememberedHandle=null;fileStatus='Choose your JSONL progress file to continue.';showFileGate()}
}
function showFileGate(){
 if(!strictFileMode||progressHandle)return;document.body.classList.add('file-required');let gate=$('#file-gate');if(gate){updateFileStatus();return}
 gate=document.createElement('div');gate.id='file-gate';gate.className='file-gate';gate.innerHTML=`<div class="file-gate-card" role="dialog" aria-modal="true" aria-labelledby="file-gate-title"><h2 id="file-gate-title">Connect your progress file</h2><p>The JSONL file is this local app’s only data store. Create one the first time, or open your existing file to resume.</p><div class="toolbar">${rememberedHandle?'<button class="btn" id="reconnect-progress-file">Reconnect '+esc(rememberedHandle.name)+'</button>':''}<button class="btn" id="gate-create-progress-file">Create new file</button><button class="btn secondary" id="gate-open-progress-file">Open existing file</button></div><p id="file-gate-status" role="status">${esc(fileStatus)}</p><p class="file-gate-help">Use current Chrome or Edge. The browser requires one file permission step before it can write to your laptop.</p></div>`;document.body.append(gate);
}
function hideFileGate(){document.body.classList.remove('file-required');$('#file-gate')?.remove()}
function progressPage(){const portable=strictFileMode;return heading('','Local progress & sharing',portable?'Your connected JSONL file is the app’s only persistent data store.':'Download the local app and manage portable JSONL progress files.')+`<div class="columns"><section><div class="panel"><h3>Your details</h3><p>These self-reported details identify your progress file. Nothing is sent to a server.</p><label for="participant-name">Name</label><input class="profile-field" id="participant-name" maxlength="200" value="${esc(state.participant.name)}" placeholder="Your name"><label for="participant-cohort">Cohort</label><input class="profile-field" id="participant-cohort" maxlength="200" value="${esc(state.participant.cohort)}" placeholder="Cohort name or number"></div><div class="panel"><h3>Progress file</h3><p id="file-status" role="status">${esc(fileStatus)}</p><div class="toolbar"><button class="btn" id="open-progress-file">Open another file</button><button class="btn secondary" id="export-progress">Download a copy ↓</button></div><p>Every checklist update, note, and conformance finding saves automatically to the connected JSONL file. Wait for the “Saved” message before closing the app. Send that file to your cohort lead using your normal sharing method. Review notes before sharing; do not include credentials.</p></div></section><section><div class="panel tint"><h3>Distribute the app</h3>${portable?'<p>Share the original FDE-Launchpad.html file to give another FDE a clean app. Share JSONL files separately only when transferring progress.</p>':'<p>Download and share the self-contained HTML app. No server, runtime, installation, or database setup is required.</p><a class="btn" href="FDE-Launchpad.html" download>Download local app ↓</a>'}</div><div class="panel"><h3>One browser permission</h3><p>The browser cannot write to disk until the user chooses a file. After that step, saving is automatic. The app remembers the chosen file where browser storage policy allows; a returning user may only need to approve reconnecting it.</p></div></section></div>`}
window.addEventListener('beforeunload',event=>{if(strictFileMode&&(pendingProgress||writeInFlight)){event.preventDefault();event.returnValue=''}});
const links={plugin:'https://github.com/servco-fde/servco-fde-plugin',team:'https://github.com/servco-fde/servco-fde-plugin/blob/main/docs/team-configuration.md',reference:'https://github.com/rdelgd/dapps-poc/tree/main/metric-view-hub',cli:'https://developers.databricks.com/docs/tools/databricks-cli',skills:'https://developers.databricks.com/docs/tools/ai-tools/agent-skills',mcp:'https://developers.databricks.com/docs/tools/ai-tools/docs-mcp-server',devhub:'https://developers.databricks.com',vscode:'https://code.visualstudio.com/download',node:'https://nodejs.org/en/download',codex:'https://developers.openai.com/codex/ide/',codexauth:'https://developers.openai.com/codex/auth',azure:'https://dev.azure.com'};
const pluginInstallPrompt="Help me install the Servco FDE plugin so I can use it across my projects in Codex CLI. The repository is https://github.com/servco-fde/servco-fde-plugin.git. Check whether my Codex version supports plugins and whether it is already installed. If needed, add the servco-fde marketplace from this repository and install servco-fde-plugin. Use the repository's default branch. Confirm the plugin is installed and enabled, then show me how to start a new session and try the onboarding workflow. If anything prevents installation, explain what I need to do in plain language.";
const groups=[{id:'requirements',title:'Confirm your access',desc:'Cohort membership, approvals & permissions',icon:'◎',items:[['cohort','FDE cohort membership','Confirm your cohort and sponsor with the program lead.'],['entra','Entra ID group membership','Approved by TIS. Confirm the exact approved group and record a request reference.'],['databricks','Databricks access granted','Approved by DVAA. Open the approved workspace and confirm your assigned development permissions.'],['admin','Laptop administrator access','Approved by TIS. Confirm local administrator access on your Mac or Windows laptop.'],['repo','Azure DevOps access granted','Approved by App Dev. Confirm access to your assigned repository and the permissions needed to contribute.'],['openai','OpenAI API access granted','Approved by App Dev. Confirm access to the approved OpenAI API project and the permissions needed for development.']]},{id:'environment',title:'Prepare your environment',desc:'Editor, runtime & the Servco agent plugin',icon:'⌘',items:[['vscode','VS Code installed','Open your local project folder in VS Code.','vscode'],['codex','Codex extension installed','Install the extension and confirm it is available in VS Code.','codex'],['api-auth','Sign in to Codex with an OpenAI API key','Replace the placeholder in the command below with your App Dev-approved OpenAI API key, then run it in your terminal.','codexauth'],['node','Node.js installed','Use the cohort-approved version. Verify it from the VS Code terminal with node --version.','node'],['npm','npm installed','Verify npm --version from the same terminal. npm is usually included with Node.js.','node'],['plugin','Servco FDE agent plugin installed','Copy this prompt into Codex CLI to install and verify the plugin across your projects.','plugin']]},{id:'databricks-setup',title:'Connect to Databricks',desc:'CLI authentication, agent skills & documentation MCP',icon:'◇',items:[['cli','Databricks CLI installed','Follow the official guide for your OS and check databricks --version.','cli'],['auth','Approved workspace authenticated','Use an explicitly selected development workspace and profile. Confirm a live identity check succeeds.','cli'],['skills','Official Databricks agent skills installed','Install and inspect the available skills; confirm the agent can load the relevant app workflow.','skills'],['mcp','Docs MCP installed and tested','Restart your editor, list documentation resources, then retrieve a page through the agent.','mcp']]},{id:'verification',title:'Verify your agent',desc:'Run the preflight and capture evidence',icon:'▣',items:[['tools','Local tools verified','Record agent-executed version checks, including Git and project write access.'],['identity','Workspace identity verified','Record the selected workspace, identity and successful read-only authentication check.'],['discovery','Skills and MCP verified','Confirm Servco and Databricks skills are discoverable and a docs MCP call succeeds.'],['permissions','Development permissions reviewed','Have the agent identify required app, data and deployment permissions; record confirmed grants or blockers.']]}];
const navs=[['overview','▦','Overview'],['toolkit','⊞','FDE toolkit'],['requirements','◎','Access & requirements'],['environment','⌘','Local environment'],['databricks-setup','◇','Databricks setup'],['verification','▣','Agent preflight'],['build','⌁','Verify app conformance'],['artifacts','▤','Artifact library'],['progress','⇅','Local progress & sharing']];
const completed=g=>g.items.filter(i=>state.checks[i[0]]).length;let total=groups.reduce((a,g)=>a+g.items.length,0);const count=()=>groups.reduce((a,g)=>a+completed(g),0);const ready=()=>count()===total;let page='overview';
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');setTimeout(()=>$('#toast').classList.remove('show'),2600)}
function external(key,label){return `<a class="textlink" href="${links[key]}" target="_blank" rel="noopener">${label}</a>`}
function heading(k,title,sub,right=''){return `<div class="topline"><div>${k?`<div class="eyebrow">${k}</div>`:''}<h1 class="page-title">${title}</h1><p class="subtitle">${sub}</p></div>${right}</div>`}
function osTabs(){return `<div class="tabs" aria-label="Operating system"><button data-os="mac" class="${state.os==='mac'?'selected':''}">macOS</button><button data-os="windows" class="${state.os==='windows'?'selected':''}">Windows</button></div>`}
function statCards(){return `<div class="stats">${groups.map((g,i)=>`<a href="#${g.id}" class="stat"><div class="stat-label">${['Access requirements','Local environment','Databricks setup','Provisioning verification'][i]}<span>${g.icon}</span></div><strong>${completed(g)} <span style="font-size:13px;color:#65646a">/ ${g.items.length}</span></strong><small>${completed(g)===g.items.length?'Checklist complete':'Checks to complete'}</small><div class="progress"><i style="width:${completed(g)/g.items.length*100}%"></i></div></a>`).join('')}</div>`}
function overview(){const next=groups.find(g=>completed(g)<g.items.length);return heading('','Overview','Learn the toolkit, prove readiness, and verify your application against a working Databricks reference implementation.')+`<section class="hero"><div class="hero-copy"><div class="hero-kicker">Forward deployed engineers</div><h2>Six tools. One path to a conformant app.</h2><p>Use the desk guide as your map, complete the readiness checks, then assess your code against Metric View Hub.</p><div class="hero-actions"><a href="#toolkit" class="btn light">Explore the toolkit</a><a href="#${next?next.id:'build'}" class="btn ghost-light">${count()?'Continue setup':'Start setup'}</a></div></div><div class="hero-art" aria-hidden="true"><div class="orbit"></div><div class="tool-stack"><span>Terminal</span><span>VS Code</span><span>Codex</span><span>Databricks Apps</span><span>DevHub</span><span>Azure DevOps</span></div></div></section>`+statCards()+`<div class="columns"><section><div class="section-head"><h2 class="section-title">Your path to deployment</h2><small>Toolkit + 4 readiness stages + conformance review</small></div><div class="journey"><a class="journey-card featured" href="#toolkit"><span class="stepnum">00</span><div class="journey-copy"><h3>Understand the FDE toolkit</h3><p>Know where each tool fits before you begin</p></div><span class="badge current">Start here</span></a>${groups.map((g,i)=>`<a class="journey-card" href="#${g.id}"><span class="stepnum">0${i+1}</span><div class="journey-copy"><h3>${g.title}</h3><p>${g.desc}</p></div><span class="badge ${g===next?'current':''}">${completed(g)===g.items.length?'Complete':g===next?'Next':'Not started'}</span></a>`).join('')}<a class="journey-card" href="#build"><span class="stepnum">05</span><div class="journey-copy"><h3>Verify your app’s conformance</h3><p>Compare evidence, record gaps, and create an action plan</p></div></a></div></section><div class="right-panels"><section class="panel tint"><h3>Reference implementation</h3><p>Metric View Hub demonstrates the expected Databricks App shape while leaving room for justified app-specific choices.</p><ul><li>React and AppKit user experience</li><li>Express APIs and Lakebase application state</li><li>OBO data access, bundle configuration, tests and operations</li></ul><a href="#build" class="textlink">Start a conformance review</a></section><section class="panel"><h3>Your engineering toolkit</h3><a class="resource-row" href="#toolkit">⊞ &nbsp; Six-tool desk guide</a><a class="resource-row" href="${links.devhub}" target="_blank" rel="noopener">◇ &nbsp; Databricks DevHub</a><a class="resource-row" href="${links.azure}" target="_blank" rel="noopener">▤ &nbsp; Azure DevOps</a><a class="resource-row" href="#artifacts">▤ &nbsp; Templates & artifacts</a></section></div></div><div class="source-note">Readiness and conformance are self-reported with evidence. This guide does not query your repository, laptop, or Databricks workspace. Run the provided Codex prompt inside the application repository you intend to assess.</div>`}

const toolkitTools=[
 ['01','Terminal','Clone, install, sign in','Where Git and the Databricks CLI run. Use PowerShell on Windows or Terminal on Mac.','terminal'],
 ['02','VS Code','Edit and run locally','Open the repo, work with files, use the integrated terminal, and review source control.','vscode'],
 ['03','Codex','Build with an agent','Describe a change in plain language, review the proposed edits, and verify the result.','codex'],
 ['04','Databricks Apps','Deploy and run','Host the application beside Servco data with workspace identity and permissions.','apps'],
 ['05','DevHub','Look it up','Use Databricks developer guides, templates, agent skills, and documentation MCP resources.','devhub'],
 ['06','Azure DevOps','Share and merge code','Clone team repositories, work from a branch, open pull requests, and check pipelines.','azure']
];
function toolkitCommands(){return state.os==='mac'?[['Clone the repo','git clone <repo-url>'],['Create your branch','git checkout -b <branch>'],['Install packages','npm install'],['Sign in to Databricks','databricks auth login'],['Deploy the bundle','databricks bundle deploy'],['Check app status','databricks apps list']]:[['Clone the repo','git clone <repo-url>'],['Create your branch','git checkout -b <branch>'],['Install packages','npm install'],['Sign in to Databricks','databricks auth login'],['Deploy the bundle','databricks bundle deploy'],['Check app status','databricks apps list']]}
function toolkitHeader(number,title,kicker,description,link=''){return `<div class="showcase-header"><div class="showcase-number">${number}</div><div><div class="eyebrow">${kicker}</div><h2>${title}</h2><p>${description}</p>${link}</div></div>`}
function screenshot(src,alt,caption){const source=globalThis.FDE_TOOLKIT_IMAGES?.[src]||`toolkit/${src}`;return `<figure class="tool-screenshot"><div class="browser-bar" aria-hidden="true"><i></i><i></i><i></i><span>${caption}</span></div><img src="${source}" alt="${esc(alt)}" loading="lazy" decoding="async"><figcaption>${caption}</figcaption></figure>`}
function toolkitPage(){const terminalName=state.os==='mac'?'Mac Terminal':'Windows PowerShell';const terminalImage=state.os==='mac'?'terminal-mac.webp':'terminal-windows.webp';return heading('Desk guide','The FDE toolkit','See the actual interfaces you will use to take an app from idea to running in our workspace.',osTabs())+`<div class="toolkit-flow" aria-label="FDE application workflow">${toolkitTools.map(t=>`<button type="button" data-tool="${t[4]}" class="toolkit-chip"><span>${t[0]}</span>${t[1]}</button>`).join('')}</div><div class="toolkit-showcase">
<section class="tool-showcase" id="tool-terminal">${toolkitHeader('01','PowerShell / Terminal','Clone, install, sign in','Your command line is where Git and the Databricks CLI run. The core commands are the same on Windows and Mac.')}<div class="showcase-visual terminal-visual">${screenshot(terminalImage,terminalName+' prompt showing command-line work',terminalName)}</div><div class="command-list">${toolkitCommands().map(([label,command])=>`<div class="command-row"><div><strong>${label}</strong><span>${command==='git checkout -b <branch>'?'Work from the team branch, not main.':''}</span></div><pre class="code">${esc(command)}</pre></div>`).join('')}</div></section>
<section class="tool-showcase" id="tool-vscode">${toolkitHeader('02','VS Code','Edit and run locally','Your workbench for reading the repo, editing code, using Terminal, reviewing Git changes, and working with Codex.',external('vscode','Download VS Code'))}<div class="support-visual first">${screenshot('vscode-download.webp','Visual Studio Code download page with Windows and Mac options','Install the correct desktop build')}<div class="support-copy"><div class="eyebrow">First-time setup</div><h3>Install, open the repo, then use Source Control</h3><p>Choose the Windows or Mac installer, open the cloned repository with File › Open Folder, and commit and push through the Source Control panel.</p></div></div><div class="showcase-visual">${screenshot('vscode-editor.webp','VS Code with the repository open and Codex docked on the right','Repo open with Codex docked')}</div><div class="visual-callouts"><div><strong>Explorer</strong><span>Browse the repository and open files.</span></div><div><strong>Editor</strong><span>Read and change the active file.</span></div><div><strong>Codex</strong><span>Ask for changes and review the result.</span></div><div><strong>Status bar</strong><span>Confirm your branch, errors, and file type.</span></div></div></section>
<section class="tool-showcase" id="tool-codex">${toolkitHeader('03','Codex','Build with an agent','Install Codex inside VS Code, then use plain-language requests to make and explain code changes.',external('codex','Codex for VS Code'))}<div class="showcase-split"><div class="showcase-visual">${screenshot('codex-extension.webp','Codex extension page in the VS Code Extensions Marketplace','Codex in the Extensions Marketplace')}</div><ol class="visual-steps"><li><span>Open</span>Extensions from the VS Code activity bar.</li><li><span>Search</span>Choose Codex, published by OpenAI.</li><li><span>Install</span>Install it and sign in with your approved access.</li><li><span>Use</span>Open Chat and switch to the Codex tab.</li></ol></div></section>
<section class="tool-showcase" id="tool-apps">${toolkitHeader('04','Databricks Apps','Deploy and run','This is where deployed applications run beside workspace data with Servco identity and permissions.')}<div class="showcase-visual">${screenshot('databricks-apps.webp','Databricks Apps list showing application status and actions','Workspace › Apps')}</div><div class="status-explainer"><div><strong>Active</strong><span>Compute is on and the app is reachable.</span></div><div><strong>Stopped</strong><span>Start compute before the app link becomes available.</span></div><div><strong>Actions</strong><span>Open the live application or manage its compute.</span></div></div></section>
<section class="tool-showcase" id="tool-devhub">${toolkitHeader('05','Databricks DevHub','Look it up','Use DevHub when you are setting up a machine, choosing a template, or need current Databricks application guidance.',external('devhub','Open Databricks DevHub'))}<div class="showcase-visual">${screenshot('devhub.webp','Databricks DevHub Start here page and developer navigation','Databricks developer documentation')}</div><div class="visual-callouts three"><div><strong>Start here</strong><span>Understand the developer platform.</span></div><div><strong>Set up your environment</strong><span>Find CLI, agent skills, and Docs MCP instructions.</span></div><div><strong>Go deeper</strong><span>Explore Apps, Lakebase, Unity Gateway, and Agent Bricks.</span></div></div></section>
<section class="tool-showcase" id="tool-azure">${toolkitHeader('06','Azure DevOps','Share and merge code','The team system of record for repositories, branches, pull requests, and build pipelines.',external('azure','Open Azure DevOps'))}<div class="showcase-visual">${screenshot('azure-devops.webp','Azure DevOps repository view showing source files and repository controls','Azure DevOps › Repos')}</div><div class="visual-callouts"><div><strong>Clone</strong><span>Copy the approved repository URL.</span></div><div><strong>Branch</strong><span>Work from the team branch, not main.</span></div><div><strong>Pull request</strong><span>Request review before merging.</span></div><div><strong>Pipelines</strong><span>Confirm the build and deployment status.</span></div></div></section>
</div><div class="toolkit-bridge"><div><div class="eyebrow">How the pieces connect</div><h2>Write locally. Run in Databricks. Share through Azure DevOps.</h2><p>VS Code is the workbench, Codex assists inside it, DevHub supplies current guidance, and Terminal connects the local project to source control and the workspace.</p></div><a class="btn" href="#requirements">Begin readiness checks</a></div>`}
function databricksCheckCommand(id){const commands={cli:state.os==='mac'?`brew tap databricks/tap
brew trust databricks/tap
brew install databricks
databricks --version`:`winget search databricks
winget install Databricks.DatabricksCLI
databricks --version`,auth:`databricks auth login --host <approved-workspace-url> --profile <cohort-profile>
databricks auth profiles
databricks current-user me --profile <cohort-profile>`,skills:`databricks aitools install --scope global
databricks aitools list --scope both`,mcp:`npx add-mcp https://developers.databricks.com/api/mcp --name devhub-docs -g

# Restart VS Code, then ask Codex:
# Use devhub-docs to call list_docs_resources.
# Use devhub-docs to call get_doc_resource for start-here.`};return commands[id]||''}
function environmentCheckCommand(id){const mac={vscode:`brew install --cask visual-studio-code
# In VS Code, run: Shell Command: Install 'code' command in PATH
code --version`,codex:`code --install-extension openai.chatgpt
code --list-extensions --show-versions | grep '^openai\\.chatgpt@'`,'api-auth':`printf '%s' '<your-approved-openai-api-key-from-app-dev>' | codex login --with-api-key`,node:`brew install node
node --version`,npm:`command -v npm
npm --version`};const windows={vscode:`winget install --id Microsoft.VisualStudioCode --exact
# Restart the terminal after installation
code --version`,codex:`code --install-extension openai.chatgpt
code --list-extensions --show-versions | Select-String '^openai\\.chatgpt@'`,'api-auth':`'<your-approved-openai-api-key-from-app-dev>' | codex login --with-api-key`,node:`winget install OpenJS.NodeJS.LTS
# Restart the terminal after installation
node --version`,npm:`Get-Command npm
npm --version`};return (state.os==='mac'?mac:windows)[id]||''}
function checks(g){return `<div class="checklist">${g.items.map(i=>`<div class="checkitem"><input type="checkbox" id="${i[0]}" data-check="${i[0]}" ${state.checks[i[0]]?'checked':''}><div class="detail"><label for="${i[0]}">${i[1]}</label><p>${i[2]} ${i[3]?external(i[3],'Official resource'):''}</p>${i[0]==='plugin'?`<pre class="code" aria-label="Servco FDE plugin installation prompt">${esc(pluginInstallPrompt)}</pre>`:''}${g.id==='environment'&&i[0]!=='plugin'?`<pre class="code" aria-label="Commands for ${esc(i[1])}">${esc(environmentCheckCommand(i[0]))}</pre>`:''}${g.id==='databricks-setup'?`<pre class="code" aria-label="Commands for ${esc(i[1])}">${esc(databricksCheckCommand(i[0]))}</pre>`:''}<textarea aria-label="Evidence for ${i[1]}" placeholder="Evidence or approval reference — exclude credentials and personal data" data-note="${i[0]}">${esc(state.notes[i[0]]||'')}</textarea></div></div>`).join('')}</div>`}
function groupPage(g){let extra='';if(g.id==='requirements')extra=`<div class="notice">Approval owners: TIS for Entra ID group membership and laptop administrator access, DVAA for Databricks access, and App Dev for Azure DevOps and OpenAI API access. The exact group, request route, and target workspace or project must be supplied by your cohort lead. A checked box records your confirmation; it does not grant access.</div>`;
if(g.id==='environment')extra=`<div class="notice">Run each command block from your terminal. The macOS and Windows tabs change the installation and verification commands. Use the Node.js version approved for your cohort if it differs from the package-manager default.</div>`;
if(g.id==='databricks-setup')extra=`<div class="notice">Run each command block from your VS Code terminal. Replace the workspace URL and profile placeholders with values approved for your cohort. The macOS and Windows tabs change the CLI installation commands.</div>`;
return heading('Readiness / '+String(groups.indexOf(g)+1).padStart(2,'0'),g.title,g.desc,['environment','databricks-setup'].includes(g.id)?osTabs():'')+`<div class="gate"><span class="bigprogress">${completed(g)}/${g.items.length}</span><div>Confirmed checks<div class="muted" style="font-size:10px;margin-top:5px">Add evidence from your environment before checking an item.</div></div></div>`+extra+checks(g)+`<div class="toolbar"><a class="btn" href="#${groups[groups.indexOf(g)+1]?.id||'build'}">Continue →</a><a class="btn secondary" href="#overview">Back to overview</a></div>`}
const provisioningVerification={
  "version": "2026.12.01",
  "source": {
    "issue": "REQ-1895",
    "commentId": "327210",
    "url": "https://servco.atlassian.net/browse/REQ-1895?focusedCommentId=327210",
    "reportedAt": "2026-11-30",
    "reviewedAt": "2026-12-01",
    "supersedes": "324911"
  },
  "purpose": "Validation contract for apps produced by Stacie’s databricks-app-provisioning skill. Planned executor: a Databricks app and MCP server.",
  "statuses": [
    "pass",
    "fail",
    "needs_review",
    "not_applicable",
    "not_run"
  ],
  "resultFields": [
    "check_id",
    "rules_version",
    "project",
    "commit",
    "stage",
    "status",
    "evidence",
    "blocker",
    "next_action",
    "owner"
  ],
  "rules": [
    {
      "id": "FDE-PROV-001",
      "title": "Repository, branches, and protections",
      "implementation": "Implemented",
      "stage": "scaffold",
      "owner": "FDE / App Dev",
      "expected": "Azure DevOps repository with main and development, initialized README, development or main set as the recorded default branch, and delete / force-push protection on main and development",
      "evidence": "Read repository metadata, both refs, the default branch, and the security permissions that deny repository delete and force-push on main and development. These protections are Azure DevOps permissions, not branch policies; record both if branch policies also exist. Applying them requires an admin-capable Azure DevOps identity, so a missing protection with no admin identity available is needs_review with that blocker, not fail. A local checkout alone is insufficient."
    },
    {
      "id": "FDE-PROV-002",
      "title": "Local Databricks App / AppKit scaffold",
      "implementation": "Implemented",
      "stage": "scaffold",
      "owner": "FDE",
      "expected": "Local application files, package scripts, selected Databricks profile, and scaffold record",
      "evidence": "Inspect local entry points, AppKit configuration, package manager, and npm scripts. On Windows, confirm the generated Unix-style npm scripts were repaired or shimmed so they run locally. Record the selected profile and evidence that scaffolding used databricks apps init --run none. No app start or deployment is required."
    },
    {
      "id": "FDE-PROV-018",
      "title": "Delegated Entra auth configuration",
      "implementation": "Partially implemented — phase documented in the skill; packaged helper for .env.example, app.yaml, and auth gate files not yet available",
      "stage": "scaffold",
      "owner": "FDE / skill owner",
      "expected": ".env.example with non-secret ENTRA_CLIENT_ID, ENTRA_TENANT_ID, DATABRICKS_HOST, DATABRICKS_WAREHOUSE_ID, and DATABRICKS_APP_NAME; app.yaml placeholders for the same values; and the delegated auth contract recorded in the repository",
      "evidence": "Inspect .env.example and app.yaml for each named key and confirm values are placeholders or non-secret identifiers. Older scaffolds may have .env.example written by the pipeline scaffold instead of this phase; accept either source. Missing app.yaml placeholders or auth gate files are needs_review with next_action pointing to the pending skill helper, not fail, until the skill packages it. Any secret value in these files is fail."
    },
    {
      "id": "FDE-PROV-003",
      "title": "Delegated Entra registration scaffold",
      "implementation": "Implemented — redirect URIs are localhost or placeholders",
      "stage": "scaffold",
      "owner": "FDE",
      "expected": "Graph Bicep under infra/azure/entra/ declaring delegated permissions only",
      "evidence": "Inspect the generated Bicep and delegated permission declarations; any application (app-only) permission is a scope finding for FDE-PROV-017. Record the redirect URIs as declared (localhost or placeholder is expected at this stage). This proves the scaffold exists; it does not prove an Entra application was created."
    },
    {
      "id": "FDE-PROV-004",
      "title": "Non-secret Azure DevOps variable group",
      "implementation": "Implemented",
      "stage": "scaffold",
      "owner": "FDE / App Dev",
      "expected": "Per-app variable group with ENTRA_CLIENT_ID, ENTRA_TENANT_ID, Databricks workspace URL, warehouse ID, and dev / prod app names",
      "evidence": "Read non-secret variable names and values. Confirm the dev app name is <app-name>-dev and the prod app name is <app-name>. ENTRA_CLIENT_ID=pending-infra-deploy is expected before infrastructure execution; record it as pending runtime configuration, not a completed registration. Any variable marked secret is a scope finding."
    },
    {
      "id": "FDE-PROV-005",
      "title": "Pipeline files and documentation",
      "implementation": "Implemented",
      "stage": "scaffold",
      "owner": "FDE",
      "expected": "infra-entra.yml, databricks-app-deploy.yml, pipeline README, and .env.example",
      "evidence": "Inspect generated paths and variable references. Confirm databricks-app-deploy.yml reads the app variable group and renders the Entra placeholders on the agent, and that development maps to <app-name>-dev and main maps to <app-name>. This validates configuration intent only."
    },
    {
      "id": "FDE-PROV-006",
      "title": "Feature branch and PR handoff",
      "implementation": "Implemented — requires explicit approval; does not bypass policies",
      "stage": "scaffold",
      "owner": "FDE / reviewer",
      "expected": "Feature branch, PR, and completion into development",
      "evidence": "Read branch and PR metadata and compare the assessed commit. Record PR status and who completed it; an open PR remains pending handoff until completion is evidenced. A PR completed by bypassing branch policy is fail."
    },
    {
      "id": "FDE-PROV-007",
      "title": "Azure DevOps pipeline definitions",
      "implementation": "Implemented",
      "stage": "scaffold",
      "owner": "FDE / App Dev",
      "expected": "Infra and app deploy pipeline definitions referring to YAML on development",
      "evidence": "Read definition IDs, repository, YAML paths, and branch. Verify the creation workflow uses --skip-run true; a definition is not evidence of a pipeline run."
    },
    {
      "id": "FDE-PROV-019",
      "title": "Variable group pipeline authorization",
      "implementation": "Implemented — done during pipeline activation",
      "stage": "scaffold",
      "owner": "FDE / App Dev",
      "expected": "Infra and app deploy pipelines authorized to use the app variable group",
      "evidence": "Read the pipeline permissions on the variable group and confirm both definition IDs from FDE-PROV-007 are authorized. Authorization to read the group is separate from permission to update it (FDE-PROV-011)."
    },
    {
      "id": "FDE-PROV-011",
      "title": "Variable group manage permission",
      "implementation": "Implemented — skill grants the infra build identity the Administrator role",
      "stage": "scaffold",
      "owner": "FDE / App Dev",
      "expected": "Infra pipeline build identity holds the Administrator role on the app variable group",
      "evidence": "Read the variable group security role assignments and confirm the infra pipeline's build identity holds Administrator. Assigning the role requires Azure DevOps permission to manage variable group security; if the assessor lacked it, record needs_review with that blocker. Creation of the variable group does not prove the pipeline can update it."
    },
    {
      "id": "FDE-PROV-008",
      "title": "Infrastructure output handoff in YAML",
      "implementation": "Implemented in YAML; requires pipeline run",
      "stage": "scaffold",
      "owner": "FDE",
      "expected": "infra-entra.yml output mapping to applicationId / tenantId and the variable group",
      "evidence": "Inspect the YAML output/write-back path. Validate the wiring now; successful output values require evidence from an authorized infrastructure run (FDE-PROV-010)."
    },
    {
      "id": "FDE-PROV-009",
      "title": "Administrator setup handoff",
      "implementation": "Implemented",
      "stage": "scaffold",
      "owner": "FDE / App Dev / TIS",
      "expected": "Documented service connection, Graph / admin consent, variable group security, and OAuth token requirements",
      "evidence": "Confirm the handoff names each required action, an owner, and a ticket reference where one exists. Documented requirements do not establish that the permissions have been granted."
    },
    {
      "id": "FDE-PROV-010",
      "title": "Infra pipeline run and Entra registration",
      "implementation": "Scripted — skill queues the run with deployInfrastructure=true and verifies the handoff; live success waits on service connection Graph / admin consent (HELP-71482)",
      "stage": "runtime",
      "owner": "TIS (admin consent) / authorized operator (run)",
      "expected": "Admin consent granted on the infra service connection, a successful infra run, a real applicationId in ENTRA_CLIENT_ID, and the Entra registration ID",
      "evidence": "Read admin consent status, the run result, and the variable group after the run. ENTRA_CLIENT_ID still equal to pending-infra-deploy means the handoff has not completed. Without consent evidence, record not_run with blocker HELP-71482 (or the current consent ticket) and owner TIS."
    },
    {
      "id": "FDE-PROV-015",
      "title": "Redirect URI finalization",
      "implementation": "Partial — Bicep supports localhost and placeholder URIs; deterministic URIs from parameters and a post-deploy update path are the next planned enhancement",
      "stage": "runtime",
      "owner": "Entra administrator / app owner",
      "expected": "Entra redirect URIs matching the dev and prod Databricks App URLs",
      "evidence": "Before an app URL exists, record the placeholder or localhost URIs and status not_run. After deployment, compare the registered URIs with the actual app URL for each target. If the skill sets deterministic URIs ahead of deployment, verify they match the eventual app URL rather than assuming it."
    },
    {
      "id": "FDE-PROV-012",
      "title": "Databricks deployment identity",
      "implementation": "Future",
      "stage": "runtime",
      "owner": "App Dev / platform administrator",
      "expected": "Approved app deployment service connection or workload identity",
      "evidence": "Verify the deployment identity and its approval independently from the FDE's personal Databricks login."
    },
    {
      "id": "FDE-PROV-013",
      "title": "Databricks workspace authorization",
      "implementation": "Future / admin action",
      "stage": "runtime",
      "owner": "DVAA / workspace administrator",
      "expected": "Deployment identity permission to deploy/manage the target app",
      "evidence": "Read target-specific workspace authorization. Do not infer it from successful authentication or repository access."
    },
    {
      "id": "FDE-PROV-014",
      "title": "Application deployment execution",
      "implementation": "Deploy pipeline scaffold implemented; not yet tested end-to-end. Skill intentionally stops before live app creation/deployment.",
      "stage": "runtime",
      "owner": "Authorized operator",
      "expected": "Successful run for development → <app-name>-dev or main → <app-name>",
      "evidence": "Read the run, target, deployed commit, and app state. Generated YAML or pipeline definitions alone cannot pass this gate. Because the skill has not yet been validated end-to-end, record any deployment failure with the step that failed so it can feed back into the skill."
    },
    {
      "id": "FDE-PROV-020",
      "title": "Runtime Entra sign-in enforcement",
      "implementation": "Future — config contract exists (FDE-PROV-018); generated auth gate code and templates not yet packaged",
      "stage": "runtime",
      "owner": "FDE / skill owner",
      "expected": "Deployed app requires Entra sign-in and enforces the session for delegated access",
      "evidence": "After deployment, confirm unauthenticated requests are redirected or rejected and that the app uses the signed-in user's delegated token. Until the skill ships auth gate templates, a hand-written gate is acceptable if reviewed under app conformance (identity dimension); record which path was used."
    },
    {
      "id": "FDE-PROV-016",
      "title": "Production promotion",
      "implementation": "Future",
      "stage": "runtime",
      "owner": "Release owner / approver",
      "expected": "Main-branch promotion, approvals/checks, and production redirect URIs",
      "evidence": "Require target-specific approval, deployed commit, and runtime evidence. Passing scaffold checks never grants release approval."
    },
    {
      "id": "FDE-PROV-017",
      "title": "App-only credentials and Key Vault",
      "implementation": "Deferred / intentionally outside delegated-only scope",
      "stage": "deferred",
      "owner": "Architecture / TIS / platform owner",
      "expected": "Application permissions, client secrets, Key Vault, and secret rotation design",
      "evidence": "Record as outside this pilot's delegated-only, non-secret scope. If the app requires this path, flag a scope decision; do not generate or request secrets. Note that the existing DVAA Terraform deployment can overwrite manually added Databricks secrets."
    }
  ]
};
groups[3].title='Verify the provisioned app';
groups[3].desc='Check generated artifacts, then review administrator and runtime gates';
navs.find(item=>item[0]==='verification')[2]='Provisioning verification';
groups[3].items=[
 ['tools','Local execution verified','Record OS, terminal, Git, Node, package manager, Databricks CLI, and Azure CLI/DevOps availability.'],
 ['identity','Selected workspace identity verified','Record the explicitly selected development workspace/profile and a successful read-only identity check.'],
 ['discovery','Provisioning skill and documentation verified','Confirm databricks-app-provisioning and its helper scripts can be loaded. Record supporting skills and documentation tool failures.'],
 ...provisioningVerification.rules.filter(rule=>rule.stage==='scaffold').map(rule=>[rule.id,rule.title,rule.expected+'. '+rule.evidence])
];
total=groups.reduce((sum,group)=>sum+group.items.length,0);
const prompt=[
 'Verify this FDE application against the provisioning verification contract below, using read-only evidence.',
 'Ask for the approved Azure DevOps organization/project/repository, app name, assessed commit, and development workspace/profile if absent. Do not infer targets.',
 'Check local OS/terminal, Node, the repository-selected package manager, Git, Databricks CLI, Azure CLI and Azure DevOps extension. Inspect Windows-compatible scripts where relevant. Do not install tools or dependencies.',
 'Inspect local Git state and read remote branch/PR/policy evidence where authorized. Run databricks auth profiles and databricks current-user me with the confirmed profile. Never print tokens or secret values.',
 'Confirm databricks-app-provisioning and its helper scripts can be loaded. Record supporting Databricks skills and documentation access separately; no Launchpad MCP connection is required.',
 'Evaluate every rule below. The implementation field describes skill capability reported in Jira, not a pass for this app. A pass requires evidence for this app and commit.',
 'Separate scaffold verification from runtime readiness. ENTRA_CLIENT_ID=pending-infra-deploy is expected before infrastructure execution; the actual Entra registration remains pending. YAML output wiring and definitions created with --skip-run true do not prove execution.',
 'Where the implementation field says Partial or Partially implemented, a missing output caused by the unfinished skill phase is needs_review with next_action naming the pending skill work, not fail. Secrets in generated files are always fail.',
 'For administrator/runtime gates without accessible proof use needs_review or not_run and record owner, blocker, and next action. Cite the consent or access ticket (for example HELP-71482) as the blocker where one exists. Deferred app-only credentials are not_applicable only if the app does not require that path; otherwise record needs_review and a scope decision.',
 'Do not create resources, modify files, start apps, run pipelines, deploy, change access, or create secrets. Use existing read-only evidence and repository-defined non-mutating checks.',
 'Return a table using resultFields below. Report local readiness, scaffold verification, and runtime gates separately. This result does not replace the separate application-code conformance report.',
 JSON.stringify(provisioningVerification,null,2)
].join('\n\n');
function provisioningTable(stage){
 return '<div class="report-table-wrap"><table class="report-table"><thead><tr><th>Check</th><th>Skill status</th><th>Evidence to verify</th><th>Owner / handoff</th></tr></thead><tbody>'+provisioningVerification.rules.filter(rule=>rule.stage===stage).map(rule=>'<tr><td><code>'+esc(rule.id)+'</code><br><strong>'+esc(rule.title)+'</strong></td><td>'+(/^partial/i.test(rule.implementation)?'<span class="pill">Partial</span> ':'')+esc(rule.implementation)+'</td><td>'+esc(rule.expected)+'<p>'+esc(rule.evidence)+'</p></td><td>'+esc(rule.owner)+'</td></tr>').join('')+'</tbody></table></div>';
}
document.addEventListener('click',event=>{
 if(event.target.closest('#download-provisioning-rules'))downloadText(JSON.stringify(provisioningVerification,null,2)+'\n','fde-provisioning-verification-'+provisioningVerification.version+'.json','application/json');
});
function verification(){
 const g=groups[3];
 return heading('Readiness / 04','Verify the outputs. Track the gates.','Check your app against Stacie’s provisioning workflow, then identify the evidence still needed for deployment.')+
 '<div class="panel tint"><h3>Scaffold verified is a milestone of its own</h3><p>Repository provisioning and protection, local AppKit scaffolding, delegated Entra Bicep, the variable group with its pipeline authorization and manage permission, and pipeline definitions are implemented. Delegated Entra auth configuration is partially implemented. The infra pipeline run is scripted but waits on admin consent; live app deployment has not been tested end-to-end.</p><p>Source: <a href="'+provisioningVerification.source.url+'" target="_blank" rel="noopener">Stacie’s implementation table in REQ-1895</a> · reported November 30, 2026 · reviewed December 1, 2026. Skill status is reported capability; confirm each output in your own project.</p></div>'+
 '<div class="columns"><section><div class="panel"><h3>Run the verification in Codex</h3><p>Open the application repository and use this read-only prompt. It includes the complete verification contract and evidence requirements.</p><textarea readonly class="fullprompt" aria-label="Codex provisioning verification prompt">'+esc(prompt)+'</textarea><div class="toolbar"><button class="btn" data-copy="preflight">Copy verification prompt</button><button class="btn secondary" data-download="preflight">Download prompt</button><button class="btn secondary" id="download-provisioning-rules">Download verification rules JSON</button></div></div></section><section><div class="panel"><h3>Future Databricks validator</h3><p>The planned Databricks app and MCP server will automatically validate FDE apps produced with Stacie’s provisioning skill. Stable check IDs, expected artifacts, evidence, and stage boundaries below form the starting validation contract.</p><p>Today, your local agent performs these checks and you record the results here.</p></div><div class="panel"><h3>Two complementary reviews</h3><p>This page verifies provisioning outputs and readiness. <a href="#build">App conformance</a> reviews application code against Metric View Hub. Scaffold checks can pass while runtime gates still need review.</p></div></section></div>'+
 '<h2 class="section-title">Verify implemented outputs</h2>'+provisioningTable('scaffold')+
 '<div class="section-head"><h2 class="section-title">Record evidence for this project</h2><span>'+completed(g)+' / '+g.items.length+' confirmed</span></div><p>Check each item only after its evidence is confirmed. The new provisioning checks start unchecked; earlier general permission confirmations do not satisfy them.</p>'+checks(g)+
 '<h2 class="section-title" style="margin-top:28px">Administrator and runtime gates</h2><p>The November 30 update reports the infra pipeline run is scripted and waiting on TIS admin consent for the infrastructure service connection (HELP-71482). Redirect URIs are still placeholders, and the deployment pipeline has not been tested end-to-end. Record current approval and run evidence below, separately from scaffold completion.</p>'+provisioningTable('runtime')+
 '<label class="evidence-label">Runtime blockers, approval references, owner, and next action<textarea data-note="provisioning-runtime-evidence" aria-label="Runtime gate evidence" placeholder="For each check ID: status, evidence, owner, blocker, next action.">'+esc(state.notes['provisioning-runtime-evidence']||'')+'</textarea></label>'+
 '<h2 class="section-title" style="margin-top:28px">Deferred scope</h2>'+provisioningTable('deferred')+
 '<div class="toolbar"><a href="#build" class="btn">Continue to app conformance</a></div>';
}
const conformanceDimensions=[
 ['structure','Application structure','A clear client/server split, shared types where useful, documented local and production entry points, and repeatable npm scripts.','README.md, package.json, client/, server/, shared/'],
 ['bundle','Databricks bundle & runtime','A Databricks Asset Bundle declares the app, source path, lifecycle, target workspace, runtime command, variables, and environment bindings.','databricks.yml, app.yaml, target overrides'],
 ['identity','Identity & least privilege','User-facing data access uses the intended signed-in identity or OBO scope; app resources and secrets are server-side and minimally permissioned.','user_api_scopes, resource permissions, auth middleware, secret bindings'],
 ['data','Data boundaries & persistence','Governed company-data reads are separated from app-owned state. Durable state, schema ownership, migrations, and concurrency behavior are explicit.','AppKit/Lakebase integration, schema or migration files, transaction tests'],
 ['api','API contracts & workflow integrity','Server routes validate input, enforce authorization, return useful errors, and protect versioned or stateful transitions from stale writes.','route schemas, service logic, optimistic concurrency checks, API tests'],
 ['experience','User experience & documentation','The interface exposes loading, empty, error, and success states and includes app-specific guidance for users and FDE maintainers.','React pages, error boundary, in-app docs, accessibility evidence'],
 ['quality','Automated quality gates','Type checking, linting, formatting, unit/integration tests, production builds, and smoke tests are runnable and documented.','package scripts, Vitest, Playwright, build output, test evidence'],
 ['operations','Release & operations','Deployment targets, configuration ownership, monitoring, support, rollback, and post-deploy smoke checks are recorded without exposing credentials.','pipeline/config evidence, runbook, release record, rollback steps']
];
const conformancePrompt=`Perform a read-only conformance assessment of the application in this repository against the Metric View Hub reference implementation at https://github.com/rdelgd/dapps-poc/tree/main/metric-view-hub. Do not deploy, provision resources, change access, or expose secrets.

1. Confirm the repository path, branch, and commit being assessed. Fetch or inspect the reference implementation only if you have authorized access; otherwise stop and report that the baseline could not be verified.
2. Read the reference README.md, package.json, databricks.yml, app.yaml, client, server, shared, config, and tests. Treat the reference as a pattern library, not a requirement to copy its product features or exact UI.
3. Assess these dimensions: application structure; Databricks bundle and runtime; identity and least privilege; data boundaries and durable persistence; API contracts and workflow integrity; user experience and documentation; automated quality gates; release and operations.
4. For each dimension, classify the app as Conformant, Partial, Gap, or Not reviewed. Cite exact file paths and line numbers from both the assessed app and reference. Do not award conformance based only on filenames or configuration claims.
5. Distinguish required platform and security behavior from app-specific choices. React/AppKit, Express, Lakebase, metric views, and the reference product workflow may be adapted when the app documents an equivalent or justified alternative.
6. Check for secrets or personal identifiers in tracked configuration, but redact values. Verify that browser code never receives server credentials.
7. Run only safe local checks already defined by the app, such as typecheck, lint, unit tests, production build, and smoke tests that do not contact production or mutate shared resources. State which checks were not run and why.
8. Return: an executive verdict; a dimension-by-dimension evidence table; critical blockers; accepted deviations; a prioritized remediation plan with owner placeholders; and the commands needed to reproduce the assessment. Do not modify the repository.`;
function conformanceStatus(id){return state.notes['conformance-'+id+'-status']||'unreviewed'}
function conformanceSummary(){const counts={conformant:0,partial:0,gap:0,unreviewed:0};conformanceDimensions.forEach(d=>counts[conformanceStatus(d[0])]++);return counts}
function conformanceReport(){const app=state.notes['conformance-app']||'Unnamed application',repo=state.notes['conformance-repo']||'Not recorded',branch=state.notes['conformance-branch']||'Not recorded',counts=conformanceSummary();return `# ${app} · Metric View Hub conformance report\n\nAssessed repository: ${repo}\nBranch / commit: ${branch}\nReference: rdelgd/dapps-poc/metric-view-hub (main)\n\n## Summary\n\n- Conformant: ${counts.conformant}\n- Partial: ${counts.partial}\n- Gap: ${counts.gap}\n- Not reviewed: ${counts.unreviewed}\n\n## Evidence by dimension\n\n${conformanceDimensions.map(d=>`### ${d[1]} — ${conformanceStatus(d[0])}\n\nExpected pattern: ${d[2]}\n\nEvidence / gap / action:\n${state.notes['conformance-'+d[0]+'-evidence']||'Not recorded.'}`).join('\n\n')}\n\n## Review notes\n\nThis report is self-recorded evidence, not an automated certification or release approval. Confirm security, access, data, and deployment decisions with the responsible Servco owners.\n`}
function conformanceJsonl(){const timestamp=state.notes['conformance-scan-time']||new Date().toISOString(),counts=conformanceSummary(),common={format:'fde-conformance-report',version:1,timestamp,reference:'https://github.com/rdelgd/dapps-poc/tree/main/metric-view-hub'};const records=[{...common,type:'assessment',provider:state.notes['conformance-provider']||'not-recorded',application:state.notes['conformance-app']||'Unnamed application',repository:state.notes['conformance-repo']||'Not recorded',branchCommit:state.notes['conformance-branch']||'Not recorded'},...conformanceDimensions.map(d=>({...common,type:'dimension',id:d[0],title:d[1],status:conformanceStatus(d[0]),expectedPattern:d[2],evidence:state.notes['conformance-'+d[0]+'-evidence']||'Not recorded.'})),{...common,type:'summary',verdict:state.notes['conformance-verdict']||'manual-review',counts,dimensionsReviewed:conformanceDimensions.length-counts.unreviewed}];return records.map(record=>JSON.stringify(record)).join('\n')+'\n'}
const artifacts=[['preflight','Agent preflight','TXT · Verification','A read-only prompt to verify local tools, identity, skills, MCP and permissions.'],['conformance-prompt','Conformance assessment prompt','TXT · Assessment','Run a repository-aware Codex review against Metric View Hub.'],['conformance-jsonl','Conformance report','JSONL · Evidence','Export machine-readable repository findings, statuses, and evidence.'],['gap-plan','Gap remediation plan','MD · Planning','Turn partial and gap findings into owned, prioritized work.'],['handoff','Assessment handoff','MD · Operations','Record the baseline, evidence, accepted deviations and release decision.'],['readiness','My progress record','JSONL · Personal','Export readiness, conformance evidence, and local progress history.']];
function artifactText(id){if(id==='preflight')return prompt;if(id==='conformance-prompt')return conformancePrompt;if(id==='conformance-report')return conformanceReport();if(id==='readiness')return flushProgress('export');if(id==='gap-plan')return '# App conformance remediation plan\n\nApplication:\nRepository / branch / commit:\nAssessment date:\nReference baseline: rdelgd/dapps-poc/metric-view-hub (main)\n\n## Critical blockers\n\n| Finding | Evidence | Risk | Owner | Target | Verification |\n| --- | --- | --- | --- | --- | --- |\n| | | | | | |\n\n## Planned improvements\n\n| Priority | Dimension | Gap | Chosen remediation or accepted deviation | Owner | Status |\n| --- | --- | --- | --- | --- | --- |\n| | | | | | |\n\n## Exit criteria\n\n- [ ] Critical security and data-boundary gaps resolved\n- [ ] Bundle and runtime configuration validated in the approved target\n- [ ] Required quality checks pass and are reproducible\n- [ ] Accepted deviations are justified and approved\n- [ ] Release, rollback, support, and smoke-test evidence recorded\n';return '# App conformance assessment handoff\n\nApplication / owner:\nAssessed repository / branch / commit:\nReference repository / branch / commit:\nAssessment author / date:\nOverall verdict:\nCritical blockers:\nAccepted app-specific deviations:\nQuality checks run / results:\nChecks not run / reason:\nDeployment target / runtime identity:\nData resources and permission evidence:\nRelease decision / approver:\nRemediation plan location:\nSupport route / rollback owner:\n';}
const baseArtifactText=artifactText;artifactText=id=>id==='conformance-jsonl'?conformanceJsonl():baseArtifactText(id);
function download(id){if(id==='readiness'){exportProgress();return}if(id==='conformance-jsonl'){downloadText(conformanceJsonl(),'servco-fde-conformance-report.jsonl');toast('JSONL report downloaded');return}const ext=['preflight','conformance-prompt'].includes(id)?'txt':'md';const url=URL.createObjectURL(new Blob([artifactText(id)],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download=`servco-fde-${id}.${ext}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Artifact downloaded')}
function artifactPage(){return heading('Resources','Your artifact library.','Reusable starting points for readiness, evidence-based conformance review, remediation, and handoff.')+`<div class="toolbar"><input class="search" type="search" id="artifact-search" placeholder="Search artifacts…" aria-label="Search artifacts"><span class="muted" style="font-size:11px">6 downloadable artifacts</span></div><div class="artifacts" id="artifact-grid">${artifactCards('')}</div><div class="panel" style="margin-top:24px"><h3>Canonical sources</h3>${Object.entries({reference:'Metric View Hub reference implementation',plugin:'Servco FDE plugin',team:'Servco rollout configuration',devhub:'Databricks DevHub',cli:'Databricks CLI',skills:'Databricks agent skills',mcp:'Databricks Docs MCP',azure:'Azure DevOps'}).map(([k,v])=>`<div class="resource-row">${external(k,v)}</div>`).join('')}<p style="margin-top:16px">Use Metric View Hub as a pattern library and record app-specific deviations with evidence. These templates support engineering review; they do not replace Servco security, access, data, or release approval.</p></div>`}
function artifactCards(query){const a=artifacts.filter(x=>x.join(' ').toLowerCase().includes(query.toLowerCase()));return a.length?a.map(([id,title,type,desc])=>`<article class="artifact"><div class="filetype">${type}</div><h3>${title}</h3><p>${desc}</p><button class="btn secondary" data-download="${id}">Download artifact ↓</button> <button class="subtle" data-copy="${id}">Copy</button></article>`).join(''):'<div class="empty">No matching artifacts.</div>'}
function build(){const counts=conformanceSummary(),reviewed=conformanceDimensions.length-counts.unreviewed;return heading('Metric View Hub baseline','Verify your app’s conformance.','Compare your application with a working Databricks reference implementation, capture evidence, and leave with an actionable gap plan.')+`<div class="gate"><span>${ready()?'✓':'○'}</span><div>${ready()?'Readiness checklist complete — begin or update the conformance assessment.':`${count()} of ${total} readiness checks confirmed. You can review code now, but resolve access blockers before deployment.`}<div class="muted" style="font-size:10px;margin-top:5px">Conformance is evidence-based guidance, not an automated certification or release approval.</div></div></div><div class="conformance-hero"><div><div class="eyebrow">Reference implementation</div><h2>Metric View Collaboration Hub</h2><p>React 19 + Databricks AppKit, Node.js/Express, governed OBO metric-view reads, app-owned Lakebase state, Databricks Asset Bundles, Vitest and Playwright.</p><div class="toolbar"><a class="btn" href="${links.reference}" target="_blank" rel="noopener">Open reference code ↗</a><button class="btn secondary" data-copy="conformance-prompt">Copy assessment prompt</button></div></div><div class="scorecard"><strong>${reviewed}/${conformanceDimensions.length}</strong><span>dimensions reviewed</span><div class="score-breakdown"><b>${counts.conformant} conformant</b><b>${counts.partial} partial</b><b>${counts.gap} gaps</b></div></div></div><div class="panel assessment-meta"><h3>Application under review</h3><div class="assessment-fields"><label>Application name<input type="text" data-note="conformance-app" value="${esc(state.notes['conformance-app']||'')}" placeholder="e.g. Dealer performance portal"></label><label>Repository<input type="text" data-note="conformance-repo" value="${esc(state.notes['conformance-repo']||'')}" placeholder="organization/repository"></label><label>Branch / commit<input type="text" data-note="conformance-branch" value="${esc(state.notes['conformance-branch']||'')}" placeholder="branch and commit SHA"></label></div></div><div class="section-head"><h2 class="section-title">Conformance dimensions</h2><small>Choose a status and cite evidence from both repositories</small></div><div class="conformance-grid">${conformanceDimensions.map((d,i)=>`<article class="conformance-card status-${conformanceStatus(d[0])}"><div class="conformance-card-head"><span class="dimension-number">${String(i+1).padStart(2,'0')}</span><div><h3>${d[1]}</h3><p>${d[2]}</p></div><label class="status-field">Status<select data-note="conformance-${d[0]}-status" aria-label="${d[1]} status"><option value="unreviewed" ${conformanceStatus(d[0])==='unreviewed'?'selected':''}>Not reviewed</option><option value="conformant" ${conformanceStatus(d[0])==='conformant'?'selected':''}>Conformant</option><option value="partial" ${conformanceStatus(d[0])==='partial'?'selected':''}>Partial</option><option value="gap" ${conformanceStatus(d[0])==='gap'?'selected':''}>Gap</option></select></label></div><div class="evidence-hint"><strong>Look for</strong> ${d[3]}</div><label class="evidence-label">Evidence, deviation, gap, or next action<textarea data-note="conformance-${d[0]}-evidence" placeholder="Cite file paths, line numbers, test results, and decisions. Do not paste credentials.">${esc(state.notes['conformance-'+d[0]+'-evidence']||'')}</textarea></label></article>`).join('')}</div><div class="columns conformance-actions"><section class="panel"><h3>Run the repository-aware review</h3><p>Open your application repository in VS Code, then run the assessment prompt in Codex. The prompt asks for file-and-line evidence, justified deviations, safe local checks, and a prioritized plan.</p><textarea readonly class="fullprompt" aria-label="App conformance assessment prompt">${esc(conformancePrompt)}</textarea><div class="toolbar"><button class="btn" data-copy="conformance-prompt">Copy prompt ↗</button><button class="btn secondary" data-download="conformance-prompt">Download prompt ↓</button></div></section><section><div class="panel tint"><h3>Interpretation</h3><p><strong>Conformant</strong> means the intended behavior is evidenced. <strong>Partial</strong> means a pattern exists but evidence or coverage is incomplete. <strong>Gap</strong> means a required behavior is absent or materially weaker.</p><p>The reference is not a clone target. Product features and framework choices can differ when the app preserves the platform, security, data, quality, and operational intent—or records an approved deviation.</p></div><div class="panel"><h3>Export the review</h3><div class="toolbar"><button class="btn secondary" data-download="conformance-report">Conformance report ↓</button><button class="btn secondary" data-download="gap-plan">Gap plan ↓</button><button class="btn secondary" data-download="handoff">Handoff ↓</button></div></div></section></div>`}

let scanStatus=state.notes['conformance-scan-time']?{kind:'success',message:'Last automated scan: '+new Date(state.notes['conformance-scan-time']).toLocaleString()}:{kind:'idle',message:'Enter a public repository URL to inspect its default branch.'};
function scannerPanel(){const repo=state.notes['conformance-repo-url']||'';const statusClass='scan-status '+scanStatus.kind;return '<section class="repo-scanner"><div class="scanner-copy"><div class="eyebrow">Automated repository assessment</div><h2>Paste a repo URL. Get a conformance report.</h2><p>Launchpad reads the repository tree and selected configuration, source, documentation, and test files. It compares structural evidence with Metric View Hub and populates the eight dimensions below.</p></div><form id="repo-scan-form" class="repo-scan-form"><label for="repo-url">GitHub or Azure DevOps repository URL</label><div class="repo-url-row"><input id="repo-url" type="url" required maxlength="1000" value="'+esc(repo)+'" placeholder="https://github.com/org/repo or https://dev.azure.com/org/project/_git/repo"><button class="btn" id="run-repo-scan" type="submit" '+(scanStatus.kind==='loading'?'disabled':'')+'>'+(scanStatus.kind==='loading'?'Checking repository…':'Run conformance checks')+'</button></div><div id="scan-result" class="'+statusClass+'" role="status">'+esc(scanStatus.message)+'</div><p class="scanner-boundary">Public repositories work by URL alone. Private repository tokens must never be pasted here. Private GitHub access is currently blocked by the workspace’s Sites integration policy, and no Azure DevOps connector is available; use the local Codex assessment prompt until those connections are enabled.</p></form></section>'}
function applyAutomatedAssessment(data){const repository=data.repository,assessment=data.assessment;state.notes['conformance-repo-url']=repository.url;state.notes['conformance-repo']=repository.name;state.notes['conformance-branch']=[repository.branch,repository.commit].filter(Boolean).join(' · ');state.notes['conformance-provider']=repository.provider;state.notes['conformance-scan-time']=assessment.timestamp;state.notes['conformance-verdict']=assessment.verdict;if(!state.notes['conformance-app'])state.notes['conformance-app']=repository.name.split('/').pop();for(const dimension of assessment.dimensions){state.notes['conformance-'+dimension.id+'-status']=dimension.status;state.notes['conformance-'+dimension.id+'-evidence']=[...dimension.evidence,dimension.note,'Automated checks: '+dimension.checksPassed+'/'+dimension.checksTotal].filter(Boolean).join('\n')}save()}
async function runRepoScan(){if(strictFileMode){scanStatus={kind:'error',message:'Automated scanning is available in the hosted FDE Launchpad. The downloaded app keeps the manual assessment workflow.'};render();return}const input=$('#repo-url'),button=$('#run-repo-scan');if(!input?.reportValidity())return;const repoUrl=input.value.trim();state.notes['conformance-repo-url']=repoUrl;save();scanStatus={kind:'loading',message:'Reading repository evidence and comparing it with Metric View Hub…'};if(button)button.disabled=true;const result=$('#scan-result');if(result){result.className='scan-status loading';result.textContent=scanStatus.message}try{const response=await fetch('/api/conformance',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({repoUrl})});const data=await response.json();if(!response.ok||data.status!=='success')throw Object.assign(new Error(data.message||'The repository could not be assessed.'),{code:data.code});applyAutomatedAssessment(data);scanStatus={kind:'success',message:'Assessment complete: '+data.assessment.counts.conformant+' conformant, '+data.assessment.counts.partial+' partial, '+data.assessment.counts.gap+' gaps. JSONL is ready to export.'};render();toast('Conformance assessment complete')}catch(error){scanStatus={kind:'error',message:error.code==='private_repository'?'This repository is private. URL-only access cannot read it safely. Use the local Codex prompt until a GitHub or Azure DevOps Site connection is enabled.':(error.message||'The repository could not be assessed.')};render()}}
function build2(){return build().replace('<div class="conformance-hero">',scannerPanel()+'<div class="conformance-hero">').replace('data-download="conformance-report">Conformance report ↓','data-download="conformance-jsonl">JSONL report ↓')}

const activeSpec=globalThis.FDE_CONFORMANCE_SPEC;
let importedReportText='',importedReportRecords=[],importedReportValidation=null;
let storedReports=[],storedReportsState='idle',storedReportsMessage='',activeAssessmentId='';
function specControls(){return activeSpec.dimensions.flatMap(d=>d.controls.map(control=>({...control,dimension:d.id,dimensionTitle:d.title})))}
function canonicalAgentPrompt(){return [
 'Assess the application in my currently open local repository against the attached Servco FDE conformance specification JSON.',
 '',
 'Use the specification file as the authoritative control set, report schema, status vocabulary, and pinned Metric View Hub reference. Evaluate every control.',
 '',
 'Keep repository access and command execution inside this local development environment. Do not connect to FDE Launchpad, deploy, provision resources, change access, modify tracked source files, or send source code, credentials, or secrets anywhere.',
 '',
 'Inspect local files and configuration, cite file paths and line ranges, and run only existing repository-defined checks plus explicitly read-only Databricks commands. A pass requires evidence. Use needs_review when safe verification is unavailable.',
 '',
 'Produce UTF-8 JSONL named fde-conformance-<project>-<commit>.jsonl with one assessment record, one record for every control, optional command and exception records, and one summary record. Validate it locally against the specification before finishing.',
 '',
 'Show me the verdict, counts, unresolved blockers, and output file path. Do not upload or submit the report; I will import it into Launchpad locally.'
 ].join('\n')}
function blankConformanceReport(){const timestamp=new Date().toISOString(),common={format:'fde-conformance-report',schema_version:activeSpec.reportSchema.schemaVersion,spec_version:activeSpec.specVersion,timestamp};const project='replace-with-local-project',commit='replace-with-commit-sha';const records=[{...common,type:'assessment',project,commit,profile:activeSpec.profile,reference_commit:activeSpec.reference.commit},...specControls().map(control=>({...common,type:'control',control_id:control.id,dimension:control.dimension,severity:control.severity,status:'not_run',evidence:[],finding:'Assessment not yet run.',remediation:null})),{...common,type:'summary',project,commit,verdict:'not_run',counts:{pass:0,fail:0,needs_review:0,not_applicable:0,accepted_exception:0,not_run:specControls().length}}];return records.map(record=>JSON.stringify(record)).join('\n')+'\n'}
conformanceJsonl=()=>importedReportText||blankConformanceReport();
const previousArtifactText=artifactText;artifactText=id=>id==='conformance-prompt'?canonicalAgentPrompt():previousArtifactText(id);
function downloadConformanceSpec(){downloadText(JSON.stringify(activeSpec,null,2)+'\n','servco-fde-conformance-spec-'+activeSpec.specVersion+'.json','application/json');toast('Conformance specification downloaded')}
function parseConformanceReport(text){if(typeof text!=='string'||new TextEncoder().encode(text).length>5*1024*1024)throw new Error('Choose a JSONL report no larger than 5 MB.');const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(line=>line.trim());if(!lines.length)throw new Error('The report is empty.');if(lines.length>5000)throw new Error('The report contains too many records.');return lines.map((line,index)=>{try{const record=JSON.parse(line);if(!record||typeof record!=='object'||Array.isArray(record))throw new Error();return record}catch{throw new Error('Invalid JSON object on line '+(index+1)+'.')}})}
function validateConformanceRecords(records){const controls=new Map(specControls().map(control=>[control.id,control])),seen=new Set(),errors=[],warnings=[],counts=Object.fromEntries(activeSpec.statuses.map(status=>[status,0])),typeCounts={};records.forEach((record,index)=>{const line=index+1;typeCounts[record.type]=(typeCounts[record.type]||0)+1;if(record.format!==activeSpec.reportSchema.format)errors.push('Line '+line+': unsupported format.');if(String(record.schema_version||record.schemaVersion||'')!==activeSpec.reportSchema.schemaVersion)errors.push('Line '+line+': unsupported schema version.');if(record.type==='control'){if(!controls.has(record.control_id))errors.push('Line '+line+': unknown control '+String(record.control_id)+'.');else seen.add(record.control_id);if(!activeSpec.statuses.includes(record.status))errors.push('Line '+line+': invalid status.');else counts[record.status]++;if(record.status==='pass'&&(!Array.isArray(record.evidence)||!record.evidence.length))errors.push('Line '+line+': pass requires evidence.');if(record.status==='accepted_exception'&&!record.exception_id)errors.push('Line '+line+': accepted_exception requires exception_id.')}});for(const type of ['assessment','summary'])if((typeCounts[type]||0)!==1)errors.push('Report must contain exactly one '+type+' record.');for(const control of controls.values())if(!seen.has(control.id))errors.push('Missing control record: '+control.id+'.');if(!typeCounts.command)warnings.push('No command execution records were supplied.');return {valid:!errors.length,counts,errors:errors.slice(0,100),warnings:warnings.slice(0,100),controlCount:seen.size,expectedControlCount:controls.size,recordCount:records.length}}
function reportViewer(){if(!importedReportValidation)return '<div class="report-empty"><strong>No report loaded</strong><span>Import the JSONL created by the local agent. The file is parsed and validated in this browser.</span></div>';const validation=importedReportValidation,controlRecords=importedReportRecords.filter(record=>record.type==='control'),blockers=controlRecords.filter(record=>{const control=specControls().find(item=>item.id===record.control_id);return control?.severity==='blocker'&&['fail','needs_review','not_run'].includes(record.status)});const countCards=activeSpec.statuses.map(status=>'<div><strong>'+validation.counts[status]+'</strong><span>'+status.replace('_',' ')+'</span></div>').join('');const issues=[...validation.errors.map(message=>'<li class="error">'+esc(message)+'</li>'),...validation.warnings.map(message=>'<li class="warning">'+esc(message)+'</li>')].join('');const blockerRows=blockers.map(record=>'<tr><td>'+esc(record.control_id)+'</td><td>'+esc(specControls().find(item=>item.id===record.control_id)?.title||'Unknown control')+'</td><td><span class="report-status '+esc(record.status)+'">'+esc(record.status.replace('_',' '))+'</span></td><td>'+esc(record.finding||'No finding supplied')+'</td></tr>').join('');return '<div class="report-verdict '+(validation.valid?'valid':'invalid')+'"><strong>'+(validation.valid?'Schema valid':'Validation issues found')+'</strong><span>'+validation.controlCount+' of '+validation.expectedControlCount+' controls · '+validation.recordCount+' records</span></div><div class="report-counts">'+countCards+'</div>'+(issues?'<ul class="report-issues">'+issues+'</ul>':'')+'<div class="section-head"><h3>Unresolved blockers</h3><span>'+blockers.length+'</span></div>'+(blockerRows?'<div class="report-table-wrap"><table class="report-table"><thead><tr><th>Control</th><th>Requirement</th><th>Status</th><th>Finding</th></tr></thead><tbody>'+blockerRows+'</tbody></table></div>':'<div class="report-empty compact">No unresolved blocker controls were found in this report.</div>')+'<div class="toolbar"><button class="btn secondary" id="download-imported-report">Download JSONL report</button><button class="btn secondary" id="clear-imported-report">Clear report</button></div>'}
async function importConformanceFile(file){if(!file)return;try{const text=await file.text(),records=parseConformanceReport(text);importedReportText=text.endsWith('\n')?text:text+'\n';importedReportRecords=records;importedReportValidation=validateConformanceRecords(records);render();toast(importedReportValidation.valid?'Report imported and validated':'Report imported with validation issues')}catch(error){toast(error.message||'The report could not be imported')}}
function controlIndex(){return activeSpec.dimensions.map(d=>'<section class="spec-dimension"><div class="spec-dimension-head"><div><span class="eyebrow">'+esc(d.id)+'</span><h3>'+esc(d.title)+'</h3><p>'+esc(d.intent)+'</p></div><strong>'+d.controls.length+' controls</strong></div>'+d.controls.map(control=>'<details class="spec-control"><summary><span>'+esc(control.id)+'</span><strong>'+esc(control.title)+'</strong><em class="severity '+esc(control.severity)+'">'+esc(control.severity)+'</em></summary><div class="spec-control-body"><p>'+esc(control.requirement)+'</p><div><strong>Evidence</strong><ul>'+control.evidence.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul></div><div><strong>Safe automated checks</strong><ul>'+control.automatedChecks.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul></div><div><strong>Accepted alternative</strong><p>'+esc(control.acceptedAlternatives)+'</p></div></div></details>').join('')+'</section>').join('')}
function agentConformancePage(){const totalControls=specControls().length;return heading('Conformance authority','Keep the code local. Bring back evidence.','Launchpad publishes the rules. Your agent assesses the repository inside your development environment and returns a portable JSONL report.')+'<section class="authority-hero"><div><div class="eyebrow">Trust-preserving assessment</div><h2>One agent. Two trusted inputs.</h2><p>The agent can read Launchpad’s versioned specification and the local application repository. Launchpad never needs repository credentials or source-code access.</p><div class="toolbar"><button class="btn light" id="copy-agent-prompt">Copy agent instructions</button><button class="btn ghost-light" id="download-spec">Download specification</button></div></div><div class="authority-meta"><span>Specification</span><strong>'+esc(activeSpec.specVersion)+'</strong><span>Controls</span><strong>'+totalControls+'</strong><span>Reference commit</span><code>'+esc(activeSpec.reference.commit.slice(0,12))+'</code></div></section><section class="trust-flow" aria-label="Conformance workflow"><div><strong>Launchpad</strong><span>Versioned controls and report schema</span></div><i>+</i><div><strong>Local repository</strong><span>Source, configuration and tests stay local</span></div><i>=</i><div><strong>Local agent</strong><span>Runs checks and collects evidence</span></div><i>→</i><div><strong>JSONL report</strong><span>Portable findings without source-code transfer</span></div></section><div class="columns authority-columns"><section><div class="panel agent-card"><div class="section-head"><h2 class="section-title">Point your agent at Launchpad</h2><span class="pill">Read-only assessment</span></div><p>Open the application repository in Codex, then paste these instructions. The agent can use the Site’s private tools when installed or read the canonical endpoints directly.</p><textarea readonly class="fullprompt" aria-label="Canonical conformance agent instructions">'+esc(canonicalAgentPrompt())+'</textarea><div class="toolbar"><button class="btn" id="copy-agent-prompt-secondary">Copy instructions</button><a class="btn secondary" href="/conformance/agent.md" target="_blank" rel="noopener">Open canonical instructions</a><a class="btn secondary" href="/conformance/spec.json" target="_blank" rel="noopener">Open specification JSON</a></div></div></section><section><div class="panel tint"><h3>What stays inside the repository</h3><ul><li>Source code and configuration contents</li><li>Repository credentials and remote access</li><li>Command execution and build output</li><li>Databricks profiles, tokens and secrets</li></ul></div><div class="panel"><h3>What the report may contain</h3><ul><li>Project name, branch and commit SHA</li><li>File paths and line ranges</li><li>Redacted command outcomes and hashes</li><li>Findings, exceptions and remediation</li></ul></div></section></div><section class="report-import"><div class="section-head"><div><div class="eyebrow">Local report viewer</div><h2>Import the agent’s JSONL report</h2></div><span class="pill">Nothing uploaded</span></div><div class="report-drop" id="report-drop" tabindex="0" role="button" aria-label="Choose a JSONL conformance report"><strong>Drop a JSONL report here</strong><span>or choose a file from this device · maximum 5 MB</span><button class="btn secondary" id="choose-report-file" type="button">Choose JSONL report</button><input id="conformance-report-file" type="file" accept=".jsonl,application/x-ndjson,application/json" hidden></div><div id="report-viewer">'+reportViewer()+'</div></section><div class="section-head spec-head"><div><div class="eyebrow">Specification '+esc(activeSpec.specVersion)+'</div><h2 class="section-title">Conformance controls</h2></div><span>'+totalControls+' controls across '+activeSpec.dimensions.length+' dimensions</span></div><div class="spec-index">'+controlIndex()+'</div><div class="source-note">Metric View Hub is a pattern library, not a clone target. Accepted alternatives must preserve the control’s platform, security, data, quality or operational intent and include evidence.</div>'}

const copyIcon='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h4"/></svg>';
const launchpadMcpUrl='https://servco-fde-launchpad.servco.chatgpt.site/mcp';
function mcpVerifiedAt(){return state.notes['fde-mcp-verified-at']||''}
function mcpVerificationPrompt(){return [
 'Verify my FDE Launchpad MCP connection. Do not assess or modify the repository yet.',
 '',
 '1. Call get_conformance_spec and report its spec version and total control count.',
 '2. Call get_my_conformance_reports with limit 1 and report whether the authenticated request succeeded. Do not print report contents.',
 '3. Confirm that validate_conformance_report and submit_conformance_report are available, but do not call either one.',
 '',
 'Return exactly one of these outcomes:',
 '- FDE Launchpad MCP verified — include spec version, control count, authenticated identity check, and the four required tool names.',
 '- FDE Launchpad MCP not ready — identify the missing connection, authentication, or tools and stop.'
 ].join('\n')}
function mcpPreflightPanel(){
 const verified=mcpVerifiedAt(),cliAdd='codex mcp add fde-launchpad --url '+launchpadMcpUrl,cliLogin='codex mcp login fde-launchpad';
 return '<section class="mcp-preflight '+(verified?'is-verified':'')+'"><div class="preflight-title"><div><div class="eyebrow">Required preflight</div><h2>Connect and verify FDE Launchpad MCP</h2><p>The automated workflow requires tool discovery, OAuth, and authenticated report access. Complete this once before asking Codex to assess a repository.</p></div><div class="connection-badge"><span></span>'+(verified?'Confirmed by you':'Not yet confirmed')+'</div></div><div class="preflight-steps"><article><div class="step-kicker">Step 1</div><h3>Add the MCP server</h3><p>Codex CLI and the IDE extension share MCP configuration. Run this in a terminal:</p><pre class="code"><code>'+esc(cliAdd)+'</code></pre><p class="step-note">IDE alternative: gear menu → MCP servers → Add server → Streamable HTTP → paste <code>'+esc(launchpadMcpUrl)+'</code> → Save.</p></article><article><div class="step-kicker">Step 2</div><h3>Authenticate and restart</h3><p>Complete the private Site sign-in, then restart the IDE extension or Codex session.</p><pre class="code"><code>'+esc(cliLogin)+'</code></pre><p class="step-note">In the IDE MCP server list, choose <strong>Authenticate</strong> instead. Use <code>codex mcp list</code> or <code>/mcp</code> to confirm the server is configured.</p></article><article><div class="step-kicker">Step 3</div><h3>Verify real tool access</h3><p>Give Codex this read-only check. It verifies the specification tools and authenticated report access without assessing your code.</p><textarea readonly class="fullprompt mcp-check" aria-label="FDE Launchpad MCP verification prompt">'+esc(mcpVerificationPrompt())+'</textarea><div class="toolbar"><button class="btn secondary" id="copy-mcp-verification" type="button">Copy verification prompt</button>'+(verified?'<button class="subtle" id="reset-mcp-verification" type="button">Reset confirmation</button>':'<button class="btn" id="confirm-mcp-verification" type="button">My agent returned “MCP verified”</button>')+'</div></article></div>'+(verified?'<div class="preflight-ready"><strong>Ready to assess</strong><span>Confirmed '+esc(new Date(verified).toLocaleString())+'. The short repository prompt is now the primary workflow.</span></div>':'<div class="preflight-waiting"><strong>Assessment prompt locked</strong><span>Confirm only after Codex successfully returns “FDE Launchpad MCP verified.” This browser cannot inspect another Codex session directly.</span></div>')+'</section>';
}
function sitePluginPreflightPanel(){
 const verified=mcpVerifiedAt(),cleanup='codex mcp remove fde-launchpad';
 return '<section class="mcp-preflight '+(verified?'is-verified':'')+'"><div class="preflight-title"><div><div class="eyebrow">Required preflight</div><h2>Connect the FDE Launchpad plugin</h2><p>Sites publishes Launchpad’s tools through a private plugin for ChatGPT and Codex. Do not add the raw Site MCP URL as a custom server; that path cannot complete the Site’s OAuth flow.</p></div><div class="connection-badge"><span></span>'+(verified?'Confirmed by you':'Not yet confirmed')+'</div></div><div class="mcp-correction"><strong>Previously tried the terminal command?</strong><span>Remove the incomplete global entry before continuing:</span><pre class="code"><code>'+esc(cleanup)+'</code></pre></div><div class="preflight-steps"><article><div class="step-kicker">Step 1</div><h3>Install or connect the plugin</h3><p>In ChatGPT, open <strong>Plugins → Personal → Created by you → FDE Launchpad</strong>. Choose <strong>Install</strong> or <strong>Connect</strong> as shown.</p><p class="step-note">If FDE Launchpad is not listed, stop here. The Site’s private plugin has not been provisioned or exposed correctly. Do not substitute <code>codex mcp add</code>.</p></article><article><div class="step-kicker">Step 2</div><h3>Refresh Codex</h3><p>After the plugin is connected, open the application repository and start a new Codex chat or session so the tool catalog refreshes.</p><p class="step-note">The Site plugin is the shared connection for ChatGPT and Codex. It does not require a separate local MCP configuration or OAuth client registration.</p></article><article><div class="step-kicker">Step 3</div><h3>Verify real tool access</h3><p>Give Codex this read-only check. It verifies specification tools and authenticated report access without assessing your code.</p><textarea readonly class="fullprompt mcp-check" aria-label="FDE Launchpad MCP verification prompt">'+esc(mcpVerificationPrompt())+'</textarea><div class="toolbar"><button class="btn secondary" id="copy-mcp-verification" type="button">Copy verification prompt</button>'+(verified?'<button class="subtle" id="reset-mcp-verification" type="button">Reset confirmation</button>':'<button class="btn" id="confirm-mcp-verification" type="button">My agent returned “MCP verified”</button>')+'</div></article></div>'+(verified?'<div class="preflight-ready"><strong>Ready to assess</strong><span>Confirmed '+esc(new Date(verified).toLocaleString())+'. The short repository prompt is now the primary workflow.</span></div>':'<div class="preflight-waiting"><strong>Assessment prompt locked</strong><span>Confirm only after Codex successfully returns “FDE Launchpad MCP verified.” This browser cannot inspect another Codex session directly.</span></div>')+'</section>';
}
mcpPreflightPanel=sitePluginPreflightPanel;
function storedReportsPanel(){
 const reportCards=storedReports.map(report=>'<button class="stored-report" type="button" data-assessment-id="'+esc(report.id)+'"><span><strong>'+esc(report.project_name)+'</strong><small>'+esc(report.commit_sha)+' · spec '+esc(report.spec_version)+'</small></span><span><em>'+esc(String(report.verdict||'needs_review').replaceAll('_',' '))+'</em><small>'+esc(new Date(report.updated_at).toLocaleString())+'</small></span></button>').join('');
 const content=storedReportsState==='loading'?'<div class="report-empty compact">Loading your assessments…</div>':storedReportsState==='error'?'<div class="report-empty compact"><strong>Assessments unavailable</strong><span>'+esc(storedReportsMessage)+'</span></div>':reportCards||'<div class="report-empty compact"><strong>No submitted assessments yet</strong><span>After you approve submission, your agent can send the validated report and return a link here.</span></div>';
 return '<section class="submitted-reports"><div class="section-head"><div><div class="eyebrow">Agent-submitted reports</div><h2>Your conformance assessments</h2></div><button class="btn secondary" id="refresh-stored-reports" type="button">Refresh</button></div><p>Launchpad stores only the sanitized JSONL report after you confirm submission. Source code, repository credentials, and command execution remain local.</p><div class="stored-report-list">'+content+'</div></section>';
}
async function loadStoredReports(){
 if(strictFileMode)return;
 storedReportsState='loading';storedReportsMessage='';if(page==='build')render();
 try{const response=await fetch('/api/assessments?limit=10'),data=await response.json();if(!response.ok||data.status!=='success')throw new Error(data.message||'Reports could not be loaded.');storedReports=Array.isArray(data.reports)?data.reports:[];storedReportsState='loaded'}
 catch(error){storedReports=[];storedReportsState='error';storedReportsMessage=error.message||'Reports could not be loaded.'}
 if(page==='build')render();
}
async function loadStoredAssessment(id){
 if(strictFileMode||!id)return;
 activeAssessmentId=id;storedReportsMessage='Loading the selected assessment…';
 try{const response=await fetch('/api/assessments/'+encodeURIComponent(id)),data=await response.json();if(!response.ok||data.status!=='success')throw new Error(data.message||'Assessment could not be loaded.');const text=data.report.report_jsonl,records=parseConformanceReport(text);importedReportText=text.endsWith('\n')?text:text+'\n';importedReportRecords=records;importedReportValidation=validateConformanceRecords(records);storedReportsMessage='';if(page==='build')render();toast('Submitted assessment loaded')}
 catch(error){storedReportsMessage=error.message||'Assessment could not be loaded.';toast(storedReportsMessage)}
}
function scheduleConformanceData(){
 if(page!=='build'||strictFileMode)return;
 const requested=new URLSearchParams(location.search).get('assessment')||'';
 if(requested&&requested!==activeAssessmentId){queueMicrotask(()=>loadStoredAssessment(requested));return}
 if(storedReportsState==='idle')queueMicrotask(loadStoredReports);
}
function offlineWorkflowPanel(){
 return '<section class="offline-workflow"><div class="section-head"><div><div class="eyebrow">Supported workflow</div><h2>Assess locally. Import the evidence.</h2></div><span class="pill">No MCP required</span></div><p>Launchpad does not need repository access. Download the versioned specification, give it to Codex inside the application repository, and bring the generated JSONL report back to this browser.</p><div class="offline-steps"><article><strong>1. Download the specification</strong><span>Save the JSON file where Codex can read it. It contains all controls, statuses, evidence rules, and the pinned reference commit.</span><button class="btn secondary" id="download-spec-offline" type="button">Download specification</button></article><article><strong>2. Run the local assessment</strong><span>Open the repository in Codex, attach or identify the downloaded specification, and paste the assessment prompt below.</span><button class="btn secondary" id="copy-offline-prompt" type="button">Copy assessment prompt</button></article><article><strong>3. Import the JSONL</strong><span>Codex writes the report locally. Return here to validate the schema, review blockers, and download the same evidence file.</span><button class="btn secondary" id="jump-report-import" type="button">Go to report import</button></article></div><div class="platform-note"><strong>Current platform boundary</strong><span>Automated MCP validation, agent submission, persistent assessment history, and returned report links are intentionally omitted until Sites provisions the required private plugin.</span></div></section>';
}
function offlineAgentConformancePage(){
 return baseAgentConformancePage()
  .replace('<section class="authority-hero">',offlineWorkflowPanel()+'<section class="authority-hero">')
  .replace('Point your agent at Launchpad','Run the assessment inside your repository')
  .replace('Open the application repository in Codex, then paste these instructions. The agent can use the Site’s private tools when installed or read the canonical endpoints directly.','Download the specification above, make it available to Codex in the application repository, then paste this local-only assessment prompt.')
  .replace('<span class="pill">Read-only assessment</span>','<span class="pill">Local-only assessment</span>')
  .replace('Local report viewer','JSONL report viewer')
  .replace('Import the agent’s JSONL report','Import the local JSONL report')
  .replace('Nothing uploaded','Browser-local');
}
function enhancedAgentConformancePage(){
 const verified=!!mcpVerifiedAt();
 return baseAgentConformancePage()
  .replace('<section class="authority-hero">',mcpPreflightPanel()+'<section class="authority-hero">')
  .replace('Point your agent at Launchpad','Start the conformance assessment')
  .replace('Open the application repository in Codex, then paste these instructions. The agent can use the Site’s private tools when installed or read the canonical endpoints directly.',verified?'Open the application repository in Codex and use this short request. Codex retrieves the complete procedure and current specification through the verified MCP connection.':'Complete the MCP preflight above before starting. The short request intentionally stops if the required Launchpad tools are unavailable.')
  .replace('<span class="pill">Read-only assessment</span>','<span class="pill">'+(verified?'MCP ready':'Preflight required')+'</span>')
  .replace('<button class="btn light" id="copy-agent-prompt">Copy agent instructions</button>','<button class="btn light" id="copy-agent-prompt" '+(verified?'':'disabled title="Complete the MCP preflight first"')+'>Copy assessment prompt</button>')
  .replace('<button class="btn" id="copy-agent-prompt-secondary">Copy instructions</button>','<button class="btn" id="copy-agent-prompt-secondary" '+(verified?'':'disabled title="Complete the MCP preflight first"')+'>Copy assessment prompt</button>')
  .replace('<section class="report-import">',storedReportsPanel()+'<section class="report-import">')
  .replace('Local report viewer','Offline fallback')
  .replace('Import the agent’s JSONL report','Import a JSONL report from this device')
  .replace('Nothing uploaded','Local only');
}
const baseAgentConformancePage=agentConformancePage;
agentConformancePage=offlineAgentConformancePage;
const baseRender=render;
render=function(){baseRender()};
document.addEventListener('click',event=>{
 const button=event.target.closest('button');if(!button)return;
 if(button.id==='download-spec-offline')downloadConformanceSpec();
 if(button.id==='copy-offline-prompt'){copyText(canonicalAgentPrompt()).then(()=>toast('Local assessment prompt copied')).catch(()=>toast('Clipboard unavailable. Select and copy the prompt manually.'))}
 if(button.id==='jump-report-import')document.querySelector('.report-import')?.scrollIntoView({behavior:'smooth',block:'start'});
 if(button.id==='copy-mcp-verification'){copyText(mcpVerificationPrompt()).then(()=>toast('MCP verification prompt copied')).catch(()=>toast('Clipboard unavailable. Select and copy the prompt manually.'))}
 if(button.id==='confirm-mcp-verification'){state.notes['fde-mcp-verified-at']=new Date().toISOString();save();render();toast('MCP preflight confirmed')}
 if(button.id==='reset-mcp-verification'){delete state.notes['fde-mcp-verified-at'];save();render();toast('MCP confirmation reset')}
 if(button.id==='refresh-stored-reports')loadStoredReports();
 if(button.dataset.assessmentId){
  const id=button.dataset.assessmentId,url=new URL(location.href);url.searchParams.set('assessment',id);url.hash='build';history.replaceState({},'',url);activeAssessmentId='';loadStoredAssessment(id);
 }
});

function enhanceCodeBlocks(){
 document.querySelectorAll('pre.code,textarea.fullprompt').forEach(block=>{
  const wrapper=document.createElement('div');wrapper.className='code-block';
  block.before(wrapper);wrapper.append(block);
  const button=document.createElement('button');button.type='button';button.className='code-copy';
  button.setAttribute('aria-label','Copy '+(block.matches('textarea')?'preflight prompt':'code to clipboard'));
  button.title='Copy to clipboard';button.innerHTML=copyIcon;
  button.addEventListener('click',async()=>{
   const value=block.matches('textarea')?block.value:block.textContent;
   try{await copyText(value);button.innerHTML='<span aria-hidden="true">✓</span>';button.title='Copied';toast('Copied to clipboard');setTimeout(()=>{if(button.isConnected){button.innerHTML=copyIcon;button.title='Copy to clipboard'}},2000)}
   catch{toast('Could not copy. Select the code and copy it manually.')}
  });wrapper.append(button);
 });
}
async function copyText(value){
 if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);return}
 const previous=document.activeElement,field=document.createElement('textarea');field.value=value;field.setAttribute('readonly','');field.style.cssText='position:fixed;left:-9999px;top:0';document.body.append(field);field.select();
 try{if(!document.execCommand('copy'))throw new Error('Copy unavailable')}finally{field.remove();previous?.focus()}
}

function navMarkup(){return navs.map((n,i)=>`${i===6?'<div class="nav-label">Build & resources</div>':''}<a href="#${n[0]}" class="${n[0]===page?'active':''}" ${n[0]===page?'aria-current="page"':''}><span class="icon">${n[1]}</span>${n[2]}</a>`).join('')}
let menuReturnFocus=null;
function openMobileMenu(){const menu=$('#mobile-menu');menuReturnFocus=document.activeElement;menu.hidden=false;document.body.classList.add('menu-open');document.querySelector('.shell').inert=true;document.querySelector('aside').inert=true;$('#menu-toggle').setAttribute('aria-expanded','true');requestAnimationFrame(()=>$('#menu-close').focus())}
function closeMobileMenu(restoreFocus=true){const menu=$('#mobile-menu');if(menu.hidden)return;menu.hidden=true;document.body.classList.remove('menu-open');document.querySelector('.shell').inert=false;document.querySelector('aside').inert=false;$('#menu-toggle').setAttribute('aria-expanded','false');if(restoreFocus&&menuReturnFocus)menuReturnFocus.focus()}
function render(){page=navs.some(n=>n[0]===location.hash.slice(1))?location.hash.slice(1):'overview';const markup=navMarkup();$('#nav').innerHTML=markup;$('#mobile-nav').innerHTML=markup;$('#breadcrumb').textContent=navs.find(n=>n[0]===page)[2];$('#main').innerHTML=page==='overview'?overview():page==='toolkit'?toolkitPage():page==='progress'?progressPage():page==='verification'?verification():page==='artifacts'?artifactPage():page==='build'?agentConformancePage():groupPage(groups.find(g=>g.id===page));enhanceCodeBlocks();}
document.addEventListener('click',async e=>{if(e.target.closest('#mobile-nav a'))closeMobileMenu(false);const b=e.target.closest('button');if(!b)return;if(b.id==='menu-toggle')openMobileMenu();if(b.id==='menu-close'||b.dataset.closeMenu!==undefined)closeMobileMenu();if(b.id==='export-progress')exportProgress();if(b.id==='create-progress-file'||b.id==='gate-create-progress-file')await connectProgressFile(false);if(b.id==='open-progress-file'||b.id==='gate-open-progress-file')await connectProgressFile(true);if(b.id==='reconnect-progress-file')await reconnectRememberedFile();if(b.id==='import-progress')$('#progress-import-input').click();if(b.dataset.tool)document.getElementById('tool-'+b.dataset.tool)?.scrollIntoView({block:'start'});if(b.dataset.os){state.os=b.dataset.os;save();render()}if(b.dataset.download)download(b.dataset.download);if(b.dataset.copy){try{await copyText(artifactText(b.dataset.copy));toast('Copied to clipboard')}catch{toast('Clipboard unavailable. Download the artifact instead.')}}});
document.addEventListener('click',async e=>{const button=e.target.closest('button');if(!button)return;if(['copy-agent-prompt','copy-agent-prompt-secondary'].includes(button.id)){try{await copyText(canonicalAgentPrompt());toast('Agent instructions copied')}catch{toast('Clipboard unavailable. Select and copy the instructions manually.')}}if(button.id==='download-spec')downloadConformanceSpec();if(button.id==='choose-report-file')$('#conformance-report-file')?.click();if(button.id==='download-imported-report'&&importedReportText)downloadText(importedReportText,'fde-conformance-report.jsonl');if(button.id==='clear-imported-report'){importedReportText='';importedReportRecords=[];importedReportValidation=null;render();toast('Imported report cleared')}});
document.addEventListener('dragover',e=>{if(e.target.closest('#report-drop')){e.preventDefault();e.target.closest('#report-drop').classList.add('dragging')}});
document.addEventListener('dragleave',e=>{if(e.target.closest('#report-drop'))e.target.closest('#report-drop').classList.remove('dragging')});
document.addEventListener('drop',e=>{const zone=e.target.closest('#report-drop');if(zone){e.preventDefault();zone.classList.remove('dragging');importConformanceFile(e.dataTransfer?.files?.[0])}});
document.addEventListener('keydown',e=>{const menu=$('#mobile-menu');if(menu.hidden)return;if(e.key==='Escape'){e.preventDefault();closeMobileMenu();return}if(e.key==='Tab'){const items=[...menu.querySelectorAll('button,a[href]')].filter(el=>!el.disabled);const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});
document.addEventListener('keydown',e=>{if(e.target.id==='report-drop'&&['Enter',' '].includes(e.key)){e.preventDefault();$('#conformance-report-file')?.click()}});
document.addEventListener('change',async e=>{if(e.target.id==='progress-import-input'){const file=e.target.files[0];if(file){try{const parsed=await readProgressFile(file);await writeQueue;applyProgress(parsed);toast('Progress imported.')}catch(error){toast(error.message)}}}if(e.target.dataset.check){state.checks[e.target.dataset.check]=e.target.checked;save();const g=groups.find(g=>g.id===page);if(g){const counter=$('.bigprogress');if(counter)counter.textContent=completed(g)+'/'+g.items.length}toast(e.target.checked?'Confirmation recorded':'Confirmation cleared')}if(e.target.dataset.note?.endsWith('-status')){state.notes[e.target.dataset.note]=e.target.value;save();render();toast('Conformance status recorded')}});
document.addEventListener('change',e=>{if(e.target.id==='conformance-report-file')importConformanceFile(e.target.files?.[0])});
document.addEventListener('input',e=>{if(e.target.id==='participant-name'){state.participant.name=e.target.value;save()}if(e.target.id==='participant-cohort'){state.participant.cohort=e.target.value;save()}if(e.target.dataset.note){state.notes[e.target.dataset.note]=e.target.value;save()}if(e.target.id==='artifact-search')$('#artifact-grid').innerHTML=artifactCards(e.target.value)});
document.addEventListener('submit',e=>{if(e.target.id==='repo-scan-form'){e.preventDefault();runRepoScan()}});
$('#export').addEventListener('click',exportProgress);if(strictFileMode)restoreRememberedFile();window.addEventListener('hashchange',()=>{closeMobileMenu(false);render();window.scrollTo(0,0)});render();
