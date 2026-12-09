import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Isolated event fixtures only. There is no browser, network or media download.
const code = fs.readFileSync(new URL('./work-library.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const sportsHtml = fs.readFileSync(new URL('./sports/index.html', import.meta.url), 'utf8');
const portfolioHtml = fs.readFileSync(new URL('./portfolio/index.html', import.meta.url), 'utf8');
const markup = html.match(/<section class="work-library"[\s\S]*?<\/section>/)?.[0];
assert.ok(markup, 'The work library must be present in the page');
const cardMarkup = [...markup.matchAll(/<article\b[^>]*data-work-card[^>]*>[\s\S]*?<\/article>/g)].map(match => match[0]);
const filterNames = [...markup.matchAll(/data-work-filter="([^"]+)"/g)].map(match => match[1]);
const scopeNames = [...markup.matchAll(/data-work-scope="([^"]+)"/g)].map(match => match[1]);
const decode = value => String(value).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const attribute = (markup, name) => decode(markup.match(new RegExp('(?:^|\\s)' + name + '="([^"]*)"'))?.[1] || '');
let checks = 0;
function equal(actual, expected, message) { assert.equal(actual, expected, message); checks++; }
function check(value, message) { assert.ok(value, message); checks++; }

class Element {
  constructor() {
    this.handlers = new Map(); this.attributes = new Map(); this.dataset = {}; this.hidden = false;
    this.textContent = ''; this.value = ''; this.focuses = 0; this.classes = new Set();
    this.classList = { add: name => this.classes.add(name), remove: name => this.classes.delete(name), contains: name => this.classes.has(name) };
  }
  addEventListener(name, handler) { if (!this.handlers.has(name)) this.handlers.set(name, []); this.handlers.get(name).push(handler); }
  emit(name, event = {}) { for (const handler of this.handlers.get(name) || []) handler({ target: this, type: name, ...event }); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  hasAttribute(name) { return this.attributes.has(name); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  focus() { this.focuses++; }
}

function fixture({ reduced = false, saveData = false, effectiveType = '4g', hover = true, hash = '' } = {}) {
  const filters = new Element(); filters.hidden = true;
  const wall = new Element(), result = new Element(), viewer = new Element(); viewer.hidden = true;
  const browser = new Element(), search = new Element(), empty = new Element(), reset = new Element(); browser.hidden = empty.hidden = true;
  result.textContent = '19 projects · 18 films';
  const buttons = Object.fromEntries(filterNames.map(name => { const button = new Element(); button.dataset.workFilter = name; button.setAttribute('aria-pressed', String(name === 'all')); return [name, button]; }));
  const scopes = Object.fromEntries(scopeNames.map(name => { const button = new Element(); button.dataset.workScope = name; button.setAttribute('aria-pressed', String(name === 'featured')); return [name, button]; }));
  filters.querySelectorAll = () => Object.values(buttons);
  const cards = cardMarkup.map((markup, index) => {
    const opening = markup.match(/<article\b[^>]*>/)[0];
    const card = new Element(); card.dataset.category = attribute(opening, 'data-category');
    card.dataset.workKind = attribute(opening, 'data-work-kind'); card.dataset.searchText = attribute(opening, 'data-search-text');
    if (/\sdata-featured(?:\s|>)/.test(opening)) card.setAttribute('data-featured', '');
    const linkMarkup = markup.match(/<a\b[^>]*class="project-link"[^>]*>/)[0];
    const link = new Element(); link.id = attribute(linkMarkup, 'id'); link.href = attribute(linkMarkup, 'href');
    card.title = decode(markup.match(/<h3>([\s\S]*?)<\/h3>/)[1]);
    card.textContent = decode(markup.replace(/<[^>]*>/g, ' '));
    let preview = null;
    if (markup.includes('data-card-preview')) {
      preview = new Element(); preview.dataset.src = markup.match(/data-src="([^"]+)"/)[1];
      preview.paused = true; preview.plays = 0; preview.pauses = 0; preview.loads = 0;
      Object.defineProperty(preview, 'src', { get: () => preview.getAttribute('src'), set: value => preview.setAttribute('src', value) });
      preview.play = () => { preview.plays++; preview.paused = false; return Promise.resolve(); };
      preview.pause = () => { preview.pauses++; preview.paused = true; };
      preview.load = () => { preview.loads++; };
    }
    card.querySelector = selector => selector === '.project-link' ? link : selector === '[data-card-preview]' ? preview : null;
    card.contains = element => element === card || element === link || element === preview;
    card.link = link; card.preview = preview; card.index = index;
    return card;
  });
  const library = { querySelectorAll: selector => selector === '[data-work-card]' ? cards : Object.values(scopes), querySelector: selector => ({ '[data-work-filters]': filters, '[data-project-wall]': wall, '[data-work-result]': result, '[data-work-browser]': browser, '[data-work-search]': search, '[data-work-empty]': empty, '[data-work-reset]': reset })[selector] };
  const motion = new Element(); motion.matches = reduced;
  const pointer = new Element(); pointer.matches = hover;
  const connection = new Element(); connection.saveData = saveData; connection.effectiveType = effectiveType;
  const document = new Element(); document.hidden = false; document.querySelector = selector => selector === '.work-library' ? library : viewer;
  const observers = [], mutations = [];
  class IntersectionObserver { constructor(callback) { observers.push(callback); } observe() {} }
  class MutationObserver { constructor(callback) { mutations.push(callback); } observe() {} }
  const window = new Element(); window.IntersectionObserver = IntersectionObserver;
  const location = { hash };
  vm.runInNewContext(code, { document, navigator: { connection }, window, location, IntersectionObserver, MutationObserver, matchMedia: query => query.includes('reduced-motion') ? motion : pointer });
  return { cards, buttons, scopes, filters, wall, result, viewer, document, motion, connection, browser, search, empty,
    filter: name => buttons[name].emit('click'),
    scope: name => scopes[name].emit('click'),
    find: query => { search.value = query; search.emit('input'); },
    reset: () => reset.emit('click'),
    hash: value => { location.hash = value; window.emit('hashchange'); },
    intersection: (card, isIntersecting) => observers[0]([{ target: card, isIntersecting }]),
    modal: open => { viewer.hidden = !open; mutations.forEach(callback => callback()); },
  };
}

equal(cardMarkup.length, 19, 'The library contains 18 unique films and one photography overview');
equal(cardMarkup.filter(card => /\sdata-featured(?:\s|>)/.test(card)).length, 8, 'The eight curated projects remain featured');
const filmCards = cardMarkup.filter(card => /data-work-kind="film"/.test(card));
const filmSources = filmCards.map(card => attribute(card.match(/<a\b[^>]*>/)[0], 'data-film-src'));
equal(filmSources.length, 18); equal(new Set(filmSources).size, 18, 'A film cannot be counted twice under different project cards');
const sportsFilms = new Set([
  ...[...sportsHtml.matchAll(/<a\b[^>]*href="\.\.\/([^"]+)"[^>]*data-reel-id=/g)].map(match => match[1]),
  ...[...sportsHtml.matchAll(/<source\b[^>]*src="\.\.\/([^"]+)"/g)].map(match => match[1]),
]);
const generalFilms = new Set([...portfolioHtml.matchAll(/<a\b[^>]*\bdata-film\b[^>]*>/g)]
  .map(([tag]) => attribute(tag, 'href').replace(/^\.\.\//, '')));
equal(sportsFilms.size, 14, 'Sportsfolio contains eight reels and six full sports films');
const brandSection = html.match(/<nav class="brand-films"[\s\S]*?<\/nav>/)[0];
check(html.indexOf(brandSection) < html.indexOf('class="studio-cover"'), 'Managed brands appear above the cover');
check(brandSection.includes('Managing these brands:'), 'Brand heading is visible');
const brandLinks = [...brandSection.matchAll(/<a href="([^"]+)" target="_blank" rel="noopener"[^>]*>\s*<span>([^<]+)<\/span>/g)];
equal(brandLinks.length, 3);
for (const [name, url] of [
  ['Gridiron Queens', 'https://www.leadathletics.org/#pageEl_669953710'],
  ['Hot Flash Docs', 'https://www.youtube.com/watch?v=6yJXRvqyhyo'],
  ['Ultimate Treasures', 'https://www.youtube.com/watch?v=LajpVj2nYwQ'],
]) {
  check(brandLinks.some(([, href, text]) => text === name && href === url), name + ' links to its published video');
  if (url.includes('youtube.com')) check(portfolioHtml.includes('href="' + url + '"'), name + ' also links out from Portfolio');
}
equal(generalFilms.size, 4, 'Portfolio contains the wedding, the podcast and two brand films');
for (const card of filmCards) {
  const source = attribute(card.match(/<a\b[^>]*>/)[0], 'data-film-src');
  const sports = attribute(card, 'data-category').split(' ').includes('sports');
  equal(sportsFilms.has(source), sports, 'Sportsfolio membership matches the project category for ' + source);
  equal(generalFilms.has(source), !sports, 'Portfolio membership matches the project category for ' + source);
}
for (const source of filmSources) check(fs.existsSync(new URL(source, import.meta.url)), 'Film link exists: ' + source);
for (const [, poster] of markup.matchAll(/data-film-poster="([^"]+)"/g)) check(fs.existsSync(new URL(poster, import.meta.url)), 'Cinema poster exists: ' + poster);
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
equal(new Set(ids).size, ids.length, 'Project additions do not introduce duplicate document IDs');
for (const slug of ['fourth-of-july', 'twenty-and-under']) {
  for (const page of [html, portfolioHtml, sportsHtml]) check(!page.includes(slug), 'Retired films cannot appear in a public gallery or player: ' + slug);
  for (const ext of ['mp4', 'webp']) check(!fs.existsSync(new URL('assets/ultimate-treasures/' + slug + '.' + ext, import.meta.url)), 'Retired media is absent from public assets: ' + slug);
}
check(/data-work-filters\s+hidden/.test(markup), 'Filters are hidden until their behavior is initialized');
check(/data-work-browser\s+hidden/.test(markup), 'Search and scopes are hidden until their behavior is initialized');
check(/<label\b[^>]*>[\s\S]*?<span>Find a film<\/span>[\s\S]*?<input\b[^>]*type="search"[^>]*data-work-search/.test(markup), 'The film search has a visible label');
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
  equal(f.browser.hidden, false, 'Search and scopes become available after initialization');
  equal(f.cards.filter(card => !card.hidden).length, 8); equal(f.result.textContent, '8 selected projects');
  equal(f.cards.filter(card => !card.hidden && card.dataset.workKind === 'film').length, 7);
  equal(f.cards.filter(card => !card.hidden && card.dataset.workKind === 'photography').length, 1);
  equal(f.scopes.featured.getAttribute('aria-pressed'), 'true'); equal(f.empty.hidden, true);
  for (const { preview } of f.cards) if (preview) { equal(preview.hasAttribute('src'), false); equal(preview.plays, 0); equal(preview.loads, 0); }
  for (const [name, expected] of [['sports', 14], ['weddings', 1], ['brands', 3], ['podcasts', 1], ['all', 18]]) {
    f.scope('featured');
    f.filter(name);
    equal(f.cards.filter(card => !card.hidden).length, expected, `${name} shows the correct project set`);
    equal(f.result.textContent, `${expected} ${expected === 1 ? 'film' : 'films'}`);
    equal(f.wall.dataset.count, String(expected));
    equal(f.wall.dataset.filtered, String(name !== 'all'));
    equal(f.wall.dataset.scope, 'films', 'Genre selection always searches the full film collection');
    equal(f.scopes.films.getAttribute('aria-pressed'), 'true');
    check(f.cards.filter(card => !card.hidden).every(card => card.dataset.workKind === 'film'), 'Genre filters do not count the photo overview as a film');
    equal(Object.values(f.buttons).filter(button => button.getAttribute('aria-pressed') === 'true').length, 1);
    equal(f.buttons[name].getAttribute('aria-pressed'), 'true');
  }
  // The actual hidden property removes filtered articles and their descendants
  // from rendering, sequential keyboard focus and the accessibility tree.
  f.filter('weddings'); check(f.cards.every(card => card.hidden === !card.dataset.category.split(' ').includes('weddings')));
  const hiddenFilm = f.cards.find(card => card.hidden && card.preview);
  check(hiddenFilm, 'A filtered film with a preview is available for this check');
  hiddenFilm.emit('focusin'); equal(hiddenFilm.preview.plays, 0, 'Hidden cards cannot begin a preview');
}

{
  const f = fixture(); f.scope('films');
  equal(f.cards.filter(card => !card.hidden).length, 18, 'All films exposes every existing MP4');
  check(f.cards.find(card => card.dataset.workKind === 'photography').hidden, 'The photo overview has its own entry point outside All films');
  for (const card of f.cards.filter(card => card.dataset.workKind === 'film')) {
    f.scope('featured'); f.find(card.title);
    equal(card.hidden, false, 'A title search reaches the film from the featured default: ' + card.title);
    equal(f.wall.dataset.scope, 'films');
    check(f.cards.filter(candidate => !candidate.hidden).every(candidate => candidate.dataset.workKind === 'film'));
  }
  f.scope('featured'); f.find('  RETAIL   ultimate HOLIDAY  ');
  equal(f.cards.filter(card => !card.hidden).length, 1); equal(f.cards.find(card => !card.hidden).link.id, 'project-ultimate', 'Search uses all normalized terms independent of order and whitespace');
  f.find('basketball'); equal(f.cards.find(card => !card.hidden).link.id, 'project-ehs-holiday-2025');
  f.find('BóLÍNGBRÓÓK'); equal(f.cards.filter(card => !card.hidden).length, 1); equal(f.cards.find(card => !card.hidden).link.id, 'project-bolingbrook', 'Search is case and diacritic insensitive');
  f.find('Jamiere Moore'); equal(f.cards.find(card => card.link.id === 'project-elgin-larkin').hidden, false, 'Athlete metadata is searchable');
  f.find('Mount Carmel');
  for (const id of ['project-training', 'project-leroy-prothro']) equal(f.cards.find(card => card.link.id === id).hidden, false, 'Team search reaches its existing athlete films: ' + id);
  f.find('ultimate'); f.filter('sports'); equal(f.cards.filter(card => !card.hidden).length, 0); equal(f.empty.hidden, false); equal(f.result.textContent, '0 films', 'Search and genre combine instead of showing unrelated results');
  equal(f.search.value, 'ultimate', 'Genre selection preserves the typed search');
  f.reset(); equal(f.search.value, ''); equal(f.search.focuses, 1); equal(f.cards.filter(card => !card.hidden).length, 18); equal(f.empty.hidden, true); equal(f.wall.dataset.filtered, 'false'); equal(f.buttons.all.getAttribute('aria-pressed'), 'true');
  f.find('This title does not exist'); equal(f.empty.hidden, false);
  f.scope('featured'); equal(f.search.value, ''); equal(f.cards.filter(card => !card.hidden).length, 8); equal(f.empty.hidden, true); equal(f.buttons.all.getAttribute('aria-pressed'), 'true', 'Featured resets the previous category and query');
  f.filter('brands'); f.find('Holiday'); f.scope('films'); equal(f.search.value, ''); equal(f.cards.filter(card => !card.hidden).length, 18); equal(f.buttons.all.getAttribute('aria-pressed'), 'true', 'All films resets the previous category and query');
}

{
  const f = fixture({ hash: '#project-bolingbrook' });
  equal(f.wall.dataset.scope, 'films'); equal(f.cards.find(card => card.link.id === 'project-bolingbrook').hidden, false, 'Initial deep links reveal a nonfeatured film');
  f.filter('weddings'); f.find('does not exist'); f.hash('#project-ultimate');
  equal(f.cards.find(card => card.link.id === 'project-ultimate').hidden, false); equal(f.search.value, ''); equal(f.buttons.all.getAttribute('aria-pressed'), 'true'); equal(f.cards.filter(card => !card.hidden).length, 18, 'A project deep link clears any incompatible filter and search');
  const photo = f.cards.find(card => card.dataset.workKind === 'photography'); f.hash('#' + photo.link.id);
  equal(f.wall.dataset.scope, 'featured'); equal(photo.hidden, false); equal(f.cards.filter(card => !card.hidden).length, 8, 'The photography overview deep link returns to the curated collection');
  f.hash('#%E0%A4%A'); equal(f.cards.filter(card => !card.hidden).length, 8, 'A malformed hash is ignored without breaking discovery');
  f.hash('#contact'); equal(f.wall.dataset.scope, 'featured', 'Unrelated page anchors leave collection state intact');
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
  first.emit('pointerenter'); f.filter('brands'); check(first.hidden, 'The genre filter hides the currently previewing film');
  equal(first.preview.paused, true); equal(first.classList.contains('is-previewing'), false);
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
