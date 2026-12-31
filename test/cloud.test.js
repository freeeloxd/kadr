const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
process.env.KADR_CLOUD='1';
process.env.RENDER_EXTERNAL_HOSTNAME='kadr-test.onrender.com';
process.env.PORT='10000';
const {handle}=require('../server');
const {guestDraw}=require('../hepega');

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
   getByText:()=>({waitFor(){}}),evaluate:()=>({title:winner}),
   getByRole:(role,{name})=>name==='Удалить'?{count:()=>rows,nth:index=>({waitFor:async()=>assert.ok(index<rows)})}:
     role==='textbox'?{first:()=>({fill(){},press(){}})}:{click:()=>{if(name==='Лот')rows++;}}
  };
  const launch=async()=>({newPage:async()=>page,close:async()=>{closed++;}});
  assert.equal(await guestDraw(titles,launch),titles[1]);assert.equal(rows,2);assert.equal(closed,1);
  winner='Посторонний лот';await assert.rejects(guestDraw(titles,launch));assert.equal(closed,2);
});
