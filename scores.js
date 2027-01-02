'use strict';
const {createHash,randomUUID}=require('node:crypto');
const limits={items:3000,views:1000,comments:1500};
const emptyScores=()=>({version:randomUUID(),items:[],views:[],comments:[]});
const validTime=at=>Number.isSafeInteger(at)&&at>0&&at<=Date.now()+300000;
const validSlot=slot=>Number.isInteger(slot)&&slot>=0&&slot<5;

function parseMovie(m){
  if(typeof m?.title!=='string'||!m.title.trim()||m.title.length>180)return;
  const movie={title:m.title.trim().replace(/\s+/g,' ')};
  if(Number.isSafeInteger(m.id)&&m.id>0)movie.id=m.id;
  if(Number.isInteger(m.year)&&m.year>=1980&&m.year<=2027)movie.year=m.year;
  if(['movie','series','anime','cartoon'].includes(m.kind))movie.kind=m.kind;
  if(m.series===true)movie.series=true;
  if(Number.isInteger(m.art)&&m.art>=0&&m.art<=12)movie.art=m.art;
  return movie;
}
function parse(entry,kind){
  if(!entry||typeof entry!=='object')return;
  const {slot,at,key,score,year,id,proof,since}=entry;
  if(kind==='comments'){
    if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))return;
    if(proof!==undefined){
      if(typeof proof!=='string'||proof.length>64||createHash('sha256').update(proof).digest('hex')!==id)return;
      return {id,proof};
    }
  }
  if(!validTime(at)||typeof key!=='string'||!key.length||key.length>190)return;
  if(kind!=='views'&&!validSlot(slot))return;
  if(kind==='items'&&score===null)return {key,slot,at,score:null};
  if(kind==='views'&&year===null)return {key,at,year:null};
  const movie=parseMovie(entry.movie);
  if(!movie)return;
  const canonical=movie.title.toLowerCase().replace(/ё/g,'е')+(movie.year?' ('+movie.year+')':'');
  if(key!==canonical)return;
  if(kind==='comments'){
    if(typeof entry.text!=='string'||!entry.text.trim()||entry.text.length>500)return;
    return {key,slot,at,id,text:entry.text.trim(),movie};
  }
  if(kind==='views'){
    if(!Number.isInteger(year)||year<1980||year>new Date(Date.now()+10800000).getUTCFullYear())return;
    return {key,at,year,movie};
  }
  if(!Number.isFinite(score)||!Number.isInteger(score*2)||score<1||score>10)return;
  return {key,slot,at,score,movie,since:validTime(since)&&since<=at?since:at};
}

function mergeScores(journal,input){
  if(!Array.isArray(input?.items))return;
  const next={};
  let changed=false;
  for(const kind of Object.keys(limits)){
    const list=input[kind]===undefined?[]:input[kind];
    if(!Array.isArray(list)||list.length>limits[kind])return;
    const keyOf=x=>kind==='items'?x.key+':'+x.slot:kind==='views'?x.key:x.id;
    const records=next[kind]=new Map(journal[kind].map(x=>[keyOf(x),x]));
    for(const raw of list){
      const entry=parse(raw,kind);
      if(!entry)return;
      const id=keyOf(entry);
      const prev=records.get(id);
      // Comments are immutable. Only the browser with the original proof
      // can issue a deletion, which outlives all stale replicas.
      if(prev){
        if(kind==='comments'){
          if(prev.proof||!entry.proof)continue;
        }else if(prev.at>entry.at||prev.at===entry.at&&
          !(entry.score===null&&prev.score!==null||entry.year===null&&prev.year!==null))continue;
      }
      records.set(id,entry);changed=true;
    }
    if(records.size>limits[kind])return;
  }
  if(!changed)return journal;
  return {...journal,version:randomUUID(),items:[...next.items.values()],views:[...next.views.values()],comments:[...next.comments.values()]};
}
let local=emptyScores();
function syncScores(input){
  if(typeof input?.version==='string'&&input.items===undefined)return {version:local.version};
  const result=mergeScores(local,input);
  if(result)local=result;
  return result;
}
module.exports={syncScores,mergeScores,emptyScores,parseMovie};
