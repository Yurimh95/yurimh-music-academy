// Miembros (2026-12-01): cuentas de la comunidad sin clases. Registro, aprobación con su primer pago (sin mes de prueba),
// pagos de suscripción que alargan el acceso, archivado automático, reactivar pagando y escaparate de Deberes.
const { chromium } = require('playwright');
const path = require('path'), url = require('url');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };

// s4: miembro pendiente de aprobar (adulto). s5: miembro aprobado que pagó hace 5 días (para entrar como él).
const MEMBERS = `(() => {
  const today = new Date(), k = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const since = new Date(today); since.setDate(since.getDate() - 5);
  const until = new Date(since); until.setMonth(until.getMonth() + 1); until.setDate(until.getDate() - 1);
  let seed;
  Object.defineProperty(window, '__DB_SEED', { configurable: true, get() { return seed; }, set(v) {
    v.profiles.push({ id: 's4', display_name: 'Sara', email: 'sara@x.com', role: 'student', approved: false, nickname: null, avatar: null, birth_date: '1995-04-04', family_dm_ok: false, membership: 'member', member_since: null, member_until: null, install_prompted_at: '2026-01-01' });
    v.profiles.push({ id: 's5', display_name: 'Pablo', email: 'pablo@x.com', role: 'student', approved: true, nickname: null, avatar: null, birth_date: '1990-01-01', family_dm_ok: false, membership: 'member', member_since: k(since), member_until: k(until), install_prompted_at: '2026-01-01' });
    v.payments_records.push({ id: 'pm5', student_id: 's5', kind: 'subscription', period: k(since).slice(0, 8) + '01', paid_on: k(since), amount: 10, months: 1, created_at: since.toISOString() });
    seed = v; } });
})();`;

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = [];
  async function open(me, vp = { width: 1400, height: 900 }, extra = '') {
    const ctx = await browser.newContext({ viewport: vp });
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push('pageerror: ' + e.message));
    p.on('dialog', d => d.accept());
    await p.addInitScript(MEMBERS + (me ? `window.__ME=${JSON.stringify(me)};` : '') + extra);
    await p.goto(url.pathToFileURL(path.join(__dirname, 'test.html')).href);
    await p.waitForTimeout(500);
    return p;
  }
  const w = (p, ms = 250) => p.waitForTimeout(ms);
  const st = (p, id) => p.evaluate(i => { const s = S.students.find(x => x.id === i); return s && { approved: s.approved, archived_at: s.archived_at, since: s.member_since, until: s.member_until, membership: s.membership }; }, id);

  console.log('Registro');
  let p = await open(null);
  await p.evaluate(() => { const o = sb.auth.signUp; sb.auth.signUp = async x => { window.__su = x; return o(x); }; });
  await p.click('[data-action=auth-mode][data-mode=register]'); await w(p, 100);
  ok(await p.locator('.join-opt input[value=class]:checked').count() === 1 && await p.locator('.join-opt').count() === 2, 'Al registrarse se elige entre clases y miembro (clases por defecto)');
  const fill = async birth => {
    await p.fill('#authForm [name=name]', 'Prueba'); await p.fill('#authForm [name=birth]', birth); await p.selectOption('#authForm [name=heard]', 'instagram');
    await p.fill('#authForm [name=email]', 'm@ejemplo.com'); await p.fill('#authForm [name=password]', 'contrasena123');
  };
  await p.click('.join-opt input[value=member]'); await fill('2012-01-01'); await p.click('#authBtn'); await w(p);
  ok(((await p.locator('.msg.bad').textContent()) || '').includes('mayores de 18') && !(await p.evaluate(() => window.__su)), 'Miembro menor de edad: no se registra y se le explica');
  await p.click('.join-opt input[value=member]'); await fill('1999-01-01'); await p.click('#authBtn'); await w(p);
  ok(await p.evaluate(() => window.__su && window.__su.options.data.membership === 'member'), 'Miembro adulto: el registro lleva membership = member');
  await p.click('[data-action=auth-mode][data-mode=register]'); await w(p, 100);
  await p.evaluate(() => { window.__su = null; }); await fill('2012-01-01'); await p.click('#authBtn'); await w(p);
  ok(await p.evaluate(() => window.__su && !('membership' in window.__su.options.data)), 'Clases: el registro no lleva membership (y los menores pueden)');
  await p.context().close();

  console.log('Profesor: aprobar, ficha y Pagos');
  p = await open('t1');
  await p.evaluate(() => { S.section = 'students'; render(); }); await w(p);
  ok((await p.textContent('.stu-pend')).includes('Quiere ser miembro') && (await p.textContent('.stu-pend')).includes('Quiere clases'), 'Pendientes: se ve quién quiere ser miembro y quién clases');
  ok((await p.textContent('.stu-prow:has-text("Sara") .sb-main')).includes('como miembro') && (await p.textContent('.stu-prow:has-text("Nuevo") .sb-main')).includes('como alumno'), 'El botón de aprobar dice lo que pidió cada uno');
  ok(await p.locator('.sb-menu').count() === 0, 'El desplegable empieza cerrado');
  await p.click('.stu-prow:has-text("Sara") .sb-arrow'); await w(p, 150);
  ok(await p.locator('.stu-prow:has-text("Sara") .sb-menu [data-as]').count() === 2, 'La flecha abre el desplegable con las dos opciones');
  await p.click('.phead'); await w(p, 150);
  ok(await p.locator('.sb-menu').count() === 0, 'Se cierra al pulsar fuera');
  await p.click('.stu-prow:has-text("Sara") .sb-main'); await w(p);
  ok(await p.locator('#paySubForm[data-approve]').count() === 1 && !(await st(p, 's4')).approved, 'Aprobar como miembro pide primero el pago (sin mes de prueba)');
  ok((await p.textContent('.modal')).includes('Para entrar tiene que pagar'), 'Y explica que el pago es lo que da acceso');
  await p.evaluate(() => closeModal()); await w(p);
  ok(!(await st(p, 's4')).approved, 'Si cancelas, no queda aprobado');
  await p.click('.stu-prow:has-text("Sara") .sb-main'); await w(p);
  await p.fill('#paySubForm [name=amount]', '10');
  await p.click('#paySubForm button[type=submit]'); await w(p, 400);
  let s4 = await st(p, 's4');
  const exp1 = await p.evaluate(() => { const t = dayKey(new Date()); return dayKey(new Date(new Date(addMonthsIso(t, 1) + 'T12:00') - 864e5)); });
  ok(s4.approved && s4.membership === 'member' && s4.since === await p.evaluate(() => dayKey(new Date())) && s4.until === exp1, 'Con el pago queda aprobado, con un mes desde el día del pago');
  ok((await p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '))).includes('acceso hasta el'), 'El aviso dice hasta cuándo tiene acceso');
  ok((await p.textContent('.stu-bar')).includes('2 miembros'), 'La lista dice cuántos son miembros');
  await p.click('.stu-prow:has-text("Nuevo") .sb-arrow'); await w(p, 150);
  await p.click('.stu-prow:has-text("Nuevo") .sb-menu [data-as=member]'); await w(p);
  await p.click('#paySubForm button[type=submit]'); await w(p, 400);
  const s3 = await st(p, 's3');
  ok(s3.approved && s3.membership === 'member' && !!s3.until, 'Quien pidió clases se puede aprobar directamente como miembro (con su pago)');
  await p.evaluate(() => { __DB.profiles.push({ id: 's6', display_name: 'Eva', email: 'eva@x.com', role: 'student', approved: false, nickname: null, avatar: null, birth_date: '1992-02-02', family_dm_ok: false, membership: 'member', member_since: null, member_until: null }); });
  await p.evaluate(async () => { await loadData(true); render(); }); await w(p);
  await p.click('.stu-prow:has-text("Eva") .sb-arrow'); await w(p, 150);
  await p.screenshot({ path: path.join(__dirname, 'shots', 'miembros-aprobar.png') });
  await p.click('.stu-prow:has-text("Eva") .sb-menu [data-as=class]'); await w(p);
  const s6 = await st(p, 's6');
  ok(s6.approved && !s6.membership && !s6.until, 'Y quien pidió ser miembro se puede aprobar como alumno de clases (sin pago)');
  await p.evaluate(() => studentDetailModal('s4')); await w(p);
  ok(await p.locator('.stu-page .mem-box').count() === 1 && (await p.textContent('.stu-page .mem-box')).includes('Hasta el') && !(await p.textContent('.stu-page')).includes('prueba'), 'Ficha: bloque de miembro con hasta cuándo tiene acceso, sin prueba');
  ok(await p.locator('.stu-page [data-sp=hw], .stu-page [data-sp=goals], #calNameInput').count() === 0, 'Ficha de un miembro: sin deberes, objetivos ni Google Calendar');
  await p.evaluate(() => { S.stuPage = null; S.section = 'homework'; render(); }); await w(p);
  ok(await p.locator('[data-action=hw-sel][data-id=s4], [data-action=hw-sel][data-id=s5]').count() === 0, 'Deberes (profesor): los miembros no salen');
  await p.click('.hwnew'); await w(p);
  ok(await p.locator('#hwForm input[name=pick][value=s4]').count() === 0, 'Nuevos deberes: no se puede elegir a un miembro');
  await p.evaluate(() => closeModal());
  await p.evaluate(() => { S.section = 'payments'; render(); }); await w(p);
  const row = p.locator('tr.payrow:has-text("Sara")');
  ok((await row.textContent()).includes('Suscripción') && !(await row.textContent()).includes('prueba'), 'Pagos: el miembro sale con su suscripción');
  await row.locator('[data-action=pay-sub]').click(); await w(p);
  await p.fill('#paySubForm [name=months]', '2'); await p.fill('#paySubForm [name=amount]', '20');
  await p.click('#paySubForm button[type=submit]'); await w(p, 400);
  s4 = await st(p, 's4');
  const exp2 = await p.evaluate(s => dayKey(new Date(new Date(addMonthsIso(addMonthsIso(s, 1), 2) + 'T12:00') - 864e5)), s4.since);
  ok(s4.until === exp2, 'Un pago de 2 meses suma 2 meses desde que se le acabaría');
  ok((await p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '))).includes('Acceso hasta el'), 'El aviso dice hasta cuándo tiene acceso');
  ok((await p.textContent('tr.payrow:has-text("Sara")')).includes('20 €') && (await p.textContent('tr.payrow:has-text("Sara")')).includes('2 meses'), 'El pago sale en la fila con su importe y sus meses');
  await p.evaluate(async () => { const r = S.payRecords.find(x => x.student_id === 's4' && x.months === 2); if (!confirm) return; await sb.from('payments_records').delete().eq('id', r.id); S.payRecords = S.payRecords.filter(x => x !== r); await memberRefresh('s4'); render(); }); await w(p, 400);
  ok((await st(p, 's4')).until === exp1, 'Al quitar ese pago vuelve a lo que cubría el primero');

  console.log('Fin de acceso y reactivar pagando');
  await p.evaluate(() => { const x = __DB.profiles.find(q => q.id === 's5'); const d = new Date(); d.setDate(d.getDate() + 3); x.member_until = dayKey(d); });
  await p.evaluate(() => __memberExpiry());
  ok(await p.evaluate(() => __DB.notifications.some(n => n.user_id === 's5' && n.kind === 'member_expiring' && !n.actor_id)
    && __DB.notifications.some(n => n.user_id === 't1' && n.kind === 'member_expiring' && n.actor_id === 's5')), '3 días antes: avisa al miembro y al profesor');
  await p.evaluate(() => { const x = __DB.profiles.find(q => q.id === 's5'); const d = new Date(); d.setDate(d.getDate() - 40); x.member_since = dayKey(d); d.setMonth(d.getMonth() + 1); d.setDate(d.getDate() - 1); x.member_until = dayKey(d); });
  await p.evaluate(() => __memberExpiry());
  ok(await p.evaluate(() => { const x = __DB.profiles.find(q => q.id === 's5'); return !!x.archived_at && !x.approved; }), 'Pasado el último día, la cuenta se archiva sola');
  ok(await p.evaluate(() => __DB.notifications.some(n => n.user_id === 't1' && n.kind === 'member_archived' && n.actor_id === 's5')), 'Al profesor le llega que se ha archivado');
  await p.evaluate(async () => { await loadData(true); S.section = 'students'; render(); }); await w(p);
  await p.click('details.archived summary'); await w(p, 150);
  ok(await p.locator('details.archived [data-action=pay-sub][data-id=s5]').count() === 1, 'Archivados: el miembro tiene "Apuntar pago"');
  await p.click('details.archived [data-action=pay-sub][data-id=s5]'); await w(p);
  await p.click('#paySubForm button[type=submit]'); await w(p, 500);
  const s5 = await st(p, 's5');
  ok(s5.approved && !s5.archived_at && s5.until >= await p.evaluate(() => dayKey(new Date())), 'Apuntar su pago lo reactiva y le da acceso desde hoy');
  ok((await p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '))).includes('Vuelve a estar activo'), 'El aviso dice que vuelve a estar activo');

  console.log('Cambiar de tipo de cuenta');
  await p.evaluate(() => studentDetailModal('s1')); await w(p);
  await p.click('.stu-page [data-action=member-set][data-v=member]'); await w(p, 300);
  ok(await p.locator('#paySubForm').count() === 1, 'Al pasar un alumno a miembro se abre la ventana de su primer pago');
  await p.click('#paySubForm button[type=submit]'); await w(p, 400);
  let s2 = await st(p, 's1');
  ok(s2.membership === 'member' && !!s2.until, 'Un alumno de clases pasa a miembro con el acceso que da su pago');
  await p.evaluate(() => studentDetailModal('s1')); await w(p);
  await p.click('.stu-page [data-action=member-set][data-v=class]'); await w(p, 300);
  s2 = await st(p, 's1');
  ok(!s2.membership && !s2.since && !s2.until, 'Y vuelve a alumno de clases sin fechas de acceso');
  await p.context().close();

  console.log('Miembro: escaparate, Ajustes y lo que no puede tocar');
  p = await open('s5');
  await p.evaluate(() => { S.section = 'homework'; render(); }); await w(p);
  ok(await p.locator('.showcase .sc-lock [data-action=want-classes]').count() === 1, 'Deberes: escaparate con el botón "Quiero clases"');
  ok(await p.locator('.showcase .sc-fade .hwcard').count() === 3 && await p.locator('.showcase .hwcheck').evaluateAll(b => b.every(x => x.closest('[inert]'))), 'Se ven deberes de ejemplo, que no se pueden tocar');
  await p.click('[data-action=hw-tab][data-t=goals]'); await w(p);
  ok(await p.locator('.showcase .sc-lock').count() === 1 && (await p.textContent('.showcase')).includes('objetivo'), 'Objetivos: también como escaparate');
  ok(await p.locator('.showcase .sc-open details.gstage').count() === await p.evaluate(() => new Set(S.goalItems.filter(g => !g.student_id).map(g => g.stage)).size), 'Objetivos: todas las etapas, difuminadas como bloqueadas');
  const closed = p.locator('.showcase .sc-open details.gstage:not([open]) summary').first();
  if (await closed.count()) { await closed.click(); await w(p, 150); }
  ok(await p.locator('.showcase .sc-open details.gstage[open]').count() >= 2, 'Se puede abrir cualquier etapa para explorarla');
  await p.click('.showcase [data-action=want-classes]'); await w(p, 500);
  ok(((await p.locator('#dmForm textarea').inputValue()) || '').includes('clases particulares'), '"Quiero clases" abre el chat con el profesor con el mensaje escrito');
  await p.evaluate(() => { S.section = 'settings'; render(); }); await w(p);
  ok((await p.textContent('.settings')).includes('Miembro de la comunidad') && (await p.textContent('.settings')).includes('Hasta el') && !(await p.textContent('.settings')).includes('prueba'), 'Ajustes: el miembro ve hasta cuándo tiene acceso');
  const hacks = await p.evaluate(async () => {
    const a = await sb.from('profiles').update({ membership: null }).eq('id', 's5').select();
    const b = await sb.from('profiles').update({ member_until: '2099-12-31' }).eq('id', 's5').select();
    const c = await sb.from('payments_records').insert({ student_id: 's5', kind: 'subscription', period: '2026-12-01', paid_on: '2026-12-01', months: 12 }).select();
    return [!!a.error, !!b.error, !!c.error || !(c.data || []).length];
  });
  ok(hacks.every(Boolean), 'El miembro no puede quitarse la marca, alargarse el acceso ni apuntarse pagos');
  ok(await p.evaluate(() => { S.notifs.unshift({ id: 'nx', kind: 'member_expiring', actor_id: null, target_id: 's5', extra: '2026-12-31', created_at: new Date().toISOString(), read_at: null }); return notifText(S.notifs[0]); }).then(t => t.includes('31/12/2026')), 'El aviso de fin de acceso dice la fecha');
  await p.context().close();

  console.log('Miembro archivado');
  p = await open('s5', undefined, `window.__ARCH = true;`);
  await p.evaluate(async () => { const x = __DB.profiles.find(q => q.id === 's5'); x.archived_at = new Date().toISOString(); x.approved = false; await route(); }); await w(p);
  ok((await p.textContent('#app')).includes('acceso de miembro'), 'Al entrar ve que su acceso de miembro ha terminado');
  await p.context().close();

  console.log('Ver como miembro (profesor)');
  p = await open('t1');
  const before = await p.evaluate(() => JSON.stringify(__DB));
  await p.click('.avbtn'); await w(p, 120);
  ok(await p.isVisible('.memenu [data-action=preview-on][data-as=member]') && await p.isVisible('.memenu [data-action=preview-on][data-as=class]'), 'Menú de la cuenta: "Ver como alumno" y "Ver como miembro"');
  await p.click('.memenu [data-action=preview-on][data-as=member]'); await w(p, 400);
  ok((await p.textContent('.pvbar')).includes('Vista de miembro') && await p.evaluate(() => meMember() && !isTeacher()), 'Sale la barra "Vista de miembro" y la app se pinta como un miembro');
  ok((await p.textContent('.avbtn')).includes('Miembro'), 'Arriba, bajo el nombre, pone "Miembro"');
  await p.evaluate(() => { S.section = 'homework'; render(); }); await w(p);
  ok(await p.locator('.showcase .sc-lock [data-action=want-classes]').count() === 1 && await p.locator('.showcase .hwcard').count() === 3, 'Deberes: el escaparate con "Quiero clases"');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'vista-miembro-deberes.png') });
  await p.click('[data-action=hw-tab][data-t=goals]'); await w(p);
  ok(await p.locator('.showcase .sc-lock').count() === 1, 'Objetivos: también como escaparate');
  await p.evaluate(() => { S.section = 'settings'; render(); }); await w(p);
  ok((await p.textContent('.settings')).includes('Hasta el'), 'Ajustes: hasta cuándo tiene acceso');
  await p.evaluate(() => { S.section = 'feed'; render(); }); await w(p);
  ok(!(await p.textContent('#app')).includes('Escalas pentatónicas'), 'Sin los deberes ni la clase del alumno de prueba');
  await p.click('.pvbar [data-action=preview-off]'); await w(p, 500);
  ok(await p.evaluate(() => isTeacher() && !S.preview), 'Salir vuelve a la cuenta del profesor');
  ok(await p.evaluate(b => JSON.stringify(__DB) === b, before), 'Mirar como miembro no ha cambiado nada en la base de datos');
  await p.context().close();

  console.log('Avisos solo para alumnos con clases (2026-12-04)');
  p = await open('t1');
  await p.evaluate(() => { S.section = 'board'; render(); }); await w(p);
  await p.click('[data-action=new-post]'); await w(p, 120);
  ok(await p.locator('#postForm [name=audience]').count() === 3, 'Destinatarios: todos, solo alumnos con clases o personas concretas');
  await p.fill('#postForm [name=title]', 'Solo clases'); await p.fill('#postForm [name=body]', 'Esto no es para miembros');
  await p.check('#postForm [name=audience][value=classes]');
  ok(await p.locator('#pickBox').isHidden(), 'Con "Solo alumnos con clases" no sale la lista de personas');
  await p.click('#postForm button[type=submit]'); await w(p, 400);
  const cp = await p.evaluate(() => __DB.board_posts.find(x => x.title === 'Solo clases'));
  ok(cp && cp.audience === 'all' && cp.for_members === false, 'Se guarda como aviso general sin miembros');
  ok((await p.textContent('.card.post:has-text("Solo clases")')).includes('Solo alumnos con clases'), 'En el tablón del profesor pone "Solo alumnos con clases"');
  const nt = await p.evaluate(id => __DB.notifications.filter(n => n.target_id === id).map(n => n.user_id).sort().join(), cp.id);
  ok(nt.includes('s1') && !nt.includes('s5'), 'Aviso en la campanita al alumno, no al miembro');
  await p.click('.card.post:has-text("Solo clases") [data-action=edit-post]'); await w(p, 120);
  ok(await p.isChecked('#postForm [name=audience][value=classes]'), 'Al editarlo sigue marcado "Solo alumnos con clases"');
  await p.click('#postForm [name=audience][value=all]'); await p.click('#postForm button[type=submit]'); await w(p, 400);
  ok(await p.evaluate(() => __DB.board_posts.find(x => x.title === 'Solo clases').for_members === true), 'Cambiarlo a "Todos" lo abre a los miembros');
  await p.evaluate(() => { __DB.board_posts.find(x => x.title === 'Solo clases').for_members = false; });
  const dbAfter = await p.evaluate(() => JSON.stringify(__DB));
  await p.context().close();
  for (const [who, sees] of [['s5', false], ['s1', true]]) {
    p = await open(who, undefined, `window.__DB_OVERRIDE=${dbAfter};`);
    await p.evaluate(() => { S.section = 'board'; render(); }); await w(p);
    ok(((await p.textContent('#app')).includes('Esto no es para miembros')) === sees, who === 's5' ? 'El miembro no ve el aviso' : 'El alumno con clases sí lo ve');
    await p.context().close();
  }

  console.log('Móvil');
  p = await open('t1', { width: 390, height: 800 });
  await p.evaluate(() => { S.section = 'payments'; render(); }); await w(p);
  ok(await p.locator('.payrow.pm:has-text("Pablo") [data-action=pay-sub]').count() === 1, 'Pagos en el móvil: el miembro tiene "Apuntar pago"');
  await p.evaluate(() => { S.section = 'students'; render(); }); await w(p);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Alumnos en el móvil sin scroll lateral');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'miembros-movil.png') });
  await p.context().close();

  ok(!errors.length, 'Sin errores de JavaScript' + (errors.length ? ': ' + errors.join(' | ') : ''));
  console.log(`\n${pass} correctas, ${fail} fallos`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
