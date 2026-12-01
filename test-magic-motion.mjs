import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Small DOM/event/animation fixtures. No browser, server, media or requests.
const code = fs.readFileSync(new URL('./magic-motion.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('./magic-motion.css', import.meta.url), 'utf8');
let checks = 0;
function equal(actual, expected, message) { assert.equal(actual, expected, message); checks++; }
function check(value, message) { assert.ok(value, message); checks++; }
class Events {
  constructor() { this.handlers = new Map(); }
  addEventListener(type, handler, options) { if (!this.handlers.has(type)) this.handlers.set(type, []); this.handlers.get(type).push({ handler, once: options?.once }); }
  dispatchEvent(event) {
    event.target ??= this;
    for (const listener of [...(this.handlers.get(event.type) || [])]) {
      if (listener.once) this.handlers.set(event.type, this.handlers.get(event.type).filter(item => item !== listener));
      listener.handler(event);
    }
    return true;
  }
  emit(type, detail = {}) { this.dispatchEvent({ type, target: this, ...detail }); }
}
class Animation extends Events {
  constructor(element, frames, options) { super(); Object.assign(this, { element, frames, options, playState: 'running', cancelled: 0 }); }
  cancel() { if (this.playState === 'idle') return; this.playState = 'idle'; this.cancelled++; this.emit('cancel'); }
  finish() { if (this.playState !== 'running') return; this.playState = 'finished'; this.emit('finish'); }
}
class DomNode extends Events {
  constructor(name, type, document) {
    super(); this.nodeName = name.toUpperCase(); this.nodeType = type; this.ownerDocument = document; this.childNodes = []; this.parentNode = null;
    this.attributes = new Map(); this.dataset = {}; this.className = ''; this.hidden = false; this.disabled = false; this.bounds = { top: 0, bottom: 500 };
    this.style = { setProperty() {}, removeProperty() {} };
    this.classList = {
      contains: value => this.className.split(/\s+/).includes(value),
      add: value => this.classList.toggle(value, true), remove: value => this.classList.toggle(value, false),
      toggle: (value, force) => { const set = new Set(this.className.split(/\s+/).filter(Boolean)); const on = force ?? !set.has(value); if (on) set.add(value); else set.delete(value); this.className = [...set].join(' '); return on; },
    };
    if (document?.supportsAnimation === false) this.animate = undefined;
  }
  get tagName() { return this.nodeType === 1 ? this.nodeName : undefined; }
  get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(node => node.textContent).join(''); }
  set textContent(value) {
    if (this.nodeType === 3) { this.data = String(value); return; }
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes = [];
    if (value) this.append(this.ownerDocument.createTextNode(String(value)));
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); if (name === 'class') this.className = String(value); if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(value); }
  getAttribute(name) { return name === 'class' ? this.className : this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  append(...nodes) {
    for (let node of nodes) {
      if (typeof node === 'string') node = this.ownerDocument.createTextNode(node);
      if (node.nodeType === 11) { this.append(...[...node.childNodes]); continue; }
      if (node.parentNode) node.parentNode.childNodes.splice(node.parentNode.childNodes.indexOf(node), 1);
      node.parentNode = this; this.childNodes.push(node);
    }
  }
  replaceWith(replacement) {
    const parent = this.parentNode, index = parent.childNodes.indexOf(this);
    const replacements = replacement.nodeType === 11 ? [...replacement.childNodes] : [replacement];
    parent.childNodes.splice(index, 1, ...replacements);
    for (const node of replacements) node.parentNode = parent;
    if (replacement.nodeType === 11) replacement.childNodes = [];
    this.parentNode = null;
  }
  contains(node) { return node === this || this.childNodes.some(child => child.contains(node)); }
  matches(selector) {
    return selector.split(',').some(part => {
      const value = part.trim();
      if (value.startsWith('.')) return this.classList.contains(value.slice(1));
      const match = value.match(/^([\w-]+)?(?:\[([\w-]+)\])?$/);
      return Boolean(match && (!match[1] || this.tagName === match[1].toUpperCase()) && (!match[2] || this.hasAttribute(match[2])));
    });
  }
  closest(selector) { let node = this; while (node) { if (node.matches(selector)) return node; node = node.parentElement; } return null; }
  querySelectorAll(selector) {
    const found = [];
    for (const child of this.childNodes) { if (child.nodeType === 1 && child.matches(selector)) found.push(child); found.push(...child.querySelectorAll(selector)); }
    return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  getBoundingClientRect() { return this.bounds; }
  animate(frames, options) { const animation = new Animation(this, frames, options); this.ownerDocument.animations.push(animation); return animation; }
  set innerHTML(markup) {
    // The module uses this only for its static decorative SVG paths/groups.
    this.childNodes = []; const stack = [this];
    for (const token of markup.match(/<[^>]+>/g) || []) {
      if (token.startsWith('</')) { stack.pop(); continue; }
      const node = this.ownerDocument.createElement(token.match(/^<([\w-]+)/)[1]);
      for (const [, name, value] of token.matchAll(/([\w-]+)="([^"]*)"/g)) node.setAttribute(name, value);
      stack.at(-1).append(node); if (!token.endsWith('/>')) stack.push(node);
    }
  }
}
function fixture({ reduced = false, saveData = false, storedPause = false, hidden = false, modal = false, menu = false, heroTop = 0, sports = false, animation = true, intersection = true, mutation = true, fonts = false, storageFails = false } = {}) {
  const document = new DomNode('#document', 9); document.ownerDocument = document; document.supportsAnimation = animation; document.animations = []; document.created = []; document.hidden = hidden;
  document.createElement = name => { document.created.push(name); return new DomNode(name, 1, document); };
  document.createElementNS = (_, name) => document.createElement(name);
  document.createTextNode = value => { const node = new DomNode('#text', 3, document); node.data = String(value); return node; };
  document.createDocumentFragment = () => new DomNode('#fragment', 11, document);
  document.createTreeWalker = element => {
    const nodes = []; const visit = node => { for (const child of node.childNodes) { if (child.nodeType === 3) nodes.push(child); else visit(child); } }; visit(element); let i = -1;
    return { currentNode: null, nextNode() { this.currentNode = nodes[++i] || null; return Boolean(this.currentNode); } };
  };
  const add = (parent, name, attrs = {}, text = '') => { const node = document.createElement(name); for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value); if (text) node.textContent = text; parent.append(node); return node; };
  const root = add(document, 'html'); document.documentElement = root;
  const body = add(root, 'body'); document.body = body; if (menu) body.classList.add('menu-open');
  const toggles = [add(body, 'button', { 'data-page-motion-toggle': '' }), add(body, 'button', { 'data-page-motion-toggle': '' })]; toggles.forEach(toggle => { toggle.hidden = true; });
  const stage = sports ? null : add(body, 'section', { 'data-hero-explorer': '', 'data-current-project': 'wedding' });
  const hero = add(stage || body, 'h1', { 'data-magic-hero': '' }); hero.bounds = { top: heroTop, bottom: heroTop + 300 };
  const lines = sports ? [] : [add(hero, 'span', { 'data-scene-line': '' }, 'Made to')];
  if (sports) { hero.append(document.createTextNode('For the love')); add(hero, 'br'); add(hero, 'em', {}, 'of the game.'); }
  else { hero.append(document.createTextNode(' ')); lines.push(add(hero, 'em', { 'data-scene-line': '' }, 'be felt.')); }
  const heroText = hero.textContent;
  const replay = add(stage || body, 'button', { 'data-replay-title': '' }); replay.hidden = true;
  const supports = ['hero-kicker', 'hero-description', 'hero-actions'].map(name => add(stage || body, 'p', { class: name }, name));
  const titles = [add(body, 'h2', { 'data-magic-title': '' }), add(body, 'h2', { 'data-magic-title': '' }, 'Your game. Our lens.')];
  titles[0].append(document.createTextNode('Find your')); const br = add(titles[0], 'br'); const emphasis = add(titles[0], 'em', {}, 'next watch.');
  const dialog = add(body, 'dialog'); if (modal) dialog.setAttribute('open', '');
  const before = document.created.length;
  const reducedQuery = new Events(); reducedQuery.matches = reduced;
  const connection = new Events(); connection.saveData = saveData;
  const storage = new Map(storedPause ? [['chicagoshots-page-motion', 'paused']] : []);
  const frames = [], observers = [], mutations = [], notifications = [], timers = new Map(); let now = 0, timerId = 0, requests = 0, fontsResolve;
  document.addEventListener('chicagoshots:motion-change', event => notifications.push(event.detail.enabled));
  if (fonts) document.fonts = { ready: new Promise(resolve => { fontsResolve = resolve; }) };
  class IntersectionObserver { constructor(callback) { this.callback = callback; this.targets = []; observers.push(this); } observe(target) { this.targets.push(target); } }
  class MutationObserver { constructor(callback) { this.callback = callback; mutations.push(this); } observe(target, options) { this.target = target; this.options = options; } }
  const window = { innerHeight: 900, matchMedia: () => reducedQuery }; if (intersection) window.IntersectionObserver = IntersectionObserver;
  const context = { document, window, navigator: { connection }, NodeFilter: { SHOW_TEXT: 4 }, Intl, performance: { now: () => now },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    requestAnimationFrame: callback => frames.push(callback),
    setTimeout: (callback, delay) => { const id = ++timerId; timers.set(id, { callback, at: now + delay }); return id; }, clearTimeout: id => timers.delete(id),
    localStorage: { getItem(key) { if (storageFails) throw new Error('denied'); return storage.get(key); }, setItem(key, value) { if (storageFails) throw new Error('denied'); storage.set(key, value); } },
    fetch() { requests++; throw new Error('Typography must not request assets'); },
  };
  if (intersection) context.IntersectionObserver = IntersectionObserver; if (mutation) context.MutationObserver = MutationObserver;
  vm.runInNewContext(code, context);
  function mutate(target, attributeName) {
    for (const observer of mutations) if ((target === observer.target || observer.options.subtree && observer.target.contains(target)) && observer.options.attributeFilter.includes(attributeName)) observer.callback([{ target, attributeName }]);
  }
  return { document, root, body, stage, hero, heroText, lines, replay, toggles, supports, titles, br, emphasis, dialog, reducedQuery, connection, storage, notifications, frames, timers,
    get requests() { return requests; }, get newTags() { return document.created.slice(before); },
    get running() { return document.animations.filter(animation => animation.playState === 'running'); },
    flush() { let count = 0; while (frames.length && count++ < 10) { const batch = frames.splice(0); batch.forEach(callback => callback()); } assert.ok(count < 10, 'Effects must not create an endless RAF loop'); },
    enter(target, visible = true) { for (const observer of observers) if (observer.targets.includes(target)) observer.callback([{ target, isIntersecting: visible }]); },
    toggle() { toggles[0].emit('click'); },
    visible(value) { document.hidden = !value; document.emit('visibilitychange'); },
    modal(value) { if (value) dialog.setAttribute('open', ''); else dialog.removeAttribute('open'); mutate(dialog, 'open'); },
    menu(value) { body.classList.toggle('menu-open', value); mutate(body, 'class'); },
    advance(ms) { now += ms; for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.callback(); } },
    resolveFonts() { fontsResolve?.(); },
    scene(project, values) { stage.dataset.currentProject = project; lines.forEach((line, i) => { line.textContent = values[i]; }); stage.emit('chicagoshots:scene-text', { detail: { project, source: 'manual' } }); },
  };
}
const tick = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

