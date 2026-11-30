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
      this.classes = new Set(); this.classList = { add: name => this.classes.add(name) };
    }
    append(...nodes) { for (const node of nodes) { node.parentElement = this; this.children.push(node); } }
    after(node) { this.parentElement.append(node); }
    querySelector(selector) { return this.queries.get(selector)?.[0] ?? null; }
    querySelectorAll(selector) { return this.queries.get(selector) ?? []; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); if (name === 'src') this.src = ''; }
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
    getBoundingClientRect() { return { left: 0, top: 0, right: 1000, bottom: 800 }; }
  }
  function child(parent, selector, tag = 'div') {
    const node = new Element(tag); parent.append(node); parent.queries.set(selector, [node]); return node;
  }
  class Dialog extends Element {
    constructor() { super('dialog'); this.open = false; dialogs.push(this); }
    set innerHTML(markup) {
      this.markup = markup;
      child(this, 'h3', 'h3'); child(this, 'img', 'img'); child(this, '[aria-live]', 'span');
      for (const selector of ['.photo-lightbox-close', '[data-photo-back]', '[data-photo-forward]', '.photo-lightbox-compare']) child(this, selector, 'button');
      child(this, '.photo-lightbox-composite', 'p');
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
    const link = child(slide, 'a', 'a'); link.href = `https://chicagoshots.com/creative-${index}.webp`;
    const image = child(slide, 'img', 'img'); image.src = `thumb-${index}.webp`; image.alt = `Creative photograph ${index}`;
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
const composite = dialog.querySelector('.photo-lightbox-composite'), forward = dialog.querySelector('[data-photo-forward]');
const back = dialog.querySelector('[data-photo-back]'), title = dialog.querySelector('h3');
check(() => assert.equal(dialog.open, true));
check(() => assert.equal(image.src, f.links[0].href));
check(() => assert.equal(image.alt, f.images[0].alt));
check(() => assert.equal(image.getAttribute('width'), '1024'));
check(() => assert.equal(compare.hidden, false));
check(() => assert.equal(compare.disabled, false));
check(() => assert.equal(compare.getAttribute('aria-controls'), image.id));
check(() => assert.equal(compare.getAttribute('aria-pressed'), 'false'));
check(() => assert.equal(composite.hidden, false, 'Edited photographs disclose creative composition'));
compare.emit('click');
check(() => assert.equal(image.src, 'original-0.webp'));
check(() => assert.equal(image.alt, 'Original receiver photograph'));
check(() => assert.equal(image.getAttribute('width'), '2000'));
check(() => assert.equal(image.getAttribute('height'), '1125'));
check(() => assert.equal(compare.getAttribute('aria-pressed'), 'true'));
check(() => assert.equal(compare.textContent, 'Show creative edit'));
check(() => assert.equal(composite.hidden, true));
f.sheet.children[0].emit('click');
check(() => assert.equal(image.src, 'original-0.webp', 'Reselecting the same photograph preserves the comparison choice'));
dialog.close(); f.links[0].emit('click');
check(() => assert.equal(image.src, 'original-0.webp', 'The current photograph keeps its choice until selection changes'));
forward.emit('click');
check(() => assert.equal(image.src, f.links[1].href, 'Changing photograph resets to the creative edit'));
check(() => assert.equal(compare.getAttribute('aria-pressed'), 'false'));
check(() => assert.equal(composite.hidden, false));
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
check(() => assert.equal(composite.hidden, true, 'An unpaired photograph is not labeled as a composite'));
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
console.log(`${checks} photo-comparison VM checks passed.`);
