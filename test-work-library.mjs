import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Isolated event fixtures only. There is no browser, network or media download.
const code = fs.readFileSync(new URL('./work-library.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const markup = html.match(/<section class="work-library"[\s\S]*?<\/section>/)?.[0];
assert.ok(markup, 'The work library must be present in the page');
const cardMarkup = [...markup.matchAll(/<article\b[^>]*data-work-card[^>]*>[\s\S]*?<\/article>/g)].map(match => match[0]);
const filterNames = [...markup.matchAll(/data-work-filter="([^"]+)"/g)].map(match => match[1]);
let checks = 0;
function equal(actual, expected, message) { assert.equal(actual, expected, message); checks++; }
function check(value, message) { assert.ok(value, message); checks++; }

class Element {
  constructor() {
    this.handlers = new Map(); this.attributes = new Map(); this.dataset = {}; this.hidden = false;
    this.textContent = ''; this.classes = new Set();
    this.classList = { add: name => this.classes.add(name), remove: name => this.classes.delete(name), contains: name => this.classes.has(name) };
  }
  addEventListener(name, handler) { if (!this.handlers.has(name)) this.handlers.set(name, []); this.handlers.get(name).push(handler); }
  emit(name, event = {}) { for (const handler of this.handlers.get(name) || []) handler({ target: this, type: name, ...event }); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  hasAttribute(name) { return this.attributes.has(name); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
}

function fixture({ reduced = false, saveData = false, effectiveType = '4g', hover = true } = {}) {
  const filters = new Element(); filters.hidden = true;
  const wall = new Element(), result = new Element(), viewer = new Element(); viewer.hidden = true;
  result.textContent = '8 projects';
  const buttons = Object.fromEntries(filterNames.map(name => { const button = new Element(); button.dataset.workFilter = name; button.setAttribute('aria-pressed', String(name === 'all')); return [name, button]; }));
  filters.querySelectorAll = () => Object.values(buttons);
  const cards = cardMarkup.map((markup, index) => {
    const card = new Element(); card.dataset.category = markup.match(/data-category="([^"]+)"/)[1];
    const link = new Element();
    let preview = null;
    if (markup.includes('data-card-preview')) {
      preview = new Element(); preview.dataset.src = markup.match(/data-src="([^"]+)"/)[1];
      preview.paused = true; preview.plays = 0; preview.pauses = 0; preview.loads = 0;
      Object.defineProperty(preview, 'src', { get: () => preview.getAttribute('src'), set: value => preview.setAttribute('src', value) });
      preview.play = () => { preview.plays++; preview.paused = false; return Promise.resolve(); };
      preview.pause = () => { preview.pauses++; preview.paused = true; };
      preview.load = () => { preview.loads++; };
    }
    card.querySelector = () => preview;
    card.contains = element => element === card || element === link || element === preview;
    card.link = link; card.preview = preview; card.index = index;
    return card;
  });
  const library = { querySelectorAll: () => cards, querySelector: selector => ({ '[data-work-filters]': filters, '[data-project-wall]': wall, '[data-work-result]': result })[selector] };
  const motion = new Element(); motion.matches = reduced;
  const pointer = new Element(); pointer.matches = hover;
  const connection = new Element(); connection.saveData = saveData; connection.effectiveType = effectiveType;
  const document = new Element(); document.hidden = false; document.querySelector = selector => selector === '.work-library' ? library : viewer;
  const observers = [], mutations = [];
  class IntersectionObserver { constructor(callback) { observers.push(callback); } observe() {} }
  class MutationObserver { constructor(callback) { mutations.push(callback); } observe() {} }
  vm.runInNewContext(code, { document, navigator: { connection }, window: { IntersectionObserver }, IntersectionObserver, MutationObserver, matchMedia: query => query.includes('reduced-motion') ? motion : pointer });
  return { cards, buttons, filters, wall, result, viewer, document, motion, connection,
    filter: name => buttons[name].emit('click'),
    intersection: (card, isIntersecting) => observers[0]([{ target: card, isIntersecting }]),
    modal: open => { viewer.hidden = !open; mutations.forEach(callback => callback()); },
  };
}

equal(cardMarkup.length, 8, 'The library retains all eight project choices');
check(/data-work-filters\s+hidden/.test(markup), 'Filters are hidden until their behavior is initialized');
check(/data-work-result[^>]*aria-live="polite"[^>]*aria-atomic="true"|aria-live="polite"[^>]*aria-atomic="true"[^>]*data-work-result/.test(markup), 'Result changes are announced as a complete phrase');
for (const card of cardMarkup) {
  check(!/<article\b[^>]*\bhidden\b/.test(card), 'Without JavaScript every project remains discoverable');
  check(/<a\b[^>]*href="[^"]+"[^>]*aria-label="[^"]+"/.test(card), 'Each card has a usable, named link');
  for (const [video] of card.matchAll(/<video\b[^>]*>/g)) {
    check(!/\ssrc=/.test(video), 'Preview media has no initial source');
    check(/preload="none"/.test(video), 'Preview media does not preload');
    check(/muted\b/.test(video) && /playsinline\b/.test(video), 'Preview stays silent and inline');
    check(/tabindex="-1"/.test(video) && /aria-hidden="true"/.test(video), 'Decorative preview cannot become a duplicate keyboard or screen-reader control');
  }
}

{
  const f = fixture();
  equal(f.filters.hidden, false, 'Filters become available after initialization');
  for (const { preview } of f.cards) if (preview) { equal(preview.hasAttribute('src'), false); equal(preview.plays, 0); equal(preview.loads, 0); }
  for (const [name, expected] of [['sports', 5], ['weddings', 1], ['brands', 1], ['podcasts', 1], ['photography', 1], ['all', 8]]) {
    f.filter(name);
    equal(f.cards.filter(card => !card.hidden).length, expected, `${name} shows the correct project set`);
    equal(f.result.textContent, `${expected} ${expected === 1 ? 'project' : 'projects'}`);
    equal(f.wall.dataset.count, String(expected));
    equal(f.wall.dataset.filtered, String(name !== 'all'));
    equal(Object.values(f.buttons).filter(button => button.getAttribute('aria-pressed') === 'true').length, 1);
    equal(f.buttons[name].getAttribute('aria-pressed'), 'true');
  }
  // The actual hidden property removes filtered articles and their descendants
  // from rendering, sequential keyboard focus and the accessibility tree.
  f.filter('weddings'); check(f.cards.every(card => card.hidden === !card.dataset.category.split(' ').includes('weddings')));
  f.cards[0].emit('focusin'); equal(f.cards[0].preview.plays, 0, 'Hidden cards cannot begin a preview');
}

{
  const f = fixture(); const [first, second] = f.cards;
  first.emit('pointerenter'); equal(first.preview.src, first.preview.dataset.src); equal(first.preview.plays, 1); first.preview.emit('playing');
  check(first.classList.contains('is-previewing'));
  second.emit('pointerenter'); second.preview.emit('playing');
  equal(first.preview.paused, true, 'Beginning another preview pauses the first');
  equal(first.classList.contains('is-previewing'), false); check(second.classList.contains('is-previewing'));
  equal(f.cards.filter(card => card.preview && !card.preview.paused).length, 1, 'Only one preview plays');
  second.emit('pointerleave'); equal(second.preview.paused, true); equal(second.classList.contains('is-previewing'), false);
  first.emit('focusin'); first.preview.emit('playing');
  first.emit('focusout', { relatedTarget: first.link }); equal(first.preview.paused, false, 'Moving focus within a card preserves its preview');
  first.emit('focusout', { relatedTarget: f.buttons.all }); equal(first.preview.paused, true);
  first.emit('pointerenter'); f.filter('weddings'); equal(first.preview.paused, true); equal(first.classList.contains('is-previewing'), false);
}

for (const settings of [{ reduced: true }, { saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }]) {
  const f = fixture(settings), card = f.cards[0]; card.emit('pointerenter'); card.emit('focusin');
  equal(card.preview.hasAttribute('src'), false, 'Motion/data preferences prevent even assigning a preview URL');
  equal(card.preview.plays, 0);
}
{
  const f = fixture({ hover: false }), card = f.cards[0]; card.emit('pointerenter');
  equal(card.preview.hasAttribute('src'), false, 'Touch pointers do not trigger hover downloads');
  card.emit('focusin'); equal(card.preview.plays, 1, 'Deliberate keyboard focus can preview on a touch-capable device');
}

{
  const f = fixture(), card = f.cards[0];
  const play = () => { card.emit('pointerenter'); card.preview.emit('playing'); };
  play(); f.modal(true); equal(card.preview.paused, true); equal(card.classList.contains('is-previewing'), false);
  const before = card.preview.plays; card.emit('focusin'); equal(card.preview.plays, before, 'An open cinema dialog prevents card previews');
  f.modal(false); play(); f.document.hidden = true; f.document.emit('visibilitychange'); equal(card.preview.paused, true);
  card.emit('focusin'); equal(card.preview.plays, before + 1, 'A hidden page cannot restart previews');
  f.document.hidden = false; play(); f.intersection(card, false); equal(card.preview.paused, true, 'Offscreen cards stop');
  play(); f.motion.matches = true; f.motion.emit('change'); equal(card.preview.paused, true, 'Reduced-motion changes stop ongoing previews');
  f.motion.matches = false; play(); f.connection.saveData = true; f.connection.emit('change'); equal(card.preview.paused, true, 'Data-saving changes stop ongoing previews');
  f.connection.saveData = false; play(); card.preview.emit('error'); equal(card.preview.paused, true); equal(card.classList.contains('is-previewing'), false);
}

console.log(`${checks} work-library VM/markup checks passed; no browser, network, or production submissions.`);
