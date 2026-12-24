import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Every request and timer is intercepted. No real inquiry or analytics is sent.
const script = fs.readFileSync(new URL('./script.js', import.meta.url), 'utf8');
const measurement = fs.readFileSync(new URL('./website-analytics.js', import.meta.url), 'utf8');
for (const path of ['./index.html', './sports/elgin-steelers-playoffs/index.html', './portfolio/index.html', './reviews/index.html',
  './brands/index.html', './events/index.html', './podcasts/index.html', './weddings/index.html',
  './request/index.html', './sports/index.html', './sports/football-coverage/index.html', './sports/basketball-coverage/index.html']) {
  const html = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  const trackers = [...html.matchAll(/<script\b[^>]*\bsrc="[^"]*(?:website-analytics|attribution)\.js[^"]*"/g)];
  assert.equal(trackers.length, 1, `${path} loads one shared campaign tracker`);
  assert.ok(trackers[0][0].endsWith('?v=20261224-brand-business-intent"'), `${path} uses the intended tracker build`);
}
function fixture({ dnt = false, gpc = false, score = false, origin = 'https://chicagoshots.com', pathname = '/', search = '?utm_source=instagram&utm_campaign=private@example.com', referrer = 'https://instagram.com/secret?token=private', projectType = 'Sports or athlete', sharedValues = new Map(), blockedStorage = false, measurementOnly = false, sportsOpeningHref } = {}) {
  const calls = [], listeners = {}, documentListeners = {}, classes = new Set(), values = sharedValues, timers = new Map();
  let storageAccesses = 0;
  let mode = 'failure', nextTimer = 0, resets = 0;
  const inputs = Object.fromEntries(Object.entries({
    name: 'Private Client', email: 'private@example.com', message: 'A project description for this isolated fixture.',
    project_type: projectType, website: '', unavailable: 'Previously disabled',
  }).map(([name, value]) => [name, { name, value, disabled: name === 'unavailable' }]));
  const submitButton = { disabled: false };
  const controls = [...Object.values(inputs), submitButton];
  const form = {
    dataset: { endpoint: 'https://app.phantomforce.online/api/public/chicagoshots/inquiries' },
    classList: { contains: key => classes.has(key), add: key => classes.add(key), remove: key => classes.delete(key) },
    addEventListener: (key, handler) => { listeners[key] = handler; }, reportValidity: () => true,
    querySelectorAll: () => controls,
    elements: { namedItem: name => inputs[name] ?? null },
    reset() { resets++; for (const input of Object.values(inputs)) input.value = ''; },
  };
  const status = { textContent: '', classList: { toggle() {} } };
  const location = { search, pathname, origin };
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
  const backdrop = { paused: false, ended: false, tagName: 'VIDEO', hasAttribute: name => name === 'data-stage-preview' };
  const cardPreview = { paused: false, ended: false, tagName: 'VIDEO', hasAttribute: name => name === 'data-card-preview' };
  const scoreStatus = { textContent: '' };
  const nodes = { '[data-inquiry]': form, '[data-form-status]': status, '[data-year]': {} };
  const sportsOpening = { getAttribute: name => name === 'href' ? sportsOpeningHref : null };
  if (sportsOpeningHref === 'sports/') nodes['.cover-scroll-rail a.cover-sports-link[href="sports/"]'] = sportsOpening;
  function clickLink(link, { isTrusted = true, defaultPrevented = false } = {}) {
    listeners['document-click']?.({ target: { closest: () => link }, isTrusted, defaultPrevented });
  }
  if (score) Object.assign(nodes, { '[data-site-score]': soundtrack, '[data-score-toggle]': toggle, '[data-score-label]': {}, '[data-score-status]': scoreStatus });
  const context = {
    URL, URLSearchParams, Date, Math, console, crypto: { randomUUID }, location, AbortController,
    setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    navigator: { doNotTrack: dnt ? '1' : '0', globalPrivacyControl: gpc },
    sessionStorage: {
      getItem(key) { storageAccesses++; if (blockedStorage) throw new Error('Storage blocked'); return values.get(key) ?? null; },
      setItem(key, value) { storageAccesses++; if (blockedStorage) throw new Error('Storage blocked'); values.set(key, value); },
    },
    FormData: class { entries() { return Object.values(inputs).filter(input => !input.disabled).map(input => [input.name, input.value]); } },
    fetch(url, options) {
      const call = { url, payload: JSON.parse(options.body), options }; calls.push(call);
      if (url.endsWith('/inquiries') && mode === 'pending') {
        return new Promise((resolve, reject) => {
          call.resolve = resolve; call.reject = reject;
          options.signal.addEventListener('abort', () => reject(Object.assign(new Error('Fixture timeout'), { name: 'AbortError' })), { once: true });
        });
      }
      const ok = !url.endsWith('/inquiries') || mode === 'success';
      return Promise.resolve({ ok, json: async () => ({ ok }) });
    },
    document: {
      referrer, body: { classList: { remove() {} } },
      querySelector: selector => nodes[selector] || null,
      querySelectorAll: selector => selector.startsWith('video')
        ? [film, backdrop, cardPreview].filter(player => ![...selector.matchAll(/:not\(\[([^\]]+)\]\)/g)].some(([, attribute]) => player.hasAttribute(attribute))) : [],
      addEventListener: (key, handler) => {
        (documentListeners[key] ||= []).push(handler);
        listeners['document-' + key] = event => documentListeners[key].forEach(listener => listener(event));
      },
    },
    window: { location, scrollY: 0, addEventListener() {} },
  };
  const sandbox = vm.createContext(context);
  vm.runInContext(measurement, sandbox);
  if (!measurementOnly) vm.runInContext(script, sandbox);
  return {
    calls, classes, values, timers, status, soundtrack, film, backdrop, cardPreview, scoreStatus, inputs, controls, submitButton, location,
    get resets() { return resets; },
    get storageAccesses() { return storageAccesses; },
    setMode(value) { mode = value; },
    edit(name, value) { if (inputs[name].disabled) return false; inputs[name].value = value; return true; },
    focus(name = 'message', isTrusted = true) {
      const target = inputs[name];
      target.matches = selector => selector === 'input:not([type="hidden"]):not([name="website"]), select, textarea' && name !== 'website';
      listeners.focusin?.({ type: 'focusin', target, isTrusted });
    },
    input(name = 'message') { listeners.input?.({ type: 'input', target: inputs[name] }); },
    submit: () => listeners.submit({ preventDefault() {} }),
    toggleScore: () => toggleHandlers.click(),
    playEvent: target => listeners['document-play']({ target }),
    click(href) { clickLink({ getAttribute: () => href, dataset: {} }); },
    clickOpening(options) { clickLink(sportsOpening, options); },
    fields: () => context.window.ChicagoShotsMeasurement.attributionFields(),
    track: event => context.window.ChicagoShotsMeasurement.track(event),
  };
}

