// Reine Logik ohne Oberfläche. Rechenregeln entsprechen der Android-Fassung.
export const DAY = 86400000;
export const URGENCY = { OVERDUE: ['Überfällig', 0], TODAY: ['Heute fällig', 1], SOON: ['Bald fällig', 2], FRESH: ['Frisch', 3] };
export const BUDGETS = [15, 30, 45, 60, 90];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r2 = (v) => Math.round(v * 100) / 100;
const sum = (l, f) => l.reduce((a, x) => a + f(x), 0);

/** Kalendertag in Ortszeit als fortlaufende Zahl (sommerzeitfest). */
export function dayIndex(ms) { const d = new Date(ms); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); }

export function evaluate(task, now) {
  const interval = Math.max(1, task.intervalDays);
  const elapsed = task.lastDoneAt <= 0 ? interval * 0.95 : Math.max(0, (now - task.lastDoneAt) / DAY);
  const until = interval - elapsed;
  const urgency = until < -0.15 ? 'OVERDUE' : until <= 0.6 ? 'TODAY' : until <= Math.max(1.5, interval * 0.25) ? 'SOON' : 'FRESH';
  return { task, fresh: clamp(Math.round((1 - elapsed / interval) * 100), 0, 100), elapsed, until, urgency };
}
export const isDue = (s) => s.urgency === 'OVERDUE' || s.urgency === 'TODAY';

export function fairness(members) {
  if (members.length <= 1) return 100;
  // Startguthaben: Die ersten erledigten Aufgaben sollen den Ausgleich nicht sofort abstürzen lassen.
  const p = members.map((m) => Math.max(0, m.totalPoints) + 40), total = sum(p, (x) => x);
  const avg = total / p.length, dev = sum(p, (x) => Math.abs(x - avg)) / p.length;
  return clamp(Math.round((1 - clamp(dev / avg, 0, 1) * 0.85) * 100), 15, 100);
}
export function nextMember(members, currentId) {
  if (members.length <= 1) return members[0] || null;
  return members.filter((m) => m.id !== currentId).sort((a, b) => a.totalPoints - b.totalPoints || a.lastActiveAt - b.lastActiveAt || a.id - b.id)[0];
}
export function streak(completions, now) {
  const days = new Set(completions.map((c) => dayIndex(c.completedAt))), today = dayIndex(now);
  let d = days.has(today) ? today : today - 1, n = 0;
  while (days.has(d)) { n++; d--; }
  return n;
}

export function report(h, now) {
  const statuses = h.tasks.filter((t) => !t.isArchived).map((t) => evaluate(t, now)).sort((a, b) => URGENCY[a.urgency][1] - URGENCY[b.urgency][1] || a.fresh - b.fresh);
  const avg = (l) => (l.length ? Math.round(sum(l, (s) => s.fresh) / l.length) : 100);
  const rooms = h.rooms.map((room) => { const l = statuses.filter((s) => s.task.roomId === room.id); return { room, fresh: avg(l), count: l.length, due: l.filter(isDue).length }; }).sort((a, b) => a.fresh - b.fresh);
  const st = streak(h.completions, now), week = h.completions.filter((c) => now - c.completedAt <= 7 * DAY).length;
  const routine = Math.min(100, (statuses.length ? 25 : 85) + week * 8 + st * 6);
  const eco = h.laundryLoads.length ? h.laundryLoads.filter((l) => l.ecoMode || l.temperatureC <= 40).length / h.laundryLoads.length : 0.85;
  const laundry = clamp(55 + Math.min(25, h.laundryLoads.filter((l) => now - l.startedAt <= 14 * DAY).length * 6) + Math.round(eco * 20), 30, 100);
  const fair = fairness(h.members), low = h.supplies.filter((s) => !s.isArchived && s.fillPercent <= 20).length;
  const supply = clamp(Math.round(fair * 0.65 + (100 - Math.min(35, low * 10)) * 0.35), 0, 100);
  const roomScore = avg(statuses), score = clamp(Math.round(roomScore * 0.45 + routine * 0.25 + laundry * 0.15 + supply * 0.15), 0, 100);
  const label = score >= 88 ? 'Strahlend frisch' : score >= 72 ? 'Gut im Rhythmus' : score >= 54 ? 'Kleine Auffrischung fällig' : score >= 35 ? 'Putz-Sprint empfohlen' : 'Großer Neustart nötig';
  return { score, label, roomScore, routine, laundry, supply, fair, streak: st, eco: Math.round(eco * 100), low, statuses, rooms, overdue: statuses.filter((s) => s.urgency === 'OVERDUE').length, today: statuses.filter((s) => s.urgency === 'TODAY').length };
}

