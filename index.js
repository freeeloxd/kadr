const fs = require('fs');
const path = require('path');
const { setTimeout: delay } = require('node:timers/promises');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const https = require('https');
const os = require('os');
const { startPointaucWinner } = require('./pointauc-winner');
const {
  Client,
  Events,
  GatewayIntentBits,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  Routes,
  AttachmentBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');

const {
  DISCORD_TOKEN,
  KP_TOKEN,
  GUILD_ID,
  KP_API_URL,
  POINTAUC_TOKEN,
  POINTAUC_URL,
  POINTAUC_PERSONAL_TOKEN,
  POINTAUC_PERSONAL_OVERLAY_URL,
  POINTAUC_SWITCH_USER_ID,
  WHEEL_USER_IDS,
  WHEEL_URL,
  CARD_TTL_HOURS,
} = process.env;
if (!DISCORD_TOKEN || !KP_TOKEN) {
  console.error('Заполни DISCORD_TOKEN и KP_TOKEN в файле .env');
  process.exit(1);
}

// колесо на pointauc.com: кнопка «Добавить в колесо» работает, только если задан POINTAUC_TOKEN
const POINTAUC_BIDS_URL = POINTAUC_URL || 'https://pointauc.com/api/oshino/bids';
const WHEEL_COST = 1; // вес лота в колесе, у всех одинаковый
// через сколько часов карточки удаляются сами (0 = не удалять). По умолчанию 5
const ttlParsed = CARD_TTL_HOURS === undefined || CARD_TTL_HOURS === '' ? 5 : Number(CARD_TTL_HOURS);
const CARD_TTL_MS = (Number.isFinite(ttlParsed) && ttlParsed > 0 ? ttlParsed : 0) * 60 * 60 * 1000;
const CHANNELS_FILE = path.join(__dirname, 'channels.json');

const pointaucProfiles = {
  friend: {
    label: 'Слава',
    token: POINTAUC_TOKEN,
    overlayUrl: process.env.POINTAUC_OVERLAY_URL,
    wheelUrl: WHEEL_URL || 'https://pointauc.com/',
  },
  personal: {
    label: 'Я',
    token: POINTAUC_PERSONAL_TOKEN,
    overlayUrl: POINTAUC_PERSONAL_OVERLAY_URL,
    wheelUrl: 'https://pointauc.com/wheel',
  },
};
const canSwitchPointauc = Object.values(pointaucProfiles).every(({ token, overlayUrl }) => token && overlayUrl);
let activePointaucProfile = 'personal';
let setWinnerOverlay;

async function canManagePointauc(interaction) {
  const explicitOwner = POINTAUC_SWITCH_USER_ID?.trim();
  if (explicitOwner) return explicitOwner === interaction.user.id;
  const { client } = interaction;
  const application = client.application.owner ? client.application : await client.application.fetch();
  return (application.owner?.ownerId ?? application.owner?.id) === interaction.user.id;
}

// кому можно добавлять в колесо (Discord ID через запятую); пусто = всем
const wheelUsers = (WHEEL_USER_IDS || '').split(',').map((x) => x.trim()).filter(Boolean);
if (POINTAUC_TOKEN && wheelUsers.length === 0) {
  console.warn('WHEEL_USER_IDS не задан: добавлять в колесо сможет любой, у кого установлен бот.');
}

// адрес API можно поменять в .env (KP_API_URL), если сервис сменит домен
const KP_URL = KP_API_URL || 'https://api.kinopoisk.dev/v1.4/movie/random';

// категория -> название, эмодзи и типы на Кинопоиске
const CATEGORIES = {
  anime: { label: 'Аниме', emoji: '🎌', types: ['anime'] },
  movie: { label: 'Фильмы', emoji: '🎬', types: ['movie'] },
  series: { label: 'Сериалы', emoji: '📺', types: ['tv-series'] },
  cartoon: { label: 'Мультики', emoji: '🧸', types: ['cartoon', 'animated-series'] },
};
const ALL = Object.keys(CATEGORIES);

const MIN_YEAR = 1874;
const MAX_YEAR = 2050;
const defaultFilters = { selected: ALL, from: '', to: '' };
const kpAgent = new https.Agent({ keepAlive: true });

// Храним фильтры в кнопках Discord, чтобы они переживали перезапуск бота.
function filterId(action, { selected, from, to }) {
  return `${action}:${selected.join(',')}:${from}:${to}`;
}

function readFilters(customId) {
  if (!customId?.includes(':')) return defaultFilters;
  const [, categories, from, to] = customId.split(':');
  return { selected: categories.split(',').filter((key) => ALL.includes(key)), from, to };
}

const regionNames = new Intl.DisplayNames('ru', { type: 'region', fallback: 'none' });
const countryFlags = new Map();
for (const first of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  for (const second of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const name = regionNames.of(first + second);
    if (name) countryFlags.set(name, String.fromCodePoint(127397 + first.charCodeAt(0), 127397 + second.charCodeAt(0)));
  }
}
countryFlags.set('США', '🇺🇸');
countryFlags.set('Корея Южная', '🇰🇷');
countryFlags.set('Корея Северная', '🇰🇵');

// IPv4 домашнего Wi‑Fi. Туннель нужен Discord, а Кинопоиск с его адреса не отвечает.
function homeAddress() {
  const nets = os.networkInterfaces().en0 || [];
  const v4 = nets.find((n) => n.family === 'IPv4' && !n.internal);
  return v4 && v4.address;
}

function requestDirect(url, headers, redirects = 0) {
  const localAddress = homeAddress();
  if (!localAddress) return Promise.reject(new Error('На en0 нет IPv4-адреса'));
  return new Promise((resolve, reject) => {
    const req = https.get(url, { agent: kpAgent, headers, localAddress, timeout: 15000 }, (res) => {
      res.on('error', reject);
      const code = res.statusCode || 0;
      if ([301, 302, 307, 308].includes(code) && res.headers.location && redirects < 3) {
        res.resume();
        resolve(requestDirect(new URL(res.headers.location, url), headers, redirects + 1));
        return;
      }
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          ok: code >= 200 && code < 300,
          status: code,
          text: async () => text,
          json: async () => JSON.parse(text),
          buffer: async () => Buffer.concat(chunks),
        });
      });
    });
    req.on('timeout', () => req.destroy(new Error('Кинопоиск не ответил')));
    req.on('error', reject);
  });
}

