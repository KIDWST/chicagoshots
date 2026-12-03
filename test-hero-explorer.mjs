import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('./hero-explorer.js', import.meta.url), 'utf8');
let checks = 0;
function equal(actual, expected, message) { assert.equal(actual, expected, message); checks++; }
function check(value, message) { assert.ok(value, message); checks++; }

class Element {
  constructor(tag = 'div', attrs = {}) {
    this.tagName = tag.toUpperCase(); this.attributes = new Map(Object.entries(attrs)); this.dataset = {};
    this.events = new Map(); this.children = []; this.parentElement = null; this.textContent = ''; this.visibleFocus = false;
    for (const [name, value] of Object.entries(attrs)) if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    this.classes = new Set((attrs.class || '').split(' ').filter(Boolean));
    this.classList = { contains: name => this.classes.has(name), toggle: (name, force) => { if (force ?? !this.classes.has(name)) this.classes.add(name); else this.classes.delete(name); } };
    this.style = { values: new Map(), writes: 0, setProperty(name, value) { this.values.set(name, value); this.writes++; } };
  }
  append(...children) { for (const child of children) { this.children.push(child); child.parentElement = this; } }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  matches(selector) {
    return selector.split(',').some(raw => {
      const part = raw.trim();
      if (part === ':focus-visible') return this.visibleFocus;
      if (part.startsWith('.')) return this.classes.has(part.slice(1));
      if (part.startsWith('[')) return this.attributes.has(part.slice(1, -1));
      return this.tagName.toLowerCase() === part;
    });
  }
  querySelectorAll(selector) {
    const result = [];
    const visit = parent => { for (const child of parent.children) { if (child.matches(selector)) result.push(child); visit(child); } };
    visit(this); return result;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node; return null; }
  contains(other) { for (let node = other; node; node = node.parentElement) if (node === this) return true; return false; }
  addEventListener(type, handler, options) { if (!this.events.has(type)) this.events.set(type, []); this.events.get(type).push({ handler, options }); }
  dispatchEvent(event) { event.target ??= this; for (const { handler } of this.events.get(event.type) || []) handler(event); return !event.defaultPrevented; }
  fire(type, values = {}) {
    const event = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...values };
    this.dispatchEvent(event); return event;
  }
}

