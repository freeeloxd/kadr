const test=require('node:test');
const assert=require('node:assert/strict');
const { Readable }=require('node:stream');
const { handle, movieQuery }=require('../server');
const { Auction, readWinner }=require('../hepega');
const { normalize }=require('../watch');
const host='127.0.0.1:'+(process.env.WEB_PORT||4173);
async function request(url,body,headers={}){
  const req=Readable.from(body?[JSON.stringify(body)]:[]);
  Object.assign(req,{url,method:body?'POST':'GET',headers:{host,origin:'http://'+host,'content-type':'application/json',...headers}});
  const res={setHeader(){}, writeHead(status,h){this.status=status;this.headers=h;},end(bytes){this.body=bytes;}};
  await handle(req,res);
  return res;
}
test('Веб-версия отдаёт только публичные файлы',async()=>{
  for(const path of ['/','/styles.css','/app.js','/catalog.js','/grid.jpg','/hero.jpg','/ratings.css','/ratings.js','/theme.js','/search.js','/club.css','/club.js']){
    const res=await request(path);
    assert.equal(res.status,200);assert.ok(res.body.length>200);
    for(const key of ['DISCORD_TOKEN','KP_TOKEN','POINTAUC_TOKEN']){
      if(process.env[key])assert.equal(res.body.includes(process.env[key]),false);
    }
  }
  for(const path of ['/.env','/../.env','/channels.json','/.web-data/personal.json','/index.js']){
    assert.equal((await request(path)).status,404);
  }
});
test('Запросы к профилям проверяют источник, имя и содержимое',async()=>{
  const path='/api/auction?profile=friend';
  assert.equal((await request(path,{action:'open'},{origin:'https://example.org'})).status,403);
  assert.equal((await request(path,{action:'open'},{host:'example.org'})).status,403);
  assert.equal((await request('/api/status?profile=constructor')).status,400);
  for(const movie of [{title:' '},{title:'X',id:'invalid'}]){
    assert.equal((await request(path,{action:'add',movie})).status,400);
  }
  assert.equal((await request('/api/status?profile=personal')).status,200);
});
test('Свой лот без идентификатора фильма можно добавить по названию',async t=>{
  t.mock.method(Auction.prototype,'save',()=>{});
  const path='/api/auction?profile=friend';
  const response=await request(path,{action:'add',movie:{title:'X'}});
  assert.equal(response.status,200);
  assert.ok(JSON.parse(response.body).lots.some(lot=>lot.title==='X'));
});
test('Кинопоиск сохраняет пороги, диапазон и все виды мультфильмов',()=>{
  const p=movieQuery({kind:'cartoon',from:2001,to:2009}).searchParams;
  assert.deepEqual(p.getAll('type'),['cartoon','animated-series']);
  assert.equal(p.get('rating.kp'),'6-10');assert.equal(p.get('votes.kp'),'5000-10000000');
  assert.equal(p.get('year'),'2001-2009');
  assert.equal(movieQuery({kind:'anime',from:2008,to:2008}).searchParams.get('year'),'2008');
  assert.throws(()=>movieQuery({kind:'series',from:2010,to:1985}));
  assert.throws(()=>movieQuery({kind:'invalid'}));
});
test('Поиск ссылки для победителя работает без Discord',async()=>{
 const title='О моём перерождении в слизь (2018)';
 assert.match(normalize(title),/моем/);
 const res=await request('/api/watch',{title});
 assert.match(JSON.parse(res.body).url,/^https:\/\/kinomig\.tv\//);
});
test('Выбор фильмов локально до перехода в HeAuc, без дублей и автопрокрутки',async()=>{
 const a=new Auction('test');
 let rows=0,opened=0,connected=0;
 const inputs={},titles=[];
 a.save=()=>{};
 a.track=()=>{};
 a.connect=async()=>{
   connected++;
   return {
     url:()=> 'https://hepega.com/auc',setDefaultTimeout(){},waitForURL(){},context(){},
     locator:id=>({waitFor(){},inputValue:()=>'',fill:value=>{inputs[id]=value;}}),
     getByRole:(role,{name})=>{
       if(name==='Лот')return {click:()=>{rows++;titles.push(inputs['#lot-name']);}};
       if(name==='Колесо')return {click:()=>{opened++;}};
       if(name==='Крутить!')return {waitFor(){}};
       return {count:()=>rows,nth:index=>({waitFor:async()=>assert.ok(index<rows)})};
     }
   };
 };
 const movie={title:'Пример',year:2020,id:1};
 await Promise.all([a.run('add',movie),a.run('add',movie)]);
 assert.equal(a.status().lots.length,1);
 await a.run('add',{title:'Тест',year:2001,id:2});
 assert.equal(connected,0);
 await a.run('wheel');
 assert.equal(opened,1);
 assert.deepEqual(titles,['Тест (2001)','Пример (2020)']);
 await a.run('remove','Тест (2001)');
 assert.equal(a.status().lots.length,1);
 await a.run('clear');assert.equal(a.status().lots.length,0);
});
test('Ошибка переноса в HeAuc не удаляет выбор',async()=>{
 const a=new Auction('test');
 a.save=()=>{};
 a.connect=async()=>{throw new Error('закрыто');};
 await a.run('add',{id:1,title:'Пример'});
 await a.run('add',{id:2,title:'Фильм'});
 await assert.rejects(a.run('wheel'),/закрыто/);
 assert.equal(a.status().lots.length,2);
});
test('Текущий сектор не считается победой, повторный опрос не дублирует победителя',async()=>{
 const a=new Auction('test'); a.save=()=>{};
 const marker={textContent:'Вариант',getClientRects:()=>[1],parentElement:{textContent:'50.0%'},previousElementSibling:{textContent:'Пример (2020)'}};
 const dom={querySelectorAll:()=>[marker],querySelector:()=>({pathname:'/auc/draw/1'})};
 const evaluate=fn=>require('node:vm').runInNewContext('('+fn.toString()+')()', {document:dom});
 assert.equal(evaluate(readWinner),null);
 a.context={pages:()=>[{url:()=> 'https://hepega.com/auc/wheel',evaluate}]};
 marker.textContent='Победа';
 await a.poll();assert.equal(a.state.winners.length,0);
 await a.poll();await a.poll();assert.equal(a.state.winners.length,1);
 assert.equal(a.state.winners[0].title,'Пример (2020)');
});
test('Повторная победа того же лота в другом розыгрыше сохраняется отдельно',async()=>{
 const a=new Auction('test');a.save=()=>{};
 const result={title:'Пример',draw:'/auc/draw/1',dialog:true};
 a.context={pages:()=>[{url:()=> 'https://hepega.com/auc/wheel',evaluate:async()=>result}]};
 await a.poll();await a.poll();
 result.draw='/auc/draw/2';
 await a.poll();await a.poll();await a.poll();
 assert.equal(a.state.winners.length,2);
 assert.notEqual(a.state.winners[0].id,a.state.winners[1].id);
});