async function pick(kind, { from, to }) {
  const p = new URLSearchParams();
  for (const t of CATEGORIES[kind].types) p.append('type', t);
  p.append('rating.kp', '6-10'); // только нормальный рейтинг
  p.append('votes.kp', '5000-10000000'); // и известные тайтлы
  for (const f of ['name', 'description', 'poster.url']) p.append('notNullFields', f);
  if (from || to) {
    const firstYear = from || MIN_YEAR;
    const lastYear = to || MAX_YEAR;
    p.set('year', Number(firstYear) === Number(lastYear) ? String(firstYear) : `${firstYear}-${lastYear}`);
  }

  const res = await requestDirect(`${KP_URL}?${p}`, { 'X-API-KEY': KP_TOKEN });
  if (!res.ok) {
    console.error('Кинопоиск ответил', res.status, await res.text());
    return null;
  }
  const x = await res.json();
  return {
    title: x.year ? `${x.name} (${x.year})` : x.name,
    desc: (x.description || 'Описания нет.').slice(0, 700),
    rating: x.rating?.kp ?? '—',
    countries: [...new Set(x.countries?.map((country) => country.name).filter(Boolean))],
    image: x.poster?.previewUrl || x.poster?.url,
    url: `https://www.kinopoisk.ru/film/${x.id}/`,
  };
}

function buildRows(filters) {
  const pointauc = pointaucProfiles[activePointaucProfile];
  const { selected, from, to } = filters;
  const menu = new StringSelectMenuBuilder()
    .setCustomId('cats')
    .setPlaceholder('Что рандомим? (можно несколько)')
    .setMinValues(1)
    .setMaxValues(ALL.length)
    .addOptions(
      ALL.map((key) => ({
        label: CATEGORIES[key].label,
        value: key,
        emoji: CATEGORIES[key].emoji,
        default: selected.includes(key),
      }))
    );
  const button = new ButtonBuilder()
    .setCustomId(filterId('roll', filters))
    .setLabel('Зарандомить')
    .setEmoji('🎲')
    .setStyle(ButtonStyle.Primary);
  const yearLabel = from && to ? `${from}–${to}` : from ? `от ${from}` : to ? `до ${to}` : 'все';
  const buttons = new ActionRowBuilder().addComponents(
    button,
    new ButtonBuilder()
      .setCustomId(filterId('years', filters))
      .setLabel(`Годы: ${yearLabel}`)
      .setStyle(ButtonStyle.Secondary)
  );
  // кнопка-ссылка на колесо, показывается если колесо подключено
  if (pointauc.token || WHEEL_URL) {
    buttons.addComponents(
      new ButtonBuilder()
        .setLabel('Колесо')
        .setEmoji('🎡')
        .setStyle(ButtonStyle.Link)
        .setURL(pointauc.wheelUrl)
    );
  }
  if (canSwitchPointauc) {
    buttons.addComponents(
      new ButtonBuilder()
        .setCustomId(`pointauc-profile:${activePointaucProfile}`)
        .setLabel(`Pointauc: ${pointauc.label}`)
        .setStyle(ButtonStyle.Secondary)
    );
  }
  return [new ActionRowBuilder().addComponents(menu), buttons];
}

