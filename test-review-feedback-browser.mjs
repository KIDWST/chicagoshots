import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Fresh owned browser and loopback static fixture only. Local preview must not
// send feedback. Clipboard is replaced and every unexpected fetch fails closed.
// Production receipt, retries, timeout, and busy-state semantics are covered by
// test-review-feedback.mjs, whose isolated VM uses a production hostname.
// No provider, real submission, user profile, or mail application is contacted.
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
    window.feedbackQA={calls:[],copied:[],clipboardMode:'ready'};
    window.fetch=(url,options={})=>{feedbackQA.calls.push({url,method:options.method});return Promise.reject(new Error('Local preview attempted an unexpected fetch'));};
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(feedbackQA.clipboardMode==='denied')throw new Error('Fixture clipboard denied');feedbackQA.copied.push(text);}}});
  ` });
  for (const width of [320, 390, 1440]) {
    await navigate(width); assert.equal(await evaluate(`document.querySelector('#review-consent').checked`), false); assert.equal(await evaluate(`document.querySelector('#review-consent').required`), false);
    assert.equal(await evaluate(`document.querySelector('#review-draft').type`), 'button'); assert.ok(await evaluate(`document.querySelector('#review-email').href.startsWith('mailto:booking@chicagoshots.com')`)); await layout(`ready-${width}`, true);
    await evaluate(`document.querySelector('.review-form').requestSubmit()`);
    assert.equal(await evaluate('feedbackQA.calls.length'), 0, 'Invalid feedback must not send');
    assert.equal(await evaluate(`document.querySelector('#review-name').validity.valid`), false);
    await fill(); await evaluate(`document.querySelector('.review-form').requestSubmit()`);
    await waitFor(`document.querySelector('#review-status').textContent.includes('Preview complete. Your feedback stayed in this browser and was not sent.')`, 'Local submission did not report preview-only behavior');
    assert.equal(await evaluate('feedbackQA.calls.length'), 0, 'A valid local preview cannot call the feedback API');
    assert.equal(await evaluate(`document.querySelector('#review-send').disabled`), false);
    assert.equal(await evaluate(`document.querySelector('#review-message').value`), 'Fixture feedback for the ChicagoShots test.');
    assert.equal(await evaluate(`document.querySelector('#review-status').textContent.includes('received your feedback privately')`), false, 'Preview cannot claim production receipt');
    await evaluate(`document.querySelector('.review-form').requestSubmit();document.querySelector('.review-form').requestSubmit()`);
    assert.equal(await evaluate('feedbackQA.calls.length'), 0, 'Repeated local submits remain local');
    await layout(`preview-${width}`, true);
    await evaluate(`document.querySelector('#review-copy').click()`);
    await waitFor(`feedbackQA.copied.length===1`, 'Copy action did not preserve the feedback');
    assert.ok(await evaluate(`feedbackQA.copied[0].includes('Please keep my feedback private.')`));
    await evaluate(`feedbackQA.clipboardMode='denied';document.querySelector('#review-copy').click()`); await waitFor(`!document.querySelector('#review-manual-copy').hidden`, 'Denied clipboard fallback was lost');
    assert.ok(await evaluate(`document.querySelector('#review-copy-text').value.includes('Please keep my feedback private.')`)); assert.equal(await evaluate('feedbackQA.calls.length'), 0);
    await fill('“'.repeat(1200)); await evaluate(`document.querySelector('#review-draft').click()`); await waitFor(`document.querySelector('#review-status').textContent.includes('ready to copy')`, 'Long email drafts must preserve the full text instead of launching a truncated URL'); assert.equal(await evaluate(`document.querySelector('#review-copy-text').value.includes('“'.repeat(1200))`), true); await layout(`copy-fallback-${width}`, true);
    await navigate(width); await fill(); await evaluate(`document.querySelector('#review-consent').checked=true;document.querySelector('#review-consent').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.review-form').requestSubmit()`);
    await waitFor(`document.querySelector('#review-status').textContent.includes('stayed in this browser and was not sent')`, 'Quote opt-in cannot bypass preview isolation');
    assert.equal(await evaluate('feedbackQA.calls.length'), 0);
    await evaluate(`document.querySelector('#review-copy').click()`); await waitFor(`feedbackQA.copied.length===1`, 'Opt-in copy action failed');
    assert.ok(await evaluate(`feedbackQA.copied[0].includes('ChicagoShots may quote this feedback')`));
    await layout(`preview-opt-in-${width}`, true);
  }
  assert.equal(apiNetworkRequests.length, 0, 'No real feedback request may leave the fixture');
  assert.ok(external.every(url => url.startsWith('https://fonts.googleapis.com/') || url.startsWith('https://fonts.gstatic.com/')), `Unexpected outside resource: ${external.join(', ')}`);
  assert.deepEqual(cdp.errors, []);
  const summary = { ok: true, suite: 'review-feedback-browser', viewports: [320, 390, 1440], layouts: results.length, optionalConsent: true, localPreviewOnly: true, noReceiptClaim: true, htmlValidation: true, emailAndCopyFallback: true, noRealSubmissions: true, productionReceiptCoverage: 'test-review-feedback.mjs', artifactDirectory: runDir };
  writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify(summary, null, 2)); console.log(JSON.stringify(summary));
} finally { cdp?.close(); browser?.kill(); await new Promise(resolve => server.close(resolve)); }
