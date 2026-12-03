import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const code = readFileSync(new URL('./studio-cover.js', import.meta.url), 'utf8');
const home = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const previewTag = home.match(/<video\b[^>]*\bdata-cover-preview\b[^>]*>/)?.[0];
const reelLink = home.match(/<a\b[^>]*\bdata-film-id="studio-reel"[^>]*>/)?.[0];
const attribute = (tag, name) => tag?.match(new RegExp('\\s' + name + '="([^"]+)"'))?.[1];
const previewSource = attribute(previewTag, 'data-src');

test('the homepage loads the poster immediately and leaves both films on demand', () => {
  assert.ok(previewTag && reelLink);
  assert.match(home, /<script\b[^>]*src="studio-cover\.js[?"][^>]*defer/);
  assert.match(previewTag, /\spreload="none"/);
  assert.doesNotMatch(previewTag, /\s(?:src|autoplay)\b/);
  const fullFilm = attribute(reelLink, 'data-film-src');
  assert.ok(previewSource && fullFilm);
  assert.notEqual(fullFilm, previewSource);
  assert.equal(attribute(reelLink, 'href'), fullFilm);
  for (const path of [previewSource, fullFilm, attribute(reelLink, 'data-film-poster')]) {
    assert.ok(path && statSync(new URL(path, import.meta.url)).size > 0, path);
  }
  assert.match(home, /<img\b[^>]*fetchpriority="high"/);
  assert.match(home, /<button\b[^>]*data-cover-motion\b[^>]*hidden/);
});

function fixture({ observer = true } = {}) {
  function element() {
    const classes = new Set();
    return Object.assign(new EventTarget(), {
      classList: {
        add: name => classes.add(name), remove: name => classes.delete(name),
        contains: name => classes.has(name),
        toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name),
      },
      emit(name) { this.dispatchEvent(new Event(name)); },
    });
  }
  const poster = {};
  const video = element();
  const toggle = element();
  const reduced = Object.assign(element(), { matches: false });
  const connection = Object.assign(element(), { saveData: false, effectiveType: '4g' });
  const document = Object.assign(element(), { hidden: false, modal: false, documentElement: { dataset: {} } });
  const plays = [];
  Object.assign(video, {
    dataset: { src: previewSource }, paused: true,
    hasAttribute: name => name === 'src' && video.src !== undefined,
    closest: selector => selector === '.studio-poster' ? poster : null,
    pause() { this.paused = true; },
    play() {
      this.paused = false;
      return new Promise((resolve, reject) => plays.push({ resolve, reject }));
    },
  });
  toggle.hidden = true;
  toggle.setAttribute = (name, value) => { toggle[name] = value; };
  document.querySelector = selector => ({
    '[data-cover-preview]': video, '[data-cover-motion]': toggle, 'dialog[open]': document.modal ? {} : null,
  })[selector];
  let onIntersection;
  class IntersectionObserver {
    constructor(callback) { onIntersection = callback; }
    observe(target) { assert.equal(target, poster); }
  }
  const window = { matchMedia: () => reduced };
  if (observer) window.IntersectionObserver = IntersectionObserver;
  vm.runInNewContext(code, { window, document, navigator: { connection }, IntersectionObserver });
  return { video, toggle, document, reduced, connection, plays,
    intersect(value) { onIntersection([{ isIntersecting: value }]); },
  };
}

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
  assert.equal(f.toggle['aria-label'], 'Play cover motion');
  assert.ok(f.video.paused);
  f.intersect(false);
  f.intersect(true);
  assert.equal(f.plays.length, 2);
  f.toggle.emit('click');
  assert.equal(f.toggle['aria-label'], 'Pause cover motion');
  assert.equal(f.plays.length, 3);
});

test('play policy rejection offers manual retry and a media error restores the poster', async () => {
  const f = fixture();
  f.intersect(true);
  f.plays[0].reject(new DOMException('Gesture required', 'NotAllowedError'));
  await Promise.resolve();
  assert.equal(f.toggle['aria-label'], 'Play cover motion');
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
  assert.equal(f.toggle['aria-label'], 'Pause cover motion');
  assert.equal(f.video.paused, false);
  assert.equal(f.plays.length, 2);
});
