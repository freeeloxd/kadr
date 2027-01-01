'use strict';
const memberIds=['slava','vanya','gleb','sanya','sandrik'];
const profileLink=slot=>'#members/'+memberIds[slot];
const keyFor=m=>canonical(full(m)).replace(/ё/g,'е');
function sameTitle(a,b){
 if(a.id&&b.id&&a.id===b.id)return true;
 return (!a.year||!b.year||a.year===b.year)&&keyFor({title:a.title})===keyFor({title:b.title});
}
const yearFormatter=new Intl.DateTimeFormat('en',{timeZone:'Europe/Moscow',year:'numeric'});
const viewYear=(at=Date.now())=>Number(yearFormatter.format(at));
function averageOf(values){
 const active=values.filter(x=>x!=null);
 return active.length?active.reduce((a,b)=>a+b,0)/active.length:null;
}
const formatScore=value=>value==null?'—':value.toLocaleString('ru-RU',{maximumFractionDigits:2});
function plural(n,one,two,many){
 return n+' '+(n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?two:many);
}
const votesLabel=n=>plural(n,'оценка','оценки','оценок');
function setTone(node,slot){
 node.style.setProperty('--tone','var(--friend-'+(slot+1)+')');
}
function clubCover(m){
 const art=el('span',null,'cover');
 if(m.id){
   const img=el('img');img.alt='';img.loading='lazy';
   img.src='https://st.kp.yandex.net/images/film_big/'+m.id+'.jpg';
   img.onerror=()=>art.replaceChildren(cover(m));art.append(img);
 }else art.append(cover(m));
 return art;
}
function glyph(symbol){
 const i=el('i');i.innerHTML=icon(symbol);return i;
}
function avatarFor(slot){
 // Five variants of the pig in the site logo, drawn only with local SVG.
 const portrait=el('span',null,'clubAvatar');
 const eyes='<g fill="#282033"><ellipse cx="38" cy="52" rx="3.6" ry="5"/><ellipse cx="70" cy="52" rx="3.6" ry="5"/></g>';
 const looks=[
   eyes+'<path d="M12 60C5 1 101 1 96 60" fill="none" stroke="#262436" stroke-width="8"/><rect x="4" y="46" width="17" height="31" rx="8" fill="#292638"/><rect x="87" y="46" width="17" height="31" rx="8" fill="#292638"/><path d="M9 55v10m90-10v10" stroke="currentColor" stroke-width="4"/>',
   eyes+'<g stroke="#272338" stroke-width="4" fill="none"><circle cx="36" cy="52" r="13"/><circle cx="72" cy="52" r="13"/><path d="M49 51q5-4 10 0M16 46l7 3m62 0 7-3"/></g><path d="m29 48 3-3m33 3 3-3" stroke="white" stroke-width="3"/>',
   '<path d="M17 42h74l-3 20H61l-7-8-7 8H20Z" fill="#fff"/><path d="M22 46h24v12H23Z" fill="#ed526b"/><path d="M62 46h24l-1 12H62Z" fill="#36a6dc"/><path d="m28 53 4-4m36 4 4-4" stroke="#fff9" stroke-width="3"/>',
   eyes+'<path d="M19 38Q21 7 52 8Q79 7 86 31Z" fill="#234439"/><path d="M55 13q-13 9-12 21" stroke="#528364" stroke-width="4" fill="none"/><path d="M38 39c15-12 42-16 61-9q6 4-1 7c-18 2-36 6-60 2" fill="#37674f"/><circle cx="52" cy="8" r="4" fill="#3c7855"/>',
   '<path d="M16 41q15-4 34 1h8q19-5 34-1v6l-4 2Q86 65 74 64q-11 0-15-13H49q-4 13-15 13Q22 65 20 49l-4-2Z" fill="#292032"/><path d="m27 52 6-6m1 9 8-8m25 5 6-6m1 9 8-8" stroke="#fff" stroke-width="3"/>'
 ];
 portrait.innerHTML='<svg viewBox="0 0 108 102" aria-hidden="true" stroke-linecap="round">'+
 '<path d="M15 49Q0 3 19 14l22 10h26l22-10q19-11 4 35" fill="currentColor"/>'+
 '<path d="M20 39 15 21l18 9m55 9 5-18-18 9" fill="#222135" opacity=".38"/>'+
 '<path d="M54 21c-28 0-41 19-41 40 0 23 23 32 41 32s41-9 41-32c0-21-13-40-41-40" fill="currentColor"/>'+
 '<ellipse cx="54" cy="72" rx="19" ry="13" fill="#34223e" opacity=".2"/><path d="M48 69v5m12-5v5" stroke="#38273c" stroke-width="5"/>'+
 looks[slot]+'</svg>';
 return portrait;
}
function metric(label,value){
 const box=el('div',null,'metric');box.append(el('b',value),el('small',label));return box;
}
function memberStats(films,slot){
 const rated=films.filter(f=>f.votes[slot]!=null);
 const notes=films.flatMap(f=>f.comments.filter(c=>c.slot===slot)).sort((a,b)=>b.at-a.at);
 const scores=rated.map(f=>f.votes[slot]);
 return {slot,rated,notes,scores,mean:averageOf(scores)};
}
function filmList(films,editor,slot){
 const box=el('div',null,'clubList');
 const score=f=>slot==null?f.score:f.votes[slot];
 const sorted=[...films].sort((a,b)=>(score(b)||0)-(score(a)||0)||b.at-a.at);
 sorted.forEach((f,i)=>{
   const m=f.movie,button=el('button',null,'filmLine');
   const title=el('span'),value=el('b',formatScore(score(f)));
   const extra=slot==null?votesLabel(f.votes.filter(v=>v!=null).length):'У всех · '+formatScore(f.score);
   title.append(el('strong',m.title),el('small',[m.year,labels[m.kind],extra].filter(Boolean).join(' · ')));
   button.append(el('small',String(i+1).padStart(2,'0')),clubCover(m),title,value);
   button.onclick=()=>editor(m);box.append(button);
 });
 return box;
}
function recentNotes(notes,editor){
 const thread=el('div',null,'clubList');
 for(const note of notes){
   const b=el('button',null,'commentLine'),title=el('span');
   const date=new Date(note.at).toLocaleDateString('ru-RU',{dateStyle:'medium'});
   title.append(el('small',full(note.movie)+' · '+date),el('span',note.text));
   b.append(glyph('chat'),title);b.onclick=()=>editor(note.movie);thread.append(b);
 }
 return thread;
}
function drawMembers(films,names,editor){
 const page=$('members'),slot=memberIds.indexOf(location.hash.split('/')[1]);
 page.replaceChildren();
 if(slot<0){
   const heading=el('h2','Участники ');heading.append(el('span',names.length,'counter'));
   const grid=el('div',null,'cast');
   names.forEach((name,i)=>{
     const {rated,mean,notes}=memberStats(films,i);
     const card=el('a',null,'memberCard');card.href=profileLink(i);setTone(card,i);
     const title=el('span',null,'memberTitle');
     title.append(el('strong',name),el('small',votesLabel(rated.length)+' · '+plural(notes.length,'отзыв','отзыва','отзывов')));
     const score=el('span',null,'cardMean');
     score.append(glyph('star'),formatScore(mean));score.title='Средняя оценка';
     card.append(avatarFor(i),title,score,glyph('right'));
     grid.append(card);
   });
   const recap=el('a',null,'toYear');recap.href='#year';recap.append(glyph('trophy'),el('strong','Киноитоги года'),glyph('right'));
   page.append(heading,grid,recap);return;
 }
 const person=memberStats(films,slot),tools=el('div',null,'profileTools'),back=el('a');
 back.href='#members';back.append(glyph('left'),'Все участники');tools.append(back);
 for(const offset of [-1,1]){
   const next=el('a',null,'round button'),index=(slot+names.length+offset)%names.length;
   next.href=profileLink(index);next.setAttribute('aria-label','Профиль · '+names[index]);
   next.append(glyph(offset===1?'right':'left'));tools.append(next);
 }
 const hero=el('div',null,'memberHero'),copy=el('div',null,'bio'),metrics=el('div',null,'metrics');
 setTone(page,slot);
 metrics.append(metric('Оценок',person.rated.length),metric('Средняя',formatScore(person.mean)),metric('Десяток',person.scores.filter(v=>v===10).length));
 copy.append(el('h2',names[slot]),metrics);
 hero.append(avatarFor(slot),copy);
 if(person.rated.length){
   const dist=el('div',null,'scoreBars');
   const counts=Array.from({length:10},(_,i)=>person.scores.filter(x=>Math.floor(x)===i+1).length);
   dist.setAttribute('aria-label','Распределение оценок по целой части');
   counts.forEach((count,i)=>{
     const bar=el('span'),track=el('i'),label=i===9?'10':(i+1)+'–'+(i+1)+',5';
     bar.title=label+' · '+votesLabel(count);
     track.style.height=Math.max(3,62*count/Math.max(...counts))+'px';
     track.style.opacity=count?'1':'.2';
     bar.append(track,el('small',i+1));dist.append(bar);
   });
   hero.append(dist);
 }
 page.append(tools,hero);
 const columns=el('div',null,'clubColumns'),ratings=el('div');
 ratings.append(el('h3','Личные оценки'));
 if(person.rated.length)ratings.append(filmList(person.rated,editor,slot));
 else ratings.append(el('p','Здесь появятся фильмы после первой оценки.','clubHint'));
 columns.append(ratings);
 if(person.notes.length){
   const notes=el('div');notes.append(el('h3','Комментарии'),recentNotes(person.notes,editor));columns.append(notes);
 }
 page.append(columns);
}

