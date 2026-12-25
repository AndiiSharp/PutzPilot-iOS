import * as D from './data.js';
import * as L from './domain.js';
import * as S from './store.js';
import * as N from './native.js';

const VERSION = '2.0.0', WEB = 'https://andiisharp.github.io/PutzPilot-iOS/';
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const eur = (v) => v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const date = (ms) => new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const P = { heute: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8', raeume: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6', waesche: 'M5 3h14v18H5zM12 9a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M8 6h.01M11 6h2', wissen: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21a2 2 0 0 0 2 0h13M9 8h6', mehr: 'M4 7h16M4 12h16M4 17h16', check: 'M5 12.5l4.5 4.5L19 7', later: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', plus: 'M12 5v14M5 12h14', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', x: 'M6 6l12 12M18 6L6 18', scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10', next: 'M9 5l7 7-7 7', flame: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9' };
const ic = (n, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n]}"/></svg>`;

let st = S.load(), tab = 'heute', locked = st.settings.lock, feat = { documents: false, biometry: '' }, undo = null, toastTimer, sheetDone = null;
const ui = { room: 0, member: 0, due: false, q: '', know: 'flecken', knowQ: '', wash: { m: D.materials[0], c: D.colors[1], s: D.soilLevels[1] }, calc: { kg: 5, soil: 'Normal', powder: false, dev: 'Wasserkocher', citric: true, type: 'Waschmaschine', prog: 'Eco 40–60', per: 4, rec: 'glass', ml: 500 }, tpl: D.householdTemplates[0].id };
const now = () => Date.now(), clock = () => st.settings.pausedSince || now();
let remindTimer;
function commit(paint = true) {
  try { S.save(st); } catch { toast('Speicher voll. Bitte sichere deine Daten und lösche alte Einträge.'); }
  clearTimeout(remindTimer); remindTimer = setTimeout(() => N.planReminders(st), 400);
  if (paint) render();
}

function toast(msg, onUndo) {
  undo = onUndo || null; clearTimeout(toastTimer); const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${onUndo ? '<button data-act="undo">Rückgängig</button>' : ''}`; el.className = 'show'; toastTimer = setTimeout(() => { el.className = ''; undo = null; }, onUndo ? 6000 : 3200);
}
function theme() {
  const t = st.settings.theme, dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'; document.documentElement.dataset.color = st.settings.color; N.statusBar(dark);
}

// ---- Bausteine ----
const chip = (act, val, label, on) => `<button class="chip${on ? ' on' : ''}" data-act="${act}" data-v="${esc(val)}" aria-pressed="${!!on}">${esc(label)}</button>`;
const chips = (act, list, cur) => `<div class="chips">${list.map((x) => (Array.isArray(x) ? chip(act, x[0], x[1], x[0] === cur) : chip(act, x, x, x === cur))).join('')}</div>`;
const toggle = (act, label, on, hint = '') => `<label class="line"><span><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" class="switch" data-chg="${act}" ${on ? 'checked' : ''}></label>`;
const link = (act, label, hint = '', cls = '') => `<button class="line ${cls}" data-act="${act}"><span><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>${ic('next', 18)}</button>`;
const ring = (v, size = 116) => { const r = 44, c = 2 * Math.PI * r; return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="Frische ${v} von 100"><circle cx="50" cy="50" r="${r}"/><circle class="v" cx="50" cy="50" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v / 100)}"/><text x="50" y="57">${v}</text></svg>`; };
const color = (v) => (v >= 60 ? 'good' : v >= 25 ? 'mid' : 'bad');
const bar = (v) => `<div class="bar"><i class="${color(v)}" style="width:${Math.max(4, v)}%"></i></div>`;
const dot = (m) => (m ? `<i class="dot" style="background:${esc(m.avatarColorHex)}">${esc(m.name.slice(0, 1).toUpperCase())}</i>` : '');
const until = (s) => { const d = Math.round(Math.abs(s.until)); return s.urgency === 'OVERDUE' ? (d ? `seit ${d} ${d === 1 ? 'Tag' : 'Tagen'} fällig` : 'überfällig') : s.urgency === 'TODAY' ? 'heute fällig' : `in ${Math.max(1, d)} ${d <= 1 ? 'Tag' : 'Tagen'}`; };
function taskRow(s, h, edit) {
  const t = s.task, room = h.rooms.find((r) => r.id === t.roomId), m = h.members.find((x) => x.id === t.assignedMemberId);
  return `<div class="task ${s.urgency}"><button class="tick" data-act="done" data-v="${t.id}" aria-label="${esc(t.title)} erledigt">${ic('check', 20)}</button><button class="body" data-act="edit" data-v="${t.id}"><b>${esc(t.title)}</b><small>${esc(room?.name || 'Allgemein')} · ${t.estimatedMinutes} Min · ${until(s)}</small>${edit ? bar(s.fresh) : ''}</button>${h.members.length > 1 ? dot(m) : ''}${L.isDue(s) ? `<button class="icon" data-act="snooze" data-v="${t.id}" aria-label="${esc(t.title)} auf morgen verschieben">${ic('later', 20)}</button>` : ''}</div>`;
}
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
function timerCard() { const t = st.settings.timer; if (!t) return ''; return `<section class="card timer"><div><small>${esc(t.label)}</small><b id="clock">${mmss(t.end - now())}</b></div><button class="btn soft" data-act="timerStop">Beenden</button></section>`; }

