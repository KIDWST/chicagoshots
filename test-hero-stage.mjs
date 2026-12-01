import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Element, clone and animation fixtures only. No browser, server or media.
const code = fs.readFileSync(new URL('./hero-stage.js', import.meta.url), 'utf8');
let checks = 0;
function equal(actual, expected, message) { assert.equal(actual, expected, message); checks++; }
function check(value, message) { assert.ok(value, message); checks++; }
class Events {
  constructor() { this.events = new Map(); }
  addEventListener(type, handler, options) { if (!this.events.has(type)) this.events.set(type, []); this.events.get(type).push({ handler, once: options?.once }); }
  emit(type, extra = {}) {
    for (const listener of [...(this.events.get(type) || [])]) {
      if (listener.once) this.events.set(type, this.events.get(type).filter(item => item !== listener));
      listener.handler({ type, target: this, ...extra });
    }
  }
}
class Animation extends Events {
  constructor(element, frames, options) { super(); Object.assign(this, { element, frames, options, playState: 'running', cancelled: 0 }); }
  cancel() { if (this.playState === 'idle') return; this.playState = 'idle'; this.cancelled++; this.emit('cancel'); }
  finish() { if (this.playState !== 'running') return; this.playState = 'finished'; this.emit('finish'); }
}
class Element extends Events {
  constructor(tag, document) {
    super(); this.tagName = tag.toUpperCase(); this.document = document; this.attributes = new Map(); this.dataset = {}; this.children = []; this.parentNode = null;
    this.className = ''; this.hidden = false; this.style = {}; this._text = ''; this.inert = false;
    this.bounds = { top: 100, bottom: 500, left: 80, right: 680, width: 600, height: 400 };
    this.classList = { contains: value => this.className.split(/\s+/).includes(value) };
    if (document.noAnimation) this.animate = undefined;
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); if (name === 'class') this.className = String(value); if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  get textContent() { return this._text + this.children.map(node => node.textContent).join(''); }
  get parentElement() { return this.parentNode; }
  set textContent(value) { this._text = String(value); for (const node of this.children) node.parentNode = null; this.children = []; }
  append(...nodes) { for (const node of nodes) { node.remove(); node.parentNode = this; this.children.push(node); } }
  insertBefore(node, reference) { const index = this.children.indexOf(reference); if (index < 0) throw new Error('insertBefore reference must be a direct child'); node.remove(); node.parentNode = this; this.children.splice(index, 0, node); }
  remove() { if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; }
  matches(selector) {
    if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
    const match = selector.match(/^([\w-]+)?(?:\[([\w-]+)\])?$/);
    return Boolean(match && (!match[1] || this.tagName === match[1].toUpperCase()) && (!match[2] || this.hasAttribute(match[2])));
  }
  querySelectorAll(selector) { const result = []; for (const child of this.children) { if (child.matches(selector)) result.push(child); result.push(...child.querySelectorAll(selector)); } return result; }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  contains(node) { return node === this || this.children.some(child => child.contains(node)); }
  getBoundingClientRect() { return this.bounds; }
  cloneNode(deep) {
    const clone = this.document.createElement(this.tagName);
    for (const [name, value] of this.attributes) clone.setAttribute(name, value);
    clone.className = this.className; clone.dataset = { ...this.dataset }; clone.style = { ...this.style }; clone._text = this._text;
    if (deep) for (const child of this.children) clone.append(child.cloneNode(true));
    this.document.clones.push({ original: this, clone }); return clone;
  }
  animate(frames, options) { const animation = new Animation(this, frames, options); this.document.animations.push(animation); return animation; }
  scrollIntoView() { throw new Error('Stage decoration must not scroll the page'); }
}
function fixture({ enabled = true, reduced = false, hidden = false, modal = false, offscreen = false, intersection = true, noAnimation = false } = {}) {
  const document = new Events(); Object.assign(document, { noAnimation, animations: [], clones: [], created: [], hidden });
  document.createElement = tag => { const element = new Element(tag, document); document.created.push(element); return element; };
  const add = (parent, tag, attrs = {}, text = '') => { const element = document.createElement(tag); for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value); element.textContent = text; parent?.append(element); return element; };
  const root = add(null, 'html'); document.documentElement = root; root.dataset.pageMotion = enabled ? 'on' : 'off';
  const body = add(root, 'body'); document.body = body;
  const stage = add(body, 'section', { 'data-hero-explorer': '' }); if (offscreen) stage.bounds = { ...stage.bounds, top: 1200, bottom: 1900 };
  const inner = add(stage, 'div', { class: 'hero-inner' });
  const topline = add(inner, 'p', { class: 'hero-topline' }, 'Chicago, Illinois');
  const visual = add(inner, 'div', { class: 'story-visual' });
  const screen = add(visual, 'div', { class: 'showcase-backdrop' });
  const image = add(screen, 'img', { src: 'original-wedding.webp', 'data-stage-image': 'wedding' });
  const video = add(screen, 'video', { src: 'exact-14-second-wedding.mp4', 'data-stage-preview': '' });
  for (const media of [image, video]) { media.style = { objectFit: 'contain', objectPosition: '50% 0%', transform: 'none' }; media.play = () => { throw new Error('Stage decoration must not start media'); }; }
  const copy = add(inner, 'div', { class: 'hero-copy' }); copy.bounds = { ...copy.bounds, top: 120, left: 80 };
  const heading = add(copy, 'h1', { id: 'hero-heading', 'data-magic-hero': '', 'aria-label': 'Made to be felt.' }); heading.bounds = { top: 140, bottom: 320, left: 100, right: 400, width: 300, height: 180 };
  const lines = [add(heading, 'span', { id: 'hero-line-one', 'data-scene-line': '' }, 'Made to '), add(heading, 'em', { id: 'hero-line-two', 'data-scene-line': '' }, 'be felt.')];
  const work = add(inner, 'div', { class: 'showcase-work' });
  const guide = add(work, 'div', { class: 'hero-explore-guide' }, 'Choose a scene');
  const picker = add(work, 'div');
  const keys = ['wedding', 'training', 'podcast', 'sports', 'flag', 'ultimate'];
  const tiles = keys.map(key => add(picker, 'button', { 'data-stage-select': key }, key));
  const panels = Object.fromEntries(keys.map(key => { const panel = add(work, 'div', { 'data-stage-panel': key }, key + ' project'); panel.hidden = key !== 'wedding'; return [key, panel]; }));
  const replay = add(guide, 'button', { 'data-replay-title': '' }, 'Replay title');
  const dialog = add(body, 'dialog'); if (modal) dialog.setAttribute('open', '');
  document.querySelector = selector => root.matches(selector) ? root : root.querySelector(selector);
  const reducedQuery = new Events(); reducedQuery.matches = reduced;
  const observers = []; class IntersectionObserver { constructor(callback) { observers.push(callback); } observe() {} }
  const forbidden = new Proxy({}, { get() { throw new Error('Stage decoration must not read or write navigation'); } });
  const window = { innerHeight: 900, matchMedia: () => reducedQuery, scrollTo() { throw new Error('Stage decoration must not scroll the page'); } }; if (intersection) window.IntersectionObserver = IntersectionObserver;
  const before = document.created.length;
  const mediaState = () => JSON.stringify([image, video].map(media => ({ attrs: [...media.attributes], style: media.style })));
  const originalMedia = mediaState();
  vm.runInNewContext(code, { document, window, IntersectionObserver, location: forbidden, history: forbidden, fetch() { throw new Error('Stage decoration must not request assets'); } });
  return { document, root, stage, inner, visual, work, copy, heading, lines, screen, image, video, topline, guide, tiles, panels, replay, dialog, reducedQuery,
    get running() { return document.animations.filter(animation => animation.playState === 'running'); },
    get newElements() { return document.created.slice(before); },
    get echo() { return copy.querySelector('.story-title-echo'); },
    initial() { stage.dataset.currentProject = 'wedding'; stage.emit('chicagoshots:scene-text', { detail: { project: 'wedding', previous: '', direction: 'none', source: 'deeplink', initial: true } }); },
    scene(project, { previous = stage.dataset.currentProject || 'wedding', direction = 'forward', source = 'manual', changed = true } = {}) {
      stage.dataset.currentProject = project;
      const detail = { project, previous, direction, source, changed, initial: false };
      stage.emit('chicagoshots:scene-will-change', { detail });
      const outgoing = copy.querySelector('.story-title-echo');
      lines[0].textContent = project + ' '; lines[1].textContent = 'headline'; heading.setAttribute('aria-label', project + ' headline');
      for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== project;
      stage.emit('chicagoshots:scene-text', { detail }); return outgoing;
    },
    motion(value) { root.dataset.pageMotion = value ? 'on' : 'off'; document.emit('chicagoshots:motion-change', { detail: { enabled: value } }); },
    visible(value) { document.hidden = !value; document.emit('visibilitychange'); },
    modal(value) { if (value) dialog.setAttribute('open', ''); else dialog.removeAttribute('open'); root.dataset.pageMotion = value ? 'off' : 'on'; document.emit('chicagoshots:motion-change', { detail: { enabled: !value } }); },
    intersect(value) { for (const callback of observers) callback([{ isIntersecting: value }]); },
    mediaUnchanged: () => mediaState() === originalMedia,
  };
}

