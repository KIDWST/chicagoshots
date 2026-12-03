import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const code = readFileSync(new URL('./studio-cover.js', import.meta.url), 'utf8');
const home = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const weddingClip = 'assets/wedding-feature/the-reinhofers-1m09s-1m23s.mp4';
const previewSource = 'assets/wedding-feature/the-reinhofers-1m09s-1m23s-preview.mp4';
const huddleSource = 'assets/studio-reel/huddle-preview.mp4';
const studioReel = 'assets/studio-reel/chicagoshots-reel.mp4';
const attribute = (tag, name) => tag?.match(new RegExp('\\s' + name + '="([^"]+)"'))?.[1];

test('the first cover is the original wedding excerpt, with an explicit flag football destination', () => {
  const wedding = home.indexOf('data-cover-panel="wedding"');
  const flag = home.indexOf('data-cover-panel="flag"');
  const work = home.indexOf('<section class="work-library"');
  assert.ok(wedding > 0 && wedding < flag && flag < work);
  const opening = home.slice(wedding, flag);
  const football = home.slice(flag, work);
  assert.match(home, /<script\b[^>]*src="studio-cover\.js[?"][^>]*defer/);
  const links = [...home.matchAll(/<a\b[^>]*data-cover-select="[^"]+"[^>]*>/g)].map(match => match[0]);
  assert.equal(attribute(links.find(tag => attribute(tag, 'data-cover-select') === 'wedding'), 'href'), '#wedding-film');
  assert.equal(attribute(links.find(tag => attribute(tag, 'data-cover-select') === 'flag'), 'href'), '#flag-football');

  for (const [screen, preview, full] of [[opening, previewSource, weddingClip], [football, huddleSource, studioReel]]) {
    const video = screen.match(/<video\b[^>]*\bdata-cover-preview\b[^>]*>/)?.[0];
    assert.equal(attribute(video, 'data-src'), preview);
    assert.match(video, /\spreload="none"/);
    assert.doesNotMatch(video, /\s(?:src|autoplay)\b/);
    for (const name of ['muted', 'loop', 'playsinline']) assert.match(video, new RegExp('\\s' + name + '\\b'));
    assert.ok([...screen.matchAll(/<a\b[^>]*>/g)].some(match => attribute(match[0], 'href') === full));
    assert.match(screen, /<button\b[^>]*data-cover-motion\b[^>]*hidden/);
    for (const path of [full, preview]) assert.ok(statSync(new URL(path, import.meta.url)).size > 0, path);
  }
  assert.match(opening, /<img\b[^>]*fetchpriority="high"/);
  assert.match(football, /Soldier Field, Chicago/);
});

function element() {
  const classes = new Set();
  const attrs = new Map();
  return Object.assign(new EventTarget(), {
    dataset: {}, hidden: false,
    classList: {
      add: name => classes.add(name), remove: name => classes.delete(name),
      contains: name => classes.has(name),
      toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name),
    },
    emit(name) { this.dispatchEvent(new Event(name)); },
    getAttribute(name) { return attrs.get(name) ?? null; },
    setAttribute(name, value) { attrs.set(name, String(value)); },
    removeAttribute(name) { attrs.delete(name); },
  });
}