/** Die dringendsten fälligen Aufgaben, die in das Zeitbudget des Tages passen. */
export function dayPlan(statuses, completions, budget, now) {
  const t = dayIndex(now), done = completions.filter((c) => dayIndex(c.completedAt) === t), doneMin = sum(done, (c) => c.durationMinutes);
  const weight = { Hoch: 1.3, Niedrig: 0.8 }, urg = (s) => (s.elapsed / Math.max(1, s.task.intervalDays)) * (weight[s.task.priority] || 1);
  const due = statuses.filter(isDue).sort((a, b) => urg(b) - urg(a)), picked = [];
  let left = Math.max(0, budget - doneMin);
  for (const s of due) if (s.task.estimatedMinutes <= left) { picked.push(s); left -= s.task.estimatedMinutes; }
  if (!picked.length && !done.length && due.length) picked.push(due[0]);
  return { budget, doneMin, doneCount: done.length, picked, later: due.length - picked.length, progress: clamp(doneMin / budget, 0, 1) };
}
/** Wochen von Montag bis Sonntag, älteste zuerst. */
export function heatmap(completions, now, weeks = 12) {
  const today = dayIndex(now), counts = {}; for (const c of completions) { const d = dayIndex(c.completedAt); counts[d] = (counts[d] || 0) + 1; }
  const monday = today - ((new Date(now).getDay() + 6) % 7) - (weeks - 1) * 7;
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => { const i = monday + w * 7 + d; return { day: i, count: counts[i] || 0, future: i > today }; }));
}
export const snoozed = (interval, days, now) => now - (Math.max(1, interval) - days) * DAY;
export const afterPause = (last, since, now) => (last <= 0 ? last : last >= since ? now : last + (now - since));

/** Zahl fälliger Aufgaben zu einem späteren Zeitpunkt, für Erinnerungen. */
export const dueCountAt = (tasks, at) => tasks.filter((t) => !t.isArchived && isDue(evaluate(t, at))).length;

export function milestones(h, rep) {
  const n = h.completions.length, w = h.laundryLoads.length, s = h.seasonalItems.filter((x) => x.isDone).length;
  const m = (icon, title, text, v, goal) => ({ icon, title, text, v: Math.min(v, goal), goal, ok: v >= goal });
  return [m('✨', 'Erster Glanz', 'Erste Aufgabe erledigt', n, 1), m('🔥', '7-Tage-Rhythmus', '7 Tage in Folge aktiv', rep.streak, 7), m('🚀', 'Fleißiger Pilot', '25 Aufgaben erledigt', n, 25), m('🧺', 'Wäsche-Kapitän', '5 Waschgänge erfasst', w, 5),
    m('🌱', 'Eco-Waschprofi', '75 % sparsame Wäschen', w ? rep.eco : 0, 75), m('⚖️', 'Fairness-Held', '80 % Ausgleich im Team', h.members.length > 1 && n ? rep.fair : 0, 80), m('🍂', 'Saison-Champion', '5 Saison-Punkte erledigt', s, 5), m('🏆', '100er-Legende', '100 Aufgaben erledigt', n, 100)];
}

