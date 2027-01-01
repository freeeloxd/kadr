const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=file=>fs.readFileSync(path.join(__dirname,'../web',file),'utf8');

function startUi(memory=new Map(),protocol='file:'){
  const nodes={};
  class Element {
    constructor(tag){this.tagName=tag;this.children=[];this.style={setProperty(){}};this.dataset={};this.classList={add(){},toggle(){}};this.value='';}
    append(...items){this.children.push(...items);}
    replaceChildren(...items){this.children=items;}
    setAttribute(name,value){this[name]=String(value);}
    insertAdjacentHTML(){}
    addEventListener(){}
    focus(){}
    querySelector(){return this.span??=new Element('span');}
    querySelectorAll(tag){return this.children.filter(n=>n.tagName===tag);}
    setCustomValidity(value){this.err=value;}
    reportValidity(){}
    showModal(){this.open=true;}
    close(){this.open=false;}
  }
  for(const [,tag,id] of source('index.html').matchAll(/<(\w+) [^>]*?id="([^"]+)"/g))nodes[id]=new Element(tag);
  for(const key of ['personal','friend']){
    const b=new Element('button');b.dataset.profile=key;nodes.profiles.append(b);
  }
  const events={};
  const listen=(name,action)=>{
    const previous=events[name];
    events[name]=event=>{previous?.(event);action(event);};
  };
  const context=vm.createContext({
    document:{documentElement:{dataset:{}},getElementById:id=>nodes[id],createElement:tag=>new Element(tag),querySelectorAll:()=>[],addEventListener:listen},
    window:{addEventListener:listen,scrollTo(){}},location:{protocol,hash:''},innerWidth:1280,
    setTimeout(){},clearTimeout(){},setInterval(){},URL,Blob,
    localStorage:{getItem:key=>memory.get(key)||null,setItem:(key,v)=>memory.set(key,v)}
  });
  const run=script=>vm.runInContext(script,context);
  run(source('theme.js'));
  run(source('catalog.js'));run(source('ratings.js'));run(source('app.js'));run(source('search.js'));
  events.DOMContentLoaded();
  return {nodes,run,memory,events};
}

test('Окна закрываются по фону, но не по отступам, содержимому или при выделении текста',()=>{
 const {nodes:n}=startUi();
 const d=n.dialog;
 assert.match(source('index.html'),/<dialog [^>]*closedby="any"/);
 // The simulated browser lacks native light dismissal, so exercise the fallback.
 d.getBoundingClientRect=()=>({left:30,top:40,right:330,bottom:540});
 const event=(clientX,clientY,target=d)=>({button:0,target,clientX,clientY});
 const outside=event(15,100),padding=event(34,50),content=event(90,60,n.modal);
 for(const [button,backdrop] of [[n.findFilm,outside],[n.rateFilm,event(50,20)],[n.about,event(365,80)],[n.setup,event(50,600)]]){
   button.onclick();
   for(const [down,up] of [[content,content],[padding,padding],[content,backdrop],[backdrop,padding]]){
     d.onpointerdown(down);d.onclick(up);
     assert.equal(d.open,true);
   }
   d.onpointerdown(backdrop);d.onpointercancel();d.onclick(backdrop);
   assert.equal(d.open,true);
   d.onpointerdown(backdrop);d.onclick(backdrop);
   assert.equal(d.open,false);
 }
});
test('Нажатие за пределами подтверждения не очищает список',async()=>{
 const {nodes:n,run}=startUi();
 await n.add.onclick();
 n.clearLots.onclick();
 n.dialog.getBoundingClientRect=()=>({left:40,top:60,right:260,bottom:340});
 const outside={button:0,target:n.dialog,clientX:10,clientY:120};
 n.dialog.onpointerdown(outside);n.dialog.onclick(outside);
 assert.equal(n.dialog.open,false);
 assert.equal(run('guestState().lots.length'),1);
});
test('Меню профиля и годов закрываются снаружи без применения фильтра',()=>{
 const {nodes:n,events,run}=startUi();
 const inside={target:{closest:()=>n.yearForm}},outside={target:{closest:()=>null}};
 n.yearForm.hidden=n.profiles.hidden=true;
 n.yearBtn.onclick();n.from.value='2014';
 events.pointerdown(inside);events.click(inside);
 assert.equal(n.yearForm.hidden,false);
 events.pointerdown(outside);
 assert.equal(n.yearForm.hidden,true);
 assert.equal(n.yearBtn['aria-expanded'],'false');
 assert.equal(run('filters.from'),null);
 n.profile.onclick();assert.equal(n.profiles.hidden,false);
 events.click(outside);assert.equal(n.profiles.hidden,true);
 assert.equal(n.profile['aria-expanded'],'false');
});