function fixture({ observer = true, hash = '' } = {}) {
  const intersections = new Map();
  function screen(key, id, src) {
    const panel = element();
    panel.id = id;
    panel.dataset.coverPanel = key;
    const link = element();
    link.dataset.coverSelect = key;
    link.hash = '#' + id;
    const video = element();
    const toggle = element();
    const plays = [];
    Object.assign(video, {
      dataset: { src }, paused: true,
      hasAttribute: name => name === 'src' && video.src !== undefined,
      pause() { this.paused = true; },
      play() {
        this.paused = false;
        return new Promise((resolve, reject) => plays.push({ resolve, reject }));
      },
    });
    panel.querySelector = selector => ({ '[data-cover-preview]': video, '[data-cover-motion]': toggle })[selector];
    toggle.hidden = true;
    return { panel, link, video, toggle, plays,
      intersect(value) { intersections.get(video)([{ target: video, isIntersecting: value }]); },
    };
  }
  const wedding = screen('wedding', 'wedding-film', previewSource);
  const flag = screen('flag', 'flag-football', huddleSource);
  const root = element();
  root.querySelectorAll = selector => ({
    '[data-cover-panel]': [wedding.panel, flag.panel], '[data-cover-select]': [wedding.link, flag.link],
  })[selector] ?? [];
  const reduced = Object.assign(element(), { matches: false });
  const connection = Object.assign(element(), { saveData: false, effectiveType: '4g' });
  const document = Object.assign(element(), { hidden: false, modal: false, documentElement: { dataset: {} } });
  document.querySelector = selector => ({
    '.studio-cover': root, 'dialog[open]': document.modal ? {} : null,
  })[selector] ?? null;
  class IntersectionObserver {
    constructor(callback) { this.callback = callback; }
    observe(target) {
      assert.ok(target === wedding.video || target === flag.video);
      intersections.set(target, this.callback);
    }
  }
  const location = { hash };
  const window = Object.assign(element(), { matchMedia: () => reduced, location });
  if (observer) window.IntersectionObserver = IntersectionObserver;
  vm.runInNewContext(code, { window, document, navigator: { connection }, location, IntersectionObserver });
  return { ...wedding, root, wedding, flag, document, reduced, connection, window,
    visit(next) { location.hash = next; window.emit('hashchange'); },
  };
}

function assertSelected(chosen, other) {
  assert.equal(chosen.panel.hidden, false);
  assert.equal(other.panel.hidden, true);
  assert.equal(chosen.link.getAttribute('aria-current'), 'true');
  assert.equal(other.link.getAttribute('aria-current'), null);
}

test('wedding leads first visits; choosing Flag Football stops its playback', () => {
  const f = fixture();
  assertSelected(f.wedding, f.flag);
  f.intersect(true);
  f.flag.intersect(false);
  assert.equal(f.flag.video.src, undefined);
  assert.equal(f.video.src, previewSource);
  f.flag.link.emit('click');
  assertSelected(f.flag, f.wedding);
  assert.ok(f.video.paused);
  f.visit('#flag-football');
  f.flag.intersect(true);
  assert.equal(f.flag.video.src, huddleSource);
  assert.equal(f.flag.video.paused, false);
  f.visit('');
  assertSelected(f.wedding, f.flag);
  assert.ok(f.flag.video.paused);
  f.intersect(true);
  assert.equal(f.video.paused, false);
});

test('a direct flag link loads only the Soldier Field preview until the wedding is selected', () => {
  const f = fixture({ hash: '#flag-football' });
  assertSelected(f.flag, f.wedding);
  f.flag.intersect(true);
  f.intersect(true); // A late entry for an inactive panel cannot start its video.
  assert.equal(f.video.src, undefined);
  assert.equal(f.flag.video.src, huddleSource);
  f.visit('#wedding-film');
  assertSelected(f.wedding, f.flag);
  assert.equal(f.flag.video.paused, true);
});

test('existing studio-reel links reveal the flag screen and ordinary section links retain the selection', () => {
  const f = fixture({ hash: '#project-studio-reel' });
  assertSelected(f.flag, f.wedding);
  f.visit('#selected-work');
  assertSelected(f.flag, f.wedding);
  const work = fixture({ hash: '#selected-work' });
  assertSelected(work.wedding, work.flag);
});

test('pausing the wedding preview leaves the flag screen playable and persists on return', () => {
  const f = fixture();
  f.intersect(true);
  f.toggle.emit('click');
  assert.ok(f.video.paused);
  f.visit('#flag-football');
  f.flag.intersect(true);
  assert.equal(f.flag.video.paused, false);
  f.visit('#wedding-film');
  f.intersect(true);
  assert.equal(f.video.paused, true);
  assert.equal(f.flag.video.paused, true);
});

