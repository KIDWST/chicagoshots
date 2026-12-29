const API = 'https://app.phantomforce.online/api/public/chicagoshots/booking-form';
const MIN_SUBMISSION_AGE_MS = 1500;
const RECEIPT_KEY = 'chicagoshots-project-receipt-v1';
const RECEIPT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const UUID_V4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
const ID = /^[a-z][a-z0-9_]{0,59}$/;
const OPAQUE = /^[A-Za-z0-9_-]{43}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const TYPES = new Set(['text', 'textarea', 'email', 'phone', 'url', 'number', 'date', 'time', 'select', 'multiselect', 'checkbox']);
const ROLES = new Set(['name', 'email', 'phone', 'projectType', 'dateStart', 'dateEnd', 'timeStart', 'timeEnd', 'location', 'budget', 'brief', 'deliverables', 'reference']);
const SPORTS_PROJECT = 'Sports or athlete';
const BUSINESS_PROJECT = 'Brand or business content';
const SPORTS_PRIMARY_ROLES = new Set(['projectType', 'name', 'email', 'brief', 'dateStart', 'location']);
const SCHEDULE_TYPES = new Set(['textarea', 'text', 'url']);
const BUSINESS_COPY = Object.freeze({
  title: 'Tell us what your business needs',
  intro: 'Share what you are trying to improve, what you are doing now, and when you need help. We will follow up with a clear next step.',
  submitLabel: 'Send inquiry',
  note: 'Sending an inquiry does not book a project or start a monthly agreement.',
  fields: Object.freeze({
    projectType: { label: 'What kind of support do you need?' },
    brief: { label: 'What do you need help with?', placeholder: 'What are you trying to promote or improve, and what are you doing now?', help: 'A short description is enough to start.' },
    goals: { label: 'What would progress look like?', placeholder: 'For example, more registrations, inquiries, sales, or repeat customers.' },
    deliverables: { label: 'What support are you considering?', placeholder: 'Campaign planning, photography, video, social content, or something else.' },
    timing: { label: 'When would you like to start?', placeholder: 'As soon as possible, a specific date, or still planning.' },
    dateStart: { label: 'Target start date, if known' },
    dateEnd: { label: 'End date, if the work is time-bound' },
    timeStart: { label: 'Preferred meeting or event start time' },
    timeEnd: { label: 'Meeting or event end time, if known' },
    location: { label: 'Business location or service area' },
    budget: { label: 'Working budget or monthly range' },
    reference: { label: 'Website, social profile, or useful examples' },
    name: { label: 'Your name or business' },
    email: { label: 'Your email' },
  }),
});
const SPORTS_BUSINESS_COPY = Object.freeze({
  title: 'Tell us what your sports business needs',
  intro: 'Tell us what you run, what you are trying to improve, how you currently measure it, and when you need help. We will follow up with a clear next step.',
  fields: Object.freeze({
    projectType: { label: 'What kind of support do you need?' },
    brief: { label: 'What is happening in your sports business right now?', placeholder: 'Tell us whether you run a training facility, club, league, or team; what you are trying to improve; and what you currently do to bring in or keep members.', help: 'A short description is enough to start.' },
    goals: { label: 'What would progress look like?', placeholder: 'For example, trial bookings, member sign-ups, renewals, sponsor interest, or a measure you already track.' },
    deliverables: { label: 'What would you like help with?' },
    timing: { label: 'When would you like to start?' },
    dateStart: { label: 'Target start date, if known' },
    dateEnd: { label: 'End date, if the work is time-bound' },
    timeStart: { label: 'Preferred meeting or event start time' },
    timeEnd: { label: 'Meeting or event end time, if known' },
    location: { label: 'Location or service area' },
    budget: { label: 'Working budget or monthly range' },
    reference: { label: 'Website or social profile' },
    name: { label: 'Your name and organization' },
    email: { label: 'Your email' },
  }),
});
const SPORTS_BRIEF_GUIDANCE = {
  'single-game': 'Tell us which game and venue to cover, and what you need delivered.',
  'multi-date': 'Start with one game or round, even if dates are still being set. For nonconsecutive dates, share a schedule or list the games and venues here.',
};
const LEGACY_ROLES = { name: 'name', email: 'email', phone: 'phone', project_type: 'projectType', event_date: 'dateStart', location: 'location', budget: 'budget', message: 'brief' };
function invalid() { throw new Error('invalid_response'); }
function text(value, max, empty = true) { return typeof value === 'string' && value.length <= max && (empty || value.trim().length > 0) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value); }
function date(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value; }
function validUrl(value) { try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password; } catch { return false; } }

