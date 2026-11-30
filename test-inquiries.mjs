import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Every request and timer is intercepted. No real inquiry or analytics is sent.
const script = fs.readFileSync(new URL('./script.js', import.meta.url), 'utf8');
function fixture({ dnt = false, score = false, origin = 'https://chicagoshots.com' } = {}) {
  const calls = [], listeners = {}, classes = new Set(), values = new Map(), timers = new Map();
  let mode = 'failure', nextTimer = 0, resets = 0;
  const form = {
    dataset: { endpoint: 'https://app.phantomforce.online/api/public/chicagoshots/inquiries' },
    classList: { contains: key => classes.has(key), add: key => classes.add(key), remove: key => classes.delete(key) },
    addEventListener: (key, handler) => { listeners[key] = handler; }, reportValidity: () => true,
    reset() { resets++; },
  };
  const status = { textContent: '', classList: { toggle() {} } };
  const location = { search: '?utm_source=instagram&utm_campaign=private@example.com', pathname: '/', origin };
  const scoreHandlers = {}, toggleHandlers = {};
  const soundtrack = {
    dataset: { src: 'assets/chicagoshots-score.mp3' }, paused: true, source: false, plays: 0,
    addEventListener: (key, handler) => { scoreHandlers[key] = handler; },
    hasAttribute() { return this.source; },
    set src(value) { this.source = value; },
    removeAttribute() { this.source = false; },
    pause() { this.paused = true; scoreHandlers.pause?.(); },
    async play() { this.paused = false; this.plays++; scoreHandlers.play?.(); },
  };
  const toggle = { addEventListener: (key, handler) => { toggleHandlers[key] = handler; }, setAttribute() {} };
  const film = { paused: true, ended: false, tagName: 'VIDEO', hasAttribute: () => false };
  const scoreStatus = { textContent: '' };
  const nodes = { '[data-inquiry]': form, '[data-form-status]': status, '[data-year]': {} };
  if (score) Object.assign(nodes, { '[data-site-score]': soundtrack, '[data-score-toggle]': toggle, '[data-score-label]': {}, '[data-score-status]': scoreStatus });
  const context = {
    URL, URLSearchParams, Date, Math, console, crypto: { randomUUID }, location, AbortController,
    setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    navigator: { doNotTrack: dnt ? '1' : '0' },
    sessionStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
    FormData: class { entries() { return [['name', 'Private Client'], ['email', 'private@example.com']]; } },
    fetch(url, options) {
      calls.push({ url, payload: JSON.parse(options.body), options });
      if (url.endsWith('/inquiries') && mode === 'pending') {
        return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(Object.assign(new Error('Fixture timeout'), { name: 'AbortError' })), { once: true }));
      }
      const ok = !url.endsWith('/inquiries') || mode === 'success';
      return Promise.resolve({ ok, json: async () => ({ ok }) });
    },
    document: {
      referrer: 'https://instagram.com/secret?token=private', body: { classList: { remove() {} } },
      querySelector: selector => nodes[selector] || null,
      querySelectorAll: selector => selector === 'video:not([data-stage-preview])' ? [film] : [],
      addEventListener: (key, handler) => { listeners['document-' + key] = handler; },
    },
    window: { location, scrollY: 0, addEventListener() {} },
  };
  vm.runInNewContext(script, context);
  return {
    calls, classes, values, timers, status, soundtrack, film, scoreStatus,
    get resets() { return resets; },
    setMode(value) { mode = value; },
    submit: () => listeners.submit({ preventDefault() {} }),
    toggleScore: () => toggleHandlers.click(),
    playEvent: target => listeners['document-play']({ target }),
  };
}

for (const dnt of [false, true]) {
  const f = fixture({ dnt });
  await f.submit(); f.setMode('success'); await f.submit();
  const inquiries = f.calls.filter(call => call.url.endsWith('/inquiries'));
  assert.equal(inquiries.length, 2);
  assert.equal(inquiries[0].payload.idempotency_key, inquiries[1].payload.idempotency_key, 'Retry keeps its idempotency key');
  assert.equal(f.resets, 1);
  assert.equal(f.timers.size, 0, 'Settled requests clear their deadlines');
  const analytics = f.calls.filter(call => call.url.endsWith('/website-events'));
  if (dnt) {
    assert.equal(analytics.length, 0); assert.equal(f.values.size, 0);
  } else {
    assert.deepEqual(analytics.map(call => call.payload.event), ['page_view', 'inquiry_submit']);
    assert.equal(analytics[0].payload.source, 'instagram'); assert.equal(analytics[0].payload.campaign, '');
    for (const call of analytics) { assert(!JSON.stringify(call.payload).includes('private')); assert.equal(call.options.credentials, 'omit'); }
  }
}

{
  const f = fixture(); f.setMode('pending');
  const sending = f.submit(); await f.submit();
  assert.equal(f.calls.filter(call => call.url.endsWith('/inquiries')).length, 1, 'Busy clicks do not duplicate requests');
  assert.equal(f.classes.has('is-sending'), true);
  const deadline = [...f.timers.values()][0]; assert.equal(deadline.delay, 15000); deadline.callback(); await sending;
  assert.equal(f.classes.has('is-sending'), false);
  assert.equal(f.timers.size, 0);
  assert.equal(f.resets, 0, 'Timeout preserves the entered details');
  assert.match(f.status.textContent, /couldn’t confirm your inquiry/);
  assert.equal(f.calls.filter(call => call.payload.event === 'inquiry_submit').length, 0, 'Unconfirmed attempts are not conversions');
  const first = f.calls.find(call => call.url.endsWith('/inquiries'));
  assert.equal(first.options.signal.aborted, true);
  f.setMode('success'); await f.submit();
  const retry = f.calls.filter(call => call.url.endsWith('/inquiries'))[1];
  assert.equal(retry.payload.idempotency_key, first.payload.idempotency_key);
  assert.equal(retry.payload.started_at, first.payload.started_at);
  assert.match(f.status.textContent, /received your project details/);
}

{
  const f = fixture({ origin: 'http://localhost:8765' });
  await f.submit(); assert.equal(f.calls.length, 0); assert.match(f.status.textContent, /stayed in this browser/);
}

{
  const f = fixture({ score: true });
  assert.equal(f.soundtrack.source, false, 'Score assets stay unloaded before opt-in');
  f.film.paused = false; await f.toggleScore();
  assert.equal(f.soundtrack.plays, 0, 'Active films keep their own audio');
  assert.match(f.scoreStatus.textContent, /Pause the film/);
  f.film.paused = true; await f.toggleScore();
  assert.equal(f.soundtrack.paused, false); assert.equal(f.soundtrack.plays, 1);
  f.playEvent({ tagName: 'VIDEO', hasAttribute: () => true });
  assert.equal(f.soundtrack.paused, false, 'Muted backdrop motion does not stop the score');
  f.film.paused = false; f.playEvent(f.film);
  assert.equal(f.soundtrack.paused, true, 'Starting a film pauses the score');
}

console.log('PASS inquiry retry, timeout recovery, success-only conversion, attribution privacy, Do Not Track, local preview, and score audio coordination');
