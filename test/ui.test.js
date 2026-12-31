const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=file=>fs.readFileSync(path.join(__dirname,'../web',file),'utf8');

function startUi(){
  const nodes={};
  class Element {
    constructor(tag){this.tagName=tag;this.children=[];this.style={};this.dataset={};this.classList={add(){},toggle(){}};this.value='';}
    append(...items){this.children.push(...items);}
    replaceChildren(...items){this.children=items;}
    setAttribute(name,value){this[name]=String(value);}
    insertAdjacentHTML(){}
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
  const memory=new Map();
  const context=vm.createContext({
    document:{getElementById:id=>nodes[id],createElement:tag=>new Element(tag),querySelectorAll:()=>[],addEventListener(){}},
    window:{addEventListener(){},scrollTo(){}},location:{protocol:'file:',hash:''},innerWidth:1280,
    setTimeout(){},clearTimeout(){},setInterval(){},URL,Blob,
    localStorage:{getItem:key=>memory.get(key)||null,setItem:(key,v)=>memory.set(key,v)}
  });
  const run=script=>vm.runInContext(script,context);
  run(source('catalog.js'));run(source('app.js'));
  return {nodes,run,memory};
}

test('Старт, выбор нескольких категорий, диапазон и повторный подбор без сети',async()=>{
 const {nodes:n,run}=startUi();
 assert.equal(n.title.textContent,'Бегущий по лезвию 2049');
 assert.equal(n.recommend.children.length,5);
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
test('Избранное, история с истечением срока и выбор отдельного профиля',()=>{
 const {nodes:n,run,memory}=startUi();
 n.bookmark.onclick();assert.equal(n.bookmark['aria-pressed'],'true');
 n.recommend.children[0].onclick();
 assert.equal(run('historyItems.length'),1);
 run('historyItems[0].time=0;expire()');assert.equal(run('historyItems.length'),0);
 assert.equal(run('saved.length'),1);
 n.profiles.children[1].onclick();
 assert.equal(JSON.parse(memory.get('kadr.profile')),'friend');
 assert.equal(n.who.textContent,'Слава');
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
 await run("hosted=true;guestAction('add')");
 assert.equal(run('guestState().lots.length'),1);
 run("switchProfile('friend')");
 assert.equal(run('guestState().lots.length'),0);
 run("switchProfile('personal')");
 assert.equal(run('guestState().lots.length'),1);
});
test('Рандомайзер учитывает фильтры, пропускает повторы и умеет удалять отдельный вариант',async()=>{
 const {run,nodes:n}=startUi();
 await run(`(async()=>{
   filters.selected=['movie'];filters.from=2000;
   const a={kind:'movie',year:2010,id:5,title:'Маяк'};
   const queue=[a,a,{...a,id:9,title:' МАЯК '},{...a,year:1920,id:8},{...a,id:6,title:'Берег'}];
   askMovie=async()=>queue.shift();
   await fillWheel(2);render();
 })()`);
 assert.equal(run('location.hash'),'#wheel');
 assert.equal(n.sectors.children.length,2);
 assert.equal(n.spin.disabled,false);
 assert.equal(run('auction.lots[0].movie.id'),6);
 await n.lots.children[0].children[1].onclick();
 assert.equal(run('auction.lots.length'),1);
 assert.equal(n.spin.disabled,true);
});
test('Локальное колесо сохраняет два розыгрыша и оставляет лоты на месте',async()=>{
 const {run,nodes:n}=startUi();
 run("let seq=0; const crypto={getRandomValues:b=>{b[0]=0;}, randomUUID:()=>String(++seq)}");
 await run('fillWheel(3);');run('render()');
 await n.spin.onclick();
 assert.equal(n.dialog.open,true);
 assert.equal(run('auction.winners[0].title===auction.lots[0].title'),true);
 n.dialog.close();await n.spin.onclick();
 assert.equal(run('guestState().winners.length'),2);
 assert.equal(run('guestState().lots.length'),3);
});
test('Предпросмотр HeAuc передаёт все названия и отклоняет устаревшее колесо',async()=>{
 const {run,nodes:n}=startUi();
 await run('fillWheel(3)');run("render();let sent;api=async(_,body)=>{sent=body;return {ticket:'example',image:'test'}}");
 await n.openWheel.onclick();
 assert.equal(run('sent.action'),'preview');
 assert.equal(run('sent.titles.length'),3);
 const go=n.modal.children.find(x=>x.textContent==="Крутить в HeAuc");
 run("const data=guestState();data.lots.pop();write(guestKey(),data)");
 await go.onclick();
 assert.match(n.modal.children[1].textContent,/изменился/);
 assert.equal(run('sent.action'),'preview');
});
test('Выгрузка HeAuc добавляет вес 1 даже к названиям с числами',async()=>{
 const {run,nodes:n}=startUi();
 await run("guestAction('add',{id:20,title:'Такси 2'})");
 await n.openAuction.onclick();
 assert.equal(n.modal.children[2].value,'Такси 2 1');
 assert.equal(n.modal.children[3].download,'kadr.txt');n.dialog.onclose();
});
