const { normalize, kinomigLinks, findWinnerWatchOptions, watchOptions, findKinomig, findRutube } = require('./watch');
const { EmbedBuilder, escapeMarkdown } = require('discord.js');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const POLL_MS = 500;
const RELOAD_MS = 15000;
const OUTBOX_FILE = path.join(__dirname, 'pointauc-pending.json');

function readWheel() {
  const counter = [...document.querySelectorAll('p')].find((node) =>
    /^Участников в колесе\s*[-–:]\s*\d+$/.test(node.textContent.trim())
  );
  if (!counter) return null;

  const count = Number(counter.textContent.match(/\d+\s*$/)[0]);
  const row = counter.parentElement.querySelector('[class*="_item_"]');
  const name = row?.querySelector('[class*="_name_"]')?.textContent.trim();
  const chance = row?.querySelector('[class*="_chance_"]')?.textContent.trim();
  const heading = document.querySelector('.base-wheel-wrapper h2[class*="_wheelTarget_"]');
  const winner = count === 1 && name && /^100(?:[.,]0+)?\s*%$/.test(chance ?? '') &&
    heading?.getClientRects().length && heading.textContent.trim() === name ? name : null;
  return { count, winner };
}

function winnerDetector(publish) {
  let armed = false;
  let candidate = null;
  return async (state) => {
    if (!state) return;
    if (state.count > 1) armed = true;
    if (!state.count) armed = false;
    const winner = armed ? state.winner : null;
    if (winner && candidate === winner) {
      await publish(winner);
      armed = false;
      candidate = null;
    } else {
      candidate = winner;
    }
  };
}

function startPointaucWinner(client, { overlayUrl, channelId, region }) {
  if (!channelId) return;
  let pending = [];
  try {
    pending = JSON.parse(fs.readFileSync(OUTBOX_FILE, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Не удалось прочитать очередь победителей Pointauc:', error.code || error.name);
      return;
    }
  }

  function savePending(items) {
    const temp = OUTBOX_FILE + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(items), { mode: 0o600 });
    fs.renameSync(temp, OUTBOX_FILE);
    pending = items;
  }

  let overlayBrowser;
  let sending = false;
  let lastError;
  async function publishPending() {
    if (sending || !pending.length) return;
    sending = true;
    try {
      const channel = await client.channels.fetch(channelId, { force: true });
      if (!channel?.isSendable()) throw new Error('Канал не принимает сообщения бота');
      while (pending.length) {
        const { title, nonce, messageId } = pending[0];
        const heading = '**' + escapeMarkdown(title).slice(0, 1000) + '**';
        const knownLink = region === 'RU' && kinomigLinks.get(normalize(title));
        const knownOptions = knownLink ? '[Открыть на Киномиге](' + knownLink + ')' : null;
        const embed = new EmbedBuilder()
          .setTitle('🏆 Победитель Pointauc')
          .setDescription(heading + '\n\n' + (knownOptions ?? 'Ищу ссылку для просмотра…'));
        if (!messageId) {
          const message = await channel.send({
            nonce,
            enforceNonce: true,
            embeds: [embed],
            allowedMentions: { parse: [] },
          });
          savePending([{ ...pending[0], messageId: message.id }, ...pending.slice(1)]);
        }
        if (!knownOptions || messageId) {
          const options = knownOptions ?? await findWinnerWatchOptions(title, region, overlayBrowser);
          await channel.messages.edit(pending[0].messageId, {
            embeds: [embed.setDescription(heading + '\n\n' + options)],
          });
        }
        savePending(pending.slice(1));
      }
      lastError = undefined;
    } catch (error) {
      const code = error.code || error.message;
      if (code !== lastError) {
        lastError = code;
        const help = [50001, 50013].includes(Number(code))
          ? ' Проверь установку бота на сервер и права «Просматривать канал», «Отправлять сообщения» и «Встраивать ссылки».'
          : '';
        console.error(`Pointauc: победитель сохранён. Не удалось отправить в канал ${channelId} (${code}).${help}`);
      }
    } finally {
      sending = false;
    }
  }

  async function monitor(url, signal) {
    const detect = winnerDetector(async (title) => {
      savePending([...pending, { title, nonce: randomBytes(12).toString('hex') }]);
      void publishPending();
    });
    while (!signal.aborted) {
      let browser;
      const close = () => browser?.close().catch(() => {});
      try {
        const { chromium } = require('playwright');
        browser = await chromium.launch({ executablePath: process.env.POINTAUC_BROWSER_PATH || undefined });
        if (signal.aborted) return;
        overlayBrowser = browser;
        signal.addEventListener('abort', close, { once: true });
        const page = await browser.newPage({ locale: 'ru-RU' });
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
        let lastReload = Date.now();
        let hasData = false;
        if (!signal.aborted) console.log('Оверлей Pointauc открыт. Для получения данных открой колесо выбранного аккаунта.');
        while (!signal.aborted && !page.isClosed()) {
          if (Date.now() - lastReload >= RELOAD_MS) {
            await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
            lastReload = Date.now();
          }
          const state = await page.evaluate(readWheel);
          if (signal.aborted) return;
          if (state && !hasData) {
            hasData = true;
            console.log('Оверлей Pointauc получает данные колеса.');
          }
          await detect(state).catch((error) => {
            console.error('Не удалось сохранить победителя Pointauc:', error.code || error.name);
          });
          await delay(POLL_MS, undefined, { signal });
        }
      } catch (error) {
        // Ошибки навигации могут содержать ссылку с токеном.
        if (!signal.aborted) console.error('Не удалось прочитать оверлей Pointauc:', error.name);
      } finally {
        if (overlayBrowser === browser) overlayBrowser = undefined;
        signal.removeEventListener('abort', close);
        await close();
      }
      await delay(RELOAD_MS, undefined, { signal }).catch(() => {});
    }
  }

  let controller;
  function setOverlay(url) {
    controller?.abort();
    if (!url) return;
    controller = new AbortController();
    void monitor(url, controller.signal);
  }

  void publishPending();
  setInterval(publishPending, 15000);
  setOverlay(overlayUrl);
  return setOverlay;
}

module.exports = { startPointaucWinner, readWheel, winnerDetector, watchOptions, findKinomig, findRutube };