// ---- Seiten ----
const pages = {
  heute() {
    const h = S.active(st), r = L.report(h, clock()), p = L.dayPlan(r.statuses, h.completions, st.settings.budget, now()), map = L.heatmap(h.completions, now()), total = map.flat().reduce((a, d) => a + d.count, 0);
    const hour = new Date().getHours(), hi = hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hallo' : 'Guten Abend';
    return `<header><small>${esc(h.info.name)}</small><h1>${hi}</h1></header>
    ${st.settings.pausedSince ? `<section class="card pause"><b>Urlaubs-Pause seit ${date(st.settings.pausedSince)}</b><p>Nichts wird fällig, Erinnerungen schweigen.</p><button class="btn" data-act="pauseOff">Pause beenden</button></section>` : ''}${timerCard()}
    <section class="card hero">${ring(r.score)}<div><h2>${r.label}</h2><p>${r.overdue + r.today ? `${r.overdue + r.today} ${r.overdue + r.today === 1 ? 'Aufgabe' : 'Aufgaben'} fällig` : 'Nichts fällig'}</p><span class="pill">${ic('flame', 16)} ${r.streak} ${r.streak === 1 ? 'Tag' : 'Tage'} in Folge</span></div></section>
    <section class="card"><div class="head"><h2>Dein Plan</h2><b>${p.doneMin} / ${p.budget} Min</b></div><div class="bar big"><i class="good" style="width:${p.progress * 100}%"></i></div>
    <p class="hint">Wie viel Zeit hast du heute?</p>${chips('budget', L.BUDGETS.map((b) => [b, `${b} Min`]), st.settings.budget)}
    ${p.picked.map((s) => taskRow(s, h)).join('') || `<p class="empty">${p.later ? 'Tagesziel erreicht! Der Rest kann warten.' : 'Alles erledigt. Genieß die freie Zeit!'}</p>`}
    ${p.picked.length && p.later ? `<p class="hint">${p.later} weitere passen heute nicht ins Budget.</p>` : ''}</section>
    ${st.settings.timer ? '' : `<section class="card row"><div><h2>Putz-Sprint</h2><p>Kurz und konzentriert aufräumen</p></div><button class="btn" data-act="sprint">${st.settings.sprint} Min starten</button></section>`}
    <section class="card"><div class="head"><h2>Letzte 12 Wochen</h2><b>${total} erledigt</b></div><div class="heat" role="img" aria-label="${total} Aufgaben in 12 Wochen">${map.map((w) => `<div>${w.map((d) => `<i class="l${d.future ? 'x' : Math.min(3, Math.ceil(d.count / 2))}"></i>`).join('')}</div>`).join('')}</div></section>
    ${h.members.length > 1 ? `<section class="card"><div class="head"><h2>Team</h2><b>${r.fair} % ausgeglichen</b></div>${[...h.members].sort((a, b) => b.totalPoints - a.totalPoints).map((m) => { const max = Math.max(1, ...h.members.map((x) => x.totalPoints)); return `<div class="member">${dot(m)}<span>${esc(m.name)}<div class="bar"><i style="width:${(m.totalPoints / max) * 100}%;background:${esc(m.avatarColorHex)}"></i></div></span><b>${m.totalPoints}</b></div>`; }).join('')}</section>` : ''}
    <section class="card"><h2>Meilensteine</h2><div class="miles">${L.milestones(h, r).map((m) => `<div class="${m.ok ? 'ok' : ''}"><span>${m.icon}</span><b>${m.title}</b><small>${m.ok ? 'Geschafft' : `${m.v} von ${m.goal}`}</small></div>`).join('')}</div></section>`;
  },
  raeume() {
    const h = S.active(st), r = L.report(h, clock()), q = ui.q.toLowerCase();
    const list = r.statuses.filter((s) => (!ui.room || s.task.roomId === ui.room) && (!ui.member || s.task.assignedMemberId === ui.member) && (!ui.due || L.isDue(s)) && (!q || (s.task.title + s.task.description).toLowerCase().includes(q)));
    return `<header><h1>Räume</h1><button class="round" data-act="new" aria-label="Neue Aufgabe">${ic('plus')}</button></header>
    <div class="rooms">${r.rooms.map((x) => `<button class="room${ui.room === x.room.id ? ' on' : ''}" data-act="room" data-v="${x.room.id}"><b>${esc(x.room.name)}</b><strong class="${color(x.fresh)}">${x.fresh} %</strong>${bar(x.fresh)}<small>${x.due ? `${x.due} fällig` : 'alles frisch'}</small></button>`).join('')}<button class="room add" data-act="rooms">${ic('edit')}<small>Räume bearbeiten</small></button></div>
    <input type="search" id="q" placeholder="Aufgabe suchen" value="${esc(ui.q)}" data-inp="q" aria-label="Aufgabe suchen">
    <div class="chips">${chip('due', 1, 'Nur fällige', ui.due)}${h.members.length > 1 ? h.members.map((m) => chip('member', m.id, m.name, ui.member === m.id)).join('') : ''}</div>
    <section class="card">${list.map((s) => taskRow(s, h, true)).join('') || '<p class="empty">Keine Aufgabe passt zu dieser Auswahl.</p>'}</section>
    <button class="btn wide soft" data-act="ideas">Aufgaben aus Vorlagen wählen</button>`;
  },
  waesche() {
    const h = S.active(st), w = ui.wash, p = L.washProgram(w.m, w.c, w.s);
    return `<header><h1>Wäsche</h1><button class="round" data-act="scan" aria-label="Etikett scannen">${ic('scan')}</button></header>${timerCard()}
    <section class="card"><h2>Was willst du waschen?</h2>${chips('washM', D.materials, w.m)}${chips('washC', D.colors, w.c)}${chips('washS', D.soilLevels, w.s)}
    <div class="result"><strong>${p.temp} °C</strong><div><b>${p.name}</b><small>${p.spin} U/min · ${p.agent}</small></div></div><p>${p.tip}</p><p class="hint">Das Pflegeetikett hat immer Vorrang.</p><button class="btn wide" data-act="load">Waschgang starten</button></section>
    <section class="card"><h2>Letzte Waschgänge</h2>${[...h.laundryLoads].sort((a, b) => b.startedAt - a.startedAt).slice(0, 8).map((l) => `<div class="line"><span><b>${esc(l.title)}</b><small>${date(l.startedAt)} · ${l.temperatureC} °C · ${l.durationMinutes} Min</small></span><button class="icon" data-act="loadDel" data-v="${l.id}" aria-label="Waschgang löschen">${ic('trash', 18)}</button></div>`).join('') || '<p class="empty">Noch keine Waschgänge.</p>'}</section>
    <section class="card"><h2>Gescannte Etiketten</h2>${h.photos.filter((x) => !x.isArchived).sort((a, b) => b.createdAt - a.createdAt).map((x) => `<button class="line" data-act="label" data-v="${x.id}"><span><b>${esc(x.title)}</b><small>${esc(x.ocrSummary)}</small></span>${ic('next', 18)}</button>`).join('') || '<p class="empty">Scanne Pflege- oder Putzmitteletiketten. Die Texterkennung läuft nur auf deinem Gerät.</p>'}</section>
    <section class="card"><h2>Pflegesymbole</h2><div class="symbols">${D.careSymbols.map((s) => `<button data-act="sym" data-v="${esc(s.code)}"><b>${esc(s.badgeText)}</b><small>${esc(s.title)}</small></button>`).join('')}</div></section>`;
  },
  wissen() {
    const k = KNOW[ui.know];
    return `<header><h1>Wissen</h1></header>${chips('know', Object.entries(KNOW).map(([i, x]) => [i, x.name]), ui.know)}${k.html ? k.html() : `<input type="search" id="kq" placeholder="${k.name} durchsuchen" value="${esc(ui.knowQ)}" data-inp="knowQ" aria-label="Suchen"><div id="klist">${knowList()}</div>`}`;
  },
  mehr() {
    const h = S.active(st), s = st.settings;
    return `<header><h1>Mehr</h1></header>
    <section class="card"><h2>Zuhause</h2>${st.households.length > 1 ? chips('house', st.households.map((x) => [x.id, x.name]), s.activeHouseholdId) : ''}${link('people', 'Personen', h.members.map((m) => esc(m.name)).join(', '))}${link('rooms', 'Räume', `${h.rooms.length} Räume, ${h.tasks.filter((t) => !t.isArchived).length} Aufgaben`)}${link('supplies', 'Putzschrank', `${h.supplies.filter((x) => !x.isArchived).length} Mittel, ${h.supplies.filter((x) => !x.isArchived && x.fillPercent <= 20).length} fast leer`)}${link('season', 'Saison-Listen', `${h.seasonalItems.filter((x) => x.isDone).length} von ${h.seasonalItems.length} erledigt`)}${link('house2', 'Weiteren Haushalt anlegen')}${st.households.length > 1 ? link('houseDel', 'Diesen Haushalt löschen', esc(h.info.name), 'danger') : ''}</section>
    <section class="card"><h2>Erinnern</h2>${toggle('remind', 'Tägliche Erinnerung', s.remind, 'Nur an Tagen, an denen etwas fällig ist')}${s.remind ? `<label class="line"><span><b>Uhrzeit</b></span><select data-chg="remindHour">${Array.from({ length: 16 }, (_, i) => i + 7).map((x) => `<option value="${x}" ${x === s.remindHour ? 'selected' : ''}>${x}:00</option>`).join('')}</select></label>` : ''}${toggle('pause', 'Urlaubs-Pause', !!s.pausedSince, 'Hält Fälligkeiten und Erinnerungen an')}</section>
    <section class="card"><h2>Darstellung</h2>${chips('theme', [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']], s.theme)}${chips('color', [['minze', 'Minze'], ['himmel', 'Himmel'], ['flieder', 'Flieder'], ['koralle', 'Koralle']], s.color)}${toggle('haptics', 'Haptisches Feedback', s.haptics)}${toggle('lock', 'App sperren', s.lock, `${feat.biometry || 'Gerätecode'} beim Öffnen`)}</section>
    <section class="card"><h2>Deine Daten</h2>${link('backup', 'Sicherung erstellen', 'JSON-Datei, ohne Etikettfotos')}${link('restore', 'Sicherung einlesen', 'Auch JSON-Exporte der Android-App')}${link('csv', 'Verlauf als CSV', `${h.completions.length} Einträge für Tabellen`)}${link('reset', 'Alle Daten zurücksetzen', '', 'danger')}<input type="file" id="file" accept=".json,application/json" hidden></section>
    <section class="card"><h2>Info</h2><a class="line" href="${WEB}privacy.html" target="_blank" rel="noopener"><span><b>Datenschutzerklärung</b><small>PutzPilot erhebt keine Daten</small></span>${ic('next', 18)}</a><a class="line" href="${WEB}support.html" target="_blank" rel="noopener"><span><b>Hilfe und Kontakt</b></span>${ic('next', 18)}</a><p class="hint">Version ${VERSION}</p></section>`;
  },
};