{
  const f = fixture();
  equal(f.hero.textContent, f.heroText, 'Splitting preserves exact readable text and spaces');
  equal(f.hero.getAttribute('aria-label'), 'Made to be felt.');
  check(f.lines.every(line => !line.hasAttribute('aria-label')), 'The named h1 has no duplicate line labels');
  equal(f.hero.querySelectorAll('.magic-word').map(word => word.textContent).join('|'), 'Made|to|be|felt.');
  check(f.hero.querySelectorAll('.magic-word').every(word => word.getAttribute('aria-hidden') === 'true'), 'Visual glyph groups are excluded from repeated screen-reader utterances');
  check(f.hero.querySelectorAll('.magic-letter').every(letter => letter.parentElement.classList.contains('magic-word')), 'Each glyph belongs to a complete word instead of creating letter wrap points');
  check(/\.magic-title \.magic-word\s*\{[^}]*white-space:\s*nowrap/.test(css), 'The word grouping has a no-wrap style contract');
  equal(f.stage.dataset.magicReady, 'true'); equal(f.root.dataset.pageMotion, 'on');
  check(f.toggles.every(toggle => !toggle.hidden && toggle.getAttribute('aria-pressed') === 'true'));
  equal(f.running.length, 0, 'Initial lettering waits for layout without hiding content');
  f.flush(); check(f.running.length > f.hero.querySelectorAll('.magic-letter').length, 'The initial performance includes letters and decorative accents');
  const previous = [...f.running]; f.replay.emit('click'); check(previous.every(animation => animation.playState === 'idle'), 'Replay cancels the previous hero performance');
  check(f.running.length > 0);
  f.scene('training', ['Built to', 'rise.']); f.scene('podcast', ['Real', 'voices.']); f.flush();
  equal(f.hero.getAttribute('aria-label'), 'Real voices.'); equal(f.hero.textContent, 'Real voices.');
  check(f.running.filter(animation => animation.element.classList.contains('magic-letter')).every(animation => f.hero.contains(animation.element)), 'Rapid scenes cannot animate disconnected letters from an old generation');
  equal(f.requests, 0); check(!f.newTags.some(tag => ['video', 'audio', 'img', 'canvas'].includes(tag)), 'Typography creates no media players or extra bitmap assets');
  f.scene('training', ['Go 👩‍👩‍👧‍👦', 'e\u0301lan!']);
  const glyphs = f.hero.querySelectorAll('.magic-letter').map(letter => letter.textContent);
  check(glyphs.includes('👩‍👩‍👧‍👦') && glyphs.includes('e\u0301'), 'Grapheme splitting preserves emoji sequences and combined accents');
}
{
  const f = fixture({ sports: true });
  equal(f.hero.getAttribute('aria-label'), 'For the love of the game.', 'A line break remains a word boundary in the sports hero name');
  equal(f.hero.querySelectorAll('br').length, 1); equal(f.hero.querySelectorAll('em').length, 1, 'Splitting retains inline emphasis');
  f.enter(f.titles[0]);
  equal(f.titles[0].getAttribute('aria-label'), 'Find your next watch.', 'Section title names include a space at each br');
  check(f.titles[0].contains(f.br) && f.titles[0].contains(f.emphasis), 'The original line break and emphasis nodes survive splitting');
  equal(f.titles[0].textContent, 'Find yournext watch.', 'No synthetic spaces are inserted into the actual text nodes');
  const words = f.titles[0].querySelectorAll('.magic-word').length; f.enter(f.titles[0]);
  equal(f.titles[0].querySelectorAll('.magic-word').length, words, 'Repeated intersection notifications cannot nest word wrappers');
}
{
  const f = fixture(); f.flush(); f.enter(f.titles[0]); f.enter(f.titles[1]);
  const first = f.running.filter(animation => f.titles[0].contains(animation.element));
  const second = f.running.filter(animation => f.titles[1].contains(animation.element));
  check(first.length > 0 && second.length > 0);
  f.enter(f.titles[0], false); check(first.every(animation => animation.playState === 'idle'), 'An offscreen title cancels its own glyph animations');
  check(second.every(animation => animation.playState === 'running'), 'Stopping one title does not cancel another visible title');
  const hero = f.running.filter(animation => f.hero.contains(animation.element) || f.supports.includes(animation.element));
  f.enter(f.hero, false); check(hero.every(animation => animation.playState === 'idle'), 'Offscreen hero cancels lettering, accents and supporting motion');
  const count = f.document.animations.length; f.replay.emit('click'); equal(f.document.animations.length, count, 'Replay cannot start an offscreen hero');
  f.enter(f.hero, true); f.replay.emit('click'); check(f.document.animations.length > count);
}
for (const options of [{ reduced: true }, { saveData: true }, { storedPause: true }, { hidden: true }, { modal: true }, { menu: true }]) {
  const f = fixture(options); f.flush(); f.enter(f.titles[0]);
  equal(f.root.dataset.pageMotion, 'off'); equal(f.running.length, 0, 'A paused state never begins decorative animation');
  equal(f.hero.getAttribute('aria-label'), 'Made to be felt.'); equal(f.hero.textContent, f.heroText, 'Paused lettering remains complete and readable');
  equal(f.replay.hidden, true);
  if (options.reduced || options.saveData) check(f.toggles.every(toggle => toggle.disabled), 'System/data preferences keep the effects switch disabled');
}
{
  const f = fixture(); f.flush(); f.enter(f.titles[0]); f.toggle();
  equal(f.root.dataset.pageMotion, 'off'); equal(f.storage.get('chicagoshots-page-motion'), 'paused'); equal(f.running.length, 0, 'Manual pause cancels every running decorative animation');
  check(f.toggles.every(toggle => toggle.textContent === 'Effects off' && toggle.getAttribute('aria-pressed') === 'false'));
  f.toggle(); equal(f.root.dataset.pageMotion, 'on'); equal(f.storage.get('chicagoshots-page-motion'), 'playing'); equal(f.running.length, 0, 'Enabling effects keeps the static resting state until another entry or replay');
  f.replay.emit('click'); check(f.running.length > 0);
  f.visible(false); equal(f.running.length, 0); equal(f.root.dataset.pageMotion, 'off');
  f.visible(true); equal(f.root.dataset.pageMotion, 'on'); f.replay.emit('click'); f.modal(true); equal(f.running.length, 0); equal(f.root.dataset.pageMotion, 'off');
  f.modal(false); equal(f.root.dataset.pageMotion, 'on'); f.replay.emit('click'); f.menu(true); equal(f.running.length, 0); equal(f.root.dataset.pageMotion, 'off');
  f.menu(false); f.replay.emit('click'); f.reducedQuery.matches = true; f.reducedQuery.emit('change'); equal(f.running.length, 0); equal(f.root.dataset.pageMotion, 'off');
  f.reducedQuery.matches = false; f.reducedQuery.emit('change'); f.replay.emit('click'); f.connection.saveData = true; f.connection.emit('change'); equal(f.running.length, 0); equal(f.root.dataset.pageMotion, 'off');
  check(f.notifications.includes(false) && f.notifications.includes(true), 'Shared motion events follow actual enabled-state changes');
}
{
  const f = fixture(); f.toggle(); f.flush(); equal(f.running.length, 0, 'Pausing before the queued intro invalidates its generation');
  const offscreen = fixture({ heroTop: 1400 }); offscreen.flush(); equal(offscreen.running.length, 0, 'A lower-page deep link cannot start an offscreen hero before the observer responds');
  const above = fixture({ heroTop: -500 }); above.flush(); equal(above.running.length, 0, 'An already-scrolled-past hero remains still');
  const unsupported = fixture({ animation: false, intersection: false, mutation: false, storageFails: true }); unsupported.flush();
  equal(unsupported.running.length, 0); equal(unsupported.hero.getAttribute('aria-label'), 'Made to be felt.'); equal(unsupported.hero.textContent, unsupported.heroText, 'Missing optional animation/observer/storage APIs retain readable content');
  unsupported.toggle(); equal(unsupported.root.dataset.pageMotion, 'off');
}
{
  const f = fixture({ fonts: true }); f.flush(); equal(f.running.length, 0, 'Initial motion waits briefly for the intended font');
  equal(f.hero.textContent, f.heroText, 'The font wait never hides or removes the heading');
  f.resolveFonts(); await tick(); f.flush(); check(f.running.length > 0); equal(f.timers.size, 0, 'Font readiness clears the fallback timer');
  const bounded = fixture({ fonts: true }); bounded.advance(350); await tick(); bounded.flush(); check(bounded.running.length > 0, 'A stalled font cannot delay the initial performance beyond 350ms');
  const paused = fixture({ fonts: true }); paused.toggle(); paused.resolveFonts(); await tick(); paused.flush(); equal(paused.running.length, 0, 'A stale font-ready callback cannot override a newer pause');
}

console.log(`${checks} magic-motion DOM/VM checks passed; no browser, network or media creation.`);