export function parseProjectBookingForm(raw) {
  const form = raw?.form;
  if (raw?.ok !== true || !OPAQUE.test(form?.formId || '') || !Number.isSafeInteger(form.version) || form.version < 1 || !DIGEST.test(form.digest || '') || typeof form.enabled !== 'boolean' || !text(form.title, 160, false) || !text(form.intro, 4000) || !text(form.submitLabel, 80, false) || !text(form.successMessage, 1000, false) || !Array.isArray(form.fields) || form.fields.length > 40) return invalid();
  const ids = new Set();
  const fields = form.fields.map(field => {
    if (!ID.test(field?.id || '') || ['constructor', 'prototype'].includes(field.id) || ids.has(field.id) || !TYPES.has(field.type) || !text(field.label, 180, false) || !text(field.help, 1000) || !text(field.placeholder, 300) || typeof field.required !== 'boolean' || typeof field.visible !== 'boolean' || field.required && !field.visible || !Array.isArray(field.options) || field.options.length > 60 || field.options.some(option => !text(option, 180, false)) || new Set(field.options).size !== field.options.length || ['select', 'multiselect'].includes(field.type) && !field.options.length || !['select', 'multiselect'].includes(field.type) && field.options.length || field.role !== undefined && !ROLES.has(field.role)) return invalid();
    ids.add(field.id); return Object.freeze({ id: field.id, type: field.type, label: field.label, help: field.help, placeholder: field.placeholder, required: field.required, visible: field.visible, options: Object.freeze([...field.options]), ...(field.role ? { role: field.role } : {}) });
  });
  return Object.freeze({ formId: form.formId, version: form.version, digest: form.digest, enabled: form.enabled, title: form.title, intro: form.intro, submitLabel: form.submitLabel, successMessage: form.successMessage, fields: Object.freeze(fields) });
}
export function projectBookingAnswerValid(field, value) {
  if (value === undefined) return !field.required;
  if (value === '') return !field.required && !['number', 'checkbox', 'multiselect'].includes(field.type);
  if (Array.isArray(value) && !value.length) return !field.required && field.type === 'multiselect';
  if (field.type === 'checkbox') return typeof value === 'boolean' && (!field.required || value);
  if (field.type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (field.type === 'multiselect') return Array.isArray(value) && value.length <= 60 && new Set(value).size === value.length && value.every(option => field.options.includes(option));
  if (typeof value !== 'string') return false;
  if (field.required && !value.trim()) return false;
  if (field.type === 'date') return date(value);
  if (field.type === 'time') return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (field.type === 'select') return field.options.includes(value);
  if (field.type === 'url') return value.length <= 2048 && validUrl(value);
  if (field.type === 'email') return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  return text(value, field.type === 'textarea' ? 6000 : field.type === 'phone' ? 80 : 1000) && (field.type === 'textarea' || !/[\r\n]/.test(value));
}
export function projectBookingSignature(form, answers, website = '') {
  return JSON.stringify([form.formId, form.version, form.digest, Object.entries(answers).sort(([a], [b]) => a.localeCompare(b)), website]);
}
export function parseProjectBookingReceipt(raw, expectedVersion) {
  const item = raw?.submission;
  if (raw?.ok !== true || raw.received !== true || !OPAQUE.test(item?.id || '') || item.status !== 'requested' || item.formVersion !== expectedVersion || typeof item.createdAt !== 'string' || !Number.isFinite(Date.parse(item.createdAt)) || !/[T].*(?:Z|[+-]\d{2}:\d{2})$/.test(item.createdAt) || !text(raw.message, 1000, false) || typeof raw.replayed !== 'boolean') return invalid();
  return Object.freeze({ id: item.id, status: 'requested', createdAt: item.createdAt, formVersion: item.formVersion, message: raw.message, replayed: raw.replayed });
}
export function projectBookingAttribution(measurement) {
  const incoming = measurement?.attributionFields?.() || {};
  const mapping = { utm_source: 'utmSource', utm_medium: 'utmMedium', utm_campaign: 'utmCampaign', utm_content: 'utmContent', campaign_tag: 'campaignTag', landing_url: 'landingUrl', referrer_url: 'referrerUrl' };
  return Object.fromEntries(Object.entries(mapping).filter(([key]) => typeof incoming[key] === 'string' && incoming[key]).map(([key, target]) => [target, incoming[key]]));
}

function readPendingReceipt(win) {
  try {
    const raw = win.sessionStorage.getItem(RECEIPT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw), now = Date.now();
    if (value && Object.keys(value).length === 2 && typeof value.idempotencyKey === 'string' && UUID_V4.test(value.idempotencyKey) &&
        Number.isSafeInteger(value.savedAt) && value.savedAt > 0 && value.savedAt <= now && now - value.savedAt <= RECEIPT_MAX_AGE_MS) {
      return value;
    }
    win.sessionStorage.removeItem(RECEIPT_KEY);
  } catch { /* Storage is optional and lookup never depends on stored answers. */ }
  return null;
}

function keepPendingReceipt(win, idempotencyKey) {
  try {
    if (readPendingReceipt(win)?.idempotencyKey !== idempotencyKey) {
      win.sessionStorage.setItem(RECEIPT_KEY, JSON.stringify({ idempotencyKey, savedAt: Date.now() }));
    }
  } catch { /* The current page can still retry the original request. */ }
}

function forgetPendingReceipt(win, idempotencyKey) {
  try {
    if (readPendingReceipt(win)?.idempotencyKey === idempotencyKey) win.sessionStorage.removeItem(RECEIPT_KEY);
  } catch { /* Recovery remains optional when browser storage is unavailable. */ }
}

export function mountProjectBooking({ documentObject = document, windowObject = window, fetcher = (...args) => fetch(...args) } = {}) {
  const doc = documentObject, win = windowObject, form = doc.querySelector('[data-project-booking]');
  if (!form) return { destroy() {} };
  const live = win.location.origin === 'https://chicagoshots.com';
  const params = new URLSearchParams(win.location.search);
  const projects = params.getAll('project'), modes = params.getAll('coverage');
  const sportsBusinessRoute = projects.length === 1 && projects[0] === 'sports-business';
  const coverage = projects.length === 1 && projects[0] === 'sports' &&
    modes.length === 1 && Object.hasOwn(SPORTS_BRIEF_GUIDANCE, modes[0]) ? modes[0] : '';
  let published = null, activeFields = new Map(), mounted = true, busy = false, loading = false, stale = false, uncertain = false, attempt = null, controller = null, generation = 0, startedAt = Date.now(), previous = new Map(), removed = [];
  let refreshTimer;
  let previousReceipt = live ? readPendingReceipt(win) : null;
  const initialRoles = new Map();
  const status = form.querySelector('[data-form-status]'), submit = form.querySelector('.form-submit');
  const headingTag = form.closest('main')?.id === 'contact' ? 'h2' : 'h3';
  const bookingNote = form.querySelector('[data-booking-note]'), defaultBookingNote = bookingNote?.textContent || '';
  const schemaStatus = doc.createElement('p'); schemaStatus.className = 'booking-schema-status'; schemaStatus.setAttribute('role', 'status');
  const retry = doc.createElement('button'); retry.type = 'button'; retry.className = 'booking-reference-add'; retry.textContent = 'Retry loading the form'; retry.hidden = true;
  form.prepend(schemaStatus, retry);
  const recovery = previousReceipt ? createRecoveryPanel() : null;
  if (recovery) form.prepend(recovery.panel);
  let fieldsRoot = null, heading = null, projectField = null, optionalDetails = null, sportsLayout = null;
  function node(tag, value, className) { const result = doc.createElement(tag); if (value !== undefined) result.textContent = value; if (className) result.className = className; return result; }
  function current(run) { return mounted && form.isConnected && generation === run; }
  function message(value = '', error = false) { status.textContent = value; status.classList.toggle('is-error', error); }
  function updateSubmit() {
    submit.disabled = Boolean(previousReceipt) || loading || busy || !published?.enabled || stale || refreshTimer !== undefined;
    submit.textContent = uncertain ? 'Check original request'
      : projectField?.read() === BUSINESS_PROJECT ? BUSINESS_COPY.submitLabel
        : published?.submitLabel || 'Send project request';
    if (recovery) {
      recovery.check.disabled = busy || loading;
      recovery.start.disabled = busy;
    }
  }
  function createRecoveryPanel() {
    const panel = node('section', undefined, 'form-wide booking-recovery');
    panel.dataset.bookingPreviousRequest = '';
    const note = node('p', 'Check whether ChicagoShots received the request you sent before reloading.');
    note.setAttribute('role', 'status');
    const check = node('button', 'Check previous request', 'booking-reference-add');
    check.type = 'button';
    check.dataset.bookingReceiptCheck = '';
    const start = node('button', 'Start a new request', 'booking-reference-add');
    start.type = 'button';
    start.dataset.bookingReceiptStartNew = '';
    start.hidden = true;
    const actions = node('div', undefined, 'booking-recovery-actions');
    actions.append(check, start);
    panel.append(note, actions);
    check.addEventListener('click', checkPreviousReceipt);
    start.addEventListener('click', startNewRequest);
    return { panel, note, check, start };
  }
  async function checkPreviousReceipt() {
    if (!mounted || !previousReceipt || busy || loading || recovery.check.hidden) return;
    const original = previousReceipt, run = ++generation;
    busy = true;
    recovery.start.hidden = true;
    recovery.note.textContent = 'Checking the previous request…';
    updateSubmit();
    let confirmed = false;
    try {
      const result = await request({
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idempotencyKey: original.idempotencyKey }),
      }, '/receipt');
      if (result?.ok !== true || typeof result.received !== 'boolean' || Object.keys(result).length !== 2) return invalid();
      if (!current(run) || previousReceipt !== original) return;
      confirmed = result.received;
      if (confirmed) {
        forgetPendingReceipt(win, original.idempotencyKey);
        recovery.note.textContent = 'ChicagoShots received your previous request.';
        recovery.check.hidden = true;
      } else {
        recovery.note.textContent = 'We found no receipt for your previous request. You can check again or start a new request.';
        recovery.check.textContent = 'Check again';
      }
      recovery.start.hidden = false;
    } catch {
      if (current(run)) {
        recovery.note.textContent = 'We couldn’t check the previous request. Try again.';
        recovery.check.textContent = 'Try again';
      }
    } finally {
      if (current(run)) {
        busy = false;
        updateSubmit();
        if (confirmed && doc.activeElement === doc.body) recovery.start.focus();
      }
    }
  }
  function startNewRequest() {
    if (!mounted || !previousReceipt || busy || recovery.start.hidden) return;
    forgetPendingReceipt(win, previousReceipt.idempotencyKey);
    previousReceipt = null;
    recovery.panel.remove();
    updateSubmit();
    const first = fieldsRoot?.querySelector('select:not(:disabled), input:not(:disabled), textarea:not(:disabled)');
    (first || retry).focus();
  }
  function collect() {
    const answers = {};
    for (const [id, entry] of activeFields) { const value = entry.read(); if (value !== undefined && value !== '' && !(Array.isArray(value) && !value.length)) answers[id] = value; }
    return answers;
  }
  function remember() {
    if (!published) {
      for (const [name, role] of Object.entries(LEGACY_ROLES)) {
        const input = form.elements.namedItem(name);
        if (input?.value) initialRoles.set(role, input.value);
        else if (input) initialRoles.delete(role);
      }
    } else {
      for (const [id, { field }] of activeFields) {
        const saved = previous.get(id);
        if (saved?.type === field.type && projectBookingAnswerValid({ ...field, required: false }, saved.value)) previous.delete(id);
      }
      for (const [id, value] of Object.entries(collect())) previous.set(id, { type: activeFields.get(id).field.type, value });
    }
  }
  function buildField(field) {
    const id = `project-booking-${field.id}`, wide = ['textarea', 'multiselect', 'checkbox'].includes(field.type) || ['brief', 'reference', 'location', 'deliverables'].includes(field.role);
    const wrapper = node(field.type === 'multiselect' ? 'fieldset' : 'label', undefined, wide ? 'form-wide' : '');
    const label = node(field.type === 'multiselect' ? 'legend' : 'span', `${field.label}${field.required ? ' *' : ''}`); wrapper.append(label);
    let input, read, write;
    if (field.type === 'multiselect') {
      wrapper.classList.add('booking-choices');
      const inputs = field.options.map((option, index) => {
        const choice = node('label', undefined, 'booking-choice'), checkbox = node('input'); checkbox.type = 'checkbox'; checkbox.value = option; checkbox.name = `answer_${field.id}`; checkbox.id = `${id}-${index}`; choice.append(checkbox, node('span', option)); wrapper.append(choice); return checkbox;
      });
      input = inputs[0] || node('input');
      const validate = () => input.setCustomValidity(field.required && !inputs.some(item => item.checked) ? `Choose at least one option for ${field.label}.` : '');
      for (const control of inputs) control.addEventListener('change', validate);
      read = () => inputs.filter(control => control.checked).map(control => control.value);
      write = value => { for (const control of inputs) control.checked = Array.isArray(value) && value.includes(control.value); validate(); };
      validate();
    } else {
      input = node(field.type === 'textarea' ? 'textarea' : field.type === 'select' ? 'select' : 'input'); input.id = id; input.name = `answer_${field.id}`; input.required = field.required;
      if (field.type === 'select') { const empty = node('option', field.placeholder || 'Choose one'); empty.value = ''; input.append(empty); for (const option of field.options) { const item = node('option', option); item.value = option; input.append(item); } }
      else if (field.type === 'textarea') { input.rows = 4; input.maxLength = 6000; input.placeholder = field.placeholder; }
      else { input.type = field.type === 'phone' ? 'tel' : field.type; if (field.type === 'number') input.step = 'any'; if (field.type === 'checkbox') { input.type = 'checkbox'; wrapper.classList.add('booking-choice'); } else { input.placeholder = field.placeholder; if (['text', 'email', 'phone', 'url'].includes(field.type)) input.maxLength = field.type === 'email' ? 254 : field.type === 'phone' ? 80 : field.type === 'url' ? 2048 : 1000; } }
      if (field.role === 'name') input.autocomplete = 'name'; if (field.role === 'email') input.autocomplete = 'email'; if (field.role === 'phone') input.autocomplete = 'tel';
      wrapper.append(input);
      read = () => field.type === 'checkbox' ? input.checked : field.type === 'number' ? input.value === '' ? undefined : input.valueAsNumber : input.value;
      write = value => { if (field.type === 'checkbox') input.checked = value === true; else input.value = value === undefined ? '' : String(value); };
    }
    if (field.type !== 'multiselect') {
      label.id = id + '-label';
      input.setAttribute('aria-labelledby', label.id);
    }
    const help = field.help ? node('small', field.help, 'booking-help') : null;
    if (help) { help.id = `${id}-help`; input.setAttribute('aria-describedby', help.id); wrapper.append(help); }
    const schedule = field.role === 'reference' && !field.required && SCHEDULE_TYPES.has(field.type);
    let guidanceText = field.role === 'brief' ? SPORTS_BRIEF_GUIDANCE[coverage] : '';
    if (schedule && coverage === 'multi-date') guidanceText = 'Share a league or tournament schedule link if available.';
    const guidance = guidanceText ? node('small', guidanceText, 'booking-help') : null;
    if (guidance) {
      guidance.id = `${id}-coverage-help`;
      guidance.hidden = true;
      wrapper.append(guidance);
    }
    return { field, wrapper, input, read, write, help, guidance, schedule };
  }
  function revealOptional(input) {
    if (input && optionalDetails?.contains(input)) optionalDetails.open = true;
  }
  function arrangeFields() {
    const sports = projectField?.read() === SPORTS_PROJECT;
    if (sports === sportsLayout) return;
    const focused = doc.activeElement;
    const entries = [...activeFields.values()];
    const multiDate = sports && coverage === 'multi-date';
    const firstDate = entries.find(entry => entry.field.role === 'dateStart');
    const lastDate = entries.find(entry => entry.field.role === 'dateEnd');
    const pairDates = multiDate && firstDate && lastDate && !firstDate.field.required && !lastDate.field.required;
    firstDate?.wrapper.classList.toggle('booking-date-range-start', Boolean(pairDates));
    for (const { field, wrapper, input, help, guidance, schedule } of entries) {
      if (schedule && field.type === 'textarea') {
        wrapper.classList.toggle('booking-league-schedule', multiDate);
        input.rows = multiDate ? 2 : 4;
      }
      if (!guidance) continue;
      guidance.hidden = !sports;
      const descriptions = [help?.id, sports && guidance.id].filter(Boolean);
      if (descriptions.length) input.setAttribute('aria-describedby', descriptions.join(' '));
      else input.removeAttribute('aria-describedby');
    }
    const required = [], basics = [], schedules = [], deliverables = [], optional = [];
    for (const { field, wrapper, schedule } of entries) {
      if (field.required) required.push(wrapper);
      else if (sports && (SPORTS_PRIMARY_ROLES.has(field.role) || (multiDate && field.role === 'dateEnd'))) basics.push(wrapper);
      else if (multiDate && schedule) schedules.push(wrapper);
      else if (multiDate && field.role === 'deliverables') deliverables.push(wrapper);
      else optional.push(wrapper);
    }
    if (pairDates) {
      basics.splice(basics.indexOf(lastDate.wrapper), 1);
      basics.splice(basics.indexOf(firstDate.wrapper) + 1, 0, lastDate.wrapper);
    }
    optionalDetails.lastElementChild.append(...optional);
    heading.after(...required, ...basics, ...schedules, ...deliverables, ...(optional.length ? [optionalDetails] : []));
    if (!optional.length) optionalDetails.remove();
    sportsLayout = sports;
    if (fieldsRoot.contains(focused) && doc.activeElement !== focused) {
      revealOptional(focused);
      focused.focus({ preventScroll: true });
    }
  }
  function applyBusinessCopy() {
    if (!heading || !published) return;
    const business = projectField?.read() === BUSINESS_PROJECT;
    const copySet = sportsBusinessRoute ? SPORTS_BUSINESS_COPY : BUSINESS_COPY;
    const title = heading.querySelector(headingTag);
    const intro = heading.querySelector('p');
    if (title) title.textContent = business ? copySet.title : published.title;
    const portrait = projectField?.read() === 'Other production' && projects.length === 1
      && ['portrait', 'family'].includes(projects[0]);
    if (intro) intro.textContent = business ? copySet.intro : portrait
      ? (projects[0] === 'family' ? 'For family photos, tell us who will be there and where you’d like to meet.'
        : 'For a professional portrait, tell us who needs a photo and where you’ll use it.')
      : published.intro;
    if (bookingNote) bookingNote.textContent = business ? BUSINESS_COPY.note : defaultBookingNote;
    for (const entry of activeFields.values()) {
      const copy = business ? copySet.fields[entry.field.role || entry.field.id] : null;
      const label = entry.wrapper.querySelector('legend, span');
      if (label) label.textContent = `${copy?.label || entry.field.label}${entry.field.required ? ' *' : ''}`;
      if (entry.input && 'placeholder' in entry.input) entry.input.placeholder = copy?.placeholder ?? entry.field.placeholder;
      if (entry.help) entry.help.textContent = copy?.help ?? entry.field.help;
    }
    updateSubmit();
  }
  function render(next) {
    remember(); const wasFocused = doc.activeElement, focusedId = wasFocused?.id;
    const focusedRole = LEGACY_ROLES[wasFocused?.name];
    const old = published, wasOptionalOpen = optionalDetails?.open;
    published = next; activeFields = new Map(); removed = []; sportsLayout = null;
    for (const root of [...form.querySelectorAll('.form-grid, .booking-form-fields, .inquiry-extras')]) if (root.parentElement === form) root.remove();
    fieldsRoot = node('div', undefined, 'form-grid booking-form-fields');
    heading = node('div', undefined, 'form-wide booking-form-heading'); heading.append(node(headingTag, next.title), node('p', next.intro, 'booking-section-note')); fieldsRoot.append(heading);
    optionalDetails = node('details', undefined, 'form-wide inquiry-extras booking-optional-details');
    optionalDetails.open = wasOptionalOpen === true;
    optionalDetails.append(node('summary', 'Add optional details'), node('div', undefined, 'form-grid'));
    heading.firstElementChild.id = 'booking-questions';
    form.setAttribute('aria-labelledby', 'booking-questions');
    const visible = next.fields.filter(field => field.visible && !(sportsBusinessRoute && initialRoles.get('projectType') === BUSINESS_PROJECT && field.role === 'deliverables' && !field.required));
    for (const field of visible) {
      const entry = buildField(field); let value;
      const saved = previous.get(field.id);
      if (saved && saved.type === field.type && projectBookingAnswerValid({ ...field, required: false }, saved.value)) value = saved.value;
      else if (!old && field.role && visible.filter(item => item.role === field.role).length === 1 && initialRoles.has(field.role) && projectBookingAnswerValid({ ...field, required: false }, initialRoles.get(field.role))) value = initialRoles.get(field.role);
      entry.write(value); activeFields.set(field.id, entry); fieldsRoot.append(entry.wrapper);
    }
    const projectFields = [...activeFields.values()].filter(entry => entry.field.role === 'projectType');
    projectField = projectFields.length === 1 ? projectFields[0] : null;
    applyBusinessCopy();
    arrangeFields();
    for (const [id, saved] of previous) if (!activeFields.has(id) || activeFields.get(id).field.type !== saved.type || !projectBookingAnswerValid({ ...activeFields.get(id).field, required: false }, saved.value)) removed.push([old?.fields.find(field => field.id === id)?.label || id, saved.value]);
    if (removed.length) { const details = node('details', undefined, 'form-wide'); details.append(node('summary', 'Previous answers kept for reference')); const copy = node('p', removed.map(([label, value]) => `${label}: ${Array.isArray(value) ? value.join(', ') : value}`).join('\n'), 'booking-previous-answers'); details.append(copy); fieldsRoot.append(details); }
    let trap = form.querySelector('[name="website"]'); if (!trap) { const trapLabel = node('label', undefined, 'form-trap'); trapLabel.setAttribute('aria-hidden', 'true'); trap = node('input'); trap.name = 'website'; trap.tabIndex = -1; trap.autocomplete = 'off'; trapLabel.append(node('span', 'Website'), trap); fieldsRoot.append(trapLabel); }
    else { const trapLabel = trap.closest('label'); fieldsRoot.append(trapLabel); }
    form.insertBefore(fieldsRoot, submit);
    stale = false; schemaStatus.textContent = next.enabled ? '' : 'Project requests are currently paused. Email booking@chicagoshots.com with your project details.';
    retry.hidden = next.enabled; retry.textContent = 'Refresh the form'; updateSubmit();
    const restoredFocus = focusedId
      ? form.querySelector(`#${CSS.escape(focusedId)}`)
      : focusedRole && [...activeFields.values()].find(entry => entry.field.role === focusedRole)?.input;
    if (restoredFocus) {
      revealOptional(restoredFocus);
      restoredFocus.focus({ preventScroll: true });
    }
  }
  async function request(options = {}, path = options.method === 'POST' ? '/submissions' : '') {
    const currentController = new AbortController(); controller = currentController;
    const timeout = setTimeout(() => currentController.abort(), 20_000);
    try {
      const response = await fetcher(API + path, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', ...options, signal: currentController.signal });
      const reader = response.body?.getReader?.(); let source = '';
      if (reader) { const decoder = new TextDecoder(); let bytes = 0; for (;;) { const { done, value } = await reader.read(); if (done) break; bytes += value.byteLength; if (bytes > 512 * 1024) { void reader.cancel(); return invalid(); } source += decoder.decode(value, { stream: true }); } source += decoder.decode(); }
      else source = await response.text();
      if (source.length > 512 * 1024) return invalid();
      let raw; try { raw = JSON.parse(source); } catch { return invalid(); }
      if (!response.ok) throw Object.assign(new Error('request_failed'), { status: response.status, code: typeof raw?.code === 'string' ? raw.code : '' });
      return raw;
    } finally { clearTimeout(timeout); if (controller === currentController) controller = null; }
  }
  async function load() {
    if (!mounted || busy || loading) return;
    const fromRetry = doc.activeElement === retry;
    const run = ++generation; loading = true; retry.hidden = true; schemaStatus.textContent = 'Loading the current project questions…'; updateSubmit();
    try {
      const next = parseProjectBookingForm(await request());
      if (!current(run)) return;
      const refreshing = Boolean(published && next.enabled);
      remember();
      if (refreshing) {
        startedAt = Date.now();
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
          refreshTimer = undefined;
          if (mounted) updateSubmit();
        }, MIN_SUBMISSION_AGE_MS);
      }
      render(next);
      message(refreshing ? 'Form refreshed. Review your answers, then send your request.' : '');
      if (fromRetry && doc.activeElement === doc.body) {
        if (next.enabled) {
          heading.tabIndex = -1;
          heading.focus();
        } else retry.focus();
      }
    } catch {
      if (current(run)) {
        schemaStatus.textContent = 'We couldn’t load the current project questions. Your entries are still here. Retry or email booking@chicagoshots.com.';
        retry.hidden = false;
        retry.textContent = 'Retry loading the form';
        if (fromRetry && doc.activeElement === doc.body) retry.focus();
      }
    }
    finally { if (current(run)) { loading = false; updateSubmit(); } }
  }
  async function send(event) {
    event.preventDefault(); if (!mounted || previousReceipt || loading || busy || !published?.enabled || stale || refreshTimer !== undefined) return;
    let answers = collect();
    if (!uncertain) {
      for (const [, entry] of activeFields) { const value = entry.read(); if (!projectBookingAnswerValid(entry.field, value)) { entry.input.setCustomValidity(`Check ${entry.field.label}.`); entry.input.reportValidity(); return; } entry.input.setCustomValidity(''); }
      const start = [...activeFields.values()].find(entry => entry.field.role === 'dateStart'), end = [...activeFields.values()].find(entry => entry.field.role === 'dateEnd');
      if (start?.read() && end?.read() && end.read() < start.read()) { end.input.setCustomValidity('Choose an end date on or after the first project date.'); end.input.reportValidity(); return; }
      if (!form.reportValidity()) return;
      if (new TextEncoder().encode(JSON.stringify(answers)).byteLength > 65536) { message('Your answers are too long to send together. Shorten the details and keep reference links where helpful.', true); return; }
      if (!live) { message('Preview complete. Your project details stayed in this browser and were not sent.'); return; }
      const website = form.querySelector('[name="website"]')?.value || '', signature = projectBookingSignature(published, answers, website);
      if (!attempt || attempt.signature !== signature) {
        const sportsCoverage = projectField?.read() === SPORTS_PROJECT ? coverage : '';
        attempt = {
          signature,
          payload: Object.freeze({
            idempotencyKey: crypto.randomUUID(),
            formId: published.formId,
            formVersion: published.version,
            formDigest: published.digest,
            answers: structuredClone(answers),
            website,
            startedAt,
            attribution: projectBookingAttribution(win.ChicagoShotsMeasurement),
            ...(sportsCoverage ? { sportsCoverage } : {}),
          }),
        };
      }
    }
    const original = attempt, run = ++generation;
    keepPendingReceipt(win, original.payload.idempotencyKey);
    let focusRetry = false;
    busy = true; form.classList.add('is-sending'); form.setAttribute('aria-busy', 'true'); message(uncertain ? 'Checking the original project request…' : 'Sending your project request…');
    const controls = [...form.querySelectorAll('input, select, textarea, button')].map(control => [control, control.disabled]); for (const [control] of controls) control.disabled = true;
    try {
      const receipt = parseProjectBookingReceipt(await request({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(original.payload) }), original.payload.formVersion);
      if (!current(run) || attempt !== original) return;
      const newer = projectBookingSignature(published, collect(), form.querySelector('[name="website"]')?.value || '') !== original.signature;
      const arrangedSportsForm = sportsLayout;
      if (!newer) {
        for (const entry of activeFields.values()) entry.write(undefined);
        previous.clear();
        removed = [];
        applyBusinessCopy();
        arrangeFields();
      }
      forgetPendingReceipt(win, original.payload.idempotencyKey);
      attempt = null; uncertain = false; startedAt = Date.now(); message(`${receipt.message}${newer ? ' Your newer edits are still here; send them separately if needed.' : ''}`);
      if (arrangedSportsForm && !sportsLayout) status.scrollIntoView({ block: 'nearest' });
      win.ChicagoShotsMeasurement?.track?.('inquiry_submit');
    } catch (error) {
      if (!current(run) || attempt !== original) return;
      if (error.status === 400 && error.code === 'PROJECT_BOOKING_INPUT') { forgetPendingReceipt(win, original.payload.idempotencyKey); uncertain = false; message('Check your answers, then try again. Your entries are still here.', true); }
      else if (error.status === 409 && ['PROJECT_BOOKING_EXPIRED', 'PROJECT_BOOKING_CONFLICT', 'PROJECT_BOOKING_PAUSED'].includes(error.code)) {
        const expired = error.code === 'PROJECT_BOOKING_EXPIRED';
        forgetPendingReceipt(win, original.payload.idempotencyKey);
        uncertain = false;
        stale = true;
        message(expired ? 'This form expired while it was open. Refresh it to keep your answers, then send your request.'
          : 'The project questions changed. Review the current form before sending; your answers will be kept where they still apply.', true);
        retry.hidden = false;
        retry.textContent = expired ? 'Refresh the form' : 'Review updated questions';
        focusRetry = expired && (doc.activeElement === doc.body || form.contains(doc.activeElement));
      }
      else { uncertain = true; message('We couldn’t confirm receipt. Check the original request before sending any changes. Your entries are still here.', true); }
    } finally {
      if (current(run)) {
        busy = false;
        for (const [control, disabled] of controls) if (control.isConnected) control.disabled = disabled;
        form.classList.remove('is-sending');
        form.removeAttribute('aria-busy');
        updateSubmit();
        if (focusRetry) retry.focus();
      }
    }
  }
  function chooseProject(event) {
    const value = event.detail?.projectType;
    if (!published) { if (typeof value === 'string') { initialRoles.set('projectType', value); const input = form.elements.namedItem('project_type'); if (input) input.value = value; } return; }
    if (projectField && projectBookingAnswerValid({ ...projectField.field, required: false }, value)) {
      projectField.write(value);
      applyBusinessCopy();
      arrangeFields();
    }
  }
  const onInput = event => { if (event.target?.setCustomValidity) event.target.setCustomValidity(''); };
  const onChange = event => { if (event.target === projectField?.input) { applyBusinessCopy(); arrangeFields(); } };
  const onInvalid = event => { revealOptional(event.target); };
  const onReset = () => { setTimeout(() => { if (mounted) { applyBusinessCopy(); arrangeFields(); } }, 0); };
  const onRetry = () => { if (stale) attempt = null; void load(); };
  form.addEventListener('change', onChange); form.addEventListener('invalid', onInvalid, true); form.addEventListener('reset', onReset);
  form.addEventListener('submit', send); form.addEventListener('input', onInput); form.addEventListener('chicagoshots:project-select', chooseProject); retry.addEventListener('click', onRetry);
  void load();
  return { destroy() { if (!mounted) return; mounted = false; generation++; controller?.abort(); clearTimeout(refreshTimer); form.removeEventListener('submit', send); form.removeEventListener('input', onInput); form.removeEventListener('change', onChange); form.removeEventListener('invalid', onInvalid, true); form.removeEventListener('reset', onReset); form.removeEventListener('chicagoshots:project-select', chooseProject); retry.removeEventListener('click', onRetry); schemaStatus.remove(); retry.remove(); recovery?.panel.remove(); submit.disabled = true; activeFields.clear(); previous.clear(); initialRoles.clear(); attempt = null; removed = []; } };
}
export const projectBookingController = typeof document !== 'undefined' ? mountProjectBooking() : null;
