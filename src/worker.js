const H = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'];
const K = [...'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン'];
const scripts = {h:H,k:K};
const validLetters = new Set([...H,...K]);
const fresh = () => ({passed:{},paid:{},points:0,tickets:0,deadline:0,revision:0});
const json = (value,status=200) => new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail = (error,status=400) => json({error},status);
const token = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');
const hex = /^[a-f0-9]{32}$/;
const opId = /^[a-f0-9-]{36}$/i;
function initial(value,now=Date.now()) {
 const s=fresh();
 if (!value || typeof value!=='object') return s;
 for(const c of validLetters) if(value.passed?.[c]===true) s.passed[c]=true;
 for(const [t,letters] of Object.entries(scripts)) if(letters.every(c=>s.passed[c])) s.paid[t]=true;
 const total=Object.keys(s.paid).length;
 const integer=x=>Number.isSafeInteger(x)&&x>=0?x:0;
 s.points=Math.min(integer(value.points),total);
 s.tickets=Math.min(integer(value.tickets),total-s.points);
 s.deadline=Number.isSafeInteger(value.deadline)&&value.deadline>now&&value.deadline<=now+600000&&total>s.points+s.tickets ? value.deadline:0;
 return s;
}
// All mutations run against the current authoritative state, never a client snapshot.
function apply(s,a,now=Date.now()) {
 if(a.kind==='complete'&&validLetters.has(a.letter)){
  s.passed[a.letter]=true;
  for(const [t,letters] of Object.entries(scripts)) if(!s.paid[t]&&letters.every(c=>s.passed[c])){s.paid[t]=true;s.points++}
 }else if(a.kind==='exchange'){
  if(s.points<1) return 'ポイントがありません';
  s.points--;s.tickets++;
 }else if(a.kind==='start'){
  if(!Number.isSafeInteger(a.createdAt)||Math.abs(now-a.createdAt)>60000) return '開始の確認が期限切れです。もういちど押してください';
  if(s.tickets<1||s.deadline>now) return 'チケットがないか、タイマーが動いています';
  s.tickets--;s.deadline=now+600000;
 }else return 'できない操作です';
 s.revision++;
 return null;
}
async function readJson(req){
 if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw Error('JSON required');
 const body=await req.text();if(body.length>24000)throw Error('too large');return JSON.parse(body);
}
export class KanaAccount {
 constructor(ctx){this.ctx=ctx}
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(path==='/init'){
   const data=await readJson(req);
   return this.ctx.storage.transaction(async tx=>{
    if(await tx.get('state'))return fail('already exists',409);
    const s=initial(data.import);await tx.put('state',s);return json({state:s},201);
   });
  }
  if(path==='/state'){
   const s=await this.ctx.storage.get('state');return s?json({state:s}):fail('合いことばが見つかりません',404);
  }
  if(path==='/action'){
   const a=await readJson(req);
   if(typeof a.id!=='string'||!opId.test(a.id))return fail('invalid action');
   return this.ctx.storage.transaction(async tx=>{
    const s=await tx.get('state');if(!s)return fail('合いことばが見つかりません',404);
    const old=await tx.get('op:'+a.id);
    if(old)return json({state:s,error:old.error},old.error?409:200);
    const error=apply(s,a);
    if(!error)await tx.put('state',s);
    await tx.put('op:'+a.id,{error});
    return json({state:s,error},error?409:200);
   });
  }
  return fail('not found',404);
 }
}
const securityHeaders={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",'Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
async function route(req,env,assets){
 const u=new URL(req.url),path=u.pathname;
 if(!path.startsWith('/api/')){
  if(req.method!=='GET'&&req.method!=='HEAD')return fail('method',405);
  const file=assets[path==='/'?'/index.html':path];if(!file)return fail('not found',404);
  return new Response(req.method==='HEAD'?null:file.body,{headers:{...securityHeaders,'Content-Type':file.type,'Cache-Control':'no-cache'}});
 }
 if(req.headers.has('Origin')&&req.headers.get('Origin')!==u.origin)return fail('forbidden',403);
 try{
  if(path==='/api/create'&&req.method==='POST'){
   const data=await readJson(req);
   const code=token();
   const obj=env.ACCOUNTS.get(env.ACCOUNTS.idFromName(code));
   const r=await obj.fetch('https://internal/init',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({import:data.import})});
   if(!r.ok)return fail('作成できませんでした',503);
   const {state}=await r.json();return json({code,state},201);
  }
  const code=(req.headers.get('Authorization')||'').replace(/^Bearer /,'');
  if(!hex.test(code))return fail('合いことばを入力してください',401);
  const obj=env.ACCOUNTS.get(env.ACCOUNTS.idFromName(code));
  if(path==='/api/state'&&req.method==='GET')return obj.fetch('https://internal/state');
  if(path==='/api/action'&&req.method==='POST'){
   const data=await readJson(req);return obj.fetch('https://internal/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  }
  return fail('not found',404);
 }catch{return fail('通信に失敗しました。もういちどお試しください',400)}
}
export {initial,apply,route};
