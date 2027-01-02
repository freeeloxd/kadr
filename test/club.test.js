'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createClub}=require('../club-store');
function storage(){
 let row={};
 return {
   async hGet(){return row.v||null;},
   async hGetAll(){return {...row};},
   async eval(_,options){
     const [expected,v,data]=options.arguments;
     if(expected!==(row.v||''))return 0;
     row={v,data};
     return 1;
   },
   clear(){row={};}
 };
}
const movie={title:'Пример',year:2001,id:25};
const record={key:'пример (2001)',movie,at:500,slot:0,score:7};
test('Хранилище переживает замену веб-сервиса и объединяет одновременные изменения',async()=>{
 const db=storage();
 const first=createClub(db),second=createClub(db);
 await Promise.all([
   first.sync({items:[record]}),
   second.sync({items:[{...record,slot:1,score:9}]})
 ]);
 const fresh=createClub(db);
 assert.equal((await fresh.read()).items.length,2);
 await fresh.sync({items:[{...record,at:501,score:null}]});
 const updated=await first.sync({items:[record]});
 assert.equal(updated.items.find(x=>x.slot===0).score,null);
 db.clear();
 await first.read();
 assert.deepEqual((await createClub(db).read()).items,updated.items);
});
test('Из истории HeAuc сохраняются только публичные поля, архив заменяет временный результат',async()=>{
 const db=storage(),club=createClub(db);
 const winner={id:'heauc:a',title:'Пример (2001)',time:501};
 await club.winners([{...winner,live:true,token:'private',proof:'private'}]);
 await club.winners([{...winner,token:'private',proof:'private'}]);
 await club.winners([{...winner,live:true}]);
 const {room,signature}=await createClub(db).read();
 assert.deepEqual(room.winners,[winner]);
 const backup={room,signature};
 const restored=await createClub().sync({items:[],backup});
 assert.deepEqual(restored.room.winners,[winner]);
 const fake=structuredClone(backup);
 fake.room.winners[0].title='Подмена';
 assert.equal((await createClub().sync({items:[],backup:fake})).room.winners.length,0);
});
test('Старые списки объединяются, повторный импорт после удаления не возвращает фильм',async()=>{
 const club=createClub();
 const item={movie:{...movie,image:'https://third-party.invalid',cookie:'private'}};
 const legacy={personal:{lots:[item,item],winners:[{id:'one',time:555,title:'Пример'}]},friend:{lots:[item]}};
 const snapshot=await club.sync({items:[],legacy});
 const {personal,friend}=snapshot.room.lists;
 assert.equal(personal.length,1);
 assert.equal(friend.length,1);
 assert.deepEqual(friend[0].movie,movie);
 assert.equal(snapshot.room.winners.length,1);
 await club.edit('personal',{action:'remove',id:personal[0].id});
 const after=await club.sync({items:[],legacy,backup:snapshot});
 assert.equal(after.room.lists.personal.length,0);
 assert.equal(after.room.lists.friend.length,1);
 assert.equal(after.room.winners.length,1);
 await club.edit('personal',{action:'add',movie});
 assert.equal((await club.read()).room.lists.personal.length,1);
});
test('Подтверждение очистки оставляет фильмы, добавленные во время диалога',async()=>{
 const club=createClub();
 const before=await club.edit('personal',{action:'add',movie});
 const ids=before.room.lists.personal.map(l=>l.id);
 await club.edit('personal',{action:'add',movie:{title:'Новый'}});
 const after=await club.edit('personal',{action:'clear',ids});
 assert.deepEqual(after.room.lists.personal.map(l=>l.title),['Новый']);
 await assert.rejects(club.edit('personal',{action:'add',movie:{}}),{status:400});
 await assert.rejects(club.edit('__proto__',{action:'clear',ids}),{status:400});
});
test('Сбой записи не меняет подтверждённый журнал и не блокирует повторную отправку',async()=>{
 const db=storage();
 const club=createClub(db);
 await club.read();
 const save=db.eval;
 db.eval=async()=>{throw new Error('offline');};
 await assert.rejects(club.sync({items:[record]}),/offline/);
 assert.equal((await club.read()).items.length,0);
 db.eval=save;
 assert.equal((await club.sync({items:[record]})).items.length,1);
});
