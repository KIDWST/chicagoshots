import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('./cinema.js', import.meta.url), 'utf8');
let assertions = 0;
function check(value, message) { assert.ok(value, message); assertions++; }
function equal(actual, expected, message) { assert.equal(actual, expected, message); assertions++; }
const camel = value => value.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

class Node {
  constructor(tag = 'div', attrs = {}, document) {
    this.tagName = tag.toUpperCase(); this.attributes = new Map(); this.dataset = {}; this.children = [];
    this.listeners = new Map(); this.document = document; this.hidden = false; this.style = { values: new Map(), setProperty(name, value) { this.values.set(name, value); }, removeProperty(name) { this.values.delete(name); } };
    this.className = ''; this.textContent = ''; this.parentElement = null; this.offsetLeft = 0; this.offsetWidth = 100; this.clientWidth = 600;
    this.classList = {
      add: name => this.classList.toggle(name, true), remove: name => this.classList.toggle(name, false),
      contains: name => this.className.split(' ').includes(name),
      toggle: (name, force) => { const set = new Set(this.className.split(' ').filter(Boolean)); const on = force ?? !set.has(name); if (on) set.add(name); else set.delete(name); this.className = [...set].join(' '); return on; },
    };
    for (const [name, value] of Object.entries(attrs)) this.setAttribute(name, value);
    if (tag === 'video' || tag === 'audio') {
      this.paused = true; this.readyState = 3; this.videoWidth = 1920; this.videoHeight = 1080; this.playCalls = 0; this.pauseCalls = 0; this.loadCalls = 0;
      this.play = () => { this.playCalls++; this.paused = false; if (this.playFailure) { this.paused = true; return Promise.reject(this.playFailure); } this.dispatchEvent({ type: 'play' }); return Promise.resolve(); };
      this.pause = () => { this.pauseCalls++; this.paused = true; };
      this.load = () => { this.loadCalls++; };
    }
    if (tag === 'dialog') {
      this.open = false;
      this.showModal = () => { this.open = true; this.modalCalls = (this.modalCalls || 0) + 1; };
      this.close = () => { this.open = false; this.dispatchEvent({ type: 'close' }); };
    }
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name.startsWith('data-')) this.dataset[camel(name.slice(5))] = String(value);
    if (name === 'id') this.id = String(value);
    if (name === 'class') this.className = String(value);
    if (name === 'hidden') this.hidden = true;
  }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); if (name === 'hidden') this.hidden = false; }
  set src(value) { this.setAttribute('src', value); } get src() { return this.getAttribute('src') || ''; }
  set href(value) { this.setAttribute('href', value); } get href() { return this.getAttribute('href') || ''; }
  matches(selector) {
    if (selector.startsWith('[')) return this.hasAttribute(selector.slice(1, -1));
    if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
    if (selector.startsWith('#')) return this.id === selector.slice(1);
    return this.tagName.toLowerCase() === selector;
  }
  querySelectorAll(selector) {
    const selectors = selector.split(',').map(value => value.trim()); const found = [];
    const visit = node => { for (const child of node.children) { if (typeof child === 'string') continue; if (selectors.some(s => child.matches(s))) found.push(child); visit(child); } };
    visit(this); return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  closest(selector) { let node = this; while (node) { if (node.matches(selector)) return node; node = node.parentElement; } return null; }
  append(...nodes) { for (const node of nodes) { if (typeof node !== 'string') node.parentElement = this; this.children.push(node); } }
  replaceChildren(...nodes) { this.children = []; this.textContent = ''; this.append(...nodes); }
  addEventListener(type, handler) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(handler); }
  dispatchEvent(event) { event.target ??= this; for (const fn of this.listeners.get(event.type) || []) fn(event); if (event.bubbles) this.parentElement?.dispatchEvent(event); return !event.defaultPrevented; }
  async fire(type, attrs = {}) {
    const event = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...attrs };
    for (const fn of this.listeners.get(type) || []) await fn(event);
    return event;
  }
  focus() { this.document.activeElement = this; }
  scrollTo(options) { this.lastScroll = options; }
  animate() { this.animations = (this.animations || 0) + 1; }
}

