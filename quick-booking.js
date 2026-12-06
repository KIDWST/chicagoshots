const API = 'https://app.phantomforce.online/api/public/chicagoshots/quick-booking';
const SLOT_ID = /^[A-Za-z0-9_-]{43}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PROJECTS = ['Wedding or milestone', 'Conference or event', 'Podcast or expert series', 'Sports or athlete', 'Brand or business content', 'Other production'];

function validDate(value) {
  return typeof value === 'string' && DATE.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}
function validZone(value) {
  if (typeof value !== 'string' || value.length > 100) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }).format(); return true; } catch { return false; }
}
function instant(value) { return typeof value === 'string' && value.length <= 40 && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)); }
function fail() { throw new Error('invalid_response'); }
export function addBookingDays(value, days) {
  if (!validDate(value) || !Number.isInteger(days)) return fail();
  const date = new Date(`${value}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10);
}
export function bookingDateInZone(value, timezone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('-');
}
export function parseBookingConfig(raw) {
  if (raw?.ok !== true || typeof raw.enabled !== 'boolean' || !validZone(raw.timezone) || !Number.isInteger(raw.durationMinutes) || raw.durationMinutes < 5 || raw.durationMinutes > 180 || !validDate(raw.firstDate) || !validDate(raw.lastDate) || raw.lastDate < raw.firstDate || raw.lastDate > addBookingDays(raw.firstDate, 366)) return fail();
  const requestEnabled = raw.requestEnabled === true;
  if (requestEnabled && (!Number.isInteger(raw.requestDurationMinutes) || raw.requestDurationMinutes < 5 || raw.requestDurationMinutes > 180 || !Number.isInteger(raw.requestMinNoticeHours) || raw.requestMinNoticeHours < 0 || raw.requestMinNoticeHours > 168 || !Number.isInteger(raw.requestHorizonDays) || raw.requestHorizonDays < 1 || raw.requestHorizonDays > 366)) return fail();
  return Object.freeze({ enabled: raw.enabled, timezone: raw.timezone, durationMinutes: raw.durationMinutes, firstDate: raw.firstDate, lastDate: raw.lastDate, requestEnabled, requestDurationMinutes: raw.requestDurationMinutes, requestMinNoticeHours: raw.requestMinNoticeHours, requestHorizonDays: raw.requestHorizonDays });
}
export function bookingLocalInstant(local, timezone) {
  if (typeof local !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) || !validDate(local.slice(0, 10)) || !validZone(timezone)) return fail();
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const naive = Date.parse(`${local}:00Z`), matches = [];
  if (!Number.isFinite(naive)) return fail();
  for (let offset = -14 * 60; offset <= 14 * 60; offset += 15) {
    const time = naive - offset * 60_000, parts = formatter.formatToParts(time), get = key => parts.find(part => part.type === key).value;
    if (`${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}` === local) matches.push(time);
  }
  // Reject ambiguous fall-back and nonexistent spring-forward wall-clock times.
  if (matches.length !== 1) return fail();
  return new Date(matches[0]).toISOString();
}
export function parseBookingSlots(raw, config, from, to) {
  if (raw?.ok !== true || raw.timezone !== config.timezone || raw.durationMinutes !== config.durationMinutes || raw.from !== from || raw.to !== to || typeof raw.truncated !== 'boolean' || !instant(raw.observedAt) || !Array.isArray(raw.slots) || raw.slots.length > 200) return fail();
  const seen = new Set();
  const slots = raw.slots.map(slot => {
    if (!SLOT_ID.test(slot?.slotId || '') || seen.has(slot.slotId) || !instant(slot.start) || !instant(slot.end) || Date.parse(slot.end) - Date.parse(slot.start) !== config.durationMinutes * 60_000) return fail();
    const date = bookingDateInZone(slot.start, config.timezone);
    if (date < from || date > to) return fail();
    seen.add(slot.slotId); return Object.freeze({ slotId: slot.slotId, start: slot.start, end: slot.end });
  }).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  return Object.freeze({ slots: Object.freeze(slots), truncated: raw.truncated });
}
export function parseBookingReceipt(raw, slot, timezone, mode = 'booking') {
  const booking = raw?.booking;
  if (raw?.ok !== true || !SLOT_ID.test(booking?.id || '') || !(mode === 'request' ? ['requested'] : ['confirmed', 'pending', 'attention']).includes(booking.status) || booking.timezone !== timezone || !instant(booking.start) || !instant(booking.end) || Date.parse(booking.start) !== Date.parse(slot.start) || Date.parse(booking.end) !== Date.parse(slot.end)) return fail();
  return Object.freeze({ id: booking.id, status: booking.status, start: booking.start, end: booking.end, timezone });
}
export function bookingPayloadSignature(payload) {
  return JSON.stringify(['slotId', 'start', 'timezone', 'name', 'email', 'phone', 'message', 'projectType', 'website'].map(key => [key, payload[key] || '']));
}
export function bookingCalendarFile(receipt, payload, now = new Date()) {
  if (receipt?.status !== 'confirmed' || !SLOT_ID.test(receipt.id) || !instant(receipt.start) || !instant(receipt.end) || Date.parse(receipt.end) <= Date.parse(receipt.start)) return fail();
  const stamp = value => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const escape = value => String(value || '').replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
  const description = ['A consultation with ChicagoShots. Shoot dates are confirmed separately.', payload?.projectType ? `Project: ${payload.projectType}` : '', payload?.message ? `Your note: ${payload.message}` : ''].filter(Boolean).join('\n');
  // Fold on UTF-8 byte boundaries for calendar clients; no contact is placed in a URL.
  function fold(line) { let result = '', count = 0; for (const character of line) { const size = new TextEncoder().encode(character).byteLength; if (count + size > 73) { result += '\r\n '; count = 1; } result += character; count += size; } return result; }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ChicagoShots//Consultation//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', `UID:${receipt.id}@chicagoshots.com`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(receipt.start)}`, `DTEND:${stamp(receipt.end)}`, 'SUMMARY:ChicagoShots consultation', `DESCRIPTION:${escape(description)}`, 'STATUS:CONFIRMED', 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

export function mountQuickBooking({ documentObject = document, windowObject = window, fetcher = (...args) => fetch(...args) } = {}) {
  const doc = documentObject, win = windowObject;
  const entries = [...doc.querySelectorAll('[data-quick-booking]')];
  if (!entries.length || typeof doc.createElement('dialog').showModal !== 'function') return { destroy() {} };
  const live = win.location.origin === 'https://chicagoshots.com';
  const dialog = doc.createElement('dialog');
  dialog.className = 'quick-booking'; dialog.setAttribute('aria-labelledby', 'quick-booking-title'); dialog.setAttribute('aria-describedby', 'quick-booking-lead');
  // Static structure only. Every API value is validated and inserted as text.
  dialog.innerHTML = `<header class="quick-booking-top"><div><p class="quick-booking-kicker">ChicagoShots / Let’s talk</p><h2 id="quick-booking-title">Book a quick call.</h2><p class="quick-booking-lead" id="quick-booking-lead">A consultation about your project. Shoot dates are confirmed separately.</p></div><button class="quick-booking-close" type="button" aria-label="Close quick booking">×</button></header><div class="quick-booking-body"><p class="quick-booking-status" role="status" aria-live="polite" tabindex="-1"></p><div data-booking-content></div></div>`;
  doc.body.append(dialog);
  const content = dialog.querySelector('[data-booking-content]'), status = dialog.querySelector('.quick-booking-status');
  let config = null, slots = [], selected = null, windowStart = null, opener = null, controller = null, generation = 0, destroyed = false, busy = false, formStartedAt = 0;
  let values = { name: '', email: '', projectType: '', message: '', website: '', preferredTime: '' }, attempt = null, receipt = null;
  const cleanups = [];
  const listen = (element, type, callback) => { element.addEventListener(type, callback); cleanups.push(() => element.removeEventListener(type, callback)); };
  function node(tag, text, className) { const result = doc.createElement(tag); if (text !== undefined) result.textContent = text; if (className) result.className = className; return result; }
  function button(label, action, secondary = false) { const result = node('button', label, `quick-booking-button${secondary ? ' quick-booking-secondary' : ''}`); result.type = 'button'; result.addEventListener('click', action); return result; }
  function setStatus(message = '', error = false) { status.textContent = message; status.classList.toggle('is-error', error); }
  function active(run) { return !destroyed && dialog.open && run === generation; }
  function cancel() { generation++; controller?.abort(); controller = null; busy = false; }
  function resetContent() { content.replaceChildren(); }
  function progress(step) { const row = node('div', undefined, 'quick-booking-progress'); const first = node('span', '01  Choose a time'), next = node('span', '02  Your details'); (step === 1 ? first : next).setAttribute('aria-current', 'step'); row.append(first, node('i'), next); content.append(row); }
  function dayLabel(date) { return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' }).format(new Date(`${date}T12:00:00Z`)); }
  function timeLabel(slot) { return new Intl.DateTimeFormat('en-US', { timeZone: config.timezone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(slot.start)); }
  function zoneLabel() { return config.timezone.replaceAll('_', ' '); }
  function summary(slot) { const block = node('div', undefined, 'quick-booking-summary'), copy = node('div'); copy.append(node('strong', `${dayLabel(bookingDateInZone(slot.start, config.timezone))} · ${timeLabel(slot)}`), node('small', `${Math.round((Date.parse(slot.end) - Date.parse(slot.start)) / 60_000)}-minute consultation · ${zoneLabel()}`)); block.append(copy); return block; }
  function fallback() {
    const link = node('a', 'Request your date', 'quick-booking-button quick-booking-secondary');
    link.href = opener?.getAttribute('href') || '#contact';
    // On the homepage, place keyboard focus in the retained detailed inquiry.
    link.addEventListener('click', () => { dialog.close(); const form = doc.querySelector('[data-inquiry]'); if (form) { queueMicrotask(() => { form.scrollIntoView({ block: 'start', behavior: 'instant' }); form.querySelector('input[name="name"]')?.focus({ preventScroll: true }); }); } });
    return link;
  }
  function unavailable(message, retry = false) {
    resetContent(); setStatus(message, retry);
    const copy = node('p', 'Share your project details and preferred date. We’ll follow up about availability.', 'quick-booking-status');
    const actions = node('div', undefined, 'quick-booking-actions'); actions.append(fallback()); if (retry) actions.append(button('Try again', loadConfig));
    content.append(copy, actions);
  }
  async function request(url, options = {}) {
    controller = new AbortController(); const current = controller;
    const timeout = setTimeout(() => current.abort(), 25_000);
    try {
      const response = await fetcher(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', ...options, signal: current.signal });
      const reader = response.body?.getReader?.(); let text = '';
      if (reader) {
        const decoder = new TextDecoder(); let size = 0;
        for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 128 * 1024) { void reader.cancel(); throw new Error('invalid_response'); } text += decoder.decode(value, { stream: true }); }
        text += decoder.decode();
      } else text = await response.text();
      if (text.length > 128 * 1024) throw new Error('invalid_response');
      let raw; try { raw = JSON.parse(text); } catch { throw new Error('invalid_response'); }
      if (!response.ok) throw Object.assign(new Error('request_failed'), { status: response.status, code: typeof raw?.code === 'string' ? raw.code : typeof raw?.error === 'string' ? raw.error : '' });
      return raw;
    } finally { clearTimeout(timeout); if (controller === current) controller = null; }
  }
  async function loadConfig() {
    if (destroyed || !dialog.open || busy) return;
    cancel(); const run = generation; busy = true; resetContent(); setStatus('Checking consultation availability…'); content.setAttribute('aria-busy', 'true');
    if (!live) { busy = false; content.removeAttribute('aria-busy'); unavailable('This is a local preview. No booking will be sent.'); return; }
    try {
      const result = parseBookingConfig(await request(API));
      if (!active(run)) return;
      config = result; busy = false;
      if (!config.enabled) { if (config.requestEnabled) renderDetails(false, true); else unavailable('Online consultation times aren’t open yet.'); return; }
      windowStart = config.firstDate; await loadSlots();
    } catch { if (active(run)) { busy = false; unavailable('We couldn’t check availability right now.', true); } }
    finally { if (active(run)) content.removeAttribute('aria-busy'); }
  }
  async function loadSlots() {
    if (!config?.enabled || busy || destroyed || !dialog.open) return;
    cancel(); const run = generation; busy = true; selected = null; slots = []; resetContent(); setStatus('Finding available times…'); content.setAttribute('aria-busy', 'true');
    const from = windowStart, to = [addBookingDays(from, 13), config.lastDate].sort()[0];
    try {
      const result = parseBookingSlots(await request(`${API}/slots?${new URLSearchParams({ from, to })}`), config, from, to);
      if (!active(run)) return;
      slots = result.slots; busy = false; setStatus(); renderSlots(to, result.truncated);
    } catch { if (active(run)) { busy = false; resetContent(); setStatus('We couldn’t load times. Availability hasn’t been confirmed.', true); const actions = node('div', undefined, 'quick-booking-actions'); actions.append(button('Retry available times', loadSlots), fallback()); content.append(actions); } }
    finally { if (active(run)) content.removeAttribute('aria-busy'); }
  }
  function renderSlots(to, truncated = false) {
    resetContent(); progress(1);
    const meta = node('div', undefined, 'quick-booking-meta'); meta.append(node('span', `${config.durationMinutes}-minute call`), node('span', `Times in ${zoneLabel()}`)); content.append(meta);
    const range = node('p', `${dayLabel(windowStart)} – ${dayLabel(to)}`, 'quick-booking-status'); content.append(range);
    const days = node('div', undefined, 'quick-booking-days');
    const groups = new Map(); for (const slot of slots) { const date = bookingDateInZone(slot.start, config.timezone); if (!groups.has(date)) groups.set(date, []); groups.get(date).push(slot); }
    for (const [date, times] of groups) {
      const day = node('fieldset', undefined, 'quick-booking-day'), legend = node('legend', dayLabel(date)), choices = node('div', undefined, 'quick-booking-slots'); day.append(legend, choices);
      for (const slot of times) { const label = node('label', undefined, 'quick-booking-slot'), input = node('input'); input.type = 'radio'; input.name = 'consultation-slot'; input.value = slot.slotId; input.checked = selected?.slotId === slot.slotId; label.append(input, node('span', timeLabel(slot))); input.addEventListener('change', () => { selected = slot; next.disabled = false; }); choices.append(label); }
      days.append(day);
    }
    if (!slots.length) days.append(node('p', 'No consultation times are available in these dates. Try the next dates or request your date below.', 'quick-booking-status'));
    content.append(days);
    const actions = node('div', undefined, 'quick-booking-actions');
    const next = button('Continue', () => { if (!selected || busy) return; renderDetails(true); }); next.disabled = !selected; actions.append(next);
    if (to < config.lastDate) actions.append(button('Next dates', () => { windowStart = addBookingDays(to, 1); void loadSlots(); }, true));
    if (windowStart > config.firstDate) actions.append(button('Previous dates', () => { windowStart = [addBookingDays(windowStart, -14), config.firstDate].sort().reverse()[0]; void loadSlots(); }, true));
    content.append(actions);
    if (truncated) content.append(node('p', 'Showing a selection of available times for these dates.', 'quick-booking-fine'));
    content.append(node('p', 'Need a different time? You can still send a project inquiry.', 'quick-booking-fine'), fallback());
  }
  function renderDetails(focus = false, preferred = false) {
    resetContent(); setStatus();
    if (preferred) { content.append(node('p', 'Request a preferred call time', 'quick-booking-progress'), node('p', `Choose a ${config.requestDurationMinutes}-minute consultation time in ${zoneLabel()}. This is a request, not a confirmed booking. We’ll follow up to agree on a time.`, 'quick-booking-status')); }
    else { progress(2); const selectedSummary = summary(selected), change = button('Change time', () => { if (busy) return; void loadSlots(); }, true); change.className = 'quick-booking-change'; selectedSummary.append(change); content.append(selectedSummary); }
    const form = node('form'); form.className = 'quick-booking-form';
    const fields = node('div', undefined, 'quick-booking-fields');
    function field(label, name, tag, wide = false) { const wrapper = node('label', undefined, wide ? 'quick-booking-wide' : ''); const input = node(tag); input.name = name; input.id = `quick-booking-${name}`; wrapper.append(node('span', label), input); fields.append(wrapper); return input; }
    let preferredTime = null;
    if (preferred) { preferredTime = field(`Preferred date and time · ${zoneLabel()} *`, 'preferredTime', 'input', true); preferredTime.type = 'datetime-local'; preferredTime.required = true; preferredTime.step = '900'; preferredTime.min = `${bookingDateInZone(new Date(Date.now() + config.requestMinNoticeHours * 3_600_000).toISOString(), config.timezone)}T00:00`; preferredTime.max = `${bookingDateInZone(new Date(Date.now() + config.requestHorizonDays * 86_400_000).toISOString(), config.timezone)}T23:59`; }
    const name = field('Your name *', 'name', 'input'); name.required = true; name.minLength = 2; name.maxLength = 120; name.autocomplete = 'name';
    const email = field('Email *', 'email', 'input'); email.type = 'email'; email.required = true; email.maxLength = 240; email.autocomplete = 'email';
    const project = field('Project type (optional)', 'projectType', 'select', true); project.append(node('option', 'Choose one')); project.firstChild.value = ''; for (const value of PROJECTS) { const option = node('option', value); option.value = value; project.append(option); }
    const message = field('Anything you’d like us to know? (optional)', 'message', 'textarea', true); message.rows = 3; message.maxLength = 2000;
    const trap = field('Website', 'website', 'input'); trap.parentElement.className = 'quick-booking-trap'; trap.parentElement.setAttribute('aria-hidden', 'true'); trap.tabIndex = -1; trap.autocomplete = 'off';
    const controls = { name, email, projectType: project, message, website: trap, ...(preferredTime ? { preferredTime } : {}) };
    for (const [key, input] of Object.entries(controls)) { input.value = values[key]; input.addEventListener('input', () => { values[key] = input.value; }); input.addEventListener('change', () => { values[key] = input.value; }); }
    const actions = node('div', undefined, 'quick-booking-actions'), submit = button(preferred ? 'Request this call time' : 'Book consultation', () => {}); submit.type = 'submit'; actions.append(submit); if (preferred) actions.append(fallback()); form.append(fields, actions, node('p', `${preferred ? 'Your preferred time needs confirmation.' : 'This books a conversation, not shoot coverage.'} Contact details are sent privately to ChicagoShots to arrange your call.`, 'quick-booking-fine'));
    form.addEventListener('submit', event => {
      event.preventDefault(); if (busy || !form.reportValidity()) return;
      for (const [key, input] of Object.entries(controls)) values[key] = input.value;
      let chosen = selected;
      if (preferred) {
        try { const start = bookingLocalInstant(values.preferredTime, config.timezone); if (Date.parse(start) < Date.now() + config.requestMinNoticeHours * 3_600_000 || Date.parse(start) > Date.now() + config.requestHorizonDays * 86_400_000) throw Error('outside_window'); chosen = { start, end: new Date(Date.parse(start) + config.requestDurationMinutes * 60_000).toISOString() }; }
        catch { setStatus(`Choose a valid time at least ${config.requestMinNoticeHours} hour${config.requestMinNoticeHours === 1 ? '' : 's'} ahead, within ${config.requestHorizonDays} days. Daylight-saving clock-change times may be unavailable.`, true); preferredTime.focus(); return; }
      }
      const payload = { ...(preferred ? { start: chosen.start, timezone: config.timezone } : { slotId: chosen.slotId }), name: values.name.trim(), email: values.email.trim(), projectType: values.projectType, message: values.message.trim(), website: values.website, startedAt: formStartedAt };
      const signature = bookingPayloadSignature(payload);
      if (!attempt || attempt.signature !== signature) attempt = { signature, payload: Object.freeze({ ...payload, idempotencyKey: crypto.randomUUID() }), slot: chosen, timezone: config.timezone, mode: preferred ? 'request' : 'booking' };
      void sendBooking();
    });
    content.append(form); if (focus) name.focus();
  }
  async function sendBooking() {
    if (!attempt || busy || !live || destroyed || !dialog.open) return;
    const original = attempt; cancel(); const run = generation; busy = true;
    for (const control of content.querySelectorAll('input, select, textarea, button')) control.disabled = true;
    content.setAttribute('aria-busy', 'true'); setStatus(original.mode === 'request' ? 'Saving your preferred call time…' : 'Confirming your consultation…');
    try {
      const raw = await request(`${API}/${original.mode === 'request' ? 'requests' : 'bookings'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(original.payload) });
      if (!active(run) || attempt !== original) return;
      receipt = parseBookingReceipt(raw, original.slot, original.timezone, original.mode); busy = false;
      if (['confirmed', 'requested'].includes(receipt.status)) values = { name: '', email: '', projectType: '', message: '', website: '', preferredTime: '' };
      renderReceipt();
    } catch (error) {
      if (!active(run) || attempt !== original) return;
      busy = false;
      if (error.status === 400 && error.code === 'BOOKING_INPUT') { receipt = null; renderDetails(false, original.mode === 'request'); setStatus('Check your details and preferred time, then try again. Your entries are still here.', true); content.querySelector('input:not([type="hidden"])')?.focus(); }
      else if (error.status === 409 && error.code === 'BOOKING_SLOT_TAKEN') { attempt = null; selected = null; receipt = null; await loadSlots(); if (active(generation)) setStatus('That time could not be booked. Choose another available time; your details are still here.', true); }
      else { renderUnconfirmed(); }
    } finally { if (active(run)) content.removeAttribute('aria-busy'); }
  }
  function renderUnconfirmed() {
    const requestOnly = attempt.mode === 'request';
    resetContent(); setStatus(requestOnly ? 'We couldn’t confirm whether your preferred time was saved.' : 'We couldn’t confirm whether your consultation was booked.', true);
    content.append(summary(attempt.slot), node('p', requestOnly ? 'Check this same request before sending it again. A saved preference still needs confirmation from ChicagoShots.' : 'Keep this request open and check it before choosing another time. Checking uses the same request to avoid a duplicate booking.', 'quick-booking-status'));
    const actions = node('div', undefined, 'quick-booking-actions'); actions.append(button('Check this request', sendBooking), button('Close', () => dialog.close(), true)); content.append(actions);
  }
  function renderReceipt() {
    resetContent(); setStatus(); const result = node('section', undefined, 'quick-booking-result');
    const confirmed = receipt.status === 'confirmed', requested = receipt.status === 'requested';
    result.append(node('h3', confirmed ? 'Your consultation is booked.' : requested ? 'Your preferred time is saved.' : receipt.status === 'pending' ? 'Your request is being checked.' : 'Your call still needs confirmation.'), node('p', confirmed ? 'Your quick call is confirmed for the time below. Shoot coverage and project dates will be agreed separately.' : requested ? 'ChicagoShots received your preferred call time. We’ll follow up to confirm availability. This is not a confirmed call or shoot booking.' : 'Your consultation is not confirmed yet. Check this same request or contact ChicagoShots before making another booking.'), summary(receipt));
    const actions = node('div', undefined, 'quick-booking-actions');
    if (!confirmed && !requested) actions.append(button('Check this request', sendBooking));
    else if (confirmed) actions.append(button('Add to calendar', () => {
      const url = URL.createObjectURL(new Blob([bookingCalendarFile(receipt, attempt.payload)], { type: 'text/calendar;charset=utf-8' }));
      const link = node('a'); link.href = url; link.download = 'chicagoshots-consultation.ics'; doc.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }));
    actions.append(button('Done', () => dialog.close(), true)); result.append(actions); content.append(result); status.textContent = confirmed ? 'Consultation confirmed.' : requested ? 'Preferred time received. Confirmation is still needed.' : 'Consultation not yet confirmed.'; status.focus();
  }
  function open(event) {
    if (event.defaultPrevented || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); opener = event.currentTarget;
    // Close the mobile navigation before opening the native modal.
    const menu = doc.querySelector('[data-menu]'); menu?.setAttribute('aria-expanded', 'false'); doc.querySelector('[data-nav]')?.classList.remove('is-open'); doc.body.classList.remove('menu-open');
    if (!values.projectType && PROJECTS.includes(opener.dataset.quickProject)) values.projectType = opener.dataset.quickProject;
    if (!formStartedAt) formStartedAt = Date.now();
    dialog.showModal(); doc.documentElement.classList.add('quick-booking-open');
    if (receipt) renderReceipt(); else if (attempt) renderUnconfirmed(); else void loadConfig();
  }
  entries.forEach(entry => listen(entry, 'click', open));
  listen(dialog.querySelector('.quick-booking-close'), 'click', () => dialog.close());
  listen(dialog, 'close', () => { cancel(); doc.documentElement.classList.remove('quick-booking-open'); opener?.focus({ preventScroll: true }); });
  return { destroy() { if (destroyed) return; destroyed = true; cancel(); if (dialog.open) dialog.close(); doc.documentElement.classList.remove('quick-booking-open'); cleanups.forEach(cleanup => cleanup()); dialog.remove(); values = {}; attempt = null; receipt = null; slots = []; } };
}

export const quickBookingController = typeof document !== 'undefined' ? mountQuickBooking() : null;