// ---- Wissen ----
const fact = (l, v) => `<p><b>${l}</b><br>${esc(v)}</p>`;
const KNOW = {
  flecken: { name: 'Flecken', list: D.stains, title: (x) => x.name, sub: (x) => x.bestFor, body: (x) => fact('Sofort', x.immediateStep) + fact('Hausmittel', x.homeRemedy) + fact('Vermeiden', x.doNotDo) + fact('Danach', x.washAfter) },
  rechner: { name: 'Rechner', html: calcHtml },
  flaechen: { name: 'Oberflächen', list: D.profiles, title: (x) => x.name, sub: (x) => x.recommendedAgent, body: (x) => fact('Werkzeug', x.recommendedTool) + fact('So geht es', x.stepByStep) + fact('Vermeiden', x.strictlyAvoid) + fact('Rhythmus', x.careInterval) },
  sicher: { name: 'Nie mischen', list: D.safetyRules, title: (x) => x.combination, sub: (x) => x.severity, body: (x) => fact('Gefahr', x.dangerExplanation) + fact('Besser', x.safeAlternative) },
  raum: { name: 'Anleitungen', list: D.playbooks, title: (x) => x.roomName, sub: (x) => `${x.totalMinutes} Min`, body: (x) => fact('Goldene Regel', x.goldenRule) + fact('Du brauchst', x.requiredTools.join(', ')) + `<ol>${x.steps.map((s) => `<li><b>${esc(s.title)}</b> (${s.minutes} Min)<br>${esc(s.detail)}</li>`).join('')}</ol>` + fact('Häufiger Fehler', x.commonMistake) },
  pannen: { name: 'Pannen', list: D.cases, title: (x) => x.problem, sub: (x) => x.category, body: (x) => fact('Sofort', x.immediateRescue) + fact('Lösung', x.stepByStepFix) + fact('Vorbeugen', x.preventNextTime) },
  geruch: { name: 'Gerüche', list: D.odorRemedies, title: (x) => x.source, sub: () => '', body: (x) => fact('Schnell', x.quickFix) + fact('Gründlich', x.deepFix) + fact('Vorbeugen', x.prevention) },
  geraete: { name: 'Geräte', list: D.applianceCareItems, title: (x) => x.appliance, sub: (x) => x.intervalLabel, body: (x) => fact('Pflege', x.steps) + fact('Warum', x.whyItMatters) },
  textil: { name: 'Wie oft waschen', list: D.textileWashFrequencies, title: (x) => x.textile, sub: (x) => x.intervalLabel, body: (x) => fact('Temperatur', x.temperatureHint) + fact('Warum', x.reason) },
  auszug: { name: 'Auszug', list: D.handoverChecklist, title: (x) => x.task, sub: (x) => x.zone, body: (x) => fact('Tipp', x.kautionTip) },
  kinder: { name: 'Kinder', list: D.kidsChoreBands, title: (x) => x.ageLabel, sub: (x) => `${x.maxMinutesPerDay} am Tag`, body: (x) => `<ul>${x.suitableTasks.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` + fact('Motivation', x.motivationTip) },
};
function knowList() {
  const k = KNOW[ui.know], q = ui.knowQ.toLowerCase(), l = k.list.filter((x) => !q || JSON.stringify(x).toLowerCase().includes(q));
  return l.length ? `<section class="card">${l.map((x) => `<details><summary><span><b>${esc(k.title(x))}</b><small>${esc(k.sub(x))}</small></span></summary>${k.body(x)}</details>`).join('')}</section>` : '<p class="empty">Nichts gefunden.</p>';
}
const num = (key, label, val, step = 1) => `<label class="field">${label}<input type="number" inputmode="decimal" step="${step}" value="${val}" data-chg="${key}"></label>`;
function calcHtml() {
  const c = ui.calc, s = st.settings, d = L.detergent(s.dh, c.kg, c.soil, c.powder), e = L.descaler(c.dev, s.dh, c.citric), k = L.cycleCost(c.type, c.prog, c.per, s.cent, s.water), r = L.recipe(c.rec, c.ml);
  return `<section class="card"><h2>Waschmittel dosieren</h2><div class="grid">${num('dh', 'Wasserhärte (°dH)', s.dh, 0.5)}${num('kg', 'Beladung (kg)', c.kg, 0.5)}</div>${chips('soil', ['Leicht', 'Normal', 'Stark'], c.soil)}${chips('powder', [['0', 'Flüssig'], ['1', 'Pulver']], c.powder ? '1' : '0')}<div class="result"><strong>${d.ml} ml</strong><div><b>${c.powder ? `etwa ${d.grams} g` : 'pro Waschgang'}</b><small>${d.band}es Wasser · ca. ${eur(d.cost)}</small></div></div><p class="hint">Richtwert. Die Angaben auf der Packung haben Vorrang.</p></section>
  <section class="card"><h2>Kosten pro Waschgang</h2>${chips('ctype', Object.keys(L.PROGRAMS), c.type)}${chips('cprog', Object.keys(L.PROGRAMS[c.type]), c.prog)}<div class="grid">${num('per', 'Pro Woche', c.per)}${num('cent', 'Strom (Cent/kWh)', s.cent, 0.1)}</div><div class="result"><strong>${eur(k.perCycle)}</strong><div><b>${eur(k.yearly)} im Jahr</b><small>${k.saving ? `Im Eco-Programm sparst du ${eur(k.saving)}` : 'Das sparsamste Programm'}</small></div></div><p class="hint">Geschätzte Durchschnittswerte.</p></section>
  <section class="card"><h2>Entkalken</h2>${chips('dev', ['Wasserkocher', 'Kaffeemaschine', 'Waschmaschine', 'Armaturen'], c.dev)}${chips('citric', [['1', 'Zitronensäure'], ['0', 'Essigessenz']], c.citric ? '1' : '0')}<div class="result"><strong>${e.minutes} Min</strong><div><b>${e.amount}</b></div></div><p class="hint">${e.note}</p></section>
  <section class="card"><h2>Reiniger selbst mischen</h2>${chips('rec', Object.entries(L.RECIPES).map(([i, x]) => [i, x[0]]), c.rec)}${chips('ml', [250, 500, 750, 1000].map((x) => [x, `${x} ml`]), c.ml)}<ul>${r.ingredients.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p>${r.tip}</p><p class="warn">${r.warn}</p></section>`;
}