for (const dnt of [false, true]) {
  const f = fixture({ dnt });
  f.focus('message');
  f.focus('email');
  f.input('message');
  const analytics = f.calls.filter(call => call.url.endsWith('/website-events'));
  if (dnt) assert.equal(analytics.length, 0, 'Do Not Track blocks form-start signals');
  else {
    assert.deepEqual(analytics.map(call => call.payload.event), ['page_view', 'inquiry_start'],
      'Focusing a real form field records one inquiry start, and later input does not duplicate it');
    assert.deepEqual(Object.keys(analytics.at(-1).payload).sort(), ['campaign', 'event', 'id', 'page', 'session', 'source']);
    assert(!JSON.stringify(analytics.at(-1).payload).includes('private'), 'Form-start telemetry excludes answers and personal details');
  }
}
{
  const f = fixture();
  f.focus('website');
  assert.deepEqual(f.calls.filter(call => call.url.endsWith('/website-events')).map(call => call.payload.event), ['page_view'],
    'Focusing the hidden honeypot does not count as buyer interest');
}

for (const [alias, expected] of [
  ['wedding', 'Wedding or milestone'], ['sports', 'Sports or athlete'],
  ['podcast', 'Podcast or expert series'], ['brand', 'Brand or business content'], ['event', 'Conference or event'],
]) {
  const f = fixture({ search: '?project=' + alias, projectType: '', dnt: true });
  assert.equal(f.inputs.project_type.value, expected, 'Incoming ' + alias + ' inquiries retain the requested service');
  assert.equal(f.inputs.name.value, 'Private Client', 'Service prefilling leaves other answers intact');
  assert.equal(f.calls.length, 0, 'Prefilling does not create an inquiry or analytics event under Do Not Track');
}
for (const alias of ['', 'unknown', '__proto__', 'constructor']) {
  const f = fixture({ search: '?project=' + alias, projectType: '', dnt: true });
  assert.equal(f.inputs.project_type.value, '', 'Unknown and inherited-property aliases do not select an unapproved service');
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
  assert.equal(f.controls.every(control => control.disabled), true, 'Every form control is locked while sending');
  const deadline = [...f.timers.values()][0]; assert.equal(deadline.delay, 15000); deadline.callback(); await sending;
  assert.equal(f.classes.has('is-sending'), false);
  assert.equal(f.inputs.message.disabled, false, 'A timeout unlocks editable answers');
  assert.equal(f.inputs.website.disabled, false, 'Honeypot disabled state is restored');
  assert.equal(f.inputs.unavailable.disabled, true, 'Previously disabled controls stay disabled');
  assert.equal(f.submitButton.disabled, false, 'A timeout enables retry');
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
  const f = fixture({ dnt: true });
  await f.submit();
  const first = f.calls[0];
  assert.equal(first.payload.website, '', 'The enabled honeypot is included before controls are disabled');
  assert.equal('unavailable' in first.payload, false, 'Previously disabled controls remain outside FormData');
  assert.equal(f.edit('message', 'Changed project description after an unconfirmed attempt.'), true);
  await f.submit();
  assert.notEqual(f.calls[1].payload.idempotency_key, first.payload.idempotency_key, 'Changed answers receive a distinct retry identity');
  assert.equal(f.calls[1].payload.started_at, first.payload.started_at, 'Editing does not reset form timing');
  await f.submit();
  assert.equal(f.calls[2].payload.idempotency_key, f.calls[1].payload.idempotency_key, 'An unchanged retry of edited content keeps its identity');
  f.location.search = '?utm_source=facebook&utm_campaign=updated_campaign';
  await f.submit();
  assert.equal(f.calls[3].payload.idempotency_key, f.calls[2].payload.idempotency_key, 'Under Do Not Track, a tracking query does not change an identical inquiry');
  assert.equal(f.calls[3].payload.utm_source, undefined);
}