test('Старт, выбор нескольких категорий, диапазон и повторный подбор без сети',async()=>{
 const {nodes:n,run}=startUi();
 assert.equal(n.title.textContent,'Бегущий по лезвию 2049');
 assert.equal(n.recommend,undefined);
 n.kinds.children[3].onclick();
 assert.equal(run('current.kind'),'anime');
 n.kinds.children[2].onclick();
 assert.equal(run('filters.selected.length'),2);
 n.from.value='2018';n.to.value='2001';n.yearForm.onsubmit({preventDefault(){}});
 assert.ok(n.to.err);
 n.from.value='2001';n.to.value='2008';n.yearForm.oninput();n.yearForm.onsubmit({preventDefault(){}});
 const first=run('current.id');
 await n.roll.onclick();
 assert.notEqual(run('current.id'),first);
 assert.equal(run('matches(current)'),true);
 assert.equal(n.roll.disabled,false);
 assert.equal(n.status.hidden,false);
});
test('Оценки пяти друзей независимы, повторный выбор убирает один балл, история живёт отдельно',()=>{
 const {nodes:n,run,memory}=startUi();
 n.rateFilm.onclick();
 const rows=n.modal.children[1].children;
 assert.equal(rows.length,6);
 rows[1].children[7].children[1].onclick();
 rows[2].children[10].children[0].onclick();
 assert.deepEqual(JSON.parse(run('JSON.stringify(journal.votesFor(current))')),[7.5,10,null,null,null]);
 rows[1].children[7].children[1].onclick();
 assert.deepEqual(JSON.parse(run('JSON.stringify(journal.votesFor(current))')),[null,10,null,null,null]);
 run('select(catalog[1])');
 assert.equal(run('historyItems.length'),1);
 run('historyItems[0].time=0;expire()');assert.equal(run('historyItems.length'),0);
 assert.equal(JSON.parse(memory.get('kadr.ratings')).length,2);
 n.profiles.children[1].onclick();
 assert.equal(JSON.parse(memory.get('kadr.profile')),'friend');
 assert.equal(n.who.textContent,'Слава');
});
test('Диапазон лет с 1980 по 2027 включительно',()=>{
 const {nodes:n,run}=startUi();
 for(const [a,b] of [[1979,2027],[1980,2028],[0,2000],[1980.5,2020],[1980,2027]]){
   n.from.value=String(a);n.to.value=String(b);n.yearForm.oninput();n.yearForm.onsubmit({preventDefault(){}});
   assert.equal(Boolean(n.to.err),a!==1980||b!==2027);
 }
 assert.equal(run('filters.from'),1980);assert.equal(run('filters.to'),2027);
});
test('Отображение нового победителя после синхронизации',()=>{
 const {nodes:n,run}=startUi();
 run('applyAuction({lots:[],winners:[]}); applyAuction({lots:[],winners:[{id:"1", title:"Пример (2001)"}]})');
 assert.equal(n.dialog.open,true);
 assert.match(n.modal.children[0].textContent,/Пример/);
});
test('Смена года во время запроса отбрасывает запоздалый результат',async()=>{
 const {run}=startUi();
 await run(`(async()=>{
   let respond;
   askMovie=()=>new Promise(resolve=>{respond=resolve;});
   const first=roll();
   filters.from=1992;filters.to=1992;
   changeFilters();
   askMovie=async()=>({...catalog[0],title:'Ответ 1992',year:1992,id:123});
   respond(catalog[3]);
   await first;
 })()`);
 assert.equal(run('current.title'),'Ответ 1992');
 assert.equal(run('historyItems.length'),1);
});
test('В облачном режиме списки изолированы по профилям в браузере',async()=>{
 const {run}=startUi();
 await run("editList('add',current)");
 assert.equal(run('guestState().lots.length'),1);
 run("switchProfile('friend')");
 assert.equal(run('guestState().lots.length'),0);
 run("switchProfile('personal')");
 assert.equal(run('guestState().lots.length'),1);
});
test('Random показывает один постер и ссылку на Кинопоиск, добавление добровольное',async()=>{
 const {run,nodes:n}=startUi();
 run("askMovie=async()=>({...catalog[3],image:'https://example.org/poster.jpg'})");
 await n.roll.onclick();
 assert.equal(n.roll.querySelector('span').textContent,'Random');
 assert.equal(n.poster.children.at(-1).src,'https://example.org/poster.jpg');
 assert.equal(n.kinopoisk.href,'https://www.kinopoisk.ru/series/404900/');
 assert.equal(run('auction.lots.length'),0);
 await n.add.onclick();
 assert.equal(n.add['aria-pressed'],'true');
 assert.equal(run('auction.lots.length'),1);
 await n.add.onclick();
 assert.equal(run('auction.lots.length'),0);
});
test('Второй экран содержит только выбранный список и переход в HeAuc',async()=>{
 const {run,nodes:n}=startUi();
 assert.doesNotMatch(source('index.html'),/Крутить|sectors|Рандомайзер/);
 assert.equal(n.openWheel.disabled,true);
 await n.add.onclick();
 run('select(catalog[1])');
 await n.add.onclick();
 run("location.hash='#wheel';render()");
 assert.equal(n.lots.children.length,2);
 assert.equal(n.lotsTitle.textContent,'2 / 24');
 assert.equal(n.openWheel.disabled,false);
 assert.equal(n.lots.children[0].children[0].dataset.title,'Интерстеллар (2014)');
 await n.lots.children[0].children[1].onclick();
 assert.equal(n.openWheel.disabled,true);
 assert.equal(n.lotsTitle.textContent,'1 / 24');
 assert.equal(run('guestState().lots.length'),1);
});
test('Быстрые клавиши подбора не мешают вводу и открытым диалогам',()=>{
 const {nodes:n,events,run}=startUi();
 const clicks=[];
 for(const id of ['roll','add','findFilm'])n[id].click=()=>clicks.push(id);
 const press=(code,target=null)=>events.keydown({code,target:{closest:()=>target},preventDefault(){}});
 press('Space');press('KeyA');press('Slash');
 press('KeyA',n.from);press('Slash',n.to);
 n.dialog.open=true;press('Space');press('KeyA');press('Slash');
 n.dialog.open=false;
 run("location.hash='#history';render()");
 press('Space');press('KeyA');
 assert.deepEqual(clicks,['roll','add','findFilm']);
});
test('Из пустого журнала можно оценить последний фильм и увидеть его в журнале',()=>{
 const {nodes:n,run}=startUi();
 run("select(catalog[1]);location.hash='#ratings';render()");
 assert.equal(n.summary.textContent,'0');
 n.reviews.children[0].children.at(-1).onclick();
 assert.equal(n.modal.children[0].textContent,'Интерстеллар (2014)');
 n.modal.children[1].children[1].children[8].children[0].onclick();
 assert.equal(n.summary.textContent,'1');
 assert.equal(n.reviews.children[0].className,'review');
});
test('Выгрузка HeAuc добавляет вес 1 даже к названиям с числами',async()=>{
 const {run,nodes:n}=startUi();
 await run("editList('add',{id:20,title:'Такси 2'})");
 await n.export.onclick();
 assert.equal(n.modal.children[2].value,'Такси 2 1');
 assert.equal(n.modal.children[3].download,'kadr.txt');n.dialog.onclose();
});

