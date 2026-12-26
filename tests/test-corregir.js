// Escucha analítica: el profesor aprueba las respuestas o pide que las corrija, con comentarios por respuesta
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = []; let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  const open = async (me, db, viewport = { width: 1100, height: 900 }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    page.on('pageerror', e => errors.push(me + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(me + ' console: ' + m.text()); });
    page.on('dialog', d => d.accept());
    await page.addInitScript(`window.__ME=${JSON.stringify(me)};${db ? `window.__DB_OVERRIDE=${JSON.stringify(db)};` : ''}`);
    await page.goto(require('url').pathToFileURL(path.join(__dirname, 'test.html')).href);
    await page.waitForTimeout(400);
    return page;
  };
  const shot = (p, n) => p.screenshot({ path: path.join(__dirname, 'shots', n + '.png') });
  const row = (p, id = 'a2') => p.evaluate(id => JSON.parse(JSON.stringify(__DB.listening_assignments.find(a => a.id === id))), id);
  const FULL = { highlights: 'El solo de trompeta', likes: 'El bajo', dislikes: 'Nada', learned: 'Modos', would_use: 'Los silencios', would_never_use: 'Nada' };

  // Partimos de que Luis (a2) ha terminado la escucha con las 6 respuestas
  const t0 = await open('t1');
  const db0 = await t0.evaluate(full => { const a = __DB.listening_assignments.find(a => a.id === 'a2');
    Object.assign(a, { listened: true, listened_at: new Date().toISOString(), answers: full, completed_at: new Date().toISOString(), points: 60, teacher_read_at: null });
    return JSON.parse(JSON.stringify(__DB)); }, FULL);
  await t0.close();

  // ---------- Profesor: revisión rápida desde Moderación ----------
  const t = await open('t1', db0);
  await t.evaluate(() => { S.section = 'mod'; render(); }); await t.waitForTimeout(150);
  await t.click('.mrow[data-id=a2]'); await t.waitForTimeout(150);
  ok(await t.locator('.modal .rv-nav [data-action=ans-redo]').count() === 1, 'Revisión: botón "Pedir corrección"');
  ok((await t.locator('.modal .rv-nav [data-action=rv-read-next]').textContent()).includes('Aprobar'), 'Revisión: botón "Aprobar"');
  ok(!(await t.locator('.modal .rv-ans .rv-dec').isVisible()), 'En la revisión, los botones de decidir no se repiten arriba');
  await shot(t, 'corregir-1-revision');

  await t.click('.modal .rv-nav [data-action=ans-redo]'); await t.waitForTimeout(150);
  ok(await t.locator('.modal #rnForm[data-mode=redo]').count() === 1, 'Se abre la ventana de pedir corrección');
  ok(await t.locator('.modal #rnForm textarea[data-rn]').count() === 7, 'Mensaje general + un comentario por respuesta');
  await t.fill('#rnForm textarea[data-rn="_"]', 'Profundiza más, por favor');
  await t.fill('#rnForm textarea[data-rn=learned]', '¿Qué modo? Pon un ejemplo concreto');
  await shot(t, 'corregir-2-ventana');
  await t.evaluate(() => { window.__noReload = 1; });
  await t.click('#rnForm [type=submit]'); await t.waitForTimeout(400);
  ok(await t.evaluate(() => window.__noReload === 1), 'Mandar a revisar no recarga la página');
  ok(await t.evaluate(() => S.section) === 'mod', 'Sigue en Moderación');
  ok(await t.locator('.modal .rv-nav').count() === 1 && (await t.locator('.modal [data-readchip=a2] .chip').textContent()).includes('En revisión'), 'Y con la revisión de esa escucha abierta, ya "En revisión"');
  let r = await row(t);
  ok(!!r.redo_at && r.redo_count === 1, 'Se guarda la petición de corrección (redo_at, redo_count = 1)');
  ok(r.review_notes._ === 'Profundiza más, por favor' && r.review_notes.learned.startsWith('¿Qué modo?') && !('likes' in r.review_notes), 'Se guardan solo los comentarios escritos');
  ok(JSON.stringify(r.review_kinds) === JSON.stringify({ _: 'redo', learned: 'redo' }), 'Escritos con "Para revisar": de revisión (' + JSON.stringify(r.review_kinds) + ')');
  ok(r.points === null && !!r.completed_at, 'Los puntos quedan en pausa; la fecha de terminada se conserva (no rompe la racha)');
  ok(!r.teacher_read_at, 'No queda aprobada');
  const nr = await t.evaluate(() => __DB.notifications.filter(n => n.user_id === 's2' && n.kind === 'listening_redo'));
  ok(nr.length === 1 && nr[0].target_id === 'i1' && nr[0].extra === 'Kind of Blue', 'Luis recibe el aviso "listening_redo"');
  ok(await t.evaluate(() => modAnswers('unread').every(a => a.id !== 'a2')), 'Ya no sale en "Sin leer" de Moderación');

  // En la escucha completa: estado "Corrección pedida" y el comentario a la vista
  await t.evaluate(() => closeModal()); await t.waitForTimeout(300);
  await t.evaluate(() => { S.section = 'listening'; render(); itemModal('i1'); }); await t.waitForTimeout(150);
  ok((await t.locator('.modal [data-readchip=a2] .chip').textContent()).includes('En revisión'), 'Chip "En revisión" (devuelta, para el profesor)');
  await t.click('.modal .arow[data-aid=a2] details summary');
  ok((await t.locator('.modal [data-anote="a2|learned"] .ans-note').textContent()).includes('Tu comentario'), 'El profesor ve su comentario bajo la respuesta');
  const col = await t.locator('.modal [data-anote="a2|learned"] .ans-note').evaluate(e => getComputedStyle(e).color);
  const bad = await t.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bad-rgb').trim().split(',').map(Number));
  ok(col === `rgb(${bad.join(', ')})`, 'Los comentarios de corrección van en rojo (' + col + ')');
  ok((await t.locator('.modal [data-anote="a2|learned"] .ans-note b').textContent()).includes('Para revisar'), 'Con la etiqueta "Para revisar" (no depende solo del color)');
  const db1 = await t.evaluate(() => JSON.parse(JSON.stringify(__DB)));

  // ---------- Luis (alumno) ----------
  const s = await open('s2', db1);
  ok(await s.evaluate(() => S.assigns.some(a => a.id === 'a2' && !lDone(a))), 'La escucha vuelve a sus pendientes');
  await s.evaluate(() => { S.section = 'listening'; S.filter = 'pend'; render(); }); await s.waitForTimeout(100);
  ok(await s.locator('.track[data-id=a2] .tredo').count() === 1, 'En la lista sale con la flecha de corregir');
  await s.evaluate(() => studentModal('a2')); await s.waitForTimeout(150);
  ok((await s.locator('.modal .ans-redo').textContent()).includes('te pide que revises'), 'Aviso arriba: Para revisar');
  ok((await s.locator('.modal [data-anote="a2|_"]').textContent()).includes('Profundiza más'), 'Ve el mensaje general');
  ok((await s.locator('.modal [data-anote="a2|learned"]').textContent()).includes('¿Qué modo?'), 'Ve el comentario bajo su respuesta');
  ok(await s.locator('.modal [data-anote="a2|likes"] .ans-note').count() === 0, 'Sin comentario donde no lo hay');
  await shot(s, 'corregir-3-alumno');

  // Seguridad: no puede quitar la corrección con respuestas a medias, ni tocar comentarios
  const forgeNotes = await s.evaluate(async () => (await sb.from('listening_assignments').update({ review_notes: {} }).eq('id', 'a2').select()).error);
  ok(!!forgeNotes, 'El alumno no puede cambiar los comentarios del profesor');
  const forgeCount = await s.evaluate(async () => (await sb.from('listening_assignments').update({ redo_count: 0 }).eq('id', 'a2').select()).error);
  ok(!!forgeCount, 'Ni el contador de correcciones');
  // Correcciones (2026-12-09, Yuri): lo enviado queda fijo y la corrección va debajo
  ok(await s.locator('.modal textarea[data-q]').count() === 0, 'Devuelta: ya no puede editar lo que envió');
  ok(await s.locator('.modal textarea[data-fix]').count() === 6, 'Tiene una caja "Tu corrección" bajo cada respuesta');
  ok((await s.locator('.modal .qblock .ans').first().textContent()).includes('El solo de trompeta'), 'Ve su respuesta original, fija');
  await s.click('.modal #lsSend [data-action=redo-send]'); await s.waitForTimeout(250);
  ok(!!(await row(s)).redo_at, 'Sin ninguna corrección, "Enviar revisada" no la envía');
  const forgeAns = await s.evaluate(async () => (await sb.from('listening_assignments').update({ answers: {} }).eq('id', 'a2').select()).data);
  ok(forgeAns && forgeAns[0].answers.learned === 'Modos', 'La base de datos no deja borrar ni cambiar lo enviado');
  const forgeNoFix = await s.evaluate(async () => (await sb.from('listening_assignments').update({ redo_at: null }).eq('id', 'a2').select()).error);
  ok(!!forgeNoFix && /redo_no_fix/.test(forgeNoFix.message), 'Ni enviarla sin corrección (redo_no_fix)');
  ok(await s.evaluate(() => errEs({ message: 'redo_no_fix' })).then(m => m.includes('al menos una corrección')), 'Error traducido');
  const forgeRound = await s.evaluate(async () => (await sb.from('listening_assignments').update({ answer_fixes: { 2: { likes: 'x' } } }).eq('id', 'a2').select()).error);
  ok(!!forgeRound, 'Solo puede escribir en la vuelta actual');
  ok(await s.evaluate(() => errEs({ message: 'redo_incomplete' })).then(m => m.includes('6 preguntas')), 'Error traducido (redo_incomplete)');
  // Escribe la corrección y envía
  await s.fill('.modal textarea[data-fix=learned]', 'El modo dórico en So What: la escala de re sin alteraciones');
  await s.waitForTimeout(1300);
  await s.click('.modal #lsSend [data-action=redo-send]'); await s.waitForTimeout(300);
  r = await row(s);
  ok(!r.redo_at && !r.teacher_read_at, 'Corrección enviada: queda sin redo_at y por revisar');
  ok(r.answers.learned === 'Modos', 'La respuesta original se conserva tal cual');
  ok(r.answer_fixes['1'] && r.answer_fixes['1'].learned.startsWith('El modo dórico') && !('likes' in r.answer_fixes['1']), 'La corrección se guarda aparte, en la vuelta 1');
  ok(r.points === 60 || r.points > 0, 'Recupera los puntos (' + r.points + ')');
  ok(r.redo_count === 1, 'El contador se mantiene');
  ok((await s.locator('.modal .ans-seen').textContent()).includes('Revisada y enviada'), 'El alumno ve "Revisada y enviada"');
  ok(await s.evaluate(() => S.assigns.some(a => a.id === 'a2' && lDone(a))), 'Sale de pendientes');
  const resub = await s.evaluate(() => __DB.notifications.filter(n => n.user_id === 't1' && n.kind === 'listening_resubmit'));
  ok(resub.length === 1 && resub[0].actor_id === 's2', 'El profesor recibe "listening_resubmit"');
  const db2 = await s.evaluate(() => JSON.parse(JSON.stringify(__DB)));

  // ---------- Profesor: aprueba ----------
  const t2 = await open('t1', db2);
  ok(await t2.evaluate(() => modAnswers('unread').some(a => a.id === 'a2')), 'Vuelve a la cola "Sin leer"');
  const txt = await t2.evaluate(() => notifText(S.notifs.find(n => n.kind === 'listening_resubmit')).replace(/<[^>]+>/g, ''));
  ok(txt.includes('ha revisado sus respuestas de Kind of Blue'), 'Texto del aviso: ' + txt);
  await t2.evaluate(() => openNotif(S.notifs.find(n => n.kind === 'listening_resubmit'))); await t2.waitForTimeout(250);
  ok(await t2.locator('.modal .rv-nav').count() === 1, 'El aviso abre la revisión de esas respuestas');
  ok((await t2.locator('.modal [data-readchip=a2] .chip').textContent()).includes('2ª vez'), 'Chip "Sin leer · 2ª vez"');
  ok(await t2.locator('.modal .ans-fix.new').count() === 1 && (await t2.locator('.modal .ans-fix').textContent()).includes('El modo dórico'), 'El profesor ve la corrección, marcada como nueva');
  ok(await t2.locator('.modal .ans-otag').count() === 1 && (await t2.locator('.modal .ans', { hasText: 'Modos' }).count()) >= 1, 'Y encima la respuesta original');
  const fcol = await t2.locator('.modal .ans-fix b').evaluate(e => getComputedStyle(e).color);
  ok(fcol !== (await t2.locator('.modal .ans-note b').first().evaluate(e => getComputedStyle(e).color)), 'En otro color que los comentarios (' + fcol + ')');
  await shot(t2, 'corregir-4-correccion');
  await t2.click('.modal .rv-nav [data-action=rv-read-next]'); await t2.waitForTimeout(250);
  r = await row(t2);
  ok(!!r.teacher_read_at && !r.redo_at, 'Aprobada');
  ok(r.review_notes.learned, 'Los comentarios se conservan como historial');
  ok(r.review_kinds.learned === 'fixed' && r.review_kinds._ === 'fixed', 'Al aprobar, los de revisión pasan a corregidos');

  // Deshacer una aprobación dada sin querer (2026-12-26)
  await t2.click('.toast [data-off]'); await t2.waitForTimeout(250);
  r = await row(t2);
  ok(!r.teacher_read_at && !r.redo_at && r.review_kinds.learned === 'redo', 'Deshacer (en el aviso) la devuelve a "Sin leer", con los comentarios para revisar');
  await t2.evaluate(() => { const a = __DB.listening_assignments.find(x => x.id === 'a2'), v = { redo_at: '2026-12-20T10:00:00.000Z', points: null, review_notes: { ...a.review_notes, likes: 'Ya corregido' }, review_kinds: { ...a.review_kinds, likes: 'fixed' } }; Object.assign(a, v); Object.assign(S.assigns.find(x => x.id === 'a2'), JSON.parse(JSON.stringify(v))); ansReviewModal('a2'); });
  const count = r.redo_count;
  await t2.click('.modal [data-ansread=a2] [data-action=ans-read]'); await t2.waitForTimeout(250);
  ok((await row(t2)).review_kinds.learned === 'fixed', 'En revisión y aprobada sin querer: sale como corregido');
  await shot(t2, 'corregir-deshacer');
  await t2.click('.modal [data-ansread=a2] [data-off]'); await t2.waitForTimeout(250);
  r = await row(t2);
  ok(r.redo_at === '2026-12-20T10:00:00.000Z' && r.redo_count === count && r.points === null, 'Deshacer: vuelve a "En revisión" con su fecha y sin sumar otra vuelta');
  ok(r.review_kinds.learned === 'redo' && r.review_kinds.likes === 'fixed', 'El comentario vuelve a rojo; el que ya estaba corregido, no');
  ok(await t2.evaluate(() => { const n = __DB.notifications.filter(n => n.user_id === 's2' && n.target_id === 'i1' && !n.read_at).map(n => n.kind); return n.includes('listening_redo') && !n.includes('listening_approved'); }), 'Luis ya no tiene el aviso de aprobada, sino el de revisar');
  await t2.evaluate(() => { document.querySelectorAll('.toast').forEach(e => e.remove());
    [__DB.listening_assignments, S.assigns].forEach(l => { const a = l.find(x => x.id === 'a2'); delete a.review_notes.likes; delete a.review_kinds.likes; }); });
  await t2.click('.modal [data-ansread=a2] [data-action=ans-read]'); await t2.waitForTimeout(250);
  await t2.evaluate(() => closeModal()); await t2.waitForTimeout(150);

  // Comentar sin decidir (desde la ficha del alumno)
  await t2.evaluate(() => { S.section = 'students'; render(); studentDetailModal('s2'); }); await t2.waitForTimeout(150);
  await t2.evaluate(() => { document.querySelectorAll('.stu-page details').forEach(d => { d.open = true; }); });
  await t2.click('.stu-page [data-ansread=a2] [data-action=ans-notes]'); await t2.waitForTimeout(150);
  ok(await t2.locator('.modal #rnForm[data-mode=notes]').count() === 1, 'Comentar abre la ventana en modo comentarios');
  await t2.fill('#rnForm textarea[data-rn=likes]', 'Muy buena observación');
  await t2.evaluate(() => { window.__noReload = 1; });
  await t2.click('#rnForm [type=submit]'); await t2.waitForTimeout(400);
  ok(await t2.evaluate(() => window.__noReload === 1), 'Guardar comentarios no recarga la página');
  r = await row(t2);
  ok(r.review_notes.likes === 'Muy buena observación' && !!r.teacher_read_at && !r.redo_at, 'Comentario guardado sin cambiar el estado');
  ok(await t2.locator('.modal').count() === 0 && await t2.locator('.stu-page').count() === 1, 'Vuelve a la ficha del alumno');
  ok(r.review_kinds.likes === 'note' && r.review_kinds.learned === 'fixed', 'El nuevo es amistoso; los que no cambian conservan su tipo (' + JSON.stringify(r.review_kinds) + ')');
  await t2.evaluate(() => { document.querySelectorAll('.stu-page details').forEach(d => { d.open = true; }); });
  const kc = await t2.evaluate(() => { const st = getComputedStyle(document.documentElement), c = e => e && getComputedStyle(e).color;
    const rgb = v => `rgb(${st.getPropertyValue(v).trim().split(',').map(Number).join(', ')})`;
    return { note: c(document.querySelector('.stu-page [data-anote="a2|likes"] .ans-note')), noteVar: rgb('--note-rgb'),
      fixed: c(document.querySelector('.stu-page [data-anote="a2|learned"] .ans-note')), fixedVar: rgb('--muted-rgb'),
      fixedTag: (document.querySelector('.stu-page [data-anote="a2|learned"] .ans-note b') || {}).textContent || '' }; });
  ok(kc.note === kc.noteVar, 'El amistoso va en su color (' + kc.note + ')');
  ok(kc.fixed === kc.fixedVar && kc.fixedTag.includes('Corregido'), 'El corregido va en gris con "✔ Corregido" (' + kc.fixed + ')');
  await shot(t2, 'corregir-5-tipos');
  const nk = await t2.evaluate(() => __DB.notifications.filter(n => n.user_id === 's2' && n.target_id === 'i1' && !n.read_at).map(n => n.kind).sort().join(','));
  ok(nk.includes('listening_note') && nk.includes('listening_approved') && !nk.includes('listening_redo'), 'Avisos de Luis: "aprobado" y "comentado"; el de revisar sin leer se quitó al aprobar (' + nk + ')');
  // Corregir una errata con "Guardar comentarios" no cambia el tipo (Yuri, 2026-11-30)
  const kTypo = await t2.evaluate(async () => { const a = S.assigns.find(x => x.id === 'a2');
    reviewNotesModal('a2', 'notes'); const ta = document.querySelector('#rnForm textarea[data-rn=learned]'); ta.value = ta.value + ' (errata)';
    await rnSubmit(document.querySelector('#rnForm')); return a.review_kinds; });
  ok(kTypo.learned === 'fixed' && kTypo.likes === 'note', 'Editar un comentario con "Guardar comentarios" conserva su tipo (' + JSON.stringify(kTypo) + ')');
  await t2.waitForTimeout(500);
  // Editar sin cambiar el texto no cambia el tipo; cambiarlo con "Para revisar" lo vuelve rojo
  const kinds2 = await t2.evaluate(async () => { const a = S.assigns.find(x => x.id === 'a2');
    reviewNotesModal('a2', 'redo'); document.querySelector('#rnForm textarea[data-rn=likes]').value = 'Esto también tienes que mirarlo';
    document.querySelector('#rnForm [data-rnk=likes] input[value=redo]').checked = true;
    await rnSubmit(document.querySelector('#rnForm')); return a.review_kinds; });
  ok(kinds2.likes === 'redo' && kinds2.learned === 'fixed', 'Cambiado a "Para revisar" en su selector: rojo; el corregido sigue gris (' + JSON.stringify(kinds2) + ')');
  await t2.waitForTimeout(500); // que llegue el eco en tiempo real del cambio anterior
  // Elegir el tipo de cada comentario (2026-12-18, Yuri): con "Guardar comentarios" se puede añadir uno de revisión, y al revés
  const kinds3 = await t2.evaluate(async () => { const a = S.assigns.find(x => x.id === 'a2');
    reviewNotesModal('a2', 'notes'); const f = document.querySelector('#rnForm');
    const init = { ww: f.querySelector('[data-rnk=would_use]').dataset.init, ln: f.querySelector('[data-rnk=likes]').dataset.init };
    f.querySelector('[data-rnk=would_use] input[value=note]').checked = true; // por si empieza en revisar, se cambia dos veces
    f.querySelector('textarea[data-rn=would_use]').value = 'Esto hay que revisarlo';
    f.querySelector('[data-rnk=would_use] input[value=redo]').checked = true;
    f.querySelector('textarea[data-rn=dislikes]').value = 'Solo un apunte';
    f.querySelector('[data-rnk=dislikes] input[value=note]').checked = true;
    await rnSubmit(f); return { k: a.review_kinds, init }; });
  ok(kinds3.k.would_use === 'redo' && kinds3.k.dislikes === 'note' && kinds3.k.likes === 'redo' && kinds3.k.learned === 'fixed',
    'Con "Guardar comentarios": el elegido "Para revisar" va en rojo, el elegido "Comentario" en su color y los demás no cambian (' + JSON.stringify(kinds3) + ')');
  ok(kinds3.init.ln === 'redo' && kinds3.init.ww === 'redo', 'El selector empieza en el tipo que ya tiene; uno nuevo con la escucha en revisión, en "Para revisar" (' + JSON.stringify(kinds3.init) + ')');
  await t2.evaluate(() => reviewNotesModal('a2', 'notes')); await t2.waitForTimeout(150);
  await shot(t2, 'corregir-6-selector-tipo'); await t2.evaluate(() => closeModal());
  const s4 = await open('s2', await t2.evaluate(() => JSON.parse(JSON.stringify(__DB))));
  await s4.evaluate(() => studentModal('a2')); await s4.waitForTimeout(150);
  ok((await s4.locator('.modal .ans-fix').textContent()).includes('1ª corrección'), 'Segunda vuelta: ve su 1ª corrección, fija');
  ok((await s4.locator('.modal .fix-in').first().textContent()).includes('2ª'), 'Y escribe la 2ª debajo');
  const forgeOld = await s4.evaluate(async () => (await sb.from('listening_assignments').update({ answer_fixes: { 1: { learned: 'otra' }, 2: { likes: 'Nueva' } } }).eq('id', 'a2').select()).error);
  ok(!!forgeOld, 'No puede cambiar la 1ª corrección');
  await s4.fill('.modal textarea[data-fix=likes]', 'El walking bass de Paul Chambers'); await s4.waitForTimeout(1300);
  await s4.click('.modal #lsSend [data-action=redo-send]'); await s4.waitForTimeout(300);
  r = await row(s4);
  ok(!r.redo_at && r.answer_fixes['2'].likes.startsWith('El walking') && r.answer_fixes['1'].learned.startsWith('El modo dórico'), 'Envía la 2ª y la 1ª sigue igual');
  await shot(s4, 'corregir-6-segunda-vuelta');
  await s4.close();
  const forgeKind = await t2.evaluate(async () => (await sb.from('listening_assignments').update({ review_kinds: { likes: 'otro' } }).eq('id', 'a2').select()).error);
  ok(!!forgeKind, 'Un tipo desconocido se rechaza');

  // ---------- Avisos de aprobadas: se juntan en una sola línea ----------
  const dbn = await t2.evaluate(() => { const d = JSON.parse(JSON.stringify(__DB)); const now = Date.now();
    d.notifications = d.notifications.filter(n => n.user_id !== 's2');
    ['Uno', 'Dos', 'Tres'].forEach((x, i) => d.notifications.push({ id: 'nap' + i, user_id: 's2', kind: 'listening_approved', actor_id: 't1', target_id: 'i' + (i + 1), extra: x, created_at: new Date(now - i * 6e4).toISOString(), read_at: null }));
    d.notifications.push({ id: 'nrd', user_id: 's2', kind: 'listening_redo', actor_id: 't1', target_id: 'i9', extra: 'Cuatro', created_at: new Date(now - 3e4).toISOString(), read_at: null });
    return d; });
  const s3 = await open('s2', dbn);
  await s3.evaluate(() => notifsOpen()); await s3.waitForTimeout(200);
  const rows = await s3.locator('#notifBox .nrow').allTextContents();
  ok(rows.length === 2, 'Tres aprobadas + una de revisar = 2 líneas (' + rows.length + ')');
  ok(rows.some(x => x.includes('ha aprobado tus respuestas de Uno y 2 escuchas más')), 'La línea junta dice "Uno y 2 escuchas más"');
  await shot(s3, 'corregir-avisos-juntos');
  await s3.click('#notifBox .nrow[data-ids]'); await s3.waitForTimeout(300);
  ok(await s3.evaluate(() => S.section === 'listening' && S.filter === 'done'), 'Pulsarla lleva a Escucha analítica, pestaña Escuchados');
  ok(await s3.evaluate(() => ['nap0', 'nap1', 'nap2'].every(id => S.notifs.find(n => n.id === id).read_at) && !S.notifs.find(n => n.id === 'nrd').read_at), 'Marca como leídas las tres, no la de revisar');
  // Tocar el aviso agrupado del móvil (?n=) abre el grupo entero, como la línea de la campanita
  await s3.evaluate(() => { const t = Date.now(); ['nh0', 'nh1'].forEach((id, i) => S.notifs.push({ id, user_id: 's2', kind: 'homework', actor_id: 't1', target_id: null, extra: 'Tarea ' + i, created_at: new Date(t - i * 1000).toISOString(), read_at: null })); });
  await s3.evaluate(() => openNotifFromUrl(location.pathname + '?n=nh0')); await s3.waitForTimeout(300);
  ok(await s3.evaluate(() => S.section === 'homework' && ['nh0', 'nh1'].every(id => S.notifs.find(n => n.id === id).read_at)), 'El aviso del móvil agrupado lleva a Deberes y marca los dos como leídos');
  // Lo leído en la app se quita de la barra de notificaciones del móvil
  const tray = await s3.evaluate(async () => {
    const closed = [], mk = id => ({ data: { url: 'https://x/?n=' + id }, close: () => closed.push(id) });
    const list = [mk('nh0'), mk('nrd'), mk('nada')];
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => ({ getNotifications: async () => list }) } });
    await notifTraySweep(); const first = [...closed];
    await markNotifsRead(['nrd']); await new Promise(r => setTimeout(r, 50));
    return { first, after: closed };
  });
  ok(tray.first.join() === 'nh0', 'Al repasar, se cierra el aviso del móvil ya leído y no los demás (' + tray.first + ')');
  ok(tray.after.includes('nrd') && !tray.after.includes('nada'), 'Al leer otro en la app, su aviso del móvil también se cierra');
  // Otros tipos que se juntan (textos)
  const g = await s3.evaluate(() => { const t = new Date().toISOString(), mk = (kind, actor, target, extra, read) => ({ id: Math.random() + '', kind, actor_id: actor, target_id: target, extra, created_at: t, read_at: read || null });
    const txt = l => notifCondense(l).map(n => notifText(n).replace(/<[^>]+>/g, ''));
    return {
      rx: txt([mk('reaction', 's1', 'p1', 'like'), mk('reaction', 't1', 'p1', 'love'), mk('reaction', 's1', 'p2', 'like')]),
      cm: txt([mk('comment', 's1', 'p1', 'a'), mk('comment', 's1', 'p1', 'b')]),
      as: txt([mk('assignment', 't1', 'i1', 'Uno'), mk('assignment', 't1', 'i2', 'Dos'), mk('assignment', 't1', 'i3', 'Tres'), mk('assignment', 't1', 'i4', 'Cuatro')]),
      hw: txt([mk('homework', 't1', 'h1', 'Escalas'), mk('homework', 't1', 'h2', 'Arpegios', 'x')]),
      fb: txt([mk('listening_feedback', 't1', 'i1', 'Uno'), mk('listening_feedback', 't1', 'i2', 'Dos')]),
      mx: txt([mk('mention_feed', 's1', 'p1', 'hola'), mk('mention_feed', 's1', 'p2', 'adiós')]).length };
  });
  ok(g.rx.length === 2 && g.rx[0] === 'Marta y Yuri han reaccionado 👍🏼❤️ a tu publicación', 'Reacciones a la misma publicación, juntas: ' + g.rx.join(' | '));
  ok(g.cm.length === 1 && g.cm[0] === 'Marta ha comentado 2 veces tu publicación', 'Comentarios juntos: ' + g.cm[0]);
  ok(g.as.length === 1 && g.as[0] === 'Escuchas nuevas asignadas: Uno, Dos y 2 más', 'Escuchas asignadas juntas: ' + g.as[0]);
  ok(g.hw.length === 2, 'Una leída y otra sin leer no se juntan');
  ok(g.fb.length === 1 && g.fb[0] === 'Yuri ha reaccionado a tus respuestas de Uno y otra escucha', 'Reacciones a respuestas juntas: ' + g.fb[0]);
  ok(g.mx === 2, 'Las menciones no se juntan');

  // ---------- Marta no ve nada de Luis ----------
  const m = await open('s1', await t2.evaluate(() => JSON.parse(JSON.stringify(__DB))));
  ok(await m.evaluate(() => !S.assigns.some(a => a.id === 'a2')), 'Marta no recibe la fila (ni los comentarios) de Luis');

  console.log(errors.length ? 'ERRORES DE CONSOLA/PÁGINA:\n' + errors.join('\n') : 'ERRORES DE CONSOLA/PÁGINA: ninguno');
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