// ---- Blätter ----
function sheet(title, html, onClose) { sheetDone = onClose || null; const el = $('#sheet'); el.innerHTML = `<div class="back" data-act="close"></div><div class="panel" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="head"><h2>${esc(title)}</h2><button class="icon" data-act="close" aria-label="Schließen">${ic('x')}</button></div>${html}</div>`; requestAnimationFrame(() => el.classList.add('open')); }
function closeSheet() { const el = $('#sheet'); el.classList.remove('open'); el.innerHTML = ''; const f = sheetDone; sheetDone = null; f?.(); }
const ask = (title, text, yes) => new Promise((res) => { sheet(title, `<p>${esc(text)}</p><button class="btn wide red" data-act="yes">${esc(yes)}</button><button class="btn wide soft" data-act="close">Abbrechen</button>`, () => res(false)); ask.yes = () => { sheetDone = null; closeSheet(); res(true); }; });
const opt = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join('');
function taskSheet(t) {
  const h = S.active(st), e = t || { title: '', description: '', roomId: ui.room || h.rooms[0]?.id, intervalDays: 7, estimatedMinutes: 15, priority: 'Normal', assignedMemberId: h.members[0]?.id, rotateOnComplete: h.members.length > 1, suggestedSupply: '' };
  if (!h.rooms.length) { toast('Lege zuerst einen Raum an.'); return; }
  sheet(t ? 'Aufgabe bearbeiten' : 'Neue Aufgabe', `<form data-form="task" data-v="${t?.id || ''}"><label class="field">Aufgabe<input name="title" required maxlength="80" value="${esc(e.title)}"></label><label class="field">Notiz<textarea name="description" rows="2" maxlength="300">${esc(e.description)}</textarea></label><div class="grid"><label class="field">Raum<select name="roomId">${opt(h.rooms.map((r) => [r.id, r.name]), e.roomId)}</select></label><label class="field">Person<select name="assignedMemberId">${opt(h.members.map((m) => [m.id, m.name]), e.assignedMemberId)}</select></label><label class="field">Alle … Tage<input name="intervalDays" type="number" inputmode="numeric" min="1" max="365" required value="${e.intervalDays}"></label><label class="field">Minuten<input name="estimatedMinutes" type="number" inputmode="numeric" min="1" max="240" required value="${e.estimatedMinutes}"></label><label class="field">Priorität<select name="priority">${opt(['Hoch', 'Normal', 'Niedrig'].map((x) => [x, x]), e.priority)}</select></label><label class="field">Mittel<input name="suggestedSupply" maxlength="60" value="${esc(e.suggestedSupply)}"></label></div>${h.members.length > 1 ? `<label class="line"><span><b>Reihum verteilen</b><small>Nach dem Erledigen ist die nächste Person dran</small></span><input type="checkbox" class="switch" name="rotateOnComplete" ${e.rotateOnComplete ? 'checked' : ''}></label>` : ''}<button class="btn wide">Speichern</button></form>${t ? '<button class="btn wide red soft" data-act="taskDel" data-v="' + t.id + '">Aufgabe löschen</button>' : ''}`);
}
const editList = { rooms: ['Räume', 'rooms', 'Raum'], people: ['Personen', 'members', 'Person'] };
function listSheet(kind) {
  const [title, key, one] = editList[kind], items = S.active(st)[key];
  sheet(title, `${items.map((x) => `<div class="line"><input class="inline" data-chg="rename" data-k="${key}" data-v="${x.id}" value="${esc(x.name)}" maxlength="40" aria-label="Name"><button class="icon" data-act="del-${key}" data-v="${x.id}" aria-label="${esc(x.name)} löschen">${ic('trash', 18)}</button></div>`).join('')}<form data-form="${kind}"><label class="field">Neu<input name="name" required maxlength="40" placeholder="${one}"></label>${kind === 'rooms' ? `<label class="field">Art<select name="type">${opt(D.roomTypes.map((x) => [x, x]))}</select></label>` : ''}<button class="btn wide">Hinzufügen</button></form>`, render);
}
function supplySheet() {
  sheet('Putzschrank', `${S.active(st).supplies.filter((x) => !x.isArchived).map((x) => `<div class="supply"><div class="head"><b>${esc(x.name)}</b><button class="icon" data-act="del-supplies" data-v="${x.id}" aria-label="${esc(x.name)} löschen">${ic('trash', 18)}</button></div><input type="range" min="0" max="100" step="5" value="${x.fillPercent}" data-chg="fill" data-v="${x.id}" aria-label="Füllstand ${esc(x.name)}"><small>${x.fillPercent} % voll${x.hazardWarning ? ` · ${esc(x.hazardWarning)}` : ''}</small></div>`).join('')}<form data-form="supply"><label class="field">Neues Mittel<input name="name" required maxlength="60"></label><button class="btn wide">Hinzufügen</button></form>`, render);
}
function seasonSheet() {
  const items = S.active(st).seasonalItems;
  sheet('Saison-Listen', D.packs.map((p) => { const l = items.filter((x) => x.packId === p.id); return `<details><summary><span><b>${esc(p.title)}</b><small>${l.filter((x) => x.isDone).length} von ${l.length} erledigt · ${esc(p.seasonBadge)}</small></span></summary>${l.map((x) => `<label class="line"><span>${esc(x.itemTitle)}<small>${esc(x.roomHint)} · ${x.estimatedMinutes} Min</small></span><input type="checkbox" class="switch" data-chg="season" data-v="${x.id}" ${x.isDone ? 'checked' : ''}></label>`).join('')}</details>`; }).join(''), render);
}
function ideaSheet() {
  const h = S.active(st), have = new Set(h.tasks.filter((t) => !t.isArchived).map((t) => t.title));
  const html = h.rooms.map((r) => { const l = D.taskTemplates.filter((t) => t.roomType === r.roomType && !have.has(t.title)); return l.length ? `<h3>${esc(r.name)}</h3>${l.map((t) => `<div class="line"><span><b>${esc(t.title)}</b><small>alle ${t.intervalDays} Tage · ${t.estimatedMinutes} Min</small></span><button class="round small" data-act="idea" data-v="${t.id}" data-r="${r.id}" aria-label="${esc(t.title)} hinzufügen">${ic('plus', 18)}</button></div>`).join('')}` : ''; }).join('');
  sheet('Vorlagen', html || '<p class="empty">Du nutzt schon alle Vorlagen für deine Räume.</p>', render);
}
async function labelSheet(id) {
  const x = st.photos.find((p) => p.id === id), url = await N.photoUrl(x.filePath);
  sheet(x.title, `${url ? `<img class="photo" src="${esc(url)}" alt="Etikett">` : ''}<p>${esc(x.ocrSummary)}</p><details><summary><b>Erkannter Text</b></summary><p class="raw">${esc(x.rawOcrText)}</p></details><button class="btn wide red soft" data-act="labelDel" data-v="${id}">Löschen</button>`);
}
async function doScan() {
  if (!feat.documents) { toast('Der Scanner braucht eine Kamera.'); return; }
  let pages; try { pages = await N.scan(); } catch { return; }
  if (!pages?.length) return;
  try {
    toast('Text wird erkannt …'); const text = await N.recognize(pages[0]); if (!text.trim()) { toast('Kein Text erkannt. Versuche es mit mehr Licht.'); return; }
    const r = L.parseLabel(text), id = S.newId(st), filePath = await N.savePhoto(id, pages[0]);
    st.photos.push({ id, householdId: st.settings.activeHouseholdId, title: r.title, category: r.kind, filePath, ocrSummary: r.facts.join(' · ') || 'Text erkannt', rawOcrText: r.text, isArchived: false, createdAt: now() }); commit(); labelSheet(id);
  } catch { toast('Das Etikett konnte nicht gelesen werden.'); }
}
function startTimer(label, minutes) { st.settings.timer = { label, end: now() + minutes * 60000 }; N.askNotifications().then(() => N.planTimer(st.settings.timer?.end || 0, label)); }
function stopTimer() { st.settings.timer = null; N.planTimer(0, ''); }

