'use strict';
const KADR='https://kadr-freeeloxd.onrender.com';
const DESTINATION='https://hepega.com/auc';
const tabKey=id=>'import.'+id;
const storage=chrome.storage.session;

// Only the tab created on a trusted click can consume the pending list once.
// No movie names, account identifiers or credentials travel in the URL.
async function transfer(message,sender){
  if(!sender.tab||sender.frameId!==0)return;
  const source=new URL(sender.url);
  if(message.type==='prepare' && source.origin===KADR){
    const titles=message.titles;
    if(!Array.isArray(titles)||titles.length<2||titles.length>24||
       titles.some(t=>typeof t!=='string'||!t.trim()||t.length>260||/[\r\n]/.test(t))||
       new Set(titles).size!==titles.length)return;
    const tab=await chrome.tabs.create({url:'about:blank',active:true});
    const key=tabKey(tab.id);
    try{
      await storage.set({[key]:{titles,expires:Date.now()+90000}});
      await chrome.tabs.update(tab.id,{url:DESTINATION});
      return {ok:true};
    }catch(e){await storage.remove(key);throw e;}
  }
  if(message.type==='consume' && [DESTINATION,DESTINATION+'/'].includes(source.href)){
    const key=tabKey(sender.tab.id);
    const record=(await storage.get(key))[key];
    if(!record)return;
    await storage.remove(key);
    if(record.expires>Date.now())return {titles:record.titles};
  }
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  transfer(message,sender).then(result=>reply(result||null),()=>reply(null));
  return true;
});
chrome.tabs.onRemoved.addListener(id=>storage.remove(tabKey(id)));
