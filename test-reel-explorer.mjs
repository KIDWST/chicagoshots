import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Test the real reel controller against the actual collection, with no network or browser.
const source = readFileSync(new URL('./sports/media.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('./sports/index.html', import.meta.url), 'utf8');
const reels = [...html.matchAll(/<a href="([^"]+)" data-reel-id="([^"]+)">\s*<img src="([^"]+)".*?<strong>(.*?)<\/strong>/gs)];
assert.deepEqual(reels.map(reel => reel[2]), [
  'DW0FLA-jKeY', 'DTAvhqZDmvO', 'DRtOdDygmUZ', 'DPjGdh3DfUS',
  'DRpPc03jk-P', 'DONHuGxiA1s', 'DPe7e5SDkZs', 'DVtLsi6EdV8',
], 'The Sportsfolio deck contains all eight athlete and team reels');
const reelCount = reels.length;
let document, created = [];
class Element {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase(); this.children = []; this.parentElement = null; this.dataset = {};
    this.attributes = new Map(); this.events = new Map(); this.queries = new Map(); this.hidden = false;
    this.classes = new Set(); this.offsetLeft = 0; this.offsetWidth = 64; this.clientWidth = 500; this.scrollLeft = 0;
    this.styles = new Map(); this.style = { setProperty: (key, value) => this.styles.set(key, value), removeProperty: key => this.styles.delete(key) };
    this.classList = {
      add: value => this.classes.add(value), remove: value => this.classes.delete(value), contains: value => this.classes.has(value),
    };
  }
  append(...nodes) { for (const node of nodes) { node.parentElement = this; node.offsetLeft = this.children.length * 80; this.children.push(node); } }
  get textContent() { return this._text ?? ''; }
  set textContent(value) { this._text = value; this.children = []; }
  replaceChildren(...nodes) { this.textContent = ''; for (const node of nodes) { if (typeof node === 'string') this._text += node; else this.append(node); } }
  querySelector(selector) { return this.queries.get(selector)?.[0] ?? null; }
  querySelectorAll(selector) { return this.queries.get(selector) ?? []; }
  contains(node) { for (let at = node; at; at = at.parentElement) if (at === this) return true; return false; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); if (name === 'src') this.src = ''; }
  closest(selector) { for (let node = this; node; node = node.parentElement) if (selector === '[hidden]' && node.hidden) return node; return null; }
  addEventListener(name, handler) { if (!this.events.has(name)) this.events.set(name, []); this.events.get(name).push(handler); }
  emit(name, extra = {}) {
    const event = { type: name, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra };
    for (const handler of this.events.get(name) ?? []) handler(event);
    return event;
  }
  focus(options) { document.activeElement = this; this.focusOptions = options; }
  click() { this.emit('click', { button: 0 }); }
  scrollIntoView(options) { this.scrollOptions = options; }
  scrollTo(options) { this.scrollLeft = options.left; }
  setPointerCapture(id) { this.captured = id; }
  hasPointerCapture(id) { return this.captured === id; }
  releasePointerCapture() { this.captured = null; this.emit('lostpointercapture', { pointerId: 7 }); }
}
function node(parent, selector, tag = 'div') {
  const element = new Element(tag); parent.append(element); parent.queries.set(selector, [element]); return element;
}
const carousel = new Element();
const track = node(carousel, '[data-reel-track]', 'ul');
const navigation = node(carousel, '[data-reel-navigation]');
const index = node(carousel, '[data-reel-index]');
const announcement = node(carousel, '[data-reel-announcement]', 'p');
const modeControls = node(carousel, '[data-reel-view-controls]');
const deck = new Element('button'), wall = new Element('button');
deck.dataset.reelView = 'deck'; wall.dataset.reelView = 'wall'; modeControls.append(deck, wall);
carousel.queries.set('[data-reel-view]', [deck, wall]);
const ambient = [new Element(), new Element()]; carousel.append(...ambient); carousel.queries.set('[data-reel-ambient]', ambient);
const play = node(navigation, '[data-reel-play]', 'button');
const previous = node(navigation, '[data-reel-prev]', 'button');
const next = node(navigation, '[data-reel-next]', 'button');
const counter = node(carousel, '[data-reel-count]', 'span');
const cards = [], links = [];
for (const [, href, id, poster, title] of reels) {
  const card = new Element('li'), link = new Element('a'), image = new Element('img'), strong = new Element('strong');
  link.href = href; link.dataset.reelId = id; image.src = poster; strong.textContent = title;
  card.append(link); link.append(image, strong); track.append(card);
  card.queries.set('[data-reel-id]', [link]); link.queries.set('img', [image]); link.queries.set('strong', [strong]);
  cards.push(card); links.push(link);
}
track.queries.set('[data-reel-card]', cards);
document = {
  activeElement: null,
  querySelectorAll: () => [], querySelector: () => null,
  createElement: tag => { const element = new Element(tag); created.push(element); return element; },
};
const context = { document, window: { matchMedia: () => ({ matches: false }) }, performance: { now: () => 1000 }, console };
vm.runInNewContext(source, context);
const selected = [], played = [];
const controller = context.enhanceReelCarousel(carousel, link => selected.push(link), link => played.push(link));
const markers = [...index.children];
let checks = 0;
function check(test) { test(); checks++; }
check(() => assert.equal(carousel.dataset.reelView, 'deck'));
check(() => assert.equal(counter.textContent, `1 / ${reelCount}`));
check(() => assert.equal(modeControls.hidden, false));
check(() => assert.equal(deck.getAttribute('aria-pressed'), 'true'));
check(() => assert.equal(links.filter(link => link.tabIndex === 0).length, 1));
check(() => assert.equal(created.filter(element => element.tagName === 'VIDEO').length, 0, 'Mode controls do not duplicate video elements'));
markers[3].emit('click');
check(() => assert.equal(counter.textContent, `4 / ${reelCount}`));
const originalCards = [...track.children], originalLinks = [...links];
links[3].focus();
wall.emit('click');
check(() => assert.equal(carousel.dataset.reelView, 'wall'));
check(() => assert.equal(wall.getAttribute('aria-pressed'), 'true'));
check(() => assert.equal(navigation.hidden, true));
check(() => assert.equal(index.hidden, true));
check(() => assert.equal(document.activeElement, wall, 'Mode changes retain focus on a visible control'));
check(() => assert.equal(carousel.getAttribute('aria-roledescription'), null));
check(() => assert.equal(links.filter(link => link.tabIndex === 0).length, reelCount));
check(() => assert.equal(cards.every(card => card.getAttribute('aria-hidden') === 'false'), true));
check(() => assert.deepEqual(track.children, originalCards, 'The same cards remain in the DOM'));
check(() => assert.deepEqual(links, originalLinks));
const wallKey = carousel.emit('keydown', { key: 'ArrowRight', target: links[3] });
check(() => assert.equal(wallKey.defaultPrevented, false, 'Wall mode does not intercept native keyboard navigation'));
check(() => assert.equal(counter.textContent, `4 / ${reelCount}`));
track.emit('pointerdown', { isPrimary: true, button: 0, pointerId: 7, clientX: 100, clientY: 100 });
track.emit('pointermove', { pointerId: 7, clientX: 180, clientY: 100 });
check(() => assert.equal(track.classes.has('is-dragging'), false, 'Wall mode does not capture scrolling gestures'));
check(() => assert.equal(controller.center(links.at(-1)), false, 'A wall selection can play with one activation'));
check(() => assert.equal(counter.textContent, `${reelCount} / ${reelCount}`));
deck.emit('click');
check(() => assert.equal(carousel.dataset.reelView, 'deck'));
check(() => assert.equal(counter.textContent, `${reelCount} / ${reelCount}`, 'Returning to Deck preserves selection'));
check(() => assert.equal(links.at(-1).tabIndex, 0));
check(() => assert.equal(links.filter(link => link.tabIndex === 0).length, 1));
check(() => assert.equal(navigation.hidden, false));
check(() => assert.equal(index.hidden, false));
check(() => assert.equal(document.activeElement, deck));
check(() => assert.equal(carousel.getAttribute('aria-roledescription'), 'carousel'));
const deckKey = carousel.emit('keydown', { key: 'ArrowRight', target: links.at(-1) });
check(() => assert.equal(deckKey.defaultPrevented, true));
check(() => assert.equal(counter.textContent, `1 / ${reelCount}`, 'Deck keyboard navigation wraps'));
check(() => assert.equal(controller.center(links[2]), true, 'An off-center deck cover centers before playing'));
check(() => assert.equal(controller.center(links[2]), false, 'An active deck cover plays on activation'));
play.emit('click');
check(() => assert.equal(played.at(-1), links[2]));
track.emit('pointerdown', { isPrimary: true, button: 0, pointerId: 7, clientX: 100, clientY: 100 });
track.emit('pointermove', { pointerId: 7, clientX: 180, clientY: 100 });
check(() => assert.equal(track.classes.has('is-dragging'), true));
wall.emit('click');
check(() => assert.equal(track.classes.has('is-dragging'), false));
check(() => assert.equal(track.captured, null));
check(() => assert.equal(track.styles.size, 0, 'Changing mode clears incomplete drag state'));
check(() => assert.equal(created.length, reelCount * 2, 'Each reel creates one thumbnail and one marker button'));

