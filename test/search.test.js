const test=require('node:test');
const assert=require('node:assert/strict');
const {createSearch}=require('../movie-search');

test('Поиск по названию сохраняет год и тип, кэширует запрос и исключает дубли',async()=>{
 let calls=0;
 const find=createSearch(async url=>{
   calls++;
   assert.equal(url.pathname,'/v1.5/movie/search');
   assert.equal(url.searchParams.get('query'),'М & М');
   return {docs:[
     {id:12,name:'М & М',type:'movie',year:1999,poster:{url:'https://test.example/poster.jpg'}},
     {id:13,name:'М & М',type:'animated-series',year:2009},
     {id:13,name:'М & М',type:'animated-series',year:2009},
     {id:14,name:'М & М',type:'movie',year:1978},
     {id:15,name:'М & М',type:'movie',year:2028},
     {id:16,name:null,alternativeName:'М & М',type:'anime',year:2003,isSeries:true}
   ]};
 });
 const [movies]=await Promise.all([find('М & М'),find('м & м')]);
 assert.equal(calls,1);
 assert.deepEqual(movies.map(x=>[x.kind,x.year,x.series]),[['movie',1999,false],['cartoon',2009,true],['anime',2003,true]]);
 assert.equal(movies[0].image,'https://test.example/poster.jpg');
});

test('После ошибки каталога можно повторить запрос',async()=>{
 let count=0;
 const find=createSearch(async()=>++count===1?{}:{docs:[]});
 await assert.rejects(find('Тест'));
 assert.deepEqual(await find('Тест'),[]);
});
