'use strict';
const {randomBytes,createCipheriv,createDecipheriv,hkdfSync}=require('node:crypto');
const API='https://api.hepega.com/v1/';
const callbackPath='/auth/hepega/callback';
const clientId=process.env.HEPEGA_CLIENT_ID;
const secret=process.env.HEPEGA_CLIENT_SECRET;
const enabled=!!(clientId&&secret);
const key=enabled&&hkdfSync('sha256',secret,clientId,'kadr/heauc/session/v1',32);
const clean=s=>s.trim().replace(/\s+/g,' ').toLowerCase();
const failure=(status,message)=>Object.assign(new Error(message),{status});
const relog=()=>failure(401,'Подключи аккаунт HeAuc заново.');
function seal(data){
  const iv=randomBytes(12);
  const c=createCipheriv('aes-256-gcm',key,iv);
  const body=Buffer.concat([c.update(JSON.stringify(data),'utf8'),c.final()]);
  return Buffer.concat([iv,c.getAuthTag(),body]).toString('base64url');
}
function readCookie(req,name){
  try{
    const value=req.headers.cookie?.split(/;\s*/).find(s=>s.startsWith(name+'=')).slice(name.length+1);
    if(!value||!enabled)return null;
    const data=Buffer.from(value,'base64url');
    const dc=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
    dc.setAuthTag(data.subarray(12,28));
    const result=JSON.parse(Buffer.concat([dc.update(data.subarray(28)),dc.final()]).toString('utf8'));
    if(result.name===name&&result.until>Date.now())return result;
  }catch{}
  return null;
}
function setCookie(res,name,data,seconds=0){
  const value=data?seal({...data,name,until:Date.now()+seconds*1000}):'';
  if(value.length>3950)throw failure(502,'Слишком большой ответ авторизации HeAuc.');
  const cookies=res.getHeader('Set-Cookie')||[];
  res.setHeader('Set-Cookie',[...cookies,name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds]);
}
async function request(path,options){
  let r;
  try{r=await fetch(API+path,{...options,redirect:'error',signal:AbortSignal.timeout(12000)});}
  catch{throw failure(502,'HeAuc не отвечает. Проверь соединение и повтори позже.');}
  if(r.status===401)throw relog();
  if(r.status===403)throw failure(403,'Проверь права приложения и свою роль в лобби HeAuc.');
  if(r.status===429)throw failure(429,'Слишком много запросов. Повтори через минуту.');
  if(!r.ok)throw failure(502,'HeAuc не принял запрос. Проверь активный аукцион.');
  if(r.status===204)return {};
  return r.json();
}
async function exchange(res,params){
  const data=await request('oauth2/token',{method:'POST',body:new URLSearchParams({
    ...params,client_id:clientId,client_secret:secret
  })});
  if(!data.access_token)throw relog();
  const session={access:data.access_token,refresh:data.refresh_token||params.refresh_token,
    expires:Date.now()+(Number(data.expires_in)||21600)*1000};
  setCookie(res,'__Host-auc',session,30*86400);
  return session;
}
function status(req){
  return {available:enabled,connected:!!readCookie(req,'__Host-auc')};
}
async function authorize(req,res,url,origin){
  const redirect=location=>{
    res.writeHead(303,{'Cache-Control':'no-store','Referrer-Policy':'no-referrer',Location:location});
    res.end();
  };
  if(!enabled)return redirect('/#wheel');
  const redirect_uri=origin+callbackPath;
  if(url.pathname==='/auth/hepega'){
    const state=randomBytes(32).toString('base64url');
    const next=url.searchParams.get('next')==='history'?'history':'wheel';
    setCookie(res,'__Host-auc-state',{state,next},600);
    const params=new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri,scope:'heauc heauc:write',state});
    return redirect(API+'oauth2/authorize?'+params);
  }
  const pending=readCookie(req,'__Host-auc-state');
  setCookie(res,'__Host-auc-state',null);
  const code=url.searchParams.get('code');
  try{
    if(!pending||!code||pending.state!==url.searchParams.get('state'))throw relog();
    await exchange(res,{grant_type:'authorization_code',code,redirect_uri});
    return redirect('/?heauc=connected#'+pending.next);
  }catch{return redirect('/?heauc=failed#'+(pending?.next||'wheel'));}
}
function winners(data){
  if(!Array.isArray(data?.auctions))throw failure(502,'Не удалось прочитать историю HeAuc.');
  const unique=new Map();
  for(const a of data.auctions){
    const title=a?.winner?.name;
    if(!a?.id||typeof title!=='string'||!title.trim())continue;
    const time=Number(a.archivedAt)||Date.parse(a.archivedAt);
    if(!Number.isFinite(time))continue;
    unique.set(a.id,{id:'heauc:'+a.id,title:title.trim(),time});
  }
  return [...unique.values()].sort((a,b)=>b.time-a.time);
}
// In elimination mode every roll except the final one names a loser.
// Only use a winner explicitly identified by HeAuc, never roll order.
function wheelWinner(state){
  const auction=state?.auction;
  if(!auction?.id)return null;
  const lots=Array.isArray(state.lots)?state.lots:[];
  const winnerId=auction.wheelWinnerId??state.winner?.lotId;
  const flagged=lots.filter(lot=>lot?.isWinner===true);
  const winner=winnerId!=null?lots.find(lot=>lot?.id===winnerId):
    flagged.length===1?flagged[0]:null;
  const title=state.winner?.name||winner?.name;
  if(typeof title!=='string'||!title.trim())return null;
  return {id:'heauc:'+auction.id,title:title.trim(),live:true};
}

