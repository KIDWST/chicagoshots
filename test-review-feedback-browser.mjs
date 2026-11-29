import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Fresh owned browser and loopback static fixture only. The feedback API and
// clipboard are replaced before page code runs. No provider, real submission,
// user browser profile, or external mail application is contacted.
const root = fileURLToPath(new URL('./', import.meta.url));
const runDir = path.resolve(process.env.CHICAGOSHOTS_FEEDBACK_BROWSER_ARTIFACTS || path.join(root, '..', 'chicagoshots-feedback-qa', new Date().toISOString().replace(/[:.]/g, '-')));
mkdirSync(runDir, { recursive: true });
const chromePath = [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find(existsSync);
assert.ok(chromePath, 'Chrome is required for isolated feedback browser QA');
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const results = [], external = [], apiNetworkRequests = [];
let origin, browser, cdp;
const server = createServer((request, response) => {
  const url = new URL(request.url, origin);
  const target = path.resolve(root, `.${decodeURIComponent(url.pathname === '/reviews/' ? '/reviews/index.html' : url.pathname)}`);
  if (!target.startsWith(root) || !['.html', '.js', '.css', '.jpg', '.webp', '.png', '.svg'].includes(path.extname(target))) return void response.writeHead(404).end();
  try {
    if (!statSync(target).isFile()) throw new Error('not_file');
    const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' }[path.extname(target)];
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); response.end(readFileSync(target));
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
function connect(url) {
  const socket = new WebSocket(url), calls = new Map(), handlers = new Map(), errors = []; let sequence = 0;
  const opened = new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  socket.addEventListener('message', event => { const message = JSON.parse(String(event.data)); if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text); if (message.method) handlers.get(message.method)?.(message.params); const task = calls.get(message.id); if (!task) return; calls.delete(message.id); clearTimeout(task.timer); message.error ? task.reject(new Error(message.error.message)) : task.resolve(message.result); });
  return { errors, on: (name, handler) => handlers.set(name, handler), close: () => socket.close(), async send(method, params = {}) { await opened; const id = ++sequence; return new Promise((resolve, reject) => { const timer = setTimeout(() => { calls.delete(id); reject(new Error(`Browser timeout: ${method}`)); }, 20000); calls.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params })); }); } };
}
async function evaluate(expression) { const result = await cdp.send('Runtime.evaluate', { expression: `{\n${expression}\n}`, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result?.value; }
async function waitFor(expression, label) { for (let attempt = 0; attempt < 100; attempt++) { if (await evaluate(expression).catch(() => false)) return; await sleep(60); } throw new Error(label); }
async function navigate(width) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: width < 500 ? 844 : 1000, deviceScaleFactor: 1, mobile: width < 500 });
  await cdp.send('Page.navigate', { url: `${origin}/reviews/` }); await waitFor(`window.feedbackQA && !document.querySelector('#review-send').hidden`, 'Feedback form did not mount');
  await evaluate('feedbackQA.clockOffset=2000');
}
async function fill(message = 'Fixture feedback for the ChicagoShots test.') {
  await evaluate(`const form=document.querySelector('.review-form');form.querySelector('#review-name').value='Fixture Client';form.querySelector('#review-project').value='Sports or athlete';form.querySelector('#review-message').value=${JSON.stringify(message)};form.dispatchEvent(new Event('input',{bubbles:true}))`);
}
async function layout(label, scrollToForm = false) {
  if (scrollToForm) await evaluate(`document.querySelector('.review-actions').scrollIntoView({block:'center',behavior:'instant'})`);
  const geometry = await evaluate('({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,controls:[...document.querySelectorAll(".review-form input:not(#review-website),.review-form select,.review-form textarea,.review-actions button")].filter(e=>!e.hidden&&e.getClientRects().length).map(e=>({id:e.id,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,height:e.getBoundingClientRect().height}))})');
  assert.ok(geometry.scrollWidth <= geometry.width + 1, `${label}: horizontal overflow`);
  for (const control of geometry.controls) { assert.ok(control.left >= -1 && control.right <= geometry.width + 1, `${label}: ${control.id} escaped the viewport`); assert.ok(control.height >= 16, `${label}: hidden control geometry`); }
  const screenshot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); writeFileSync(path.join(runDir, `${label}.png`), Buffer.from(screenshot.data, 'base64'));
  const full = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); writeFileSync(path.join(runDir, `${label}-full.png`), Buffer.from(full.data, 'base64')); results.push({ label, ...geometry });
}
try {
  const profile = path.join(runDir, 'browser-profile'); mkdirSync(profile, { recursive: true });
  browser = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', '--remote-allow-origins=*', `--user-data-dir=${profile}`, '--disable-gpu', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--no-first-run', '--no-default-browser-check', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort'); for (let attempt = 0; attempt < 100 && !existsSync(portFile); attempt++) await sleep(100); assert.ok(existsSync(portFile), 'Owned browser did not start');
  const debugOrigin = `http://127.0.0.1:${readFileSync(portFile, 'utf8').split('\n')[0]}`;
  const target = await fetch(`${debugOrigin}/json/new?about:blank`, { method: 'PUT' }).then(result => result.json()); cdp = connect(target.webSocketDebuggerUrl);
  await cdp.send('Page.enable'); await cdp.send('Runtime.enable'); await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  cdp.on('Fetch.requestPaused', event => {
    const allowed = event.request.url.startsWith(`${origin}/`) || event.request.url === 'about:blank' || event.request.url.startsWith('data:');
    if (!allowed) external.push(event.request.url);
    if (event.request.url.includes('/api/public/chicagoshots/feedback')) apiNetworkRequests.push(event.request.url);
    void cdp.send(allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest', allowed ? { requestId: event.requestId } : { requestId: event.requestId, errorReason: 'BlockedByClient' });
  });
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    const nativeNow=Date.now.bind(Date);
    window.feedbackQA={mode:'success',calls:[],pending:[],copied:[],clipboardMode:'ready',clockOffset:0};
    Date.now=()=>nativeNow()+feedbackQA.clockOffset;
    const receipt=()=>({ok:true,received:true,feedbackId:'fixture-feedback-'+feedbackQA.calls.length,quotePublished:false});
    window.fetch=(url,options={})=>{if(url!=='https://app.phantomforce.online/api/public/chicagoshots/feedback')return Promise.reject(new Error('Fixture blocked unexpected fetch'));feedbackQA.calls.push({url,method:options.method,credentials:options.credentials,referrerPolicy:options.referrerPolicy,payload:JSON.parse(options.body)});if(feedbackQA.mode==='network')return Promise.reject(new Error('Fixture network error'));if(feedbackQA.mode==='pending')return new Promise(resolve=>feedbackQA.pending.push(()=>resolve(new Response(JSON.stringify(receipt()),{status:201,headers:{'content-type':'application/json'}}))));return Promise.resolve(new Response(JSON.stringify(feedbackQA.mode==='honeypot'?{ok:true,received:true,quotePublished:false}:receipt()),{status:feedbackQA.mode==='honeypot'?202:201,headers:{'content-type':'application/json'}}));};
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(feedbackQA.clipboardMode==='denied')throw new Error('Fixture clipboard denied');feedbackQA.copied.push(text);}}});
  ` });
  for (const width of [320, 390, 1440]) {
    await navigate(width); assert.equal(await evaluate(`document.querySelector('#review-consent').checked`), false); assert.equal(await evaluate(`document.querySelector('#review-consent').required`), false);
    assert.equal(await evaluate(`document.querySelector('#review-draft').type`), 'button'); assert.ok(await evaluate(`document.querySelector('#review-email').href.startsWith('mailto:booking@chicagoshots.com')`)); await layout(`ready-${width}`, true);
    await fill(); await evaluate(`document.querySelector('.review-form').requestSubmit()`); await waitFor(`document.querySelector('#review-status').textContent.includes('received your feedback privately')`, 'A valid receipt did not confirm success');
    const calls = await evaluate('feedbackQA.calls'); assert.equal(calls.length, 1); assert.equal(calls[0].payload.quoteConsent, false); assert.equal(calls[0].credentials, 'omit'); assert.equal(calls[0].referrerPolicy, 'no-referrer');
    assert.deepEqual(Object.keys(calls[0].payload).sort(), ['idempotencyKey', 'message', 'name', 'projectType', 'quoteConsent', 'startedAt', 'website'].sort());
    assert.equal(await evaluate(`document.querySelector('#review-send').disabled`), true); assert.ok(await evaluate(`document.querySelector('#review-message').value.includes('Fixture feedback')`));
    await evaluate(`document.querySelector('.review-form').requestSubmit()`); assert.equal(await evaluate('feedbackQA.calls.length'), 1); await layout(`received-${width}`, true);
    await navigate(width); await fill(); await evaluate(`feedbackQA.mode='network';document.querySelector('.review-form').requestSubmit()`); await waitFor(`document.querySelector('#review-status').textContent.includes('couldn’t confirm receipt')`, 'Network failure did not preserve an honest unconfirmed state');
    assert.equal(await evaluate(`document.querySelector('#review-message').value`), 'Fixture feedback for the ChicagoShots test.');
    await evaluate(`feedbackQA.mode='pending';document.querySelector('.review-form').requestSubmit();document.querySelector('.review-form').requestSubmit()`); await waitFor(`document.querySelector('#review-send').disabled && feedbackQA.calls.length===2`, 'Busy submission was not protected');
    assert.equal(await evaluate(`feedbackQA.calls[0].payload.idempotencyKey===feedbackQA.calls[1].payload.idempotencyKey`), true); assert.equal(await evaluate(`feedbackQA.calls[0].payload.startedAt===feedbackQA.calls[1].payload.startedAt`), true);
    await evaluate('feedbackQA.pending.shift()()'); await waitFor(`document.querySelector('#review-status').textContent.includes('received your feedback privately')`, 'Retry receipt did not settle');
    await navigate(width); await fill(); await evaluate(`feedbackQA.mode='honeypot';document.querySelector('.review-form').requestSubmit()`); await waitFor(`document.querySelector('#review-status').textContent.includes('couldn’t confirm receipt')`, 'A 202 without a receipt must not look saved'); assert.equal(await evaluate(`document.querySelector('#review-send').disabled`), false); await layout(`unconfirmed-${width}`, true);
    await evaluate(`feedbackQA.clipboardMode='denied';document.querySelector('#review-copy').click()`); await waitFor(`!document.querySelector('#review-manual-copy').hidden`, 'Denied clipboard fallback was lost');
    assert.ok(await evaluate(`document.querySelector('#review-copy-text').value.includes('Please keep my feedback private.')`)); assert.equal(await evaluate('feedbackQA.calls.length'), 1);
    await fill('“'.repeat(1200)); await evaluate(`document.querySelector('#review-draft').click()`); await waitFor(`document.querySelector('#review-status').textContent.includes('ready to copy')`, 'Long email drafts must preserve the full text instead of launching a truncated URL'); assert.equal(await evaluate(`document.querySelector('#review-copy-text').value.includes('“'.repeat(1200))`), true); await layout(`copy-fallback-${width}`, true);
    await navigate(width); await fill(); await evaluate(`document.querySelector('#review-consent').checked=true;document.querySelector('#review-consent').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.review-form').requestSubmit()`); await waitFor(`document.querySelector('#review-status').textContent.includes('received your feedback privately')`, 'Opt-in feedback did not save'); assert.equal(await evaluate('feedbackQA.calls[0].payload.quoteConsent'), true); assert.ok(await evaluate(`document.querySelector('#review-status').textContent.includes('Nothing has been posted publicly')`));
  }
  assert.equal(apiNetworkRequests.length, 0, 'No real feedback request may leave the fixture');
  assert.ok(external.every(url => url.startsWith('https://fonts.googleapis.com/') || url.startsWith('https://fonts.gstatic.com/')), `Unexpected outside resource: ${external.join(', ')}`);
  assert.deepEqual(cdp.errors, []);
  const summary = { ok: true, suite: 'review-feedback-browser', viewports: [320, 390, 1440], layouts: results.length, optionalConsent: true, privateFalseAccepted: true, strictReceipt: true, busyGuard: true, stableRetryIdentity: true, emailAndCopyFallback: true, noRealSubmissions: true, artifactDirectory: runDir };
  writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify(summary, null, 2)); console.log(JSON.stringify(summary));
} finally { cdp?.close(); browser?.kill(); await new Promise(resolve => server.close(resolve)); }
