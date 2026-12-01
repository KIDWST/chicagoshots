import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Text, image events and animation fixtures only. No browser, media or requests.
const code = fs.readFileSync(new URL('./scene-direction.js', import.meta.url), 'utf8');
let checks = 0;
function equal(actual, expected, message) { assert.equal(actual, expected, message); checks++; }
function check(value, message) { assert.ok(value, message); checks++; }
class Element {
  constructor() {
    this.dataset = {}; this.hidden = false; this.textContent = ''; this.classes = new Set(); this.handlers = new Map();
    this.classList = { add: name => this.classes.add(name), remove: name => this.classes.delete(name), contains: name => this.classes.has(name), toggle: (name, value) => value ? this.classes.add(name) : this.classes.delete(name) };
  }
  addEventListener(name, handler, options) {
    if (!this.handlers.has(name)) this.handlers.set(name, []);
    this.handlers.get(name).push({ handler, once: options?.once });
  }
  emit(name, event = {}) {
    const listeners = [...(this.handlers.get(name) || [])];
    for (const listener of listeners) {
      if (listener.once) this.handlers.set(name, this.handlers.get(name).filter(item => item !== listener));
      listener.handler({ type: name, target: this, ...event });
    }
  }
  dispatchEvent(event) { this.emit(event.type, event); return true; }
}
function fixture({ reduced = false, initialized = true, cachedFailed = [], magicReady = false, storyReady = false } = {}) {
  const stage = new Element(); if (initialized) stage.dataset.currentProject = 'wedding';
  stage.dataset.sceneDirection = 'none';
  if (magicReady) stage.dataset.magicReady = 'true';
  if (storyReady) stage.dataset.storyReady = 'true';
  const line1 = new Element(), line2 = new Element(), kicker = new Element(), summary = new Element(), detail = new Element(), inquiry = new Element(), loading = new Element();
  const description = new Element(); summary.parentElement = description;
  inquiry.href = '#contact'; loading.hidden = true;
  const animations = [];
  for (const item of [line1, line2, description]) item.animate = (frames, options) => {
    const animation = { frames, options, cancelled: 0, cancel() { this.cancelled++; } }; animations.push(animation); return animation;
  };
  const images = Object.fromEntries(['wedding', 'training', 'podcast', 'sports', 'flag', 'ultimate'].map(project => {
    const image = new Element(); image.dataset.stageImage = project; image.complete = project === 'wedding'; image.naturalWidth = image.complete ? 1920 : 0;
    if (cachedFailed.includes(project)) { image.complete = true; image.naturalWidth = 0; }
    image.src = 'assets/existing-' + project + '.webp'; if (project === 'wedding') image.classList.add('is-current');
    return [project, image];
  }));
  stage.querySelectorAll = selector => selector === '[data-scene-line]' ? [line1, line2] : Object.values(images);
  stage.querySelector = selector => ({ '[data-scene-kicker]': kicker, '[data-scene-summary]': summary, '[data-scene-detail]': detail, '[data-scene-inquiry]': inquiry, '[data-scene-loading]': loading })[selector];
  const motion = new Element(); motion.matches = reduced;
  const sceneTexts = [], willChanges = [], order = [];
  const snapshot = event => ({ detail: event.detail, lines: [line1.textContent, line2.textContent], summary: summary.textContent, inquiry: inquiry.textContent });
  stage.addEventListener('chicagoshots:scene-will-change', event => { willChanges.push(snapshot(event)); order.push('before'); });
  stage.addEventListener('chicagoshots:scene-text', event => { sceneTexts.push(snapshot(event)); order.push('after'); });
  let created = 0, requests = 0;
  const document = { querySelector: () => stage, createElement() { created++; throw new Error('Scene direction must not create another media element'); } };
  const before = Object.values(images).map(image => image.src);
  vm.runInNewContext(code, { document, window: { matchMedia: () => motion }, CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } }, fetch() { requests++; throw new Error('Scene direction must not request another asset'); } });
  return { stage, lines: [line1, line2], kicker, summary, detail, inquiry, loading, images, animations, motion, sceneTexts, willChanges, order,
    get created() { return created; }, get requests() { return requests; },
    unchangedSources: () => Object.values(images).every((image, index) => image.src === before[index]),
    select(project, source = 'manual', direction) {
      if (direction) stage.dataset.sceneDirection = direction;
      stage.dataset.currentProject = project;
      Object.entries(images).forEach(([key, image]) => image.classList.toggle('is-current', key === project));
      stage.emit('chicagoshots:project-change', { detail: { project, source } });
    },
    loaded(project) { images[project].complete = true; images[project].naturalWidth = 1920; images[project].emit('load'); },
  };
}