function fixture({ search = '', hash = '', reduced = false, saveData = false, storedPause = false, dialogSupport = true, clipboardFailure = false } = {}) {
  const document = new Node('document'); document.document = document; document.body = new Node('body', {}, document); document.append(document.body);
  const add = (parent, tag, attrs) => { const node = new Node(tag, attrs, document); parent.append(node); return node; };
  document.createElement = tag => new Node(tag, {}, document);
  const showcase = add(document.body, 'section', { class: 'showcase' });
  const picker = add(showcase, 'div', { 'data-stage-picker': '' });
  const order = ['wedding', 'training', 'podcast', 'sports', 'flag', 'ultimate'];
  const sources = { wedding: 'assets/wedding.mp4', training: 'assets/training.mp4', flag: 'assets/flag.mp4', podcast: 'assets/podcast.mp4', ultimate: 'assets/ultimate.mp4' };
  const buttons = {}, panels = {}, links = {}, images = {};
  for (const key of order) {
    buttons[key] = add(picker, 'button', { 'data-stage-select': key, 'aria-pressed': String(key === 'wedding'), hidden: '' });
    panels[key] = add(showcase, 'div', { 'data-stage-panel': key });
    panels[key].hidden = key !== 'wedding';
    if (sources[key]) links[key] = add(panels[key], 'a', { href: sources[key], 'data-stage-play': key + ' film' });
    images[key] = add(showcase, 'img', { 'data-stage-image': key, 'data-stage-motion': key === 'sports' ? '' : 'assets/' + key + '-preview.mp4', 'data-stage-src': 'assets/' + key + '.webp', 'data-stage-srcset': 'assets/' + key + '-small.webp 640w', src: key === 'wedding' ? 'assets/wedding.webp' : 'data:image/gif;base64,blank' });
  }
  const extra = add(panels.ultimate, 'a', { href: 'assets/fourth-of-july.mp4', 'data-stage-play': 'Fourth of July' });
  const preview = add(showcase, 'video', { 'data-stage-preview': '' });
  const tools = add(showcase, 'div', { 'data-stage-tools': '', hidden: '' });
  const backProject = add(tools, 'button', { 'data-stage-previous': '' });
  const nextProject = add(tools, 'button', { 'data-stage-next': '' });
  const motion = add(tools, 'button', { 'data-stage-motion-toggle': '' });
  const feature = add(showcase, 'a', { 'data-feature-open': '', href: sources.wedding });
  const featureLabel = add(feature, 'span', { 'data-feature-open-label': '' });
  const dialog = add(showcase, 'dialog', { 'data-stage-screen': '', hidden: '' });
  if (!dialogSupport) dialog.showModal = undefined;
  const title = add(dialog, 'h2', { 'data-stage-title': '' });
  const close = add(dialog, 'button', { 'data-stage-close': '' });
  const share = add(dialog, 'button', { 'data-share-project': '', hidden: '' });
  const player = add(dialog, 'video', { 'data-stage-video': '' });
  const status = add(dialog, 'p', { 'data-stage-status': '' });
  const score = add(document.body, 'audio', { 'data-site-score': '' });
  const library = {};
  for (const key of [...Object.keys(sources), 'hawks', 'soldier-field']) library[key] = add(document.body, 'a', { id: 'project-' + key, href: sources[key] || 'assets/' + key + '.mp4', 'data-film-src': sources[key] || 'assets/' + key + '.mp4', 'data-film-title': key + ' library film', 'data-film-id': key, 'data-film-poster': 'assets/' + key + '-poster.webp' });
  const podcastService = add(document.body, 'a', { href: sources.podcast, 'data-show-project': 'podcast' });
  const location = new URL('http://localhost:8770/' + search + hash);
  const historyCalls = []; const history = { state: null, replaceState(state, unused, url) { location.href = url; historyCalls.push(url); } };
  const reducedQuery = new Node(); reducedQuery.matches = reduced;
  const connection = new Node(); connection.saveData = saveData; connection.effectiveType = '4g';
  const storage = new Map(storedPause ? [['chicagoshots-backdrop', 'paused']] : []);
  const clipboard = [];
  const navigator = { connection, clipboard: { async writeText(value) { if (clipboardFailure) throw new Error('denied'); clipboard.push(value); } } };
  const window = new Node(); window.matchMedia = () => reducedQuery;
  const observers = [];
  class IntersectionObserver { constructor(callback) { this.callback = callback; observers.push(this); } observe(target) { this.target = target; } }
  window.IntersectionObserver = IntersectionObserver;
  const context = { document, window, navigator, location, history, URL, URLSearchParams, console, Map, CustomEvent: class { constructor(type, options) { this.type = type; Object.assign(this, options); } }, localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }, IntersectionObserver };
  vm.runInNewContext(code, context);
  return { document, showcase, picker, buttons, panels, links, images, extra, preview, backProject, nextProject, motion, feature, featureLabel, dialog, title, close, share, player, status, score, library, podcastService, location, historyCalls, reducedQuery, connection, storage, clipboard, window, intersect: ratio => observers[0].callback([{ intersectionRatio: ratio }]) };
}

