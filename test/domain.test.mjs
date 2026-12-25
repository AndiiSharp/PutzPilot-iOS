import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src-web/domain.js';
import * as S from '../src-web/store.js';
import * as D from '../src-web/data.js';

const now = new Date(2026, 11, 23, 12).getTime(); // Mittwoch
const task = (id, minutes, over, interval = 7, priority = 'Normal') => ({ id, title: 'T' + id, intervalDays: interval, estimatedMinutes: minutes, priority, lastDoneAt: now - (interval + over) * L.DAY });
const done = (at, min = 10) => ({ completedAt: at, durationMinutes: min });
const fresh = (names = ['A', 'B']) => { const s = S.empty(); S.createHousehold(s, D.householdTemplates[0].id, 'Zuhause', names, now); return s; };

test('Dringlichkeit und Frische', () => {
  assert.equal(L.evaluate(task(1, 5, 3), now).urgency, 'OVERDUE'); assert.equal(L.evaluate(task(1, 5, 0), now).urgency, 'TODAY');
  const f = L.evaluate(task(1, 5, -6), now); assert.equal(f.urgency, 'FRESH'); assert.equal(f.fresh, 86);
});
test('Tagesplan füllt das Budget mit dem Dringendsten', () => {
  const st = [task(1, 20, 0), task(2, 20, 7), task(3, 10, 3)].map((t) => L.evaluate(t, now)), p = L.dayPlan(st, [], 30, now);
  assert.deepEqual(p.picked.map((s) => s.task.id), [2, 3]); assert.equal(p.later, 1);
  const q = L.dayPlan([L.evaluate(task(1, 20, 2), now)], [done(now - 1000, 20)], 30, now); assert.equal(q.picked.length, 0); assert.equal(q.doneMin, 20);
  assert.equal(L.dayPlan([L.evaluate(task(1, 60, 2), now)], [], 15, now).picked.length, 1);
});
test('Verschieben macht morgen fällig, Pause friert ein', () => {
  for (const i of [1, 2, 7, 90]) assert.ok(Math.abs(L.evaluate({ intervalDays: i, lastDoneAt: L.snoozed(i, 1, now) }, now).until - 1) < 1e-6);
  const since = now - 10 * L.DAY; assert.equal(L.afterPause(since - 3 * L.DAY, since, now), now - 3 * L.DAY); assert.equal(L.afterPause(since + 5, since, now), now); assert.equal(L.afterPause(0, since, now), 0);
});
test('Serie zählt Ortstage, auch über Zeitumstellung', () => {
  const at = (m, d, h) => new Date(2026, m, d, h, 30).getTime();
  assert.equal(L.streak([done(at(11, 23, 0)), done(at(11, 22, 23))], now), 2); assert.equal(L.streak([done(at(11, 20, 9))], now), 0);
  assert.equal(L.streak([done(at(9, 24, 9)), done(at(9, 25, 9)), done(at(9, 26, 9))], at(9, 26, 20)), 3);
});
test('Heatmap endet in dieser Woche', () => {
  const m = L.heatmap([done(now), done(now)], now); assert.equal(m.length, 12); assert.equal(m[11][2].count, 2); assert.equal(m[11][2].future, false); assert.equal(m[11][3].future, true);
});
test('Haushalt anlegen, erledigen, zurücknehmen', () => {
  const s = fresh(), h = S.active(s); assert.equal(h.members.length, 2); assert.ok(h.tasks.length >= 8); assert.equal(new Set(S.LISTS.flatMap((k) => s[k].map((x) => x.id))).size, S.LISTS.reduce((a, k) => a + s[k].length, 0));
  const before = S.exportJson({ ...s, nextId: 0 }, 1), t = h.tasks[0], undo = S.complete(s, t.id, now);
  assert.equal(t.lastDoneAt, now); assert.equal(t.assignedMemberId, h.members[1].id); assert.equal(h.members[0].totalPoints, t.difficultyPoints); undo(); assert.equal(S.exportJson({ ...s, nextId: 0 }, 1), before);
});
test('Pause verändert die Frische nicht', () => {
  const s = fresh(), id = s.tasks[3].id, a = L.evaluate(s.tasks[3], now).elapsed; S.setPaused(s, true, now); S.setPaused(s, false, now + 9 * L.DAY);
  assert.ok(Math.abs(L.evaluate(s.tasks.find((t) => t.id === id), now + 9 * L.DAY).elapsed - a) < 1e-6); assert.equal(s.settings.pausedSince, 0);
});
test('Raum und Person entfernen lässt nichts verwaist zurück', () => {
  const s = fresh(), r = s.rooms[0].id, m = s.members[0].id; S.removeRoom(s, r); S.removeMember(s, m);
  assert.ok(s.tasks.every((t) => t.roomId !== r && t.assignedMemberId === s.members[0].id));
});
test('Sicherung: Rundreise, Android-Format, Ablehnung', () => {
  const s = fresh(); S.complete(s, s.tasks[0].id, now); s.settings.lock = true; const b = S.importJson(S.exportJson(s));
  assert.deepEqual(b.tasks, s.tasks); assert.deepEqual(b.completions, s.completions); assert.equal(b.settings.lock, false); assert.ok(b.nextId > Math.max(...b.completions.map((c) => c.id)));
  const a = S.importJson(JSON.stringify({ appName: 'PutzPilot', formatVersion: 1, households: [{ id: 7, name: 'WG' }], tasks: [{ id: 9, householdId: 7, roomId: 1, title: 'X', intervalDays: '3' }] })); assert.equal(a.settings.activeHouseholdId, 7); assert.equal(a.tasks[0].intervalDays, 3); assert.equal(a.settings.onboarded, true);
  assert.throws(() => S.importJson('x')); assert.throws(() => S.importJson('{}')); assert.throws(() => S.importJson('{"appName":"PutzPilot","households":[]}'));
});
test('Speichern und Laden, defekter Speicher', () => {
  const m = {}, st = { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; }, removeItem: (k) => { delete m[k]; } }, s = fresh(); S.save(s, st); assert.deepEqual(S.load(st).tasks, s.tasks);
  m[Object.keys(m)[0]] = '{kaputt'; assert.equal(S.load(st).settings.onboarded, false);
});
test('Bericht und Meilensteine bleiben in Grenzen', () => {
  const s = fresh(), h = S.active(s), r = L.report(h, now); for (const k of ['score', 'roomScore', 'routine', 'laundry', 'supply', 'fair']) assert.ok(r[k] >= 0 && r[k] <= 100, k);
  assert.equal(L.milestones(h, r).filter((m) => m.ok).length, 0); assert.equal(L.fairness([{ totalPoints: 200 }, { totalPoints: 10 }]) < 50, true);
});
test('Die erste Erledigung senkt den Frische-Wert nicht', () => {
  for (const t of D.householdTemplates) { const s = S.empty(); S.createHousehold(s, t.id, '', ['A', 'B'], now); const a = L.report(S.active(s), now).score; S.complete(s, S.active(s).tasks[0].id, now); const b = L.report(S.active(s), now).score; assert.ok(b >= a, `${t.id}: ${a} -> ${b}`); }
});
test('Rechner wie in der Android-App', () => {
  assert.equal(L.detergent(14, 4.5, 'Normal', false).ml, 60); assert.equal(L.detergent(20, 4.5, 'Stark', false).ml, 108); assert.match(L.descaler('Wasserkocher', 10, true).amount, /^20 g/);
  const c = L.cycleCost('Waschmaschine', 'Baumwolle 60 °C', 4, 35, 4.5); assert.equal(c.perCycle, 0.94); assert.ok(c.saving > 0); assert.equal(L.cycleCost('Waschmaschine', 'Eco 40–60', 4, 35, 4.5).saving, 0);
  for (const id of Object.keys(L.RECIPES)) assert.equal(L.recipe(id, 500).ingredients.length, 3);
  for (const m of D.materials) for (const x of D.soilLevels) assert.ok(L.washProgram(m, 'Weiß', x).temp >= 30);
});
test('Etiketten lesen', () => {
  const r = L.parseLabel('95 % Baumwolle\n5% Elasthan\n40°C\nNicht bleichen'); assert.equal(r.kind, 'Pflegeetikett'); assert.deepEqual(r.facts, ['Höchstens 40 °C', '95 % Baumwolle', '5 % Elasthan', 'Nicht bleichen']);
  const p = L.parseLabel('Hygiene-Reiniger\nGefahr\nEnthält Natriumhypochlorit'); assert.equal(p.kind, 'Putzmittel'); assert.equal(p.facts.length, 2);
});
test('CSV entschärft Formeln', () => { const c = L.toCsv([{ completedAt: now, taskTitle: '=1+1"', roomName: 'Bad', memberName: 'A', durationMinutes: 5, pointsEarned: 3 }]); assert.match(c, /"'=1\+1"""/); });
