'use strict';
// This script can only run on the production Kadr origin.
const openButton=document.getElementById('openWheel');
if(openButton){
  document.documentElement.dataset.kadrBridge='1';
  document.dispatchEvent(new Event('kadr-ready'));
  openButton.addEventListener('click',async event=>{
    if(!event.isTrusted||openButton.disabled||location.hash!=='#wheel')return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const status=document.getElementById('connection');
    const titles=Array.from(document.querySelectorAll('#lots .lot'),button=>button.dataset.title);
    openButton.disabled=true;
    try{
      const answer=await chrome.runtime.sendMessage({type:'prepare',titles});
      if(!answer?.ok)throw new Error();
      status.textContent='Проверь список в открывшейся вкладке HeAuc.';
    }catch{
      status.textContent='Не удалось открыть HeAuc. Обнови страницу или скачай список TXT.';
    }finally{openButton.disabled=false;}
  },true);
}
