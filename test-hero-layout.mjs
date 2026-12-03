import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';

// Source/constraint regression, not browser rendering or a pixel-layout claim.
// The final component stylesheet is inspected with its media-query contexts.
const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('./hero-stage.css', import.meta.url), 'utf8');
let checks = 0;
function equal(actual, expected, message) { assert.equal(actual, expected, message); checks++; }
function check(value, message) { assert.ok(value, message); checks++; }
const normalize = value => value.replace(/\s+/g, ' ').trim();
const compact = value => value.replace(/\s+/g, '');

const document = { tag: '#document', attrs: {}, children: [] }, nodes = [], stack = [document];
const voids = new Set(['meta', 'link', 'img', 'br', 'input', 'source', 'hr', 'wbr', 'track', 'area', 'base', 'col', 'embed', 'param']);
for (const [token] of html.matchAll(/<!--[\s\S]*?-->|<![^>]*>|<\/?[a-z][^>]*>/gi)) {
  if (token.startsWith('<!')) continue;
  const tag = token.match(/^<\/?([\w-]+)/)[1].toLowerCase();
  if (token.startsWith('</')) { while (stack.length > 1) { if (stack.pop().tag === tag) break; } continue; }
  const attrs = {}, source = token.replace(/^<[\w-]+/, '').replace(/\/?>$/, '');
  for (const [, name, quoted, single, bare] of source.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[name] = (quoted ?? single ?? bare ?? '').replace(/&amp;/g, '&');
  const node = { tag, attrs, parent: stack.at(-1), children: [] }; node.parent.children.push(node); nodes.push(node);
  if (!voids.has(tag) && !token.endsWith('/>')) stack.push(node);
}
const hasClass = (node, name) => (node.attrs.class || '').split(/\s+/).includes(name);
const visual = nodes.find(node => hasClass(node, 'story-visual'));
const inner = nodes.find(node => hasClass(node, 'hero-inner'));
const screen = nodes.find(node => hasClass(node, 'showcase-backdrop'));
const copy = nodes.find(node => hasClass(node, 'hero-copy'));
const navigator = nodes.find(node => hasClass(node, 'showcase-work'));
const topline = nodes.find(node => hasClass(node, 'hero-topline'));
check(visual && inner && screen && copy && navigator && topline, 'The media has a dedicated flow wrapper alongside copy and navigation');
equal(visual.parent, inner); equal(screen.parent, visual); equal(copy.parent, inner); equal(navigator.parent, inner); equal(topline.parent, inner);
equal(inner.children.filter(node => hasClass(node, 'story-visual')).length, 1, 'There is one existing media wrapper, without duplicate presentations');
const posters = nodes.filter(node => 'data-stage-image' in node.attrs), previews = nodes.filter(node => 'data-stage-preview' in node.attrs);
equal(posters.length, 6); equal(previews.length, 1); check([...posters, ...previews].every(node => node.parent === screen), 'All six original posters and the single preview stay together');
const styleLinks = nodes.filter(node => node.tag === 'link' && node.attrs.rel === 'stylesheet');
check(styleLinks.at(-1).attrs.href.startsWith('hero-stage.css?'), 'The framing constraint stylesheet remains the last component stylesheet');

function splitTopLevel(text, delimiter) {
  const result = []; let start = 0, depth = 0, quote = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i]; if (quote) { if (c === quote && text[i - 1] !== '\\') quote = ''; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++; else if (c === ')') depth--;
    else if (c === delimiter && depth === 0) { result.push(text.slice(start, i)); start = i + 1; }
  }
  result.push(text.slice(start)); return result;
}
const rules = [];
function parseRules(text, media = []) {
  let cursor = 0;
  while (cursor < text.length) {
    const open = text.indexOf('{', cursor); if (open < 0) break;
    const header = text.slice(cursor, open).trim(); let depth = 1, quote = '', close = open + 1;
    for (; close < text.length && depth; close++) {
      const c = text[close]; if (quote) { if (c === quote && text[close - 1] !== '\\') quote = ''; continue; }
      if (c === '"' || c === "'") quote = c; else if (c === '{') depth++; else if (c === '}') depth--;
    }
    const body = text.slice(open + 1, close - 1); cursor = close;
    if (header.startsWith('@media')) { parseRules(body, [...media, header.slice(6).trim()]); continue; }
    if (header.startsWith('@')) continue;
    const declarations = {};
    for (const item of splitTopLevel(body, ';')) { const colon = item.indexOf(':'); if (colon >= 0) declarations[item.slice(0, colon).trim()] = normalize(item.slice(colon + 1)); }
    rules.push({ selectors: splitTopLevel(header, ',').map(normalize), media, declarations });
  }
}
parseRules(css.replace(/\/\*[\s\S]*?\*\//g, ''));
function active(media, viewport) {
  return media.every(condition => {
    if (condition.includes('prefers-reduced-motion')) return false;
    return [...condition.matchAll(/\((min|max)-(width|height)\s*:\s*([\d.]+)px\)/g)].every(([, mode, axis, amount]) => mode === 'min' ? viewport[axis] >= Number(amount) : viewport[axis] <= Number(amount));
  });
}
function declarations(selectors, viewport) {
  const values = {};
  for (const rule of rules) if (active(rule.media, viewport) && rule.selectors.some(selector => selectors.includes(selector))) Object.assign(values, rule.declarations);
  return values;
}
const profiles = [{ width: 1440, height: 900 }, { width: 1440, height: 768 }, { width: 1100, height: 800 }, { width: 820, height: 1180 }, { width: 390, height: 844 }];
const photo = posters.find(node => node.attrs['data-stage-image'] === 'sports');
const photoSource = photo.attrs['data-stage-srcset'].split(',').at(-1).trim().split(/\s+/)[0];
equal(photoSource, 'assets/sports-photos/contested-catch-context-v3.webp', 'The approved natural photo is retained');
const image = fs.readFileSync(new URL(photoSource, import.meta.url));
equal(crypto.createHash('sha256').update(image).digest('hex').toUpperCase(), 'BEB3892474C49816BBADF5933CBE137715AF5E3FF7BA6E04C2B5633DB6A9BB40', 'Layout changes do not reprocess the approved photo');
function webpDimensions(bytes) {
  equal(bytes.toString('ascii', 0, 4), 'RIFF'); equal(bytes.toString('ascii', 8, 12), 'WEBP');
  for (let offset = 12; offset + 8 < bytes.length;) {
    const type = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4), data = offset + 8;
    if (type === 'VP8X') return [bytes.readUIntLE(data + 4, 3) + 1, bytes.readUIntLE(data + 7, 3) + 1];
    if (type === 'VP8 ') return [bytes.readUInt16LE(data + 6) & 0x3fff, bytes.readUInt16LE(data + 8) & 0x3fff];
    if (type === 'VP8L') { const bits = bytes.readUInt32LE(data + 1); return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]; }
    offset = data + size + size % 2;
  }
  throw new Error('No WebP image dimensions found');
}
const [photoWidth, photoHeight] = webpDimensions(image);
equal(photoWidth, 1638); equal(photoHeight, 2048); equal(Number(photo.attrs.width), photoWidth); equal(Number(photo.attrs.height), photoHeight);
for (const viewport of profiles) for (const project of ['sports', 'wedding', 'training']) {
  const select = (...selectors) => declarations(selectors, viewport);
  const stageVars = select('.home .showcase', ...(project === 'sports' ? ['.home .showcase[data-current-project="sports"]'] : []));
  const aspect = Number(stageVars['--scene-aspect']);
  check(Math.abs(aspect - (project === 'sports' ? photoWidth / photoHeight : 16 / 9)) < 1e-9, `${project} retains its native declared aspect at ${viewport.width}px`);
  const grid = select('.home .hero-scroll-track .hero-inner', ...(project === 'wedding' ? ['.home .hero-scroll-track [data-current-project="wedding"] .hero-inner'] : []));
  const areas = [...(grid['grid-template-areas'] || '').matchAll(/"([^"]+)"/g)].map(match => match[1].split(/\s+/));
  equal(areas.map(row => row.join(' ')).join('|'), viewport.width > 1100 ? 'topline topline|copy visual|navigator navigator' : 'topline|visual|copy|navigator', 'Media, copy and footer have separate flow areas');
  const visualRows = areas.flatMap((row, i) => row.includes('visual') ? [i] : []), footerRows = areas.flatMap((row, i) => row.includes('navigator') ? [i] : []);
  check(Math.min(...footerRows) > Math.max(...visualRows), 'The navigator cannot share or precede the picture row');
  equal(grid.height, 'auto', 'Natural copy and footer height can enlarge the grid');
  const frame = select('.home .hero-scroll-track .story-visual'); equal(frame['grid-area'], 'visual'); equal(frame.position, 'relative'); equal(frame['aspect-ratio'], 'var(--scene-aspect)');
  equal(compact(frame.width), 'min(100%,calc(var(--visual-max-height)*var(--scene-aspect)))', 'Frame width is bounded by both its cell and native-format height');
  const screenStyle = select('.home .hero-scroll-track .showcase-backdrop'); equal(screenStyle.position, 'absolute'); equal(screenStyle.inset, '0'); equal(screenStyle.width, '100%'); equal(screenStyle.height, '100%');
  check(!['top', 'right', 'bottom', 'left'].some(side => side in screenStyle), 'The backdrop has no viewport/footer-reserve offsets');
  equal(select('.home .showcase-work')['grid-area'], 'navigator');
  equal(select('.home .hero-scroll-track .hero-copy')['grid-area'], 'copy'); equal(select('.home .hero-scroll-track .hero-topline')['grid-area'], 'topline');
}
const desktop = profiles[0];
const flag = posters.find(node => node.attrs['data-stage-image'] === 'flag');
const flagVars = declarations(['.home .showcase', '.home .showcase[data-current-project="flag"]'], desktop);
check(Math.abs(Number(flagVars['--scene-aspect']) - Number(flag.attrs.width) / Number(flag.attrs.height)) < 1e-9, 'The flag-film frame matches its native 4:3 poster format');
equal(declarations(['.home .showcase[data-current-project="sports"] .story-screen-depth'], desktop).display, 'none', 'The portrait does not keep a wide decorative backing');
equal(declarations(['.home .showcase[data-current-project="sports"] .showcase-backdrop'], desktop).background, 'transparent');
equal(declarations(['.home .hero-scroll-track .scene-title > em'], desktop)['font-family'], 'var(--display)', 'Headline emphasis keeps the studio sans family');
equal(declarations(['.home .hero-scroll-track .scene-title > em'], desktop)['font-style'], 'normal');
const weddingStyle = declarations(['.home .hero-scroll-track .showcase-backdrop :is([data-stage-image="wedding"],[data-stage-project="wedding"])'], desktop);
equal(weddingStyle['object-fit'], 'contain'); equal(weddingStyle['object-position'], '50% 0%'); equal(weddingStyle.transform, 'none', 'The complete wedding frame remains uncropped and unscaled');
check(!css.includes('--screen-bottom'), 'No guessed footer reserve remains');

console.log(`${checks} hero layout source/constraint checks passed; no browser rendering or pixel-layout claim.`);
