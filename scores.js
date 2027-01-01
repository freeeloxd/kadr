'use strict';
// Each participating browser stores a replica, including removed scores.
// The free Render service can rebuild its in-memory copy after a restart.
let scores=new Map();

function parse(entry){
  if(!entry||!Number.isInteger(entry.slot)||entry.slot<0||entry.slot>4||
     !Number.isSafeInteger(entry.at)||entry.at<=0||entry.at>Date.now()+300000||
     typeof entry.key!=='string'||!entry.key.length||entry.key.length>190)return;
  const {slot,at,key}=entry;
  if(entry.score===null)return {key,slot,at,score:null};
  const {score,movie:m}=entry;
  if(!Number.isFinite(score)||!Number.isInteger(score*2)||score<1||score>10||
     typeof m?.title!=='string'||!m.title.trim()||m.title.length>180)return;
  const movie={title:m.title.trim()};
  if(Number.isSafeInteger(m.id)&&m.id>0)movie.id=m.id;
  if(Number.isInteger(m.year)&&m.year>=1980&&m.year<=2027)movie.year=m.year;
  if(['movie','series','anime','cartoon'].includes(m.kind))movie.kind=m.kind;
  if(m.series===true)movie.series=true;
  if(Number.isInteger(m.art)&&m.art>=0&&m.art<=12)movie.art=m.art;
  return {key,slot,at,score,movie};
}
function syncScores(input){
  if(!Array.isArray(input?.items)||input.items.length>1500)return;
  const items=input.items.map(parse);
  if(items.some(x=>!x))return;
  const records=new Map(scores);
  for(const entry of items){
    const id=entry.key+':'+entry.slot;
    const prev=records.get(id);
    if(!prev||prev.at<entry.at||(prev.at===entry.at&&entry.score===null))records.set(id,entry);
  }
  if(records.size>1500)return;
  scores=records;
  return {items:[...records.values()]};
}
module.exports={syncScores};
