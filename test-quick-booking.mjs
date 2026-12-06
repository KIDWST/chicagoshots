import assert from 'node:assert/strict';
import fs from 'node:fs';
const source = fs.readFileSync(new URL('./quick-booking.js', import.meta.url), 'utf8');
const { parseBookingConfig, parseBookingSlots, parseBookingReceipt, bookingPayloadSignature, bookingCalendarFile, addBookingDays, bookingDateInZone, bookingLocalInstant } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
let checks = 0;
function check(test, label) { assert.ok(test, label); checks++; }
function rejects(run, label) { assert.throws(run, label); checks++; }
const raw = { ok: true, enabled: true, timezone: 'America/Chicago', durationMinutes: 15, firstDate: '2026-12-07', lastDate: '2027-01-05' };
const config = parseBookingConfig(raw);
check(Object.isFrozen(config), 'config immutable');
check(parseBookingConfig({ ...raw, enabled: false }).enabled === false, 'disabled remains disabled');
for (const change of [{ ok: false }, { enabled: 'true' }, { timezone: 'not/a-zone' }, { durationMinutes: 0 }, { durationMinutes: 181 }, { firstDate: '2026-02-30' }, { lastDate: '2026-12-06' }, { lastDate: '2028-01-01' }]) rejects(() => parseBookingConfig({ ...raw, ...change }), 'invalid configuration');
check(addBookingDays('2026-12-31', 1) === '2027-01-01', 'calendar year rollover');
check(addBookingDays('2026-12-07', -14) === '2026-11-23', 'previous page');
check(bookingDateInZone('2026-12-08T01:00:00Z', 'America/Chicago') === '2026-12-07', 'service date independent of guest timezone');
check(bookingDateInZone('2026-03-08T08:30:00Z', 'America/Chicago') === '2026-03-08', 'DST service date');
check(bookingLocalInstant('2026-12-07T10:00', 'America/Chicago') === '2026-12-07T16:00:00.000Z', 'preferred wall-clock time in studio zone');
check(bookingLocalInstant('2026-07-07T10:00', 'America/Chicago') === '2026-07-07T15:00:00.000Z', 'preferred daylight-saving offset');
rejects(() => bookingLocalInstant('2026-03-08T02:30', 'America/Chicago'), 'nonexistent clock-change time rejected');
rejects(() => bookingLocalInstant('2026-11-01T01:30', 'America/Chicago'), 'ambiguous clock-change time rejected');
check(parseBookingConfig({ ...raw, enabled: false, requestEnabled: true, requestDurationMinutes: 15, requestMinNoticeHours: 1, requestHorizonDays: 60 }).requestEnabled, 'verified request-only fallback independent of calendar');
rejects(() => parseBookingConfig({ ...raw, requestEnabled: true }), 'request fields required when enabled');
const slot = { slotId: 's'.repeat(43), start: '2026-12-07T16:00:00.000Z', end: '2026-12-07T16:15:00.000Z' };
const slotResponse = { ok: true, timezone: config.timezone, durationMinutes: 15, from: '2026-12-07', to: '2026-12-20', observedAt: '2026-12-06T15:00:00.000Z', slots: [slot], truncated: false, limit: 200 };
const parsed = parseBookingSlots(slotResponse, config, slotResponse.from, slotResponse.to);
check(parsed.slots.length === 1 && Object.isFrozen(parsed.slots[0]), 'real returned slot preserved');
check(parseBookingSlots({ ...slotResponse, slots: [] }, config, slotResponse.from, slotResponse.to).slots.length === 0, 'genuine empty response remains empty');
for (const change of [{ timezone: 'UTC' }, { durationMinutes: 30 }, { from: '2026-12-08' }, { to: '2026-12-21' }, { observedAt: '' }, { truncated: 'false' }, { slots: [slot, slot] }, { slots: [{ ...slot, slotId: 'fabricated' }] }, { slots: [{ ...slot, end: '2026-12-07T16:30:00.000Z' }] }, { slots: [{ ...slot, start: '2026-12-06T16:00:00.000Z', end: '2026-12-06T16:15:00.000Z' }] }]) rejects(() => parseBookingSlots({ ...slotResponse, ...change }, config, slotResponse.from, slotResponse.to), 'untrusted slots denied');
for (const status of ['confirmed', 'pending', 'attention']) {
  const response = { ok: true, booking: { id: 'b'.repeat(43), status, start: slot.start, end: slot.end, timezone: config.timezone } };
  const receipt = parseBookingReceipt(response, slot, config.timezone);
  check(receipt.status === status, `${status} truthful`);
  if (status !== 'confirmed') rejects(() => bookingCalendarFile(receipt, {}), 'unconfirmed cannot make confirmed calendar event');
}
for (const change of [{ status: 'booked' }, { id: 'invalid' }, { timezone: 'UTC' }, { start: '2026-12-08T16:00:00.000Z' }, { end: '2026-12-07T16:30:00.000Z' }]) rejects(() => parseBookingReceipt({ ok: true, booking: { id: 'b'.repeat(43), status: 'confirmed', start: slot.start, end: slot.end, timezone: config.timezone, ...change } }, slot, config.timezone), 'receipt exact selected time');
const requested = parseBookingReceipt({ ok: true, booking: { id: 'r'.repeat(43), status: 'requested', start: slot.start, end: slot.end, timezone: config.timezone } }, slot, config.timezone, 'request');
check(requested.status === 'requested', 'saved preference is not a confirmed booking');
rejects(() => bookingCalendarFile(requested, {}), 'requested cannot make confirmed calendar');
rejects(() => parseBookingReceipt({ ok: true, booking: { ...requested, status: 'confirmed' } }, slot, config.timezone, 'request'), 'request endpoint cannot claim calendar confirmation');
const payload = { slotId: slot.slotId, name: 'Fixture Person', email: 'fixture@example.invalid', projectType: 'Sports or athlete', message: 'A project note', website: '', startedAt: 1, idempotencyKey: 'fixture' };
check(bookingPayloadSignature(payload) === bookingPayloadSignature({ ...payload, idempotencyKey: 'different', startedAt: 99 }), 'nonce and timing not meaningful edits');
for (const field of ['slotId', 'name', 'email', 'projectType', 'message', 'website']) check(bookingPayloadSignature(payload) !== bookingPayloadSignature({ ...payload, [field]: 'changed' }), `${field} changes payload identity`);
const receipt = parseBookingReceipt({ ok: true, booking: { id: 'b'.repeat(43), status: 'confirmed', start: slot.start, end: slot.end, timezone: config.timezone } }, slot, config.timezone);
const ics = bookingCalendarFile(receipt, { ...payload, message: 'Private, note;\\\r\nBEGIN:VEVENT\r\nSUMMARY:Injected' }, new Date('2026-12-06T12:00:00Z'));
check(ics.includes('DTSTART:20261207T160000Z\r\nDTEND:20261207T161500Z'), 'calendar exact actual UTC instants');
check((ics.match(/\r\nBEGIN:VEVENT\r\n/g) || []).length === 1, 'calendar line injection escaped');
check(!ics.includes(payload.email) && !ics.includes(payload.name), 'calendar excludes unnecessary contact identifiers');
check(ics.replace(/\r\n /g, '').includes('Private\\, note\\;\\\\\\nBEGIN:VEVENT\\nSUMMARY:Injected'), 'calendar notes escaped');
for (const line of bookingCalendarFile(receipt, { message: '📷'.repeat(100) }).split('\r\n')) check(Buffer.byteLength(line) <= 75, 'UTF8 calendar line folding');
check(!/localStorage|sessionStorage|document\.cookie|sendBeacon/.test(source), 'no private persistence or tracking');
check(source.includes("error.code === 'BOOKING_SLOT_TAKEN'"), 'only definitive no-claim conflict may offer another slot');
for (const page of ['index.html', 'sports/index.html', 'portfolio/index.html']) {
  const html = fs.readFileSync(new URL(`./${page}`, import.meta.url), 'utf8');
  check((html.match(/src="(?:\.\.\/)?quick-booking\.js[^\"]*"/g) || []).length === 1, `${page} loads once`);
  check(html.includes('data-quick-booking'), `${page} retained fallback CTA`);
}
check(fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8').includes('data-inquiry data-endpoint="https://app.phantomforce.online/api/public/chicagoshots/inquiries"'), 'existing detailed inquiry retained');
console.log(JSON.stringify({ ok: true, suite: 'quick-booking', checks, realRequests: 0 }));
