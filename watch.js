const { setTimeout: delay } = require('node:timers/promises');

const normalize = (value) => value?.normalize('NFKC').toLocaleLowerCase('ru').replaceAll('ё', 'е').trim();

// Карточки, проверенные вручную по названию и году.
const kinomigLinks = new Map([
  ['о моем перерождении в слизь (2018)', 'https://kinomig.tv/anime/524-o-moem-pererozhdenii-v-sliz-2018.html'],
]);

async function findWinnerWatchOptions(title, region, browser) {
  const catalog = watchOptions(title, region).catch(() => 'Сейчас не удалось проверить бесплатный просмотр.');
  const searches = [];
  if (region === 'RU') {
    searches.push(findRutube(title));
    if (browser?.isConnected()) searches.push(findKinomig(browser, title));
  }
  searches.push(catalog.then((result) => result.startsWith('[') ? result : null));
  return Promise.any(searches.map(async (search) => {
    const result = await search;
    if (!result) throw new Error('Ссылка не найдена');
    return result;
  })).catch(() => catalog);
}

async function findKinomig(browser, title) {
  const origin = 'https://kinomig.tv';
  const yearMatch = title.match(/\s*\((\d{4})\)$/);
  const query = yearMatch ? title.slice(0, yearMatch.index).trim() : title;
  const page = await browser.newPage({ locale: 'ru-RU' });
  try {
    const response = await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 6000 });
    if (!response?.ok()) throw new Error('Киномиг HTTP ' + response?.status());
    const search = page.locator('input[type="search"], input[name="story"], input[placeholder*="Поиск"], input[placeholder*="Найти"]').filter({ visible: true }).first();
    await search.fill(query, { timeout: 3000 });
    await search.press('Enter', { timeout: 3000 });
    const cards = page.locator('a[href*=".html"]');
    const matches = new Set();
    const deadline = Date.now() + 4000;
    do {
      const links = await cards.evaluateAll((anchors) => anchors.map((anchor) => ({
        url: anchor.href,
        labels: [
          anchor.innerText,
          anchor.getAttribute('title'),
          anchor.getAttribute('aria-label'),
          anchor.querySelector('img')?.alt,
          anchor.querySelector('h2, h3, h4')?.textContent,
        ],
      }))).catch(() => []);
      matches.clear();
      for (const { url, labels } of links) {
        const candidate = new URL(url);
        const year = candidate.pathname.match(/-(\d{4})\.html$/)?.[1];
        if (candidate.origin !== origin || !/\/\d+-[^/]+\.html$/.test(candidate.pathname)) continue;
        if (yearMatch && year && year !== yearMatch[1]) continue;
        const named = labels.some((label) => {
          if (!label) return false;
          const name = label.trim().split('\n')[0].replace(/\s+\(\d{4}\)$/, '');
          return [label, name].some((value) => normalize(value) === normalize(query));
        });
        if (named) matches.add(candidate.origin + candidate.pathname);
      }
      if (matches.size) break;
      await delay(250);
    } while (Date.now() < deadline && !page.isClosed());
    if (matches.size !== 1) return null;
    const [link] = matches;
    const card = await page.goto(link, { waitUntil: 'domcontentloaded', timeout: 6000 });
    if (!card?.ok() || page.url() !== link) return null;
    const heading = await page.locator('h1').first().textContent({ timeout: 3000 });
    if (![heading, heading?.replace(/\s+\(\d{4}\)$/, '')].some((value) =>
      normalize(value) === normalize(query))) return null;
    if (yearMatch && !link.endsWith('-' + yearMatch[1] + '.html')) {
      const metadata = await page.locator('meta[property="og:title"], meta[name="title"], head title')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('content') || node.textContent));
      if (![heading, ...metadata].some((value) => new RegExp('\\b' + yearMatch[1] + '\\b').test(value))) {
        return null;
      }
    }
    return '[Открыть на Киномиге](' + link + ')';
  } finally {
    await page.close().catch(() => {});
  }
}

