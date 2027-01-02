'use strict';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(get,timeout=15000){
  const limit=Date.now()+timeout;
  do{
    const result=get();
    if(result)return result;
    await delay(120);
  }while(Date.now()<limit);
  throw new Error('Время ожидания истекло');
}
const clean=s=>s.trim().replace(/\s+/g,' ').toLowerCase();
const rows=()=>Array.from(document.querySelectorAll('button[title="Удалить"]'),b=>b.parentElement.parentElement);
function matchesTitle(row,title){
  return row.innerText.split('\n').some(line=>clean(line)===clean(title));
}
function setField(input,value){
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new Event('change',{bubbles:true}));
}
async function importList(titles){
  const name=()=>document.getElementById('lot-name'),amount=()=>document.getElementById('lot-amount');
  const submit=()=>Array.from(document.querySelectorAll('button')).find(b=>b.innerText.trim()==='Лот');
  const wheel=()=>document.querySelector('a[href="/auc/wheel"]');
  await waitFor(()=>name()&&amount()&&submit()&&wheel());
  await waitFor(()=>rows().length||/Лотов (пока )?нет/.test(document.body.innerText));
  const existing=rows();
  const extra=existing.filter(r=>!titles.some(t=>matchesTitle(r,t)));
  if(extra.length&&!confirm('В HeAuc уже есть другие лоты ('+extra.length+'). Они тоже попадут в розыгрыш. Добавить недостающие фильмы? Для отдельного розыгрыша нажми «Отмена» и сначала заверши текущий аукцион.'))return;
  for(const title of titles){
    if(rows().some(row=>matchesTitle(row,title)))continue;
    if(name().value||amount().value)throw new Error('В форме есть несохранённый лот');
    const before=rows().length;
    setField(name(),title);setField(amount(),'1');
    await waitFor(()=>submit()&&!submit().disabled&&name().value===title&&amount().value==='1');
    submit().click();
    await waitFor(()=>rows().length===before+1&&!name().value&&!amount().value);
  }
  await waitFor(()=>titles.every(t=>rows().some(row=>matchesTitle(row,t))));
  wheel().click();
}
chrome.runtime.sendMessage({type:'consume'}).then(data=>{
  if(data?.titles)return importList(data.titles);
}).catch(()=>alert('Свинопоиск не смог подтвердить все лоты. Проверь список в HeAuc. Уже добавленные варианты сохранятся.'));
