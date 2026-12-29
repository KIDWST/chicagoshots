import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const code = readFileSync(new URL('./studio-cover.js', import.meta.url), 'utf8');
const home = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const weddingClip = 'assets/wedding-feature/the-reinhofers-1m09s-1m23s.mp4';
const previewSource = 'assets/wedding-feature/the-reinhofers-1m09s-1m23s-1080-preview.mp4';
const portraitSource = 'assets/wedding-feature/the-reinhofers-1m09s-1m23s-portrait-preview.mp4';
const portraitQuery = '(max-aspect-ratio: 4/5)';
const huddleSource = 'assets/studio-reel/huddle-preview.mp4';
const studioReel = 'assets/studio-reel/chicagoshots-reel.mp4';
const attribute = (tag, name) => tag?.match(new RegExp('\\s' + name + '="([^"]+)"'))?.[1];

test('the masthead, first wedding excerpt, preview controls and sports paths share the opening', () => {
  const wedding = home.indexOf('data-cover-panel="wedding"');
  const flag = home.indexOf('data-cover-panel="flag"');
  const header = home.indexOf('<header class="site-header"');
  const main = home.indexOf('<main id="main"');
  const weddingDetails = home.indexOf('data-cover-details="wedding"');
  const sportsDetails = home.indexOf('data-cover-details="flag"');
  const work = home.indexOf('<section class="work-library"');
  assert.ok(header > 0 && header < wedding && wedding < flag && flag < main);
  assert.ok(flag < weddingDetails && weddingDetails < sportsDetails && sportsDetails < main && main < work);
  const opening = home.slice(wedding, flag);
  const football = home.slice(flag, home.indexOf('<div class="cover-details"'));
  const details = home.slice(home.indexOf('<div class="cover-details"'), main);
  const weddingCopy = home.slice(weddingDetails, sportsDetails);
  const sportsCopy = home.slice(sportsDetails, work);
  assert.match(home, /<script\b[^>]*src="studio-cover\.js[?"][^>]*defer/);
  const links = [...details.matchAll(/<a\b[^>]*data-cover-select="[^"]+"[^>]*>/g)].map(match => match[0]);
  assert.equal(attribute(links.find(tag => attribute(tag, 'data-cover-select') === 'wedding'), 'href'), '#wedding-film');
  assert.equal(attribute(links.find(tag => attribute(tag, 'data-cover-select') === 'flag'), 'href'), '#sports');
  assert.match(details, /data-cover-select="flag"[^>]*>Sports<\/a>/);
  assert.ok(home.slice(header, wedding).includes('href="request/#contact"'));
  assert.match(home, /<h1 id="studio-title">Film &amp; <em>Photography<\/em><\/h1>/);
  assert.match(details, /data-preview-toggle hidden>Play preview<\/button>/);
  assert.match(details, /href="sports\/">Sports portfolio<\/a>/);
  assert.doesNotMatch(opening + football, /data-cover-select|cover-headline|cover-feature-credit|data-cover-motion|<button\b/);
  assert.doesNotMatch(details, /Watch with sound|wedding-watch|cover-play/);
  assert.match(weddingCopy, />The Reinhofers</);

  const weddingProject = home.slice(work).match(/<a\b[^>]*id="project-wedding"[^>]*>/)?.[0];
  assert.equal(attribute(weddingProject, 'href'), weddingClip);
  assert.equal(attribute(weddingProject, 'data-film-src'), weddingClip);
  const reelCredit = sportsCopy.match(/(<a\b[^>]*id="project-studio-reel"[^>]*>)(.*?)<\/a>/s);
  assert.equal(attribute(reelCredit?.[1], 'href'), studioReel);
  assert.equal(attribute(reelCredit?.[1], 'data-film-src'), studioReel);
  assert.equal(reelCredit?.[2].replace(/<[^>]+>/g, '').trim(), 'ChicagoShots Studio Reel');

  for (const [screen, preview, full] of [[opening, previewSource, weddingClip], [football, huddleSource, studioReel]]) {
    const video = screen.match(/<video\b[^>]*\bdata-cover-preview\b[^>]*>/)?.[0];
    assert.equal(attribute(video, 'data-src'), preview);
    assert.match(video, /\spreload="none"/);
    assert.doesNotMatch(video, /\s(?:src|autoplay|controls)\b/);
    for (const name of ['muted', 'loop', 'playsinline']) assert.match(video, new RegExp('\\s' + name + '\\b'));
    for (const path of [full, preview]) assert.ok(statSync(new URL(path, import.meta.url)).size > 0, path);
  }
  const weddingVideo = opening.match(/<video\b[^>]*data-cover-preview[^>]*>/)?.[0];
  assert.equal(attribute(weddingVideo, 'data-portrait-src'), portraitSource);
  const portraitPoster = [...opening.matchAll(/<source\b[^>]*>/g)].map(match => match[0])
    .find(source => attribute(source, 'media')?.replace(/\s/g, '') === portraitQuery.replace(/\s/g, ''));
  assert.equal(attribute(portraitPoster, 'srcset'), 'assets/wedding-feature/opening-portrait.webp');
  assert.ok(statSync(new URL(portraitSource, import.meta.url)).size > 0);
  assert.ok(statSync(new URL(attribute(portraitPoster, 'srcset'), import.meta.url)).size > 0);
  const landscapePoster = opening.match(/<img\b[^>]*fetchpriority="high"[^>]*>/)?.[0];
  assert.equal(attribute(landscapePoster, 'sizes'), '(min-width: 901px) min(56vw, 960px), 92vw');
  assert.match(football, /Soldier Field/);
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

function fixture({ observer = true, hash = '', portrait = false } = {}) {
  const intersections = new Map();
  const scrolls = [];
  const focusChanges = [];
  function screen(key, id, src) {
    const panel = element();
    panel.id = id;
    panel.dataset.coverPanel = key;
    panel.focus = options => focusChanges.push({ panel: id, options });
    panel.scrollIntoView = options => scrolls.push({ panel: id, options });
    const details = element();
    details.dataset.coverDetails = key;
    const link = element();
    link.dataset.coverSelect = key;
    link.hash = '#' + id;
    const video = element();
    const plays = [];
    const sources = [];
    const setAttribute = video.setAttribute.bind(video);
    video.setAttribute = (name, value) => {
      setAttribute(name, value);
      if (name === 'src') {
        sources.push(value);
        video.currentTime = 0;
      }
    };
    Object.defineProperty(video, 'src', {
      get() { return video.getAttribute('src') ?? undefined; },
      set(value) { video.setAttribute('src', value); },
    });
    Object.assign(video, {
      dataset: { src }, paused: true, currentTime: 0,
      hasAttribute: name => name === 'src' && video.src !== undefined,
      pause() { this.paused = true; },
      play() {
        this.paused = false;
        return new Promise((resolve, reject) => plays.push({ resolve, reject }));
      },
    });
    panel.querySelector = selector => selector === '[data-cover-preview]' ? video : null;
    return { panel, details, link, video, plays, sources,
      intersect(value) { intersections.get(video)([{ target: video, isIntersecting: value }]); },
    };
  }
  const wedding = screen('wedding', 'wedding-film', previewSource);
  wedding.video.dataset.portraitSrc = portraitSource;
  const flag = screen('flag', 'sports', huddleSource);
  const root = element();
  const detailRegion = element();
  root.querySelectorAll = selector => ({
    '[data-cover-panel]': [wedding.panel, flag.panel],
  })[selector] ?? [];
  detailRegion.querySelectorAll = selector => ({
    '[data-cover-details]': [wedding.details, flag.details], '[data-cover-select]': [wedding.link, flag.link],
  })[selector] ?? [];
  const reduced = Object.assign(element(), { matches: false });
  const aspectRatio = Object.assign(element(), { matches: portrait, media: portraitQuery });
  const connection = Object.assign(element(), { saveData: false, effectiveType: '4g' });
  const document = Object.assign(element(), { hidden: false, modal: false, documentElement: { dataset: {} } });
  document.querySelector = selector => ({
    '.studio-cover': root, '.cover-details': detailRegion, 'dialog[open]': document.modal ? {} : null,
  })[selector] ?? null;
  class IntersectionObserver {
    constructor(callback) { this.callback = callback; }
    observe(target) {
      assert.ok(target === wedding.video || target === flag.video);
      intersections.set(target, this.callback);
    }
  }
  const location = { hash };
  const window = Object.assign(element(), {
    matchMedia: query => query.replace(/\s/g, '') === portraitQuery.replace(/\s/g, '') ? aspectRatio
      : query === '(max-width: 900px)' ? Object.assign(element(), { matches: false }) : reduced,
    location,
    history: { pushState(_value, _unused, newHash) { location.hash = newHash; } },
    scrollTo(...args) { scrolls.push(args); },
    requestAnimationFrame(callback) { callback(0); },
  });
  if (observer) window.IntersectionObserver = IntersectionObserver;
  vm.runInNewContext(code, { window, document, navigator: { connection }, location, IntersectionObserver });
  return { ...wedding, root, wedding, flag, document, reduced, connection, window, scrolls, focusChanges,
    visit(next) { location.hash = next; window.emit('hashchange'); },
    rotate(portraitMode) { aspectRatio.matches = portraitMode; aspectRatio.emit('change'); },
  };
}

function assertSelected(chosen, other) {
  assert.equal(chosen.panel.hidden, false);
  assert.equal(other.panel.hidden, true);
  assert.equal(chosen.details.hidden, false);
  assert.equal(other.details.hidden, true);
  assert.equal(chosen.link.getAttribute('aria-current'), 'true');
  assert.equal(other.link.getAttribute('aria-current'), null);
}

test('choosing a different cover from the details updates the URL and returns focus to the film', () => {
  const f = fixture();
  assert.deepEqual(f.scrolls, []);
  assert.deepEqual(f.focusChanges, []);
  f.flag.link.emit('click');
  assertSelected(f.flag, f.wedding);
  assert.equal(f.window.location.hash, '#sports');
  assert.equal(f.scrolls.length, 1);
  assert.equal(f.focusChanges.length, 1);
  assert.equal(f.focusChanges[0].panel, 'sports');
  f.flag.link.emit('click');
  assert.equal(f.scrolls.length, 1, 'choosing the active cover keeps the reader in the details');
  assert.equal(f.focusChanges.length, 1);
});

test('wedding leads first visits; choosing Sports stops its playback', () => {
  const f = fixture();
  assertSelected(f.wedding, f.flag);
  f.intersect(true);
  f.flag.intersect(false);
  assert.equal(f.flag.video.src, undefined);
  assert.equal(f.video.src, previewSource);
  f.flag.link.emit('click');
  assertSelected(f.flag, f.wedding);
  assert.ok(f.video.paused);
  f.visit('#sports');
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

test('portrait arrivals request the vertical excerpt and rotating switches only the wedding source', () => {
  const f = fixture({ portrait: true });
  f.intersect(true);
  assert.deepEqual(f.sources, [portraitSource]);
  f.video.currentTime = 6.25;
  f.rotate(false);
  assert.deepEqual(f.sources, [portraitSource, previewSource]);
  assert.equal(f.video.currentTime, 6.25, 'Rotating resumes the same moment of the wedding excerpt');
  assert.equal(f.video.paused, false);
  assert.deepEqual(f.flag.sources, []);
  f.visit('#flag-football');
  f.flag.intersect(true);
  f.rotate(true);
  assert.deepEqual(f.flag.sources, [huddleSource]);
  assert.deepEqual(f.sources, [portraitSource, previewSource]);
  f.visit('#wedding-film');
  f.intersect(true);
  assert.equal(f.video.src, portraitSource);
});

test('rotating offscreen defers the new film until the cover is visible', () => {
  const f = fixture();
  f.intersect(true);
  f.intersect(false);
  const playsBefore = f.plays.length;
  f.rotate(true);
  assert.equal(f.video.paused, true);
  assert.equal(f.plays.length, playsBefore);
  assert.deepEqual(f.sources, [previewSource]);
  f.intersect(true);
  assert.equal(f.video.src, portraitSource);
  assert.equal(f.video.paused, false);
});

test('a change in orientation respects reduced motion and leaves the responsive poster in place', () => {
  const f = fixture();
  f.reduced.matches = true;
  f.intersect(true);
  f.rotate(true);
  assert.deepEqual(f.sources, []);
  assert.equal(f.plays.length, 0);
  f.reduced.matches = false;
  f.reduced.emit('change');
  assert.deepEqual(f.sources, [portraitSource]);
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
  assert.equal(unsupported.plays.length, 0);
});

for (const [name, apply, release] of [
  ['reduced motion', f => { f.reduced.matches = true; }, f => { f.reduced.matches = false; f.reduced.emit('change'); }],
  ['save data', f => { f.connection.saveData = true; }, f => { f.connection.saveData = false; f.connection.emit('change'); }],
  ['slow connection', f => { f.connection.effectiveType = '2g'; }, f => { f.connection.effectiveType = '4g'; f.connection.emit('change'); }],
  ['site motion preference', f => { f.document.documentElement.dataset.pageMotion = 'off'; }, f => { f.document.documentElement.dataset.pageMotion = 'on'; f.document.emit('chicagoshots:motion-change'); }],
  ['hidden tab', f => { f.document.hidden = true; }, f => { f.document.hidden = false; f.document.emit('visibilitychange'); }],
  ['open cinema', f => { f.document.modal = true; }, f => { f.document.modal = false; f.document.emit('chicagoshots:motion-change'); }],
]) {
  test(name + ' suppresses the initial network request and playback', () => {
    const f = fixture();
    apply(f);
    f.intersect(true);
    assert.equal(f.video.src, undefined);
    assert.equal(f.plays.length, 0);
    release(f);
    assert.equal(f.video.src, previewSource);
    assert.equal(f.plays.length, 1);
    apply(f);
    f.document.emit('chicagoshots:motion-change');
    assert.ok(f.video.paused);
  });
}

test('the preview pauses offscreen and resumes from the same playhead when the visitor returns', () => {
  const f = fixture();
  f.intersect(true);
  f.video.currentTime = 3.5;
  f.intersect(false);
  assert.ok(f.video.paused);
  f.intersect(true);
  assert.equal(f.plays.length, 2);
  assert.equal(f.video.currentTime, 3.5);
  assert.equal(f.video.paused, false);
});

test('play policy rejection restores the poster and retries when the cover re-enters view', async () => {
  const f = fixture();
  f.intersect(true);
  f.video.emit('playing');
  f.plays[0].reject(new DOMException('Gesture required', 'NotAllowedError'));
  await Promise.resolve();
  assert.ok(f.video.paused);
  assert.equal(f.video.classList.contains('has-frame'), false);
  assert.equal(f.plays.length, 1, 'Autoplay refusal must not keep retrying while the page is idle');
  f.intersect(false);
  f.intersect(true);
  assert.equal(f.plays.length, 2);
  f.video.emit('playing');
  assert.ok(f.video.classList.contains('has-frame'));
});

test('a media error restores the poster and skips further playback for the failed source', () => {
  const f = fixture();
  f.intersect(true);
  f.video.emit('playing');
  f.video.emit('error');
  assert.equal(f.video.classList.contains('has-frame'), false);
  assert.ok(f.video.paused);
  f.intersect(false);
  f.intersect(true);
  assert.equal(f.plays.length, 1);
  f.rotate(true);
  assert.equal(f.video.src, portraitSource);
  assert.equal(f.plays.length, 2);
});

test('late rejection from an earlier play request leaves the newer playback active', async () => {
  const f = fixture();
  f.intersect(true);
  f.intersect(false);
  f.intersect(true);
  f.plays[0].reject(new DOMException('Old request', 'NotAllowedError'));
  await Promise.resolve();
  assert.equal(f.video.paused, false);
  assert.equal(f.plays.length, 2);
});