test('История показывает победителя, а не случайные карточки, и позволяет его оценить',()=>{
 const {run,nodes:n}=startUi();
 run("remoteWins=[{id:'heauc:a',title:'Пример (2025)',time:100}];location.hash='#history';render()");
 assert.equal(n.winners.children.length,1);
 n.winners.children[0].children[1].onclick();
 assert.equal(n.modal.children[0].textContent,'Пример (2025)');
});

async function transferUi(){
 const ui=startUi();
 await ui.nodes.add.onclick();
 ui.run('select(catalog[1])');
 await ui.nodes.add.onclick();
 ui.run(`
   heSession={connected:true,available:true};
   location.hash='#wheel';render();
   let done, destination, openArgs;
   const tab={document:{body:{style:{}}},location:{replace(url){destination=url}},close(){this.closed=true}};
   window.open=(...args)=>{openArgs=args;return tab};
   api=()=>new Promise(resolve=>{done=resolve});
 `);
 return ui;
}
test('Колесо открывается в новой вкладке, список сохраняется',async()=>{
 const {nodes:n,run}=await transferUi();
 const transfer=n.apiWheel.onclick();
 assert.deepEqual(Array.from(run('openArgs')),['about:blank','_blank']);
 assert.equal(run('tab.opener'),null);
 assert.equal(run('destination'),undefined);
 run('done({ok:true})');
 await transfer;
 assert.equal(run('destination'),'https://hepega.com/auc/wheel');
 assert.equal(run('location.hash'),'#wheel');
 assert.equal(n.lots.children.length,2);
});
test('При блокировке вкладки доступна прямая ссылка, при ошибке пустая вкладка закрывается',async()=>{
 const {nodes:n,run}=await transferUi();
 run('api=async()=>({ok:false})');
 await n.apiWheel.onclick();
 assert.equal(run('tab.closed'),true);
 run('window.open=()=>null;api=async()=>({ok:true})');
 await n.apiWheel.onclick();
 const link=n.connection.children.at(-1);
 assert.equal(link.href,'https://hepega.com/auc/wheel');
 assert.equal(link.target,'_blank');
});

