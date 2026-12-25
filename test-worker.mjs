import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {KanaAccount,initial,apply,route} from './src/worker.js';
globalThis.crypto??=webcrypto;
const kana=[...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'];
class Storage{
 #m=new Map();#chain=Promise.resolve();
 async get(k){return structuredClone(this.#m.get(k))}
 async put(k,v){this.#m.set(k,structuredClone(v))}
 transaction(fn){const p=this.#chain.then(()=>fn(this));this.#chain=p.catch(()=>{});return p}
}
function mock(){
 const accounts=new Map();
 return {ACCOUNTS:{idFromName:x=>x,get(id){if(!accounts.has(id)){const obj=new KanaAccount({storage:new Storage()});accounts.set(id,{fetch:(url,opts)=>obj.fetch(new Request(url,opts))})}return accounts.get(id)}}}
}
const post=(env,path,body,code)=>route(new Request('https://test.local/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(code?{Authorization:'Bearer '+code}:{})},body:JSON.stringify(body)}),env,{});
const state=(env,code)=>route(new Request('https://test.local/api/state',{headers:{Authorization:'Bearer '+code}}),env,{});
test('Guest migration validates letters, points and deadline',()=>{
 const raw={passed:Object.fromEntries(kana.map(c=>[c,true])),points:100,tickets:20,paid:{h:true,k:true},deadline:Date.now()+1000000};raw.passed.bad=true;
 const s=initial(raw);assert.equal(Object.keys(s.passed).length,46);assert.equal(s.points,1);assert.equal(s.tickets,0);assert.equal(s.deadline,0);assert.deepEqual(s.paid,{h:true});
});
test('Complete both scripts, rewards once, exchange, simultaneous use and isolation',async()=>{
 const env=mock();
 const create=await post(env,'create',{});assert.equal(create.status,201);const {code}=await create.json();
 assert.match(code,/^[a-f0-9]{32}$/);assert.equal((await state(env,code)).status,200);
 assert.equal((await state(env,'0'.repeat(32))).status,404);
 const other=await (await post(env,'create',{})).json();
 const action=(kind,letter,id=crypto.randomUUID(),createdAt=Date.now())=>post(env,'action',{kind,letter,id,createdAt},code);
 for(const letter of kana) assert.equal((await action('complete',letter)).status,200);
 const s1=(await (await state(env,code)).json()).state;assert.equal(s1.points,1);assert.equal(Object.keys(s1.passed).length,46);
 await action('complete','あ');assert.equal((await (await state(env,code)).json()).state.points,1);
 const same=crypto.randomUUID();const results=await Promise.all([action('exchange',null,same),action('exchange',null,same)]);
 assert.ok(results.every(r=>r.status===200));const s2=(await (await state(env,code)).json()).state;assert.equal(s2.points,0);assert.equal(s2.tickets,1);
 const issue=await action('start',null,crypto.randomUUID(),Date.now()-120000);assert.equal(issue.status,409);
 const starts=await Promise.all([action('start'),action('start')]);assert.deepEqual(starts.map(r=>r.status).sort(),[200,409]);
 const s3=(await (await state(env,code)).json()).state;assert.equal(s3.tickets,0);assert.ok(s3.deadline>Date.now()+590000);
 assert.equal(Object.keys((await (await state(env,other.code)).json()).state.passed).length,0);
 const noAuth=await route(new Request('https://test.local/api/state'),env,{});assert.equal(noAuth.status,401);
 const cross=await route(new Request('https://test.local/api/create',{method:'POST',headers:{Origin:'https://other.local','Content-Type':'application/json'},body:'{}'}),env,{});assert.equal(cross.status,403);
});
test('Two scripts are independently awarded and replay is harmless',()=>{
 const s=initial(null);
 for(const c of [...kana,...'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン'])apply(s,{kind:'complete',letter:c});
 assert.equal(s.points,2);apply(s,{kind:'complete',letter:'あ'});assert.equal(s.points,2);
});
test('Invalid actions do not modify state',()=>{const s=initial(null);assert.ok(apply(s,{kind:'complete',letter:'X'}));assert.ok(apply(s,{kind:'exchange'}));assert.equal(s.revision,0)});