// Exercise the real inline-player recovery as well as collection navigation.
const recoveryPlayer = new Element(); recoveryPlayer.id = 'sports-reel-player'; recoveryPlayer.hidden = true;
const recoveryVideo = node(recoveryPlayer, '[data-sports-reel-video]', 'video');
const recoveryTitle = node(recoveryPlayer, '[data-sports-reel-title]', 'h3');
const recoveryStatus = node(recoveryPlayer, '[data-sports-reel-status]', 'p');
const recoveryStop = node(recoveryPlayer, '[data-sports-reel-stop]', 'button');
const recoveryLinks = reels.slice(0, 2).map(([, href, id, poster, title]) => {
  const link = new Element('a'); link.href = href; link.dataset.reelId = id;
  const strong = node(link, 'strong', 'strong'); strong.textContent = title;
  const image = node(link, 'img', 'img'); image.src = poster;
  return link;
});
const attempts = [];
recoveryVideo.src = ''; recoveryVideo.error = null; recoveryVideo.loads = 0;
recoveryVideo.paused = true; recoveryVideo.readyState = 0;
recoveryVideo.pause = () => { recoveryVideo.paused = true; };
recoveryVideo.load = () => { recoveryVideo.loads++; recoveryVideo.error = null; };
recoveryVideo.play = () => { recoveryVideo.paused = false; return new Promise((resolve, reject) => attempts.push({ resolve, reject })); };
document = {
  activeElement: null, fullscreenElement: null,
  querySelectorAll: selector => selector === '[data-reel-id]' ? recoveryLinks : selector === '.sports-film video, [data-sports-reel-video]' ? [recoveryVideo] : [],
  querySelector: selector => selector === '[data-sports-reel-player]' ? recoveryPlayer : null,
  createElement: tag => new Element(tag),
};
vm.runInNewContext(source, { document, window: { matchMedia: () => ({ matches: false }) }, console });
const settle = () => new Promise(resolve => setImmediate(resolve));
recoveryLinks[0].click();
check(() => assert.equal(recoveryPlayer.dataset.playbackState, 'loading'));
check(() => assert.equal(recoveryPlayer.getAttribute('aria-busy'), 'true'));
check(() => assert.equal(recoveryVideo.getAttribute('poster'), recoveryLinks[0].querySelector('img').src, 'The same cover fills the player before the film arrives'));
check(() => assert.equal(recoveryStatus.textContent, 'Loading reel…'));
attempts[0].reject(Object.assign(new Error('unsupported'), { name: 'NotSupportedError' }));
await settle();
check(() => assert.match(recoveryStatus.textContent, /couldn’t play/, 'Promise-only failures are visible'));
check(() => assert.equal(recoveryStatus.children.length, 2, 'Failures offer retry and direct-open controls'));
check(() => assert.equal(recoveryStatus.children[1].href, recoveryLinks[0].href));
check(() => assert.equal(recoveryPlayer.getAttribute('aria-busy'), 'false', 'A failed request cannot remain busy'));
recoveryStatus.children[0].click();
check(() => assert.equal(recoveryVideo.loads, 1, 'Retry reloads a failed source even when media.error is absent'));
attempts[1].resolve(); recoveryVideo.emit('playing');
check(() => assert.equal(recoveryStatus.children.length, 0));
check(() => assert.equal(recoveryStatus.textContent, ''));
check(() => assert.equal(recoveryPlayer.dataset.playbackState, 'playing'));
recoveryVideo.emit('waiting');
check(() => assert.equal(recoveryStatus.textContent, 'Buffering reel…'));
check(() => assert.equal(recoveryPlayer.getAttribute('aria-busy'), 'true'));
recoveryVideo.emit('stalled');
check(() => assert.match(recoveryStatus.textContent, /Loading is taking longer/));
check(() => assert.equal(recoveryStatus.children.length, 2, 'A stalled stream has actionable recovery controls'));
recoveryVideo.readyState = 4; recoveryVideo.emit('canplay');
check(() => assert.equal(recoveryStatus.textContent, ''));
check(() => assert.equal(recoveryPlayer.getAttribute('aria-busy'), 'false'));
recoveryVideo.emit('stalled');
check(() => assert.equal(recoveryStatus.textContent, '', 'A fully buffered stream never claims a loading problem'));
recoveryVideo.readyState = 2; recoveryVideo.emit('waiting');
recoveryVideo.paused = true; recoveryVideo.emit('pause');
check(() => assert.equal(recoveryPlayer.dataset.playbackState, 'paused', 'Native pause ends the buffering presentation'));
check(() => assert.equal(recoveryPlayer.getAttribute('aria-busy'), 'false'));
check(() => assert.equal(recoveryStatus.textContent, ''));
recoveryVideo.emit('waiting'); recoveryVideo.emit('stalled');
check(() => assert.equal(recoveryPlayer.dataset.playbackState, 'paused', 'Late network events cannot overwrite a deliberate pause'));
recoveryVideo.paused = false; recoveryVideo.emit('play'); recoveryVideo.emit('stalled');
check(() => assert.equal(recoveryStatus.children.length, 2, 'A resumed native request retains stalled-stream recovery'));
recoveryVideo.emit('playing');
recoveryLinks[1].click();
attempts[2].reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
await settle();
check(() => assert.match(recoveryStatus.textContent, /Press Play in the video controls/));
check(() => assert.equal(recoveryStatus.children.length, 0, 'Autoplay blocking leaves native controls as the recovery path'));
check(() => assert.equal(recoveryPlayer.getAttribute('aria-busy'), 'false'));
recoveryLinks[0].click();
recoveryLinks[1].click();
attempts[3].reject(new Error('stale failure'));
await settle();
check(() => assert.equal(recoveryStatus.textContent, 'Loading reel…', 'A stale failed request cannot replace the next reel status'));
attempts[4].resolve();
recoveryVideo.error = { code: 2 }; recoveryVideo.emit('error');
check(() => assert.equal(recoveryStatus.children[1].href, recoveryLinks[1].href, 'Media-error fallback targets the current reel'));
recoveryVideo.paused = true; recoveryVideo.emit('pause');
check(() => assert.equal(recoveryPlayer.dataset.playbackState, 'error', 'Pausing a failed reel retains error recovery'));
check(() => assert.equal(recoveryStatus.children.length, 2));
recoveryLinks[0].click();
recoveryStop.click();
attempts[5].reject(new Error('closed failure'));
await settle();
check(() => assert.equal(recoveryPlayer.hidden, true));
check(() => assert.equal(recoveryStatus.textContent, '', 'A closed request cannot show stale recovery controls'));
check(() => assert.equal(recoveryPlayer.getAttribute('aria-busy'), 'false'));
check(() => assert.equal(recoveryVideo.getAttribute('poster'), null, 'Closing releases the poster as well as the media'));
check(() => assert.equal(document.activeElement, recoveryLinks[0]));
check(() => assert.equal(recoveryLinks[0].scrollOptions.block, 'center', 'Closing returns the originating cover to view after player scrolling'));
recoveryLinks[1].click();
document.fullscreenElement = recoveryVideo;
recoveryPlayer.emit('keydown', { key: 'Escape' });
check(() => assert.equal(recoveryPlayer.hidden, false, 'Native fullscreen Escape is not intercepted'));
document.fullscreenElement = null;
recoveryPlayer.emit('keydown', { key: 'Escape' });
check(() => assert.equal(recoveryPlayer.hidden, true));
console.log(`${checks} reel-explorer VM checks passed.`);
