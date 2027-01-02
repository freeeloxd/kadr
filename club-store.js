'use strict';
const {createHmac,randomUUID,randomBytes}=require('node:crypto');
const {emptyScores,mergeScores,parseMovie}=require('./scores');

const profiles=['personal','friend'];
const fail=(status,message)=>Object.assign(new Error(message),{status});
const normalize=title=>title.toLowerCase().replace(/ё/g,'е').trim().replace(/\s+/g,' ');
const emptyRoom=()=>({updated:0,winners:[],lists:{personal:[],friend:[]},removed:{personal:[],friend:[]}});
const key='svinopoisk:club:v1';

// A browser copy can restore verified winners after a storage reset. Only
// the server signs these snapshots. Never accept arbitrary HeAuc IDs.
const signingKey=process.env.HEPEGA_CLIENT_SECRET||randomBytes(32);
const sign=room=>createHmac('sha256',signingKey).update('svinopoisk/backup/v1\0').update(JSON.stringify(room)).digest('base64url');
function withRoom(state,room){
  room.updated=Math.max(Date.now(),room.updated+1);
  return {...state,version:randomUUID(),room,signature:sign(room)};
}
function addLot(room,profile,value,legacy=false){
  const movie=parseMovie(value);
  if(!movie){
    if(legacy)return;
    throw fail(400,'Проверь название фильма.');
  }
  if(typeof value.duration==='string')movie.duration=value.duration.slice(0,60);
  const title=movie.title+(movie.year?' ('+movie.year+')':'');
  const list=room.lists[profile],removed=room.removed[profile];
  if(legacy&&(removed.includes('*')||removed.includes(normalize(title))))return;
  if(list.some(x=>normalize(x.title)===normalize(title)||movie.id&&x.movie.id===movie.id))return;
  if(list.length>=24){
    if(legacy)return;
    throw fail(409,'В списке уже 24 варианта.');
  }
  const lot={id:randomUUID(),title,movie};
  if(legacy)list.push(lot);else list.unshift(lot);
}
function edit(state,profile,input){
  if(!profiles.includes(profile))throw fail(400,'Неизвестный список.');
  const room=structuredClone(state.room);
  const list=room.lists[profile];
  const action=input?.action;
  if(action==='add')addLot(room,profile,input.movie);
  else if(action==='remove'){
    const index=list.findIndex(l=>l.id===input.id);
    if(index<0)return state;
    const [lot]=list.splice(index,1);
    const removed=room.removed[profile];
    if(!removed.includes('*')&&!removed.includes(normalize(lot.title)))removed.push(normalize(lot.title));
    if(removed.length>=500)room.removed[profile]=['*'];
  }else if(action==='clear'){
    if(!Array.isArray(input.ids)||input.ids.length>24)throw fail(400,'Проверь список.');
    // Preserve films another person added while the confirmation was open.
    room.lists[profile]=list.filter(l=>!input.ids.includes(l.id));
    room.removed[profile]=['*'];
  }else throw fail(400,'Нет такого действия.');
  if(JSON.stringify(room)===JSON.stringify(state.room))return state;
  return withRoom(state,room);
}
function addWinners(room,entries,legacy=false){
  const all=new Map(room.winners.map(w=>[w.id,w]));
  for(const entry of entries){
    if(!entry||entry.local||typeof entry.title!=='string')continue;
    if(!legacy&&(typeof entry.id!=='string'||!/^heauc:[\w.:-]{1,160}$/.test(entry.id)))continue;
    const title=entry.title.trim().replace(/\s+/g,' ').slice(0,260);
    if(!title)continue;
    const id=legacy?'legacy:'+Number(entry.time)+':'+normalize(title):entry.id;
    const prev=all.get(id);
    const live=!legacy&&entry.live===true;
    if(prev&&(legacy||live&&!prev.live))continue;
    const time=live?(prev?.time||Date.now()):Number(entry.time);
    if(!Number.isFinite(time)||time<=0||time>Date.now()+300000)continue;
    all.set(id,live?{id,title,time,live:true}:{id,title,time});
  }
  room.winners=[...all.values()].sort((a,b)=>b.time-a.time).slice(0,1500);
}
function merge(state,input){
  let next=mergeScores(state,input);
  if(!next)throw fail(400,'Проверь данные журнала или его размер.');
  const backup=input.backup;
  if(backup?.room?.updated>state.room.updated&&backup.signature===sign(backup.room)){
    next={...next,room:backup.room,signature:backup.signature,version:randomUUID()};
  }
  if(input.legacy){
    const room=structuredClone(next.room);
    for(const profile of profiles){
      const old=input.legacy[profile];
      if(Array.isArray(old?.lots))for(const lot of old.lots.slice(0,24))addLot(room,profile,lot?.movie,true);
      if(Array.isArray(old?.winners))addWinners(room,old.winners.slice(0,100),true);
    }
    if(JSON.stringify(room)!==JSON.stringify(next.room))next=withRoom(next,room);
  }
  return next;
}

// One atomic compare-and-set across all processes, including overlapping
// deployments. On contention the operation is merged with the newest snapshot.
const compareAndSet=[
  "if (redis.call('HGET',KEYS[1],'v') or '') ~= ARGV[1] then return 0 end",
  "redis.call('HSET',KEYS[1],'v',ARGV[2],'data',ARGV[3])",
  'return 1'
].join('\n');
function createClub(redis,onChange=()=>{}){
  let cache={...emptyScores(),room:emptyRoom()};
  let pending=Promise.resolve();
  async function transaction(change){
    for(let i=0;i<8;i++){
      let version;
      if(redis){
        version=await redis.hGet(key,'v');
        if(version&&version!==cache.version){
          const stored=await redis.hGetAll(key);
          if(!stored.data)continue;
          cache=JSON.parse(stored.data);
          version=cache.version;
        }
      }
      const result=change(cache);
      if(result===cache&&(!redis||version))return cache;
      if(redis){
        const saved=await redis.eval(compareAndSet,{
          keys:[key],arguments:[version||'',result.version,JSON.stringify(result)]
        });
        if(!saved)continue;
      }
      const changed=cache.version!==result.version;
      cache=result;
      if(changed)onChange(cache.version);
      return cache;
    }
    throw fail(503,'Список обновляется. Повтори попытку.');
  }
  function run(change){
    const result=pending.then(()=>transaction(change));
    pending=result.catch(()=>{});
    return result;
  }
  const read=()=>run(state=>state);
  return {
    read,
    sync:async input=>typeof input?.version==='string'&&input.items===undefined?
      {version:(await read()).version}:run(state=>merge(state,input)),
    edit:(profile,input)=>run(state=>edit(state,profile,input)),
    winners:entries=>run(state=>{
      const room=structuredClone(state.room);
      addWinners(room,entries);
      return JSON.stringify(room.winners)===JSON.stringify(state.room.winners)?state:withRoom(state,room);
    })
  };
}
function connectClub(url,onChange){
  if(!url)return createClub(null,onChange);
  const {createClient}=require('@redis/client');
  const redis=createClient({url,disableOfflineQueue:true,socket:{connectTimeout:4000}});
  redis.on('error',error=>console.warn('Хранилище клуба недоступно',error.code||error.name));
  redis.connect().catch(()=>console.warn('Не удалось подключиться к хранилищу клуба'));
  return createClub(redis,onChange);
}
module.exports={createClub,connectClub};