// ---- Aktionen ----
const set = (o, k, f = (v) => v, save) => (v) => { o()[k] = f(v); save ? commit() : render(); };
const cal = (k, f) => set(() => ui.calc, k, f), cfg = (k, f) => set(() => st.settings, k, f, true);
const actions = {
  tab: (v) => { tab = v; $('main').scrollTop = 0; render(); }, undo: () => { undo?.(); undo = null; $('#toast').className = ''; commit(); }, close: closeSheet, yes: () => ask.yes?.(),
  done: (v) => { const back = S.complete(st, +v), t = st.tasks.find((x) => x.id === +v); if (!back) return; N.buzz(st.settings.haptics, 'SUCCESS'); commit(); toast(`${t.title}: +${t.difficultyPoints} Punkte`, back); },
  snooze: (v) => { const back = S.snooze(st, +v, clock()); commit(); toast('Auf morgen verschoben', back); }, edit: (v) => taskSheet(st.tasks.find((t) => t.id === +v)), new: () => taskSheet(), budget: cfg('budget', Number),
  taskDel: (v) => { const i = st.tasks.findIndex((t) => t.id === +v), [t] = st.tasks.splice(i, 1); closeSheet(); commit(); toast('Aufgabe gelöscht', () => st.tasks.push(t)); },
  room: (v) => { ui.room = ui.room === +v ? 0 : +v; render(); }, member: (v) => { ui.member = ui.member === +v ? 0 : +v; render(); }, due: () => { ui.due = !ui.due; render(); },
  rooms: () => listSheet('rooms'), people: () => listSheet('people'), supplies: supplySheet, season: seasonSheet, ideas: ideaSheet, scan: doScan, label: (v) => labelSheet(+v),
  idea: (v, el) => { const t = D.taskTemplates.find((x) => x.id === v), h = S.active(st); S.addTask(st, h.info.id, { roomId: +el.dataset.r, title: t.title, description: t.description, intervalDays: t.intervalDays, estimatedMinutes: t.estimatedMinutes, difficultyPoints: t.difficultyPoints, priority: t.priority, suggestedSupply: t.suggestedSupply, assignedMemberId: h.members[0]?.id ?? null, rotateOnComplete: h.members.length > 1 }); el.closest('.line').remove(); commit(false); },
  'del-rooms': async (v) => { const r = st.rooms.find((x) => x.id === +v); if (S.active(st).rooms.length < 2) return toast('Ein Raum muss bleiben.'); if (await ask('Raum löschen?', `„${r.name}“ und alle Aufgaben darin werden entfernt.`, 'Löschen')) { S.removeRoom(st, +v); ui.room = 0; commit(); } },
  'del-members': async (v) => { const m = st.members.find((x) => x.id === +v); if (S.active(st).members.length < 2) return toast('Eine Person muss bleiben.'); if (await ask('Person entfernen?', `Die Aufgaben von ${m.name} gehen an eine andere Person.`, 'Entfernen')) { S.removeMember(st, +v); ui.member = 0; commit(); } },
  'del-supplies': (v) => { st.supplies = st.supplies.filter((x) => x.id !== +v); commit(false); supplySheet(); },
  labelDel: (v) => { const x = st.photos.find((p) => p.id === +v); N.deletePhoto(x.filePath); st.photos = st.photos.filter((p) => p !== x); closeSheet(); commit(); },
  sym: (v) => { const s = D.careSymbols.find((x) => x.code === v); sheet(s.title, `<p>${esc(s.explanation)}</p><p class="hint">${esc(s.practicalTip)}</p>`); },
  washM: set(() => ui.wash, 'm'), washC: set(() => ui.wash, 'c'), washS: set(() => ui.wash, 's'),
  load: () => { const w = ui.wash, p = L.washProgram(w.m, w.c, w.s); sheet('Waschgang starten', `<form data-form="load"><label class="field">Dauer in Minuten<input name="min" type="number" inputmode="numeric" min="1" max="300" required value="${p.temp >= 60 ? 150 : 90}"></label><button class="btn wide">Timer starten</button></form>`); },
  loadDel: (v) => { const x = st.laundryLoads.find((l) => l.id === +v); st.laundryLoads = st.laundryLoads.filter((l) => l !== x); commit(); toast('Waschgang gelöscht', () => st.laundryLoads.push(x)); },
  sprint: () => { startTimer('Putz-Sprint', st.settings.sprint); commit(); }, timerStop: () => { stopTimer(); commit(); }, pauseOff: () => { S.setPaused(st, false); commit(); toast('Willkommen zurück! Es geht dort weiter, wo du aufgehört hast.'); },
  know: (v) => { ui.know = v; ui.knowQ = ''; render(); }, soil: cal('soil'), powder: cal('powder', (v) => v === '1'), dev: cal('dev'), citric: cal('citric', (v) => v === '1'), rec: cal('rec'), ml: cal('ml', Number), cprog: cal('prog'), ctype: (v) => { ui.calc.type = v; ui.calc.prog = Object.keys(L.PROGRAMS[v])[0]; render(); },
  theme: cfg('theme'), color: cfg('color'), house: (v) => { st.settings.activeHouseholdId = +v; ui.room = ui.member = 0; commit(); },
  house2: () => sheet('Weiterer Haushalt', setupForm('house2')),
  houseDel: async () => { const h = S.active(st).info; if (await ask('Haushalt löschen?', `„${h.name}“ wird mit allen Aufgaben und dem Verlauf endgültig entfernt.`, 'Endgültig löschen')) { for (const p of S.active(st).photos) N.deletePhoto(p.filePath); for (const k of S.LISTS) st[k] = st[k].filter((x) => (k === 'households' ? x.id : x.householdId) !== h.id); st.settings.activeHouseholdId = st.households[0].id; commit(); } },
  backup: () => N.shareFile(`PutzPilot-Sicherung-${new Date().toISOString().slice(0, 10)}.json`, S.exportJson(st), 'PutzPilot-Sicherung').catch(() => toast('Die Sicherung konnte nicht geteilt werden.')),
  csv: () => N.shareFile('PutzPilot-Verlauf.csv', L.toCsv(S.active(st).completions), 'PutzPilot-Verlauf').catch(() => toast('Der Export hat nicht geklappt.')), restore: () => $('#file').click(),
  reset: async () => { if (!(await ask('Alles löschen?', 'Aufgaben, Verlauf, Etiketten und Einstellungen werden endgültig entfernt. Ohne Sicherung lassen sie sich nicht wiederherstellen.', 'Endgültig löschen'))) return; await Promise.all([N.deleteAllPhotos(), N.cancelAll(), N.setPrivacy(false)]); S.wipe(); st = S.empty(); tab = 'heute'; Object.assign(ui, { room: 0, member: 0, due: false, q: '', knowQ: '' }); render(); },
  tpl: (v) => { ui.tpl = v; document.querySelectorAll('[data-act=tpl]').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); }, unlock: tryUnlock,
};
const changes = {
  remind: async (el) => { const on = el.checked; if (on && !(await N.askNotifications())) toast('Erlaube Mitteilungen in den iOS-Einstellungen.'); else st.settings.remind = on; commit(); }, remindHour: (el) => { st.settings.remindHour = +el.value; commit(); },
  pause: (el) => { S.setPaused(st, el.checked); commit(); }, haptics: (el) => { st.settings.haptics = el.checked; commit(); N.buzz(el.checked); },
  lock: async (el) => { const on = el.checked; if (await N.unlock()) { st.settings.lock = on; N.setPrivacy(on); } else toast('Entsperren nicht möglich. Richte in iOS einen Gerätecode ein.'); commit(); },
  rename: (el) => { const x = st[el.dataset.k].find((y) => y.id === +el.dataset.v), v = el.value.trim(); if (v) x.name = v; else el.value = x.name; commit(false); },
  fill: (el) => { const x = st.supplies.find((y) => y.id === +el.dataset.v); x.fillPercent = +el.value; x.updatedAt = now(); el.nextElementSibling.textContent = `${x.fillPercent} % voll`; commit(false); },
  season: (el) => { const x = st.seasonalItems.find((y) => y.id === +el.dataset.v); x.isDone = el.checked; x.completedAt = el.checked ? now() : null; commit(false); },
};
const limits = { dh: [1, 40], cent: [1, 200], kg: [1, 12], per: [1, 21] };
for (const k of Object.keys(limits)) changes[k] = (el) => { const [a, b] = limits[k], v = Math.min(b, Math.max(a, parseFloat(el.value) || a)); (k in st.settings ? st.settings : ui.calc)[k] = v; commit(); };
const forms = {
  task: (f, v) => { const o = { title: f.title.trim(), description: f.description.trim(), roomId: +f.roomId, assignedMemberId: +f.assignedMemberId || null, intervalDays: +f.intervalDays, estimatedMinutes: +f.estimatedMinutes, priority: f.priority, suggestedSupply: f.suggestedSupply.trim(), rotateOnComplete: !!f.rotateOnComplete }; if (!o.title) return; if (v) Object.assign(st.tasks.find((t) => t.id === +v), o); else S.addTask(st, st.settings.activeHouseholdId, { ...o, difficultyPoints: Math.min(100, Math.max(5, Math.round(o.estimatedMinutes * 0.8))) }); closeSheet(); commit(); },
  rooms: (f) => { if (!f.name.trim()) return; st.rooms.push({ id: S.newId(st), householdId: st.settings.activeHouseholdId, name: f.name.trim(), roomType: f.type, floorLabel: 'EG', sortOrder: st.rooms.length, notes: '' }); commit(false); listSheet('rooms'); },
  people: (f) => { if (!f.name.trim()) return; const c = ['#0F9F8F', '#E07A3F', '#5B6EE1', '#C2417C', '#7A9A2E', '#8B5CF6']; st.members.push({ id: S.newId(st), householdId: st.settings.activeHouseholdId, name: f.name.trim(), avatarColorHex: c[S.active(st).members.length % c.length], roleLabel: 'Mitglied', weeklyMinutesTarget: 90, totalPoints: 0, currentStreakDays: 0, lastActiveAt: 0 }); commit(false); listSheet('people'); },
  supply: (f) => { if (!f.name.trim()) return; st.supplies.push({ id: S.newId(st), householdId: st.settings.activeHouseholdId, name: f.name.trim(), category: 'Allzweck', fillPercent: 100, volumeMl: 1000, isEcoHomeRemedy: false, phNote: '', dosageHint: '', hazardWarning: '', storageLocation: 'Putzschrank', isArchived: false, updatedAt: now() }); commit(false); supplySheet(); },
  load: (f) => { const w = ui.wash, p = L.washProgram(w.m, w.c, w.s), min = +f.min; st.laundryLoads.push({ id: S.newId(st), householdId: st.settings.activeHouseholdId, title: w.m, category: w.c, temperatureC: p.temp, spinRpm: p.spin, weightKg: 5, detergentType: p.agent, durationMinutes: min, startedAt: now(), finishedAt: now() + min * 60000, status: 'Fertig', ecoMode: p.temp <= 40, notes: '' }); startTimer(`Wäsche: ${w.m}`, min); closeSheet(); commit(); },
  setup: (f) => { S.createHousehold(st, ui.tpl, f.name.trim(), f.people.split(',').map((x) => x.trim().slice(0, 40)).filter(Boolean)); commit(); }, house2: (f) => { forms.setup(f); ui.room = ui.member = 0; closeSheet(); render(); },
};
const setupForm = (id) => `<form data-form="${id}"><div class="tpls">${D.householdTemplates.map((t) => `<button type="button" class="tpl${ui.tpl === t.id ? ' on' : ''}" data-act="tpl" data-v="${t.id}"><b>${esc(t.title)}</b><small>${t.defaultRooms.length} Räume</small></button>`).join('')}</div><label class="field">Name deines Zuhauses<input name="name" maxlength="40" placeholder="Zuhause"></label><label class="field">Wer putzt mit?<input name="people" maxlength="200" placeholder="Alex, Sam"></label><button class="btn wide">Los geht’s</button></form>`;