for (const route of ['/portfolio/', '/sports/', '/reviews/']) {
  const sharedValues = new Map();
  const tagged = '?utm_source=instagram&utm_medium=social&utm_campaign=fall-reel&pf_campaign=campaign_42';
  const landing = fixture({ measurementOnly: true, pathname: route, sharedValues, search: tagged });
  assert.equal(landing.calls.length, route === '/sports/' ? 1 : 0, 'Only server-supported routes send a page view');
  fixture({ measurementOnly: true, pathname: route, sharedValues, search: tagged, referrer: '' }); // A refresh retains the original referral.
  const booking = fixture({ sharedValues, search: '?project=wedding', referrer: 'https://chicagoshots.com' + route });
  booking.setMode('success'); await booking.submit();
  const inquiry = booking.calls.find(call => call.url.endsWith('/inquiries'));
  assert.equal(inquiry.payload.campaign_tag, 'campaign_42');
  assert.equal(inquiry.payload.utm_source, 'instagram');
  assert.equal(inquiry.payload.utm_medium, 'social');
  assert.equal(inquiry.payload.utm_campaign, 'fall-reel');
  assert.equal(inquiry.payload.landing_url, 'https://chicagoshots.com' + route);
  assert.equal(inquiry.payload.referrer_url, 'https://instagram.com');
  assert.equal(booking.calls.find(call => call.payload.event === 'inquiry_submit').payload.campaign, 'campaign_42');
  assert.ok(booking.calls.every(call => call.options.referrerPolicy === 'no-referrer'));
  const privateVisit = fixture({ gpc: true, sharedValues, search: tagged });
  await privateVisit.submit();
  assert.equal(privateVisit.calls.length, 1);
  assert.equal(privateVisit.calls[0].payload.utm_source, undefined);
}

{
  const f = fixture({ dnt: true }); f.setMode('pending');
  const sending = f.submit();
  assert.equal(f.edit('message', 'An attempted edit while locked.'), false, 'Pending requests prevent normal user edits');
  assert.equal(f.controls.every(control => control.disabled), true);
  assert.equal(f.calls[0].payload.message, 'A project description for this isolated fixture.', 'Request snapshots include answers before locking');
  f.calls[0].resolve({ ok: true, json: async () => ({ ok: true }) }); await sending;
  assert.equal(f.resets, 1, 'An unchanged successful submission resets the form');
  assert.equal(f.inputs.message.disabled, false);
  assert.equal(f.inputs.unavailable.disabled, true);
  assert.equal(f.submitButton.disabled, false);
}

{
  const f = fixture({ dnt: true }); f.setMode('pending');
  const sending = f.submit();
  // An outside project picker can still change a disabled select in JavaScript.
  f.inputs.project_type.value = 'Wedding or milestone';
  f.calls[0].resolve({ ok: true, json: async () => ({ ok: true }) }); await sending;
  assert.equal(f.resets, 0, 'Success never clears a newer programmatic edit');
  assert.equal(f.inputs.project_type.value, 'Wedding or milestone');
  assert.equal(f.inputs.name.value, 'Private Client');
  assert.match(f.status.textContent, /Your newer edits are still in the form/);
  f.setMode('success'); await f.submit();
  assert.notEqual(f.calls[1].payload.idempotency_key, f.calls[0].payload.idempotency_key, 'Preserved edits submit as a separate inquiry');
  assert.equal(f.calls[1].payload.project_type, 'Wedding or milestone');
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
  assert.equal(f.soundtrack.paused, false, 'Active silent backdrop and card previews do not block score opt-in'); assert.equal(f.soundtrack.plays, 1);
  f.playEvent(f.backdrop);
  assert.equal(f.soundtrack.paused, false, 'Muted backdrop motion does not stop the score');
  f.playEvent(f.cardPreview);
  assert.equal(f.soundtrack.paused, false, 'Muted card previews do not stop the score');
  f.film.paused = false; f.playEvent(f.film);
  assert.equal(f.soundtrack.paused, true, 'Starting a film pauses the score');
}

