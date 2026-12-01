import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code = fs.readFileSync(new URL('./magic-interactions.js', import.meta.url), 'utf8');
let now = 1000, rafId = 0;
const rafs = new Map(), animations = [], created = [];
class E {
  constructor(tag='div', attrs={}) {
    this.tagName=tag.toUpperCase(); this.attrs=new Set(); this.children=[]; this.dataset={}; this.events=new Map(); this.styles=new Map();
    this.hidden=false; this.bounds={left:100,right:400,top:100,bottom:400,width:300,height:300};
    this.classes=new Set(); this.classList={add:n=>this.classes.add(n),contains:n=>this.classes.has(n)};
    this.style={setProperty:(n,v)=>this.styles.set(n,v)};
    for(const [key,value] of Object.entries(attrs)) { if(key==='class') value.split(' ').forEach(x=>this.classes.add(x)); else this.attrs.add(key); }
  }
  append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
  setAttribute(name){this.attrs.add(name);}
  matches(selector){return selector.split(',').some(s=>{s=s.trim();if(s===':focus-visible')return Boolean(this.keyboardFocus);if(s==='[hidden]')return this.hidden;if(s.startsWith('['))return this.attrs.has(s.slice(1,-1));if(s.startsWith('.'))return this.classes.has(s.slice(1));return this.tagName.toLowerCase()===s;});}
  closest(selector){for(let node=this;node;node=node.parent)if(node.matches(selector))return node;return null;}
  querySelector(selector){for(const child of this.children){if(child.matches(selector)||selector==='figure a'&&child.tagName==='A')return child;const nested=child.querySelector(selector);if(nested)return nested;}return null;}
  contains(other){for(let node=other;node;node=node.parent)if(node===this)return true;return false;}
  addEventListener(name,fn){if(!this.events.has(name))this.events.set(name,[]);this.events.get(name).push(fn);}
  fire(name,detail={}){const event={target:this,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...detail};for(const fn of this.events.get(name)||[])fn(event);return event;}
  getBoundingClientRect(){return this.bounds;}
  animate(frames,options){const target=this;const listeners=new Map();const animation={target,frames,options,cancelled:false,addEventListener(n,f){listeners.set(n,f);},cancel(){this.cancelled=true;listeners.get('cancel')?.();}};animations.push(animation);return animation;}
}
const body=new E('body'), root=new E('html'); root.dataset.pageMotion='on';
const library=new E('section',{class:'work-library'});body.append(library);
const wall=new E('div',{'data-project-wall':''}); library.append(wall);
function project(hidden=false){const card=new E('article',{'data-work-card':''});card.hidden=hidden;const host=new E('a',{class:'project-link'});wall.append(card);card.append(host);return{card,host};}
const first=project(), second=project(true);
const gallery=new E('div',{'data-photo-carousel':''});gallery.dataset.photoView='filmstrip';body.append(gallery);
const photo=new E('li',{'data-photo-slide':''}), photoLink=new E('a');gallery.append(photo);photo.append(photoLink);
const cta=new E('a',{class:'button-hot'});body.append(cta);
const dialog=new E('dialog');dialog.open=false;body.append(dialog);
const reduced=new E(), fine=new E();reduced.matches=false;fine.matches=true;
const document=new E('document');document.body=body;document.documentElement=root;document.hidden=false;
document.createElement=tag=>{const el=new E(tag);created.push(el);return el;};
document.querySelectorAll=selector=>{
 if(selector==='[data-work-card]')return[first.card,second.card];
 if(selector==='[data-photo-slide]')return[photo];
 if(selector==='dialog')return[dialog];
 if(selector==='[data-project-wall], [data-reel-carousel], [data-photo-carousel]')return[wall,gallery];
 if(selector.startsWith('.nav .button-hot'))return[cta];
 return[];
};
class MO {constructor(fn){this.fn=fn;this.observed=[];MO.instance=this;}observe(el,opts){this.observed.push([el,opts]);}fire(changes){this.fn(changes);}}
class IO {constructor(fn){this.fn=fn;IO.instance=this;}observe(){}fire(el,on){this.fn([{target:el,isIntersecting:on}]);}}
const context={document,window:{innerWidth:1200,innerHeight:800,IntersectionObserver:IO,addEventListener(){}},matchMedia:q=>q.includes('reduced')?reduced:fine,MutationObserver:MO,IntersectionObserver:IO,
 requestAnimationFrame:fn=>{rafs.set(++rafId,fn);return rafId;},cancelAnimationFrame:id=>rafs.delete(id),performance:{now:()=>now}};