async function tryUnlock() { if (await N.unlock()) { locked = false; render(); } }
function render() {
  theme(); const app = $('#app');
  if (locked) { app.innerHTML = `<div class="lock"><h1>PutzPilot</h1><p>Gesperrt</p><button class="btn" data-act="unlock">Entsperren</button></div>`; return; }
  if (!st.settings.onboarded) { app.innerHTML = `<main class="welcome"><h1>Sauber, ohne nachzudenken.</h1><p>Du sagst, wie viel Zeit du hast. PutzPilot zeigt, was heute wirklich dran ist.</p><h2>Wie wohnst du?</h2>${setupForm('setup')}<p class="hint">Kein Konto, keine Werbung. Alles bleibt auf deinem Gerät.</p></main>`; return; }
  const old = $('main'), top = old && old.dataset.tab === tab ? old.scrollTop : 0, rows = [...document.querySelectorAll('main .chips')].map((c) => c.scrollLeft), focus = document.activeElement?.id, caret = document.activeElement?.selectionStart;
  app.innerHTML = `<main class="scroll" data-tab="${tab}">${pages[tab]()}</main><nav>${[['heute', 'Heute'], ['raeume', 'Räume'], ['waesche', 'Wäsche'], ['wissen', 'Wissen'], ['mehr', 'Mehr']].map(([i, l]) => `<button data-act="tab" data-v="${i}" class="${tab === i ? 'on' : ''}" ${tab === i ? 'aria-current="page"' : ''}>${ic(i)}<span>${l}</span></button>`).join('')}</nav>`;
  const m = $('main'); m.scrollTop = top; if (old?.dataset.tab === tab) document.querySelectorAll('main .chips').forEach((c, i) => { c.scrollLeft = rows[i] || 0; }); else m.classList.add('enter');
  if (focus) { const f = document.getElementById(focus); if (f?.type === 'search') { f.focus(); f.setSelectionRange(caret, caret); } }
}
document.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (!el) return; if (!['close', 'edit', 'done'].includes(el.dataset.act)) N.buzz(st.settings.haptics); actions[el.dataset.act]?.(el.dataset.v, el); });
document.addEventListener('change', async (e) => {
  if (e.target.id === 'file') { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const n = S.importJson(await f.text()); if (await ask('Sicherung einlesen?', `Die Datei enthält ${n.tasks.length} Aufgaben und ${n.completions.length} Einträge. Sie ersetzt alle Daten auf diesem Gerät.`, 'Ersetzen')) { n.settings.lock = st.settings.lock; n.settings.timer = null; st = n; ui.room = ui.member = 0; commit(); toast('Sicherung eingelesen'); } } catch (x) { toast(x.message); } return; }
  changes[e.target.dataset.chg]?.(e.target);
});
document.addEventListener('input', (e) => { const k = e.target.dataset.inp; if (!k) return; ui[k] = e.target.value; if (k === 'knowQ') $('#klist').innerHTML = knowList(); else render(); });
document.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; forms[f.dataset.form]?.(Object.fromEntries(new FormData(f)), f.dataset.v); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (st.settings.lock) { locked = true; closeSheet(); render(); } } else if (locked) tryUnlock(); else { if (!$('#sheet').innerHTML) render(); N.planReminders(st); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
setInterval(() => { const t = st.settings.timer; if (!t) return; if (t.end <= now()) { const { label } = t; st.settings.timer = null; commit(); N.buzz(st.settings.haptics, 'SUCCESS'); toast(`${label}: Zeit abgelaufen`); } else { const c = $('#clock'); if (c) c.textContent = mmss(t.end - now()); } }, 1000);
N.features().then((f) => { feat = f; if (tab === 'mehr') render(); });
render(); if (locked) tryUnlock(); else if (st.settings.onboarded) N.planReminders(st);
if (window.__demo) window.__pp = { S, L, get state() { return st; }, set state(v) { st = v; commit(); }, go: actions.tab };