async function findRutube(title) {
  const match = title.match(/^(.+?)\s+\((\d{4})\)$/);
  if (!match) return null;
  const [, name, year] = match;
  const url = new URL('https://rutube.ru/api/search/video/');
  url.search = new URLSearchParams({ query: name + ' ' + year, format: 'json' });
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('RUTUBE HTTP ' + response.status);
  const { results } = await response.json();
  for (const video of results ?? []) {
    if (!/^[a-f0-9]{32}$/.test(video.id) || video.is_hidden || video.is_paid ||
        video.duration < 600 || !Number.isFinite(video.duration)) continue;
    const label = normalize(video.title);
    const prefix = normalize(name);
    if (!label?.startsWith(prefix)) continue;
    const suffix = label.slice(prefix.length).trim();
    const episode = /^1 сезон 1 серия\s*\([^)]*\b(\d{4})\)$/u.exec(suffix);
    if (episode?.[1] !== year) continue;
    return '[Открыть первую серию на RUTUBE](https://rutube.ru/video/' + video.id + '/)';
  }
  return null;
}

async function isAvailable(offer) {
  try {
    const response = await fetch(offer.url, {
      headers: { 'Accept-Language': 'ru-RU,ru;q=0.9' },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const page = new URL(response.url);
    if (page.protocol !== 'https:' || page.pathname === '/') return false;
    const html = await response.text();
    return !/этот (фильм|сериал) (пока )?недоступен|недоступ[её]н в вашем регионе|видео (было )?удалено|доступно только по подписке/i.test(html);
  } catch {
    return false;
  }
}

async function watchOptions(title, region) {
  const yearMatch = title.match(/\s*\((\d{4})\)$/);
  const query = yearMatch ? title.slice(0, yearMatch.index).trim() : title;
  const response = await fetch('https://apis.justwatch.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: `query WatchOffers($country: Country!, $filter: TitleFilter) {
        popularTitles(country: $country, first: 20, filter: $filter) {
          edges {
            node {
              ... on MovieOrShow {
                content(country: $country, language: ru) { title originalReleaseYear }
                offers(country: $country, platform: WEB) {
                  monetizationType
                  presentationType
                  standardWebURL
                  package { clearName }
                }
              }
            }
          }
        }
      }`,
      variables: { country: region, filter: { searchQuery: query } },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Каталог просмотра HTTP ' + response.status);
  const { data, errors } = await response.json();
  if (errors?.length || !data?.popularTitles?.edges) throw new Error('Каталог просмотра вернул ошибку');

  const matches = data.popularTitles.edges.map(({ node }) => node).filter(({ content }) =>
    normalize(content?.title) === normalize(query) &&
    (!yearMatch || Number(yearMatch[1]) === content.originalReleaseYear)
  );
  if (matches.length > 1) return 'Нашлось несколько произведений с этим названием. Добавьте год к названию лота для точного поиска.';

  const offers = (matches[0]?.offers ?? []).flatMap((offer) => {
    if (!['FREE', 'ADS'].includes(offer.monetizationType) || !offer.package?.clearName) return [];
    try {
      const url = new URL(offer.standardWebURL);
      if (url.protocol !== 'https:' || url.username || url.password ||
          /(^|\.)justwatch\.com$/i.test(url.hostname)) return [];
      return [{ ...offer, url: url.href }];
    } catch {
      return [];
    }
  });
  const quality = ['SD', 'HD', '_4K'];
  offers.sort((a, b) =>
    Number(b.monetizationType === 'FREE') - Number(a.monetizationType === 'FREE') ||
    quality.indexOf(b.presentationType) - quality.indexOf(a.presentationType)
  );
  const unique = new Map();
  for (const offer of offers) {
    if (!unique.has(offer.url)) unique.set(offer.url, offer);
    if (unique.size === 5) break;
  }
  const candidates = [...unique.values()];
  const available = await Promise.all(candidates.map(isAvailable));
  const best = candidates.find((_, index) => available[index]);
  if (!best) return 'Прямых ссылок на бесплатный просмотр в этом регионе не найдено.';
  const label = best.monetizationType === 'FREE' ? 'Смотреть бесплатно' : 'Смотреть бесплатно с рекламой';
  const url = best.url.replaceAll('(', '%28').replaceAll(')', '%29');
  return '[' + label + ' на ' + best.package.clearName.replace(/[\[\]()*_~|>`]/g, char => '\\' + char) + '](' + url + ')\nДанные о доступности · JustWatch';
}

module.exports = { normalize, kinomigLinks, findWinnerWatchOptions, watchOptions, findKinomig, findRutube };