test('Классическая тема по умолчанию, выбор бирюзовой сохраняется и синхронизируется',()=>{
 const first=startUi();
 assert.equal(first.nodes.classic['aria-pressed'],'true');
 first.nodes.aqua.onclick();
 assert.equal(first.run('document.documentElement.dataset.theme'),'aqua');
 assert.equal(first.nodes.classic['aria-pressed'],'false');
 const next=startUi(first.memory);
 assert.equal(next.nodes.aqua['aria-pressed'],'true');
 assert.equal(next.nodes.themeColor.content,'#061824');
 next.nodes.classic.onclick();
 first.events.storage({key:'kadr.theme'});
 assert.equal(first.nodes.classic['aria-pressed'],'true');
 assert.equal(first.nodes.themeColor.content,'#101012');
});

test('Переключение тем работает без доступа к хранилищу',()=>{
 const ui=startUi();
 ui.run('localStorage.getItem=localStorage.setItem=()=>{throw Error("blocked")}');
 ui.nodes.aqua.onclick();
 assert.equal(ui.nodes.aqua['aria-pressed'],'true');
 ui.nodes.classic.onclick();
 assert.equal(ui.nodes.classic['aria-pressed'],'true');
});

test('Пять случайных и пять своих лотов в одном списке, без повторов',async()=>{
 const {nodes:n,run}=startUi();
 for(let i=0;i<5;i++){
   await n.roll.onclick();
   await n.add.onclick();
 }
 assert.equal(run('auction.lots.length'),5);
 n.findFilm.onclick();
 const [,form,,matches]=n.modal.children;
 const field=form.children[0];
 for(let i=1;i<=5;i++){
   field.value='Свой фильм '+i+' (2003)';
   field.oninput();
   const add=matches.children[0].children[2].children[0];
   assert.equal(add.disabled,false);
   await add.onclick();
   assert.equal(add.disabled,true);
 }
 assert.equal(run('guestState().lots.length'),10);
 n.findLot.onclick();
 const [,again,,results]=n.modal.children;
 again.children[0].value='свой фильм 3 (2003)';
 again.children[0].oninput();
 assert.equal(results.children.length,1);
 assert.equal(results.children[0].children[2].children[0].disabled,true);
});

test('Можно найти и оценить ранее просмотренный фильм без добавления в колесо',()=>{
 const {nodes:n,run}=startUi();
 n.addScore.onclick();
 const [,form,,matches]=n.modal.children;
 form.children[0].value='унесенные призраками';
 form.children[0].oninput();
 assert.equal(matches.children.length,1);
 matches.children[0].children[2].children[1].onclick();
 assert.equal(n.modal.children[0].textContent,'Унесённые призраками (2001)');
 n.modal.children[1].children[1].children[8].children[0].onclick();
 assert.equal(run('journal.votesFor(catalog[2])[0]'),8);
 assert.equal(run('auction.lots.length'),0);
});

test('Запоздавший ответ не меняет результаты следующего поиска',async()=>{
 const {nodes:n,run}=startUi(new Map(),'https:');
 run('const resolveSearch={};api=(_,params)=>new Promise(resolve=>resolveSearch[params.query]=resolve)');
 n.findFilm.onclick();
 const [,form,,results]=n.modal.children;
 form.children[0].value='Первый';
 const first=form.onsubmit({preventDefault(){}});
 form.children[0].value='Второй';
 const second=form.onsubmit({preventDefault(){}});
 run("resolveSearch['Второй']({movies:[{id:112,title:'Второй',year:1999,kind:'movie'}]})");
 await second;
 run("resolveSearch['Первый']({movies:[]})");
 await first;
 assert.equal(results.children[0].children[1].children[0].href,'https://www.kinopoisk.ru/film/112/');
});
