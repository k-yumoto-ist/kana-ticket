'use strict';
const $=x=>document.getElementById(x), arr={h:[...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'],k:[...'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン']};
const key='kana-ticket-v1', pad=$('pad'), glyph=$('glyph'), ink=$('ink');
let s={passed:{},paid:{},points:0,tickets:0,deadline:0};try{const data=JSON.parse(localStorage.getItem(key));if(data)s={...s,...data}}catch{}
let tab='h', ch=arr.h.find(c=>!s.passed[c])||'あ', mode='learn', idx=0, active=null, samples=[], models=[], run=0, drawing=[], finished=false;
const svg=(n,a={})=>{const e=document.createElementNS('http://www.w3.org/2000/svg',n);for(const k in a)e.setAttribute(k,a[k]);return e};
const save=()=>{try{localStorage.setItem(key,JSON.stringify(s))}catch{$('goal').textContent='このブラウザでは ほぞんできません'}};
const count=t=>arr[t].filter(c=>s.passed[c]).length;
function stats(){
 $('stat').textContent=count(tab)+' / 46 もじ';$('progress').value=count(tab);
 $('goal').textContent=s.paid[tab]?'ぜんぶ クリア！':'46もじで 1ポイント';
 for(const t of ['h','k'])$(t).setAttribute('aria-pressed',String(t===tab));
 $('grid').replaceChildren(...arr[tab].map(c=>{const b=document.createElement('button');b.textContent=c;if(s.passed[c]){b.className='pass';const tick=document.createElement('small');tick.textContent='✓';b.append(tick)}b.setAttribute('aria-pressed',String(c===ch));b.onclick=()=>{ch=c;$('picker').open=false;reset('learn')};return b}));
 $('wallet').textContent='🎟 '+s.tickets+' まい';
}
function hint(t,k=''){$('hint').textContent=t;$('hint').className='hint '+k}
function paint(){
 const paths=KANA[ch];glyph.replaceChildren();samples=[];models=[];active=null;
 paths.forEach((p,i)=>{
  const path=svg('path',{d:p,class:i<idx?'done':i===idx?'active':'guide'});glyph.append(path);
  if(i>=idx&&(mode==='test'||finished))path.style.opacity=0;
  const length=path.getTotalLength(), n=Math.max(18,Math.ceil(length/1.8));
  models.push(Array.from({length:n+1},(_,k)=>path.getPointAtLength(length*k/n)));
  if(i===idx){active=path;samples=models[i]}
 });
 if(mode==='learn'&&!finished)paths.forEach((_,i)=>{
  if(i<idx)return;const p=glyph.children[i].getPointAtLength(0);const x=Math.max(7,Math.min(102,p.x-4)),y=Math.max(7,Math.min(102,p.y-6));
  if(i===idx){glyph.append(svg('circle',{cx:p.x,cy:p.y,r:7,fill:'#d4e0ff',stroke:'#5275e6','stroke-width':.8}));} glyph.append(svg('circle',{cx:x,cy:y,r:i===idx?5.3:4.0,fill:i===idx?'#2d4bd1':'#8493bd'}));
  const t=svg('text',{x,y:y+1.65,'text-anchor':'middle','font-size':'5.3',fill:'white','font-weight':'700'});t.textContent=i+1;glyph.append(t);
 });
 $('letter').textContent='「'+ch+'」 '+(mode==='test'?'ひとりで':'なぞり');
 $('step').textContent=finished?'できた！':(idx+1)+' / '+paths.length+' かくめ';
 $('next').hidden=!finished;$('test').hidden=mode==='test';$('demo').disabled=mode==='test';
}
function reset(m=mode){run++; mode=m;idx=0;finished=false;drawing=[];ink.removeAttribute('points');paint();stats();hint(m==='test'?'おてほんなしで 1かくめを かこう':'おおきな まるから かこう')}
function next(){const a=arr[tab];const i=a.indexOf(ch);const ordered=[...a.slice(i+1),...a.slice(0,i+1)];ch=ordered.find(c=>!s.passed[c])||a[(i+1)%a.length];reset('learn')}
function locate(e){const p=pad.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(pad.getScreenCTM().inverse())}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function strokeScore(pts,ref){
 if(pts.length<2||ref.length<2)return Infinity;
 const start=ref[0],end=ref.at(-1), first=pts[0],last=pts.at(-1);
 const len=ref.slice(1).reduce((a,p,i)=>a+dist(p,ref[i]),0);
 const span=dist(start,end);
 const went=pts.slice(1).reduce((a,p,i)=>a+dist(p,pts[i]),0);
 const closest=q=>Math.min(...pts.map(p=>dist(p,q)));
 if(went<Math.max(4,Math.min(14,len*.31)))return Infinity;
 if(dist(first,start)>Math.min(25,17+len*.09))return Infinity;
 if(span>=9){
  const dx=end.x-start.x,dy=end.y-start.y;
  const toward=((last.x-first.x)*dx+(last.y-first.y)*dy)/span;
  if(toward<Math.max(3,span*.32)||dist(last,end)>Math.min(30,17+span*.18))return Infinity;
 }else{
  const pivot=ref[Math.floor(ref.length/2)];
  if(closest(pivot)>21||dist(last,end)>25)return Infinity;
 }
 // Shape contributes only to comparing clearly different strokes; it is not graded.
 return dist(first,start)+dist(last,end)+.45*closest(ref[Math.floor(ref.length/2)]);
}
function check(pts,ref,others=[]){
 const expected=strokeScore(pts,ref);if(!Number.isFinite(expected))return false;
 return !others.some(p=>p!==ref&&strokeScore(pts,p)+17<expected);
}
function completed(){
 finished=true;
 if(typeof KanaSync!=='undefined'&&KanaSync.active()){
  const letter=ch, before=s.points;
  hint('はなまる！ きろくを ほぞんするよ','good');
  KanaSync.act('complete',letter).then(ok=>{if(ch===letter&&finished)hint(ok?(s.points>before?'ぜんぶ クリア！ 1ポイント かくとく！':'はなまる！ さいごまで かけたね'):'はなまる！ きろくは どうき まち','good')});return;
 }
 s.passed[ch]=true;
 let award=false;if(count(tab)===46&&!s.paid[tab]){s.paid[tab]=true;s.points++;award=true}
 stats();save();hint(award?'ぜんぶ クリア！ 1ポイント かくとく！':'はなまる！ さいごまで かけたね','good');
}
let pointer=null;
pad.onpointerdown=e=>{if(pointer!==null||finished||!active||e.button!==0)return;run++;paint();pointer=e.pointerId;pad.setPointerCapture(pointer);drawing=[locate(e)];ink.setAttribute('points',drawing.map(p=>[p.x,p.y]).join(' '))};
pad.onpointermove=e=>{if(e.pointerId!==pointer)return;const batch=e.getCoalescedEvents?.()||[];for(const event of batch.length?batch:[e])drawing.push(locate(event));ink.setAttribute('points',drawing.map(p=>[p.x,p.y]).join(' '))};
pad.onpointerup=e=>{if(e.pointerId!==pointer)return;pointer=null;drawing.push(locate(e));const ok=check(drawing,samples,models);drawing=[];ink.removeAttribute('points');if(ok){idx++;if(idx===KANA[ch].length)completed();else hint('いいね！ つぎの '+(idx+1)+'かくめを かこう','good');paint()}else hint(mode==='test'?'むきと じゅんばんを もういちど':'だいじょうぶ。おおきな まるから もういちど','bad')};
pad.onpointercancel=()=>{pointer=null;drawing=[];ink.removeAttribute('points')};
$('demo').onclick=async()=>{if(mode!=='learn'||pointer!==null)return;reset('learn');const token=run;hint('おてほんを みよう');for(const p of KANA[ch]){if(token!==run)return;const v=svg('path',{d:p,class:'demo'});glyph.append(v);const len=v.getTotalLength();v.style.strokeDasharray=len;v.style.strokeDashoffset=len;try{await v.animate([{strokeDashoffset:len},{strokeDashoffset:0}],{duration:Math.max(250,len*11),fill:'forwards'}).finished}catch{return}}if(token===run){paint();hint('おおきな まるから かこう')}};
$('retry').onclick=()=>{pointer=null;reset()};$('next').onclick=next;$('test').onclick=()=>{pointer=null;reset('test')};
for(const t of ['h','k'])$(t).onclick=()=>{if(tab!==t){pointer=null;tab=t;ch=arr[t].find(c=>!s.passed[c])||arr[t][0];reset('learn')}};
function wallet(){
 $('balance').textContent=s.points+' ポイント ／ チケット '+s.tickets+' まい';$('exchange').disabled=s.points<1||(typeof KanaSync!=='undefined'&&KanaSync.pending());$('use').disabled=s.tickets<1||s.deadline>Date.now()||(typeof KanaSync!=='undefined'&&KanaSync.pending());
 if(s.deadline){$('timing').hidden=false;const left=Math.max(0,Math.ceil((s.deadline-Date.now())/1000));$('timer').textContent=left?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'10ぷん おしまい！'}else $('timing').hidden=true;
}
$('wallet').onclick=()=>{$('parent').hidden=true;$('ticketStatus').textContent='';wallet();$('tickets').showModal()};
$('exchange').onclick=()=>{if(s.points<1)return;if(typeof KanaSync!=='undefined'&&KanaSync.active()){KanaSync.act('exchange').then(ok=>{if(ok)$('ticketStatus').textContent='10ぷんチケットを てにいれた！'});return}s.points--;s.tickets++;stats();save();wallet();$('ticketStatus').textContent='10ぷんチケットを てにいれた！'};
$('use').onclick=()=>{$('parent').hidden=false};$('cancel').onclick=()=>{$('parent').hidden=true};
$('start').onclick=()=>{if(s.tickets<1||s.deadline>Date.now())return;if(typeof KanaSync!=='undefined'&&KanaSync.active()){KanaSync.act('start').then(ok=>{if(ok){$('parent').hidden=true;$('ticketStatus').textContent='タイマーを スタートしたよ'}});return}s.tickets--;s.deadline=Date.now()+600000;stats();save();wallet();$('parent').hidden=true;$('ticketStatus').textContent='タイマーを スタートしたよ'};
setInterval(()=>{if($('tickets').open)wallet()},500);
reset();

