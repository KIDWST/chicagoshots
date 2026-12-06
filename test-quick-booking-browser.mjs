import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Fresh headless profile, owned loopback files and fully synthetic fetch only.
// No real calendar, inquiry, booking, browser session, or provider is accessed.
const root = path.resolve(fileURLToPath(new URL('./', import.meta.url)));
const runDir = path.resolve(process.env.CHICAGOSHOTS_BOOKING_ARTIFACTS || path.join(root, '..', 'quick-booking-qa', new Date().toISOString().replace(/[:.]/g, '-')));
mkdirSync(runDir, { recursive: true });
const chromePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(existsSync);
assert.ok(chromePath, 'owned headless Chrome required');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let origin, browser, cdp, checks = 0;
const blocked = [], networkApi = [], interceptionErrors = [], screenshots = [];
function check(test, label) { assert.ok(test, label); checks++; }
const bootstrap = `
window.quickQA={mode:'disabled',booking:'confirmed',calls:[],ready:false};
window.quickQA.fetcher=async(url,options={})=>{
 const q=window.quickQA, u=new URL(url), isPost=options.method==='POST';
 if(u.origin!=='https://app.phantomforce.online'||!u.pathname.startsWith('/api/public/chicagoshots/quick-booking'))throw Error('Unexpected fixture request');
 q.calls.push({url,method:options.method||'GET',body:options.body?JSON.parse(options.body):null});
 const config={ok:true,enabled:!['disabled','request'].includes(q.mode),timezone:'America/Chicago',durationMinutes:15,minNoticeHours:24,horizonDays:30,firstDate:'2026-12-07',lastDate:'2027-01-05',...(q.mode==='request'?{requestEnabled:true,requestDurationMinutes:15,requestMinNoticeHours:1,requestHorizonDays:60}:{})};
 if(q.mode==='hold'&&!isPost)return new Promise((resolve,reject)=>{q.release=()=>resolve(new Response(JSON.stringify(config)));options.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})});
 if(q.mode==='error'&&!isPost)return new Response('<html>Unavailable</html>',{status:503});
 if(isPost){
  if(q.booking==='timeout')throw Error('Synthetic lost response');
  if(q.booking==='conflict')return new Response(JSON.stringify({ok:false,code:'BOOKING_CONFLICT',error:'This schedule changed. Refresh and try again.'}),{status:409});
  if(q.booking==='taken')return new Response(JSON.stringify({ok:false,code:'BOOKING_SLOT_TAKEN',error:'That time is no longer available. Choose another time.'}),{status:409});
  if(q.booking==='input')return new Response(JSON.stringify({ok:false,code:'BOOKING_INPUT',error:'Check the booking fields.'}),{status:400});
  const requested=u.pathname.endsWith('/requests'),body=JSON.parse(options.body),start=requested?body.start:'2026-12-07T16:00:00.000Z';
  const b={id:'b'.repeat(43),status:requested?'requested':q.booking,start,end:requested?new Date(Date.parse(start)+900000).toISOString():'2026-12-07T16:15:00.000Z',timezone:config.timezone};
  return new Response(JSON.stringify({ok:true,booking:b}),{status:q.booking==='confirmed'?201:202});
 }
 if(u.pathname.endsWith('/slots')){
  const from=u.searchParams.get('from'),to=u.searchParams.get('to');
  const date=from==='2026-12-07'?'2026-12-07':from;
  return new Response(JSON.stringify({ok:true,timezone:config.timezone,durationMinutes:15,from,to,observedAt:'2026-12-06T15:00:00.000Z',truncated:false,limit:200,slots:q.mode==='empty'?[]:[{slotId:'s'.repeat(43),start:date+'T16:00:00.000Z',end:date+'T16:15:00.000Z'},{slotId:'t'.repeat(43),start:date+'T17:00:00.000Z',end:date+'T17:15:00.000Z'}]}));
 }
 return new Response(JSON.stringify(config));
};
`;
const server = createServer((request, response) => {
  const url = new URL(request.url, origin), pathname = url.pathname === '/' ? '/index.html' : url.pathname;
  const target = path.resolve(root, `.${decodeURIComponent(pathname)}`);
  if (!target.startsWith(root + path.sep) || !['.html', '.js', '.css', '.jpg', '.webp', '.png', '.svg', '.woff2'].includes(path.extname(target))) return void response.writeHead(404).end();
  try {
    if (!statSync(target).isFile()) throw Error('not_file');
    let data = readFileSync(target);
    if (pathname === '/index.html') {
      let html = data.toString('utf8').replace('<head>', `<head><script>${bootstrap}</script>`);
      html = html.replace(/<script type="module" src="quick-booking\.js[^\"]*"><\/script>/, `<script type="module">import {mountQuickBooking,quickBookingController} from './quick-booking.js';quickBookingController.destroy();window.quickQA.controller=mountQuickBooking({windowObject:{location:{origin:'https://chicagoshots.com'}},fetcher:window.quickQA.fetcher});window.quickQA.ready=true;</script>`);
      data = Buffer.from(html);
    }
    const types = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript;charset=utf-8', '.css': 'text/css;charset=utf-8', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
    response.writeHead(200, { 'content-type': types[path.extname(target)], 'cache-control': 'no-store' }); response.end(data);
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
function connect(url) {
  const socket = new WebSocket(url), calls = new Map(), handlers = new Map(), errors = []; let sequence = 0;
  const opened = new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  socket.addEventListener('message', event => { const message = JSON.parse(String(event.data)); if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text); if (message.method) handlers.get(message.method)?.(message.params); const task = calls.get(message.id); if (!task) return; calls.delete(message.id); clearTimeout(task.timer); message.error ? task.reject(Object.assign(new Error(message.error.message), { code: message.error.code })) : task.resolve(message.result); });
  return { errors, on: (name, handler) => handlers.set(name, handler), close: () => socket.close(), async send(method, params = {}) { await opened; const id = ++sequence; return new Promise((resolve, reject) => { const timer = setTimeout(() => { calls.delete(id); reject(Error(`Browser timeout:${method}`)); }, 20000); calls.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params })); }); } };
}
async function evaluate(expression) { const result = await cdp.send('Runtime.evaluate', { expression: `{${expression}}`, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result?.value; }
async function waitFor(expression, label) { for (let i = 0; i < 100; i++) { if (await evaluate(expression).catch(() => false)) return; await sleep(50); } throw Error(`${label}${cdp?.errors?.length ? ': '+cdp.errors.join('; ') : ''}`); }
async function navigate(width, mode = 'disabled') {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: width < 500 ? 844 : 1000, deviceScaleFactor: 1, mobile: width < 500 });
  await cdp.send('Page.navigate', { url: origin + '/' }); await waitFor('window.quickQA?.ready', 'widget not mounted');
  await evaluate(`quickQA.mode=${JSON.stringify(mode)};document.querySelector('.contact [data-quick-booking]').click()`);
  await waitFor('document.querySelector(".quick-booking").open', 'dialog not open');
}
async function screenshot(label) { const result = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); const name = path.join(runDir, `${label}.png`); writeFileSync(name, Buffer.from(result.data, 'base64')); screenshots.push(name); }
async function layout(label) {
  const result = await evaluate(`({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,dialog:(()=>{let r=document.querySelector('.quick-booking').getBoundingClientRect();return{left:r.left,right:r.right,top:r.top,bottom:r.bottom}})(),controls:[...document.querySelectorAll('.quick-booking button,.quick-booking input:not([name=website]),.quick-booking select,.quick-booking textarea')].filter(e=>e.getClientRects().length&&e.type!=='radio').map(e=>{let r=e.getBoundingClientRect();return{left:r.left,right:r.right,height:r.height}})})`);
  check(result.scrollWidth <= result.width + 1, `${label} page no overflow`); check(result.dialog.left >= -1 && result.dialog.right <= result.width + 1, `${label} dialog fits`);
  for (const control of result.controls) check(control.left >= result.dialog.left && control.right <= result.dialog.right && control.height >= 40, `${label} control fits/touch target`);
  await screenshot(label);
}
async function details() { await waitFor('document.querySelector(".quick-booking-slot input")', 'no slots'); await evaluate(`document.querySelector('.quick-booking-slot input').click();[...document.querySelectorAll('.quick-booking-button')].find(e=>e.textContent==='Continue').click()`); await waitFor('document.querySelector("#quick-booking-name")', 'no details'); }
async function submit(booking = 'confirmed') { await evaluate(`quickQA.booking=${JSON.stringify(booking)};document.querySelector('#quick-booking-name').value='Fixture Person';document.querySelector('#quick-booking-email').value='fixture@example.invalid';document.querySelector('#quick-booking-message').value='Fixture project note';document.querySelector('.quick-booking-form').requestSubmit()`); }
try {
  const profile = path.join(runDir, 'browser-profile'); mkdirSync(profile, { recursive: true });
  browser = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', '--remote-allow-origins=*', `--user-data-dir=${profile}`, '--disable-gpu', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--no-first-run', '--no-default-browser-check', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort'); for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100); check(existsSync(portFile), 'owned browser started');
  const debug = `http://127.0.0.1:${readFileSync(portFile, 'utf8').split('\n')[0]}`;
  const target = await fetch(`${debug}/json/new?about:blank`, { method: 'PUT' }).then(response => response.json()); cdp = connect(target.webSocketDebuggerUrl);
  await cdp.send('Page.enable'); await cdp.send('Page.bringToFront'); await cdp.send('Runtime.enable'); await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  cdp.on('Fetch.requestPaused', event => {
    const allowed = event.request.url.startsWith(origin + '/') || event.request.url === 'about:blank' || event.request.url.startsWith('data:');
    if (!allowed) blocked.push(event.request.url); if (event.request.url.includes('/api/')) networkApi.push(event.request.url);
    cdp.send(allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest', allowed ? { requestId: event.requestId } : { requestId: event.requestId, errorReason: 'BlockedByClient' }).catch(error => { if (!(error.code === -32602 && error.message === 'Invalid InterceptionId.')) interceptionErrors.push(error.message); });
  });
  for (const width of [320, 390, 1440]) {
    await navigate(width); await waitFor('document.querySelector(".quick-booking-status").textContent.includes("aren’t open")', 'disabled fallback');
    check(await evaluate('quickQA.calls.length===1'), 'disabled skips slots'); check(await evaluate('!document.querySelector(".quick-booking-form")'), 'disabled no fake form'); await layout(`disabled-${width}`);
    await navigate(width, 'ready'); await waitFor('document.querySelectorAll(".quick-booking-slot").length===2', 'real returned times'); await layout(`slots-${width}`);
    check(await evaluate('document.querySelector(".quick-booking-meta").textContent.includes("America/Chicago")'), 'timezone visible');
    await details(); check(await evaluate('document.activeElement.id==="quick-booking-name"'), 'continue keyboard focus'); await layout(`details-${width}`);
    await evaluate(`document.querySelector('.quick-booking-form').requestSubmit()`); check(await evaluate('quickQA.calls.filter(c=>c.method==="POST").length===0'), 'required details prevent request');
    await submit(); await waitFor('document.querySelector(".quick-booking-result h3")?.textContent.includes("is booked")', 'confirmed receipt');
    check(await evaluate('[...document.querySelectorAll(".quick-booking-button")].some(e=>e.textContent==="Add to calendar")'), 'calendar offered only confirmed'); await layout(`confirmed-${width}`);
    await evaluate(`[...document.querySelectorAll('.quick-booking-button')].find(e=>e.textContent==='Done').focus()`);
    await cdp.send('Input.dispatchKeyEvent', { type:'keyDown', key:'Tab', code:'Tab', windowsVirtualKeyCode:9, nativeVirtualKeyCode:9 }); await cdp.send('Input.dispatchKeyEvent', { type:'keyUp', key:'Tab', code:'Tab', windowsVirtualKeyCode:9, nativeVirtualKeyCode:9 });
    check(await evaluate('document.querySelector(".quick-booking").contains(document.activeElement)||document.activeElement===document.body'), 'native modal keyboard navigation cannot reach inert page');
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 }); await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 }); await waitFor('!document.querySelector(".quick-booking").open', 'Escape closes modal');
    await waitFor('document.activeElement.matches(".contact [data-quick-booking]")&&!document.documentElement.classList.contains("quick-booking-open")', 'focus and scroll restored'); checks++;
  }
  await navigate(390, 'empty'); await waitFor('document.querySelector("[data-booking-content]").textContent.includes("No consultation times")', 'honest empty dates'); check(await evaluate('document.querySelectorAll(".quick-booking-slot").length===0'), 'empty no invented slots');
  await evaluate('[...document.querySelectorAll(".quick-booking-button")].find(e=>e.textContent==="Next dates").click()'); await waitFor('quickQA.calls.some(c=>c.url.includes("from=2026-12-21"))', '14 day pagination'); check(await evaluate('quickQA.calls.every(c=>!c.url.includes("fixture@example"))'), 'no PII in query');
  await navigate(390, 'error'); await waitFor('document.querySelector(".quick-booking-status").textContent.includes("couldn’t check")', 'provider failure distinct from empty'); check(await evaluate('[...document.querySelectorAll(".quick-booking-button")].some(e=>e.textContent==="Try again")'), 'config retry');
  await navigate(390, 'hold'); check(await evaluate('document.querySelector(".quick-booking-status").textContent.includes("Checking")'), 'loading state'); await evaluate('document.querySelector(".quick-booking-close").click();quickQA.release()'); await sleep(50); check(await evaluate('!document.querySelector(".quick-booking").open'), 'late response cannot reopen dialog');
  for (const kind of ['timeout', 'conflict', 'pending', 'attention']) {
    await navigate(390, 'ready'); await details(); await submit(kind); await waitFor('[...document.querySelectorAll(".quick-booking-button")].some(e=>e.textContent==="Check this request")', `${kind} recovery`);
    const original = await evaluate('quickQA.calls.find(c=>c.method==="POST").body');
    check(await evaluate('!document.querySelector(".quick-booking-slot")&&!document.querySelector(".quick-booking-form")'), `${kind} no new booking while uncertain`);
    check(await evaluate('![...document.querySelectorAll(".quick-booking-button")].some(e=>e.textContent==="Add to calendar")'), `${kind} cannot claim confirmed calendar`);
    await evaluate(`quickQA.booking='confirmed';[...document.querySelectorAll('.quick-booking-button')].find(e=>e.textContent==='Check this request').click();[...document.querySelectorAll('.quick-booking-button')].find(e=>e.textContent==='Check this request')?.click()`);
    await waitFor('document.querySelector(".quick-booking-result h3")?.textContent.includes("is booked")', 'same request recovers');
    const posts = await evaluate('quickQA.calls.filter(c=>c.method==="POST").map(c=>c.body)'); assert.deepEqual(posts, [original, original]); checks++;
  }
  await navigate(390, 'ready'); await details(); await submit('taken'); await waitFor('document.querySelectorAll(".quick-booking-slot").length===2', 'definitive no-claim conflict can reselect');
  await details(); check(await evaluate('document.querySelector("#quick-booking-name").value==="Fixture Person"'), 'slot conflict retains details');
  for (const width of [320,390,1440]) {
    await navigate(width, 'request'); await waitFor('document.querySelector("#quick-booking-preferredTime")', 'request-only form');
    check(await evaluate('quickQA.calls.length===1&&!document.querySelector(".quick-booking-slot")'), 'request fallback does not invent or query availability');
    check(await evaluate('document.querySelector(".quick-booking-form").textContent.includes("preferred time needs confirmation")'), 'request confirmation caveat');
    await layout(`preferred-request-${width}`);
    await evaluate(`const later=new Date(Date.now()+2*86400000).toISOString().slice(0,10);document.querySelector('#quick-booking-preferredTime').value=later+'T10:00'`);
    await submit(); await waitFor('document.querySelector(".quick-booking-result h3")?.textContent.includes("preferred time is saved")', 'request durably acknowledged');
    check(await evaluate('quickQA.calls.filter(c=>c.method==="POST").length===1&&quickQA.calls.at(-1).url.endsWith("/requests")'), 'request uses only exact request endpoint');
    check(await evaluate('![...document.querySelectorAll(".quick-booking-button")].some(e=>e.textContent==="Add to calendar")'), 'requested never calendar-confirmed');
    await screenshot(`requested-${width}`);
  }
  await navigate(390, 'request'); await waitFor('document.querySelector("#quick-booking-preferredTime")', 'request retry form');
  await evaluate(`document.querySelector('#quick-booking-preferredTime').value=new Date(Date.now()+2*86400000).toISOString().slice(0,10)+'T10:00'`); await submit('timeout');
  await waitFor('document.querySelector(".quick-booking-status").textContent.includes("preferred time was saved")', 'request transport error does not claim booked');
  const savedAttempt = await evaluate('quickQA.calls.find(c=>c.method==="POST").body');
  await evaluate(`document.querySelector('.quick-booking-close').click();document.querySelector('.contact [data-quick-booking]').click()`);
  check(await evaluate('!document.querySelector(".quick-booking-form")'), 'uncertain request survives close/reopen without new body');
  await evaluate(`quickQA.booking='confirmed';[...document.querySelectorAll('.quick-booking-button')].find(e=>e.textContent==='Check this request').click()`);
  await waitFor('document.querySelector(".quick-booking-result h3")?.textContent.includes("preferred time is saved")', 'request explicit same-key recovery');
  assert.deepEqual(await evaluate('quickQA.calls.filter(c=>c.method==="POST").map(c=>c.body)'), [savedAttempt,savedAttempt]); checks++;
  for (const mode of ['ready','request']) {
    await navigate(390, mode);
    if (mode === 'ready') await details(); else { await waitFor('document.querySelector("#quick-booking-preferredTime")', 'request validation form'); await evaluate(`document.querySelector('#quick-booking-preferredTime').value=new Date(Date.now()+2*86400000).toISOString().slice(0,10)+'T10:00'`); }
    await submit('input'); await waitFor('document.querySelector(".quick-booking-status").textContent.includes("Check your details")', 'definite input refusal remains editable');
    const first = await evaluate('quickQA.calls.find(c=>c.method==="POST").body');
    check(await evaluate('!document.querySelector("#quick-booking-name").disabled&&document.querySelector("#quick-booking-name").value==="Fixture Person"&&document.querySelector("#quick-booking-email").maxLength===240'), 'server validation preserves fields and exact email limit');
    await submit('input'); await waitFor('quickQA.calls.filter(c=>c.method==="POST").length===2&&!document.querySelector("#quick-booking-name").disabled', 'same input retry');
    assert.deepEqual(await evaluate('quickQA.calls.filter(c=>c.method==="POST").map(c=>c.body)'), [first,first]); checks++;
    await evaluate(`quickQA.booking='confirmed';document.querySelector('#quick-booking-message').value='Meaningfully changed fixture note';document.querySelector('.quick-booking-form').requestSubmit()`);
    await waitFor('document.querySelector(".quick-booking-result")', 'edited valid request');
    check(await evaluate('quickQA.calls.filter(c=>c.method==="POST")[2].body.idempotencyKey!==quickQA.calls.find(c=>c.method==="POST").body.idempotencyKey'), 'meaningful correction rotates nonce only after edit');
  }
  check(networkApi.length === 0, 'no real API request left fixture'); check(blocked.every(url => /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//.test(url)), 'all outside requests blocked'); assert.deepEqual(cdp.errors, []); checks++; assert.deepEqual(interceptionErrors, []); checks++;
  const summary = { ok: true, suite: 'quick-booking-browser', checks, viewports: [320, 390, 1440], requests: 'synthetic only', noRealBookings: true, screenshots, artifacts: runDir };
  writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify(summary, null, 2)); console.log(JSON.stringify(summary));
} finally { cdp?.close(); browser?.kill(); await new Promise(resolve => server.close(resolve)); }