function flush(){for(const [id,fn]of[...rafs]){rafs.delete(id);fn();}}
vm.runInNewContext(code,context);flush();
let checks=0;const check=fn=>{fn();checks++;};
check(()=>assert.equal(animations.filter(a=>a.target===first.card).length,1));
check(()=>assert.equal(animations.filter(a=>a.target===second.card).length,0));
check(()=>assert.equal(animations.filter(a=>a.target===photo).length,0,'Filmstrip thumbnails do not acquire grid reveals'));
check(()=>assert.equal(created.every(el=>el.tagName==='SPAN'),true,'Effects never create images, videos or network resources'));
check(()=>assert.equal(animations.every(a=>a.frames.every(f=>!('transform'in f))),true));
first.host.fire('pointerenter',{pointerType:'mouse',clientX:250,clientY:200});flush();
const firstLight=first.host.children[0];
check(()=>assert.equal(firstLight.styles.get('--magic-presence'),'1'));
check(()=>assert.equal(firstLight.styles.get('--magic-x'),'50%'));
root.dataset.pageMotion='off';document.fire('chicagoshots:motion-change',{detail:{enabled:false}});
check(()=>assert.equal(animations.every(a=>a.cancelled),true,'Turning motion off cancels every owned animation'));
check(()=>assert.equal(firstLight.styles.get('--magic-presence'),'0'));
check(()=>assert.equal(rafs.size,0));
check(()=>assert.equal(first.card.hidden,false,'Cancellation never hides content'));
const offCount=animations.length;first.host.fire('pointerenter',{pointerType:'mouse',clientX:200,clientY:200});flush();
check(()=>assert.equal(animations.length,offCount));
root.dataset.pageMotion='on';document.fire('chicagoshots:motion-change');
now=1500;second.card.hidden=false;MO.instance.fire([{type:'attributes',attributeName:'data-count',target:wall}]);flush();
const fades=animations.filter(a=>a.target===first.card||a.target===second.card).slice(-2);
check(()=>assert.equal(fades.length,2));
check(()=>assert.equal(fades[1].options.delay>fades[0].options.delay,true,'Filtered visible cards reveal in a bounded stagger'));
gallery.dataset.photoView='grid';MO.instance.fire([{type:'attributes',attributeName:'data-photo-view',target:gallery}]);flush();
check(()=>assert.equal(animations.some(a=>a.target===photo),true));
dialog.open=true;MO.instance.fire([{type:'attributes',attributeName:'open',target:dialog}]);
check(()=>assert.equal(animations.every(a=>a.cancelled),true,'Opening any modal stops background effects'));
const modalCount=animations.length;cta.fire('keydown',{key:'Enter'});
check(()=>assert.equal(animations.length,modalCount));
dialog.open=false;MO.instance.fire([{type:'attributes',attributeName:'open',target:dialog}]);
first.host.keyboardFocus=true;first.host.fire('focusin');
check(()=>assert.equal(firstLight.styles.get('--magic-presence'),'1','Keyboard focus receives the same light cue'));
check(()=>assert.equal(first.host.fire('keydown',{key:'Enter'}).defaultPrevented,false,'Native activation is never intercepted'));
first.card.bounds={...first.card.bounds,top:1000,bottom:1300};IO.instance.fire(first.card,false);
check(()=>assert.equal(firstLight.styles.get('--magic-presence'),'0'));
document.hidden=true;document.fire('visibilitychange');
check(()=>assert.equal(animations.every(a=>a.cancelled),true));
document.hidden=false;document.fire('visibilitychange');
reduced.matches=true;reduced.fire('change');
const reducedCount=animations.length;cta.fire('keydown',{key:'Enter'});flush();
check(()=>assert.equal(animations.length,reducedCount));
check(()=>assert.equal(MO.instance.observed.every(([,opts])=>!opts.subtree),true,'Observers never watch broad subtrees or their own span mutations'));
reduced.matches=false;reduced.fire('change');now=2300;
first.card.bounds={left:100,right:400,top:100,bottom:400,width:300,height:300};
second.card.hidden=true;
document.fire('chicagoshots:collection-before',{target:library});
first.card.bounds={left:430,right:730,top:180,bottom:480,width:300,height:300};
second.card.hidden=false;
document.fire('chicagoshots:collection-change',{target:library});flush();
let flip=animations.filter(a=>a.target===first.card&&a.frames[0].transform).at(-1);
check(()=>assert.equal(flip.frames[0].transform,'translate3d(-330px, -80px, 0)'));
check(()=>assert.equal(flip.frames[1].transform,'translate3d(0, 0, 0)'));
check(()=>assert.equal(flip.frames.some(f=>String(f.transform).includes('scale')),false,'Only whole-card translation is used'));
check(()=>assert.equal(animations.some(a=>a.target===second.card&&a.frames[0].opacity===.58&&!a.cancelled),true,'New visible results retain the short reveal'));
const beforeObserver=animations.length;
MO.instance.fire([{type:'attributes',attributeName:'data-count',target:wall}]);flush();
check(()=>assert.equal(animations.length,beforeObserver,'Observer fallback does not duplicate explicit collection transitions'));
first.card.bounds={left:350,right:650,top:150,bottom:450,width:300,height:300};
document.fire('chicagoshots:collection-before',{target:library});
check(()=>assert.equal(flip.cancelled,true,'Rapid searches cancel the preceding glide'));
first.card.bounds={left:100,right:400,top:100,bottom:400,width:300,height:300};
document.fire('chicagoshots:collection-change',{target:library});
flip=animations.filter(a=>a.target===first.card&&a.frames[0].transform).at(-1);
check(()=>assert.equal(flip.frames[0].transform,'translate3d(250px, 50px, 0)','Interrupted movement continues from the visual position measured before cancellation'));
root.dataset.pageMotion='off';document.fire('chicagoshots:motion-change',{detail:{enabled:false}});
check(()=>assert.equal(flip.cancelled,true));
check(()=>assert.equal(first.card.hidden,false));
root.dataset.pageMotion='on';document.fire('chicagoshots:motion-change');
const lateDialog=new E('dialog');lateDialog.open=true;gallery.append(lateDialog);
MO.instance.fire([{type:'childList',target:gallery,addedNodes:[lateDialog]}]);
const lateCount=animations.length;cta.fire('keydown',{key:'Enter'});
check(()=>assert.equal(animations.length,lateCount,'A lazily created photo viewer also blocks background magic'));
check(()=>assert.equal(MO.instance.observed.some(([el])=>el===lateDialog),true));
console.log(`${checks} magic-interaction lifecycle checks passed.`);

