import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

// Drive isolated media-event fixtures; no browser, network or real video playback.
// Verify continuity, failure recovery, fallback controls and reduced-motion behavior.
const code = fs.readFileSync(new URL('./sports/media.js', import.meta.url), 'utf8');
class Element {
  constructor() {
    this.handlers = new Map(); this.attributes = new Map(); this.dataset = {}; this.hidden = false; this.textContent = '';
    this.classes = new Set();
    this.classList = {
      add: value => this.classes.add(value), remove: value => this.classes.delete(value), contains: value => this.classes.has(value),
      toggle: (value, force) => { const add = force ?? !this.classes.has(value); if (add) this.classes.add(value); else this.classes.delete(value); return add; },
    };
  }
  addEventListener(name, fn) { if (!this.handlers.has(name)) this.handlers.set(name, []); this.handlers.get(name).push(fn); }
  emit(name, event = {}) { if (name === 'loadedmetadata') this.readyState = 1; for (const fn of this.handlers.get(name) ?? []) fn({ type: name, target: this, ...event }); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  focus(options) { this.focused = true; this.focusOptions = options; }
  scrollIntoView(options) { this.scrollOptions = options; }
}
function fixture(reduced = false, withMoments = false) {
  const films = Array.from({ length: 3 }, (_, i) => {
    const film = new Element();
    const elements = Object.fromEntries(['start', 'theater', 'retry', 'status', 'source', 'media', 'direct'].map(name => [name, new Element()]));
    elements.start.hidden = elements.theater.hidden = elements.retry.hidden = true;
    elements.momentStrip = new Element(); elements.momentStrip.hidden = true;
    elements.moments = withMoments && i === 1 ? [30, 105, 180, 270, 360].map(time => {
      const moment = new Element(); moment.dataset.filmSeek = String(time); return moment;
    }) : [];
    elements.source.src = `https://chicagoshots.com/film-${i}.mp4`;
    film.querySelector = selector => ({
      '[data-film-start]': elements.start, '[data-film-theater]': elements.theater,
      '[data-film-retry]': elements.retry, '[data-film-status]': elements.status,
      '.sports-film-media': elements.media, '[data-film-source]': elements.direct,
      '[data-film-moments]': elements.momentStrip,
    })[selector];
    film.querySelectorAll = selector => selector === '[data-film-seek]' ? elements.moments : [];
    const player = new Element();
    player.currentTime = 0; player.duration = 100; player.readyState = 0; player.paused = true; player.ended = false; player.loads = 0; player.plays = 0;
    player.closest = () => film; player.querySelector = () => elements.source;
    player.pause = () => { if (!player.paused) { player.paused = true; player.emit('pause'); } };
    player.play = () => {
      player.plays++;
      if (player.nextError) { const error = player.nextError; player.nextError = null; return Promise.reject(error); }
      player.paused = false; player.emit('play'); return Promise.resolve();
    };
    player.load = () => { player.loads++; player.currentTime = 0; player.readyState = 0; player.error = null; player.emit('loadstart'); };
    film.player = player; film.elements = elements;
    return film;
  });
  const document = {
    fullscreenElement: null,
    querySelectorAll: selector => selector === '.sports-film' ? films : films.map(film => film.player),
    querySelector: () => null,
  };
  vm.runInNewContext(code, { document, window: { matchMedia: () => ({ matches: reduced }) }, console });
  return { films, document };
}
let checks = 0;
function check(test) { test(); checks++; }
const { films, document } = fixture();
const [a, b] = films;
check(() => assert.equal(a.player.loads, 0, 'No film downloads are requested at initialization'));
check(() => assert.equal(a.elements.theater.hidden, false));
check(() => assert.equal(a.elements.direct.href, a.elements.source.src));
check(() => assert.equal(a.elements.retry.hidden, true));
a.elements.start.emit('click');
check(() => assert.equal(a.elements.status.textContent, 'Loading film…'));
check(() => assert.equal(a.elements.media.getAttribute('aria-busy'), 'true'));
check(() => assert.equal(a.player.controls, true));
check(() => assert.equal(a.elements.start.hidden, true));
a.player.emit('playing');
check(() => assert.equal(a.elements.status.textContent, ''));
check(() => assert.equal(a.dataset.playbackState, 'playing'));
a.player.currentTime = 43.25;
const originalPlayer = a.player, originalSource = a.elements.source.src, plays = a.player.plays;
a.elements.theater.emit('click');
check(() => assert.equal(a.classList.contains('is-theater'), true));
check(() => assert.equal(a.elements.theater.getAttribute('aria-pressed'), 'true'));
check(() => assert.equal(a.player, originalPlayer));
check(() => assert.equal(a.player.currentTime, 43.25));
check(() => assert.equal(a.elements.source.src, originalSource));
check(() => assert.equal(a.player.loads, 0));
check(() => assert.equal(a.player.plays, plays));
check(() => assert.equal(a.player.paused, false));
b.elements.theater.emit('click');
check(() => assert.equal(a.classList.contains('is-theater'), false));
check(() => assert.equal(a.elements.theater.getAttribute('aria-pressed'), 'false'));
check(() => assert.equal(b.classList.contains('is-theater'), true));
check(() => assert.equal(a.player.currentTime, 43.25));
document.fullscreenElement = b.player;
b.emit('keydown', { key: 'Escape' });
check(() => assert.equal(b.classList.contains('is-theater'), true, 'Native fullscreen Escape is not intercepted'));
document.fullscreenElement = null;
b.emit('keydown', { key: 'Escape' });
check(() => assert.equal(b.classList.contains('is-theater'), false));
check(() => assert.equal(b.elements.theater.focused, true));
a.player.emit('waiting');
check(() => assert.equal(a.elements.status.textContent, 'Buffering film…'));
a.player.emit('stalled');
check(() => assert.match(a.elements.status.textContent, /open the video directly/));
a.player.emit('canplay');
check(() => assert.equal(a.elements.status.textContent, '', 'Buffer recovery clears delayed-loading status'));
a.player.readyState = 4;
a.player.emit('stalled');
check(() => assert.equal(a.elements.status.textContent, '', 'A fully buffered film does not display a stalled-network warning'));
a.player.emit('error');
check(() => assert.equal(a.elements.retry.hidden, false));
check(() => assert.equal(a.dataset.playbackState, 'error'));
check(() => assert.equal(a.elements.media.getAttribute('aria-busy'), 'false'));
a.elements.retry.emit('click');
check(() => assert.equal(a.player.loads, 1, 'Only explicit retry reloads media'));
check(() => assert.equal(a.elements.retry.hidden, true));
a.player.emit('loadedmetadata');
check(() => assert.equal(a.player.currentTime, 43.25, 'Retry restores the interrupted playhead'));
a.player.emit('playing');
check(() => assert.equal(a.elements.status.textContent, ''));
a.elements.source.emit('error');
check(() => assert.equal(a.dataset.playbackState, 'error', 'Source-element failures have outside fallback UI'));
b.player.nextError = Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
b.elements.start.emit('click');
await new Promise(resolve => setImmediate(resolve));
check(() => assert.match(b.elements.status.textContent, /Press Play in the video controls/));
check(() => assert.equal(b.elements.retry.hidden, true));
const quiet = fixture(true).films[0];
quiet.elements.theater.emit('click');
check(() => assert.equal(quiet.scrollOptions.behavior, 'instant', 'Reduced motion avoids smooth scrolling'));
const unstable = fixture().films[0];
unstable.player.currentTime = 73.5;
unstable.player.emit('error');
unstable.elements.retry.emit('click');
unstable.player.emit('error');
unstable.elements.retry.emit('click');
unstable.player.emit('loadedmetadata');
check(() => assert.equal(unstable.player.loads, 2));
check(() => assert.equal(unstable.player.currentTime, 73.5, 'Repeated failures before metadata do not erase the interrupted playhead'));
const chapter = fixture(false, true).films[1];
chapter.player.duration = 421;
const chapterPlayer = chapter.player;
check(() => assert.equal(chapter.elements.momentStrip.hidden, false));
chapter.elements.moments[0].emit('click');
chapter.elements.moments[2].emit('click');
check(() => assert.equal(chapter.player.currentTime, 0, 'Unloaded films wait for metadata before seeking'));
check(() => assert.equal(chapter.player.loads, 0, 'Moment activation uses the existing media request'));
chapter.player.emit('loadedmetadata');
check(() => assert.equal(chapter.player.currentTime, 180, 'The latest pre-metadata moment selection wins'));
check(() => assert.equal(chapter.elements.moments[2].getAttribute('aria-current'), 'true'));
chapter.elements.theater.emit('click');
chapter.elements.moments[4].emit('click');
check(() => assert.equal(chapter.player.currentTime, 360));
check(() => assert.equal(chapter.player, chapterPlayer));
check(() => assert.equal(chapter.classList.contains('is-theater'), true));
check(() => assert.equal(chapter.player.loads, 0, 'Seeking an already-loaded film does not reload'));
chapter.player.emit('error');
chapter.elements.moments[1].emit('click');
chapter.player.emit('loadedmetadata');
check(() => assert.equal(chapter.player.currentTime, 105, 'A moment selected after failure overrides the old retry playhead'));
check(() => assert.equal(chapter.player.loads, 1));
chapter.player.currentTime = 275;
chapter.player.emit('timeupdate');
check(() => assert.equal(chapter.elements.moments[3].getAttribute('aria-current'), 'true', 'Native seeking keeps the frame strip current'));
console.log(`${checks} film-player VM checks passed.`);

