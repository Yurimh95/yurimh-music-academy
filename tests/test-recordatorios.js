// Recordatorios para volver (2026-12-01): nudge_* llegan solo por push, no salen en la campanita,
// la app registra la entrada con su zona horaria (presence_touch) y tocarlos lleva a su sección.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = []; let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  const url = require('url').pathToFileURL(path.join(__dirname, 'test.html')).href;
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, timezoneId: 'America/Mexico_City' });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const N = (id, kind, extra) => ({ id, user_id: 's1', kind, actor_id: null, target_id: null, extra, created_at: new Date().toISOString(), read_at: null, pushed_at: null });
  await p.addInitScript(`window.__ME="s1";`);
  await p.goto(url); await p.waitForTimeout(400);

  ok(await p.evaluate(() => (window.__presence || {}).s1 && window.__presence.s1.tz === 'America/Mexico_City'), 'Al entrar se guarda la última entrada con la zona horaria del dispositivo');

  // Recordatorios: no salen en la campanita ni cuentan
  const before = await p.evaluate(() => unreadNotifs());
  await p.evaluate(([a, b, c, d]) => { S.notifs.unshift(a, b, c, d); render(); }, [
    N('z1', 'nudge_homework', '«Nos hacemos citaristas tocando la cítara.» — Aristóteles\n«Escalas» vence mañana. ¿Un último repaso hoy, Ana?'),
    N('z2', 'nudge_streak', '«La gota horada la piedra.» — Ovidio\nLlevas 5 días seguidos.'),
    N('z3', 'nudge_inactive', '«Carpe diem.» — Horacio\nUna semana sin verte por aquí.'),
    N('z4', 'nudge_listening', '«No está en ninguna parte quien está en todas.» — Séneca\n«X» sigue esperándote')]);
  ok(await p.evaluate(() => unreadNotifs()) === before, 'Los recordatorios no suben la campanita');
  await p.click('.bell'); await p.waitForTimeout(300);
  ok(!(await p.textContent('#notifBox')).includes('Aristóteles'), 'Los recordatorios no salen en la lista de la campanita');
  await p.keyboard.press('Escape');
  ok(await p.evaluate(() => notifText(S.notifs.find(n => n.id === 'z2')).startsWith('<b>«La gota')), 'El texto se pinta con la cita en negrita');

  // Tocar el aviso del móvil lleva a su sección
  for (const [id, sec] of [['z1', 'homework'], ['z2', 'listening'], ['z3', 'feed'], ['z4', 'listening']]) {
    await p.evaluate(i => { S.section = 'profile'; render(); openNotifFromUrl('?n=' + i); }, id); await p.waitForTimeout(300);
    ok(await p.evaluate(() => S.section) === sec, `Aviso ${id} abre ${sec}`);
  }

  // Al volver a la app se dan por leídos (presence_touch)
  await p.evaluate(() => { window.__DB.notifications.push({ id: 'z5', user_id: 's1', kind: 'nudge_streak', extra: 'a\nb', created_at: new Date().toISOString(), read_at: null }); presenceAt = 0; presenceTouch(); });
  await p.waitForTimeout(200);
  ok(await p.evaluate(() => !!window.__DB.notifications.find(n => n.id === 'z5').read_at), 'Al entrar se marcan como leídos los recordatorios pendientes');

  // En la vista de alumno del profesor no se registra nada
  const q = await ctx.newPage();
  await q.addInitScript(`window.__ME="t1";`); await q.goto(url); await q.waitForTimeout(400);
  await q.evaluate(() => { window.__presence = {}; enterPreview(); presenceAt = 0; presenceTouch(); }); await q.waitForTimeout(200);
  ok(await q.evaluate(() => !Object.keys(window.__presence).length), 'Vista de alumno: no registra entradas');

  ok(!errors.length, 'Sin errores en consola' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTodo bien');
  process.exit(fails ? 1 : 0);
})();