function yearModal(filters) {
  const modal = new ModalBuilder().setCustomId('year-filter').setTitle('Год выпуска');
  for (const [id, label] of [['from', 'От'], ['to', 'До']]) {
    const input = new TextInputBuilder()
      .setCustomId(id)
      .setLabel(label)
      .setStyle(TextInputStyle.Short)
      .setRequired(false)
      .setMaxLength(4);
    if (filters[id]) input.setValue(filters[id]);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
  }
  return modal;
}

function menuFilters(message) {
  const roll = message.components.flatMap((row) => row.components)
    .find((component) => component.customId?.split(':')[0] === 'roll');
  if (roll?.customId.includes(':')) return readFilters(roll.customId);
  const menu = message.components.flatMap((row) => row.components)
    .find((component) => component.customId === 'cats');
  const selected = menu?.options.filter((option) => option.default).map((option) => option.value);
  return selected?.length ? { ...defaultFilters, selected } : defaultFilters;
}

// скачиваем постер сами (с домашнего адреса), чтобы он пришёл вместе с текстом
async function fetchImage(url) {
  try {
    const res = await requestDirect(url, {});
    if (!res.ok) return null;
    const buf = await res.buffer();
    if (buf.length === 0 || buf.length > 8 * 1024 * 1024) return null;
    const ext = buf.subarray(0, 4).toString() === 'RIFF' ? 'webp' : buf[0] === 0x89 ? 'png' : 'jpg';
    return { buf, name: `poster.${ext}` };
  } catch (err) {
    console.error('Не удалось скачать постер:', err.message);
    return null;
  }
}

function buildCard(item, kind, imageUrl) {
  const embed = new EmbedBuilder()
    .setTitle(item.title)
    .setURL(item.url)
    .setDescription(item.desc)
    .setColor(0x5865f2)
    .setFooter({ text: `${CATEGORIES[kind].emoji} ${CATEGORIES[kind].label} • КП: ${item.rating}` });
  if (imageUrl) embed.setImage(imageUrl);
  if (item.countries.length) {
    const value = item.countries.map((name) => {
      const flag = countryFlags.get(name);
      return flag ? `${flag} ${name}` : name;
    }).join(', ');
    embed.addFields({ name: 'Страны производства', value: value.slice(0, 1024) });
  }
  return embed;
}

// всё, что нужно для отправки или замены карточки
async function cardPayload(item, kind, filters) {
  const img = item.image ? await fetchImage(item.image) : null;
  return {
    embeds: [buildCard(item, kind, img ? `attachment://${img.name}` : item.image)],
    components: [buildAgainRow(filterId('again', filters))],
    // если постер скачать не вышло, Discord сам попробует взять его по ссылке
    files: img ? [new AttachmentBuilder(img.buf, { name: img.name })] : [],
    attachments: [], // убираем постер предыдущей карточки при замене
  };
}

function buildAgainRow(againId, wheelDone = false, wheelLabel) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(againId)
      .setLabel('Ещё вариант')
      .setEmoji('🔄')
      .setStyle(ButtonStyle.Secondary)
  );
  if (pointaucProfiles[activePointaucProfile].token) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId('wheel')
        .setLabel(wheelDone ? `Отправлено · ${wheelLabel}` : 'Добавить в колесо')
        .setEmoji(wheelDone ? '✅' : '🎡')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(wheelDone)
    );
  }
  return row;
}

