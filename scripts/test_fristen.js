// node scripts/test_fristen.js — prüft Fristen-Logik gegen feste Beispielverträge
const assert = require('assert'), F = require('../js/fristen.js');
const pl = (name, sal, o) => ({ name, signed_via: 'LBR', bird: 'Full', notes: '2020', qo: null, flags: null, ...Object.fromEntries(sal.map((v, i) => ['sal_' + (26 + i), v])), ...o });
const players = [
  pl('QO', [5e6], { signed_via: '1st Round Pick', qo: 9e6, notes: '2023' }),
  pl('Rookie', [3e6, 3e6, 4e6, 5e6], { signed_via: '1st Round Pick', qo: 9e6, notes: '2026.0', flags: { 28: 'TO', 29: 'TO' } }),
  pl('Ext', [3e6, 4e6], { signed_via: '1st Round Pick', qo: 9e6, notes: '2024' }),
  pl('Option', [3e6, 4e6], { flags: { 27: 'TO' } }), pl('Spieler', [3e6, 4e6], { flags: { 27: 'PO' } }),
  pl('Neu', [2e6, 2e6, 2e6], { signed_via: '3y 2RE', notes: '2026.0', flags: { 27: 'NG', 28: 'NG' } }),
  pl('Alt', [2e6, 2e6], { signed_via: '3y 2RE', notes: '2025.0', flags: { 27: 'NG' } }),
  pl('Ende', [2e6], { signed_via: '2y 2RE', notes: '2025.0', bird: 'Early' }), pl('Veteran', [9e6], { notes: '2024' }),
];
const cba = { cap: 165e6, tax: 200e6, apron1: 209e6, apron2: 222e6, mle: 15e6, mini_mle: 6e6, vet_min_1y: 2e6 };
const team = (sal, x) => ({ name: 'Test City Team', total_salary: sal, players, exceptions: { tpes: [], mle_left: 6e6, mle_type: 'Taxpayer MLE', ...x }, finances: {} });
const data = { cba, teams: { A: team(210e6) } };
const at = (d, id) => F.build(data, null, d, ['A']).find(x => x.id.startsWith(id));
const jan = new Date(2027, 0, 1), names = x => x.rows.map(r => r.name).join();
const check = (id, date, who, est) => { const x = at(jan, id); assert(x, id); assert.equal(x.date, date, id); assert.equal(names(x), who, id); assert.equal(x.est, est, id); };
check('ngy1-', '2027-01-10', 'Neu', false);
check('deadline', '2027-02-11', 'QO,Ende,Veteran', false);
check('to-', '2027-06-29', 'Option', true);
check('qo-', '2027-06-29', 'QO', true);
check('qoask-', '2027-06-29', 'Ende', true);
check('ngVet-', '2027-07-20', 'Alt', true);
check('ngY2-', '2027-10-20', 'Neu', true);
check('ro-', '2027-10-20', 'Rookie', true);
check('ext-', '2027-10-20', 'Ext', true);
assert.equal(at(jan, 'po-').todo, false);
// im Juli dürfen die offenen Sommer- und Herbstfristen nicht verschwinden
for (const d of [new Date(2027, 6, 5), new Date(2027, 9, 19)]) assert.equal(at(d, 'ro-').date, '2027-10-20');
assert.equal(at(new Date(2027, 6, 5), 'fa-').date, '2027-08-03');
// neuer Liga-Kalender im Sheet: Sommertermine sind dann bestätigt
data.calendar = { season: 2027, events: [{ md: '06-28', text: 'Deadline for Team Options and Qualifying Offers' }] };
assert.deepEqual([at(jan, 'to-').date, at(jan, 'to-').est], ['2027-06-28', false]);
delete data.calendar;
// Geld
const ok = (d, h) => F.money(d, 'A').can.find(c => c.h.startsWith(h)).ok;
assert.equal(F.money(data, 'A').zone, 2); assert.equal(ok(data, 'Freie'), 'no'); assert.equal(ok(data, 'Mid'), 'yes');
assert.equal(ok({ cba, teams: { A: team(221e6) } }, 'Mid'), 'no');
assert.equal(ok({ cba, teams: { A: team(150e6) } }, 'Freie'), 'yes');
assert.equal(F.nextMonday(new Date(2027, 0, 4)), '2027-01-04'); assert.equal(F.nextMonday(jan), '2027-01-04');
const cal = F.ics([at(jan, 'to-')], t => t, '20270101T000000Z');
assert(cal.includes('DTSTART;VALUE=DATE:20270629') && cal.includes('DTEND;VALUE=DATE:20270630') && cal.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
console.log('Fristen: alles in Ordnung');