const identities = {
  wedding: [['Made to', 'be felt.'], 'Wedding or milestone', 'Plan a wedding film', 'ChicagoShots. All feeling.'],
  training: [['Built to', 'rise.'], 'Sports or athlete', 'Plan an athlete film', 'ChicagoShots / Athlete films'],
  podcast: [['Real', 'voices.'], 'Podcast or expert series', 'Plan a podcast shoot', 'ChicagoShots / Podcast production'],
  sports: [['Rise.', 'Above.'], 'Sports or athlete', 'Plan a photo shoot', 'ChicagoShots / Sports photography'],
  flag: [['All heart.', 'All game.'], 'Sports or athlete', 'Plan a team film', 'ChicagoShots / Team films'],
  ultimate: [['Made to', 'stand out.'], 'Brand or business content', 'Plan a brand film', 'ChicagoShots / Brand campaigns'],
};
{
  const f = fixture();
  equal(f.animations.length, 0, 'The original wedding opening is not reanimated at initialization');
  equal(f.images.wedding.classList.contains('is-current'), true);
  equal(f.summary.textContent, 'The big day. The next play. Your story.');
  equal(f.detail.textContent.trim(), 'Films and photographs that bring it all back.');
  equal(f.loading.hidden, true, 'An already-loaded wedding poster does not show a loader');
  const headings = new Set();
  for (const [project, [lines, service, action, kicker]] of Object.entries(identities)) {
    f.images[project].complete = true; f.images[project].naturalWidth = 1920; f.select(project);
    equal(f.lines[0].textContent, lines[0]); equal(f.lines[1].textContent, lines[1]);
    equal(f.inquiry.dataset.projectType, service); equal(f.inquiry.textContent, action); equal(f.inquiry.href, '#contact'); equal(f.kicker.textContent, kicker);
    check(f.summary.textContent.length > 10 && f.detail.textContent.trim().length > 10, 'Each scene has useful contextual copy');
    headings.add(f.lines.map(line => line.textContent).join(' '));
  }
  equal(headings.size, 6, 'The six project identities are distinct');
  f.select('wedding'); equal(f.lines.map(line => line.textContent).join(' '), 'Made to be felt.', 'Returning to wedding restores the original wording');
  const copy = f.summary.textContent; f.select('not-a-project'); equal(f.summary.textContent, copy, 'Unknown project events are ignored');
  equal(f.created, 0); equal(f.requests, 0); check(f.unchangedSources(), 'Scene direction leaves all poster URLs and media ownership unchanged');
}
{
  const f = fixture(); f.select('training');
  check(f.images.wedding.classList.contains('is-lingering'), 'The original photograph stays visible while the next poster downloads');
  equal(f.loading.hidden, false); equal(f.loading.textContent, 'Loading scene…');
  f.select('podcast');
  f.loaded('training');
  check(f.images.wedding.classList.contains('is-lingering'), 'A stale load cannot retire the last complete photograph');
  equal(f.loading.hidden, false); equal(f.lines[0].textContent, 'Real');
  f.images.training.emit('error'); equal(f.loading.textContent, 'Loading scene…', 'A stale error cannot replace current loading state');
  f.loaded('podcast');
  equal(f.loading.hidden, true); equal(Object.values(f.images).some(image => image.classList.contains('is-lingering')), false);
  f.select('ultimate'); check(f.images.podcast.classList.contains('is-lingering'), 'The latest completed poster becomes the next transition fallback');
  f.images.training.emit('error'); check(f.images.podcast.classList.contains('is-lingering'));
  f.loaded('ultimate'); equal(f.loading.hidden, true);
  equal(f.created, 0); equal(f.requests, 0); check(f.unchangedSources());
}
{
  const f = fixture(); f.select('training'); f.images.training.emit('error');
  check(f.images.wedding.classList.contains('is-lingering'), 'A failed selected poster keeps the last complete photograph visible');
  equal(f.loading.hidden, false); equal(f.loading.textContent, 'Preview unavailable. Explore the project below.');
  f.select('podcast');
  check(f.images.wedding.classList.contains('is-lingering'), 'A failed poster never becomes the next transition fallback');
  equal(f.loading.textContent, 'Loading scene…');
  f.loaded('podcast'); equal(f.loading.hidden, true);
  equal(Object.values(f.images).some(image => image.classList.contains('is-lingering')), false, 'A successful replacement removes the old fallback');
  f.select('ultimate'); check(f.images.podcast.classList.contains('is-lingering'));
  f.images.training.emit('error'); equal(f.loading.textContent, 'Loading scene…', 'A stale failed selection cannot overwrite the new loading state');
  f.select('wedding'); equal(f.loading.hidden, true); equal(f.loading.textContent, '', 'Returning to a complete poster clears the failure message');
  equal(f.created, 0); equal(f.requests, 0); check(f.unchangedSources());
}
{
  const f = fixture({ cachedFailed: ['training'] }); f.select('training');
  check(f.images.wedding.classList.contains('is-lingering'), 'A cached error retains the last complete poster without another image event');
  equal(f.loading.hidden, false); equal(f.loading.textContent, 'Preview unavailable. Explore the project below.', 'A cached error does not leave an endless loader');
  f.select('podcast'); equal(f.loading.textContent, 'Loading scene…'); f.loaded('podcast');
  f.select('training'); check(f.images.podcast.classList.contains('is-lingering'), 'Revisiting a cached failure uses the latest successful poster');
  equal(f.loading.textContent, 'Preview unavailable. Explore the project below.');
  equal(f.created, 0); equal(f.requests, 0); check(f.unchangedSources());
  const firstFailed = fixture({ cachedFailed: ['wedding'] });
  equal(firstFailed.loading.hidden, false); equal(firstFailed.loading.textContent, 'Preview unavailable. Explore the project below.', 'An initially failed poster is reported immediately');
  firstFailed.select('training'); firstFailed.loaded('training'); equal(firstFailed.loading.hidden, true, 'A later valid selection recovers from an initially failed poster');
}
{
  const f = fixture(); f.select('training'); const first = [...f.animations];
  equal(first.length, 3, 'Project transitions animate two text lines and their supporting copy');
  f.stage.dataset.sceneDirection = 'backward'; f.select('podcast', 'swipe');
  check(first.every(animation => animation.cancelled === 1), 'Rapid scene changes cancel old animations');
  check(f.animations[3].frames[0].transform.includes('-18px'), 'Backwards motion follows the navigation direction');
  const running = f.animations.slice(3); f.motion.matches = true; f.motion.emit('change');
  check(running.every(animation => animation.cancelled === 1), 'Enabling reduced motion cancels ongoing transitions');
  const count = f.animations.length; f.select('flag', 'scroll'); equal(f.animations.length, count); equal(f.lines[0].textContent, 'All heart.');
  f.motion.matches = false; f.select('ultimate', 'deeplink'); equal(f.animations.length, count, 'Deep-link restoration changes content without entrance motion');
}
{
  const f = fixture({ magicReady: true });
  equal(f.sceneTexts.length, 1, 'A ready typography owner receives the initial text update');
  equal(f.sceneTexts[0].detail.project, 'wedding'); equal(f.sceneTexts[0].detail.source, 'deeplink'); equal(f.sceneTexts[0].detail.initial, true);
  equal(f.sceneTexts[0].lines.join(' '), 'Made to be felt.', 'The event is dispatched after the headline copy is updated');
  equal(f.animations.length, 0, 'Delegated lettering does not create a duplicate whole-line animation owner');
  f.select('training', 'swipe'); equal(f.sceneTexts.length, 2);
  equal(f.sceneTexts[1].detail.initial, false); equal(f.sceneTexts[1].detail.source, 'swipe');
  equal(f.sceneTexts[1].lines.join(' '), 'Built to rise.'); equal(f.sceneTexts[1].summary, 'Training Day. Mount Carmel football.'); equal(f.sceneTexts[1].inquiry, 'Plan an athlete film');
  equal(f.animations.length, 0);
  f.select('training'); f.select('unknown'); equal(f.sceneTexts.length, 2, 'Repeated and unknown selections cannot queue duplicate lettering performances');
  f.motion.matches = true; f.select('podcast'); equal(f.sceneTexts.length, 3, 'Reduced motion still refreshes readable headline content');
  equal(f.sceneTexts[2].lines.join(' '), 'Real voices.'); equal(f.animations.length, 0);
  const fallback = fixture(); fallback.select('training'); const previous = [...fallback.animations];
  fallback.stage.dataset.magicReady = 'true'; fallback.select('flag');
  check(previous.every(animation => animation.cancelled === 1), 'Delegation cancels any in-flight fallback animation first');
  equal(fallback.animations.length, 3, 'Switching to the typography owner does not create more fallback movement');
  equal(fallback.sceneTexts.length, 1); equal(fallback.sceneTexts[0].lines.join(' '), 'All heart. All game.');
  equal(f.created, 0); equal(f.requests, 0); check(f.unchangedSources(), 'Delegation preserves media ownership and poster sources');
}
{
  const f = fixture({ magicReady: true, storyReady: true });
  equal(f.willChanges.length, 1); equal(f.sceneTexts.length, 1); equal(f.order.join(','), 'before,after');
  equal(f.willChanges[0].detail.previous, ''); equal(f.sceneTexts[0].detail.previous, ''); equal(f.sceneTexts[0].detail.direction, 'none'); equal(f.sceneTexts[0].detail.initial, true);
  f.select('training', 'swipe', 'forward');
  equal(f.order.join(','), 'before,after,before,after', 'Every changed scene has one ordered before/after pair');
  equal(f.willChanges[1].lines.join(' '), 'Made to be felt.', 'The outgoing-title event exposes old copy before text is replaced');
  equal(f.willChanges[1].summary, 'The big day. The next play. Your story.'); equal(f.willChanges[1].inquiry, 'Plan a wedding film');
  equal(f.willChanges[1].detail.previous, 'wedding'); equal(f.willChanges[1].detail.project, 'training'); equal(f.willChanges[1].detail.direction, 'forward'); equal(f.willChanges[1].detail.source, 'swipe');
  equal(f.sceneTexts[1].lines.join(' '), 'Built to rise.'); equal(f.sceneTexts[1].detail.previous, 'wedding'); equal(f.sceneTexts[1].detail.direction, 'forward'); equal(f.sceneTexts[1].detail.initial, false);
  f.select('wedding', 'scroll', 'backward'); equal(f.willChanges[2].lines.join(' '), 'Built to rise.'); equal(f.sceneTexts[2].lines.join(' '), 'Made to be felt.'); equal(f.sceneTexts[2].detail.direction, 'backward'); equal(f.sceneTexts[2].detail.previous, 'training');
  const count = f.order.length; f.select('wedding'); f.select('unknown'); equal(f.order.length, count, 'Unchanged and unknown scenes cannot create an orphan before/after event');
  f.select('podcast', 'cinema', 'forward'); equal(f.willChanges.at(-1).detail.source, 'cinema'); equal(f.sceneTexts.at(-1).detail.source, 'cinema', 'Cinema source metadata reaches both choreography boundaries');
  equal(f.animations.length, 0, 'Stage and typography ownership create no duplicate line animations');
  const withoutStage = fixture({ magicReady: true }); withoutStage.select('training'); equal(withoutStage.willChanges.length, 0, 'Without the stage module no outgoing-title work is requested');
  equal(f.created, 0); equal(f.requests, 0); check(f.unchangedSources());
}
{
  const f = fixture({ reduced: true }); f.select('training'); equal(f.animations.length, 0); equal(f.inquiry.dataset.projectType, 'Sports or athlete');
  const inactive = fixture({ initialized: false }); equal(inactive.lines[0].textContent, '', 'Absent cinema initialization leaves the static page untouched'); equal(inactive.created, 0); equal(inactive.requests, 0);
}

console.log(`${checks} scene-direction VM checks passed; no browser, network or media creation.`);
