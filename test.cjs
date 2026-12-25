const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const items=new Map();const elem=()=>({setAttribute(){},removeAttribute(){},append(){},replaceChildren(){}});const document={getElementById(id){if(!items.has(id))items.set(id,elem());return items.get(id)},createElement:elem};
let data;
const v=vm.createContext({document,localStorage:{getItem:()=>data,setItem:(_,x)=>data=x},setInterval(){},assert});
vm.runInContext(fs.readFileSync('dist/kana-data.js','utf8')+'\n'+fs.readFileSync('dist/app.js','utf8').replace(/reset\(\);\s*$/,'')+`
paint=()=>{}; stats=()=>{};
for(const t of ['h','k']){
 tab=t;assert.equal(arr[t].length,46);
 for(const c of arr[t].slice(0,45)){mode='test';ch=c;completed();}
 assert.equal(count(t),45);const p=s.points;
 ch=arr[t][45];mode='learn';completed();assert.equal(s.points,p+1);
 mode='test';completed();assert.equal(s.points,p+1);
 completed();assert.equal(s.points,p+1);
}
assert.equal(s.points,2);
$('exchange').onclick();assert.equal(s.points,1);assert.equal(s.tickets,1);
$('use').onclick();assert.equal(s.tickets,1);assert.equal($('parent').hidden,false);
$('cancel').onclick();assert.equal(s.tickets,1);
$('start').onclick();assert.equal(s.tickets,0);assert.ok(s.deadline-Date.now()>599000);
const ref=Array.from({length:20},(_,i)=>({x:10+i*2,y:20}));
assert.ok(check(ref,ref));assert.ok(!check([...ref].reverse(),ref));assert.ok(!check(ref.slice(0,5),ref)); const wavy=ref.map((p,i)=>({x:p.x+6,y:p.y+9+6*Math.sin(i)}));assert.ok(check(wavy,ref)); const other=ref.map(p=>({x:p.x,y:p.y+21}));assert.ok(!check(other,ref,[ref,other]));
const arc=Array.from({length:25},(_,i)=>({x:20+18*Math.sin(Math.PI*i/24),y:20+i*2}));
assert.ok(check(arc,arc));assert.ok(check(Array.from({length:25},(_,i)=>({x:20,y:20+i*2})),arc));
`,v);
assert.ok(JSON.parse(data).deadline);console.log('92 letters, per-script rewards, exchange, use, timer, and stroke direction passed');
