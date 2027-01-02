'use strict';
const $=id=>document.getElementById(id);
const paths={
 people:'M15 20v-1a6 6 0 0 0-12 0v1M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-3a4 4 0 0 1 0 7m0 3c3 0 5 2 5 5v1',
 chat:'M3 5q0-2 2-2h14q2 0 2 2v10q0 2-2 2h-9l-6 4v-4q-1 0-1-2ZM8 8h8m-8 4h5',
 list:'M8 5h13M8 12h13M8 19h13M3 5h.3M3 12h.3M3 19h.3',
 download:'M4 16v4h16v-4M7 10l5 5 5-5M12 3v12',
 search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
 shuffle:'M3 6h2c6 0 7 12 13 12h3m-4-4 4 4-4 4M3 18h2c2 0 3-1 4.5-3.2M14 9c1.4-2 2.4-3 4-3h3m-4-4 4 4-4 4',
 wheel:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 2v7m0 6v7M2 12h7m6 0h7M5 5l5 5m4 4 5 5m0-14-5 5m-4 4-5 5M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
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
function emptyState(symbol,heading,text,action){
 const box=el('div',null,'empty'),badge=el('span',null,'emptyArt');
 badge.innerHTML=icon(symbol);
 box.append(badge,el('strong',heading),el('p',text));
 if(action)box.append(action);
 return box;
}
const motionAllowed=()=>window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches&&typeof $('poster').animate==='function';
function animateSelection(){
 if(!motionAllowed()||$('pick').hidden)return;
 const options={duration:440,easing:'cubic-bezier(.18,.75,.22,1)'};
 $('poster').animate([{opacity:0,transform:'perspective(700px) translateX(26px) rotateY(-27deg) scale(.93)'},{opacity:1,transform:'none'}],options);
 for(const [index,id] of ['title','facts','desc'].entries()){
   $(id).animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],{...options,delay:index*38,fill:'backwards'});
 }
}
function animateAdd(){
 if(!motionAllowed()||$('pick').hidden||$('dialog').open)return;
 const badge=$('count'),from=$('poster').getBoundingClientRect(),to=badge.getBoundingClientRect();
 if(to.bottom<=0||from.bottom<=0)return;
 const ghost=$('poster').cloneNode(true);
 ghost.removeAttribute('id');
 ghost.className='flyingPoster';
 ghost.inert=true;
 ghost.style.left=from.left+from.width/2+'px';
 ghost.style.top=from.top+from.height/2+'px';
 document.body.append(ghost);
 const x=to.left+to.width/2-from.left-from.width/2,y=to.top+to.height/2-from.top-from.height/2;
 const flight=ghost.animate([
   {transform:'scale(1.3)',opacity:0},
   {transform:`translate(${x*.25}px, ${y*.55}px) rotate(12deg)`,opacity:1,offset:.36},
   {transform:`translate(${x}px, ${y}px) rotate(-12deg) scale(.22)`,opacity:0}
 ],{duration:570,easing:'ease-in-out'});
 flight.oncancel=flight.onfinish=()=>ghost.remove();
 badge.animate([{transform:'scale(1)'},{transform:'scale(1.4)'},{transform:'scale(1)'}],{delay:450,duration:320});
}
function read(key,fallback){try{return JSON.parse(localStorage.getItem('kadr.'+key))??fallback;}catch{return fallback;}}
function write(key,value){try{localStorage.setItem('kadr.'+key,JSON.stringify(value));return true;}catch{notice('Нет места для сохранения. Очисти историю.');return false;}}
let toastTimeout;
function notice(message){
 $('toast').textContent=message;$('toast').hidden=false;
 clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$('toast').hidden=true,2600);
}
const validYear=y=>Number.isInteger(y)&&y>=1980&&y<=2027;
const profiles={personal:'Я',friend:'Слава'};
const labels={movie:'Фильм',series:'Сериал',anime:'Аниме',cartoon:'Мультфильм'};
let profile=read('profile','personal');
if(!Object.hasOwn(profiles,profile))profile='personal';
let filters=read('filters',{selected:[],from:null,to:null});
for(const key of ['from','to'])if(!validYear(filters[key]))filters[key]=null;
if(filters.from>filters.to&&filters.to!==null)filters.from=filters.to=null;
let ttl=5, current=catalog[0], saved=read('saved',[]), historyItems=read('history',[]);
let auction={lots:[],winners:[]}, loaded=false, pending=false, busy=false, generation=0, prefetch, retryFilters=false;
const full=m=>m.title.trim().replace(/\s+/g,' ')+(m.year?' ('+m.year+')':'');
function route(){
 const page=location.hash.slice(1).split('/')[0];
 return page==='saved'?'ratings':['wheel','history','ratings','members','year'].includes(page)?page:'pick';
}
const matches=m=>validYear(m.year)&&(!filters.selected.length||filters.selected.includes(m.kind))&&(!filters.from||m.year>=filters.from)&&(!filters.to||m.year<=filters.to);
let noRepeats=read('noRepeats',true)!==false;
const allowed=()=>catalog.filter(m=>matches(m)&&!excluded(m));
function excluded(m){
 if(contains(auction.lots,m))return true;
 return noRepeats&&(journal.watched(m)||historyItems.some(x=>sameTitle(x,m))||
   winnerList().some(item=>sameTitle(item.movie||movieFromTitle(item.title),m)));
}
const eligible=m=>m&&!m.error&&m.id!==current.id&&matches(m)&&!excluded(m);
function showRepeatSetting(){
 $('noRepeats').setAttribute('aria-pressed',noRepeats);
}
$('noRepeats').onclick=()=>{
 noRepeats=!noRepeats;write('noRepeats',noRepeats);showRepeatSetting();
 $('status').hidden=true;
 notice(noRepeats?'Пропускаем просмотренное, победителей и недавний подбор':'Снова показываем просмотренные и недавние фильмы');
};
const rnd=list=>list[Math.floor(Math.random()*list.length)];
const offline=location.protocol==='file:';
let hosted=offline,revision=0;
const canonical=s=>s.trim().replace(/\s+/g,' ').toLowerCase();
const contains=(lots,m)=>lots.some(x=>(m.id!=null&&x.movie?.id===m.id)||canonical(x.title).replace(/ё/g,'е')===canonical(full(m)).replace(/ё/g,'е'));
const guestKey=()=> 'hepega.'+profile;
const guestState=()=>read(guestKey(),{lots:[],winners:[]});
let clubCopy=offline?null:read('club',null);
function sharedAuction(){
 return {lots:clubCopy?.room.lists[profile]||[],winners:[]};
}
function roomPayload(){
 const payload={};
 if(clubCopy?.signature)payload.backup=clubCopy;
 if(!read('listsImported',false)){
   payload.legacy={};
   for(const name of Object.keys(profiles)){
     const old=read('hepega.'+name,{});
     payload.legacy[name]={
       lots:(old.lots||[]).map(({movie})=>({movie})),
       winners:(old.winners||[]).filter(w=>!w.local).map(({id,title,time})=>({id,title,time}))
     };
   }
 }
 return payload;
}
function receiveRoom({room,signature}){
 if(!room||clubCopy&&room.updated<=clubCopy.room.updated)return;
 clubCopy={room,signature};
 write('club',clubCopy);
 if(!hosted||offline)return;
 if(!loaded){sync();return;}
 applyAuction(sharedAuction());
 if(route()==='history')drawHistory();
}
const startHelp='Для связи с Hepega запусти сайт через npm start и открой http://127.0.0.1:4173.';
async function api(name,body){
 if(offline)throw new Error(startHelp);
 const r=await fetch('/api/'+name+'?profile='+profile,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 if(!r.headers.get('content-type')?.includes('application/json'))throw new Error('Сервер не ответил. Повтори попытку чуть позже.');
 const result=await r.json();
 if(!r.ok)throw Object.assign(new Error(result.error||'Сервис недоступен'),{status:r.status});
 return result;
}
function cover(movie,hero=false){
 const box=el('span',null,'back');
 if(!movie.id){box.innerHTML=icon('movie');box.classList.add('noPoster');return box;}
 if(movie.art===0)box.style.backgroundImage='url(hero.jpg)';
 else if(Number.isInteger(movie.art)){
   const index=movie.art-1;
   box.classList.add('sheet');
   box.style.backgroundPosition=(index%3*50)+'% '+(Math.floor(index/3)*100/3)+'%';
 }else{
   const url=movie.backdrop||movie.image||'https://st.kp.yandex.net/images/film_big/'+movie.id+'.jpg';
   if(!url?.startsWith('https://'))return box;
   const img=el('img');img.src=url;img.alt='';
   img.onerror=()=>{
     if(movie.image && img.src!==movie.image){img.src=movie.image;}
     else{box.classList.add('noPoster');box.innerHTML=icon('movie');}
     if(hero&&movie===current)$('hero').classList.add('portrait');
   };
     if(!hero)img.style.cssText='width:100%;height:100%;object-fit:cover;object-position:center 25%';
   box.append(img);
 }
 return box;
}
function tiles(target,list){
 const box=$(target);box.replaceChildren();
 if(!list.length){
   const pick=el('a','К подбору','button chip');pick.href='#pick';
   box.append(emptyState('history','Здесь появятся недавние фильмы','Выбери случайный вариант, чтобы потом к нему вернуться.',pick));
   return;
 }
 for(const m of list){
   const b=el('button',null,'tile'), art=el('span',null,'cover');
   art.append(cover(m));
   if(m.rating){const score=el('span',null,'score');score.innerHTML=icon('star');score.append(String(m.rating));art.append(score);}
   b.append(art,el('b',m.title),el('small',[m.year,labels[m.kind]].filter(Boolean).join(' · ')));
   b.title=full(m);
   b.onclick=()=>{if(route()!=='pick')location.hash='pick';select(m);window.scrollTo(0,0);};
   box.append(b);
 }
}
function updateButtons(){
 const added=contains(auction.lots,current);
 $('add').innerHTML=icon(added?'check':'plus')+(added?'<span>Убрать<span class="removeSuffix"> из колеса</span></span>':'В колесо');
 $('add').setAttribute('aria-label',added?'Убрать из колеса':'В колесо');
 $('add').setAttribute('aria-pressed',added);
 $('add').disabled=pending||busy||!loaded||(!added&&auction.lots.length>=24);
 $('add').title=!added&&auction.lots.length>=24?'В списке уже 24 варианта':'';
 $('count').hidden=!auction.lots.length;$('count').textContent=auction.lots.length;
 $('clearLots').hidden=!auction.lots.length;
 for(const id of ['clearLots','profile'])$(id).disabled=pending;
 $('apiWheel').disabled=$('openWheel').disabled=pending||!loaded||auction.lots.length<2;
 $('roll').disabled=pending||busy;
 $('hero').setAttribute('aria-busy',busy);
}
function kpUrl(m){
 return 'https://www.kinopoisk.ru/'+(m.series||m.kind==='series'?'series':'film')+'/'+m.id+'/';
}
function poster(m){
 const box=$('poster'),img=el('img');
 const fallback='https://st.kp.yandex.net/images/film_big/'+m.id+'.jpg';
 img.alt='Постер · '+m.title;
 img.onload=()=>img.classList.add('ready');
 img.onerror=()=>{
   if(img.src!==fallback){img.src=fallback;return;}
   img.remove();
 };
 img.src=m.image?.startsWith('https://')?m.image:fallback;
 box.replaceChildren(cover(m),img);
}
$('poster').onclick=()=>{
 const large=el('div',null,'fullPoster');
 large.append(...Array.from($('poster').children,node=>node.cloneNode(true)));
 modal(full(current),large);
};
function show(m){
 current=m;poster(m);
 $('hero').classList.toggle('portrait',m.art==null&&!m.backdrop);
 $('kinopoisk').href=kpUrl(m);
 $('kinopoisk').title=full(m)+' на Кинопоиске';
 $('title').textContent=m.title;$('title').classList.toggle('long',m.title.length>32);
 $('art').replaceChildren(cover(m,true));
 $('rating').innerHTML=icon('star');$('rating').append(String(m.rating||'—'));
 $('details').replaceChildren(...[m.year,labels[m.kind],m.duration].filter(Boolean).map(t=>el('span',t)));
 $('facts').textContent=[m.genres,m.countries].filter(Boolean).join('  ·  ');
 $('desc').textContent=m.desc||'';
 updateButtons();journal.refresh();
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
 expire();show(m);animateSelection();
}
function askMovie(){
 const kind=rnd(filters.selected.length?filters.selected:Object.keys(types));
 return api('pick',{kind,from:filters.from,to:filters.to}).then(m=>catalog.find(c=>m.id===c.id)?{...m,art:catalog.find(c=>m.id===c.id).art}:m)
   .catch(err=>({error:offline?'Открыта офлайн-версия.':err instanceof TypeError?'Нет связи с сервером.':err.message}));
}
async function roll(){
 if(busy)return;
 const id=++generation;
 busy=true;updateButtons();$('roll').querySelector('span').textContent='Ищем…';
 const next=prefetch||askMovie();prefetch=null;
 try{
   if(noRepeats)await journal.ready;
   let m=await next;
   if(id!==generation)return;
   for(let i=0;i<3 && m && !m.error && !eligible(m);i++){
     m=await askMovie();
     if(id!==generation)return;
   }
   if(id!==generation)return;
   if(eligible(m)){
     select(m);prefetch=askMovie();
   }else{
     const options=allowed().filter(x=>x.id!==current.id);
     if(options.length)select(rnd(options));
     const reason=m?.error||'Кинопоиск не вернул новый вариант.';
     $('status').textContent=reason+(options.length?' Показываем локальную подборку.':noRepeats?' Новых вариантов нет. Расширь фильтры или отключи «Без повторов».':' В локальной подборке других вариантов по этим фильтрам нет.');
     $('status').hidden=false;
   }
 }finally{
   busy=false;updateButtons();$('roll').querySelector('span').textContent='Random';
   if(retryFilters){retryFilters=false;return roll();}
 }
}
function displayFilters(){
 const {selected,from,to}=filters;
 for(const button of $('kinds').children)button.setAttribute('aria-pressed',button.dataset.key==='all'?!selected.length:selected.includes(button.dataset.key));
 $('from').value=from||'';$('to').value=to||'';
 $('range').textContent=from&&to?(from===to?from:from+' – '+to):from?'С '+from:to?'До '+to:'Годы выпуска';
 $('yearBtn').classList.toggle('selected',!!(from||to));
}
function changeFilters(){
 generation++;prefetch=null;retryFilters=false;write('filters',filters);displayFilters();
 if(!matches(current)||noRepeats&&journal.watched(current)){
   const m=rnd(allowed());
   if(m)select(m);else if(busy)retryFilters=true;else roll();
 }else $('status').hidden=true;
}
for(const [key,label] of Object.entries({all:'Все',...types})){
 const b=el('button',null,'chip');b.dataset.key=key;b.innerHTML=icon(key);
 if(key==='cartoon'){
   b.append(el('span',label,'wideLabel'),el('span','Мульты','shortLabel'));
   b.setAttribute('aria-label',label);
 }else b.append(label);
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
function dismissMenus(e){
 if($('yearForm').hidden&&$('profiles').hidden)return;
 if(!e.target.closest('.popover, #yearBtn, #profile'))menus();
}
document.addEventListener('pointerdown',dismissMenus,true);
document.addEventListener('click',dismissMenus);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){menus();return;}
 if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||e.isComposing||
    $('dialog').open||!$('yearForm').hidden||!$('profiles').hidden||
    e.target.closest('input,textarea,select,[contenteditable]'))return;
 let action;
 if(e.code==='Slash'||e.key==='/')action=$('findFilm');
 if(route()==='pick'){
   if(e.code==='KeyA')action=$('add');
   if(e.code==='Space'&&!e.target.closest('a,button'))action=$('roll');
 }
 if(action){e.preventDefault();if(!e.repeat&&!action.disabled)action.click();}
});
$('yearForm').oninput=()=>$('to').setCustomValidity('');
$('yearForm').onsubmit=e=>{
 e.preventDefault();
 const from=$('from').value===''?null:Number($('from').value),to=$('to').value===''?null:Number($('to').value);
 if([from,to].some(y=>y!==null&&!validYear(y))){$('to').setCustomValidity('Год должен быть от 1980 до 2027.');$('to').reportValidity();return;}
 if(from&&to&&from>to){$('to').setCustomValidity('Конечный год должен быть не раньше начального.');$('to').reportValidity();return;}
 filters.from=from;filters.to=to;menus();changeFilters();
};
$('resetYears').onclick=()=>{filters.from=filters.to=null;$('to').setCustomValidity('');menus();changeFilters();};
$('roll').onclick=roll;
function link(label,url,cls='button'){
 const a=el('a',label,cls);a.href=url;a.rel='noopener noreferrer';a.target='_blank';a.insertAdjacentHTML('beforeend',icon('external'));return a;
}
const dialog=$('dialog');
function modal(title,...children){
 menus();
 const heading=el('h2',title);heading.id='modalHeading';
 $('modal').replaceChildren(heading,...children);
 dialog.scrollTop=0;
 if(!dialog.open)dialog.showModal();
}
$('close').onclick=()=>dialog.close();
// Older browsers target the dialog itself for both its padding and its backdrop.
if(dialog.closedBy!=='any'){
 let pressedOutside=false;
 function onBackdrop(e){
   if(e.target!==dialog)return false;
   const {left,right,top,bottom}=dialog.getBoundingClientRect();
   return e.clientX<left||e.clientX>=right||e.clientY<top||e.clientY>=bottom;
 }
 dialog.onpointerdown=e=>{pressedOutside=e.button===0&&onBackdrop(e);};
 dialog.onpointercancel=()=>{pressedOutside=false;};
 dialog.onclick=e=>{
   if(pressedOutside&&onBackdrop(e))dialog.close();
   pressedOutside=false;
 };
}
function info(m,winner){
 const title=winner?.title||full(m);
 const options=el('p','Ищем бесплатный просмотр…');
 const more=el('div');
 if(m?.id){
   const art=el('div',null,'cover');art.append(cover(m));
   more.append(art,el('p',[m.countries,m.genres].filter(Boolean).join(' · ')),el('p',m.desc||''));
 }
 const url=m?.id?kpUrl(m):'https://www.kinopoisk.ru/index.php?kp_query='+encodeURIComponent(title);
 modal(winner?'Победитель · '+title:title,more,options,link('Кинопоиск',url));
 if(winner?.proof?.startsWith('https://hepega.com/auc/draw/'))$('modal').append(link('Проверить в HeAuc',winner.proof));
 const rateButton=el('button','Оценить','primary');
 rateButton.onclick=()=>journal.editor(m||movieFromTitle(title));$('modal').append(rateButton);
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
let heSession={connected:false,available:false},remoteWins=[],readingHistory=false,lastHistory=0;
let historyNote='',lastConnectionCheck=0;
function movieFromTitle(raw){
 const value=raw.trim(),m=value.match(/^(.+?)\s*\(((?:19|20)\d{2})\)$/);
 return m?{title:m[1],year:Number(m[2])}:{title:value};
}
function movieFor(item){
 if(item.movie)return item.movie;
 const pool=[...auction.lots.map(x=>x.movie),...historyItems,...saved,current,...catalog];
 return pool.find(m=>m&&canonical(full(m))===canonical(item.title))||movieFromTitle(item.title);
}
function winnerList(){
 const legacy=auction.winners.filter(item=>!item.local);
 const unique=new Map();
 for(const item of [...remoteWins,...legacy,...(clubCopy?.room.winners||[])]){
   const id=item.id||item.title+':'+item.time;
   if(!item.live||!unique.has(id)||unique.get(id).live)unique.set(id,item);
 }
 return [...unique.values()].sort((a,b)=>Number(!!b.live)-Number(!!a.live)||b.time-a.time);
}
function winnerMovies(){return winnerList().map(movieFor);}
function drawHistory(){
 const list=winnerList();
 $('winners').replaceChildren();
 $('refresh').hidden=offline;
 $('refresh').disabled=readingHistory;
 $('historyLogin').hidden=!heSession.available||heSession.connected;
 $('historyStatus').textContent=readingHistory&&!list.length?'Проверяем колесо и архив…':
   hosted&&!offline&&list.length&&!historyNote?'Общая история. Названия победителей и даты из HeAuc видны всем.':
   !heSession.connected?(heSession.available?'История общая. При подключении HeAuc названия победителей и даты из архива увидят все.':'Победители из связанного окна HeAuc появятся здесь.'):
   historyNote||(remoteWins.some(x=>x.live)?'Победитель уже определён. После завершения аукциона запись перейдёт в архив.':
   remoteWins.length?'Показываем победителей колеса и завершённых аукционов.':'В подключённом аккаунте пока нет победителей.');
 for(const item of list){
   const row=el('div',null,'historyEntry'),film=el('button',null,'winner');
   const title=el('span',item.title),movie=movieFor(item);
   title.append(el('small',item.live?'Текущее колесо':new Date(item.time).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})));
   film.innerHTML=icon('trophy');film.append(title);
   film.onclick=()=>info(movie.id?movie:null,item);
   const rate=el('button','Оценить','chip');
   rate.insertAdjacentHTML('afterbegin',icon('star'));rate.onclick=()=>journal.editor(movie);
   row.append(film,rate);$('winners').append(row);
 }
}
async function loadWinners(force=false){
 if(!heSession.connected||readingHistory||(!force&&Date.now()-lastHistory<2000))return;
 const session=heSession;
 readingHistory=true;lastHistory=Date.now();drawHistory();
 try{
   const result=await api('heauc/history',{});
   if(session!==heSession||!heSession.connected)return;
   receiveRoom(result);
   const ids=new Set(result.winners.map(item=>item.id));
   const previous=remoteWins.filter(item=>!ids.has(item.id)&&(item.live?result.currentError:result.archiveError));
   remoteWins=[...result.winners,...previous];
   historyNote=result.syncError?'Общая история временно недоступна. Повторим синхронизацию.':
     result.currentError?'Колесо недоступно. '+result.currentError:
     result.archiveError?'Архив недоступен. '+result.archiveError:
     result.pending?'Ждём победителя. При выбывании учитываем только финал.':'';
   replaceInitial();
 }catch(e){
   if(session!==heSession)return;
   if(e.status===401){heSession.connected=false;remoteWins=[];drawAuction();}
   historyNote=e.message;
 }finally{
   readingHistory=false;drawHistory();
 }
}
async function connectStatus(){
 if(offline||!hosted)return;
 lastConnectionCheck=Date.now();
 try{
   heSession=await api('heauc/status');
   historyNote='';
   if(!heSession.connected)remoteWins=[];
   drawAuction();drawHistory();
   if(heSession.connected&&!readingHistory)await loadWinners(true);
 }catch{$('connection').textContent='Не удалось проверить подключение HeAuc.';}
}
function openWheelTab(){
 // Open during the click, before the network request consumes user activation.
 let wheelTab;
 try{
   wheelTab=window.open('about:blank','_blank');
   if(!wheelTab)return null;
   wheelTab.opener=null;
   const doc=wheelTab.document;
   doc.title='Перенос в HeAuc';
   doc.body.style.cssText='margin:0;min-height:100vh;display:grid;place-items:center;background:#101012;color:#fff;font:500 18px system-ui';
   doc.body.textContent='🐷  Передаём фильмы в HeAuc…';
   return wheelTab;
 }catch{
   wheelTab?.close();
   return null;
 }
}
async function transferLots(acceptExtras=false){
 if(pending||!heSession.connected||auction.lots.length<2)return;
 const titles=auction.lots.map(x=>x.title);
 const wheelTab=openWheelTab();
 pending=true;updateButtons();drawAuction();
 $('connection').textContent='Проверяем список HeAuc…';
 try{
   const result=await api('heauc/lots',{titles,acceptExtras});
   if(result.extras){
     wheelTab?.close();
     $('connection').textContent='В HeAuc есть другие лоты.';
     confirmAction('В HeAuc уже есть лоты','Других лотов в аукционе — '+result.extras+'. Они тоже будут участвовать. Добавить недостающие фильмы?',()=>transferLots(true));
     return;
   }
   if(!result.ok)throw new Error('HeAuc не подтвердил перенос.');
   const url='https://hepega.com/auc/wheel';
   if(wheelTab&&!wheelTab.closed){
     try{
       wheelTab.location.replace(url);
       $('connection').textContent='Список передан. Колесо открыто в новой вкладке.';
       return;
     }catch{wheelTab.close();}
   }
   $('connection').textContent='Список передан. ';
   $('connection').append(link('Открыть колесо в HeAuc',url,'link'));
 }catch(e){
   wheelTab?.close();
   if(e.status===401){heSession.connected=false;remoteWins=[];}
   $('connection').textContent=e.message;
 }finally{pending=false;updateButtons();drawAuction();}
}
$('apiWheel').onclick=()=>transferLots();
$('refresh').onclick=()=>Promise.all([journal.sync(),loadWinners(true)]);
$('disconnect').onclick=async()=>{
 try{
   await api('heauc/logout',{});
   heSession.connected=false;remoteWins=[];drawAuction();drawHistory();
   $('connection').textContent='Аккаунт отключён в этом браузере.';
 }catch(e){notice(e.message);}
};
window.addEventListener('pageshow',e=>{if(e.persisted)connectStatus();});
setInterval(()=>{if(!document.hidden&&heSession.connected)loadWinners();},30000);
function drawAuction(){
 const n=auction.lots.length;
 $('lotsTitle').textContent=n+' / 24';
 $('lots').replaceChildren();
 if(!n)$('lots').append(emptyState('movie','Список пока пуст','Найди фильм по названию или добавь случайный вариант из подбора.'));
 for(const {movie,title} of auction.lots){
   const row=el('div'),b=el('button',null,'lot'),art=el('span',null,'cover');
   b.dataset.title=title;art.append(cover(movie));
   const caption=el('span',movie.title);
   caption.append(el('small',[movie.year,labels[movie.kind],movie.duration].filter(Boolean).join(' · ')));
   b.append(art,caption);b.onclick=()=>info(movie);row.append(b);
   const remove=el('button',null,'round');remove.innerHTML=icon('x');
   remove.setAttribute('aria-label','Убрать '+title);remove.disabled=pending;
   remove.onclick=()=>editList('remove',title);row.append(remove);
   $('lots').append(row);
 }
 const ready=!!document.documentElement?.dataset.kadrBridge;
 $('connect').hidden=!heSession.available||heSession.connected;
 $('heaucNotice').hidden=$('connect').hidden;
 $('disconnect').hidden=$('apiWheel').hidden=!heSession.connected;
 $('openWheel').hidden=heSession.connected||(heSession.available&&!ready);
 $('setup').hidden=!hosted||ready||offline||heSession.connected;
 $('export').hidden=!n;
 $('explain').textContent=n===0?'Добавь хотя бы два варианта для розыгрыша.':n===1?'Добавь ещё один вариант, чтобы начать розыгрыш.':
    heSession.connected?'Колесо откроется в новой вкладке. После финала вернись в «Историю» за результатом.':
    heSession.available&&!ready?'Подключи аккаунт HeAuc, чтобы передать фильмы и получить результаты.':
    !hosted?'«Колесо» откроет HeAuc в отдельном окне со всеми выбранными фильмами.':
    ready?'Список будет передан в HeAuc. Запусти розыгрыш в открывшейся вкладке.':
    'Для автоматического переноса установи расширение один раз. Без него передай список в HeAuc файлом TXT.';
}
function applyAuction(data){
 const before=auction.winners[0]?.id;
 const initial=!loaded;
 const changed=initial||JSON.stringify(auction)!==JSON.stringify(data);
 if(data.ttl!=null)ttl=data.ttl;
 loaded=true;auction=data;
 if(changed){
   updateButtons();
   if(route()==='wheel')drawAuction();
   if(route()==='history')drawHistory();
   if(route()==='ratings')journal.draw();
   if(initial||before!==auction.winners[0]?.id)replaceInitial();
 }
 const winner=data.winners[0];
 if(winner&&winner.id!==before&&!initial&&!$('dialog').open)info(winner.movie,winner);
}
async function sync(){
 const id=profile, version=revision;
 if(pending)return;
 try{
   const data=hosted?{cloud:true,ttl}:await api('status');
   if(id!==profile||pending||version!==revision)return;
   const initial=!loaded;
   hosted=!!data.cloud;
   if(hosted)ttl=data.ttl;
   if(hosted&&!offline){
     if(profiles.personal==='Я'){
       profiles.personal='Общий';
       displayProfile();
       $('listLabel').textContent='Общие списки';
       $('listNotice').hidden=false;
     }
     if(!clubCopy)return;
     applyAuction(sharedAuction());
   }else applyAuction(hosted?guestState():data);
   if(initial&&hosted)connectStatus();
   if(initial || (ttl>0 && historyItems.some(m=>Date.now()-m.time>=ttl*3600000))){
     expire();if(route()==='history')render();
   }
 }catch{if(route()==='wheel')$('connection').textContent='Сервер недоступен';}
}
function setup(){
 const list=el('ol');
 for(const step of ['Скачай ZIP и распакуй его в отдельную папку.',
   'Открой chrome://extensions и включи «Режим разработчика».',
   'Выбери «Загрузить распакованное расширение» и папку с manifest.json.',
   'Обнови страницу «Свинопоиск» и нажми «Колесо».']){
   list.append(el('li',step));
 }
 const zip=el('a','Скачать расширение для Chrome','button primary');
 zip.href='/kadr-heauc.zip';zip.download='kadr-heauc.zip';
 const manual=el('button','Перенести через TXT','plain');
 manual.onclick=exportLots;
 modal('Перенос в HeAuc',el('p','Расширение передаёт названия и годы из «Свинопоиск» в форму HeAuc после нажатия «Колесо». Для розыгрыша только из этого списка используй пустой аукцион.'),list,zip);
 if(auction.lots.length)$('modal').append(manual);
}
$('setup').onclick=setup;
$('export').onclick=exportLots;
async function editList(action,value){
 if(pending||!loaded)return;
 revision++;
 pending=true;updateButtons();
 try{
   if(hosted&&!offline){
     const input={action};
     if(action==='add')input.movie=value;
     if(action==='remove')input.id=auction.lots.find(x=>x.title===value)?.id;
     if(action==='clear')input.ids=value;
     receiveRoom(await api('club/list',input));
   }else if(hosted){
     const state=guestState();
     if(action==='clear')state.lots=[];
     if(action==='remove')state.lots=state.lots.filter(x=>x.title!==value);
     if(action==='add'&&!contains(state.lots,value)){
       if(state.lots.length>=24)throw new Error('В списке уже 24 варианта.');
       state.lots.unshift({title:full(value),movie:value});
     }
     if(!write(guestKey(),state))return;
     applyAuction(state);
   }else{
     applyAuction(await api('auction',{action,movie:action==='add'?value:undefined,title:action==='remove'?value:undefined}));
   }
   $('connection').textContent='';
   if(action==='add')animateAdd();
   notice(action==='add'?'Добавлено в список · '+profiles[profile]:action==='remove'?'Убрано из списка':'Список очищен');
 }catch(e){notice(e.message);}
 finally{pending=false;updateButtons();if(route()==='wheel')drawAuction();}
}
$('add').onclick=()=>{
 const lot=auction.lots.find(x=>contains([x],current));
 return lot?editList('remove',lot.title):editList('add',current);
};
$('clearLots').onclick=()=>{
 const ids=auction.lots.map(lot=>lot.id);
 confirmAction('Очистить список?',(hosted&&!offline?'Фильмы исчезнут из списка у всех. ':'')+'Оценки, прошлые результаты и открытые аукционы сохранятся.',()=>editList('clear',ids));
};
$('openWheel').onclick=async()=>{
 if(pending||auction.lots.length<2)return;
 if(hosted){
   // A trusted click is handled by the Chrome content script when installed.
   if(offline)return exportLots();
   return setup();
 }
 pending=true;updateButtons();drawAuction();
 $('connection').textContent='Открываем окно HeAuc и добавляем фильмы…';
 try{
   applyAuction(await api('auction',{action:'wheel'}));
   $('connection').textContent='Фильмы добавлены. Запусти розыгрыш в окне HeAuc.';
 }catch(e){$('connection').textContent=e.message;}
 finally{pending=false;updateButtons();drawAuction();}
};
document.addEventListener('kadr-ready',()=>{if(route()==='wheel')drawAuction();});
function displayProfile(){
 $('who').textContent=profiles[profile];$('avatar').textContent=profiles[profile][0];
 $('profile').setAttribute('aria-label',(hosted&&!offline?'Список · ':'Профиль · ')+profiles[profile]);
 $('listNotice').textContent='Список «'+profiles[profile]+'» виден всем. Добавлять и убирать фильмы может каждый.';
 for(const b of $('profiles').querySelectorAll('button')){
   const active=b.dataset.profile===profile;b.setAttribute('aria-pressed',active);b.textContent=profiles[b.dataset.profile];
   if(active)b.insertAdjacentHTML('beforeend',icon('check'));
   b.onclick=()=>switchProfile(b.dataset.profile);
 }
}
function switchProfile(key){
 if(pending)return;
 $('connection').textContent='';
 revision++;profile=key;write('profile',profile);menus();
 displayProfile();
 loaded=false;auction={lots:[],winners:[]};updateButtons();drawAuction();sync();
}
function render(){
 const name=route();
 $('pick').hidden=name!=='pick';$('wheel').hidden=name!=='wheel';$('library').hidden=name!=='history';
 for(const id of ['ratings','members','year'])$(id).hidden=name!==id;
 document.querySelectorAll('nav a').forEach(a=>{
   const active=a.hash==='#'+name;
   a.classList.toggle('active',active);
   if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
 });
 if(name==='history'){
   expire();drawHistory();loadWinners();journal.sync();
   $('clear').hidden=!historyItems.length;
   tiles('collection',historyItems);
 }
 if(['ratings','members','year'].includes(name)){journal.draw();journal.sync();}
 if(name==='wheel'){drawAuction();journal.sync();}
}
$('clear').onclick=()=>confirmAction('Очистить недавний подбор?','Оценки и победители HeAuc сохранятся.',()=>{historyItems=[];write('history',[]);render();});
window.addEventListener('hashchange',()=>{if(dialog.open)dialog.close();menus();render();window.scrollTo(0,0);});
const journal=createJournal();
function replaceInitial(){
 if(generation||busy||dialog.open||!excluded(current))return;
 const first=allowed()[0];
 if(first)show(first);
 else if(route()==='pick')roll();
}
expire();displayFilters();showRepeatSetting();show(allowed()[0]||catalog[0]);
journal.ready=journal.sync().then(replaceInitial);
switchProfile(profile);render();
if(!matches(current)&&route()==='pick')roll();
if(location.search){
 const result=new URLSearchParams(location.search).get('heauc');
 if(result){
   notice(result==='connected'?'HeAuc подключён':'Не удалось подключить HeAuc. Проверь адрес возврата и разрешения.');
   window.history.replaceState(null,'',location.pathname+location.hash);
 }
}
setInterval(()=>{if(!document.hidden)sync();},2500);
function checkWheelOnReturn(){
 if(document.hidden||pending||readingHistory)return;
 if(heSession.connected)loadWinners();
 else if(Date.now()-lastConnectionCheck>3000)connectStatus();
}
window.addEventListener('focus',()=>{sync();journal.sync();checkWheelOnReturn();});
document.addEventListener('visibilitychange',checkWheelOnReturn);
