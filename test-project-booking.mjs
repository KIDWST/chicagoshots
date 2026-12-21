import assert from 'node:assert/strict';
import fs from 'node:fs';
const source = fs.readFileSync(new URL('./project-booking.js', import.meta.url), 'utf8');
const { parseProjectBookingForm, projectBookingAnswerValid, projectBookingSignature, parseProjectBookingReceipt, projectBookingAttribution } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
let checks = 0;
function check(test, label) { assert.ok(test, label); checks++; }
function rejects(run, label) { assert.throws(run, label); checks++; }
const field = (id, type = 'text', options = []) => ({ id, type, label: id, help: '', placeholder: '', required: false, visible: true, options });
const form = { formId: 'f'.repeat(43), version: 1, digest: 'd'.repeat(64), enabled: true, title: 'Your project', intro: 'Tell us what you need.', submitLabel: 'Send project request', successMessage: 'Project request saved; dates are not confirmed.', fields: [field('name'), { ...field('email', 'email'), role: 'email', required: true }] };
const parsed = parseProjectBookingForm({ ok: true, form });
check(Object.isFrozen(parsed) && Object.isFrozen(parsed.fields[0]), 'immutable safe schema');
check(!parseProjectBookingForm({ ok: true, form: { ...form, enabled: false } }).enabled, 'paused remains paused');
for (const change of [{ formId: 'invalid' }, { version: 0 }, { digest: 'bad' }, { enabled: 'true' }, { title: '' }, { title: 'x'.repeat(161) }, { intro: 'x'.repeat(4001) }, { submitLabel: 'x'.repeat(81) }, { successMessage: '' }, { fields: [field('name'),field('name')] }, { fields: [field('__proto__')] }, { fields: [field('constructor')] }, { fields: [field('prototype')] }, { fields: [field('x','script')] }, { fields: [{...field('x'),required:true,visible:false}] }, { fields: [field('x','select')] }, { fields: [field('x','select',['one','one'])] }, { fields: [field('x','text',['one'])] }]) rejects(() => parseProjectBookingForm({ ok: true, form: { ...form, ...change } }), 'malformed schema fails closed');
check(parseProjectBookingForm({ ok: true, form: { ...form, title: '<script>text only</script>' } }).title.includes('<script>'), 'owner copy remains plain text, never interpreted');
for (const type of ['text','textarea','email','phone','url','number','date','time','select','multiselect','checkbox']) {
  const f = field('answer', type, ['select','multiselect'].includes(type) ? ['One','Two'] : []);
  const valid = { text:'A project',textarea:'Line one\nLine two',email:'fixture@example.invalid',phone:'+1 555 0100',url:'https://example.invalid/reference',number:0,date:'2026-12-07',time:'09:30',select:'Two',multiselect:['One','Two'],checkbox:false }[type];
  check(projectBookingAnswerValid(f, valid), `${type} valid typed value`);
  check(projectBookingAnswerValid(f, undefined), `${type} optional can be omitted`);
  check(!projectBookingAnswerValid({...f,required:true},undefined), `${type} required cannot be omitted`);
}
for (const [type,value] of [['text','\n'],['text','line\nbreak'],['textarea','x'.repeat(6001)],['email','not an email'],['phone','x'.repeat(81)],['url','javascript:alert(1)'],['url','https://user:password@example.invalid'],['number',Infinity],['number','4'],['date','2026-02-30'],['time','24:00'],['select','Unknown'],['multiselect',['One','One']],['multiselect',['Unknown']],['checkbox','yes']]) check(!projectBookingAnswerValid(field('answer',type,['select','multiselect'].includes(type)?['One','Two']:[]),value), `${type} invalid value refused`);
check(!projectBookingAnswerValid({...field('agree','checkbox'),required:true},false),'required checkbox means checked');
for (const type of ['number','checkbox','multiselect']) check(!projectBookingAnswerValid(field('optional',type,type==='multiselect'?['One']:[]),''),`${type} wrong-type blank rejected`);
for (const type of ['text','number','checkbox']) check(!projectBookingAnswerValid(field('optional',type),[]),`${type} wrong-type empty list rejected`);
check(!projectBookingAnswerValid({...field('brief','textarea'),required:true},'  \n '),'required whitespace rejected');
check(projectBookingSignature(parsed,{b:2,a:1})===projectBookingSignature(parsed,{a:1,b:2}),'answer ordering canonical');
check(projectBookingSignature(parsed,{a:1})!==projectBookingSignature(parsed,{a:2}),'meaningful answer edits change identity');
check(projectBookingSignature(parsed,{a:1})!==projectBookingSignature({...parsed,version:2},{a:1}),'published revision bound');
const receipt = { ok:true,received:true,submission:{id:'s'.repeat(43),status:'requested',createdAt:'2026-12-07T10:00:00.000Z',formVersion:1},message:form.successMessage,replayed:false };
check(parseProjectBookingReceipt(receipt,1).status==='requested','saved project is not confirmed');
for(const change of [{ok:false},{received:false},{submission:{...receipt.submission,status:'confirmed'}},{submission:{...receipt.submission,id:'bad'}},{submission:{...receipt.submission,formVersion:2}},{submission:{...receipt.submission,createdAt:'not a date'}},{message:''},{replayed:'false'}])rejects(()=>parseProjectBookingReceipt({...receipt,...change},1),'invalid receipt refused');
assert.deepEqual(projectBookingAttribution({attributionFields:()=>({campaign_tag:'pf_campaign_123',utm_source:'instagram',utm_medium:'social',utm_campaign:'film',utm_content:'gq-media-reel-1',landing_url:'https://chicagoshots.com/',referrer_url:'https://instagram.com',private_answer:'never'})}),{campaignTag:'pf_campaign_123',utmSource:'instagram',utmMedium:'social',utmCampaign:'film',utmContent:'gq-media-reel-1',landingUrl:'https://chicagoshots.com/',referrerUrl:'https://instagram.com'});checks++;
assert.deepEqual(projectBookingAttribution(null),{});checks++;
check(!/localStorage|indexedDB|document\.cookie|sendBeacon/.test(source),'no durable form storage or direct analytics transmission');
const storageWrites = source.match(/^[^\n]*\bsessionStorage\.setItem\([^\n]*$/gmu) || [];
check(storageWrites.length === 1 && storageWrites[0].includes(
  'sessionStorage.setItem(RECEIPT_KEY, JSON.stringify({ idempotencyKey, savedAt: Date.now() }))'
), 'only the receipt handle and timestamp may be kept in session storage');
const home = fs.readFileSync(new URL('./index.html',import.meta.url),'utf8');
check((home.match(/<form\b/g)||[]).length===1,'one in-page form');
check(home.includes('data-project-booking')&&home.includes('data-inquiry'),'retained form and attribution integration');
for(const page of ['index.html','sports/index.html','portfolio/index.html']){const html=fs.readFileSync(new URL(`./${page}`,import.meta.url),'utf8');check(!/quick-booking\.(?:js|css)|Book a quick call|consultation/i.test(html),`${page} call UI retired`);}
check(fs.readFileSync(new URL('./script.js',import.meta.url),'utf8').includes('if (form.hasAttribute?.("data-project-booking")) return;'),'legacy submit cannot double-send or bypass schema');
console.log(JSON.stringify({ok:true,suite:'project-booking',checks,realRequests:0}));
