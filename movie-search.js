'use strict';

function searchUrl(query){
  const url=new URL('https://api.poiskkino.dev/v1.5/movie/search');
  url.searchParams.set('query',query);
  url.searchParams.set('limit','20');
  return url;
}

function searchResults(data){
  if(!Array.isArray(data?.docs))throw new Error('Нет ответа каталога');
  const results=new Map();
  for(const x of data.docs){
    const title=[x?.name,x?.alternativeName,x?.enName].find(t=>typeof t==='string'&&t.trim())?.trim().replace(/\s+/g,' ');
    if(!title||title.length>180||!Number.isSafeInteger(x.id)||x.id<1||
       !Number.isInteger(x.year)||x.year<1980||x.year>2027)continue;
    const series=!!x.isSeries||['animated-series','tv-series'].includes(x.type);
    const kind=x.type==='anime'?'anime':['cartoon','animated-series'].includes(x.type)?'cartoon':series?'series':'movie';
    const image=[x.poster?.previewUrl,x.poster?.url].find(s=>typeof s==='string'&&s.startsWith('https://'));
    results.set(x.id,{id:x.id,title,year:x.year,kind,series,image,
      rating:x.rating?.kp>0&&Number.isFinite(x.rating.kp)?x.rating.kp.toFixed(1):undefined});
  }
  return [...results.values()];
}

// Share repeated searches, including requests that are still in flight.
function createSearch(read){
  const cache=new Map();
  return async query=>{
    const key=query.toLowerCase();
    const previous=cache.get(key);
    if(previous?.expires>Date.now())return previous.movies;
    const movies=read(searchUrl(query)).then(searchResults);
    if(cache.size>=150)cache.delete(cache.keys().next().value);
    cache.set(key,{movies,expires:Date.now()+600000});
    try{return await movies;}
    catch(error){cache.delete(key);throw error;}
  };
}
module.exports={createSearch};