test('preview waits for visibility and exposes the picture until a frame plays', () => {
  const f = fixture();
  assert.equal(f.video.src, undefined);
  f.intersect(false);
  assert.equal(f.video.src, undefined);
  f.intersect(true);
  assert.equal(f.video.src, previewSource);
  assert.equal(f.plays.length, 1);
  assert.equal(f.video.classList.contains('has-frame'), false);
  f.video.emit('playing');
  assert.ok(f.video.classList.contains('has-frame'));
  const unsupported = fixture({ observer: false });
  assert.equal(unsupported.video.src, undefined);
  assert.ok(unsupported.toggle.hidden);
});

for (const [name, apply, release, visibleControl] of [
  ['reduced motion', f => { f.reduced.matches = true; }, f => { f.reduced.matches = false; f.reduced.emit('change'); }, false],
  ['save data', f => { f.connection.saveData = true; }, f => { f.connection.saveData = false; f.connection.emit('change'); }, false],
  ['slow connection', f => { f.connection.effectiveType = '2g'; }, f => { f.connection.effectiveType = '4g'; f.connection.emit('change'); }, false],
  ['site motion preference', f => { f.document.documentElement.dataset.pageMotion = 'off'; }, f => { f.document.documentElement.dataset.pageMotion = 'on'; f.document.emit('chicagoshots:motion-change'); }, false],
  ['hidden tab', f => { f.document.hidden = true; }, f => { f.document.hidden = false; f.document.emit('visibilitychange'); }, true],
  ['open cinema', f => { f.document.modal = true; }, f => { f.document.modal = false; f.document.emit('chicagoshots:motion-change'); }, true],
]) {
  test(name + ' suppresses the initial network request and playback', () => {
    const f = fixture();
    apply(f);
    f.intersect(true);
    assert.equal(f.video.src, undefined);
    assert.equal(f.plays.length, 0);
    assert.equal(f.toggle.hidden, !visibleControl);
    release(f);
    assert.equal(f.video.src, previewSource);
    assert.equal(f.plays.length, 1);
    apply(f);
    f.document.emit('chicagoshots:motion-change');
    assert.ok(f.video.paused);
  });
}

test('a visitor pause survives scrolling away and returning', () => {
  const f = fixture();
  f.intersect(true);
  f.intersect(false);
  assert.ok(f.video.paused);
  f.intersect(true);
  assert.equal(f.plays.length, 2);
  f.toggle.emit('click');
  assert.equal(f.toggle.getAttribute('aria-label'), 'Play cover motion');
  assert.ok(f.video.paused);
  f.intersect(false);
  f.intersect(true);
  assert.equal(f.plays.length, 2);
  f.toggle.emit('click');
  assert.equal(f.toggle.getAttribute('aria-label'), 'Pause cover motion');
  assert.equal(f.plays.length, 3);
});

test('play policy rejection offers manual retry and a media error restores the poster', async () => {
  const f = fixture();
  f.intersect(true);
  f.plays[0].reject(new DOMException('Gesture required', 'NotAllowedError'));
  await Promise.resolve();
  assert.equal(f.toggle.getAttribute('aria-label'), 'Play cover motion');
  assert.ok(f.video.paused && !f.toggle.hidden);
  f.toggle.emit('click');
  assert.equal(f.plays.length, 2);
  f.video.emit('playing');
  f.video.emit('error');
  assert.equal(f.video.classList.contains('has-frame'), false);
  assert.ok(f.video.paused && f.toggle.hidden);
  f.intersect(true);
  assert.equal(f.plays.length, 2);
});

test('late rejection from an earlier play request leaves the newer playback active', async () => {
  const f = fixture();
  f.intersect(true);
  f.intersect(false);
  f.intersect(true);
  f.plays[0].reject(new DOMException('Old request', 'NotAllowedError'));
  await Promise.resolve();
  assert.equal(f.toggle.getAttribute('aria-label'), 'Pause cover motion');
  assert.equal(f.video.paused, false);
  assert.equal(f.plays.length, 2);
});
