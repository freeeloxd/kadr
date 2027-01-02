const path = require('node:path');
require('dotenv').config({path:path.join(__dirname,'.env'),quiet:true});
const http = require('node:http');
const { execFile } = require('node:child_process');
const https = require('node:https');
const os = require('node:os');
const fs = require('node:fs/promises');
const {Auction} = require('./hepega');
const heauc=require('./heauc-api');
const {syncScores}=require('./scores');
const {connectClub}=require('./club-store');
const {normalize,kinomigLinks,findWinnerWatchOptions} = require('./watch');
const {chromium} = require('playwright');
// The Docker image includes this tiny clip. Never delay HTML for a CDN fetch
// when running from a checkout without the built asset.
const embeddedOink = fs.readFile(path.join(__dirname, 'web', 'oink.mp3'))
  .then(bytes => 'data:audio/mpeg;base64,' + bytes.toString('base64'))
  .catch(() => null);

const cloud=process.env.KADR_CLOUD==='1'||process.env.RENDER==='true';
const listeners=new Set();
const club=cloud?connectClub(process.env.CLUB_REDIS_URL,version=>{
  for(const client of listeners)client.write('data: '+version+'\n\n');
}):null;
function listenToClub(res){
  if(listeners.size>=150){res.writeHead(503);return res.end();}
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'});
  listeners.add(res);
  res.write('retry: 4000\ndata: connected\n\n');
  const pulse=setInterval(()=>res.write(': keep-alive\n\n'),25000);
  res.on('close',()=>{clearInterval(pulse);listeners.delete(res);});
}
const port=Number(cloud?process.env.PORT||10000:process.env.WEB_PORT||4173);
const origin=cloud && process.env.RENDER_EXTERNAL_HOSTNAME?'https://'+process.env.RENDER_EXTERNAL_HOSTNAME:'http://127.0.0.1:'+port;
const assets={'/mascot.js':'mascot.js','/oink.mp3':'oink.mp3','/club.js':'club.js','/club.css':'club.css','/search.js':'search.js','/theme.js':'theme.js','/ratings.js':'ratings.js','/ratings.css':'ratings.css','/':'index.html','/index.html':'index.html','/styles.css':'styles.css','/app.js':'app.js','/catalog.js':'catalog.js','/hero.jpg':'hero.jpg','/grid.jpg':'grid.jpg'};
const mime={mp3:'audio/mpeg',html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css',jpg:'image/jpeg'};
const profiles = cloud ? {personal:null,friend:null} : {personal:new Auction('personal'),friend:new Auction('friend')};
if(cloud)assets['/kadr-heauc.zip']='kadr-heauc.zip';
mime.zip='application/zip';
const budgets=new Map();
function allow(req,route) {
  const ip=req.headers['x-forwarded-for']?.split(',').pop().trim()||req.socket?.remoteAddress||'unknown';
  const minute=Math.floor(Date.now()/60000);
  const key=ip+'|'+route;
  const limit=route==='/api/ratings'?240:route==='/api/club/list'?90:route==='/api/heauc/lots'?8:25;
  if(budgets.size>=5000) for(const [k,b] of budgets) if(b.minute!==minute)budgets.delete(k);
  if(!budgets.has(key) && budgets.size>=5000)return false;
  if(budgets.get(key)?.minute!==minute)budgets.set(key,{minute,used:0});
  return ++budgets.get(key).used<=limit;
}
const categories={movie:['movie'],series:['tv-series'],anime:['anime'],cartoon:['cartoon','animated-series']};
const ttl=Number(process.env.CARD_TTL_HOURS||5);
const region=process.env.WATCH_REGION || 'RU';
const validYear=y=>Number.isInteger(y) && y>=1980 && y<=2027;
const safeImage=value=>typeof value==='string' && /^https:\/\//.test(value) ? value : '';
function movieQuery({kind,from,to}) {
  if (!Object.hasOwn(categories,kind) || (from!=null && !validYear(from)) || (to!=null && !validYear(to)) ||
      (from && to && from>to)) throw new Error('Проверь фильтры.');
  const endpoint=process.env.KP_API_URL;
  const url = new URL(!endpoint || endpoint==='https://api.kinopoisk.dev/v1.4/movie/random'
    ? 'https://api.poiskkino.dev/v1.5/movie/random' : endpoint);
  const p=url.searchParams;
  for (const type of categories[kind]) p.append('type',type);
  p.set('rating.kp','6-10');
  p.set('votes.kp','5000-10000000');
  for(const field of ['name','description','poster.url']) p.append('notNullFields',field);
  p.set('year',from!=null&&from===to?String(from):[from??1980,to??2027].join('-'));
  return url;
}

function readMovie(url) {
  const localAddress=(os.networkInterfaces().en0||[]).find(a=>a.family==='IPv4'&&!a.internal)?.address;
  return new Promise((resolve,reject)=>{
    const req=https.get(url,{localAddress,headers:{'X-API-KEY':process.env.KP_TOKEN},signal:AbortSignal.timeout(8500)},res=>{
      if(res.statusCode!==200){
        res.resume();
        reject(Object.assign(new Error('Ошибка каталога'),{upstreamStatus:res.statusCode}));
        return;
      }
      let data='';
      res.setEncoding('utf8');
      res.on('data',chunk=>{data+=chunk; if(data.length>5000000)req.destroy(new Error('Слишком большой ответ'));});
      res.on('error',reject);
      res.on('end',()=>{try{resolve(JSON.parse(data));}catch(e){reject(e);}});
    });
    req.on('error',reject);
  });
}

const searchMovies=require('./movie-search').createSearch(readMovie);

// Keep the full catalog available on one in five movie and series draws.
const excludeRussiaChance=0.8;
async function randomMovie(params){
  const url=movieQuery(params);
  if((params.kind!=='movie' && params.kind!=='series') || Math.random()>=excludeRussiaChance){
    return readMovie(url);
  }
  const filtered=new URL(url);
  filtered.searchParams.append('countries.name','!Россия');
  try{
    const movie=await readMovie(filtered);
    if(movie?.id)return movie;
  }catch(error){
    if(error.upstreamStatus!==404)throw error;
  }
  // A narrow year range can leave no matches. Keep the user's filters.
  return readMovie(url);
}

async function pick(params) {
  if(!process.env.KP_TOKEN) throw new Error('Нет ключа');
  const x=await randomMovie(params);
  if(!x.name || !x.id || !validYear(x.year) || x.year<(params.from??1980) || x.year>(params.to??2027)) throw new Error('Нет вариантов');
  const names=list=>[...new Set((list||[]).map(v=>v.name).filter(Boolean))].join(', ');
  return {id:x.id,title:x.name.trim(),year:x.year,series:!!x.isSeries,kind:params.kind,rating:x.rating?.kp?.toFixed(1),
    genres:names(x.genres?.slice(0,3)),countries:names(x.countries),desc:(x.description||'').slice(0,1600),
    duration:x.movieLength?x.movieLength+' мин':x.seriesLength?x.seriesLength+' мин / серия':'',
    image:safeImage(x.poster?.url||x.poster?.previewUrl),backdrop:safeImage(x.backdrop?.url)};
}

const watchCache=new Map();
async function findLink(title) {
  const known=region==='RU' && kinomigLinks.get(normalize(title));
  if(known) return {label:'Открыть на Киномиге',url:known};
  if(watchCache.has(title)) return watchCache.get(title);
  const browser=!cloud && region==='RU' ? await chromium.launch({timeout:4000}).catch(()=>null) : null;
  try {
    const result=await findWinnerWatchOptions(title,region,browser);
    const m=/^\[(.+)\]\((https:\/\/[^\s]+)\)/.exec(result);
    if(!m) return {message:result};
    const link={label:m[1],url:m[2]};
    if(watchCache.size>=100)watchCache.clear();
    watchCache.set(title,link);
    return link;
  } finally { await browser?.close().catch(()=>{}); }
}

async function handle(req,res) {
  const json=(status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj));};
  if(req.url==='/healthz' && ['GET','HEAD'].includes(req.method)){
    if(club&&process.env.CLUB_REDIS_URL){
      try{await club.read();}catch{return json(503,{ok:false});}
    }
    return json(200,{ok:true});
  }
  const hosts=cloud?[new URL(origin).host]:['127.0.0.1:'+port,'localhost:'+port];
  const expected=cloud?origin:'http://'+req.headers.host;
  if (!hosts.includes(req.headers.host) || (req.headers.origin && req.headers.origin!==expected) ||
    (req.headers['sec-fetch-site']==='cross-site' && req.method==='POST'))return json(403,{error:'Доступ запрещён.'});
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; media-src 'self' data:; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader('Referrer-Policy','same-origin');
  const url=new URL(req.url,origin);
  const route=url.pathname;
  if(cloud&&req.method==='GET'&&route==='/api/club/events')return listenToClub(res);
  if(cloud && req.method==='GET' && ['/auth/hepega',heauc.callbackPath].includes(route)){
    if(!allow(req,route))return json(429,{error:'Повтори через минуту.'});
    return heauc.authorize(req,res,url,origin);
  }
  if(cloud && req.method==='GET' && route==='/api/heauc/status')return json(200,heauc.status(req));
  if(req.method==='GET' && Object.hasOwn(assets,route)){
    const name=assets[route];
    let bytes=name==='oink.mp3'?await require('./web/oink-source').readOink():await fs.readFile(path.join(__dirname,'web',name));
    if(name==='index.html'){
      const clip=await embeddedOink;
      if(clip)bytes=bytes.toString().replace('src="oink.mp3"','src="'+clip+'"');
    }
    if(name.endsWith('.zip'))res.setHeader('Content-Disposition','attachment; filename="kadr-heauc.zip"');
    res.writeHead(200,{'Content-Type':mime[name.split('.').pop()],'Cache-Control':(name.endsWith('.jpg')||name.endsWith('.mp3'))?'private, max-age=3600':'no-cache'});
    return res.end(bytes);
  }
  const profile=url.searchParams.get('profile')||'personal';
  if(!Object.hasOwn(profiles,profile))return json(400,{error:'Неизвестный профиль'});
  const auction=profiles[profile];
  if(req.method==='GET' && route==='/api/status') return json(200,cloud?{cloud:true,ttl}:{...auction.status(),ttl});
  if(req.method!=='POST' || req.headers['content-type']!=='application/json' || !req.headers.origin) return json(404,{error:'Нет такой страницы'});
  let body='';
  req.setEncoding('utf8');
  for await (const chunk of req){body+=chunk;if(body.length>(route==='/api/ratings'?6000000:12000))return json(413,{error:'Слишком большой запрос'});}
  let input;
  try {input=JSON.parse(body);}catch{return json(400,{error:'Неверный запрос'});}
  if(cloud && !allow(req,route))
    return json(429,{error:'Слишком много запросов. Повтори через минуту.'});
  if(route==='/api/ratings'||(cloud&&route==='/api/club/list')){
    try{
      if(route==='/api/club/list'){
        const {room,signature}=await club.edit(profile,input);
        return json(200,{room,signature});
      }
      const result=cloud?await club.sync(input):syncScores(input);
      return result?json(200,result):json(400,{error:'Проверь данные журнала или его размер.'});
    }catch(error){
      return error.status?json(error.status,{error:error.message}):json(503,{error:'Нет связи с общим журналом.'});
    }
  }
  if(cloud&&route.startsWith('/api/heauc/')){
    try{
      const result=await heauc.run(req,res,route.slice('/api/heauc/'.length),input);
      if(result.winners?.length){
        try{
          const {room,signature}=await club.winners(result.winners);
          Object.assign(result,{room,signature});
        }catch{result.syncError=true;}
      }
      return json(200,result);
    }
    catch(e){return e.status?json(e.status,{error:e.message}):json(502,{error:'Не удалось получить ответ HeAuc.'});}
  }
  if(cloud && route==='/api/auction')return json(400,{error:'Розыгрыш доступен только на сайте HeAuc.'});
  if(route==='/api/search'){
    const query=typeof input?.query==='string'?input.query.trim().replace(/\s+/g,' '):'';
    if(!query||query.length>180)return json(400,{error:'Проверь название.'});
    if(process.env.KP_TOKEN){
      try{return json(200,{movies:await searchMovies(query)});}
      catch(error){
        if([403,429].includes(error.upstreamStatus))return json(503,{error:'Лимит каталога исчерпан. Доступны свои названия и сохранённые фильмы.'});
      }
    }
    return json(503,{error:'Каталог недоступен. Можно выбрать сохранённый фильм или ввести свой.'});
  }
  if(route==='/api/pick'){
    try{movieQuery(input);}catch{return json(400,{error:'Укажи годы с 1980 по 2027 и категорию.'});}
    try{return json(200,await pick(input));}catch(err){
      // Only expose known categories. Upstream errors can include credentials.
      const code=err.upstreamStatus;
      const messages={
        400:'Каталог отклонил параметры поиска.',
        401:'Каталог не принял ключ API.',
        403:'Каталог отказал серверу в доступе.',
        404:'Каталог не нашёл результат или страница API недоступна.',
        429:'Достигнут лимит запросов к каталогу.'
      };
      const error=code>=300 && code<400?'Каталог перенаправляет на другой адрес.':
        messages[code] || 'Каталог не ответил или ничего не найдено.';
      return json(503,{error});
    }
  }
  if(route==='/api/watch' && typeof input?.title==='string' && input.title.length<=300){
    return json(200,await findLink(input.title));
  }
  if(route==='/api/auction' && ['wheel','add','remove','clear'].includes(input?.action)){
    const {action,movie}=input;
    if(action==='add' && ((movie?.id!=null&&!Number.isSafeInteger(movie.id)) || typeof movie?.title!=='string' || !movie.title.trim() ||
        movie.title.length>250 || (movie.year && !validYear(movie.year))))return json(400,{error:'Некорректный лот'});
    try {
      if(action==='remove' && typeof input.title!=='string')return json(400,{error:'Укажи название.'});
      await auction.run(action,action==='remove'?input.title:movie);
      return json(200,auction.status());
    } catch(err){
      const message=/^[А-ЯЁ]/.test(err.message) ? err.message : 'Проверь окно Hepega и подключение к интернету. Действие не подтверждено.';
      return json(502,{error:message});
    }
  }
  return json(404,{error:'Не найдено'});
}