function annual(films,year,names){
 const watched=films.filter(f=>f.year===year);
 const ranked=watched.filter(f=>f.score!=null).sort((a,b)=>b.score-a.score);
 const voters=names.map((_,slot)=>memberStats(watched,slot)).filter(p=>p.rated.length).sort((a,b)=>a.mean-b.mean);
 const scores=voters.flatMap(p=>p.scores);
 let divisive,spread=0;
 for(const f of ranked){
   const votes=f.votes.filter(v=>v!=null);
   const range=Math.max(...votes)-Math.min(...votes);
   if(range>spread){spread=range;divisive=f;}
 }
 return {watched,ranked,voters,scores,divisive,spread};
}
function drawYear(films,names,editor){
 const page=$('year'),head=el('div',null,'sectionHead'),picker=el('select');
 const currentYear=viewYear();
 const years=[...new Set([currentYear,currentYear-1,...films.map(f=>f.year).filter(Boolean)])].sort((a,b)=>b-a);
 const requested=Number(location.hash.split('/')[1]);
 const year=years.includes(requested)?requested:years.find(y=>films.some(f=>f.year===y))||currentYear;
 picker.setAttribute('aria-label','Выбрать год');
 for(const n of years){const o=el('option',n);o.value=String(n);picker.append(o);}
 picker.value=String(year);
 picker.onchange=()=>location.hash='year/'+picker.value;
 head.append(el('h2','Киноитоги года'),picker);page.replaceChildren(head);
 const {watched,ranked,voters,scores,divisive,spread}=annual(films,year,names);
 if(!watched.length){
   const button=el('button','Найти и оценить','chip');button.onclick=()=>movieSearch();
   page.append(emptyState('trophy','Пока нет просмотров за '+year+' год','Оцени фильм или укажи год просмотра в его карточке.',button));
   return;
 }
 const metrics=el('div',null,'metrics');
 metrics.append(metric('Просмотрено',watched.length),metric('Оценок',scores.length),metric('Средняя',formatScore(averageOf(scores))),metric('Участников',voters.length));
 if(ranked.length){
   const best=ranked[0],m=best.movie;
   const winner=el('button',null,'bestFilm'),copy=el('span'),badge=el('span',null,'award');
   badge.append(glyph('trophy'),(ranked[1]?.score===best.score?'Делит первое место':'Выбор года')+' · '+year);
   const score=el('span',null,'awardScore');score.append(glyph('star'),formatScore(best.score),el('small','из 10'));
   copy.append(badge,el('strong',m.title),el('small',[m.year,labels[m.kind]].filter(Boolean).join(' · ')),score);
   winner.append(copy,clubCover(m));winner.onclick=()=>editor(m);page.append(winner);
 }
 page.append(metrics);
 const awards=el('div',null,'awards');
 function award(label,title,detail,action){
   const card=el('button');card.onclick=action;
   card.append(el('small',label),el('strong',title),el('span',detail));awards.append(card);
 }
 if(divisive)award('Больше всего споров',divisive.movie.title,'Разброс оценок · '+formatScore(spread),()=>editor(divisive.movie));
 if(voters.length>1&&voters[0].mean<voters[1].mean){
   const person=voters[0];
   award('Самый строгий критик',names[person.slot],'Средняя · '+formatScore(person.mean),()=>location.hash='members/'+memberIds[person.slot]);
 }
 const low=ranked.at(-1);
 if(low&&low.score<ranked[0].score)award('Самая низкая оценка',low.movie.title,formatScore(low.score)+' из 10',()=>editor(low.movie));
 if(awards.children.length)page.append(awards);
 page.append(el('h3','Рейтинг за '+year+' год'),filmList(watched,editor),
   el('p','Год берём из карточки фильма или по первой оценке. Средняя за год учитывает все выставленные баллы.','clubHint'));
}
