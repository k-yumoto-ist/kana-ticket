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
const usernamePattern=/^[a-z0-9_-]{3,20}$/;
const pinPattern=/^[0-9]{6}$/;
const authPattern=/^u1\.([a-z0-9_-]{3,20})\.([a-f0-9]{32})$/;
const postOpt=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const lookup=(env,name)=>env.ACCOUNTS.get(env.ACCOUNTS.idFromName(name));
const usernameValue=data=>typeof data?.username==='string'?data.username.trim().toLowerCase():'';
async function pinHash(pin,salt){
 const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(pin),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},key,256);
 return [...new Uint8Array(bits)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
function equal(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
 let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;
}
export class KanaAccount {
 constructor(ctx,env){this.ctx=ctx;this.env=env}
 async userState(credential){
  if(credential.legacy){
   return lookup(this.env,credential.legacy).fetch('https://internal/linked/state',{headers:{'X-Kana-Linked-User':credential.username}});
  }
  const s=await this.ctx.storage.get('state');
  return s?json({state:s}):fail('記録が見つかりません',404);
 }
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(path==='/register'){
   const data=await readJson(req),username=usernameValue(data);
   if(!usernamePattern.test(username)||!pinPattern.test(data.pin))return fail('ユーザーIDまたは暗証番号を確認してください');
   const salt=token(),hash=await pinHash(data.pin,salt);
   const credential=await this.ctx.storage.transaction(async tx=>{
    const old=await tx.get('credential');
    if(old)return old.legacy&&old.legacy===data.legacy?old:null;
    const c={username,salt,hash,secret:token(),legacy:data.legacy||null};
    await tx.put('credential',c);
    if(!c.legacy)await tx.put('state',initial(data.import));
    return c;
   });
   if(!credential)return fail('このユーザーIDは使われています。別のIDを選んでください',409);
   if(!equal(credential.hash,await pinHash(data.pin,credential.salt)))return fail('暗証番号が違います',401);
   return json({code:'u1.'+username+'.'+credential.secret},201);
  }
  if(path==='/login'){
   const {pin}=await readJson(req);const now=Date.now();
   const attempt=await this.ctx.storage.transaction(async tx=>{
    const credential=await tx.get('credential');if(!credential)return null;
    let limit=await tx.get('login-limit')||{count:0,until:0};
    if(limit.until<=now)limit={count:0,until:now+600000};
    if(limit.count>=5)return {limited:true};
    limit.count++;await tx.put('login-limit',limit);return {credential};
   });
   if(attempt?.limited)return fail('試行回数が多いため、10分ほど待ってください',429);
   if(!attempt?.credential)return fail('ユーザーIDか暗証番号が違います',401);
   const c=attempt.credential;
   if(!equal(c.hash,await pinHash(pin,c.salt)))return fail('ユーザーIDか暗証番号が違います',401);
   await this.ctx.storage.delete('login-limit');
   const resp=await this.userState(c);if(!resp.ok)return resp;
   const {state}=await resp.json();return json({state,code:'u1.'+c.username+'.'+c.secret});
  }
  // Legacy account linkage: reserve one username, then mark the old code as unusable.
  if(path==='/claim'){
   const {username}=await readJson(req);
   return this.ctx.storage.transaction(async tx=>{
    if(!await tx.get('state'))return fail('以前の記録が見つかりません',404);
    const link=await tx.get('linked-user'),claim=await tx.get('claim-user');
    if(link)return fail('すでに新しいログイン方式へ変更されています。ユーザーIDと暗証番号でログインしてください',409);
    if(claim&&claim!==username)return fail('別のIDへの変更処理中です',409);
    await tx.put('claim-user',username);return json({ok:true});
   });
  }
  if(path==='/unclaim'){
   const {username}=await readJson(req);
   return this.ctx.storage.transaction(async tx=>{
    if(!await tx.get('linked-user')&&await tx.get('claim-user')===username)await tx.delete('claim-user');
    return json({ok:true});
   });
  }
  if(path==='/confirm-link'){
   const {username}=await readJson(req);
   return this.ctx.storage.transaction(async tx=>{
    if(await tx.get('claim-user')!==username)return fail('変更の確認に失敗しました',409);
    await tx.put('linked-user',username);return json({ok:true});
   });
  }
  if(path.startsWith('/user/')){
   const c=await this.ctx.storage.get('credential');
   if(!c||!equal(c.secret,req.headers.get('X-Kana-Session')))return fail('ログインしなおしてください',401);
   if(c.legacy){
    const opts={method:req.method,headers:{'X-Kana-Linked-User':c.username,'Content-Type':'application/json'}};
    if(req.method==='POST')opts.body=await req.text();
    return lookup(this.env,c.legacy).fetch('https://internal/linked/'+path.slice(6),opts);
   }
   return this.data(req,path.slice(5));
  }
  if(path.startsWith('/linked/')){
   const username=req.headers.get('X-Kana-Linked-User');
   if(!username||await this.ctx.storage.get('linked-user')!==username)return fail('ログインしなおしてください',401);
   return this.data(req,path.slice(7));
  }
  if(path==='/state'||path==='/action'){
   if(await this.ctx.storage.get('linked-user'))return fail('新しいユーザーIDと暗証番号でログインしてください',401);
   return this.data(req,path,true);
  }
  return fail('not found',404);
 }
 async data(req,path,legacy=false){
  if(path==='/state'){
   const s=await this.ctx.storage.get('state');return s?json({state:s}):fail('記録が見つかりません',404);
  }
  if(path==='/action'){
   const a=await readJson(req);
   if(typeof a.id!=='string'||!opId.test(a.id))return fail('invalid action');
   return this.ctx.storage.transaction(async tx=>{
    if(legacy&&await tx.get('linked-user'))return fail('新しいユーザーIDと暗証番号でログインしてください',401);
    const s=await tx.get('state');if(!s)return fail('記録が見つかりません',404);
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
  if((path==='/api/create'||path==='/api/login'||path==='/api/upgrade')&&req.method==='POST'){
   const data=await readJson(req),username=usernameValue(data);
   if(!usernamePattern.test(username)||typeof data.pin!=='string'||!pinPattern.test(data.pin))return fail('ユーザーIDは半角英数字3〜20文字、暗証番号は数字6桁にしてください');
   const obj=lookup(env,'user:'+username);
   if(path==='/api/login')return obj.fetch('https://internal/login',postOpt({pin:data.pin}));
   let legacy=null,old=null;
   if(path==='/api/upgrade'){
    legacy=(req.headers.get('Authorization')||'').replace(/^Bearer /,'');
    if(!hex.test(legacy))return fail('以前のユーザーでログインしてください',401);
    old=lookup(env,legacy);
    const claim=await old.fetch('https://internal/claim',postOpt({username}));
    if(!claim.ok)return claim;
   }
   const r=await obj.fetch('https://internal/register',postOpt({username,pin:data.pin,import:data.import,legacy}));
   if(!r.ok){
    if(old&&r.status===409)await old.fetch('https://internal/unclaim',postOpt({username}));
    return r;
   }
   if(old){
    const confirm=await old.fetch('https://internal/confirm-link',postOpt({username}));
    if(!confirm.ok)return confirm;
   }
   const {code}=await r.json();
   const resp=await obj.fetch('https://internal/user/state',{headers:{'X-Kana-Session':code.split('.')[2]}});
   if(!resp.ok)return resp;
   const {state}=await resp.json();return json({code,state},201);
  }
  const code=(req.headers.get('Authorization')||'').replace(/^Bearer /,'');
  const auth=authPattern.exec(code);
  if(!auth&&!hex.test(code))return fail('ログインしてください',401);
  const obj=lookup(env,auth?'user:'+auth[1]:code);
  const prefix=auth?'/user':'';
  const headers=auth?{'X-Kana-Session':auth[2]}:{};
  if(path==='/api/state'&&req.method==='GET')return obj.fetch('https://internal'+prefix+'/state',{headers});
  if(path==='/api/action'&&req.method==='POST'){
   const data=await readJson(req);return obj.fetch('https://internal'+prefix+'/action',{...postOpt(data),headers:{...headers,'Content-Type':'application/json'}});
  }
  return fail('not found',404);
 }catch{return fail('通信に失敗しました。もういちどお試しください',400)}
}
export {initial,apply,route};