function fixture({ innerHeight = 900, stageHeight = 820, reduced = false, initial = 0, scrollY = 0, docTop = 80, resizeObserver = true, cinemaReady = true } = {}) {
  const document = new Element('document'), body = new Element('body'), window = new Element('window');
  document.append(body); document.hidden = false; document.activeElement = body;
  window.innerHeight = innerHeight; window.scrollY = scrollY;
  const header = new Element('header', { 'data-header': '' }), menu = new Element('button', { 'data-menu': '', 'aria-expanded': 'false' });
  const track = new Element('div', { 'data-hero-track': '' }), stage = new Element('section', { 'data-hero-explorer': '' });
  body.append(header, menu, track); track.append(stage);
  let measuredStageHeight = stageHeight, measuredContentHeight = stageHeight, measuredHeaderHeight = 80;
  header.getBoundingClientRect = () => ({ height: measuredHeaderHeight });
  track.getBoundingClientRect = () => ({ top: docTop - window.scrollY });
  stage.getBoundingClientRect = () => ({ height: measuredStageHeight });
  const rail = new Element('div', { class: 'hero-chapter-progress' });
  for (let index = 0; index < 6; index++) rail.append(new Element('i'));
  const hint = new Element('span', { 'data-hero-scroll-hint': '' }), swipeHint = new Element('span', { class: 'hero-swipe-hint' });
  const picker = new Element('div', { 'data-stage-picker': '' });
  const keys = ['wedding', 'training', 'podcast', 'sports', 'flag', 'ultimate'];
  if (cinemaReady) stage.dataset.currentProject = keys[initial];
  const buttons = keys.map((key, index) => new Element('button', { 'data-stage-select': key, 'aria-pressed': String(index === initial) }));
  picker.append(...buttons);
  const dialog = new Element('dialog', { 'data-stage-screen': '' }); dialog.open = false;
  const surface = new Element('div'), surfaceChild = new Element('span'); surface.append(surfaceChild);
  const inner = new Element('div', { class: 'hero-inner' }), work = new Element('div', { class: 'showcase-work' });
  Object.defineProperty(inner, 'scrollHeight', { get: () => measuredContentHeight });
  work.append(rail, picker); inner.append(hint, swipeHint, work, surface); stage.append(inner, dialog);
  const query = new Element('media-query'); query.matches = reduced;
  window.matchMedia = () => query;
  const frames = [], requests = [], scrollCalls = [];
  window.scrollTo = options => {
    scrollCalls.push(options);
    const changed = window.scrollY !== options.top;
    window.scrollY = options.top;
    if (changed) window.fire('scroll');
  };
  const CustomEvent = class { constructor(type, options) { this.type = type; Object.assign(this, options); } };
  function confirm(index, source = 'manual') {
    buttons.forEach((button, position) => button.setAttribute('aria-pressed', String(position === index)));
    stage.dataset.currentProject = keys[index];
    stage.dispatchEvent(new CustomEvent('chicagoshots:project-change', { detail: { project: keys[index], source } }));
  }
  // Confirm requests synchronously, as cinema.js does before this controller loads.
  stage.addEventListener('chicagoshots:select-project', event => { requests.push(event.detail); confirm(keys.indexOf(event.detail.project), event.detail.source); });
  let fontsReady;
  document.fonts = { ready: { then(handler) { fontsReady = handler; } } };
  const observers = [];
  class ResizeObserver {
    constructor(callback) { this.callback = callback; this.targets = new Set(); observers.push(this); }
    observe(target) { this.targets.add(target); }
  }
  if (resizeObserver) window.ResizeObserver = ResizeObserver;
  const context = { document, window, CustomEvent, ResizeObserver, requestAnimationFrame: handler => frames.push(handler), console };
  vm.runInNewContext(code, context);
  function flush() { while (frames.length) frames.shift()(); }
  flush();
  function scroll(y, flushNow = true) { window.scrollY = y; const event = window.fire('scroll'); if (flushNow) flush(); return event; }
  function pointer(type, values = {}) { return stage.fire(type, { isPrimary: true, pointerType: 'touch', pointerId: 7, clientX: 200, clientY: 200, target: surfaceChild, ...values }); }
  return { document, body, window, header, menu, track, stage, inner, work, rail, hint, swipeHint, picker, buttons, dialog, surface, surfaceChild, query, frames, requests, scrollCalls, observers, confirm, flush, scroll, pointer, keys, fontsReady: () => fontsReady(), resize: target => observers.forEach(observer => observer.callback([{ target: target || inner }])), setStageHeight: value => { measuredStageHeight = value; measuredContentHeight = value; }, setContentHeight: value => { measuredContentHeight = value; }, setHeaderHeight: value => { measuredHeaderHeight = value; }, index: () => buttons.findIndex(button => button.getAttribute('aria-pressed') === 'true') };
}