// ---- Rechner ----
const band = (dh) => (dh < 8.4 ? 0 : dh <= 14 ? 1 : 2);
export function detergent(dhIn, kgIn, soil, powder) {
  const b = band(clamp(dhIn, 1, 40)), kg = clamp(kgIn, 1, 12);
  const ml = clamp(Math.round([45, 60, 80][b] * ({ Leicht: 0.8, Stark: 1.35 }[soil] || 1) * clamp(kg / 4.5, 0.5, 2) * (powder ? 1.15 : 1)), 20, 220);
  return { band: ['Weich', 'Mittel', 'Hart'][b], ml, grams: Math.round(ml * (powder ? 0.72 : 1.04)), cost: r2((ml / 60) * 0.22) };
}
export function descaler(appliance, dhIn, citric) {
  const f = [0.8, 1, 1.35][band(clamp(dhIn, 1, 40))], water = { Kaffeemaschine: 1000, Waschmaschine: 2000 }[appliance] || 500;
  if (citric) { const g = Math.max(10, Math.round((water / 500) * 20 * f)); return { amount: `${g} g Zitronensäure in ${water} ml Wasser`, minutes: appliance === 'Waschmaschine' ? 60 : 25, note: 'Nicht über 60 °C erhitzen, sonst bilden sich harte Krusten. Danach zweimal klar spülen. Herstellerangaben gehen vor.' }; }
  return { amount: `${Math.max(40, Math.round((water / 500) * 80 * f))} ml Essigessenz (25 %) in ${water} ml Wasser`, minutes: 20, note: 'Nicht für empfindliche Dichtungen, Marmor oder Naturstein. Niemals mit Chlorreiniger mischen.' };
}
export const PROGRAMS = {
  Waschmaschine: { 'Eco 40–60': [0.65, 44, 0.22], 'Baumwolle 30 °C': [0.45, 48, 0.22], 'Baumwolle 40 °C': [0.75, 50, 0.22], 'Baumwolle 60 °C': [1.3, 52, 0.25], 'Kochwäsche 90 °C': [1.9, 58, 0.25] },
  Geschirrspüler: { 'Eco 50 °C': [0.75, 9.5, 0.18], 'Auto 45–65 °C': [1.15, 11.5, 0.18], 'Intensiv 70 °C': [1.55, 14, 0.2] },
  Wäschetrockner: { 'Wärmepumpe Eco': [1.45, 0, 0], 'Wärmepumpe Schranktrocken': [1.85, 0, 0], 'Kondenstrockner': [3.4, 0, 0] },
};
export function cycleCost(type, program, perWeek, cent, waterEuro) {
  const cost = ([k, l, d]) => (k * cent) / 100 + (l / 1000) * waterEuro + d, all = PROGRAMS[type], p = all[program] || Object.values(all)[0], n = clamp(perWeek, 1, 21) * 52;
  return { kwh: p[0], liters: p[1], perCycle: r2(cost(p)), yearly: r2(cost(p) * n), saving: r2(Math.max(0, (cost(p) - cost(Object.values(all)[0])) * n)) };
}
export const RECIPES = {
  glass: ['Glasreiniger', (f, ml) => [`${ml - Math.round(60 * f)} ml destilliertes Wasser`, `${Math.round(60 * f)} ml Brennspiritus`, '1 Tropfen Spülmittel'], 'Aufsprühen und mit trockenem Mikrofasertuch abziehen.', 'Leicht entzündlich, gut lüften. Nie mit Chlorreiniger mischen.'],
  bath: ['Kalkspray fürs Bad', (f, ml) => [`${ml} ml lauwarmes Wasser`, `${Math.round(25 * f)} g Zitronensäure`, `${Math.max(1, Math.round(f))} TL Spülmittel`], '5 Minuten einwirken lassen, klar abspülen, trockenreiben.', 'Nicht auf Marmor, Kalkstein oder Terrazzo. Nie mit Chlorreiniger mischen.'],
  all: ['Allzweckreiniger', (f, ml) => [`${ml} ml warmes Wasser`, `${Math.round(10 * f)} g geriebene Kernseife`, `${Math.round(8 * f)} g Natron (nach dem Abkühlen)`], 'Vor Gebrauch schütteln. Für Arbeitsplatten, Türen und abwischbare Möbel.', 'Gut beschriften und von Kindern fernhalten.'],
  paste: ['Scheuerpaste für den Backofen', (f) => [`${Math.round(150 * f)} g Natron`, `${Math.round(50 * f)} ml Wasser`, '1 TL Spülmittel bei starkem Fett'], '2 bis 4 Stunden einwirken lassen, feucht abnehmen.', 'Nicht auf unbeschichtetem Aluminium oder Hochglanz.'],
  textile: ['Textil-Auffrischer', (f, ml) => [`${ml} ml abgekochtes, kaltes Wasser`, `${Math.round(10 * f)} g Natron`, 'nach Wunsch 3 Tropfen Lavendelöl'], 'Fein aufsprühen und gut trocknen lassen.', 'Seide und Wolle erst an verdeckter Stelle testen.'],
};
export function recipe(id, mlIn) { const ml = clamp(mlIn, 100, 2000), [name, f, tip, warn] = RECIPES[id]; return { name, ingredients: f(ml / 500, ml), tip, warn }; }

