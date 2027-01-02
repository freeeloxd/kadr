const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const vm = require('node:vm');
const path = require('node:path');
const sample = Buffer.from('ID3-test');
const src = 'data:audio/mpeg;base64,' + sample.toString('base64');

test('Звук из сборки приходит вместе с HTML без дополнительного запроса', async t => {
  const read = fs.readFile;
  t.mock.method(fs, 'readFile', (file, ...args) =>
    file.endsWith('/oink.mp3') ? Promise.resolve(sample) : read(file, ...args));
  const {handle} = require('../server');
  for (const url of ['/', '/index.html']) {
    const headers = {};
    const res = {
      setHeader(key, value) { headers[key] = value; },
      writeHead(status) { assert.equal(status, 200); },
      end(body) { this.html = body.toString(); }
    };
    await handle({method: 'GET', url, headers: {host: '127.0.0.1:' + (process.env.WEB_PORT || 4173)}}, res);
    assert.match(headers['Content-Security-Policy'], /media-src 'self' data:/);
    assert.ok(res.html.includes('src="' + src + '"'));
    assert.doesNotMatch(res.html, /src="oink\.mp3"/);
    assert.ok(res.html.indexOf('src="mascot.js"') < res.html.indexOf('src="catalog.js"'));
  }
});

async function setup(voice, globals = {}) {
  const events = {};
  const listen = (name, fn) => { events[name] = fn; };
  const pig = {querySelector: () => ({}), addEventListener: listen, closest: () => ({addEventListener() {}})};
  const document = {getElementById: () => voice, querySelectorAll: () => [pig], addEventListener: listen};
  const code = await fs.readFile(path.join(__dirname, '../web/mascot.js'), 'utf8');
  vm.runInNewContext(code, {document, performance, atob, setTimeout, clearTimeout, ...globals});
  await new Promise(resolve => setImmediate(resolve));
  return events;
}

test('Заранее декодирует запись и запускает из памяти в момент наведения', async () => {
  const decoded = {}, started = [], gain = {gain: {}, connect() {}};
  let bytes;
  class OfflineAudioContext {
    async decodeAudioData(data) { bytes = Buffer.from(data); return decoded; }
  }
  class AudioContext {
    state = 'running';
    createGain() { return gain; }
    createBufferSource() { return {connect() {}, start() { started.push(this.buffer); }}; }
  }
  const events = await setup({src, paused: true}, {AudioContext, OfflineAudioContext});
  assert.deepEqual(bytes, sample);
  events.pointerdown();
  assert.equal(gain.gain.value, 0.42);
  assert.equal(started.length, 0);
  events.pointerenter({pointerType:'mouse'});
  assert.deepEqual(started, [decoded]);
});

test('Зависшее воспроизведение отменяется, следующий клик сразу работает', async () => {
  let cancel, starts = 0, pauses = 0;
  const voice = {paused: true, play() { starts++; return new Promise(() => {}); }, pause() { pauses++; }};
  const events = await setup(voice, {setTimeout(fn, ms) { assert.ok(ms <= 200); cancel = fn; }});
  events.pointerenter({pointerType:'mouse'});
  cancel();
  assert.equal(pauses, 1);
  assert.equal(voice.currentTime, 0);
  events.click({pointerType:'mouse'});
  assert.equal(starts, 2);
});

test('Блокировка автовоспроизведения не мешает клику по свинке', async () => {
  let attempts = 0;
  const voice = {paused: true, play() {
    return ++attempts === 1 ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve();
  }};
  const events = await setup(voice);
  events.pointerenter({pointerType:'mouse'});
  await new Promise(resolve => setImmediate(resolve));
  events.click({pointerType:'mouse'});
  assert.equal(attempts, 2);
});
