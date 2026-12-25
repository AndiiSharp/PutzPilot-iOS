// Speicher auf dem Gerät. Feldnamen wie in der Android-App, damit deren JSON-Export direkt eingelesen werden kann.
import { householdTemplates, taskTemplates, templates as supplyTemplates, packs } from './data.js';
import { DAY, afterPause, nextMember, snoozed } from './domain.js';

const KEY = 'putzpilot.state.v2';
export const LISTS = ['households', 'members', 'rooms', 'tasks', 'completions', 'laundryLoads', 'supplies', 'seasonalItems', 'photos'];
export const defaults = () => ({ onboarded: false, activeHouseholdId: 0, budget: 30, pausedSince: 0, theme: 'auto', color: 'minze', haptics: true, lock: false, remind: false, remindHour: 18, dh: 14, cent: 35, water: 4.5, sprint: 15, timer: null });
export function empty() { const s = { nextId: 1, settings: defaults() }; for (const k of LISTS) s[k] = []; return s; }

export function normalize(p) {
  const s = empty(); s.settings = { ...s.settings, ...(p.settings || {}) };
  for (const k of LISTS) s[k] = Array.isArray(p[k]) ? p[k].filter((x) => x && typeof x === 'object') : [];
  const num = (o, k, d) => { const v = Number(o[k]); o[k] = Number.isFinite(v) ? v : d; };
  for (const t of s.tasks) { num(t, 'intervalDays', 7); num(t, 'estimatedMinutes', 15); num(t, 'difficultyPoints', 10); num(t, 'lastDoneAt', 0); t.title = String(t.title ?? 'Aufgabe'); }
  for (const c of s.completions) { num(c, 'completedAt', 0); num(c, 'durationMinutes', 0); num(c, 'pointsEarned', 0); }
  for (const m of s.members) { num(m, 'totalPoints', 0); num(m, 'lastActiveAt', 0); if (!/^#[0-9a-f]{6}$/i.test(m.avatarColorHex)) m.avatarColorHex = '#0284C7'; }
  for (const x of s.supplies) num(x, 'fillPercent', 0);
  for (const l of s.laundryLoads) { num(l, 'startedAt', 0); num(l, 'temperatureC', 40); num(l, 'durationMinutes', 0); }
  let max = 0; for (const k of LISTS) for (const x of s[k]) { num(x, 'id', 0); max = Math.max(max, x.id); }
  s.nextId = Math.max(Number(p.nextId) || 1, max + 1);
  if (!s.households.some((h) => h.id === s.settings.activeHouseholdId)) s.settings.activeHouseholdId = s.households[0]?.id || 0;
  s.settings.onboarded = s.households.length > 0;
  return s;
}
export function load(storage = localStorage) { try { const raw = storage.getItem(KEY); return raw ? normalize(JSON.parse(raw)) : empty(); } catch { return empty(); } }
export const save = (s, storage = localStorage) => storage.setItem(KEY, JSON.stringify(s));
export const wipe = (storage = localStorage) => storage.removeItem(KEY);
export const newId = (s) => s.nextId++;

/** Sicht auf den gewählten Haushalt. */
export function active(s) {
  const id = s.settings.activeHouseholdId, o = { info: s.households.find((h) => h.id === id) };
  for (const k of LISTS) if (k !== 'households') o[k] = s[k].filter((x) => x.householdId === id);
  return o;
}

export function createHousehold(s, templateId, name, names, now = Date.now()) {
  const t = householdTemplates.find((x) => x.id === templateId) || householdTemplates[0], householdId = newId(s), colors = ['#0F9F8F', '#E07A3F', '#5B6EE1', '#C2417C', '#7A9A2E', '#8B5CF6'];
  s.households.push({ id: householdId, name: name || t.title, type: t.title, areaSqm: t.areaSqm, waterHardnessDh: s.settings.dh, notes: '', createdAt: now });
  const people = names?.length ? names : t.defaultMembers.map((m) => m[0]);
  const ids = people.map((n, i) => { const id = newId(s); s.members.push({ id, householdId, name: n, avatarColorHex: colors[i % colors.length], roleLabel: i ? 'Mitglied' : 'Hauptperson', weeklyMinutesTarget: 90, totalPoints: 0, currentStreakDays: 0, lastActiveAt: 0 }); return id; });
  let turn = 0;
  t.defaultRooms.forEach(([rn, type], i) => {
    const roomId = newId(s); s.rooms.push({ id: roomId, householdId, name: rn, roomType: type, floorLabel: 'EG', sortOrder: i, notes: '' });
    taskTemplates.filter((x) => x.roomType === type).slice(0, 4).forEach((x, k) => addTask(s, householdId, { roomId, title: x.title, description: x.description, intervalDays: x.intervalDays, estimatedMinutes: x.estimatedMinutes, difficultyPoints: x.difficultyPoints, priority: x.priority, suggestedSupply: x.suggestedSupply, assignedMemberId: ids[turn++ % ids.length], rotateOnComplete: ids.length > 1, lastDoneAt: now - Math.floor(x.intervalDays * (0.4 + k * 0.2)) * DAY }));
  });
  supplyTemplates.slice(0, 5).forEach((x) => s.supplies.push({ id: newId(s), householdId, name: x.name, category: x.category, fillPercent: 80, volumeMl: x.volumeMl, isEcoHomeRemedy: x.isEcoHomeRemedy, phNote: x.phNote, dosageHint: x.dosageHint, hazardWarning: x.hazardWarning, storageLocation: 'Putzschrank', isArchived: false, updatedAt: now }));
  packs.forEach((p) => p.items.forEach((i) => s.seasonalItems.push({ id: newId(s), householdId, packId: p.id, packTitle: p.title, itemTitle: i.title, roomHint: i.roomHint, estimatedMinutes: i.estimatedMinutes, isDone: false, completedAt: null })));
  s.settings.activeHouseholdId = householdId; s.settings.onboarded = true;
  return householdId;
}
export function addTask(s, householdId, t) {
  const n = { id: newId(s), householdId, description: '', intervalDays: 7, estimatedMinutes: 15, difficultyPoints: 10, priority: 'Normal', assignedMemberId: null, rotateOnComplete: false, suggestedSupply: '', lastDoneAt: 0, isArchived: false, createdAt: Date.now(), ...t };
  s.tasks.push(n); return n;
}

/** Erledigt eine Aufgabe und liefert die Funktion zum Zurücknehmen. */
export function complete(s, taskId, now = Date.now(), memberId) {
  const task = s.tasks.find((t) => t.id === taskId), h = active(s); if (!task) return null;
  const member = h.members.find((m) => m.id === (memberId ?? task.assignedMemberId)) || h.members[0], before = { ...task }, mBefore = member && { ...member };
  const c = { id: newId(s), householdId: task.householdId, taskId, taskTitle: task.title, roomName: s.rooms.find((r) => r.id === task.roomId)?.name || 'Allgemein', memberId: member?.id ?? null, memberName: member?.name || 'Alle', completedAt: now, durationMinutes: task.estimatedMinutes, pointsEarned: task.difficultyPoints, note: '' };
  s.completions.push(c);
  if (member) { member.totalPoints += task.difficultyPoints; member.lastActiveAt = now; }
  task.lastDoneAt = now; if (task.rotateOnComplete && h.members.length > 1) task.assignedMemberId = nextMember(h.members, member?.id)?.id ?? task.assignedMemberId;
  return () => { s.completions = s.completions.filter((x) => x.id !== c.id); Object.assign(task, before); if (member) { member.totalPoints = mBefore.totalPoints; member.lastActiveAt = mBefore.lastActiveAt; } };
}
export function snooze(s, taskId, now = Date.now()) { const t = s.tasks.find((x) => x.id === taskId), old = t.lastDoneAt; t.lastDoneAt = snoozed(t.intervalDays, 1, now); return () => { t.lastDoneAt = old; }; }
export function setPaused(s, on, now = Date.now()) {
  const since = s.settings.pausedSince;
  if (on && !since) s.settings.pausedSince = now;
  if (!on && since) { for (const t of s.tasks) t.lastDoneAt = afterPause(t.lastDoneAt, since, now); s.settings.pausedSince = 0; }
}
export function removeRoom(s, id) { s.rooms = s.rooms.filter((r) => r.id !== id); s.tasks = s.tasks.filter((t) => t.roomId !== id); }
export function removeMember(s, id) { s.members = s.members.filter((m) => m.id !== id); const next = active(s).members[0]?.id ?? null; for (const t of s.tasks) if (t.assignedMemberId === id) t.assignedMemberId = next; }

export function exportJson(s, now = Date.now()) {
  const o = { formatVersion: 1, exportedAt: now, appName: 'PutzPilot' }; for (const k of LISTS) o[k] = s[k]; o.trash = [];
  o.photos = s.photos.map((p) => ({ ...p, filePath: '' })); o.settings = { ...s.settings, lock: false, timer: null };
  return JSON.stringify(o);
}
export function importJson(text) {
  let p; try { p = JSON.parse(String(text).replace(/^\ufeff/, '')); } catch { throw new Error('Das ist keine gültige Sicherungsdatei.'); }
  if (p?.appName !== 'PutzPilot' || !Array.isArray(p.households) || !p.households.length) throw new Error('In dieser Datei sind keine PutzPilot-Daten.');
  return normalize(p);
}