if(require.main===module){
  const openSite=()=>{
    console.log('Сайт «Свинопоиск» доступен по адресу '+origin);
    if(process.argv.includes('--open') && process.platform==='darwin'){
      execFile('/usr/bin/open',[origin],err=>{if(err)console.error('Открой адрес вручную в браузере.');});
    }
  };
  const server=http.createServer((req,res)=>handle(req,res).catch(()=>{res.writeHead(500);res.end();}));
  server.on('error',async err=>{
    if(err.code==='EADDRINUSE' && process.argv.includes('--open')){
      try{
        const response=await fetch(origin,{signal:AbortSignal.timeout(2000),redirect:'error'});
        if(response.ok && (await response.text()).includes('<title>Свинопоиск — что смотрим?</title>'))return openSite();
      }catch{}
    }
    console.error(err.code==='EADDRINUSE'? 'Порт занят. Проверь '+origin+' или измени WEB_PORT в .env.' : 'Ошибка запуска сайта: '+err.code);
    process.exitCode=1;
  });
  server.listen(port,cloud?'0.0.0.0':'127.0.0.1',openSite);
  for(const signal of ['SIGINT','SIGTERM']){
    process.once(signal,async()=>{
      for(const client of listeners)client.end();
      server.close();
      await Promise.allSettled(Object.values(profiles).map(p=>p?.browser?.close()));
      process.exit(0);
    });
  }
}
module.exports={handle,movieQuery};
