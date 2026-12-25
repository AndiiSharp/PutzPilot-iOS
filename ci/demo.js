// Nur fuer den Simulator (ci/sim.sh): Selbsttest und automatischer Rundgang fuer das Vorschauvideo. Nie im Store-Build.
(function () {
  const D = window.DEMO, q = new URLSearchParams({ noonb: '1', lang: D.lang, ...(D.query || {}) }); window.__demo = true;
  history.replaceState(null, '', '?' + q);
  const errs = (D.errs = []); addEventListener('error', (e) => errs.push(String(e.message))); addEventListener('unhandledrejection', (e) => errs.push(String(e.reason?.message || e.reason)));
  const wait = (D.wait = (ms) => new Promise((r) => setTimeout(r, ms)));
  D.until = async (f, ms = 20000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('Zeit abgelaufen: ' + f); await wait(100); } };
  D.report = async (r) => { r.errors = errs; r.ok = r.ok && !errs.length; if (window.Capacitor?.isNativePlatform?.()) await Capacitor.nativePromise('Filesystem', 'writeFile', { path: 'selftest.json', data: JSON.stringify(r), directory: 'DOCUMENTS', encoding: 'utf8' }); window.__report = r; };
  // Farbtafeln markieren Anfang und Ende der Aufnahme, danach wird exakt darauf zugeschnitten
  D.mark = async (on, col) => { let m = document.getElementById('mark'); if (on) { m = document.createElement('div'); m.id = 'mark'; m.style.cssText = `position:fixed;inset:0;z-index:2147483647;background:${col}`; document.body.append(m); } else m?.remove(); };
  const fg = document.createElement('div'); fg.style.cssText = 'position:fixed;left:50%;top:115%;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(140,140,150,.42);border:2px solid rgba(255,255,255,.85);box-shadow:0 2px 10px rgba(0,0,0,.35);z-index:2147483000;pointer-events:none;transition:left .42s ease,top .42s ease,transform .12s';
  D.tap = async (sel, after = 700) => {
    fg.isConnected || document.body.append(fg); const el = typeof sel === 'string' ? document.querySelector(sel) : sel(); if (!el) { errs.push('nicht gefunden: ' + sel); return; }
    const r = el.getBoundingClientRect(); fg.style.left = r.left + r.width / 2 + 'px'; fg.style.top = r.top + r.height / 2 + 'px'; await wait(460); fg.style.transform = 'scale(.78)'; await wait(110); fg.style.transform = ''; el.click(); await wait(after);
  };
  D.park = () => { fg.style.top = '115%'; };
  D.text = (t, root = document) => [...root.querySelectorAll('button,a,label')].filter((b) => b.getClientRects().length && b.innerText.trim().toLowerCase().includes(t.toLowerCase())).sort((a, b) => a.innerText.length - b.innerText.length)[0];
  D.scroll = async (dy, ms = 900) => { const s = document.querySelector('.scroll'), y0 = s.scrollTop, t0 = performance.now(); await new Promise((res) => { const f = (t) => { const k = Math.min(1, (t - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2; s.scrollTop = y0 + dy * e; k < 1 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); }); await wait(250); };
  D.go = (self, video, prep) => addEventListener('load', async () => {
    try {
      await D.until(D.ready); await prep?.();
      if (D.mode === 'selftest') { await D.report(await self()); return; }
      if (D.mode === 'video') { await D.mark(true, '#ff00ff'); await wait(2500); D.mark(false); await video(); D.park(); await D.mark(true, '#00ff00'); D.done = true; }
    } catch (e) { errs.push(String(e?.stack || e)); await D.report({ ok: false }); }
  });
})();
// PutzPilot: Beispieldaten, Selbsttest der nativen Teile und Rundgang.
(function () {
  const D = window.DEMO, wait = D.wait; D.ready = () => window.__pp && document.querySelector('main');
  D.seed = () => {
    const { S, L } = __pp, s = S.empty(), now = Date.now(), day = L.DAY; S.createHousehold(s, 'couple', 'Zuhause', ['Mia', 'Jonas'], now);
    // 11 Wochen Verlauf, die letzten 9 Tage ohne Luecke
    let z = 7; const rnd = () => (z = (z * 16807) % 2147483647) / 2147483647, h = S.active(s);
    for (let d = 77; d >= 1; d--) { const n = d < 10 ? 1 + (rnd() > 0.4) : Math.floor(rnd() * 3.2); for (let i = 0; i < n; i++) { const t = h.tasks[Math.floor(rnd() * h.tasks.length)], old = t.lastDoneAt; S.complete(s, t.id, now - d * day - i * 3600000); if (d > 6) t.lastDoneAt = old; } }
    h.tasks.forEach((t, i) => { t.lastDoneAt = now - t.intervalDays * day * [0.3, 1.05, 0.55, 0.15, 0.7, 0.4, 1.12, 0.25][i % 8]; });
    s.supplies.forEach((x, i) => { x.fillPercent = [80, 15, 55, 90, 40][i % 5]; });
    const w = h.info.id; [['Handtücher', 60, 2], ['Buntwäsche', 40, 4], ['Sportkleidung', 30, 6]].forEach(([title, temperatureC, d]) => s.laundryLoads.push({ id: S.newId(s), householdId: w, title, category: 'Bunt', temperatureC, spinRpm: 1200, weightKg: 5, detergentType: 'Colorwaschmittel', durationMinutes: 90, startedAt: now - d * day, finishedAt: now - d * day + 5400000, status: 'Fertig', ecoMode: true, notes: '' }));
    s.photos.push({ id: S.newId(s), householdId: w, title: 'Lieblingspullover', category: 'Pflege', filePath: '', ocrSummary: '30 °C · 80 % Baumwolle · nicht in den Trockner', rawOcrText: '80% Baumwolle 20% Polyester 30°C', isArchived: false, createdAt: now - day });
    s.settings.theme = 'light'; __pp.state = s;
  };
  const LINES = ['PFLEGEHINWEIS', '80% Baumwolle', '20% Polyester', 'Waschen bei 30°C', 'Nicht bleichen'];
  const draw = () => { const c = document.createElement('canvas'); c.width = 900; c.height = 700; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 900, 700); x.fillStyle = '#111'; x.font = '52px Helvetica, sans-serif'; LINES.forEach((l, i) => x.fillText(l, 60, 120 + i * 104)); return c.toDataURL('image/jpeg', 0.92).split(',')[1]; };
  D.go(async () => {
    const r = {}, { S, L } = __pp, P = Capacitor.Plugins.PutzPilotNative || Capacitor.registerPlugin('PutzPilotNative');
    r.features = await P.features(); const o = await P.recognize({ data: draw() }); r.text = o.text; r.ocr = /baumwolle/i.test(o.text) && /30\s?°?\s?C/i.test(o.text); r.label = L.parseLabel(o.text).facts;
    r.privacy = await P.setPrivacy({ on: true }).then(() => P.setPrivacy({ on: false })).then(() => true, (e) => String(e));
    D.seed(); const n = __pp.state.completions.length; document.querySelector('.tick').click(); await wait(400); r.done = __pp.state.completions.length === n + 1; document.querySelector('[data-act=undo]').click(); await wait(400); r.undo = __pp.state.completions.length === n;
    const back = S.importJson(S.exportJson(__pp.state)); r.backup = back.tasks.length === __pp.state.tasks.length && back.completions.length === n;
    r.tabs = []; for (const t of ['raeume', 'waesche', 'wissen', 'mehr', 'heute']) { __pp.go(t); await wait(250); r.tabs.push(document.querySelector('main').innerText.length > 100); }
    r.ok = r.ocr && r.privacy === true && r.done && r.undo && r.backup && r.tabs.every(Boolean); return r;
  }, async () => {
    const tab = (i) => () => document.querySelectorAll('nav button')[i];
    await wait(1100); await D.tap(() => D.text('45 Min'), 900); await D.tap('.tick', 1500); D.park(); await D.scroll(620, 1300); await wait(500); await D.scroll(-620, 500);
    await D.tap(tab(1), 1100); await D.tap('.room', 1400); await D.tap(tab(2), 900); await D.tap(() => D.text('Wolle'), 1000); D.park(); await wait(500);
    await D.tap(tab(3), 900); await D.tap('summary', 1700); await D.tap(tab(4), 700); D.park(); await D.scroll(420, 800); await D.tap(() => D.text('Dunkel'), 1100); await D.tap(tab(0), 1700);
  }, async () => { if (D.mode === 'video') D.seed(); });
})();