async function readHistory(call){
  const [history,current]=await Promise.allSettled([
    call('history?limit=50').then(winners),
    call('current?include=auction,lots').then(data=>{
      if(data?.state===undefined)throw failure(502,'Не удалось проверить текущее колесо.');
      return data.state;
    })
  ]);
  if(history.status==='rejected'&&current.status==='rejected')throw history.reason;
  for(const result of [history,current]){
    if(result.reason?.status===401)throw result.reason;
  }
  const archived=history.value||[];
  const live=wheelWinner(current.value);
  const response={winners:archived};
  if(live&&!archived.some(item=>item.id===live.id))response.winners=[live,...archived];
  if(current.value?.auction?.id&&!live)response.pending=true;
  if(current.status==='rejected')response.currentError=current.reason.message;
  if(history.status==='rejected')response.archiveError=history.reason.message;
  return response;
}
async function sendLots(titles,acceptExtras,call){
  if(!Array.isArray(titles)||titles.length<2||titles.length>24||
     titles.some(t=>typeof t!=='string'||!t.trim()||t.length>260||/[\r\n]/.test(t))||
     new Set(titles.map(clean)).size!==titles.length)throw failure(400,'Выбери от 2 до 24 разных вариантов.');
  const current=async()=>{
    const result=await call('current?include=auction,lots');
    if(result?.state===null)return [];
    if(!Array.isArray(result?.state?.lots))throw failure(502,'Не удалось проверить список HeAuc.');
    return result.state.lots.map(x=>clean(x.name));
  };
  const existing=await current();
  const wanted=titles.map(clean);
  const extras=existing.filter(title=>!wanted.includes(title));
  if(extras.length&&!acceptExtras)return {extras:extras.length};
  const lots=titles.filter(title=>!existing.includes(clean(title))).map(name=>({name,amount:1,percent:false}));
  if(lots.length){
    await call('lots',{lots,deduplicate:true});
    const actual=await current();
    if(!wanted.every(t=>actual.includes(t)))throw failure(502,'HeAuc не подтвердил все лоты. Проверь аукцион перед повтором.');
  }
  return {ok:true,added:lots.length};
}
async function run(req,res,action,input){
  if(action==='logout'){
    setCookie(res,'__Host-auc',null);
    return {ok:true};
  }
  let session=readCookie(req,'__Host-auc');
  if(!session)throw relog();
  if(Date.now()>session.expires-60000){
    if(!session.refresh)throw relog();
    session=await exchange(res,{grant_type:'refresh_token',refresh_token:session.refresh});
  }
  const call=(path,payload)=>request('public/heauc/'+path,{
    headers:{Authorization:'Bearer '+session.access,'Content-Type':'application/json'},
    method:payload?'POST':'GET',body:payload?JSON.stringify(payload):undefined
  });
  if(action==='history')return readHistory(call);
  if(action==='lots')return sendLots(input.titles,input.acceptExtras===true,call);
  throw failure(404,'Нет такого действия.');
}
module.exports={callbackPath,status,authorize,run,winners,sendLots,readHistory};