{
  const f = fixture({ search: '?work=training' });
  equal(f.buttons.training.getAttribute('aria-pressed'), 'true', 'deep link selects the requested project');
  equal(f.images.training.src, 'assets/training.webp', 'only selected lazy hero poster hydrates');
  equal(f.images.flag.src, 'data:image/gif;base64,blank', 'inactive hero poster stays lazy');
  equal(f.images.training.srcset, 'assets/training-small.webp 640w', 'selected responsive poster hydrates');
  check(!f.dialog.open && !f.player.src && f.player.playCalls === 0, 'deep links never autoplay real films');
  equal(f.historyCalls.length, 0, 'startup does not rewrite the URL');
  f.intersect(.8);
  equal(f.preview.src, 'assets/training-preview.mp4', 'visible selected backdrop loads');
  await f.buttons.sports.fire('click');
  equal(f.feature.dataset.kind, 'photo', 'hero action becomes photography navigation');
  equal(f.feature.href, '#photo-carousel', 'photography keeps its real gallery anchor');
  check(!f.preview.src, 'switching to photography releases the motion source');
  check(f.location.search.includes('work=sports'), 'project selection is shareable without navigation');
  const end = await f.picker.fire('keydown', { target: f.buttons.sports, key: 'End' });
  check(end.defaultPrevented, 'project keyboard navigation consumes only its selection key');
  equal(f.document.activeElement, f.buttons.ultimate, 'keyboard navigation moves focus to the selected thumbnail');
  const nativeSeek = await f.picker.fire('keydown', { target: f.player, key: 'ArrowRight' });
  check(!nativeSeek.defaultPrevented, 'native media seek keys remain untouched');
}
{
  const f = fixture(); f.intersect(.9);
  const modified = await f.links.training.fire('click', { ctrlKey: true });
  check(!modified.defaultPrevented && !f.dialog.open, 'modified clicks retain normal browser file navigation');
  const click = await f.links.training.fire('click');
  check(click.defaultPrevented && f.dialog.open && !f.dialog.hidden, 'plain file clicks open a native modal');
  equal(f.player.src, 'http://localhost:8770/assets/training.mp4', 'modal receives the selected film');
  equal(f.player.getAttribute('poster'), 'assets/training.webp', 'selected source still is used as the player poster');
  check(f.preview.paused && f.score.pauseCalls > 0, 'opening cinema pauses ambience and score');
  equal(f.document.activeElement, f.title, 'modal opening focuses its accessible title');
  await f.player.fire('waiting');
  equal(f.status.textContent, 'Buffering film…', 'buffering has a visible state');
  await f.player.fire('error');
  const retry = f.dialog.querySelector('[data-cinema-retry]');
  check(!retry.hidden && f.status.textContent.includes('could not load'), 'errors expose recovery');
  const calls = f.player.playCalls;
  await retry.fire('click');
  equal(f.player.playCalls, calls + 1, 'retry attempts the exact current film');
  await f.player.fire('loadedmetadata');
  equal(f.player.style.values.get('--stage-ratio'), 1920 / 1080, 'native viewer fits actual film geometry');
  await f.share.fire('click');
  equal(f.clipboard.at(-1), 'https://chicagoshots.com/?work=training#top', 'featured share URL names the exact project and public origin');
  await f.close.fire('click');
  check(!f.dialog.open && f.dialog.hidden && !f.player.src && f.player.paused, 'close releases the film resource');
  equal(f.document.activeElement, f.links.training, 'close restores the opening control');
  check(!f.preview.paused, 'ambient preview resumes after cinema closes');
}
{
  const f = fixture({ clipboardFailure: true }); f.intersect(.9);
  await f.library.hawks.fire('click');
  equal(f.title.textContent, 'hawks library film', 'library films use their own title');
  equal(f.player.getAttribute('poster'), 'assets/hawks-poster.webp', 'library films use their own poster');
  equal(f.dialog.querySelector('[data-cinema-original]').href, 'http://localhost:8770/assets/hawks.mp4', 'fallback opens the exact current source');
  equal(f.dialog.querySelector('.cinema-count').textContent, '6 / 8', 'playlist deduplicates five featured/library duplicates');
  await f.share.fire('click');
  const fallback = f.dialog.querySelector('.cinema-share-status');
  check(!fallback.hidden, 'clipboard denial reveals a selectable link');
  equal(fallback.querySelector('a').href, 'https://chicagoshots.com/#project-hawks', 'library share points to the exact film card');
  await f.dialog.querySelector('[data-cinema-next]').fire('click');
  equal(f.title.textContent, 'soldier-field library film', 'viewer browses to the next distinct film');
  await f.dialog.querySelector('[data-cinema-previous]').fire('click');
  equal(f.title.textContent, 'hawks library film', 'viewer browses back without losing focus origin');
  f.dialog.close();
  equal(f.document.activeElement, f.library.hawks, 'native close/Escape restores the library opener');
  await f.extra.fire('click'); await f.share.fire('click');
  equal(f.dialog.querySelector('.cinema-share-status').querySelector('a').href, 'https://chicagoshots.com/?work=ultimate#project-ultimate-fourth-of-july', 'alternate campaigns have exact share links rather than the primary spot');
  f.dialog.close();
}
{
  const f = fixture({ reduced: true }); f.intersect(.9);
  check(!f.preview.src && f.preview.playCalls === 0, 'reduced motion does not load backdrop media');
  f.reducedQuery.matches = false; await f.reducedQuery.fire('change');
  check(!!f.preview.src, 'backdrop responds to a reduced motion change');
  f.connection.saveData = true; await f.connection.fire('change');
  check(!f.preview.src && f.preview.paused, 'data saving releases backdrop media');
  f.connection.saveData = false; await f.connection.fire('change');
  await f.motion.fire('click');
  equal(f.storage.get('chicagoshots-backdrop'), 'paused', 'pause preference persists');
  await f.links.wedding.fire('click'); f.dialog.close();
  check(f.preview.paused, 'closing cinema respects the stored pause preference');
}
{
  const f = fixture({ storedPause: true }); f.intersect(.9);
  check(!f.preview.src, 'stored motion preference is respected on startup');
  await f.motion.fire('click'); check(!!f.preview.src, 'visitors can resume the backdrop');
  f.document.hidden = true; await f.document.fire('visibilitychange');
  check(f.preview.paused, 'background tab pauses backdrop playback');
  f.document.hidden = false; await f.document.fire('visibilitychange');
  check(!f.preview.paused, 'visible tab resumes allowed backdrop playback');
  f.intersect(.1); check(f.preview.paused, 'offscreen backdrop pauses');
}
{
  const f = fixture({ dialogSupport: false });
  const click = await f.links.wedding.fire('click');
  check(!click.defaultPrevented && !f.player.src, 'unsupported modal browsers keep the direct media fallback');
  await f.buttons.training.fire('click');
  equal(f.buttons.training.getAttribute('aria-pressed'), 'true', 'stage selection still works without native dialog support');
}
{
  const f = fixture(); f.player.playFailure = new Error('autoplay blocked');
  await f.podcastService.fire('click'); await Promise.resolve();
  equal(f.status.textContent, 'Press play to watch the film.', 'blocked play requests give a native playback instruction');
  equal(f.title.textContent, 'podcast film', 'service shortcuts open their matching film');
}
{
  const f = fixture(); f.intersect(.9);
  const changes = [];
  f.showcase.addEventListener('chicagoshots:project-change', event => changes.push(event.detail));
  for (const project of ['training', 'podcast', 'sports', 'flag', 'ultimate', 'wedding']) {
    await f.showcase.fire('chicagoshots:select-project', { detail: { project, source: 'scroll' } });
    equal(f.buttons[project].getAttribute('aria-pressed'), 'true', 'scroll requests select ' + project + ' through the existing stage');
    equal(changes.at(-1).source, 'scroll', 'stage change preserves its interaction source');
  }
  check(!f.dialog.open && !f.player.src && f.player.playCalls === 0, 'scroll selection never opens or autoplays the full film');
  equal(f.preview.src, 'assets/wedding-preview.mp4', 'returning to wedding restores only its matching preview');
  await f.showcase.fire('chicagoshots:select-project', { detail: { project: 'unknown', source: 'swipe' } });
  equal(f.showcase.dataset.currentProject, 'wedding', 'invalid external project requests are ignored');
  await f.links.training.fire('click');
  const videoSource = f.player.src;
  await f.showcase.fire('chicagoshots:select-project', { detail: { project: 'flag', source: 'swipe' } });
  equal(f.showcase.dataset.currentProject, 'training', 'gesture requests cannot change a project while cinema is open');
  equal(f.player.src, videoSource, 'gesture requests cannot interrupt a playing full film');
}
console.log(`PASS ${assertions} cinema checks: lazy selection, modal lifecycle, media recovery, exact sharing, navigation, motion/data preferences, and progressive fallback`);