// отправляет название тайтла лотом в колесо на pointauc.com
async function addToWheel(title, token) {
  const res = await fetch(POINTAUC_BIDS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      bids: [{ cost: WHEEL_COST, message: title, username: 'Что смотрим', insertStrategy: 'force' }],
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Pointauc ответил ${res.status}`);
}

function randomKind(selected) {
  return selected[Math.floor(Math.random() * selected.length)];
}

// ограничиваем размер карт, чтобы память не росла бесконечно
function setLimited(map, key, value, max = 200) {
  if (map.size >= max) map.delete(map.keys().next().value);
  map.set(key, value);
}

// messageId -> следующая карточка и обещание её загрузки
const prefetched = new Map();
const busyCards = new Set();

// выбирает категорию, берёт тайтл и сразу скачивает постер
async function loadCard(filters) {
  const kind = randomKind(filters.selected);
  const item = await pick(kind, filters);
  if (!item) return null;
  return cardPayload(item, kind, filters);
}

// в фоне готовим следующую карточку, пока вы смотрите текущую
function prefetchNext(filters) {
  const next = { payload: null };
  next.promise = loadCard(filters).then((payload) => {
    next.payload = payload;
    return payload;
  }).catch((err) => {
    console.error('Предзагрузка не удалась:', err.message);
    return null;
  });
  return next;
}

// карточка бота = его сообщение с кнопкой «Ещё вариант». Главное меню под это не попадает.
function isCard(m) {
  return (
    m.author?.id === m.client.user.id &&
    m.components.some((row) => row.components?.some((c) => c.customId?.split(':')[0] === 'again'))
  );
}

// удаляет карточки бота в канале (просматривает до 300 последних сообщений), возвращает сколько убрано
// maxAgeMs > 0: удаляет только карточки старше этого возраста
async function clearCards(channel, maxAgeMs = 0) {
  let removed = 0;
  let before;
  for (let page = 0; page < 3; page++) {
    const batch = await channel.messages.fetch({ limit: 100, before });
    if (batch.size === 0) break;
    for (const m of batch.values()) {
      if (!isCard(m)) continue;
      if (maxAgeMs && Date.now() - m.createdTimestamp < maxAgeMs) continue;
      await m.delete().then(() => removed++).catch(() => {});
    }
    before = batch.last().id;
  }
  return removed;
}

// каналы, где бот присылал карточки; хранятся в файле, чтобы после перезапуска ничего не потерялось
const trackedChannels = new Set();
try {
  for (const id of JSON.parse(fs.readFileSync(CHANNELS_FILE, 'utf8'))) trackedChannels.add(id);
} catch {
  // файла ещё нет, это нормально
}

function trackChannel(channelId) {
  if (!channelId || trackedChannels.has(channelId)) return;
  trackedChannels.add(channelId);
  try {
    fs.writeFileSync(CHANNELS_FILE, JSON.stringify([...trackedChannels]));
  } catch (err) {
    console.error('Не удалось сохранить список каналов:', err.message);
  }
}

// проходит по каналам и удаляет карточки старше CARD_TTL_HOURS
async function sweepOldCards(client) {
  for (const id of [...trackedChannels]) {
    try {
      const channel = await client.channels.fetch(id);
      const n = await clearCards(channel, CARD_TTL_MS);
      if (n) console.log(`Автоудаление: убрано карточек ${n} в канале ${id}`);
    } catch (err) {
      // канал недоступен (удалён, нет прав, личка без бота): больше не проверяем
      console.error(`Канал ${id} недоступен, убираю из автоудаления:`, err.message);
      trackedChannels.delete(id);
      try {
        fs.writeFileSync(CHANNELS_FILE, JSON.stringify([...trackedChannels]));
      } catch {}
    }
  }
}

let sweeperStarted = false;
function startSweeper(client) {
  if (sweeperStarted || !CARD_TTL_MS) return;
  sweeperStarted = true;
  sweepOldCards(client);
  setInterval(sweepOldCards, 5 * 60 * 1000, client); // проверка каждые 5 минут
  console.log(`Автоудаление карточек включено: через ${CARD_TTL_MS / 3600000} ч.`);
}

async function onReady(client) {
  console.log(`Бот запущен как ${client.user.tag}`);
  if (canSwitchPointauc && !POINTAUC_SWITCH_USER_ID?.trim() && !client.application.owner) {
    void client.application.fetch().catch(() => {});
  }
  setWinnerOverlay = startPointaucWinner(client, {
    overlayUrl: pointaucProfiles[activePointaucProfile].overlayUrl,
    channelId: process.env.WINNER_CHANNEL_ID,
    region: process.env.WATCH_REGION || 'RU',
  });

  // поля в «сыром» виде для API Discord: так работает в любой версии discord.js
  const commands = [
    {
      name: 'watch',
      description: 'Случайно выбрать, что смотреть',
      // 0 = установка на сервер, 1 = установка на пользователя
      integration_types: [0, 1],
      // 0 = серверы, 1 = личка с ботом, 2 = любые ЛС и групповые чаты
      contexts: [0, 1, 2],
    },
  ];

  try {
    // для установки на пользователя команды должны быть глобальными
    const result = await client.rest.put(Routes.applicationCommands(client.application.id), {
      body: commands,
    });
    for (const c of result) {
      console.log(
        `/${c.name}: integration_types=${JSON.stringify(c.integration_types)} contexts=${JSON.stringify(c.contexts)}`
      );
    }

    console.log('Команды зарегистрированы:', result.map((c) => '/' + c.name).join(', '));
    startSweeper(client);
  } catch (err) {
    console.error('Не удалось зарегистрировать команды:', err.code || err.message);
    return;
  }

  if (GUILD_ID) {
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      const commands = await guild.commands.fetch();
      const oldWatch = commands.find((command) => command.name === 'watch');
      if (oldWatch) await oldWatch.delete();
    } catch (err) {
      console.warn('Не удалось убрать старую серверную команду /watch:', err.code || err.message);
    }
  }
}

async function onInteraction(interaction) {
  try {
    // /watch
    if (interaction.isChatInputCommand() && interaction.commandName === 'watch') {
      await interaction.reply({
        content: 'Выбери категории, при желании укажи годы и жми 🎲',
        components: buildRows(defaultFilters),
      });
      return;
    }

    // выбор категорий в меню
    if (interaction.isStringSelectMenu() && interaction.customId === 'cats') {
      const filters = { ...menuFilters(interaction.message), selected: interaction.values };
      await interaction.update({ components: buildRows(filters) });
      return;
    }

    const action = interaction.customId?.split(':')[0];
    if (interaction.isButton() && action === 'pointauc-profile') {
      if (!canSwitchPointauc || !(await canManagePointauc(interaction))) {
        await interaction.reply({ content: 'Переключать Pointauc может только владелец бота или назначенный пользователь.', ephemeral: true });
        return;
      }
      // Старое меню показывает прошлый профиль. Обновляем его без повторного переключения.
      let overlayUrl;
      if (interaction.customId === `pointauc-profile:${activePointaucProfile}`) {
        activePointaucProfile = activePointaucProfile === 'friend' ? 'personal' : 'friend';
        overlayUrl = pointaucProfiles[activePointaucProfile].overlayUrl;
      }
      const update = interaction.update({ components: buildRows(menuFilters(interaction.message)) });
      if (overlayUrl) setWinnerOverlay?.(overlayUrl);
      await update;
      return;
    }

    if (interaction.isButton() && action === 'years') {
      await interaction.showModal(yearModal(readFilters(interaction.customId)));
      return;
    }

    if (interaction.isModalSubmit() && action === 'year-filter' && interaction.isFromMessage()) {
      const from = interaction.fields.getTextInputValue('from')?.trim() ?? '';
      const to = interaction.fields.getTextInputValue('to')?.trim() ?? '';
      const invalid = [from, to].some((year) => year && (
        !/^\d{4}$/.test(year) || Number(year) < MIN_YEAR || Number(year) > MAX_YEAR
      ));
      if (invalid || (from && to && Number(from) > Number(to))) {
        const content = invalid
          ? `Укажи год от ${MIN_YEAR} до ${MAX_YEAR} или оставь поле пустым.`
          : 'Начальный год должен быть не позже конечного.';
        await interaction.reply({ content, ephemeral: true });
        return;
      }
      const filters = { ...menuFilters(interaction.message), from, to };
      await interaction.update({ components: buildRows(filters) });
      return;
    }

    // кнопка «Добавить в колесо»: название из карточки уходит лотом на pointauc.com
    if (interaction.isButton() && interaction.customId === 'wheel') {
      const { token, label } = pointaucProfiles[activePointaucProfile];
      if (wheelUsers.length && !wheelUsers.includes(interaction.user.id)) {
        await interaction.reply({ content: 'Это колесо не твоё, добавлять в него нельзя.', ephemeral: true });
        return;
      }
      const title = interaction.message.embeds[0]?.title;
      if (!token || !title) {
        await interaction.reply({
          content: token ? 'Не вижу название тайтла в карточке.' : 'Pointauc ещё не настроен.',
          ephemeral: true,
        });
        return;
      }
      const id = interaction.message.id;
      if (busyCards.has(id)) {
        await interaction.deferUpdate();
        return;
      }
      busyCards.add(id);
      try {
        await interaction.deferUpdate();
        try {
          await addToWheel(title, token);
        } catch (err) {
          console.error('Не удалось добавить в колесо:', err.message);
          await interaction.followUp({
            content: 'Не получилось добавить в колесо. Открыта ли вкладка pointauc.com и верный ли токен?',
            ephemeral: true,
          });
          return;
        }
        const againId = interaction.message.components[0].components[0].customId;
        await interaction.editReply({ components: [buildAgainRow(againId, true, label)] });
      } finally {
        busyCards.delete(id);
      }
      return;
    }

    // кнопка «Зарандомить»: новая карточка под меню
    if (interaction.isButton() && action === 'roll') {
      const filters = menuFilters(interaction.message);
      await interaction.deferReply();
      const payload = await loadCard(filters);
      if (!payload) {
        await interaction.editReply('Ничего не нашлось, жми ещё раз 😢');
        return;
      }
      const next = prefetchNext(filters);
      const msg = await interaction.editReply(payload);
      trackChannel(interaction.channelId);
      setLimited(prefetched, msg.id, next);
      return;
    }

    // кнопка «Ещё вариант»: заменяем карточку на уже готовую (или грузим новую)
    if (interaction.isButton() && action === 'again') {
      const id = interaction.message.id;
      if (busyCards.has(id)) {
        await interaction.deferUpdate();
        return;
      }
      busyCards.add(id);
      try {
        const filters = readFilters(interaction.customId);
        const next = prefetched.get(id);
        prefetched.delete(id);
        if (next?.payload) {
          setLimited(prefetched, id, prefetchNext(filters));
          await interaction.update(next.payload);
          return;
        }

        await interaction.deferUpdate();
        const payload = (await next?.promise) ?? await loadCard(filters);
        if (!payload) {
          await interaction.followUp({ content: 'Ничего не нашлось, жми ещё раз 😢', ephemeral: true });
          return;
        }
        setLimited(prefetched, id, prefetchNext(filters));
        await interaction.editReply(payload);
      } finally {
        busyCards.delete(id);
      }
    }
  } catch (err) {
    console.error(err);
    const msg = 'Что-то пошло не так, попробуй ещё раз.';
    if ((interaction.deferred || interaction.replied) && interaction.customId?.startsWith('roll')) {
      await interaction.editReply(msg).catch(() => {});
    } else if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: msg, ephemeral: true }).catch(() => {});
    } else {
      await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
    }
  }
}

const networkErrors = new Set([
  'ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH',
  'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_SOCKET',
]);

async function startBot() {
  console.log('Подключаюсь к Discord…');
  let waitSeconds = 5;
  for (;;) {
    // После неудачного login() discord.js уничтожает клиент.
    const client = new Client({ intents: [GatewayIntentBits.Guilds] });
    client.once(Events.ClientReady, onReady);
    client.on(Events.InteractionCreate, onInteraction);
    client.on(Events.Error, (err) => console.error('Ошибка Discord:', err.code || err.message));
    try {
      await client.login(DISCORD_TOKEN);
      return;
    } catch (err) {
      const code = err.cause?.code || err.code;
      if (code === 'TokenInvalid' || err.status === 401 || err.message === 'Authentication failed') {
        throw new Error('Discord не принял DISCORD_TOKEN. Проверь токен бота в .env.');
      }
      if (!networkErrors.has(code) && !(err.status >= 500 && err.status < 600)) throw err;
      console.warn(`Discord недоступен (${code || err.status}). Проверь сеть и VPN. Повтор через ${waitSeconds} с.`);
      await delay(waitSeconds * 1000);
      waitSeconds = Math.min(waitSeconds * 2, 60);
    }
  }
}

startBot().catch((err) => {
  console.error('Не удалось запустить бота:', err.message);
  process.exitCode = 1;
});