{
  const f = fixture(); equal(f.stage.dataset.storyReady, 'true', 'The stage takes animation ownership before cinema initializes');
  equal(f.stage.dataset.currentProject, undefined); equal(f.running.length, 0, 'No opening starts before the post-copy event');
  const depth = f.stage.querySelector('.story-screen-depth'); check(depth && depth.getAttribute('aria-hidden') === 'true');
  equal(depth.parentElement, f.visual, 'The depth plane shares the existing media wrapper'); equal(f.screen.parentElement, f.visual, 'Stage initialization never reparents the actual media');
  f.initial(); check(f.running.length > 0);
  check(f.tiles.every(tile => f.running.some(animation => animation.element === tile)), 'The opening choreographs all six project controls');
  const entrances = f.running.filter(animation => f.tiles.includes(animation.element));
  check(entrances.at(-1).options.delay > entrances[0].options.delay, 'Project controls enter in a bounded stagger');
  equal(f.document.clones.length, 0, 'The opening needs no outgoing title clone');
  const opening = [...f.running]; f.replay.emit('click'); check(opening.every(animation => animation.playState === 'idle'), 'Replay cancels the previous opening before restarting');
  check(f.running.length > 0); equal(f.stage.dataset.currentProject, 'wedding'); check(f.mediaUnchanged(), 'Opening and replay preserve media attributes and framing');
}
{
  const f = fixture(); f.initial(); const echo = f.scene('training');
  check(echo && echo.inert && echo.getAttribute('aria-hidden') === 'true', 'The outgoing title is inert and excluded from accessibility');
  equal(echo.textContent, 'Made to be felt.', 'The echo captures the old title before new copy is written');
  equal(f.heading.textContent, 'training headline'); equal(f.heading.getAttribute('aria-label'), 'training headline');
  check(!echo.querySelector('[data-magic-hero]') && echo.querySelectorAll('[id]').length === 0, 'Title cloning removes discovery hooks and all duplicate IDs');
  equal(f.heading.getAttribute('id'), 'hero-heading', 'Cloning leaves the real accessible heading intact');
  equal(echo.style.left, '20px'); equal(echo.style.top, '20px'); equal(echo.style.width, '300px');
  const outgoing = f.running.find(animation => animation.element === echo); check(outgoing);
  check(outgoing.frames[1].transform.includes('-110px'), 'Forward motion sends the old title to the left');
  outgoing.finish(); equal(f.echo, null, 'The completed old-title performance disposes its clone');
  const backward = f.scene('wedding', { direction: 'backward' });
  check(f.running.find(animation => animation.element === backward).frames[1].transform.includes('110px'), 'Backward motion reverses the outgoing title');
  check(f.running.find(animation => animation.element === f.panels.wedding).frames[0].transform.includes('-45px'), 'Panel direction agrees with the committed scene');
  const old = backward, oldAnimation = f.running.find(animation => animation.element === old);
  const next = f.scene('podcast'); check(!old.parentNode && next.parentNode === f.copy, 'Rapid scenes remove the previous echo before creating the next');
  oldAnimation.emit('finish'); equal(f.echo, next, 'A stale completion cannot dispose a newer title echo');
  check(f.mediaUnchanged());
}
{
  const f = fixture(); f.initial(); f.scene('training');
  for (const animation of f.document.animations) {
    if (animation.element === f.screen) check(animation.frames.every(frame => Object.keys(frame).every(key => ['opacity', 'offset'].includes(key))), 'The actual screen is animated only through opacity');
    check(animation.element !== f.image && animation.element !== f.video, 'Actual media elements receive no stage animation');
  }
  check(f.document.clones.every(({ original }) => original === f.heading || f.heading.contains(original)), 'Only title descendants can be cloned');
  check(!f.newElements.some(element => ['IMG', 'VIDEO', 'AUDIO', 'CANVAS', 'SOURCE'].includes(element.tagName)), 'Stage motion creates no copied media, player or asset');
  check(f.newElements.every(element => !element.hasAttribute('src')), 'New decoration introduces no source URLs'); check(f.mediaUnchanged());
}
for (const options of [{ enabled: false }, { reduced: true }, { hidden: true }, { modal: true }, { offscreen: true }]) {
  const f = fixture(options); f.initial(); f.scene('training'); f.replay.emit('click');
  equal(f.running.length, 0, 'Paused, inaccessible and offscreen stages remain still'); equal(f.echo, null); check(f.mediaUnchanged());
}
{
  const actions = [f => f.motion(false), f => f.visible(false), f => { f.reducedQuery.matches = true; f.reducedQuery.emit('change'); }, f => f.modal(true), f => f.intersect(false)];
  for (const action of actions) {
    const f = fixture(); f.initial(); f.scene('training'); check(f.echo && f.running.length > 0);
    action(f); equal(f.running.length, 0, 'Each pause boundary cancels every owned animation'); equal(f.echo, null, 'Each pause boundary disposes the outgoing title');
    f.replay.emit('click'); equal(f.running.length, 0, 'Replay cannot bypass the current pause boundary'); check(f.mediaUnchanged());
  }
  const f = fixture(); f.initial(); f.motion(false); f.motion(true); equal(f.running.length, 0, 'Enabling effects keeps the static resting layout until replay or a new scene');
  f.replay.emit('click'); check(f.running.length > 0);
}
{
  const f = fixture(); f.initial(); f.scene('training', { source: 'cinema' });
  equal(f.running.length, 0); equal(f.echo, null, 'Background scene updates during native cinema do not start a stage performance');
  f.scene('training', { previous: 'training', changed: false }); equal(f.running.length, 0); equal(f.echo, null, 'An explicit same-project event cannot replay the stage');
  f.scene('training', { previous: 'training' }); equal(f.running.length, 0, 'Repeated project identity is ignored even without changed metadata');
  const fallback = fixture({ noAnimation: true }); equal(fallback.stage.dataset.storyReady, undefined); equal(fallback.newElements.length, 0, 'Missing Web Animations support leaves the static fallback untouched');
  const noObserver = fixture({ intersection: false, offscreen: true }); noObserver.initial(); equal(noObserver.running.length, 0, 'Viewport bounds protect offscreen starts even without an observer');
}

console.log(`${checks} hero-stage DOM/VM checks passed; no browser, network, navigation or media changes.`);
