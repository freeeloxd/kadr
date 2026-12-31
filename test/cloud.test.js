const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
process.env.KADR_CLOUD='1';
process.env.RENDER_EXTERNAL_HOSTNAME='kadr-test.onrender.com';
process.env.PORT='10000';
const {handle}=require('../server');
const {guestWheel}=require('../hepega');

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
test('Гостевое колесо принимает проверенного победителя и закрывает браузер',async()=>{
  const titles=['А (2000)','Б (2001)'];
  let rows=0,closed=0,winner=titles[1];
  const page={
   url:()=> 'https://hepega.com/auc',setDefaultTimeout(){},goto(){},waitForURL(){},
   locator:()=>({waitFor(){},inputValue:()=>'',fill(){}}),
   getByText:()=>({waitFor(){}}),evaluate:()=>({title:winner}),screenshot:()=>Buffer.from('test'),
   getByRole:(role,{name})=>name==='Удалить'?{count:()=>rows,nth:index=>({waitFor:async()=>assert.ok(index<rows)})}:
     role==='textbox'?{first:()=>({fill(){},press(){}})}:{waitFor(){},click:()=>{if(name==='Лот')rows++;}}
  };
  const launch=async()=>({newPage:async()=>page,close:async()=>{closed++;}});
  assert.equal((await guestWheel(titles,'draw',null,launch)).title,titles[1]);assert.equal(rows,2);assert.equal(closed,1);
  const first=await guestWheel(titles,'preview',null,launch);
  assert.equal(first.image,Buffer.from('test').toString('base64'));
  assert.equal(closed,1);
  await guestWheel(titles,'draw',first.ticket,launch);
  assert.equal(rows,4);assert.equal(closed,2);
  await guestWheel(titles,'preview',null,launch);
  await guestWheel(titles,'draw','different-ticket',launch);
  assert.equal(rows,8);assert.equal(closed,4);
  winner='Посторонний лот';await assert.rejects(guestWheel(titles,'draw',null,launch));assert.equal(closed,5);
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
test('Список из 24 лотов передаётся одним файлом с точными названиями и весами',async()=>{
 const titles=Array.from({length:24},(_,i)=>'Фильм '+(i+1)+' (2025)');
 let rows=0,uploaded,closed=0;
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
 const result=await guestWheel(titles,'draw',null,async()=>({newPage:async()=>page,close:async()=>{closed++;}}));
 assert.equal(result.title,titles[23]);
 assert.equal(uploaded.name,'kadr.txt');
 assert.equal(uploaded.buffer.toString(),titles.map(t=>t+' 1').join('\n'));
 assert.equal(closed,1);
});