{
  const sharedValues = new Map();
  const landing = fixture({ sharedValues, search: '?utm_source=instagram&utm_medium=social&utm_campaign=december_sports&work=sports', referrer: 'https://l.instagram.com/?secret=private' });
  const sports = fixture({ sharedValues, measurementOnly: true, pathname: '/sports/', search: '', referrer: 'https://chicagoshots.com/' });
  assert.equal(sports.calls[0].payload.page, '/sports', 'Trailing slash sports URL uses the server page enum');
  assert.equal(sports.calls[0].payload.source, 'instagram');
  assert.equal(sports.calls[0].payload.campaign, 'december_sports');
  assert.equal(sports.calls[0].payload.session, landing.calls[0].payload.session, 'The same tab retains its visit identity');
  sports.click('#sports-reels');
  assert.equal(sports.calls.length, 1, 'Exploring reels is not counted as booking intent');
  sports.click('../?project=sports#contact');
  assert.equal(sports.calls[1].payload.event, 'cta_click', 'Cross-page booking links count on the sports page');
  const booking = fixture({ sharedValues, search: '?project=sports', referrer: 'https://chicagoshots.com/sports/', projectType: '' });
  assert.equal(booking.inputs.project_type.value, 'Sports or athlete');
  booking.setMode('success'); await booking.submit();
  const inquiry = booking.calls.find(call => call.url.endsWith('/inquiries')).payload;
  assert.equal(inquiry.utm_source, 'instagram');
  assert.equal(inquiry.utm_medium, 'social');
  assert.equal(inquiry.utm_campaign, 'december_sports');
  assert.equal(inquiry.landing_url, 'https://chicagoshots.com/');
  assert.equal(inquiry.referrer_url, 'https://l.instagram.com', 'Only the external referrer origin is retained');
  assert.equal(booking.calls.at(-1).payload.event, 'inquiry_submit');
  for (const f of [landing, sports, booking]) {
    for (const call of f.calls.filter(call => call.url.endsWith('/website-events'))) {
      assert.deepEqual(Object.keys(call.payload).sort(), ['campaign', 'event', 'id', 'page', 'session', 'source'], 'Counters retain the strict server contract');
      assert(!JSON.stringify(call.payload).includes('private'));
    }
  }
  assert(![...sharedValues.values()].join('').includes('secret'), 'No full referrer/query or form details enter attribution storage');
  const renewed = fixture({ sharedValues, search: '?utm_source=facebook&utm_campaign=new_release', referrer: 'https://chicagoshots.com/sports/' });
  assert.equal(renewed.fields().utm_source, 'facebook', 'An explicit new campaign replaces the previous touch');
  assert.equal(renewed.fields().utm_medium, '', 'Missing new campaign fields do not inherit old labels');
  for (const privacy of [{ dnt: true }, { gpc: true }]) {
    const f = fixture({ ...privacy, sharedValues, search: '', referrer: '' });
    assert.equal(f.storageAccesses, 0, 'Privacy preferences suppress reading existing attribution as well as writing it');
    assert.equal(f.calls.length, 0);
    assert.deepEqual(Object.keys(f.fields()), [], 'Private visits leave tracking fields out of the inquiry');
    assert.equal(f.storageAccesses, 0);
  }
}

{
  const sharedValues = new Map();
  const route = '/sports/elgin-steelers-playoffs';
  const film = fixture({ sharedValues, measurementOnly: true, pathname: route + '/index.html',
    search: '?utm_source=facebook&utm_medium=social&utm_campaign=elgin_steelers_film',
    referrer: 'https://l.facebook.com/wrapped?private=hidden' });
  film.click('/?project=sports&coverage=single-game#contact');
  assert.deepEqual(film.calls.map(({ payload }) => [payload.page, payload.event, payload.source, payload.campaign]), [
    [route, 'page_view', 'facebook', 'elgin_steelers_film'],
    [route, 'cta_click', 'facebook', 'elgin_steelers_film'],
  ]);
  assert.equal(film.calls[0].payload.sports_opening_available, undefined);
  const booking = fixture({ sharedValues, measurementOnly: true, pathname: '/', search: '?project=sports&coverage=single-game',
    referrer: 'https://chicagoshots.com' + route + '/' });
  assert.equal(booking.fields().landing_url, 'https://chicagoshots.com' + route + '/');
  assert.equal(booking.fields().referrer_url, 'https://l.facebook.com');
  assert.equal(booking.calls[0].payload.session, film.calls[0].payload.session);
  for (const options of [{ pathname: route + '-other/' }, { pathname: route + '/', dnt: true }, { pathname: route + '/', gpc: true }]) {
    const excluded = fixture({ ...options, measurementOnly: true });
    excluded.click('/?project=sports#contact');
    assert.equal(excluded.calls.length, 0);
  }
}

