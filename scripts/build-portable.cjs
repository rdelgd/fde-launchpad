const fs=require('fs');
const root=require('path').join(__dirname,'..','site');
let html=fs.readFileSync(root+'/index.html','utf8');
html=html.replace('Servco FDE cohort guide: learn the engineering toolkit, prepare your environment, verify access, and build your first internal application.','Servco FDE cohort guide: prepare your environment and verify Databricks application conformance against Metric View Hub.');
const css=fs.readFileSync(root+'/style.css','utf8');
const toolkitDir=root+'/toolkit';
const toolkitImages={};
for(const name of fs.readdirSync(toolkitDir)){
 if(!name.endsWith('.webp'))continue;
 toolkitImages[name]='data:image/webp;base64,'+fs.readFileSync(toolkitDir+'/'+name).toString('base64');
}
html=html.replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css.replace(/<\/style/gi,'<\\/style')+'</style>');
html=html.replace('<script src="progress-store.js"></script>','<script>window.FDE_LOCAL_APP=true;window.FDE_TOOLKIT_IMAGES='+JSON.stringify(toolkitImages)+'</script><script src="progress-store.js"></script>');
html=html.replace('<script src="app.js"></script>','<script src="conformance-spec.js"></script><script src="app.js"></script>');
for(const name of ['progress-store.js','conformance-spec.js','app.js']){const code=fs.readFileSync(root+'/'+name,'utf8');html=html.replace('<script src="'+name+'"></script>',()=>'<script>'+code.replace(/<\/script/gi,'<\\/script')+'</script>')}
fs.writeFileSync(root+'/FDE-Launchpad.html',html);
console.log('Built self-contained local app.');
