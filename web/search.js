'use strict';

function movieSearch(){
 const input=el('input'),form=el('form'),submit=el('button','Найти','primary');
 const status=el('div',null,'searchStatus'),results=el('div',null,'matches');
 input.type='search';input.autocomplete='off';input.maxLength=180;
 input.placeholder='Фильм или сериал';
 input.setAttribute('aria-label','Название фильма или сериала');
 status.setAttribute('role','status');
 form.id='movieSearch';form.append(input,submit);
 const normalize=text=>canonical(text).replace(/ё/g,'е');
 const key=m=>normalize(full(m));
 const local=()=>[...winnerMovies(),...auction.lots.map(x=>x.movie),...historyItems,...journal.movies(),current,...saved,...catalog].filter(Boolean);
 let version=0,timer;
 const counter=()=>auction.lots.length+' из 24 в колесе';
 const active=()=>$('dialog').open&&$('modal').children[1]===form;

 function row(m,manual=false){
   const line=el('div',null,'match'),art=el('span',null,'matchArt'),caption=el('div',null,'matchTitle');
   const add=el('button'),rate=el('button','Оценить');
   art.innerHTML=icon('movie');
   if(m.id){
     const img=el('img');img.alt='';img.loading='lazy';
     const fallback='https://st.kp.yandex.net/images/film_big/'+m.id+'.jpg';
     img.onerror=()=>{if(img.src!==fallback)img.src=fallback;else img.remove();};
     img.src=m.image?.startsWith('https://')?m.image:fallback;art.append(img);
   }
   const title=m.id?link(m.title,kpUrl(m),'matchLink'):el('strong',m.title);
   const meta=[m.year,labels[m.kind],m.rating?'КП '+m.rating:null,manual?'Своё название':null,journal.watched(m)?'Уже смотрели':null].filter(Boolean);
   caption.append(title,el('small',meta.join(' · ')));
   function update(){
     const added=contains(auction.lots,m);
     add.textContent=added?'В колесе':'В колесо';
     add.insertAdjacentHTML('afterbegin',icon(added?'check':'plus'));
     add.disabled=added||auction.lots.length>=24;
     add.className=added?'added':'primary';
     add.setAttribute('aria-label',add.textContent+' · '+full(m));
   }
   update();
   add.onclick=async()=>{
     if(pending||!loaded){status.textContent='Дождись загрузки списка и повтори.';return;}
     add.disabled=true;
     await editList('add',m);
     update();
     status.textContent=contains(auction.lots,m)?'Добавлено · '+counter():'Не удалось добавить фильм. Проверь список.';
     if(auction.lots.length>=24)for(const button of results.querySelectorAll('.matchActions button.primary'))button.disabled=true;
   };
   rate.setAttribute('aria-label','Оценить · '+full(m));
   rate.insertAdjacentHTML('afterbegin',icon('star'));
   rate.onclick=()=>{clearTimeout(timer);journal.editor(m);};
   const actions=el('div',null,'matchActions');
   actions.append(add,rate);
   line.append(art,caption,actions);
   return line;
 }
 function draw(remote=[],message='',loading=false){
   const raw=input.value.trim().replace(/\s+/g,' '),typed=movieFromTitle(raw);
   const q=normalize(typed.title);
   const movies=new Map(),ids=new Set();
   for(const m of [...remote,...local().filter(m=>key(m).includes(q))]){
     if(!m.title||m.title.length>180||typed.year&&m.year!==typed.year||m.id&&ids.has(m.id))continue;
     if(m.id)ids.add(m.id);
     if(!movies.has(key(m))||!movies.get(key(m)).id)movies.set(key(m),m);
   }
   const sorted=[...movies.values()].sort((a,b)=>Number(normalize(b.title)===q)-Number(normalize(a.title)===q));
   const lines=sorted.slice(0,30).map(m=>row(m));
   if(!loading&&raw&&(!typed.year||validYear(typed.year))&&!sorted.some(m=>normalize(m.title)===q))lines.push(row(typed,true));
   results.replaceChildren(...lines);results.scrollTop=0;
   status.textContent=typed.year&&!validYear(typed.year)?'Укажи год с 1980 по 2027.':
     message||(!raw?'Из ваших списков и подбора':!movies.size?'Совпадений нет. Можно добавить своё название.':'Найдено · '+Math.min(movies.size,30));
   status.textContent+='  ·  '+counter();
 }
 function search(immediate){
   clearTimeout(timer);
   const request=++version;
   const {title,year}=movieFromTitle(input.value);
   if(!title||year&&!validYear(year)||offline||(!immediate&&title.length<2)){draw();return;}
   draw([],'Ищем в каталоге…',true);
   async function load(){
     if(!active()||request!==version)return;
     try{
       const data=await api('search',{query:title});
       if(active()&&request===version)draw(data.movies);
     }catch(error){
       if(active()&&request===version)draw([],error instanceof TypeError?'Нет связи с каталогом.':error.message);
     }
   }
   if(immediate)return load();
   timer=setTimeout(load,550);
 }
 input.oninput=()=>search(false);
 form.onsubmit=e=>{e.preventDefault();return search(true);};
 modal('Поиск по названию',form,status,results);
 draw();input.focus();
}
$('findFilm').onclick=$('findLot').onclick=$('addScore').onclick=movieSearch;