{
  const sharedValues = new Map();
  const canonical = 'https://chicagoshots.com/brands/';
  const campaign = 'holiday_campaign';
  const quoteLink = '../request/?project=brand#contact';
  const brands = fixture({ sharedValues, pathname: '/brands/index.html', measurementOnly: true,
    search: '?utm_source=email&utm_campaign=' + campaign, referrer: 'https://mail.example.test/private-thread' });
  brands.click('#selected-film');
  brands.click(quoteLink);
  assert.deepEqual(brands.calls.map(({ payload }) => [payload.page, payload.event, payload.source, payload.campaign]), [
    ['/brands', 'page_view', 'email', campaign],
    ['/brands', 'cta_click', 'email', campaign],
  ], 'Only the actual quote link records booking intent from the Brands page');

  const booking = fixture({ sharedValues, pathname: '/request/', search: '?project=brand',
    referrer: canonical, measurementOnly: true });
  assert.equal(booking.fields().landing_url, canonical, 'The Brand form retains the original landing');
  assert.equal(booking.fields().referrer_url, 'https://mail.example.test');
  assert.equal(booking.fields().utm_campaign, campaign);
  assert.equal(booking.calls[0].payload.session, brands.calls[0].payload.session);
  assert.ok(!JSON.stringify([...sharedValues.values()]).includes('private-thread'));
  for (const privacy of [{ dnt: true }, { gpc: true }]) {
    const privateVisit = fixture({ ...privacy, sharedValues, pathname: '/brands/', measurementOnly: true });
    privateVisit.click(quoteLink);
    assert.equal(privateVisit.calls.length, 0);
    assert.equal(privateVisit.storageAccesses, 0);
  }
}

for (const [route, proofLink, campaign] of [
  ['/sports/football-coverage', '../#hawks-film', 'team_coverage'],
  ['/sports/basketball-coverage', '#basketball-film-title', 'fvpd-winter-basketball'],
]) {
  const canonical = 'https://chicagoshots.com' + route + '/';
  const bookingLink = '../../request/?project=sports&coverage=multi-date#contact';
  const direct = fixture({ pathname: route + '/', search: '', referrer: '', measurementOnly: true });
  assert.equal(direct.fields().landing_url, canonical);
  assert.deepEqual(direct.calls.map(({ payload }) => [payload.page, payload.event, payload.source]),
    [[route, 'page_view', 'direct']]);

  const tagged = fixture({ pathname: route + '/index.html',
    search: '?utm_source=email&utm_medium=outreach&utm_campaign=' + campaign + '&pf_campaign=fall_league',
    referrer: 'https://mail.example.test/thread?private=hidden', measurementOnly: true });
  tagged.click(proofLink);
  tagged.click(bookingLink);
  tagged.click('../../request/?project=sports&coverage=single-game#contact');
  assert.deepEqual(tagged.calls.map(({ payload }) => [payload.page, payload.event, payload.source, payload.campaign]), [
    [route, 'page_view', 'email', 'fall_league'],
    [route, 'cta_click', 'email', 'fall_league'],
    [route, 'cta_click', 'email', 'fall_league'],
  ], 'Both relative booking links count and the example link leaves the booking count unchanged on ' + route);
  assert.ok(tagged.calls.every(({ payload }) => payload.sports_opening_available === undefined));
  const booking = fixture({ sharedValues: tagged.values, pathname: '/request/', search: '?project=sports&coverage=multi-date',
    referrer: canonical, measurementOnly: true });
  assert.equal(booking.fields().landing_url, canonical);
  assert.equal(booking.fields().referrer_url, 'https://mail.example.test');
  assert.equal(booking.fields().utm_campaign, campaign);
  assert.equal(booking.fields().campaign_tag, 'fall_league');
  assert.equal(booking.calls[0].payload.session, tagged.calls[0].payload.session);
  assert.equal(booking.calls[0].payload.page, '/request');
  assert.ok(!JSON.stringify([...tagged.values]).includes('private=hidden'));

  const initial = fixture({ pathname: '/', search: '?utm_source=instagram&utm_campaign=homepage', referrer: '',
    measurementOnly: true });
  const internal = fixture({ sharedValues: initial.values, pathname: route + '/', search: '',
    referrer: 'https://chicagoshots.com/sports/', measurementOnly: true });
  internal.click(bookingLink);
  assert.deepEqual(internal.calls.map(({ payload }) => [payload.page, payload.event, payload.source, payload.campaign]), [
    [route, 'page_view', 'instagram', 'homepage'],
    [route, 'cta_click', 'instagram', 'homepage'],
  ]);
  const internalBooking = fixture({ sharedValues: initial.values, pathname: '/request/', search: '?project=sports&coverage=multi-date',
    referrer: canonical, measurementOnly: true });
  assert.equal(internalBooking.fields().landing_url, 'https://chicagoshots.com/',
    'Internal coverage navigation keeps the original website landing on ' + route);

  for (const options of [{ dnt: true }, { gpc: true }, { pathname: route + '-extra/' }, { pathname: route + '/other/' }]) {
    const excluded = fixture({ pathname: route + '/', sharedValues: tagged.values, measurementOnly: true, ...options });
    excluded.click(bookingLink);
    assert.equal(excluded.calls.length, 0);
    assert.equal(excluded.storageAccesses, 0);
    assert.deepEqual(Object.keys(excluded.fields()), []);
  }
}

