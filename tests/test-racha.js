// Racha y rango de Escucha analítica (2026-11-28), deberes ligados a un objetivo y fechas límite en la Agenda.
// Marta (s1) lleva 2 días seguidos y 1.690 puntos (Plata I) y tiene una escucha pendiente para hoy.
// Al terminarla hoy (3 días, ×1,21) gana 30 puntos y asciende a Oro III: celebración y aviso al profesor.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
// Navegación: menú lateral, barra inferior (móvil), barra superior (Mensajes) o menú de la cuenta (Perfil, Ajustes)
const navTo = async (p, s) => {
  if (await p.locator(".dm.open .dm-back:visible").count()) { await p.click(".dm.open .dm-back"); await p.waitForTimeout(80); } // móvil: el chat abierto tapa las barras (como WhatsApp)
  const sel = `.nav button[data-s=${s}]:visible, .tabbar button[data-s=${s}]:visible, .top-r button[data-s=${s}]:visible, .stu-tabs button[data-s=${s}]:visible`;
  if (await p.locator(sel).count()) return p.click(sel);
  if (['homework', 'payments', 'agenda'].includes(s) && await p.locator('.nav button[data-s=students]:visible, .tabbar button[data-s=students]:visible').count()) { // profesor: pestañas de Alumnos
    await p.click('.nav button[data-s=students]:visible, .tabbar button[data-s=students]:visible'); await p.waitForTimeout(80); return p.click(`.stu-tabs button[data-s=${s}]`); }
  await p.click('.avbtn'); await p.waitForTimeout(80);
  if (await p.evaluate(s => S.section === s, s)) return; // en el móvil la foto lleva directa al Perfil
  await p.click(`.memenu [data-s=${s}]`);
};
const W = {}; new Function('window', fs.readFileSync(path.join(__dirname, 'seed.js'), 'utf8'))(W);
const day = (n, h = 12) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return d.toISOString(); };
const ymd = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const FULL = { highlights: 'a', likes: 'b', dislikes: 'c', learned: 'd', would_use: 'e', would_never_use: 'f' };
const seed = JSON.parse(JSON.stringify(W.__DB_SEED));
seed.listening_items.push({ id: 'i3', title: 'Texas Flood', url: 'https://youtu.be/tf', kind: 'song', brief: null, created_at: '2026-01-03', duration_sec: 300 });
seed.profiles.find(x => x.id === 's1').rank_seen = 5; // ya vio Plata I
// Catálogo de 15.500 puntos en total: Plata I desde 1240 (8 %), Oro III desde 1705 (11 %), Mito desde 13.950 (90 %)
const catOthers = seed.listening_items.reduce((s, i) => s + 20 + Math.floor((i.duration_sec || 0) / 60), 0);
seed.listening_items.push({ id: 'ibig', title: 'Playlist de relleno', url: 'https://open.spotify.com/playlist/big', kind: 'playlist', brief: null, created_at: '2026-01-04', duration_sec: (15500 - 20 - catOthers) * 60 });
seed.listening_assignments = seed.listening_assignments.filter(a => a.student_id !== 's1').concat([
  { id: 'r1', item_id: 'i1', student_id: 's1', note: null, due_date: null, assigned_at: day(-3, 10), listened: true, listened_at: day(-2), answers: FULL, updated_at: day(-2), completed_at: day(-2), points: 900 },
  { id: 'r2', item_id: 'i2', student_id: 's1', note: null, due_date: null, assigned_at: day(-3, 10), listened: true, listened_at: day(-1), answers: FULL, updated_at: day(-1), completed_at: day(-1), points: 790 },
  { id: 'r3', item_id: 'i3', student_id: 's1', note: null, due_date: ymd(0), assigned_at: day(-3, 10), listened: false, listened_at: null, answers: {}, updated_at: day(-3), completed_at: null },
  // Vencida anteayer: al terminarla da (20 + 5) × ½ = 13 (sin multiplicador desde la v4, aunque la fila tenga mult 2)
  { id: 'r4', item_id: 'i3', student_id: 's1', note: null, due_date: ymd(-2), assigned_at: day(-5, 10), listened: false, listened_at: null, answers: {}, updated_at: day(-5), completed_at: null, mult: 2 }
]);
seed.homework_tasks.find(h => h.id === 'h1').due_date = ymd(0);

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = []; let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  async function open(me, db, vp = { width: 1400, height: 900 }) {
    const ctx = await browser.newContext({ viewport: vp });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    page.on('dialog', d => d.accept());
    await page.addInitScript(`window.__ME=${JSON.stringify(me)}`);
    await page.addInitScript(`window.__DB_OVERRIDE=${JSON.stringify(db)}`);
    await page.goto(require('url').pathToFileURL(path.join(__dirname, 'test.html')).href);
    await page.waitForTimeout(600);
    return page;
  }
  const goto = async (p, s) => { await navTo(p, s); await p.waitForTimeout(250); };
  const snapshot = p => p.evaluate(() => JSON.parse(JSON.stringify(window.__DB)));
  const shot = (p, n) => p.screenshot({ path: path.join(__dirname, 'shots', n) });

  // ================= ALUMNA: racha y rango =================
  let p = await open('s1', seed);
  const st = await p.evaluate(() => streakOf('s1'));
  ok(st.cur === 2 && st.best === 2 && !st.todayDone && st.atRisk, `Racha calculada: 2 días, en riesgo (${JSON.stringify(st)})`);
  ok(await p.locator('.fy-chip', { hasText: '🔥 2 días' }).count() === 1, 'Inicio: chip "🔥 2 días" en Para ti');
  ok(await p.locator('.celebrate').count() === 0, 'Al entrar no hay celebración (ya vio su rango)');
  await goto(p, 'listening');
  const card = p.locator('[data-rank-card]');
  ok(await card.count() === 1, 'Escucha analítica: tarjeta de rango arriba');
  const ct = await card.innerText();
  ok(/Plata I\b/.test(ct) && /1690 puntos/.test(ct), 'La tarjeta dice "Plata I · 1690 puntos" (en español, 4 cifras van sin punto)');
  ok(/Te faltan 15 para Oro III/.test(ct), 'Progreso: "Te faltan 15 para Oro III" (11 % de 15.500)');
  ok(/2 días seguidos/.test(ct) && /Medalla sin chispas/.test(ct) && /Chispas a los 7 días · te faltan 5 días/.test(ct), 'Racha: 2 días, sin chispas y "chispas a los 7 días"');
  ok(await card.locator('.rk-medal[class*=" fl"]').count() === 0, 'Sin racha de 7 días, la medalla no tiene aura');
  ok(/no perder la racha/.test(ct), 'Avisa de que hoy hay que terminar una');
  ok(await card.locator('svg.emb').count() === 1, 'La tarjeta lleva la medalla');
  await shot(p, 'rango-tarjeta.png');
  await card.locator('.rk-medal').click(); await p.waitForTimeout(300);
  ok(await p.locator('.modal .rk-rung').count() === 8, 'Todos los rangos a la vista (8)');
  ok(await p.locator('.modal .rk-rung.locked').count() === 6 && await p.locator('.modal .rk-rung.cur').count() === 1, 'Conseguidos Bronce y Plata; el resto bloqueados');
  ok(/Mito/.test(await p.locator('.modal').innerText()) && /13\.950/.test(await p.locator('.modal').innerText()), 'Se ve hasta dónde se llega en puntos (Mito, 13.950)');
  await shot(p, 'rango-lista.png');
  await p.click('.modal [data-action="close"]'); await p.waitForTimeout(200);

  // Termina la escucha de hoy (escuchada + 6 respuestas): a tiempo y con ×1 → 20 + 5 min = 25 puntos
  await p.click('[data-action="open-assign"][data-id="r3"]'); await p.waitForTimeout(300);
  for (const k of Object.keys(FULL)) await p.fill(`[data-q="${k}"]`, 'Respuesta ' + k);
  await p.click('[data-action="ls-send"]');
  await p.waitForTimeout(1600);
  let db = await snapshot(p);
  const r3 = db.listening_assignments.find(a => a.id === 'r3');
  ok(!!r3.completed_at, 'La escucha queda terminada (completed_at lo pone la base de datos)');
  ok(r3.points === 25, `Puntos: 20 + 5 minutos = 25 (${r3.points})`);
  ok(db.notifications.some(n => n.user_id === 't1' && n.kind === 'rank' && n.extra === 'Oro III' && n.actor_id === 's1'), 'Aviso al profesor: ha ascendido a Oro III');
  ok(await p.locator('.celebrate').count() === 0, 'La celebración espera a que se cierre la ventana de la escucha');
  await p.click('.modal [data-action="close"]'); await p.waitForTimeout(700);
  ok(await p.locator('.celebrate svg.emb').count() === 1, 'Celebración con la medalla al cerrar la ventana');
  ok(/ascendido a Oro III/.test(await p.locator('.celebrate').innerText()), 'Celebración: "¡Has ascendido a Oro III!"');
  await shot(p, 'rango-celebracion.png');
  await p.click('.celebrate [data-action="close"]'); await p.waitForTimeout(300);
  db = await snapshot(p);
  ok(db.profiles.find(x => x.id === 's1').rank_seen === 6, 'El rango queda visto (rank_seen = 6)');
  const ct2 = await p.locator('[data-rank-card]').innerText();
  ok(/Oro III/.test(ct2) && /3 días seguidos/.test(ct2) && /Hoy ya has sumado/.test(ct2), 'Tarjeta: Oro III, 3 días y "hoy ya has sumado"');

  // Desmarcar y volver a marcar no cambia la fecha ni los puntos; el alumno no puede inventárselos
  const again = await p.evaluate(async () => {
    await sb.from('listening_assignments').update({ listened: false }).eq('id', 'r3');
    const { data } = await sb.from('listening_assignments').update({ listened: true }).eq('id', 'r3').select();
    return data[0];
  });
  ok(again.completed_at === r3.completed_at && again.points === 25, 'Desmarcar y volver a marcar no cambia completed_at ni los puntos');
  const forge = await p.evaluate(async () => (await sb.from('listening_assignments').update({ completed_at: '2020-01-01T00:00:00Z', points: 99999, mult: 9 }).eq('id', 'r1').select()).data[0]);
  ok(forge.completed_at !== '2020-01-01T00:00:00Z' && forge.points === 900 && (forge.mult || 1) === 1, 'El alumno no puede inventarse completed_at, puntos ni multiplicador');

  // La vencida: mitad de puntos
  await goto(p, 'listening');
  await p.click('.tabs [data-f="all"]'); await p.waitForTimeout(250);
  await p.click('[data-action="open-assign"][data-id="r4"]'); await p.waitForTimeout(300);
  for (const k of Object.keys(FULL)) await p.fill(`[data-q="${k}"]`, 'Respuesta ' + k);
  await p.click('[data-action="ls-send"]');
  await p.waitForTimeout(1600);
  db = await snapshot(p);
  ok(db.listening_assignments.find(a => a.id === 'r4').points === 13, `Vencida: (20 + 5) × ½ = 13, sin multiplicador (${db.listening_assignments.find(a => a.id === 'r4').points})`);
  ok(await p.evaluate(() => lateOf(S.assigns.find(a => a.id === 'r4')) && !lateOf(S.assigns.find(a => a.id === 'r3'))), 'lateOf: la vencida es tarde, la de hoy no');
  ok(/mitad/.test((await p.locator('.toast').allInnerTexts()).join(' | ')), 'Aviso: "la mitad, por terminarla tarde"');
  await p.click('.modal [data-action="close"]'); await p.waitForTimeout(400);

  // Perfil: su medalla (pública)
  await goto(p, 'profile');
  ok(await p.locator('#rankPanel svg.emb').count() === 1 && /Oro III/.test(await p.locator('#rankPanel').innerText()), 'Perfil: bloque "Tu rango" con la medalla');
  ok(/Lo ven tus compañeros/.test(await p.locator('#rankPanel').innerText()), 'Perfil: avisa de que la medalla es pública');
  await shot(p, 'rango-perfil.png');

  // Reglas: un día con algo pendiente y nada terminado la rompe; sin nada pendiente no se toca
  const rules = await p.evaluate(({ d }) => {
    const keep = S.assigns; const mk = (assigned, done) => ({ student_id: 'zz', assigned_at: assigned, completed_at: done });
    S.assigns = [mk(d[6], d[5]), mk(d[6], d[4]), mk(d[6], null), mk(d[6], d[1])]; // pendiente el día -3, -2: se rompe
    const a = streakOf('zz');
    S.assigns = [mk(d[6], d[5]), mk(d[6], d[4]), mk(d[1], d[0])];             // sin nada pendiente entre medias: congelada
    const b = streakOf('zz');
    S.assigns = keep; return [a, b];
  }, { d: [0, 1, 2, 3, 4, 5, 6].map(n => day(-n)) });
  ok(rules[0].cur === 1 && rules[0].best === 2, `Un día con algo pendiente y sin terminar nada rompe la racha (${JSON.stringify(rules[0])})`);
  ok(rules[1].cur === 3 && !rules[1].atRisk, `Días sin nada pendiente no la rompen (${JSON.stringify(rules[1])})`);
  const mults = await p.evaluate(() => [flameOf(6), flameOf(7), flameOf(14), flameOf(30), rankOf(13950).name, rankOf(13949).name, rankOf(0).name, catalogPts()]);
  ok(JSON.stringify(mults) === JSON.stringify([0, 1, 2, 3, 'Mito', 'Leyenda I', 'Bronce III', 15500]), `Llamas a los 7/14/30 días y rangos (${mults})`);
  const flameHtml = await p.evaluate(() => medalHtml(2, 3));
  ok(!/aura|fl-svg|feTurbulence/.test(flameHtml), 'El aura va solo en el contorno (CSS): ni fuego ni manchas detrás');
  const spk = await p.evaluate(() => [medalHtml(4, 2, '14 días'), medalHtml(4, 0, '3 días')]);
  ok(/rk-sparks/.test(spk[0]) && /rk-tag">14 días/.test(spk[0]) && !/rk-sparks/.test(spk[1]) && /rk-tag dim">3 días/.test(spk[1]), 'Racha: inscripción gris desde el primer día; color y chispas a los 7');
  const afterStudent = await snapshot(p);

  // ================= OTRA ALUMNA: lo público y lo privado =================
  let q = await open('s2', afterStudent);
  const pub = await q.evaluate(async () => (await sb.rpc('get_listening_badge', { p_user: 's1' })).data);
  ok(pub.length === 1 && pub[0].points === 1728 && pub[0].best_days === 3 && pub[0].flame === 0 && pub[0].current_days === undefined, `Luis ve la medalla y el récord de Marta (${JSON.stringify(pub)})`);
  const peek = await q.evaluate(async () => (await sb.from('listening_assignments').select('*').eq('student_id', 's1')).data.length);
  ok(peek === 0, 'Luis no ve las escuchas (ni la racha de hoy) de Marta');
  await q.evaluate(() => profileModal('s1')); await q.waitForTimeout(500);
  ok(await q.locator('.modal .pf-rank svg.emb').count() === 1 && /Oro III/.test(await q.locator('.modal .pf-rank').innerText()), 'Perfil de Marta: su medalla Oro III');
  await shot(q, 'rango-perfil-ajeno.png');
  await q.click('.modal [data-action="close"]'); await q.waitForTimeout(200);
  await q.evaluate(() => profileModal('t1')); await q.waitForTimeout(500);
  ok(await q.locator('.modal .pf-rank svg.emb').count() === 1 && /Mito/.test(await q.locator('.modal .pf-rank').innerText()), 'Perfil del profesor: siempre Mito');
  await q.context().close();

  // ================= PROFESOR =================
  let t = await open('t1', afterStudent);
  ok(await t.evaluate(() => /ascendido a <b>Oro III/.test(notifText(S.notifs.find(n => n.kind === 'rank') || {}))), 'Campanita: "Marta ha ascendido a Oro III"');
  await t.evaluate(() => studentDetailModal('s1')); await t.waitForTimeout(300);
  const ficha = await t.locator('.stu-page').innerText();
  ok(/Rango y racha/.test(ficha) && /Oro III/.test(ficha) && /3 días seguidos/.test(ficha), 'Ficha: rango Oro III y racha de 3 días');
  await goto(t, 'profile');
  ok(/Mito/.test(await t.locator('#rankPanel').innerText()) && await t.locator('#rankPanel svg.emb').count() === 1, 'El profesor ve su Mito en su Perfil');
  // Al mandar una escucha: ×1 a Marta (3 días de racha); ×2 a Luis si lleva 14 días seguidos
  const m1 = await t.evaluate(async () => (await sb.from('listening_assignments').insert({ item_id: 'i9x', student_id: 's1' }).select()).data[0].mult);
  ok(m1 === 1, 'Escucha nueva para Marta: sin multiplicador');
  await t.evaluate(() => { const d = n => { const x = new Date(); x.setDate(x.getDate() - n); x.setHours(12, 0, 0, 0); return x.toISOString(); };
    for (let n = 14; n >= 1; n--) window.__DB.listening_assignments.push({ id: 'lz' + n, item_id: 'i1', student_id: 's2', assigned_at: d(n + 1), listened: true, answers: {}, completed_at: d(n), points: 20 }); });
  const m2 = await t.evaluate(async () => (await sb.from('listening_assignments').insert({ item_id: 'i3', student_id: 's2' }).select()).data[0].mult);
  ok(m2 === 1, 'Escucha nueva para Luis (14 días seguidos): tampoco hay multiplicador');
  const fl = await t.evaluate(async () => (await sb.rpc('get_listening_badge', { p_user: 's2' })).data[0].flame);
  ok(fl === 2, `Luis con 14 días: aura azul (nivel ${fl})`);

  // Agenda: fechas límite de deberes y escuchas en su día
  await goto(t, 'agenda');
  ok(await t.locator('.cal-dues').count() === 1, 'Agenda: fila de fechas límite');
  ok(await t.locator('.cal-due.hw', { hasText: 'Pentatónica' }).count() === 1, 'Agenda: deber de Marta para hoy');
  ok(await t.locator('.cal-due.ls', { hasText: 'Texas Flood' }).count() === 0, 'Agenda: la escucha ya terminada no sale');
  await shot(t, 'racha-agenda.png');
  await t.click('.cal-due.hw'); await t.waitForTimeout(250);
  ok(await t.locator('.modal .adue-row', { hasText: 'Marta' }).count() === 1, 'Agenda: al pulsar sale la lista del día');
  await t.click('.modal .adue-row'); await t.waitForTimeout(250);
  ok(await t.locator('.modal').count() === 0 && await t.locator('.stu-page [data-sdm-hw="s1"]').count() === 1, 'Agenda: desde la lista se abre la ficha');

  // Deberes con objetivo
  await goto(t, 'homework');
  await t.click('.hwnew'); await t.waitForTimeout(250);
  ok(await t.locator('#hwForm select[name=goal_id]').count() === 1, 'Nuevos deberes: campo "Le acerca al objetivo"');
  await t.check('#hwForm input[name=pick][value=s1]');
  ok(await t.locator('#hwForm select[name=goal_id] option[value=g5]').count() === 1, 'Con un alumno salen sus objetivos personales');
  await t.check('#hwForm input[name=pick][value=s2]');
  ok(await t.locator('#hwForm select[name=goal_id] option[value=g5]').count() === 0, 'Con dos alumnos, solo la lista general');
  await t.uncheck('#hwForm input[name=pick][value=s2]');
  await t.selectOption('#hwForm select[name=goal_id]', 'g5');
  await t.fill('#hwForm input[name=title]', 'Rasgueo de Wonderwall');
  await t.click('#hwForm button[type=submit]'); await t.waitForTimeout(400);
  let tdb = await snapshot(t);
  const hw = tdb.homework_tasks.find(h => h.title === 'Rasgueo de Wonderwall');
  ok(hw && hw.goal_id === 'g5' && hw.student_id === 's1', 'Deber guardado con el objetivo g5');
  ok(await t.locator('.hw .hwgoal', { hasText: 'Wonderwall entera' }).count() >= 1, 'El deber muestra el objetivo');
  const badGoal = await t.evaluate(async () => (await sb.from('homework_tasks').insert({ student_id: 's2', title: 'x', goal_id: 'g5' })).error);
  ok(!!badGoal, 'No se puede ligar un deber al objetivo personal de otro alumno');
  // Copiar a Luis: el objetivo personal de Marta no viaja
  await t.evaluate(id => hwCopyModal('s1', id), hw.id); await t.waitForTimeout(250);
  await t.check('#hwCopyForm input[name=pick][value=s2]');
  await t.click('#hwCopyForm button[type=submit]'); await t.waitForTimeout(400);
  tdb = await snapshot(t);
  ok(tdb.homework_tasks.some(h => h.student_id === 's2' && h.title === 'Rasgueo de Wonderwall' && !h.goal_id), 'Al copiar, el objetivo personal no se copia');
  await t.context().close();

  // ================= ALUMNA: marca el deber =================
  p = await open('s1', tdb);
  await goto(p, 'homework');
  ok(await p.locator('.hw .hwgoal', { hasText: 'Wonderwall entera' }).count() === 1, 'La alumna ve a qué objetivo le acerca');
  const forgeG = await p.evaluate(async id => (await sb.from('homework_tasks').update({ goal_id: 'g1' }).eq('id', id).select()).error, hw.id);
  ok(!!forgeG, 'La alumna no puede cambiar el objetivo');
  await p.click(`[data-action="hw-toggle"][data-id="${hw.id}"]`); await p.waitForTimeout(400);
  const msg = p.locator('.celebrate');
  ok(await msg.count() === 1 && /te acerca a tu objetivo/.test(await msg.innerText()) && /Tocar Wonderwall entera/.test(await msg.innerText()), 'Al marcarlo: "te acerca a tu objetivo: Tocar Wonderwall entera"');
  await shot(p, 'deber-objetivo.png');
  await p.click('[data-action="hw-goal-see"]'); await p.waitForTimeout(300);
  ok(await p.locator('#goalsPanel').count() === 1 && await p.evaluate(() => S.section) === 'homework' && await p.locator('.modal').count() === 0, '"Ver mis objetivos" lleva a Deberes');
  // Un deber sin objetivo sigue con el aviso pequeño de siempre
  await goto(p, 'homework');
  await p.click('[data-action="hw-toggle"][data-id="h2"]'); await p.waitForTimeout(300);
  ok(await p.locator('.celebrate').count() === 0, 'Sin objetivo no sale el mensaje');

  // Móvil: tarjeta de racha y Agenda sin desbordar
  const m = await open('s1', afterStudent, { width: 390, height: 800 });
  await goto(m, 'listening');
  const over = await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  ok(!over, 'Móvil: sin scroll lateral en Escucha analítica');
  await shot(m, 'racha-movil.png');

  ok(!errors.length, 'Sin errores de JS' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
