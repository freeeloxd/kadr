const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
process.env.KADR_CLOUD='1';
process.env.RENDER_EXTERNAL_HOSTNAME='kadr-test.onrender.com';
process.env.PORT='10000';
const {handle}=require('../server');
const {loadGuestLots}=require('../hepega');

async function request(url,body,headers={}){
  const host=process.env.RENDER_EXTERNAL_HOSTNAME;
  const req=Readable.from(body?[JSON.stringify(body)]:[]);
  Object.assign(req,{url,method:body?'POST':'GET',headers:{host,origin:'https://'+host,'content-type':'application/json',...headers}});
  const res={setHeader(){},writeHead(s){this.status=s;},end(bytes){this.body=bytes;}};
  await handle(req,res);
  return res;
}
test('Проверка доступности Render и вход на сайт по внешней ссылке',async()=>{
  assert.equal((await request('/healthz',null,{host:'internal'})).status,200);
  assert.equal((await request('/',null,{'sec-fetch-site':'cross-site',origin:undefined})).status,200);
  const state=JSON.parse((await request('/api/status')).body);
  assert.equal(state.cloud,true);
  assert.equal(state.lots,undefined);
});
test('Облачный сервер не открывает локальные профили и не принимает чужие источники',async()=>{
  assert.equal((await request('/api/auction',{action:'open'})).status,400);
  assert.equal((await request('/api/auction',{action:'draw',titles:['A','A']})).status,400);
  assert.equal((await request('/api/auction',{action:'draw',titles:['A','B']},{origin:'https://another.example'})).status,403);
});
test('Сервер не запускает розыгрыш и не отдаёт снимки',async()=>{
  for(const action of ['preview','draw']){
    assert.equal((await request('/api/auction',{action,titles:['А','Б']})).status,400);
  }
});
test('Подбор различает перенаправление и отказ в доступе, не раскрывая секреты',async t=>{
  const previous=process.env.KP_TOKEN;
  process.env.KP_TOKEN='test-only-placeholder';
  t.after(()=>{if(previous===undefined)delete process.env.KP_TOKEN;else process.env.KP_TOKEN=previous;});
  let statusCode;
  t.mock.method(require('node:https'),'get',(url,opts,reply)=>{
    assert.equal(opts.headers['X-API-KEY'],'test-only-placeholder');
    reply({statusCode,resume(){},headers:{location:'https://example.org/test-only-placeholder'}});
    return new (require('node:events').EventEmitter)();
  });
  for(const [code,reason] of [[301,/перенаправляет/],[401,/ключ/],[403,/доступе/],[429,/лимит/]]){
    statusCode=code;
    const r=await request('/api/pick',{kind:'movie'});
    assert.equal(r.status,503);
    assert.match(r.body,reason);
    assert.doesNotMatch(r.body,/test-only-placeholder/);
  }
});
test('Random реже выбирает Россию только для фильмов и сериалов',async t=>{
  const previous=process.env.KP_TOKEN;
  process.env.KP_TOKEN='test-only-placeholder';
  t.after(()=>{if(previous===undefined)delete process.env.KP_TOKEN;else process.env.KP_TOKEN=previous;});
  const requests=[];
  let draw=0,miss=false;
  t.mock.method(Math,'random',()=>draw);
  t.mock.method(require('node:https'),'get',(url,opts,reply)=>{
    requests.push(url.searchParams);
    const empty=miss && url.searchParams.has('countries.name');
    const body=empty?{}:{id:123,name:'Фильм',year:2009};
    reply(Object.assign(Readable.from([JSON.stringify(body)]),{statusCode:empty?404:200}));
    return new (require('node:events').EventEmitter)();
  });
  for(const kind of ['movie','series','anime','cartoon']){
    for(draw of [0,0.799,0.8,0.99]){
      requests.length=0;
      const result=await request('/api/pick',{kind,from:2008,to:2010});
      assert.equal(result.status,200);
      assert.equal(requests.length,1);
      const filtered=['movie','series'].includes(kind)&&draw<0.8;
      assert.deepEqual(requests[0].getAll('countries.name'),filtered?['!Россия']:[]);
      assert.equal(requests[0].get('year'),'2008-2010');
    }
  }
  requests.length=0;miss=true;draw=0;
  const result=await request('/api/pick',{kind:'series',from:2009,to:2009});
  assert.equal(result.status,200);
  assert.deepEqual(requests.map(p=>p.get('countries.name')),['!Россия',null]);
  for(const p of requests){
    assert.equal(p.get('type'),'tv-series');
    assert.equal(p.get('year'),'2009');
  }
});
test('Список из 24 лотов передаётся одним файлом с точными названиями и весами',async()=>{
 const titles=Array.from({length:24},(_,i)=>'Фильм '+(i+1)+' (2025)');
 let rows=0,uploaded;
 const page={
   url:()=> 'https://hepega.com/auc',setDefaultTimeout(){},goto(){},waitForURL(){},
   locator:()=>({waitFor(){}}),evaluate:()=>({title:titles[23]}),
   waitForEvent(name){
     assert.equal(name,'filechooser');
     return {setFiles(file){uploaded=file;rows=file.buffer.toString().split('\n').length;}};
   },
   getByText:()=>({waitFor(){}}),
   getByRole:(role,{name})=>name==='Удалить'?{count:()=>rows,nth:index=>({waitFor:()=>assert.equal(index,rows-1)})}:
     role==='textbox'?{first:()=>({fill(){},press(){}})}:{click(){assert.notEqual(name,'Лот');}}
 };
 await loadGuestLots(page,titles);
 assert.equal(uploaded.name,'kadr.txt');
 assert.equal(uploaded.buffer.toString(),titles.map(t=>t+' 1').join('\n'));

});

