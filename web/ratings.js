'use strict';
function createJournal(){
 const names=['Слава','Ваня','Глеб','Саня','Сандрик'];
 const keyFor=m=>canonical(full(m)).replace(/ё/g,'е');
 const entryId=x=>x.key+':'+x.slot;
 const records=new Map();
 let editing=null,sending=false,again=false;
 const all=()=>[...records.values()];
 function merge(items){
   let changed=false;
   for(const item of items){
     const id=entryId(item),prev=records.get(id);
     if(!prev||prev.at<item.at||(prev.at===item.at&&item.score==null&&prev.score!=null)){
       records.set(id,item);
       changed=true;
     }
   }
   return changed;
 }
 merge(read('ratings',[]));
 function votesFor(m){
   return names.map((_,slot)=>records.get(keyFor(m)+':'+slot)?.score??null);
 }
 const mean=votes=>{
   const values=votes.filter(n=>n!=null);
   return values.length?(values.reduce((a,b)=>a+b,0)/values.length).toLocaleString('ru-RU',{maximumFractionDigits:2}):'—';
 };
 function tint(node,score){
   node.style.setProperty('--hue',String(138*(score-1)/9));
   node.classList.add('scoreTint');
 }
 function refresh(){
   $('rateFilm').setAttribute('aria-pressed',votesFor(current).some(v=>v!=null));
   if(editing&&$('dialog').open&&$('scoreEditor'))editing();
   if(route()==='ratings')draw();
 }
 function persist(){
   merge(read('ratings',[]));
   write('ratings',all());refresh();
 }
 async function sync(){
   if(offline){$('scoreStatus').textContent='Оценки хранятся на устройстве.';return;}
   if(sending){again=true;return;}
   sending=true;
   try{
     const response=await api('ratings',{items:all()});
     if(merge(response.items))persist();
     $('scoreStatus').textContent='Оценки видны всем посетителям сайта. Нажми на фильм, чтобы изменить баллы.';
   }catch{
     $('scoreStatus').textContent='Оценки на устройстве. Повторяем подключение…';
   }finally{
     sending=false;
     if(again){again=false;sync();}
   }
 }
 function rate(m,slot,value){
   const key=keyFor(m);
   const prev=records.get(key+':'+slot);
   const at=Math.max(Date.now(),(prev?.at||0)+1);
   const {title,year,id,kind,art,series}=m;
   const record={key,slot,at,score:prev?.score===value?null:value};
   if(record.score!==null)record.movie={title,year,id,kind,art,series};
   records.set(entryId(record),record);
   persist();sync();
 }
 function draw(){
   const films=new Map();
   for(const x of all().sort((a,b)=>b.at-a.at)){
     if(x.score!=null&&!films.has(x.key))films.set(x.key,x.movie);
   }
   $('summary').textContent=films.size?'Оценено фильмов и сериалов · '+films.size:'Слава, Ваня, Глеб, Саня и Сандрик';
   const reviews=$('reviews');reviews.replaceChildren();
   if(!films.size)reviews.append(el('p','Пока нет оценок. Выбери просмотренный фильм или нажми звезду на его карточке.','empty'));
   for(const m of films.values()){
     const button=el('button',null,'review'),art=el('span',null,'cover'),title=el('span');
     if(m.id){
       const img=el('img');img.alt='';img.loading='lazy';
       img.src='https://st.kp.yandex.net/images/film_big/'+m.id+'.jpg';
       img.onerror=()=>art.replaceChildren(cover(m));art.append(img);
     }else art.innerHTML=icon('movie');
     title.append(el('strong',m.title),el('small',[m.year,labels[m.kind]].filter(Boolean).join(' · ')));
     const votes=votesFor(m),line=el('span',null,'votes');
     votes.forEach((v,i)=>{
       const tag=el('span',names[i]),value=el('b',v??'—');
       if(v!=null)tint(value,v);
       tag.append(value);line.append(tag);
     });
     title.append(line,el('small','Средняя · '+mean(votes)+' из 10','average'));
     button.append(art,title);button.onclick=()=>editor(m);reviews.append(button);
   }
 }
 function editor(m){
   const panel=el('div'),header=el('div','Наши оценки');
   panel.id='scoreEditor';header.append(el('small','из 10'));panel.append(header);
   const captions=[],buttons=[],average=el('strong'),help=el('p','Для половины балла наведи курсор или удерживай число. Повторный выбор снимает оценку. Баллы видны всем посетителям.');
   average.id='average';help.id='scoreHelp';
   const hideTouch=()=>panel.querySelectorAll('.touchOpen').forEach(cell=>cell.classList.remove('touchOpen'));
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
         held=false;hideTouch();
         if(e.pointerType==='touch')timer=setTimeout(()=>{held=true;cell.classList.add('touchOpen');},380);
       });
       for(const event of ['pointerup','pointercancel','pointerleave'])whole.addEventListener(event,()=>clearTimeout(timer));
       whole.addEventListener('contextmenu',e=>e.preventDefault());
       whole.addEventListener('click',e=>{if(held&&e.detail){held=false;e.stopImmediatePropagation();}},true);
     }
     panel.append(row);
   });
   editing=()=>{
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
   modal(full(m),panel,help,average);
   editing();sync();
 }
 function choose(){
   const search=el('input'),options=el('div');options.id='picker';
   search.placeholder='Найти или ввести название';search.maxLength=170;
   search.setAttribute('aria-label','Название просмотренного фильма');
   const pool=new Map();
   for(const movie of [...winnerMovies(),current,...auction.lots.map(x=>x.movie),...historyItems,...saved,...catalog]){
     if(movie&&!pool.has(keyFor(movie)))pool.set(keyFor(movie),movie);
   }
   function list(){
     const q=canonical(search.value);
     options.replaceChildren();
     for(const [key,m] of pool){
       if(!key.includes(q.replace(/ё/g,'е')))continue;
       const b=el('button',full(m));b.onclick=()=>editor(m);options.append(b);
     }
     if(q&&!pool.has(q)){
       const m=movieFromTitle(search.value.trim());
       const b=el('button','Оценить «'+full(m)+'»','primary');b.onclick=()=>editor(m);options.append(b);
     }
   }
   search.oninput=list;modal('Оценить фильм',search,options);list();search.focus();
 }
 $('addScore').onclick=choose;
 $('rateFilm').onclick=()=>editor(current);
 window.addEventListener('storage',e=>{if(e.key==='kadr.ratings'&&merge(read('ratings',[])))refresh();});
 setInterval(()=>{if(!document.hidden&&(route()==='ratings'||$('dialog').open))sync();},12000);
 return {editor,draw,sync,refresh,rate,votesFor};
}
