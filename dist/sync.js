'use strict';
const KanaSync=(()=>{
 const sessionKey='kana-ticket-account-v1',pendingKey='kana-ticket-pending-v1';
 const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}};
 const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
 const blank=()=>({passed:{},paid:{},points:0,tickets:0,deadline:0});
 let code=read(sessionKey,null),queue=read(pendingKey,[]),busy=false,processing=null,epoch=0,online=false;
 const legacyCode=c=>typeof c==='string'&&/^[a-f0-9]{32}$/.test(c);
 const modernCode=c=>typeof c==='string'&&/^u1\.[a-z0-9_-]{3,20}\.[a-f0-9]{32}$/.test(c);
 if(!legacyCode(code)&&!modernCode(code))code=null;
 if(!Array.isArray(queue))queue=[];
 queue=queue.filter(a=>a&&a.code===code&&typeof a.id==='string');
 function message(t,error=false){$('accountMessage').textContent=t;$('accountMessage').className=error?'account-error':'account-desc'}
 function status(t){$('syncStatus').textContent=t}
 function render(){stats();if($('tickets').open)wallet()}
 function accountView(){
  $('accountGuest').hidden=!!code;$('accountActive').hidden=!code;
  $('modernAccount').hidden=!modernCode(code);$('upgradeAccount').hidden=!legacyCode(code);
  $('accountCode').textContent=modernCode(code)?code.split('.')[1]:'';
  $('upgradeButton').disabled=busy||queue.length>0||!!processing; $('legacyLogin').disabled=busy;
  $('logoutAccount').disabled=queue.length>0||busy;
  $('loginAccount').disabled=busy;$('createAccount').disabled=busy;
  $('account').textContent=code?'👤 ログイン中':'👤 ユーザー';
 }
 function saveQueue(){return write(pendingKey,queue)}
 function adopt(state,resetLetter=false){
  if(!state)return;
  if(!resetLetter&&Number.isInteger(s.revision)&&state.revision<s.revision)return;
  s=state;
  if(code)write('kana-ticket-cache-'+code,state);
  if(resetLetter){pointer=null;ch=arr[tab].find(c=>!s.passed[c])||arr[tab][0];reset('learn')}
  render();
 }
 async function api(path,method='GET',payload,auth=code){
  const headers={};
  if(auth)headers.Authorization='Bearer '+auth;
  if(payload!==undefined)headers['Content-Type']='application/json';
  const ctrl=new AbortController();const timeout=setTimeout(()=>ctrl.abort(),10000);
  try{
   const r=await fetch('/api/'+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload),cache:'no-store',signal:ctrl.signal});
   const data=await r.json();return {ok:r.ok,status:r.status,...data};
  }finally{clearTimeout(timeout)}
 }
 function saveSession(next,state){
  const prior=code;epoch++;code=next;queue=[];saveQueue();
  if(prior&&prior!==next)try{localStorage.removeItem('kana-ticket-cache-'+prior)}catch{}
  const saved=write(sessionKey,code);
  adopt(state,true);accountView();online=true;
  status(saved?'☁️ ほぞん できた':'☁️ ログイン中（この端末に保存できません）');
 }
 function credentials(nameField,pinField){
  const username=$(nameField).value.trim().toLowerCase(),pin=$(pinField).value;
  if(!/^[a-z0-9_-]{3,20}$/.test(username)){message('ユーザーIDは半角英数字3〜20文字にしてください',true);return null}
  if(!/^[0-9]{6}$/.test(pin)){message('暗証番号は数字6桁にしてください',true);return null}
  return {username,pin};
 }
 async function authenticate(create,old=false){
  if(busy||code)return;busy=true;accountView();message('通信中…');
  try{
   let result;
   if(old){
    const candidate=$('loginCode').value.toLowerCase().replace(/[\s-]/g,'');
    if(!legacyCode(candidate)){message('以前の32文字の合いことばを入力してください',true);return}
    result=await api('state','GET',undefined,candidate);result.code=candidate;
   }else{
    const details=credentials('loginName','loginPin');if(!details)return;
    if(create){
     let imported=$('importGuest').checked?read(key,blank()):null;
     const legacy=$('legacyData').value.trim();
     if(legacy){try{imported=JSON.parse(legacy);if(!imported||typeof imported!=='object'||!imported.passed)throw Error()}catch{message('記録データの形式が違います',true);return}}
     result=await api('create','POST',{...details,import:imported},null);
    }else result=await api('login','POST',details,null);
   }
   if(!result.ok){message(result.error||'ログインできませんでした',true);return}
   saveSession(result.code,result.state);
   $('loginCode').value='';$('legacyData').value='';$('loginPin').value='';
   message(old?'かんたんログインに変更できます。':create?'ユーザーをつくりました。IDと暗証番号を控えてください。':'ログインしました。');
  }catch{message('通信できません。もういちどお試しください。',true)}finally{busy=false;accountView()}
 }
 async function upgrade(){
  if(busy||!legacyCode(code)||queue.length||processing)return;
  const details=credentials('upgradeName','upgradePin');if(!details)return;
  busy=true;accountView();message('変更中…');
  try{
   const r=await api('upgrade','POST',details);
   if(!r.ok){message(r.error||'変更できませんでした',true);return}
   saveSession(r.code,r.state);$('upgradePin').value='';$('upgradeName').value='';
   message('変更しました！ 別の端末でIDと6桁の暗証番号を使えます。');
  }catch{message('通信できません。もういちどお試しください。',true)}finally{busy=false;accountView()}
 }
 async function pull(){
  if(!code||busy||processing||queue.length)return;
  const current=code,version=epoch;
  try{
   const r=await api('state','GET',undefined,current);
   if(epoch!==version)return;
   if(!r.ok){online=false;status('⚠️ どうき できません');if(r.status===404||r.status===401)message(r.error,true);return}
   adopt(r.state);online=true;status('☁️ ほぞん できた');
  }catch{if(epoch===version){online=false;status('⚠️ ネットに つながっていません')}}
 }
 async function flush(){
  if(processing)return processing;
  if(!code||!queue.length)return false;
  const current=code,version=epoch;
  processing=(async()=>{
   let ok=true;
   try{
    while(queue.length&&epoch===version){
     const a=queue[0];status('☁️ どうき ちゅう…');
     const r=await api('action','POST',{id:a.id,kind:a.kind,letter:a.letter,createdAt:a.createdAt},current);
     if(epoch!==version)return false;
     if(!r.state){online=false;status('⚠️ きろくは どうき まち');return false}
     adopt(r.state);queue.shift();saveQueue();accountView();
     if(!r.ok){ok=false;message(r.error||'操作できませんでした',true);$('ticketStatus').textContent=r.error||'操作できませんでした'}
    }
    online=true;status('☁️ ほぞん できた');return ok;
   }catch{online=false;status('⚠️ きろくは どうき まち');return false}
   finally{processing=null;accountView();render()}
  })();
  return processing;
 }
 async function act(kind,letter){
  if(!code)return false;
  if(kind!=='complete'&&(queue.length||processing))return false;
  if(kind==='complete'&&queue.some(a=>a.kind===kind&&a.letter===letter))return flush();
  const a={code,id:crypto.randomUUID(),kind,letter,createdAt:Date.now()};
  queue.push(a);saveQueue();accountView();render();return flush();
 }
 function logout(){
  if(queue.length||busy){message('同期が終わってからログアウトしてください',true);return}
  epoch++;const old=code;code=null;online=false;write(sessionKey,null);
  try{localStorage.removeItem('kana-ticket-cache-'+old)}catch{}
  s={...blank(),...read(key,blank())};pointer=null;ch=arr[tab].find(c=>!s.passed[c])||arr[tab][0];reset('learn');
  status('この端末だけに ほぞん');message('ログアウトしました');accountView();
 }
 $('account').onclick=()=>{message('');accountView();$('accountDialog').showModal()};
 $('createAccount').onclick=()=>authenticate(true);$('loginAccount').onclick=()=>authenticate(false);$('legacyLogin').onclick=()=>authenticate(false,true);$('upgradeButton').onclick=upgrade;
 $('logoutAccount').onclick=logout;
 $('refreshAccount').onclick=()=>queue.length?flush():pull();
 $('exportGuest').onclick=()=>{
  const blob=new Blob([JSON.stringify(read(key,blank()))],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='kana-ticket-record.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const sync=()=>{if(document.visibilityState==='hidden')return;if(queue.length)flush();else pull()};
 window.addEventListener('online',sync);window.addEventListener('focus',sync);document.addEventListener('visibilitychange',sync);
 setInterval(sync,5000);
 if(code){const cache=read('kana-ticket-cache-'+code,null);adopt(cache||{...blank(),revision:0},true);status('☁️ どうき ちゅう…');sync()}
 accountView();
 return {active:()=>!!code,pending:()=>!!code&&(queue.length>0||!!processing),act};
})();
