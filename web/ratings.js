'use strict';
function createJournal(){
 const names=['Слава','Ваня','Глеб','Саня','Сандрик'];
 names.forEach((name,slot)=>{
   const a=el('a',name);a.href=profileLink(slot);$('friends').append(a);
 });
 const entryId=x=>x.key+':'+x.slot;
 const records=new Map(),views=new Map(),comments=new Map();
 const collections=[
   {field:'items',storage:'ratings',map:records,id:entryId},
   {field:'views',storage:'views',map:views,id:x=>x.key},
   {field:'comments',storage:'comments',map:comments,id:x=>x.id}
 ];
 let editing=null,sending=false,again=false,version,dirty=true,cache=null;
 const movieData=({title,year,id,kind,art,series})=>({title,year,id,kind,art,series});
 function merge(collection,items,authoritative=false){
   const {map,id}=collection;
   let changed=false;
   for(const item of items){
     const key=id(item),prev=map.get(key);
     if(!prev||authoritative&&prev.at===item.at&&JSON.stringify(item)!==JSON.stringify(prev)||
       (map===comments?item.proof&&!prev.proof:
       prev.at<item.at||prev.at===item.at&&(item.score===null&&prev.score!=null||item.year===null&&prev.year!=null))){
       map.set(key,item);changed=true;
     }
   }
   if(changed)cache=null;
   return changed;
 }
 function loadCopies(){
   let changed=false;
   for(const c of collections)if(merge(c,read(c.storage,[])))changed=true;
   return changed;
 }
 loadCopies();
 function votesFor(m){
   return names.map((_,slot)=>records.get(keyFor(m)+':'+slot)?.score??null);
 }
 const mean=votes=>formatScore(averageOf(votes));
 function tint(node,score){
   node.style.setProperty('--hue',String(138*(score-1)/9));
   node.classList.add('scoreTint');
 }
 function films(){
   if(cache)return cache;
   const byKey=new Map();
   function group(x){
     let f=byKey.get(x.key);
     if(!f){
       f={key:x.key,movie:x.movie,at:0,first:Infinity,votes:votesFor(x.movie),comments:[]};
       byKey.set(x.key,f);
     }
     if(!f.movie.id&&x.movie.id)f.movie=x.movie;
     f.at=Math.max(f.at,x.at);
     return f;
   }
   for(const x of records.values()){
     if(x.score==null)continue;
     const f=group(x);
     f.first=Math.min(f.first,x.since||x.at);
   }
   for(const x of views.values())if(x.year)group(x).manual=x.year;
   for(const x of comments.values())if(!x.proof)group(x).comments.push(x);
   for(const f of byKey.values()){
     f.year=f.manual||(f.first<Infinity?viewYear(f.first):null);
     f.score=averageOf(f.votes);
     f.comments.sort((a,b)=>b.at-a.at);
   }
   cache=[...byKey.values()].sort((a,b)=>b.at-a.at);
   return cache;
 }
 const watched=m=>films().some(f=>f.year&&sameTitle(f.movie,m));
 function refresh(){
   $('rateFilm').setAttribute('aria-pressed',votesFor(current).some(v=>v!=null));
   if(editing&&$('dialog').open&&$('scoreEditor'))editing();
   if(['ratings','members','year'].includes(route()))draw();
 }
 function persist(){
   loadCopies();cache=null;
   for(const c of collections)write(c.storage,[...c.map.values()]);
   refresh();
 }
 function status(msg){
   $('scoreStatus').textContent=msg;
   const syncLabel=$('journalStatus');
   if(syncLabel)syncLabel.textContent=msg;
 }
 async function sync(){
   if(offline){status('Данные хранятся на устройстве.');return;}
   if(sending){again=true;return;}
   sending=true;
   try{
     if(version&&!dirty){
       const check=await api('ratings',{version});
       if(check.version===version)return;
     }
     const payload={...roomPayload(),...Object.fromEntries(collections.map(c=>[c.field,[...c.map.values()]]))};
     dirty=false;
     const response=await api('ratings',payload);
     version=response.version;
     if(response.room){
       if(payload.legacy)write('listsImported',true);
       receiveRoom(response);
       subscribe();
     }
     let changed=false;
     for(const c of collections)if(merge(c,response[c.field]||[],!dirty))changed=true;
     if(changed)persist();
     status('Оценки и комментарии видны всем посетителям сайта.');
   }catch(error){
     dirty=true;
     status(error.status===400||error.status===413?'Не удалось сохранить журнал на сервере. Проверь размер данных.':'Данные на устройстве. Повторяем подключение…');
   }finally{
     sending=false;
     if(again){again=false;sync();}
   }
 }
 function update(){
   dirty=true;persist();return sync();
 }
 function rate(m,slot,value){
   const key=keyFor(m);
   const prev=records.get(key+':'+slot);
   const at=Math.max(Date.now(),(prev?.at||0)+1);
   const record={key,slot,at,score:prev?.score===value?null:value};
   if(record.score!==null){
     record.movie=movieData(m);
     record.since=prev?.score!=null?prev.since||prev.at:at;
   }
   records.set(entryId(record),record);
   return update();
 }
 function markYear(m,year){
   const key=keyFor(m),at=Math.max(Date.now(),(views.get(key)?.at||0)+1);
   views.set(key,year?{key,year,at,movie:movieData(m)}:{key,at,year:null});
   return update();
 }
 async function post(m,slot,raw){
   const text=raw.trim();
   if(!text||text.length>500||!Number.isInteger(slot)||!names[slot])return false;
   const proof=crypto.randomUUID();
   const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof));
   const id=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
   if(!write('own.'+id,proof))return false;
   comments.set(id,{key:keyFor(m),movie:movieData(m),slot,text,id,at:Date.now()});
   write('commentAuthor',slot);
   update();return true;
 }
 function removeNote(id){
   const proof=read('own.'+id,null);
   if(!proof||!comments.has(id))return;
   comments.set(id,{id,proof});update();
 }
 function draw(){
   const list=films();
   if(route()==='members')return drawMembers(list,names,editor);
   if(route()==='year')return drawYear(list,names,editor);
   $('summary').textContent=String(list.length);
   const reviews=$('reviews');reviews.replaceChildren();
   if(!list.length){
     const latest=winnerMovies()[0]||historyItems[0]||current;
     const rate=el('button','Оценить «'+latest.title+'»','chip');
     rate.onclick=()=>editor(latest);
     reviews.append(emptyState('star','Пока нет оценок','Найди просмотренный фильм по названию или нажми звезду на его карточке.',rate));
   }
   for(const f of list){
     const {movie:m,votes,year}=f;
     const button=el('button',null,'review'),art=clubCover(m),title=el('span');
     title.append(el('strong',m.title),el('small',[m.year,labels[m.kind]].filter(Boolean).join(' · ')));
     const line=el('span',null,'votes');
     votes.forEach((v,i)=>{
       const tag=el('span',names[i]),value=el('b',v??'—');
       if(v!=null)tint(value,v);
       tag.append(value);line.append(tag);
     });
     const average=el('small',null,'average');
     average.innerHTML=icon('star');average.append(f.score!=null?mean(votes)+' из 10':year?'Просмотрено':'Без оценок');
     const row=el('span',null,'reviewFoot'),count=el('small');
     count.innerHTML=icon('chat');count.append(f.comments.length||'Обсудить');
     row.append(average,count);
     title.append(line,row);
     button.append(art,title);button.onclick=()=>editor(m);reviews.append(button);
   }
 }

 function discussion(m){
   const box=el('div',null,'discussion'),heading=el('h3'),list=el('div',null,'thread');
   const form=el('form'),author=el('select'),input=el('textarea'),send=el('button','Отправить','primary');
   const hint=el('small'),controls=el('div',null,'noteControls');
   author.setAttribute('aria-label','Автор комментария');author.required=true;
   const blank=el('option','Кто пишет?');blank.value='';author.append(blank);
   names.forEach((name,slot)=>{const option=el('option',name);option.value=String(slot);author.append(option);});
   author.value=String(read('commentAuthor',''));
   input.setAttribute('aria-label','Комментарий');input.placeholder='Что запомнилось?';input.rows=2;
   input.maxLength=500;input.required=true;
   hint.setAttribute('role','status');
   function state(){
     hint.textContent=input.value.length+' / 500';
     send.disabled=!input.value.trim()||author.value==='';
   }
   input.oninput=author.onchange=state;state();
   form.onsubmit=async e=>{
     e.preventDefault();if(send.disabled)return;
     send.disabled=author.disabled=input.disabled=true;
     try{
       if(!await post(m,Number(author.value),input.value))throw Error();
       input.value='';state();
     }catch{
       hint.textContent='Не удалось сохранить комментарий.';send.disabled=false;
     }finally{author.disabled=input.disabled=false;}
   };
   controls.append(author,hint,send);form.append(input,controls);
   box.append(heading,form,list);
   let last;
   function render(notes){
     const key=notes.map(n=>n.id).join();
     if(key===last)return;
     last=key;
     heading.textContent='Комментарии'+(notes.length?' · '+notes.length:'');
     list.replaceChildren();
     for(const note of notes){
       const row=el('div',null,'note'),head=el('div'),by=el('a',names[note.slot]);
       by.href=profileLink(note.slot);setTone(row,note.slot);
       head.append(by,el('small',new Date(note.at).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})));
       if(read('own.'+note.id,null)){
         const remove=el('button',null,'round');remove.innerHTML=icon('trash');
         remove.setAttribute('aria-label','Удалить свой комментарий');
         remove.onclick=()=>{
           const yes=el('button','Удалить','chip'),no=el('button','Отмена','chip');
           yes.onclick=()=>removeNote(note.id);no.onclick=()=>actions.replaceChildren(remove);
           actions.replaceChildren(yes,no);
         };
         const actions=el('span',null,'noteTools');actions.append(remove);head.append(actions);
       }
       row.append(head,el('p',note.text));list.append(row);
     }
   }
   return {box,render};
 }
 function hideTouch(){
   $('dialog').querySelectorAll('.touchOpen').forEach(cell=>cell.classList.remove('touchOpen'));
 }
 $('dialog').addEventListener('pointerdown',e=>{
   if(!e.target.closest('.halfScore'))hideTouch();
 });
 function editor(m){
   const panel=el('div'),header=el('div','Наши оценки');
   const jump=el('button',null,'discussionJump');jump.append(glyph('chat'),'Комментарии',glyph('down'));
   panel.id='scoreEditor';header.append(jump);panel.append(header);
   const captions=[],buttons=[],average=el('strong'),help=el('p','Для половины балла наведи курсор или удерживай число. Повторный выбор снимает оценку.');
   average.id='average';help.id='scoreHelp';
   names.forEach((name,slot)=>{
     const row=el('div'),caption=el('span',name);
     captions.push(caption);row.append(caption);
     for(let score=1;score<=10;score++){
       const cell=el('span',null,'scoreCell');
       row.append(cell);
       function option(value){
         const button=el('button',value);
         button.setAttribute('aria-label',name+' · '+value+' из 10');
         tint(button,value);
         button.onclick=()=>{hideTouch();rate(m,slot,value);};
         buttons.push({button,slot,value});cell.append(button);return button;
       }
       const whole=option(score);
       if(score===10)continue;
       option(score+.5).classList.add('halfScore');
       let timer,held=false;
       whole.addEventListener('pointerdown',e=>{
         held=false;
         if(e.pointerType==='touch')timer=setTimeout(()=>{held=true;cell.classList.add('touchOpen');},380);
       });
       for(const event of ['pointerup','pointercancel','pointerleave'])whole.addEventListener(event,()=>clearTimeout(timer));
       whole.addEventListener('contextmenu',e=>e.preventDefault());
       whole.addEventListener('click',e=>{if(held&&e.detail){held=false;e.stopImmediatePropagation();}},true);
     }
     panel.append(row);
   });
   const thread=discussion(m);
   jump.onclick=()=>{
     thread.box.scrollIntoView({block:'start',behavior:motionAllowed()?'smooth':'instant'});
     thread.box.querySelector('textarea').focus({preventScroll:true});
   };
   const tools=el('div',null,'watchTools'),year=el('select'),label=el('label','Год просмотра');
   year.id='watchedYear';label.htmlFor=year.id;
   const auto=el('option','Не отмечен');auto.value='';year.append(auto);
   for(let y=viewYear();y>=1980;y--){
     const option=el('option',String(y));option.value=String(y);year.append(option);
   }
   year.onchange=()=>markYear(m,Number(year.value)||null);
   tools.append(label,year);
   const syncLabel=el('small',$('scoreStatus').textContent||'Оценки и комментарии видны всем посетителям сайта.');
   syncLabel.id='journalStatus';syncLabel.setAttribute('role','status');
   editing=()=>{
     const f=films().find(x=>x.key===keyFor(m));
     auto.textContent=f?.score!=null?'Авто · '+viewYear(f.first):'Не отмечен';
     year.value=f?.manual?String(f.manual):'';
     thread.render(f?.comments||[]);
     const votes=votesFor(m);
     captions.forEach((node,i)=>{
       node.textContent=names[i];
       if(votes[i]!=null){const value=el('b',votes[i]);tint(value,votes[i]);node.append(value);}
     });
     for(const {button,slot,value} of buttons){
       const half=Number.isInteger(value)&&votes[slot]===value+.5;
       button.setAttribute('aria-pressed',votes[slot]===value);
       button.classList.toggle('hasHalf',half);tint(button,half?value+.5:value);
     }
     average.textContent='Средняя оценка · '+mean(votes);
   };
   thread.box.append(syncLabel);
   modal(full(m),panel,help,average,tools,thread.box);
   editing();sync();
 }
 $('rateFilm').onclick=()=>editor(current);

 window.addEventListener('storage',e=>{
   if(collections.some(c=>e.key==='kadr.'+c.storage)&&loadCopies()){dirty=true;refresh();}
 });
 let stream;
 function subscribe(){
   if(stream||document.hidden||typeof EventSource!=='function')return;
   stream=new EventSource('/api/club/events');
   stream.onmessage=event=>{if(event.data!==version&&!document.hidden)sync();};
 }
 function disconnect(){stream?.close();stream=null;}
 document.addEventListener('visibilitychange',()=>{
   if(document.hidden)disconnect();
   else if(!offline){if(clubCopy)subscribe();sync();}
 });
 window.addEventListener('pagehide',disconnect);
 window.addEventListener('pageshow',event=>{if(event.persisted&&!offline){if(clubCopy)subscribe();sync();}});
 window.addEventListener('online',()=>sync());
 setInterval(()=>{if(!document.hidden&&!offline)sync();},15000);
 return {editor,draw,sync,refresh,rate,votesFor,watched,films,markYear,post,removeNote,movies:()=>films().map(f=>f.movie)};
}
