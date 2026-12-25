import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const files={'/index.html':'text/html; charset=utf-8','/app.js':'text/javascript; charset=utf-8','/sync.js':'text/javascript; charset=utf-8','/kana-data.js':'text/javascript; charset=utf-8','/ATTRIBUTION.txt':'text/plain; charset=utf-8'};
const assets=Object.fromEntries(Object.entries(files).map(([name,type])=>[name,{type,body:readFileSync('dist'+name,'utf8')}]));
mkdirSync('build',{recursive:true});
writeFileSync('build/worker.mjs',readFileSync('src/worker.js','utf8')+'\nconst assets='+JSON.stringify(assets)+';\nexport default {fetch(req,env){return route(req,env,assets)}};\n');
console.log('Worker bundle generated');
