const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=name=>fs.readFileSync(require.resolve('../extension/'+name+'.js'),'utf8');
test('Расширение передаёт названия только во вкладку HeAuc, один раз и без данных в URL',async()=>{
  const memory=new Map(),tabs=[];
  const storage={
    set:async object=>Object.entries(object).forEach(([k,v])=>memory.set(k,v)),
    get:async k=>({[k]:memory.get(k)}),remove:async k=>memory.delete(k)
  };
  const ctx={URL,chrome:{storage:{session:storage},tabs:{
    create:async()=>({id:3}),update:async(id,data)=>tabs.push(data.url),onRemoved:{addListener(){}}
  },runtime:{onMessage:{addListener(){}}}}};
  vm.runInNewContext(script('worker'),ctx);
  const kadr={tab:{id:1},url:'https://kadr-freeeloxd.onrender.com/#wheel',frameId:0};
  const page={tab:{id:3},url:'https://hepega.com/auc',frameId:0};
  const message={type:'prepare',titles:['Один (2001)','Два (2002)']};
  const read={type:'consume'};
  assert.equal(await ctx.transfer(message,{...kadr,url:'https://example.com/'}),undefined);
  assert.equal(await ctx.transfer({...message,titles:['А','А']},kadr),undefined);
  assert.equal((await ctx.transfer(message,kadr)).ok,true);
  assert.deepEqual(tabs,[page.url]);
  assert.equal(await ctx.transfer(read,{...page,tab:{id:2}}),undefined);
  assert.equal(await ctx.transfer(read,{...page,url:'https://example.com/'}),undefined);
  assert.deepEqual((await ctx.transfer(read,page)).titles,message.titles);
  assert.equal(await ctx.transfer(read,page),undefined);
});
test('HeAuc получает только недостающие варианты и открывает страницу колеса',async()=>{
  const rows=[{innerText:'1\n#1\nПервый (2010)\n1\n100%'}];
  let wheel=0,permit=false;
  class Input{
    set value(v){this.val=v;}
    get value(){return this.val||'';}
    dispatchEvent(){}
  }
  const fields={'lot-name':new Input(),'lot-amount':new Input()};
  const button={innerText:'Лот',click(){
    assert.equal(fields['lot-amount'].value,'1');
    rows.push({innerText:fields['lot-name'].value});
    fields['lot-name'].value='';fields['lot-amount'].value='';
  }};
  const ctx={setTimeout,HTMLInputElement:Input,Event,confirm:()=>permit,
    chrome:{runtime:{sendMessage:async()=>null}},
    document:{getElementById:id=>fields[id],querySelectorAll:s=>s==='button'?[button]:rows.map(row=>({parentElement:{parentElement:row}})),
      querySelector:s=>s.includes('/auc/wheel')?{click:()=>wheel++}:null}
  };
  vm.runInNewContext(script('heauc'),ctx);
  const titles=['Первый (2010)','Второй (2015)'];
  await ctx.importList(titles);
  assert.equal(wheel,1);
  assert.equal(rows.length,2);
  assert.equal(rows[1].innerText,titles[1]);
  await ctx.importList(titles);
  assert.equal(rows.length,2);
  assert.equal(wheel,2);
  await ctx.importList(['А','Б']);
  assert.equal(wheel,2);
  assert.equal(rows.length,2);
});