export function washProgram(material, color, soil) {
  const strong = soil.startsWith('Stark'), white = color === 'Weiß';
  const fixed = {
    'Wolle / Kaschmir': ['Woll- oder Handwaschprogramm', 30, 600, 'Wollwaschmittel ohne Enzyme', 'Trommel höchstens zu einem Drittel füllen und liegend trocknen.'],
    'Seide / Viskose': ['Feinwäsche', 30, 400, 'Flüssiges Feinwaschmittel', 'Wäschenetz verwenden, feucht in Form ziehen, im Schatten trocknen.'],
    'Sport- & Funktionswäsche': ['Sport oder Pflegeleicht', 30, 800, 'Flüssiges Sportwaschmittel', 'Kein Weichspüler: Er verklebt die Fasern.'],
    'Jeans / Denim': ['Pflegeleicht oder Jeans', 30, 800, 'Flüssiges Colorwaschmittel', 'Auf links drehen, Reißverschlüsse schließen.'],
    'Handtücher & Bettwäsche': [strong ? 'Baumwolle 60 °C' : 'Eco 40–60 oder Baumwolle 60 °C', 60, 1400, white ? 'Vollwaschmittel-Pulver' : 'Colorwaschmittel-Pulver', 'Ohne Weichspüler bleiben Handtücher saugfähig.'],
    'Daunen / Jacken': ['Daunen mit Extraspülen', 30, 800, 'Daunenwaschmittel', 'Einzeln waschen, im Trockner mit Tennisbällen aufschütteln, falls erlaubt.'],
    'Mischgewebe / Pflegeleicht': ['Pflegeleicht', strong ? 40 : 30, 1000, white ? 'Vollwaschmittel' : 'Colorwaschmittel', 'Trommel zu zwei Dritteln füllen, dann knittert es weniger.'],
  }[material];
  const t = strong && white ? 60 : soil === 'Leicht' ? 30 : 40;
  const [name, temp, spin, agent, tip] = fixed || [t === 60 ? 'Baumwolle 60 °C' : `Baumwolle oder Eco ${t} °C`, t, 1200, white ? 'Vollwaschmittel-Pulver' : 'Colorwaschmittel', 'Nach Farben trennen. Eco-Programme sparen Strom und Wasser.'];
  return { name, temp, spin, agent, tip };
}

/** Wertet den erkannten Text eines Pflege- oder Putzmitteletiketts aus. */
export function parseLabel(raw) {
  const text = raw.trim(), low = text.toLowerCase(), has = (...w) => w.some((x) => low.includes(x));
  const materials = [...new Set([...text.matchAll(/(\d{1,3})\s*%\s*(baumwolle|cotton|polyester|elasthan|elastan|wolle|wool|viskose|viscose|leinen|linen|seide|silk|polyamid|nylon|polyacryl|modal|lyocell|tencel|kaschmir|cashmere)/gi)].map((m) => `${m[1]} % ${m[2][0].toUpperCase()}${m[2].slice(1).toLowerCase()}`))];
  const t = /(?:^|\D)(30|40|60|90|95)\s*(?:°|grad)/i.exec(text), temp = t ? Number(t[1]) : null;
  const care = [[['nicht trockner', 'kein trockner', 'nicht im trockner', 'do not tumble'], 'Nicht in den Trockner'], [['nicht bleichen', 'do not bleach'], 'Nicht bleichen'], [['handwäsche', 'hand wash'], 'Handwäsche'], [['schonwasch', 'feinwäsche', 'gentle'], 'Schonwaschgang'], [['nicht bügeln', 'do not iron'], 'Nicht bügeln'], [['auf links', 'inside out'], 'Auf links waschen']].filter(([w]) => has(...w)).map((x) => x[1]);
  const hazards = []; if (has('gefahr', 'ätzend', 'corrosive')) hazards.push('Ätzend: Handschuhe und Augenschutz tragen'); else if (has('achtung', 'reizend', 'warning')) hazards.push('Reizend: von Kindern fernhalten');
  if (has('chlor', 'hypochlorit')) hazards.push('Enthält Chlor: niemals mit Säure oder Essig mischen'); if (has('marmor', 'naturstein')) hazards.push('Nicht auf Naturstein oder Marmor'); if (has('entzündlich', 'flammable')) hazards.push('Entzündlich: von Zündquellen fernhalten');
  const kind = materials.length || temp || care.length ? 'Pflegeetikett' : hazards.length || has('reiniger', 'waschmittel', 'entkalker', 'spülmittel', 'zitronensäure') ? 'Putzmittel' : 'Notiz';
  const first = text.split(/\n/).map((l) => l.trim()).find((l) => l.length >= 3 && l.length <= 50);
  return { kind, title: kind === 'Pflegeetikett' ? `Pflegeetikett${temp ? ` ${temp} °C` : ''}` : first || kind, facts: [...(temp ? [`Höchstens ${temp} °C`] : []), ...materials, ...care, ...hazards], text };
}

export function toCsv(completions) {
  const q = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const rows = [...completions].sort((a, b) => b.completedAt - a.completedAt).map((c) => [new Date(c.completedAt).toLocaleString('de-DE'), c.taskTitle, c.roomName, c.memberName, c.durationMinutes, c.pointsEarned].map(q).join(';'));
  return '\ufeff' + ['Datum;Aufgabe;Raum;Person;Minuten;Punkte', ...rows].join('\r\n') + '\r\n';
}