{
  const f = fixture({ pathname: '/index.html', search: '?utm_source=instagram&utm_campaign=sports_december',
    sportsOpeningHref: 'sports/', measurementOnly: true });
  assert.equal(f.calls.length, 1, 'An available opening link does not itself record a click');
  const [load] = f.calls;
  assert.equal(load.payload.page, '/');
  assert.equal(load.payload.sports_opening_available, true);
  f.click('sports/');
  f.click('#sports');
  f.click('#main');
  f.clickOpening({ isTrusted: false });
  f.clickOpening({ defaultPrevented: true });
  f.track('sports_opening_click');
  assert.equal(f.calls.length, 1, 'Other navigation, script clicks and canceled clicks cannot count as Sports opening clicks');

  f.clickOpening();
  const click = f.calls.at(-1);
  assert.equal(f.calls.length, 2);
  assert.equal(click.url, 'https://app.phantomforce.online/api/public/chicagoshots/website-events');
  assert.deepEqual(click.payload, { id: click.payload.id, session: load.payload.session,
    event: 'sports_opening_click', page: '/', source: 'instagram', campaign: 'sports_december' });
  assert.match(click.payload.id, /^[a-f0-9-]{36}$/u);
  assert.notEqual(click.payload.id, load.payload.id);
  assert.equal(click.options.credentials, 'omit');
  assert.equal(click.options.referrerPolicy, 'no-referrer');
  assert.equal(click.options.keepalive, true);

  f.click('./?project=sports#contact');
  assert.deepEqual(f.calls.map(call => call.payload.event), ['page_view', 'sports_opening_click', 'cta_click']);
  assert.equal(f.calls.at(-1).payload.sports_opening_available, undefined);
}

for (const options of [{}, { sportsOpeningHref: 'sports/?utm_campaign=wrong' },
  { pathname: '/sports/', sportsOpeningHref: 'sports/' }, { pathname: '/portfolio/', sportsOpeningHref: 'sports/' }]) {
  const f = fixture({ ...options, measurementOnly: true });
  const before = f.calls.length;
  f.clickOpening();
  assert.equal(f.calls.length, before, 'Only the exact canonical opening link on Home can send the new event');
  assert.ok(f.calls.every(call => call.payload.sports_opening_available === undefined));
}

for (const restrictions of [{ dnt: true }, { gpc: true }, { origin: 'http://localhost:9999' }, { blockedStorage: true }]) {
  const f = fixture({ ...restrictions, sportsOpeningHref: 'sports/', measurementOnly: true });
  f.clickOpening();
  assert.equal(f.calls.length, 0, 'Opening Sports measurement respects the existing collection gates');
  if (!restrictions.blockedStorage) assert.equal(f.storageAccesses, 0);
}