test('Журнал синхронизирует годы и комментарии. Удаление подтверждается только авторским ключом',async()=>{
 const {createHash,randomUUID}=require('node:crypto');
 const proof=randomUUID(),id=createHash('sha256').update(proof).digest('hex');
 const film={movie:{title:'Ёж',year:1995},key:'еж (1995)',at:1234};
 const comment={...film,id,text:'Финал!',slot:2};
 const send=async body=>request('/api/ratings',{items:[],...body});
 const result=await send({comments:[comment],views:[{...film,year:2024}]});
 assert.equal(result.status,200);
 const snapshot=JSON.parse(result.body);
 assert.equal(snapshot.comments[0].text,'Финал!');
 assert.equal(snapshot.comments[0].proof,undefined);
 assert.equal(snapshot.views[0].year,2024);
 assert.deepEqual(JSON.parse((await request('/api/ratings',{version:snapshot.version})).body),{version:snapshot.version});
 for(const bad of [{slot:9},{key:'Чужой фильм'},{id:'bad'},{text:'  '},{text:'x'.repeat(501)},{proof:'wrong'}]){
   assert.equal((await send({comments:[{...comment,...bad}]})).status,400);
 }
 assert.equal((await send({views:[{...film,year:3000}]})).status,400);
 assert.equal((await send({comments:[{id,proof}],views:[{at:1235,key:film.key,year:null}]})).status,200);
 const again=JSON.parse((await send({comments:[comment],views:[{...film,year:2024}]})).body);
 assert.notEqual(again.version,snapshot.version);
 assert.equal(again.views[0].year,null);
 assert.deepEqual(again.comments,[{id,proof}]);
});

test('Уведомления о победе приходят гостям, сессия владельца не передаётся',async t=>{
 const api=require('../heauc-api');
 const listener=new (require('node:events').EventEmitter)(),messages=[];
 listener.setHeader=()=>{};
 listener.writeHead=status=>assert.equal(status,200);
 listener.write=msg=>messages.push(msg);
 t.after(()=>listener.emit('close'));
 await handle({headers:{host:process.env.RENDER_EXTERNAL_HOSTNAME},method:'GET',url:'/api/club/events'},listener);
 const winner={id:'heauc:result',title:'Общий победитель',time:1200};
 t.mock.method(api,'run',async()=>({winners:[{...winner,secret:'only-in-owner-response'}]}));
 const own=await request('/api/heauc/history',{});
 assert.equal(own.status,200);
 const guest=JSON.parse((await request('/api/ratings',{items:[]})).body);
 assert.deepEqual(guest.room.winners,[winner]);
 assert.equal(JSON.stringify(guest).includes('only-in-owner-response'),false);
 assert.equal(messages.length,2);
 assert.equal(messages[1],'data: '+guest.version+'\n\n');
});