{
  const f = fixture();
  check(f.track.classList.contains('is-scroll-story'), 'a fitting viewport enables the native sticky story');
  equal(f.track.style.values.get('--hero-top'), '80px', 'sticky offset follows the real header');
  equal(f.track.style.values.get('--hero-height'), '820px', 'scroll track uses the measured visual stage height');
  equal(f.track.style.values.get('--hero-travel'), '2494px', 'track declares a finite native scroll travel');
  equal(f.index(), 0, 'wedding remains the first scene');
  equal(f.requests.length, 0, 'measurement alone does not change a scene');
  equal(f.hint.textContent, 'Scroll to change the scene', 'scroll interaction is explained');
  equal(f.rail.children.filter(mark => mark.classList.contains('is-current')).length, 1, 'one chapter is marked current');
  for (let index = 1; index < 6; index++) {
    const event = f.scroll(index * 430);
    equal(f.index(), index, 'native page scroll reaches project ' + f.keys[index]);
    check(!event.defaultPrevented, 'scene changes never consume native page scrolling');
    equal(f.requests.at(-1).source, 'scroll', 'scroll requests retain their origin');
  }
  equal(f.rail.children.filter(mark => mark.classList.contains('is-complete')).length, 5, 'chapter rail follows the confirmed scene');
  f.scroll(5000);
  equal(f.index(), 5, 'scroll beyond the track leaves the last scene alone');
  f.scroll(-10);
  equal(f.index(), 5, 'scroll before the track does not invent a selection');
  check(!f.window.events.has('wheel') && !f.stage.events.has('wheel'), 'no wheel handler traps or repurposes scrolling');
  equal(f.window.events.get('scroll')[0].options.passive, true, 'scroll observation is passive');
}
{
  const f = fixture();
  f.scroll(266); equal(f.index(), 0, 'small progress keeps the wedding opening visible');
  f.scroll(267); equal(f.index(), 1, 'meaningful progress advances the scene');
  f.scroll(265); equal(f.index(), 1, 'boundary jitter does not reload the previous scene');
  f.scroll(200); equal(f.index(), 1, 'reverse motion inside the dead band keeps the current scene');
  f.scroll(163); equal(f.index(), 0, 'a deliberate reverse scroll returns to wedding');
  const count = f.requests.length;
  f.scroll(164); f.scroll(162); f.scroll(165);
  equal(f.requests.length, count, 'small trackpad noise does not emit repeated scene changes');
}
{
  const f = fixture();
  for (let index = 0; index < 10; index++) f.scroll(430, false);
  equal(f.frames.length, 1, 'scroll bursts share a single animation frame');
  f.flush(); equal(f.index(), 1, 'the coalesced frame uses the current scroll position');
  f.confirm(4, 'manual');
  equal(f.window.scrollY, 1720, 'manual choice aligns native progress to its scene rather than leaving a static tail');
  equal(f.scrollCalls.at(-1).behavior, 'instant', 'pinned alignment changes progress without animating the page');
  f.scroll(1720); equal(f.index(), 4, 'a manual selection survives its aligned scroll position');
  f.scroll(1790); equal(f.index(), 4, 'a manual selection survives minor residual scroll');
  f.scroll(1290); equal(f.index(), 3, 'fresh reverse progress continues from the manual choice');
  f.confirm(2, 'deeplink');
  f.scroll(860); equal(f.index(), 2, 'a deep link is not immediately overwritten by scroll position');
}
{
  const f = fixture({ docTop: 1080 });
  f.track.getBoundingClientRect = () => ({ top: 2880 - f.window.scrollY });
  f.document.fire('chicagoshots:collection-change');
  f.flush();
  f.scroll(1430);
  equal(f.index(), 0, 'Expanding the film catalog does not advance an offscreen spotlight');
  f.scroll(3230);
  equal(f.index(), 1, 'Scroll scenes start at the new position beneath the catalog');
}
{
  const f = fixture({ docTop: 180 });
  f.scroll(90); equal(f.requests.length, 0, 'scene progression waits until the stage reaches its sticky position');
  f.scroll(530); equal(f.index(), 1, 'document offsets are included in the scroll origin');
  f.window.innerHeight = 500; f.window.fire('resize');
  check(!f.track.classList.contains('is-scroll-story'), 'a short viewport restores a normal unpinned hero');
  equal(f.track.style.values.get('--hero-travel'), '0px', 'short viewports have no extra pinned travel');
  f.scroll(700); equal(f.index(), 1, 'unpinning disables automatic scroll selection');
  f.window.innerHeight = 900; f.window.fire('resize');
  check(f.track.classList.contains('is-scroll-story'), 'resizing to a fitting viewport restores the story');
  f.scroll(700); equal(f.index(), 1, 'resize anchors the existing selection rather than jumping');
  f.setStageHeight(1000); f.fontsReady();
  check(!f.track.classList.contains('is-scroll-story'), 'font completion remeasures the fit before pinning');
}
{
  const f = fixture({ initial: 2 });
  equal(f.index(), 2, 'initial deep-linked selection is retained');
  equal(f.window.scrollY, 860, 'initial selection aligns within the pinned visual stage');
  equal(f.requests.length, 0, 'deep-link alignment does not synthesize a selection request');
  f.confirm(5, 'manual');
  equal(f.window.scrollY, 2150, 'choosing the final project moves near the end of the pinned travel');
  equal(Number.parseFloat(f.track.style.values.get('--hero-travel')) - f.window.scrollY, 344, 'the final scene leaves only its finite final beat to scroll');
  f.scroll(5000);
  const before = f.scrollCalls.length;
  f.confirm(1, 'manual');
  equal(f.window.scrollY, 5000, 'offscreen project changes never pull the page back to the hero');
  equal(f.scrollCalls.length, before, 'offscreen changes do not issue a programmatic scroll');
}
{
  const f = fixture();
  f.dialog.open = true;
  const before = f.scrollCalls.length;
  f.confirm(4, 'cinema');
  equal(f.scrollCalls.length, before, 'film navigation does not scroll the page beneath an open modal');
  f.dialog.open = false; f.dialog.fire('close'); f.flush();
  equal(f.window.scrollY, 1720, 'closing cinema aligns the visible hero with its final selected project');
  equal(f.index(), 4, 'modal-close alignment is stable after the resulting native scroll event');
  f.scroll(5000); f.dialog.open = true; f.confirm(1, 'cinema');
  f.dialog.open = false; f.dialog.fire('close');
  equal(f.window.scrollY, 5000, 'closing a film opened from another section preserves that section position');
}
{
  const f = fixture({ reduced: true });
  check(!f.track.classList.contains('is-scroll-story'), 'reduced motion starts with an unpinned hero');
  f.scroll(860); equal(f.index(), 0, 'reduced motion does not auto-cycle scenes on page scroll');
  f.pointer('pointerdown'); f.pointer('pointerup', { clientX: 100 });
  equal(f.index(), 1, 'reduced motion preserves deliberate touch selection');
  f.query.matches = false; f.query.fire('change');
  check(f.track.classList.contains('is-scroll-story'), 'a motion preference change remeasures the story');
  f.scroll(f.window.scrollY); equal(f.index(), 1, 'preference changes preserve the manually chosen project');
}
{
  for (const blocker of ['dialog', 'menu', 'hidden', 'keyboard']) {
    const f = fixture();
    if (blocker === 'dialog') f.dialog.open = true;
    if (blocker === 'menu') f.menu.setAttribute('aria-expanded', 'true');
    if (blocker === 'hidden') f.document.hidden = true;
    if (blocker === 'keyboard') { f.document.activeElement = f.buttons[0]; f.buttons[0].visibleFocus = true; }
    f.scroll(430);
    f.pointer('pointerdown'); f.pointer('pointerup', { clientX: 100 });
    equal(f.requests.length, 0, blocker + ' state blocks automatic and swipe scene changes');
  }
  const f = fixture(); f.document.activeElement = f.buttons[0];
  f.scroll(430); equal(f.index(), 1, 'a pointer-focused button does not indefinitely block native scroll selection');
}
{
  const f = fixture();
  for (const name of ['pointerdown', 'pointerup', 'pointercancel']) equal(f.stage.events.get(name)[0].options.passive, true, name + ' is passive');
  const down = f.pointer('pointerdown'), up = f.pointer('pointerup', { clientX: 100, clientY: 205 });
  equal(f.index(), 1, 'a deliberate horizontal touch swipe advances one scene');
  equal(f.requests.at(-1).source, 'swipe', 'swipe requests identify their origin');
  check(!down.defaultPrevented && !up.defaultPrevented, 'touch browsing does not suppress browser scrolling or zoom');
  f.pointer('pointerdown', { pointerType: 'pen' }); f.pointer('pointerup', { pointerType: 'pen', clientX: 300 });
  equal(f.index(), 0, 'a reverse pen swipe returns to wedding');
  f.pointer('pointerdown'); f.pointer('pointerup', { clientX: 300 });
  equal(f.requests.length, 2, 'swiping past the first scene does not wrap or emit a redundant change');
}
{
  const rejected = [
    ['mouse', { pointerType: 'mouse' }, { pointerType: 'mouse', clientX: 100 }],
    ['non-primary touch', { isPrimary: false }, { clientX: 100 }],
    ['short gesture', {}, { clientX: 153 }],
    ['mostly vertical gesture', {}, { clientX: 152, clientY: 236 }],
    ['different pointer', {}, { pointerId: 8, clientX: 100 }],
  ];
  for (const [name, down, up] of rejected) {
    const f = fixture(); f.pointer('pointerdown', down); f.pointer('pointerup', up);
    equal(f.requests.length, 0, name + ' preserves normal interaction');
  }
  const f = fixture(); f.pointer('pointerdown'); f.pointer('pointercancel'); f.pointer('pointerup', { clientX: 100 });
  equal(f.requests.length, 0, 'canceled gestures cannot change the scene');
  f.pointer('pointerdown'); f.pointer('pointerup', { clientX: 152, clientY: 235 });
  equal(f.index(), 1, 'the threshold accepts a sufficiently horizontal 48px gesture');
}
{
  for (const tag of ['a', 'button', 'input', 'textarea', 'select', 'video']) {
    const f = fixture(); const target = new Element(tag), nested = new Element('span'); target.append(nested); f.stage.append(target);
    f.pointer('pointerdown', { target: nested }); f.pointer('pointerup', { target: nested, clientX: 100 });
    equal(f.requests.length, 0, 'a gesture originating inside ' + tag + ' keeps the control interaction');
  }
  for (const key of ['picker', 'dialog']) {
    const f = fixture(); f.pointer('pointerdown', { target: f[key] }); f.pointer('pointerup', { target: f[key], clientX: 100 });
    equal(f.requests.length, 0, key + ' gestures remain owned by their own native controls');
  }
  const f = fixture();
  f.pointer('pointerdown'); f.dialog.open = true; f.pointer('pointerup', { clientX: 100 });
  equal(f.requests.length, 0, 'opening cinema during a gesture cancels its eventual scene request');
}
{
  const f = fixture({ initial: 2 });
  const writes = f.track.style.writes, scrolls = f.scrollCalls.length;
  for (let index = 0; index < 20; index++) f.resize();
  equal(f.frames.length, 1, 'a burst of content resize notifications shares one measurement frame');
  f.flush();
  equal(f.track.style.writes, writes, 'unchanged observer geometry causes no CSS writes');
  equal(f.scrollCalls.length, scrolls, 'observer feedback with unchanged geometry does not realign the page');
  check(f.observers[0].targets.has(f.work), 'project detail changes are observed even when the compact outer height stays fixed');
  check(!f.observers[0].targets.has(f.track), 'the controller never observes the track whose height it writes');
  f.setStageHeight(950); f.resize(f.stage); f.flush();
  check(!f.track.classList.contains('is-scroll-story'), 'a dynamically taller stage unpins before content can be cut off');
  equal(f.track.style.values.get('--hero-height'), '950px', 'dynamic stage measurements update the declared height');
  equal(f.track.style.values.get('--hero-travel'), '0px', 'a nonfitting dynamic layout removes extra pinned travel');
  equal(f.hint.textContent, 'Choose a scene below', 'unpinning gives desktop visitors a usable selection instruction');
  equal(f.swipeHint.textContent, 'Swipe to change the scene', 'unpinning preserves the touch-specific instruction');
  f.setStageHeight(820); f.resize(f.stage); f.flush();
  check(f.track.classList.contains('is-scroll-story'), 'shrinking back into the viewport restores native scroll scenes');
  equal(f.index(), 2, 'dynamic measurements preserve the current selected project');
  equal(f.requests.length, 0, 'dynamic measurements do not fabricate project changes');
}
{
  const f = fixture();
  f.setContentHeight(910); f.resize(f.work); f.flush();
  check(!f.track.classList.contains('is-scroll-story'), 'overflowing compact-grid content is included in the viewport fit');
  equal(f.track.style.values.get('--hero-height'), '910px', 'content overflow is measured beyond a fixed outer box');
  f.setContentHeight(820); f.resize(f.work); f.flush();
  check(f.track.classList.contains('is-scroll-story'), 'resolving project overflow restores the scroll story');
  const writes = f.track.style.writes, scrolls = f.scrollCalls.length;
  f.setStageHeight(820.2); f.setHeaderHeight(80.2); f.resize(); f.flush();
  equal(f.track.style.writes, writes, 'subpixel resize noise does not trigger a write/observe loop');
  equal(f.scrollCalls.length, scrolls, 'subpixel resize noise does not move native scroll progress');
  f.setHeaderHeight(120); f.resize(f.header); f.flush();
  equal(f.track.style.values.get('--hero-top'), '120px', 'a changing header updates the sticky offset');
  check(!f.track.classList.contains('is-scroll-story'), 'a larger header rechecks the available viewport height');
}
{
  const f = fixture(); f.scroll(5000);
  const scrolls = f.scrollCalls.length;
  f.setStageHeight(950); f.resize(); f.flush();
  f.setStageHeight(820); f.resize(); f.flush();
  equal(f.window.scrollY, 5000, 'offscreen content reflow preserves the visitor’s section position');
  equal(f.scrollCalls.length, scrolls, 'offscreen content reflow does not issue native alignment scrolls');
  const g = fixture({ initial: 3 }); g.dialog.open = true;
  const modalScrolls = g.scrollCalls.length;
  g.setStageHeight(950); g.resize(); g.flush();
  g.setStageHeight(820); g.resize(); g.flush();
  equal(g.scrollCalls.length, modalScrolls, 'dynamic reflow never scrolls beneath an open film modal');
}
{
  const compact = fixture({ innerHeight: 639, stageHeight: 544 });
  check(compact.track.classList.contains('is-scroll-story'), 'the compact desktop 544px hero fits a 559px available viewport');
  const fallback = fixture({ resizeObserver: false });
  check(fallback.track.classList.contains('is-scroll-story'), 'browsers without ResizeObserver keep initial native scroll selection');
  fallback.setStageHeight(950); fallback.window.fire('resize');
  check(!fallback.track.classList.contains('is-scroll-story'), 'window resize remains a fallback when content observation is unavailable');
  const failedCinema = fixture({ cinemaReady: false });
  equal(failedCinema.track.style.writes, 0, 'failed cinema initialization never adds a long empty scroll track');
  equal(failedCinema.window.events.size, 0, 'failed cinema initialization leaves native page behavior untouched');
  equal(failedCinema.observers.length, 0, 'failed cinema initialization does not install content observers');
}
console.log(`PASS ${checks} hero explorer checks: six native scroll scenes, dead band, manual anchors, responsive/reduced-motion and dynamic-fit fallback, blocking states, passive touch/pen swipes, cancellation, and control boundaries`);