for (const [referrer, source] of [
  ['https://youtu.be/example', 'youtube'], ['https://l.facebook.com/l.php?private=value', 'facebook'],
  ['https://bing.com/', 'bing'], ['https://www.bing.com/search?q=private-search', 'bing'],
  ['https://bing.com.attacker.example/', 'referral'], ['https://notbing.com/', 'referral'],
  ['https://instagram.com.attacker.example/', 'referral'], ['https://chicagoshots.com/sports/', 'direct'], ['', 'direct'],
]) {
  const f = fixture({ search: '', referrer });
  assert.equal(f.calls[0].payload.source, source);
}
{
  const landingPath = '/sports/football-coverage/';
  const landingUrl = 'https://chicagoshots.com' + landingPath;
  const landing = fixture({ pathname: landingPath, search: '', referrer: 'https://www.bing.com/search?q=private-search', measurementOnly: true });
  landing.click('../../request/?project=sports&coverage=single-game#contact');
  const quote = fixture({ pathname: '/request/', search: '?project=sports&coverage=single-game', referrer: landingUrl, sharedValues: landing.values });
  quote.setMode('success');
  await quote.submit();
  const events = [...landing.calls, ...quote.calls].filter(call => call.url.endsWith('/website-events'));
  assert.deepEqual(events.map(({ payload }) => [payload.event, payload.source]), [
    ['page_view', 'bing'], ['cta_click', 'bing'], ['page_view', 'bing'], ['inquiry_submit', 'bing'],
  ], 'The focused quote keeps the original Bing source across the visit and submission');
  assert.equal(new Set(events.map(({ payload }) => payload.session)).size, 1);
  for (const { payload, options } of events) {
    assert.deepEqual(Object.keys(payload).sort(), ['campaign', 'event', 'id', 'page', 'session', 'source']);
    assert.equal(options.referrerPolicy, 'no-referrer');
  }
  const inquiry = quote.calls.find(call => call.url.endsWith('/inquiries')).payload;
  assert.equal(inquiry.landing_url, landingUrl);
  assert.equal(inquiry.referrer_url, 'https://www.bing.com');
  assert.ok(!JSON.stringify([...landing.values]).includes('private-search'));
}
{
  const tagged = fixture({ search: '?utm_source=BiNG&utm_campaign=winter-league&utm_content=gq-media-reel-1', referrer: '' });
  assert.equal(tagged.calls[0].payload.source, 'bing');
  assert.equal(tagged.calls[0].payload.campaign, 'winter-league');
  assert.equal(tagged.fields().utm_content, 'gq-media-reel-1');
}
for (const href of ['https://attacker.example/#contact', 'https://attacker.example/request/#contact', '/request/other/#contact',
  '/request/#other', '#sports-reels', 'mailto:elsewhere@example.com', 'https://calendar.app.google.attacker.example/book']) {
  const f = fixture(); f.click(href);
  assert.equal(f.calls.length, 1, 'Unrelated links are not booking conversions');
}
for (const href of ['#contact', '/?project=sports#contact', '/?project=sports&coverage=single-game#contact',
  '/?project=sports&coverage=multi-date#contact', '/request/?project=sports&coverage=single-game#contact',
  '/request/?project=sports&coverage=multi-date#contact', 'mailto:booking@chicagoshots.com?subject=Project', 'https://calendar.app.google/example']) {
  const f = fixture(); f.click(href);
  assert.equal(f.calls.at(-1).payload.event, 'cta_click');
}
{
  const sports = fixture({ pathname: '/sports/', search: '', measurementOnly: true });
  sports.click('../request/?project=sports-business#contact');
  assert.deepEqual(sports.calls.map(({ payload }) => [payload.page, payload.event, payload.intent]), [
    ['/sports', 'page_view', undefined], ['/sports', 'cta_click', 'sports_business'],
  ], 'Only the exact sports-business CTA receives the funnel label.');
  assert.equal(sports.calls.at(-1).payload.source, 'instagram', 'The new route label does not replace acquisition source.');
  for (const href of ['../request/?project=sports-business&project=brand#contact', '../request/?project=brand#contact']) {
    const other = fixture({ pathname: '/sports/', search: '', measurementOnly: true });
    other.click(href);
    assert.equal(other.calls.at(-1).payload.intent, undefined, 'Other or ambiguous project links are not mislabeled.');
  }
}
{
  const request = fixture({ pathname: '/request/',
    search: '?project=sports-business&utm_source=linkedin&utm_campaign=facility_intro', measurementOnly: true });
  assert.deepEqual(request.calls.map(({ payload }) => [payload.page, payload.event, payload.intent]), [
    ['/request', 'page_view', 'sports_business'],
  ]);
  assert.equal(request.calls[0].payload.source, 'linkedin');
  assert.equal(request.calls[0].payload.campaign, 'facility_intro');
  request.track('inquiry_start');
  assert.equal(request.calls.at(-1).payload.intent, 'sports_business');
  assert.equal(request.calls.at(-1).payload.source, 'linkedin');
  assert.equal(request.calls.at(-1).payload.campaign, 'facility_intro');
  assert.equal(request.calls.at(-1).payload.project_type, undefined, 'The funnel sends no form contents.');
}
{
  const brands = fixture({ pathname: '/brands/', search: '', measurementOnly: true });
  assert.deepEqual(brands.calls.map(({ payload }) => [payload.page, payload.event, payload.intent]), [
    ['/brands', 'page_view', 'brand_business'],
  ], 'The brand page has its own route label.');
  brands.click('../request/?project=brand#contact');
  assert.deepEqual(brands.calls.at(-1).payload, {
    id: brands.calls.at(-1).payload.id, session: brands.calls[0].payload.session,
    event: 'cta_click', page: '/brands', source: 'instagram', campaign: '', intent: 'brand_business',
  }, 'The exact brand inquiry CTA is measured without sending its URL or form contents.');
  for (const href of ['../request/?project=sports-business#contact', '../request/?project=brand&project=sports-business#contact']) {
    const other = fixture({ pathname: '/brands/', search: '', measurementOnly: true });
    other.click(href);
    assert.equal(other.calls.at(-1).payload.intent, undefined, 'Other or ambiguous CTAs are not labeled as brand inquiries.');
  }
}
{
  const request = fixture({ pathname: '/request/',
    search: '?project=brand&utm_source=linkedin&utm_campaign=brand_intro' });
  assert.deepEqual(request.calls.map(({ payload }) => [payload.page, payload.event, payload.intent]), [
    ['/request', 'page_view', 'brand_business'],
  ]);
  request.track('inquiry_start');
  assert.equal(request.calls.at(-1).payload.intent, 'brand_business');
  request.setMode('success'); await request.submit();
  assert.equal(request.calls.at(-1).payload.intent, 'brand_business');
  assert.equal(request.calls.at(-1).payload.event, 'inquiry_submit');
  assert.equal(request.calls.at(-1).payload.utm_campaign, undefined, 'The funnel event contains no attribution fields or form contents.');
}
{
  const request = fixture({ pathname: '/request/', search: '?project=sports-business', measurementOnly: false });
  request.setMode('success');
  await request.submit();
  const activity = request.calls.filter(call => call.url.endsWith('/website-events'));
  assert.deepEqual(activity.map(({ payload }) => [payload.page, payload.event, payload.intent]), [
    ['/request', 'page_view', 'sports_business'], ['/request', 'inquiry_submit', 'sports_business'],
  ], 'The successful form conversion keeps the route intent without adding form contents to analytics.');
}
{
  const direct = fixture({ pathname: '/request/', search: '?project=sports&coverage=single-game&utm_source=email&utm_campaign=direct_quote',
    referrer: '', measurementOnly: true });
  assert.equal(direct.fields().landing_url, 'https://chicagoshots.com/request/');
  assert.equal(direct.fields().utm_campaign, 'direct_quote');
  assert.deepEqual(direct.calls.map(({ payload }) => [payload.page, payload.event]), [['/request', 'page_view']]);
}
{
  const f = fixture({ search: '?utm_source=private%40example.com&utm_campaign=' + 'x'.repeat(81) + '&utm_content=%3Cscript%3E&pf_campaign=%3Cscript%3E', referrer: '' });
  assert.equal(f.fields().utm_source, ''); assert.equal(f.fields().utm_campaign, ''); assert.equal(f.fields().utm_content, ''); assert.equal(f.fields().campaign_tag, '');
  assert.equal(f.calls[0].payload.source, 'direct'); assert.equal(f.calls[0].payload.campaign, '');
  assert(![...f.values.values()].join('').includes('private'));
  f.track('invented_event'); assert.equal(f.calls.length, 1, 'Unapproved event names are suppressed');
}
{
  const f = fixture({ blockedStorage: true }); f.setMode('success'); await f.submit();
  assert.equal(f.calls.length, 1, 'Blocked storage disables counters without breaking inquiry submission');
  assert.equal(f.calls[0].payload.utm_source, 'instagram');
  assert.equal(f.resets, 1);
}
for (const corrupt of ['not-json', '{}', JSON.stringify({ version: 1, updated: Date.now() + 100000, source: 'instagram' })]) {
  const f = fixture({ sharedValues: new Map([['chicagoshots-attribution-v1', corrupt]]), search: '', referrer: '' });
  assert.equal(f.calls[0].payload.source, 'direct', 'Malformed storage safely starts a fresh visit');
}
{
  const f = fixture({ search: '?utm_source=facebook', referrer: '' });
  const saved = JSON.parse(f.values.get('chicagoshots-attribution-v1'));
  saved.updated = Date.now() - 31 * 60 * 1000;
  f.values.set('chicagoshots-attribution-v1', JSON.stringify(saved));
  const expired = fixture({ sharedValues: f.values, search: '', referrer: '' });
  assert.equal(expired.calls[0].payload.source, 'direct', 'An expired campaign is not silently carried into a later visit');
}
{
  const f = fixture({ pathname: '/reviews/', measurementOnly: true, search: '', referrer: '' });
  assert.equal(f.calls.length, 0, 'Unsupported pages never masquerade as homepage views');
  const preview = fixture({ origin: 'http://localhost:8765' });
  assert.equal(preview.storageAccesses, 0, 'Preview does not store campaign analytics');
}

console.log('PASS inquiry retry/timeout/controls, success-only conversion, cross-page social attribution, sports visits and booking intent, strict counters, campaign replacement/expiry, referrer privacy, corrupt/blocked storage, DNT/GPC, local preview, and audio coordination');
