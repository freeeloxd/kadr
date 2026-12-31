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
  const draw = document.querySelector('a[href*="/auc/draw/"]')?.pathname || '';
  const dialog = [...document.querySelectorAll('div')].some(el =>
    !el.childElementCount && el.textContent.includes('Победитель розыгрыша') && el.getClientRects().length);
  return { title, draw, dialog };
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

// Each hosted draw uses a fresh guest session, never a shared signed-in profile.
async function guestDraw(titles, launch=()=>chromium.launch({headless:true,timeout:15000})) {
  const browser=await launch();
  const timer=setTimeout(()=>browser.close().catch(()=>{}),95000);
  try {
    const page=await browser.newPage({locale:'ru-RU',viewport:{width:1440,height:950}});
    page.setDefaultTimeout(10000);
    await page.goto(HOME,{waitUntil:'domcontentloaded',timeout:25000});
    for (const title of titles) await submitLot(page,title);
    await page.getByRole('link',{name:'Колесо',exact:true}).click();
    await page.waitForURL(HOME+'/wheel',{waitUntil:'commit'});
    const duration=page.getByRole('textbox',{name:'',exact:true}).first();
    await duration.fill('5');
    await duration.press('Tab');
    await page.getByRole('button',{name:'Крутить!',exact:true}).click();
    await page.getByText('★ Победитель розыгрыша ★',{exact:true}).waitFor({timeout:60000});
    const result=await page.evaluate(readWinner);
    if (!result || !titles.includes(result.title)) throw new Error('Не удалось проверить результат Hepega.');
    return result.title;
  } finally {clearTimeout(timer);await browser.close();}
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
    if (!this.context) {
      const options = { headless:false, viewport:null, locale:'ru-RU' };
      if (process.env.HEPEGA_BROWSER_PATH) options.executablePath = process.env.HEPEGA_BROWSER_PATH;
      else if (process.platform === 'darwin' && fs.existsSync('/Applications/Google Chrome.app')) options.channel='chrome';
      fs.mkdirSync(DATA,{recursive:true,mode:0o700});
      const context = await chromium.launchPersistentContext(path.join(DATA,'browser-'+this.profile), options)
        .catch(() => { throw new Error('Не удалось открыть браузер. Установи Google Chrome или выполни npx playwright install chromium.'); });
      this.context = context;
      const timer = setInterval(()=>this.poll().catch(()=>{}), 500);
      context.on('close',()=>{ clearInterval(timer); this.context = null; });
    }
    let page = this.context.pages().find(p => this.isAuction(p));
    if (!page) {
      page = this.context.pages().find(p=>p.url()==='about:blank') || await this.context.newPage();
      await page.goto(HOME,{ waitUntil:'domcontentloaded', timeout:20000 });
    }
    await page.bringToFront();
    return page;
  }

  async poll() {
    if (this.polling || !this.context) return;
    this.polling = true;
    try {
      const page = this.context.pages().find(p=>this.isAuction(p) && new URL(p.url()).pathname === '/auc/wheel');
      if (!page) return;
      const result = await page.evaluate(readWinner);
      if (!result) { this.candidate = null; this.dialogOpen = false; return; }
      const key = result.draw + '/' + result.title;
      if (this.candidate !== key) { this.candidate=key; return; }
      // Без защищённого рандома у двух розыгрышей может не быть разных ссылок.
      const newDialog = result.dialog && this.dialogOpen === false && Date.now()-this.state.winners[0]?.time>1500;
      this.dialogOpen = result.dialog;
      if (this.state.winners[0]?.key === key && (result.draw || !newDialog)) return;
      const lot = this.state.lots.find(x=>x.title===result.title);
      this.state.winners.unshift({key, title:result.title, id:randomUUID(), time:Date.now(), movie:lot?.movie});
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
      const title = movie && movie.title + (movie.year ? ' (' + movie.year + ')' : '');
      if (action==='add' && this.state.lots.some(x=>x.title===title)) return;
      const page = await this.connect();
      page.setDefaultTimeout(7500);
      if (action==='open') return;
      if (action==='wheel') {
        await page.getByRole('link',{name:'Колесо',exact:true}).click();
        await page.waitForURL(HOME+'/wheel',{waitUntil:'commit'});
        return;
      }
      if (new URL(page.url()).pathname === '/auc/wheel') {
        const spinning=await page.getByRole('button',{name:/Ждём случайность|Остановить|Стоп|Крутится/}).count();
        if (spinning || !await page.getByRole('button',{name:'Крутить!',exact:true}).isEnabled().catch(()=>false)) {
          throw new Error('Дождись остановки колеса и вернись в раздел «Аукцион».');
        }
      }
      if (new URL(page.url()).pathname !== '/auc') {
        await page.getByRole('link',{name:'Аукцион',exact:true}).click();
      }
      await submitLot(page,title);
      this.state.lots.unshift({ title, movie, time:Date.now() });
      this.save();
    });
    this.queue = job.catch(()=>{});
    return job;
  }
}
module.exports = { Auction, readWinner, guestDraw };
