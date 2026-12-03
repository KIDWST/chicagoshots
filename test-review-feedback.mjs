import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';

// Isolated form fixture. Fetch, clipboard, clock and mailto navigation are
// intercepted; this test never contacts PhantomForce or sends any feedback.
const source = readFileSync(new URL('./reviews/review.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('./reviews/index.html', import.meta.url), 'utf8');
const endpoint = 'https://app.phantomforce.online/api/public/chicagoshots/feedback';
const validReceipt = { ok: true, received: true, feedbackId: 'fixture-feedback-receipt', quotePublished: false };
let checks = 0;
const check = assertion => { assertion(); checks++; };

function fixture({ clipboard = 'ready', configuredEndpoint = endpoint, hostname = 'chicagoshots.com', protocol = 'https:' } = {}) {
  let clock = 1795979000000, focused = '', selected = '', timerId = 0;
  const nodes = new Map(), calls = [], timers = new Map(), copied = [], navigations = [];
  function node(selector) {
    const handlers = new Map(), classes = new Set();
    const element = { value: '', checked: false, hidden: true, disabled: false, type: '', textContent: '', validity: '', attributes: {}, handlers,
      classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
      addEventListener: (name, handler) => handlers.set(name, handler), setCustomValidity(message) { this.validity = message; },
      setAttribute(name, value) { this.attributes[name] = value; }, focus() { focused = selector; }, select() { selected = selector; },
    }; nodes.set(selector, element); return element;
  }
  const form = node('.review-form'); form.dataset = { endpoint: configuredEndpoint };
  for (const selector of ['#review-name', '#review-project', '#review-message', '#review-consent', '#review-website', '#review-send', '#review-draft', '#review-email', '#review-copy', '#review-manual-copy', '#review-copy-text', '#review-status']) node(selector);
  nodes.get('#review-name').value = 'Fixture Client'; nodes.get('#review-project').value = 'Sports or athlete'; nodes.get('#review-message').value = 'Fixture feedback about a completed project.';
  nodes.get('#review-email').href = 'mailto:booking@chicagoshots.com?subject=ChicagoShots%20client%20feedback';
  form.reportValidity = () => !nodes.get('#review-name').validity && !nodes.get('#review-message').validity;
  const location = { hostname, protocol }; Object.defineProperty(location, 'href', { get: () => navigations.at(-1), set: value => navigations.push(value) });
  const context = {
    document: { querySelector: selector => nodes.get(selector) }, window: { location }, URL, URLSearchParams, Math,
    Date: class extends Date { static now() { return clock; } }, crypto: { randomUUID }, AbortController,
    setTimeout: callback => { const id = ++timerId; timers.set(id, callback); return id; }, clearTimeout: id => timers.delete(id),
    navigator: { clipboard: clipboard === 'absent' ? undefined : { async writeText(text) { if (clipboard === 'denied') throw new Error('fixture clipboard denied'); copied.push(text); } } },
    fetch: (url, options) => new Promise((resolve, reject) => {
      assert.equal(url, endpoint, 'The fixture must never contact another destination');
      const request = { url, options, payload: JSON.parse(options.body), resolve, reject }; calls.push(request);
      options.signal.addEventListener('abort', () => reject(Object.assign(new Error('fixture timeout'), { name: 'AbortError' })), { once: true });
    }),
  };
  vm.runInNewContext(source, context);
  return { nodes, calls, copied, navigations, timers, get focused() { return focused; }, get selected() { return selected; }, get status() { return nodes.get('#review-status').textContent; },
    advance: milliseconds => { clock += milliseconds; },
    submit: () => form.handlers.get('submit')({ preventDefault() {} }),
    input(selector, value) { const target = nodes.get(selector); if (typeof value === 'boolean') target.checked = value; else target.value = value; form.handlers.get('input')({ target }); },
    click: selector => nodes.get(selector).handlers.get('click')(),
    respond(index, receipt = validReceipt, status = 200) { calls[index].resolve({ ok: status >= 200 && status < 300, status, json: async () => receipt }); },
  };
}

{
  const f = fixture();
  check(() => assert.equal(f.nodes.get('#review-send').hidden, false));
  check(() => assert.equal(f.nodes.get('#review-draft').type, 'button'));
  check(() => assert.equal(f.nodes.get('#review-consent').checked, false, 'Permission must remain an explicit opt-in.'));
  await f.submit(); check(() => assert.equal(f.calls.length, 0, 'An instantly submitted form cannot bypass the minimum review interval.'));
  f.advance(2000); const saving = f.submit();
  check(() => assert.equal(f.nodes.get('#review-send').disabled, true));
  check(() => assert.equal(f.nodes.get('#review-message').disabled, true));
  await f.submit(); check(() => assert.equal(f.calls.length, 1, 'Repeated clicks while saving cannot submit twice.'));
  const request = f.calls[0];
  check(() => assert.deepEqual(Object.keys(request.payload).sort(), ['idempotencyKey', 'message', 'name', 'projectType', 'quoteConsent', 'startedAt', 'website'].sort()));
  check(() => assert.equal(request.payload.quoteConsent, false));
  check(() => assert.equal(request.options.credentials, 'omit'));
  check(() => assert.equal(request.options.referrerPolicy, 'no-referrer'));
  check(() => assert.equal(request.options.method, 'POST'));
  check(() => assert.equal(request.url.includes('Fixture'), false, 'Feedback stays out of URLs.'));
  f.respond(0); await saving;
  check(() => assert.match(f.status, /received your feedback privately/));
  check(() => assert.match(f.status, /Nothing has been posted publicly/));
  check(() => assert.equal(f.nodes.get('#review-send').disabled, true));
  check(() => assert.equal(f.nodes.get('#review-message').value, 'Fixture feedback about a completed project.', 'Keep the feedback available for copying after success.'));
  await f.submit(); check(() => assert.equal(f.calls.length, 1, 'An unchanged confirmed submission is not sent again.'));
  f.input('#review-message', 'A second, distinct piece of feedback.'); f.advance(2000);
  const second = f.submit(); check(() => assert.notEqual(f.calls[1].payload.idempotencyKey, request.payload.idempotencyKey));
  f.respond(1); await second;
}

{
  const f = fixture(); f.advance(2000);
  const attempt = f.submit(); f.calls[0].reject(new Error('fixture connection interrupted')); await attempt;
  check(() => assert.match(f.status, /couldn’t confirm receipt/));
  const retry = f.submit();
  check(() => assert.equal(f.calls[1].payload.idempotencyKey, f.calls[0].payload.idempotencyKey, 'An identical retry retains its durable receipt key.'));
  check(() => assert.equal(f.calls[1].payload.startedAt, f.calls[0].payload.startedAt));
  f.respond(1, {}, 503); await retry;
  f.input('#review-message', 'Changed feedback after an unconfirmed attempt.');
  const edited = f.submit(); check(() => assert.notEqual(f.calls[2].payload.idempotencyKey, f.calls[1].payload.idempotencyKey, 'Changed content after an error needs a new idempotency identity.'));
  f.respond(2); await edited;
}

for (const receipt of [{ ok: true }, { ok: true, received: true, quotePublished: false }, { ...validReceipt, quotePublished: true }, { ...validReceipt, feedbackId: '' }]) {
  const f = fixture(); f.advance(2000); const saving = f.submit(); f.respond(0, receipt, 202); await saving;
  check(() => assert.match(f.status, /couldn’t confirm receipt/, 'A generic, malformed or honeypot response is not a saved feedback receipt.'));
  check(() => assert.equal(f.nodes.get('#review-send').disabled, false));
}

{
  const f = fixture(); f.advance(2000); const saving = f.submit(); f.respond(0, { ok: false }, 429); await saving;
  check(() => assert.match(f.status, /wait a little/));
  check(() => assert.equal(f.nodes.get('#review-message').value.length > 0, true));
  check(() => assert.equal(f.nodes.get('#review-draft').disabled, false));
}

{
  const f = fixture(); f.advance(2000); const saving = f.submit(); [...f.timers.values()][0](); await saving;
  check(() => assert.match(f.status, /couldn’t confirm receipt/));
  check(() => assert.equal(f.nodes.get('#review-send').disabled, false));
  check(() => assert.equal(f.timers.size, 0));
}

{
  const f = fixture(); f.advance(2000); f.input('#review-name', '   '); await f.submit();
  check(() => assert.equal(f.calls.length, 0)); check(() => assert.match(f.nodes.get('#review-name').validity, /Enter your name/));
  f.input('#review-name', 'Fixture Client'); f.input('#review-message', 'x'.repeat(1201)); await f.submit();
  check(() => assert.equal(f.calls.length, 0)); check(() => assert.match(f.nodes.get('#review-message').validity, /1,200/));
}

{
  const f = fixture(); f.advance(2000); f.input('#review-consent', true); const saving = f.submit();
  check(() => assert.equal(f.calls[0].payload.quoteConsent, true)); f.respond(0); await saving;
  await f.click('#review-copy'); check(() => assert.match(f.copied[0], /may quote this feedback/));
  f.input('#review-consent', false); await f.click('#review-copy'); check(() => assert.match(f.copied[1], /keep my feedback private/));
  check(() => assert.equal(f.calls.length, 1, 'Copying a message must not submit another review.'));
}

{
  const f = fixture({ clipboard: 'denied' }); await f.click('#review-copy');
  check(() => assert.equal(f.nodes.get('#review-manual-copy').hidden, false)); check(() => assert.equal(f.selected, '#review-copy-text'));
  check(() => assert.match(f.nodes.get('#review-copy-text').value, /Fixture Client/));
  check(() => assert.equal(f.calls.length, 0));
  await f.click('#review-draft'); const url = new URL(f.navigations[0]); check(() => assert.equal(url.protocol, 'mailto:')); check(() => assert.match(url.searchParams.get('body'), /keep my feedback private/));
  f.input('#review-message', '“'.repeat(1200)); await f.click('#review-draft');
  check(() => assert.equal(f.navigations.length, 1, 'A long draft uses the complete copy surface rather than a truncated mailto URL.'));
  check(() => assert.match(f.status, /ready to copy/));
}

{
  const f = fixture({ configuredEndpoint: 'https://untrusted.invalid/feedback' }); f.advance(2000); await f.submit();
  check(() => assert.equal(f.calls.length, 0, 'Do not silently redirect private feedback to a changed endpoint.'));
  check(() => assert.match(f.status, /couldn’t confirm receipt/));
}

for (const preview of [{ hostname: 'localhost' }, { hostname: '127.0.0.1' }, { hostname: '', protocol: 'file:' }]) {
  const f = fixture(preview); f.advance(2000); await f.submit();
  check(() => assert.equal(f.calls.length, 0, 'Local preview feedback never reaches production.'));
  check(() => assert.match(f.status, /Preview complete.*stayed in this browser and was not sent/));
  check(() => assert.equal(f.nodes.get('#review-message').value, 'Fixture feedback about a completed project.'));
  check(() => assert.equal(f.timers.size, 0));
}

check(() => assert.match(html, /id="review-send"[^>]+hidden/, 'No-JavaScript users retain the existing email workflow.'));
check(() => assert.match(html, /id="review-draft" type="submit"/));
check(() => assert.doesNotMatch(html, /id="review-consent"[^>]*checked/));
check(() => assert.match(html, /id="review-website"[^>]+tabindex="-1"/));
check(() => assert.match(html, /nothing is posted automatically/i));
console.log(JSON.stringify({ ok: true, suite: 'review-feedback', checks, noRealSubmissions: true, stableRetryIdentity: true, strictReceipt: true, quoteOptIn: true, emailAndCopyFallback: true }));
