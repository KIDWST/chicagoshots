import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Isolated dialog fixtures. No browser, image download or network requests.
const code = readFileSync(new URL('./sports/photo-carousel.js', import.meta.url), 'utf8');
function fixture(dialogSupport = true) {
  let document;
  const dialogs = [];
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase(); this.children = []; this.attributes = new Map(); this.events = new Map();
      this.queries = new Map(); this.dataset = {}; this.textContent = ''; this.hidden = false; this.disabled = false;
      this.classes = new Set(); this.classList = {
        add: name => this.classes.add(name), remove: name => this.classes.delete(name),
        toggle: (name, value) => { if (value) this.classes.add(name); else this.classes.delete(name); },
      };
      this.styles = new Map(); this.style = { setProperty: (name, value) => this.styles.set(name, value) };
      this.srcWrites = 0;
    }
    append(...nodes) { for (const node of nodes) { node.parentElement = this; this.children.push(node); } }
    after(node) { this.parentElement.append(node); }
    querySelector(selector) { return this.queries.get(selector)?.[0] ?? null; }
    querySelectorAll(selector) { return this.queries.get(selector) ?? []; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    set src(value) { this.attributes.set('src', value); this.srcWrites++; }
    get src() { return this.attributes.get('src') ?? ''; }
    toggleAttribute(name, enabled) { if (enabled) this.setAttribute(name, ''); else this.removeAttribute(name); }
    addEventListener(name, handler) { if (!this.events.has(name)) this.events.set(name, []); this.events.get(name).push(handler); }
    emit(name, extra = {}) {
      const event = { type: name, target: this, button: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra };
      for (const handler of this.events.get(name) ?? []) handler(event);
      return event;
    }
    focus() { document.activeElement = this; }
    contains(node) { for (let at = node; at; at = at.parentElement) if (at === this) return true; return false; }
    scrollTo(options) { this.scrollLeft = options.left; }
    getBoundingClientRect() { return { left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800 }; }
    setPointerCapture(id) { this.pointer = id; }
    hasPointerCapture(id) { return this.pointer === id; }
    releasePointerCapture(id) { this.pointer = null; this.emit('lostpointercapture', { pointerId: id }); }
  }
  function child(parent, selector, tag = 'div') {
    const node = new Element(tag); parent.append(node); parent.queries.set(selector, [node]); return node;
  }
  class Dialog extends Element {
    constructor() { super('dialog'); this.open = false; dialogs.push(this); }
    set innerHTML(markup) {
      this.markup = markup;
      child(this, 'h3', 'h3'); child(this, '[aria-live]', 'span');
      for (const selector of ['.photo-lightbox-close', '[data-photo-back]', '[data-photo-forward]', '.photo-lightbox-compare', '.photo-lightbox-reveal']) child(this, selector, 'button');
      child(this, '.photo-lightbox-edit-label', 'p');
      const stage = child(this, '.photo-lightbox-stage');
      for (const selector of ['.photo-lightbox-image', '.photo-lightbox-original']) {
        const image = child(stage, selector, 'img'); this.queries.set(selector, [image]);
        if (selector === '.photo-lightbox-image') this.queries.set('img', [image]);
      }
      for (const selector of ['.photo-view-label', '.photo-reveal-divider', '.photo-reveal-labels']) {
        const part = child(stage, selector, 'span'); this.queries.set(selector, [part]);
        if (selector === '.photo-reveal-labels') part.append(new Element('span'), new Element('span'));
      }
      const controls = child(this, '.photo-reveal-controls');
      for (const [selector, tag] of [['.photo-reveal-label','label'], ['.photo-reveal-range','input'], ['.photo-reveal-amount','output']]) {
        const part = child(controls, selector, tag); this.queries.set(selector, [part]);
      }
      child(this, '.photo-comparison-status', 'p');
    }
    showModal() { this.open = true; }
    close() { this.open = false; this.emit('close'); }
  }
  const gallery = new Element();
  const track = child(gallery, '[data-photo-track]', 'ul');
  track.id = 'fixture-gallery'; track.clientWidth = 500; track.scrollWidth = 1500; track.scrollLeft = 0;
  const navigation = child(gallery, '[data-photo-navigation]');
  const previous = child(navigation, '[data-photo-prev]', 'button');
  const next = child(navigation, '[data-photo-next]', 'button');
  child(navigation, '[data-photo-count]', 'span'); child(gallery, '[data-photo-announcement]', 'p');
  const slides = [], links = [], images = [];
  for (let index = 0; index < 3; index++) {
    const slide = new Element('li'); slide.offsetLeft = index * 500; track.append(slide);
    const link = child(slide, 'a', 'a'); link.href = `https://chicagoshots.com/edited-${index}.webp`;
    const image = child(slide, 'img', 'img'); image.src = `thumb-${index}.webp`; image.alt = `Edited photograph ${index}`;
    image.setAttribute('width', '1024'); image.setAttribute('height', '1024');
    const title = child(slide, 'figcaption strong', 'strong'); title.textContent = `Photo ${index + 1}`;
    if (index < 2) link.dataset.photoOriginal = `original-${index}.webp`;
    if (index === 0) Object.assign(link.dataset, { photoOriginalWidth: '2000', photoOriginalHeight: '1125', photoOriginalAlt: 'Original receiver photograph' });
    slides.push(slide); links.push(link); images.push(image);
  }
  track.queries.set('[data-photo-slide]', slides);
  document = { activeElement: null, querySelectorAll: () => [gallery], createElement: tag => tag === 'dialog' ? new Dialog() : new Element(tag) };
  const context = { document, window: { matchMedia: () => ({ matches: true }) }, HTMLDialogElement: dialogSupport ? Dialog : undefined, ResizeObserver: class { observe() {} } };
  vm.runInNewContext(code, context);
  return { gallery, track, links, images, dialogs, document, previous, next, sheet: gallery.children.find(node => node.className === 'photo-contact-strip') };
}
let checks = 0;
function check(test) { test(); checks++; }
const f = fixture();
check(() => assert.equal(f.dialogs.length, 0, 'Full-size images are not created before activation'));
for (const modifiers of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
  check(() => assert.equal(f.links[0].emit('click', modifiers).defaultPrevented, false, 'Modified navigation retains native link behavior'));
}
check(() => assert.equal(f.dialogs.length, 0));
check(() => assert.equal(f.links[0].emit('click').defaultPrevented, true));
const dialog = f.dialogs[0], image = dialog.querySelector('img'), compare = dialog.querySelector('.photo-lightbox-compare');
const editLabel = dialog.querySelector('.photo-lightbox-edit-label'), forward = dialog.querySelector('[data-photo-forward]');
const back = dialog.querySelector('[data-photo-back]'), title = dialog.querySelector('h3');
check(() => assert.equal(dialog.open, true));
check(() => assert.equal(image.src, f.links[0].href));
check(() => assert.equal(image.alt, f.images[0].alt));
check(() => assert.equal(image.getAttribute('width'), '1024'));
check(() => assert.equal(compare.hidden, false));
check(() => assert.equal(compare.disabled, false));
check(() => assert.equal(compare.getAttribute('aria-controls'), image.id));
check(() => assert.equal(compare.getAttribute('aria-pressed'), 'false'));
check(() => assert.equal(editLabel.hidden, false, 'Edited photographs disclose the edited version'));
compare.emit('click');
check(() => assert.equal(image.src, 'original-0.webp'));
check(() => assert.equal(image.alt, 'Original receiver photograph'));
check(() => assert.equal(image.getAttribute('width'), '2000'));
check(() => assert.equal(image.getAttribute('height'), '1125'));
check(() => assert.equal(compare.getAttribute('aria-pressed'), 'true'));
check(() => assert.equal(compare.textContent, 'Show edited photo'));
check(() => assert.equal(editLabel.hidden, true));
f.sheet.children[0].emit('click');
check(() => assert.equal(image.src, 'original-0.webp', 'Reselecting the same photograph preserves the comparison choice'));
dialog.close(); f.links[0].emit('click');
check(() => assert.equal(image.src, 'original-0.webp', 'The current photograph keeps its choice until selection changes'));
forward.emit('click');
check(() => assert.equal(image.src, f.links[1].href, 'Changing photograph resets to the edited photo'));
check(() => assert.equal(compare.getAttribute('aria-pressed'), 'false'));
check(() => assert.equal(editLabel.hidden, false));
compare.emit('click');
check(() => assert.equal(image.src, 'original-1.webp'));
check(() => assert.equal(image.alt, 'Original photograph: Photo 2'));
check(() => assert.equal(image.getAttribute('width'), null, 'Unknown original dimensions use the image natural size'));
check(() => assert.equal(image.getAttribute('height'), null));
compare.focus(); forward.emit('click');
check(() => assert.equal(image.src, f.links[2].href));
check(() => assert.equal(compare.hidden, true));
check(() => assert.equal(compare.disabled, true));
check(() => assert.equal(compare.getAttribute('aria-pressed'), 'false'));
check(() => assert.equal(editLabel.hidden, true, 'An unpaired photograph is not labeled as an edited photo'));
check(() => assert.equal(f.document.activeElement, title, 'Hiding comparison never leaves focus on a hidden button'));
compare.emit('click');
check(() => assert.equal(image.src, f.links[2].href, 'An absent original cannot activate comparison'));
back.emit('click');
check(() => assert.equal(image.src, f.links[1].href));
compare.emit('click'); compare.emit('click');
check(() => assert.equal(image.alt, f.images[1].alt));
check(() => assert.equal(image.getAttribute('width'), '1024', 'Edited dimensions return after comparison'));
compare.emit('click');
f.track.scrollLeft = 0; f.track.emit('scrollend');
check(() => assert.equal(image.src, f.links[0].href, 'Carousel movement keeps an open dialog and comparison state synchronized'));
dialog.close();
check(() => assert.equal(image.src, ''));
check(() => assert.equal(f.document.activeElement, f.links[0]));
const fallback = fixture(false);
check(() => assert.equal(fallback.links[0].emit('click').defaultPrevented, false, 'Browsers without modal dialogs retain normal full-size links'));

