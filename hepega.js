const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');

const HOME = 'https://hepega.com/auc';
const DATA = path.join(__dirname, '.web-data');

function readWinner() {
  const marker = [...document.querySelectorAll('span')].find(el =>
    el.textContent.trim() === 'Победа' && el.getClientRects().length && el.parentElement.textContent.includes('%'));
  const title = marker?.previousElementSibling?.textContent.trim();
  if (!title) return null;
  const link = document.querySelector('a[href*="/auc/draw/"]');
  const draw = link?.pathname || '';
  const dialog = [...document.querySelectorAll('div')].some(el =>
    !el.childElementCount && el.textContent.includes('Победитель розыгрыша') && el.getClientRects().length);
  const proof = link?.origin === 'https://hepega.com' && draw.startsWith('/auc/draw/') ? link.href : undefined;
  return { title, draw, dialog, proof };
}

async function submitLot(page,title){
  if (new URL(page.url()).origin !== 'https://hepega.com') throw new Error('Проверь адрес Hepega.');
  const name = page.locator('#lot-name'), amount = page.locator('#lot-amount');
  await name.waitFor();
  if (await name.inputValue() || await amount.inputValue()) throw new Error('В Hepega есть незаконченный лот. Сначала заверши его или очисти поля.');
  const rows = page.getByRole('button',{name:'Удалить',exact:true});
  const before = await rows.count();
  await name.fill(title);
  await amount.fill('1');
  await page.getByRole('button',{name:'Лот',exact:true}).click();
  await rows.nth(before).waitFor({state:'attached'}).catch(()=>{
    throw new Error('Не удалось подтвердить добавление. Проверь список в Hepega перед повтором.');
  });
}

async function loadGuestLots(page,titles){
  if(titles.length<3){
    for(const title of titles)await submitLot(page,title);
    return;
  }
  if(new URL(page.url()).origin!=='https://hepega.com')throw new Error('Проверь адрес Hepega.');
  const rows=page.getByRole('button',{name:'Удалить',exact:true});
  if(await rows.count())throw new Error('Гостевой аукцион уже содержит лоты.');
  await page.getByRole('button',{name:'Архив',exact:true}).click();
  const [chooser]=await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button',{name:'Загрузить',exact:true}).click()
  ]);
  const buffer=Buffer.from(titles.map(t=>t+' 1').join('\n'));
  await chooser.setFiles({name:'kadr.txt',mimeType:'text/plain',buffer});
  await rows.nth(titles.length-1).waitFor({state:'attached',timeout:45000});
  if(await rows.count()!==titles.length)throw new Error('Число лотов не совпало.');
  await page.getByRole('button',{name:'Закрыть',exact:true}).click();
}

class Auction {
  constructor(profile) {
    this.profile = profile;
    this.file = path.join(DATA, profile + '.json');
    this.state = { lots: [], winners: [] };
    try { this.state = JSON.parse(fs.readFileSync(this.file, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    this.queue = Promise.resolve();
  }

  save() {
    fs.mkdirSync(DATA, { recursive:true, mode:0o700 });
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.state), { mode:0o600 });
    fs.renameSync(this.file + '.tmp', this.file);
  }

  status() {
    return { ...this.state, connected: !!this.context?.pages().some(page => this.isAuction(page)) };
  }

  isAuction(page) {
    return /^https:\/\/hepega\.com\/auc(?:[/?#]|$)/.test(page.url());
  }

  async connect() {
    if(!this.browser?.isConnected()){
      const options={headless:false};
      if(process.env.HEPEGA_BROWSER_PATH)options.executablePath=process.env.HEPEGA_BROWSER_PATH;
      else if(process.platform==='darwin' && fs.existsSync('/Applications/Google Chrome.app'))options.channel='chrome';
      this.browser=await chromium.launch(options).catch(()=>{
        throw new Error('Не удалось открыть браузер. Установи Google Chrome или выполни npx playwright install chromium.');
      });
    }
    // A fresh guest context isolates this exact selection without clearing
    // anyone's existing auction or closing a previous draw.
    const context=await this.browser.newContext({locale:'ru-RU',viewport:null});
    const page=await context.newPage();
    page.on('close',()=>context.close().catch(()=>{}));
    try{
      await page.goto(HOME,{waitUntil:'domcontentloaded',timeout:30000});
      await page.bringToFront();
      return page;
    }catch(error){await context.close().catch(()=>{});throw error;}
  }

  track(context){
    this.context=context;
    this.candidate=null;
    clearInterval(this.timer);
    this.timer=setInterval(()=>this.poll().catch(()=>{}),500);
    context.on('close',()=>{
      if(this.context===context){clearInterval(this.timer);this.context=null;}
    });
  }

  async poll() {
    if (this.polling || !this.context) return;
    this.polling = true;
    try {
      const context=this.context; const page = context.pages().find(p=>this.isAuction(p) && new URL(p.url()).pathname === '/auc/wheel');
      if (!page) return;
      const result = await page.evaluate(readWinner);
      if(context!==this.context)return;
      if (!result) { this.candidate = null; this.dialogOpen = false; return; }
      const key = result.draw + '/' + result.title;
      if (this.candidate !== key) { this.candidate=key; return; }
      // Без защищённого рандома у двух розыгрышей может не быть разных ссылок.
      const newDialog = result.dialog && this.dialogOpen === false && Date.now()-this.state.winners[0]?.time>1500;
      this.dialogOpen = result.dialog;
      if (this.state.winners[0]?.key === key && (result.draw || !newDialog)) return;
      const lot = this.state.lots.find(x=>x.title===result.title);
      this.state.winners.unshift({key, title:result.title, proof:result.proof, id:randomUUID(), time:Date.now(), movie:lot?.movie});
      this.state.winners.length = Math.min(this.state.winners.length,100);
      this.save();
    } finally { this.polling=false; }
  }

  run(action, movie) {
    const job = this.queue.then(async()=>{
      if (action === 'clear') {
        this.state.lots = [];
        this.save();
        return;
      }
      if(action==='remove'){
        this.state.lots=this.state.lots.filter(lot=>lot.title!==movie);
        this.save();
        return;
      }
      if(action==='add'){
        const title=movie.title.trim().replace(/\s+/g,' ')+(movie.year?' ('+movie.year+')':'');
        if(this.state.lots.some(x=>(movie.id!=null&&x.movie?.id===movie.id)||x.title.toLowerCase()===title.toLowerCase()))return;
        if(this.state.lots.length>=24)throw new Error('В списке уже 24 варианта.');
        this.state.lots.unshift({title,movie,time:Date.now()});
        this.save();
        return;
      }
      if(action!=='wheel'||this.state.lots.length<2)throw new Error('Добавь как минимум два варианта.');
      const page=await this.connect();
      page.setDefaultTimeout(15000);
      await page.locator('#lot-name').waitFor();
      await loadGuestLots(page,this.state.lots.map(lot=>lot.title));
      await page.getByRole('link',{name:'Колесо',exact:true}).click();
      await page.waitForURL(HOME+'/wheel',{waitUntil:'commit'});
      await page.getByRole('button',{name:'Крутить!',exact:true}).waitFor();
      this.track(page.context());
    });
    this.queue=job.catch(()=>{});
    return job;
  }
}
module.exports={Auction,readWinner,loadGuestLots};
