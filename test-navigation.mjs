import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const code=fs.readFileSync(new URL('./script.js',import.meta.url),'utf8');
function node(){
 const events={},attrs=new Map(),classes=new Set();
 return {events,attrs,classes,hidden:true,addEventListener:(type,fn)=>{events[type]=fn;},setAttribute:(key,value)=>attrs.set(key,value),getAttribute:key=>attrs.get(key),classList:{add:key=>classes.add(key),remove:key=>classes.delete(key),toggle:(key,on)=>on?classes.add(key):classes.delete(key)},focus(){this.focused=true;}};
}
const header=node(),menu=node(),nav=node(),link=node(),body=node();
header.contains=target=>[header,menu,nav,link].includes(target);
nav.querySelectorAll=()=>[link];
const document={body,referrer:'',addEventListener(type,fn){this[type]=fn;},querySelector:selector=>({'[data-header]':header,'[data-menu]':menu,'[data-nav]':nav})[selector]||null};
const breakpoint={addEventListener(type,fn){this[type]=fn;}};
const motion={matches:false,addEventListener(type,fn){this[type]=fn;}};
vm.runInNewContext(code,{document,window:{scrollY:0,addEventListener(){},matchMedia:query=>query.includes('min-width')?breakpoint:motion},location:{origin:'http://localhost',search:''},URL,URLSearchParams,console});
const open=()=>menu.events.click();
const isOpen=()=>menu.getAttribute('aria-expanded')==='true';
assert.equal(menu.hidden,false);
open(); assert.equal(isOpen(),true); assert.equal(body.classes.has('menu-open'),true);
header.events.focusout({relatedTarget:link}); assert.equal(isOpen(),true,'Keyboard moves within navigation keep it open');
header.events.focusout({relatedTarget:{}}); assert.equal(isOpen(),false,'Tab leaving the header closes its overlay');
assert.equal(body.classes.has('menu-open'),false,'Leaving navigation releases scroll lock');
assert.equal(nav.classes.has('is-open'),false);
open(); header.events.focusout({relatedTarget:null}); assert.equal(isOpen(),false,'Leaving the document also dismisses the menu');
open(); document.keydown({key:'Escape'}); assert.equal(isOpen(),false); assert.equal(menu.focused,true);
open(); link.events.click(); assert.equal(isOpen(),false,'Following navigation closes it');
open(); breakpoint.change({matches:true}); assert.equal(isOpen(),false,'Desktop breakpoint closes disclosure state');
console.log('PASS mobile navigation focus exit, scroll unlock, Escape, link activation and breakpoint reset');

const localNavigation = fs.readFileSync(new URL('./local-navigation.js', import.meta.url), 'utf8');
const siteRoot = new URL('file:///C:/Studio%20Files/ChicagoShots/');
for (const route of ['index.html', 'portfolio/index.html', 'sports/index.html', 'reviews/index.html']) {
  const html = fs.readFileSync(new URL(route, import.meta.url), 'utf8');
  const location = new URL(route, siteRoot);
  const mainNav = html.match(/<nav\b[^>]*aria-label="Main navigation"[^>]*>([\s\S]*?)<\/nav>/)[1];
  const portfolio = mainNav.match(/<a\b[^>]*href="([^"]+)"[^>]*>Portfolio<\/a>/);
  assert.ok(portfolio, route + ' exposes Portfolio in its main navigation');
  assert.equal(new URL(portfolio[1], location).href, new URL('portfolio/', siteRoot).href);
  assert.doesNotMatch(mainNav, />\s*(?:Sports|Photography)\s*<\/a>/, route + ' puts work categories inside Portfolio');
  if (route === 'portfolio/index.html') {
    const categories = html.match(/<nav\b[^>]*aria-label="Portfolio categories"[^>]*>([\s\S]*?)<\/nav>/)[1];
    const links = [...categories.matchAll(/<a href="#([^"]+)">([^<]+)<\/a>/g)];
    assert.deepEqual(links.map(([, id, title]) => [id, title]), [
      ['sports', 'Sports'], ['weddings', 'Weddings'], ['professional', 'Professional'], ['family', 'Family'],
      ['brands', 'Brand films'], ['podcasts', 'Podcasts'], ['events', 'Events'],
    ]);
    for (const [, id] of links) assert.ok(html.includes('id="' + id + '"'), 'Portfolio includes the ' + id + ' category');
  }
  const script = html.match(/<script defer src="([^"]*local-navigation\.js)"/)[1];
  const links = [...html.matchAll(/<a\b[^>]*?\shref="([^"]+)"/g)].map(([, href]) => ({
    getAttribute: () => href, href,
  }));
  const initial = links.map(link => link.href);
  const document = { currentScript: { src: new URL(script, location).href }, querySelectorAll: () => links };
  vm.runInNewContext(localNavigation, { document, location: new URL('https://chicagoshots.com/'), URL });
  assert.deepEqual(links.map(link => link.href), initial, 'Hosted routes keep their original URLs');
  vm.runInNewContext(localNavigation, { document, location, URL });
  for (const [index, link] of links.entries()) {
    const href = initial[index];
    if (/^(?:https?:|mailto:|tel:|#)/i.test(href) || !href.split(/[?#]/)[0].endsWith('/')) {
      assert.equal(link.href, href);
      continue;
    }
    const expected = new URL(href === '/' ? './' : href, href === '/' ? siteRoot : location);
    expected.pathname += 'index.html';
    assert.equal(link.href, expected.href, route + ' resolves ' + href);
    assert.ok(fs.existsSync(new URL(expected.pathname.slice(siteRoot.pathname.length), import.meta.url)));
  }
}
console.log('PASS Portfolio category navigation and local links from home, Sports and feedback');
