'use strict';
const $=id=>document.getElementById(id);
const paths={
 dice:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM8 8h.1M16 8h.1M12 12h.1M8 16h.1M16 16h.1',
 shuffle:'M3 6h2c6 0 7 12 13 12h3m-4-4 4 4-4 4M3 18h2c2 0 3-1 4.5-3.2M14 9c1.4-2 2.4-3 4-3h3m-4-4 4 4-4 4',
 wheel:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 2v20M2 12h20M5 5l14 14m0-14L5 19M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 bookmark:'M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1Z',
 history:'M3 11a9 9 0 1 1 2.5 7.5M3 5v6h6m3-4v5l3 2',
 down:'m6 9 6 6 6-6',left:'m15 6-6 6 6 6',right:'m9 6 6 6-6 6',x:'M6 6l12 12M6 18 18 6',
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18',
 movie:'M3 11h18v8a2 2 0 0 1-2 2H5q-2 0-2-2ZM3 11 2 6l18-4 1 5ZM7 5l4 4m3-6 4 4',
 series:'M5 5h14a2 2 0 0 1 2 2v10H3V7a2 2 0 0 1 2-2Zm3 16h8',
 anime:'M10 3c1 6 2 8 8 9-6 1-7 3-8 9-1-6-2-8-8-9 6-1 7-3 8-9Zm9-2v6m-3-3h6m-3 12v5m-2.5-2.5h5',
 cartoon:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 14a5 5 0 0 0 8 0M9 9v1m6-1v1',
 all:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6m0-10v.3',
 plus:'M4 12h16M12 4v16',check:'m4 12 5 5L20 6',
 star:'m12 2 3.1 6.4L22 9.5l-5 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-5 6.9-1.1Z',
 external:'M14 3h7v7m0-7L10 14m0-9H5q-2 0-2 2v12a2 2 0 0 0 2 2h12q2 0 2-2v-5',
 trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
 trophy:'M6 3h12v6a6 6 0 1 1-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v6m-5 0h10'
};
const icon=k=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon));
function el(tag,txt,cls){
 const node=document.createElement(tag);
 if(txt!=null)node.textContent=txt;
 if(cls)node.className=cls;
 return node;
}
function read(key,fallback){try{return JSON.parse(localStorage.getItem('kadr.'+key))??fallback;}catch{return fallback;}}
function write(key,value){try{localStorage.setItem('kadr.'+key,JSON.stringify(value));return true;}catch{notice('Нет места для сохранения. Очисти историю.');return false;}}
let toastTimeout;
function notice(message){
 $('toast').textContent=message;$('toast').hidden=false;
 clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$('toast').hidden=true,5000);
}
const profiles={personal:'Я',friend:'Слава'};
const labels={movie:'Фильм',series:'Сериал',anime:'Аниме',cartoon:'Мультфильм'};
let profile=read('profile','personal');
let filters=read('filters',{selected:[],from:null,to:null});
let ttl=5, current=catalog[0], saved=read('saved',[]), historyItems=read('history',[]);
let auction={lots:[],winners:[]}, loaded=false, pending=false, busy=false, offset=0, generation=0, prefetch, retryFilters=false;
const full=m=>m.title+(m.year?' ('+m.year+')':'');
const route=()=>['wheel','history','saved'].includes(location.hash.slice(1))?location.hash.slice(1):'pick';
const matches=m=>(!filters.selected.length||filters.selected.includes(m.kind))&&(!filters.from||m.year>=filters.from)&&(!filters.to||m.year<=filters.to);
const allowed=()=>catalog.filter(matches);
const rnd=list=>list[Math.floor(Math.random()*list.length)];
const offline=location.protocol==='file:';
let hosted=offline,operation='',rotation=0;
const canonical=s=>s.trim().replace(/\s+/g,' ').toLowerCase();
const contains=(lots,m)=>lots.some(x=>x.movie?.id===m.id||canonical(x.title)===canonical(full(m)));
const guestKey=()=> 'hepega.'+profile;
const guestState=()=>read(guestKey(),{lots:[],winners:[]});
const startHelp='Для связи с Hepega запусти сайт через npm start и открой http://127.0.0.1:4173.';
async function api(name,body){
 if(offline)throw new Error(startHelp);
 const r=await fetch('/api/'+name+'?profile='+profile,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 if(!r.headers.get('content-type')?.includes('application/json'))throw new Error('Сервер не ответил. Повтори попытку чуть позже.');
 const result=await r.json();
 if(!r.ok)throw new Error(result.error||'Сервис недоступен');
 return result;
}
function cover(movie,hero=false){
 const box=el('span',null,'back');
 if(movie.art===0)box.style.backgroundImage='url(hero.jpg)';
 else if(Number.isInteger(movie.art)){
   const index=movie.art-1;
   box.classList.add('sheet');
   box.style.backgroundPosition=(index%3*50)+'% '+(Math.floor(index/3)*100/3)+'%';
 }else{
   const url=movie.backdrop||movie.image;
   if(!url?.startsWith('https://'))return box;
   const img=el('img');img.src=url;img.alt='';
   img.onerror=()=>{if(movie.image && img.src!==movie.image){img.src=movie.image;}else img.remove();};
   if(hero&&!movie.backdrop){const blur=img.cloneNode();blur.className='blur';img.className='poster';box.append(blur);}
   if(!hero)img.style.cssText='width:100%;height:100%;object-fit:cover;object-position:center 25%';
   box.append(img);
 }
 return box;
}
function tiles(target,list,empty){
 const box=$(target);box.replaceChildren();
 if(!list.length){box.append(el('p',empty,'empty'));return;}
 for(const m of list){
   const b=el('button',null,'tile'), art=el('span',null,'cover');
   art.append(cover(m));
   if(m.rating){const score=el('span',null,'score');score.innerHTML=icon('star');score.append(String(m.rating));art.append(score);}
   b.append(art,el('b',m.title),el('small',[m.year,labels[m.kind]].filter(Boolean).join(' · ')));
   b.title=full(m);
   b.onclick=()=>{if(route()!=='pick')location.hash='pick';select(m);window.scrollTo({top:0,behavior:'smooth'});};
   box.append(b);
 }
}
function recommend(){
 const rest=allowed().filter(m=>m.id!==current.id);
 const n=innerWidth<=735?4:innerWidth<=840?3:5;
 const list=rest.length?Array.from({length:Math.min(rest.length,n)},(_,i)=>rest[(i+offset%rest.length+rest.length)%rest.length]):[];
 tiles('recommend',list,'Других вариантов в локальной подборке нет. Измени фильтры или нажми «Ещё вариант» для поиска в Кинопоиске.');
 $('back').disabled=$('next').disabled=rest.length<=n;
}
function updateButtons(){
 const liked=saved.some(m=>m.id===current.id);
 $('bookmark').setAttribute('aria-pressed',liked);
 $('bookmark').title=liked?'Убрать из избранного':'В избранное';
 $('bookmark').setAttribute('aria-label',$('bookmark').title);
 const added=contains(auction.lots,current);
 $('add').innerHTML=icon(added?'check':'plus')+(added?'В колесе':'В колесо');
 $('add').disabled=pending||added||!loaded||!matches(current)||auction.lots.length>=24;
 $('count').hidden=!auction.lots.length;$('count').textContent=auction.lots.length;
 $('clearLots').hidden=!auction.lots.length;
 for(const id of ['openAuction','clearLots','profile','yearBtn','randomize','fillWheel'])$(id).disabled=pending;
 for(const b of $('kinds').children)b.disabled=pending;
 for(const b of $('profiles').children)b.disabled=pending;
 $('spin').hidden=!hosted;
 $('spin').disabled=$('openWheel').disabled=pending||!loaded||auction.lots.length<2;
 $('openAuction').disabled=pending||(hosted&&!auction.lots.length);
 $('roll').disabled=pending||busy;
}
function show(m){
 current=m;
 $('title').textContent=m.title;$('title').classList.toggle('long',m.title.length>32);
 $('art').replaceChildren(cover(m,true));
 $('rating').innerHTML=icon('star');$('rating').append(String(m.rating||'—'));
 $('details').replaceChildren(...[m.year,labels[m.kind],m.duration].filter(Boolean).map(t=>el('span',t)));
 $('facts').textContent=[m.genres,m.countries].filter(Boolean).join('  ·  ');
 $('desc').textContent=m.desc;
 updateButtons();recommend();
}
function expire(){
 if(ttl>0)historyItems=historyItems.filter(m=>Date.now()-m.time<ttl*3600000);
 write('history',historyItems);
}
function select(m){
 generation++;
 retryFilters=false;
 $('status').hidden=true;
 historyItems=[{...m,time:Date.now()},...historyItems.filter(x=>x.id!==m.id)].slice(0,100);
 expire();offset=0;show(m);
}
function askMovie(){
 const kind=rnd(filters.selected.length?filters.selected:Object.keys(types));
 return api('pick',{kind,from:filters.from,to:filters.to}).then(m=>catalog.find(c=>m.id===c.id)?{...m,art:catalog.find(c=>m.id===c.id).art}:m)
   .catch(err=>({error:offline?'Открыта офлайн-версия.':err instanceof TypeError?'Нет связи с сервером.':err.message}));
}
async function roll(){
 if(busy)return;
 const id=++generation;
 busy=true;$('roll').disabled=true;$('roll').querySelector('span').textContent='Ищем…';
 const next=prefetch||askMovie();prefetch=null;
 try{
   let m=await next;
   if(id!==generation)return;
   if(m?.id===current.id)m=await askMovie();
   if(id!==generation)return;
   if(m && !m.error && m.id!==current.id && matches(m)){
     select(m);prefetch=askMovie();
   }else{
     const options=allowed().filter(x=>x.id!==current.id);
     if(options.length)select(rnd(options));
     const reason=m?.error||'Кинопоиск не вернул новый вариант.';
     $('status').textContent=reason+(options.length?' Показываем локальную подборку.':' В локальной подборке других вариантов по этим фильтрам нет.');
     $('status').hidden=false;
   }
 }finally{
   busy=false;updateButtons();$('roll').querySelector('span').textContent='Ещё вариант';
   if(retryFilters){retryFilters=false;return roll();}
 }
}
function displayFilters(){
 const {selected,from,to}=filters;
 for(const button of $('kinds').children)button.setAttribute('aria-pressed',button.dataset.key==='all'?!selected.length:selected.includes(button.dataset.key));
 $('from').value=from||'';$('to').value=to||'';
 $('range').textContent=from&&to?(from===to?from:from+' – '+to):from?'С '+from:to?'До '+to:'Все годы';
 $('yearBtn').classList.toggle('selected',!!(from||to));
}
function changeFilters(){
 generation++;offset=0;prefetch=null;retryFilters=false;write('filters',filters);displayFilters();recommend();
 if(!matches(current)){
   const m=rnd(allowed());
   if(m)select(m);else if(busy)retryFilters=true;else roll();
 }else $('status').hidden=true;
}
for(const [key,label] of Object.entries({all:'Все',...types})){
 const b=el('button',null,'chip');b.dataset.key=key;b.innerHTML=icon(key);b.append(label);
 b.onclick=()=>{
   const s=filters.selected;
   filters.selected=key==='all'?[]:s.includes(key)?s.filter(x=>x!==key):[...s,key];
   if(filters.selected.length===4)filters.selected=[];
   changeFilters();
 };
 $('kinds').append(b);
}
function menus(open){
 for(const [id,trigger] of [['yearForm','yearBtn'],['profiles','profile']]){
  $(id).hidden=open!==id;$(trigger).setAttribute('aria-expanded',open===id);
 }
}
$('yearBtn').onclick=()=>{displayFilters();menus($('yearForm').hidden?'yearForm':'');};
$('profile').onclick=()=>menus($('profiles').hidden?'profiles':'');
document.addEventListener('click',e=>{if(!e.target.closest('.relative'))menus();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')menus();});
$('yearForm').oninput=()=>$('to').setCustomValidity('');
$('yearForm').onsubmit=e=>{
 e.preventDefault();
 const from=Number($('from').value)||null,to=Number($('to').value)||null;
 if(from&&to&&from>to){$('to').setCustomValidity('Конечный год должен быть не раньше начального.');$('to').reportValidity();return;}
 filters.from=from;filters.to=to;menus();changeFilters();
};
$('resetYears').onclick=()=>{filters.from=filters.to=null;$('to').setCustomValidity('');menus();changeFilters();};
$('bookmark').onclick=()=>{
 const liked=saved.some(x=>x.id===current.id);
 saved=liked?saved.filter(x=>x.id!==current.id):[current,...saved];
 write('saved',saved);updateButtons();notice(liked?'Удалено из избранного':'Добавлено в избранное');
};
$('back').onclick=()=>{offset--;recommend();};
$('next').onclick=()=>{offset++;recommend();};
$('roll').onclick=roll;
window.addEventListener('resize',recommend);
function link(label,url,cls='button'){
 const a=el('a',label,cls);a.href=url;a.rel='noopener noreferrer';a.target='_blank';a.insertAdjacentHTML('beforeend',icon('external'));return a;
}
function modal(title,...children){
 $('modal').replaceChildren(el('h2',title),...children);
 if(!$('dialog').open)$('dialog').showModal();
}
$('close').onclick=()=>$('dialog').close();
$('dialog').onclick=e=>{if(e.target===$('dialog')&&!e.target.matches(':hover'))$('dialog').close();};
function info(m,winner){
 const title=winner?.title||full(m);
 const options=el('p','Ищем бесплатный просмотр…');
 const more=el('div');
 if(m){
   const art=el('div',null,'cover');art.append(cover(m));
   more.append(art,el('p',[m.countries,m.genres].filter(Boolean).join(' · ')),el('p',m.desc));
 }
 const url=m?'https://www.kinopoisk.ru/film/'+m.id+'/':'https://www.kinopoisk.ru/index.php?kp_query='+encodeURIComponent(title);
 modal(winner?'Победитель · '+title:title,more,options,link('Кинопоиск',url));
 if(winner?.proof?.startsWith('https://hepega.com/auc/draw/'))$('modal').append(link('Проверить в HeAuc',winner.proof));
 api('watch',{title}).then(result=>{
   if(result.url?.startsWith('https://'))options.replaceChildren(link(result.label,result.url,'link'));
   else options.textContent=result.message;
 }).catch(()=>options.textContent='Не удалось проверить доступность просмотра.');
}
$('about').onclick=()=>info(current);
function confirmAction(title,text,action){
 const ok=el('button','Продолжить','primary');
 ok.onclick=()=>{$('dialog').close();action();};
 modal(title,el('p',text),ok);
}
const palette=['#c0f66a','#b79bff','#ffb278','#78dfd8','#ff94b1','#95baff','#f8de78'];
const color=(i,n)=>i===n-1&&i>0&&i%palette.length===0?'#ff94b1':palette[i%palette.length];
let layout;
function paintDisc(){
 const key=JSON.stringify(auction.lots.map(x=>x.title));
 if(layout===key)return;
 layout=key;rotation=0;
 const disc=$('sectors'),n=auction.lots.length,step=360/(n||8);
 disc.style.transform='rotate(0deg)';
 disc.replaceChildren();
 const stops=[];
 for(let i=0;i<(n||8);i++){
   const fill=n?color(i,n):i%2?'#383842':'#444451';
   stops.push(fill+' '+i*step+'deg '+((i+1)*step-.6)+'deg','#19191c 0 '+(i+1)*step+'deg');
   if(n){
     const label=el('span',n>14?String(i+1):auction.lots[i].movie.title);
     label.style.transform='translateY(-50%) rotate('+(i*step-90)+'deg)';
     disc.append(label);
   }
 }
 disc.style.background='conic-gradient(from '+(-step/2)+'deg,'+stops.join(',')+')';
 $('hub').innerHTML=n?String(n):icon('dice');
}
function pickIndex(count){
 const buffer=new Uint32Array(1),limit=2**32-(2**32%count);
 do{crypto.getRandomValues(buffer);}while(buffer[0]>=limit);
 return buffer[0]%count;
}
async function animateWinner(index,count){
 const disc=$('sectors'),start=rotation;
 rotation=(360-index*360/count)%360;
 const end=start+1800+((rotation-start+360)%360);
 if(disc.animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   const spin=disc.animate([{transform:'rotate('+start+'deg)'},{transform:'rotate('+end+'deg)'}],
    {duration:4200,easing:'cubic-bezier(.12,.6,.1,1)'});
   await spin.finished.catch(()=>{});
 }
 disc.style.transform='rotate('+rotation+'deg)';
}
function drawAuction(){
 const n=auction.lots.length;
 paintDisc();
 const waiting={preview:'Загружаем список в HeAuc. Это может занять около минуты…',wheel:'Ждём результат HeAuc…',spin:'Крутим колесо…',batch:'Подбираем варианты…',add:'Добавляем вариант…'};
 $('connection').classList.toggle('waiting',operation==='preview'||operation==='wheel');
 $('connection').textContent=waiting[operation]||(!loaded?'Загружаем список…':n<2?(n?'Добавь ещё один вариант':'Добавь хотя бы два варианта'):'Равные шансы · '+(100/n).toLocaleString('ru-RU',{maximumFractionDigits:2})+'% у каждого');
 $('explain').textContent=hosted?'«Крутить» запускает розыгрыш здесь. «Открыть HeAuc» передаст названия в гостевое колесо Hepega. Список «'+profiles[profile]+'» хранится в этом браузере.':'Лоты отправляются в окно Hepega профиля «'+profiles[profile]+'». Запусти розыгрыш в этом окне.';
 $('openWheel').hidden=offline;
 $('openAuction').innerHTML=hosted?'Скачать для HeAuc':'Аукцион'+icon('external');
 $('lotsTitle').textContent='Варианты · '+n+'/24';
 $('lots').replaceChildren();
 if(!n)$('lots').append(el('p','Запусти рандомайзер или добавь фильмы по одному из подбора.','empty'));
 auction.lots.forEach(({movie,title},i)=>{
   const row=el('div'),b=el('button',null,'lot'),dot=el('i'),art=el('span',null,'cover');
   dot.style.background=color(i,n);
   art.append(cover(movie));
   b.append(dot,art,el('span',(n>14?(i+1)+'. ':'')+title));
   b.disabled=pending;b.onclick=()=>info(movie);row.append(b);
   if(hosted){
     const remove=el('button',null,'round');remove.innerHTML=icon('x');
     remove.setAttribute('aria-label','Убрать '+title);remove.disabled=pending;
     remove.onclick=()=>send('remove',title);row.append(remove);
   }
   $('lots').append(row);
 });
 $('winners').replaceChildren();
 if(!auction.winners.length)$('winners').append(el('p','Розыгрышей пока не было.','empty'));
 for(const item of auction.winners){
   const b=el('button',null,'winner');
   b.innerHTML=icon('trophy');b.append(el('span',item.title),el('small',(item.local?'Кадр':'HeAuc')+' · '+new Date(item.time).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})));
   b.disabled=pending;b.onclick=()=>info(item.movie,item);$('winners').append(b);
 }
}
function applyAuction(data){
 const before=auction.winners[0]?.id;
 const changed=!loaded||JSON.stringify(auction)!==JSON.stringify(data);
 if(data.ttl!=null)ttl=data.ttl;
 const initial=!loaded;
 loaded=true;auction=data;
 if(changed){updateButtons();if(route()==='wheel')drawAuction();}
 const winner=data.winners[0];
 if(winner&&winner.id!==before&&!initial&&!$('dialog').open)info(winner.movie,winner);
}
async function sync(){
 const id=profile;
 if(pending)return;
 try{const data=hosted?{cloud:true,ttl}:await api('status');if(id===profile&&!pending){
   const initial=!loaded;
   hosted=!!data.cloud;
   if(hosted)ttl=data.ttl;
   applyAuction(hosted?guestState():data);
   if(initial || (ttl>0 && historyItems.some(m=>Date.now()-m.time>=ttl*3600000))){
     expire();if(route()==='history')render();
   }
 }}
 catch{if(route()==='wheel')$('connection').textContent='Сервер недоступен';}
}
function saveGuest(state){
 if(!write(guestKey(),state))throw new Error('В браузере нет места для списка. Освободи место и повтори.');
 applyAuction(state);
}
function exportLots(){
 const file=el('a','Скачать kadr.txt','button primary');
 const lines=auction.lots.map(x=>x.title.replace(/\s+/g,' ').trim()+' 1');
 const list=el('textarea',null,'exportText');
 list.value=lines.join('\n');list.readOnly=true;
 list.setAttribute('aria-label','Лоты для файла kadr.txt');
 list.onclick=()=>list.select();
 const copy=el('button','Копировать список');
 copy.onclick=async()=>{
   try{await navigator.clipboard.writeText(list.value);copy.textContent='Скопировано';}
   catch{list.select();copy.textContent='Скопируй выделенный текст';}
 };
 file.href=URL.createObjectURL(new Blob([list.value],{type:'text/plain;charset=utf-8'}));
 $('dialog').onclose=()=>{URL.revokeObjectURL(file.href);$('dialog').onclose=null;};
 file.download='kadr.txt';
 modal('Лоты для своей вкладки HeAuc',el('p','Скачай файл или сохрани текст в kadr.txt. В Hepega выбери «Архив» → «Список лотов в .txt» → «Загрузить». Выбери файл и перейди в «Колесо».'),
   list,file,copy,link('Перейти на Hepega','https://hepega.com/auc','link'));
}
async function guestAction(action,arg){
 let state=guestState();
 if(action==='clear')state.lots=[];
 if(action==='remove')state.lots=state.lots.filter(x=>x.title!==arg);
 if(action==='add'){
   const movie=arg||current;
   if(state.lots.length>=24)throw new Error('В колесе уже 24 варианта.');
   if(contains(state.lots,movie))return;
   state.lots.unshift({title:full(movie),movie});
   if(!arg)notice('Добавлено в колесо · '+profiles[profile]);
 }
 if(['preview','wheel','spin'].includes(action)){
   const titles=state.lots.map(x=>x.title);
   if(titles.length<2)throw new Error('Добавь как минимум два варианта.');
   const key=JSON.stringify(titles);
   if(arg&&arg.key!==key)throw new Error('Список изменился. Открой HeAuc заново.');
   if(action==='preview'){
     const {image,ticket}=await api('auction',{action:'preview',titles});
     const img=el('img',null,'preview');
     img.src='data:image/jpeg;base64,'+image;img.alt='Колесо HeAuc с добавленными вариантами';
     const go=el('button','Крутить в HeAuc','primary');
     go.onclick=()=>{$('dialog').close();return send('wheel',{ticket,key});};
     modal('Колесо HeAuc',el('p','Лотов в гостевом колесе — '+titles.length+'. Ниже показан снимок перед розыгрышем.'),go,img);
     return;
   }
   const local=action==='spin';
   const result=local?{title:titles[pickIndex(titles.length)]}:await api('auction',{action:'draw',titles,ticket:arg?.ticket});
   const index=titles.indexOf(result.title);
   if(index<0)throw new Error('Не удалось определить победителя.');
   const lot=state.lots[index];
   await animateWinner(index,titles.length);
   state=guestState();
   state.winners.unshift({...lot,time:Date.now(),id:crypto.randomUUID(),local,proof:result.proof});
   state.winners=state.winners.slice(0,100);
 }
 saveGuest(state);
}
function lock(action){
 pending=!!action;operation=action;updateButtons();
 if(route()==='wheel')drawAuction();
}
async function send(action,arg){
 if(pending)return;
 if(action==='add')arg=current;
 lock(action);
 try{
   if(!loaded){
     const data=await api('status');
     hosted=!!data.cloud;
     applyAuction(hosted?guestState():data);
   }
   if(hosted){
     if(action==='open')return exportLots();
     await guestAction(action,arg);
     if(action==='add')notice('Добавлено в колесо · '+profiles[profile]);
     return;
   }
   const result=await api('auction',{action,movie:action==='add'?arg:undefined});
   applyAuction(result);
   if(action==='add')notice('Лот добавлен в Hepega · '+profiles[profile]);
 }catch(e){
   const actions=[];
   if(hosted&&auction.lots.length>=2){
     const retry=el('button','Крутить в Кадре','primary');
     retry.onclick=()=>{$('dialog').close();send('spin');};
     actions.push(retry);
   }
   modal('Не удалось выполнить действие',el('p',e.message),...actions);
 }finally{lock('');}
}
function randomizer(){
 if(pending)return;
 if(!loaded)return notice('Загружаем список. Попробуй ещё раз через пару секунд.');
 const max=24-auction.lots.length;
 if(max<=0)return notice('В колесе уже 24 варианта. Удали один или начни новый список.');
 const summary=(filters.selected.map(k=>types[k]).join(', ')||'Все категории')+' · '+$('range').textContent;
 const form=el('form'),line=el('div',null,'quantity'),input=el('input');
 input.type='number';input.min=1;input.max=max;input.required=true;input.value=Math.min(5,max);
 input.setAttribute('aria-label','Количество вариантов');
 line.append(input);
 for(const count of [1,3,5,10,24].filter(n=>n<=max)){
   const b=el('button',String(count));b.type='button';b.onclick=()=>input.value=count;line.append(b);
 }
 const start=el('button','Добавить в колесо','primary');
 form.append(el('strong','Сколько вариантов добавить?'),line,start);
 form.onsubmit=e=>{
   e.preventDefault();
   const count=Number(input.value);
   if(!Number.isInteger(count)||count<1||count>max)return;
   return fillWheel(count);
 };
 modal('Рандомайзер',el('p',summary+'\nПодберём без повторов. Фильтры можно изменить в разделе «Подбор».'),form);
}
async function fillWheel(count){
 if(pending)return;
 lock('batch');
 const status=el('p'),stop=el('button','Остановить');
 let stopped=false,added=0,reason='',attempts=0;
 const cancel=()=>{stopped=true;};
 stop.onclick=()=>{cancel();$('dialog').close();};
 $('dialog').onclose=cancel;
 modal('Подбираем варианты',status,stop);
 try{
   while(added<count&&!stopped){
     status.textContent='Добавлено в колесо · '+added+' из '+count;
     const lots=hosted?guestState().lots:auction.lots;
     if(lots.length>=24)break;
     let movie;
     if(!reason&&attempts++<count+4){
       movie=await askMovie();
       if(stopped)break;
       if(movie.error)reason=movie.error;
       else if(!movie.id||!movie.title||full(movie).length>260||!matches(movie)||contains(lots,movie))continue;
     }else if(!reason)reason='Каталог вернул повторные варианты.';
     if(reason){
       movie=rnd(allowed().filter(x=>!contains(lots,x)));
       if(!movie)break;
     }
     if(hosted)await guestAction('add',movie);
     else applyAuction(await api('auction',{action:'add',movie}));
     added++;
   }
 }catch(e){reason=e.message;}
 finally{
   $('dialog').onclose=null;
   if($('dialog').open)$('dialog').close();
   lock('');
 }
 if(added)location.hash='#wheel';
 notice('Добавлено в колесо · '+added+' из '+count+(reason?'. '+reason+(added<count?' Подходящих вариантов больше нет.':' Использована локальная подборка.'):''));
}
$('randomize').onclick=$('fillWheel').onclick=randomizer;
$('add').onclick=()=>send('add');
$('spin').onclick=()=>send('spin');
$('openWheel').onclick=()=>send(hosted?'preview':'wheel');
$('openAuction').onclick=()=>send('open');
$('clearLots').onclick=()=>confirmAction('Начать новый список?',hosted?'Все варианты будут убраны из колеса. Победители сохранятся.':'Список отправленных фильмов на сайте очистится. Лоты на Hepega останутся без изменений.',()=>send('clear'));
function switchProfile(key){
 profile=key;write('profile',profile);menus();
 $('who').textContent=profiles[key];$('avatar').textContent=profiles[key][0];
 for(const b of $('profiles').querySelectorAll('button')){
   const active=b.dataset.profile===profile;b.setAttribute('aria-pressed',active);b.textContent=profiles[b.dataset.profile];
   if(active)b.insertAdjacentHTML('beforeend',icon('check'));
   b.onclick=()=>switchProfile(b.dataset.profile);
 }
 loaded=false;auction={lots:[],winners:[]};updateButtons();drawAuction();sync();
}
function render(){
 const name=route();
 $('pick').hidden=name!=='pick';$('wheel').hidden=name!=='wheel';$('library').hidden=!['history','saved'].includes(name);
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.hash==='#'+name));
 if(name==='history'||name==='saved'){
   const recent=name==='history';expire();
   $('libraryTitle').textContent=recent?'История подбора':'Избранное';
   $('clear').hidden=!recent||!historyItems.length;
   tiles('collection',recent?historyItems:saved,recent?'Здесь будут последние варианты из подбора.':'Нажми на закладку в карточке, чтобы сохранить фильм.');
 }
 if(name==='wheel')drawAuction();
}
$('clear').onclick=()=>confirmAction('Очистить историю?','Избранное и результаты колеса сохранятся.',()=>{historyItems=[];write('history',[]);render();});
window.addEventListener('hashchange',()=>{menus();render();window.scrollTo(0,0);});
displayFilters();show(allowed()[0]||catalog[0]);switchProfile(profile);render();
if(!matches(current))roll();
setInterval(()=>{if(!document.hidden)sync();},2500);
window.addEventListener('focus',sync);