const revealFixture = fixture(); revealFixture.links[0].emit('click');
const revealDialog = revealFixture.dialogs[0];
const stage = revealDialog.querySelector('.photo-lightbox-stage');
const editedImage = revealDialog.querySelector('.photo-lightbox-image'), originalImage = revealDialog.querySelector('.photo-lightbox-original');
const mode = revealDialog.querySelector('.photo-lightbox-reveal'), range = revealDialog.querySelector('.photo-reveal-range');
const solo = revealDialog.querySelector('.photo-lightbox-compare'), disclosure = revealDialog.querySelector('.photo-lightbox-edit-label');
const revealControls = revealDialog.querySelector('.photo-reveal-controls'), labels = revealDialog.querySelector('.photo-reveal-labels');
const status = revealDialog.querySelector('.photo-comparison-status');
check(() => assert.equal(originalImage.getAttribute('src'), null, 'Original overlay loads only after comparison is requested'));
mode.emit('click');
check(() => assert.equal(mode.getAttribute('aria-pressed'), 'true'));
check(() => assert.equal(stage.classes.has('is-comparing'), true));
check(() => assert.equal(originalImage.src, 'original-0.webp'));
check(() => assert.equal(originalImage.alt, 'Original receiver photograph'));
check(() => assert.equal(originalImage.getAttribute('width'), '2000'));
check(() => assert.equal(editedImage.src, revealFixture.links[0].href));
check(() => assert.equal(revealFixture.document.activeElement, range, 'Comparison opens directly on the keyboard range'));
check(() => assert.equal(range.disabled, false));
check(() => assert.equal(range.value, '50'));
const initialWrites = editedImage.srcWrites + originalImage.srcWrites;
for (const value of ['0','23','100']) { range.value = value; range.emit('input'); }
check(() => assert.equal(stage.styles.get('--photo-reveal'), '100%'));
check(() => assert.equal(range.getAttribute('aria-valuetext'), '100% original, 0% edited photo'));
check(() => assert.equal(disclosure.hidden, true));
check(() => assert.equal(solo.getAttribute('aria-pressed'), 'true'));
check(() => assert.equal(labels.children[1].hidden, true));
check(() => assert.equal(editedImage.srcWrites + originalImage.srcWrites, initialWrites, 'Slider gestures never reassign or redownload image sources'));
solo.emit('click');
check(() => assert.equal(editedImage.src, revealFixture.links[0].href, 'Show edited photo exits a fully original reveal into the edited view'));
check(() => assert.equal(revealControls.hidden, true));
check(() => assert.equal(solo.getAttribute('aria-pressed'), 'false'));
mode.emit('click'); range.value = '50'; range.emit('input');
for (const key of ['ArrowLeft','ArrowRight','Home','End']) {
  check(() => assert.equal(revealFixture.gallery.emit('keydown', { key, target: range }).defaultPrevented, false, 'Gallery navigation must not steal native range keys'));
}
const dragWrites = editedImage.srcWrites + originalImage.srcWrites;
check(() => assert.equal(stage.emit('pointerdown', { isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: 250, clientY: 100 }).defaultPrevented, true));
check(() => assert.equal(range.value, '25'));
stage.emit('pointermove', { pointerId: 1, clientX: 750, clientY: 100 });
check(() => assert.equal(range.value, '75'));
stage.emit('pointerup', { pointerId: 1, clientX: 1100, clientY: 100 });
check(() => assert.equal(range.value, '100', 'Pointer movement clamps safely at image edges'));
check(() => assert.equal(stage.classes.has('is-revealing'), false));
check(() => assert.equal(editedImage.srcWrites + originalImage.srcWrites, dragWrites));
range.value = '50'; range.emit('input');
stage.emit('pointerdown', { isPrimary: true, pointerId: 2, pointerType: 'touch', clientX: 500, clientY: 100 });
check(() => assert.equal(range.value, '50'));
const verticalMove = stage.emit('pointermove', { pointerId: 2, clientX: 503, clientY: 180 });
check(() => assert.equal(verticalMove.defaultPrevented, false, 'Vertical touch gestures remain available for dialog scrolling'));
check(() => assert.equal(range.value, '50'));
stage.emit('pointercancel', { pointerId: 2, clientX: 503, clientY: 180 });
stage.emit('pointerdown', { isPrimary: true, pointerId: 3, pointerType: 'touch', clientX: 500, clientY: 100 });
check(() => assert.equal(stage.emit('pointermove', { pointerId: 3, clientX: 800, clientY: 105 }).defaultPrevented, true));
check(() => assert.equal(range.value, '80'));
stage.emit('pointerup', { pointerId: 3, clientX: 800, clientY: 105 });
check(() => assert.equal(editedImage.srcWrites + originalImage.srcWrites, dragWrites));
originalImage.emit('error');
check(() => assert.equal(stage.classes.has('is-comparing'), false));
check(() => assert.equal(mode.disabled, true));
check(() => assert.equal(solo.disabled, false, 'A failed overlay never removes the simple original retry path'));
check(() => assert.match(status.textContent, /original couldn’t load/));
check(() => assert.equal(editedImage.src, revealFixture.links[0].href));
solo.emit('click'); editedImage.emit('load');
check(() => assert.equal(editedImage.src, 'original-0.webp'));
check(() => assert.equal(mode.disabled, false, 'A successful original retry restores comparison'));
mode.emit('click');
revealDialog.querySelector('[data-photo-forward]').emit('click');
check(() => assert.equal(mode.getAttribute('aria-pressed'), 'false', 'Changing photographs returns to the simple edited view'));
check(() => assert.equal(revealControls.hidden, true));
check(() => assert.equal(revealFixture.document.activeElement, revealDialog.querySelector('h3'), 'Photo changes do not leave focus on a hidden range'));
check(() => assert.equal(editedImage.src, revealFixture.links[1].href));
originalImage.emit('error');
check(() => assert.equal(mode.disabled, false, 'A late failure from a different photograph cannot disable the current comparison'));
mode.emit('click');
check(() => assert.equal(range.value, '50', 'Each photograph starts its own comparison at the midpoint'));
revealDialog.close();
check(() => assert.equal(editedImage.src, ''));
check(() => assert.equal(originalImage.src, ''));
console.log(`${checks} photo-comparison VM checks passed.`);
