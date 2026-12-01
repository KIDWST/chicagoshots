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
