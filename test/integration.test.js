const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
process.env.HEPEGA_CLIENT_ID=randomUUID();
process.env.HEPEGA_CLIENT_SECRET=randomUUID();
const api=require('../heauc-api');
const {syncScores}=require('../scores');
const {movieQuery}=require('../server');

test('По умолчанию и при одностороннем фильтре диапазон не выходит за границы',()=>{
 const year=opts=>movieQuery({kind:'anime',...opts}).searchParams.get('year');
 assert.equal(year({}),'1980-2027');
 assert.equal(year({from:2001}),'2001-2027');
 assert.equal(year({to:2020}),'1980-2020');
 for(const y of [0,1979,2028,'1980'])assert.throws(()=>year({from:y}));
});

test('Отдельные оценки синхронизируются, удалённая оценка не возвращается из старой копии',()=>{
 const one={key:'пример (2000)',movie:{id:123,title:'Пример',year:2000},slot:0,score:7.5,at:1};
 assert.equal(syncScores({items:[one]}).items.length,1);
 for(const slot of [1,2,3,4])syncScores({items:[{...one,slot,score:slot}]});
 const removed={...one,at:2,score:null};
 assert.equal(syncScores({items:[removed]}).items.length,5);
 assert.equal(syncScores({items:[one]}).items[0].score,null);
 for(const extra of [{score:0},{score:10.5},{score:1.75},{slot:5}])assert.equal(syncScores({items:[{...one,...extra}]}),undefined);
});

test('В выбывании сохраняется только winner из законченного аукциона, без дублей',()=>{
 const a={id:'a',archivedAt:123,winner:{name:'Победитель (2020)'},wheel:[{name:'Выбыл'}]};
 const b={id:'b',archivedAt:456,winner:null,wheel:[{name:'Выбыл 2'}]};
 assert.deepEqual(api.winners({auctions:[b,a,a]}),[{id:'heauc:a',title:a.winner.name,time:123}]);
});
test('Запрос лотов пропускает повторы и требует согласия при чужих лотах',async()=>{
 const existing=[{name:'А'},{name:'Лишний'}],sent=[];
 const call=async(path,payload)=>{
   if(path.startsWith('current'))return {state:{lots:existing}};
   assert.equal(path,'lots');
   assert.equal(payload.deduplicate,true);
   existing.push(...payload.lots);sent.push(...payload.lots);
 };
 const titles=['А','Б'];
 assert.deepEqual(await api.sendLots(titles,false,call),{extras:1});
 assert.equal(sent.length,0);
 await api.sendLots(titles,true,call);
 await api.sendLots(titles,true,call);
 assert.deepEqual(sent,[{name:'Б',amount:1,percent:false}]);
 await assert.rejects(api.sendLots(['Б',' б '],false,call));
 await assert.rejects(api.sendLots(titles,false,async()=>({state:null})),/не подтвердил/);
});

test('OAuth проверяет state, скрывает токены, читает историю и защищает сеанс',async t=>{
 const origin='https://kadr-test.onrender.com';
 const res=()=>({
   headers:{},setHeader(k,v){this.headers[k]=v;},getHeader(k){return this.headers[k];},
   writeHead(code,h){assert.equal(code,303);this.location=h.Location;},end(){}
 });
 const start=res();
 await api.authorize({headers:{}},start,new URL('/auth/hepega?next=history',origin),origin);
 const url=new URL(start.location),state=url.searchParams.get('state');
 assert.equal(url.origin,'https://api.hepega.com');
 assert.equal(url.searchParams.get('scope'),'heauc heauc:write');
 assert.equal(url.searchParams.get('redirect_uri'),origin+api.callbackPath);
 const req={headers:{cookie:start.headers['Set-Cookie'][0].split(';')[0]}};
 const bad=res();
 await api.authorize(req,bad,new URL(api.callbackPath+'?code=x&state=no',origin),origin);
 assert.match(bad.location,/failed/);
 const token=randomUUID();
 t.mock.method(global,'fetch',async(url,params)=>{
   if(url.endsWith('/oauth2/token')){
     assert.equal(params.body.get('code'),'example');
     assert.equal(params.body.get('redirect_uri'),origin+api.callbackPath);
     return Response.json({access_token:token,refresh_token:randomUUID(),expires_in:21600});
   }
   assert.equal(params.headers.Authorization,'Bearer '+token);
   if(url.endsWith('/heauc/current?include=auction,lots'))return Response.json({state:null});
   assert.match(url,/public\/heauc\/history/);
   return Response.json({auctions:[]});
 });
 const ok=res();
 await api.authorize(req,ok,new URL(api.callbackPath+'?code=example&state='+state,origin),origin);
 assert.equal(ok.location,'/?heauc=connected#history');
 const cookie=ok.headers['Set-Cookie'][1];
 assert.equal(cookie.includes(token),false);
 assert.match(cookie,/HttpOnly; Secure; SameSite=Lax/);
 const session={headers:{cookie:cookie.split(';')[0]}};
 assert.equal(api.status(session).connected,true);
 assert.deepEqual(await api.run(session,res(),'history',{}),{winners:[]});
 session.headers.cookie+='tampered';
 assert.equal(api.status(session).connected,false);
});

test('Выбывание в действующем аукционе показывает только подтверждённого победителя',async()=>{
 const state={auction:{id:'wheel-1',wheelMode:'elimination',wheelWinnerId:null},
   lots:[{id:'one',name:'Остался'},{id:'two',name:'Выбыл'}],wheel:[{name:'Выбыл'}]};
 const archived={id:'prev',archivedAt:100,winner:{name:'Первый'}};
 const auctions=[archived];
 const read=()=>api.readHistory(async path=>{
   if(path==='history?limit=50')return {auctions};
   assert.equal(path,'current?include=auction,lots');return {state};
 });
 assert.deepEqual((await read()).winners.map(w=>w.title),['Первый']);
 state.auction.wheelWinnerId='one';
 const live={id:'heauc:wheel-1',title:'Остался',live:true};
 assert.deepEqual((await read()).winners[0],live);
 state.auction.wheelWinnerId=null;state.lots[0].isWinner=true;
 assert.deepEqual((await read()).winners[0],live);
 state.lots[1].isWinner=true;
 assert.equal((await read()).winners.length,1);
 state.lots[1].isWinner=false;
 auctions.unshift({id:'wheel-1',archivedAt:123,winner:{name:'Остался'}});
 assert.deepEqual((await read()).winners,api.winners({auctions}));
});
test('При сбое архива доступно колесо и наоборот, истёкший сеанс требует входа',async()=>{
 const failed=new Error('Нет ответа');
 const active={state:{auction:{id:'w'},lots:[{name:'А',isWinner:true}]}};
 const archive={auctions:[{id:'a',archivedAt:12,winner:{name:'Б'}}]};
 const read=broken=>api.readHistory(async path=>{
   if(path.startsWith(broken))throw failed;
   return path.startsWith('current')?active:archive;
 });
 assert.equal((await read('history')).winners[0].title,'А');
 assert.equal((await read('current')).winners[0].title,'Б');
 failed.status=401;
 await assert.rejects(read('history'),{status:401});
});
