// Escucha analítica: enviar las respuestas exige las 6 y, al enviarla, invitación a comentar en el grupo (2026-12-01)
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
  const row = (p, id = 'a1') => p.evaluate(id => JSON.parse(JSON.stringify(__DB.listening_assignments.find(a => a.id === id))), id);
  const KEYS = ['highlights', 'likes', 'dislikes', 'learned', 'would_use', 'would_never_use'];

  // ---------- Alumna (Marta, a1): borrador ----------
  const s = await open('s1');
  await s.evaluate(() => studentModal('a1')); await s.waitForTimeout(200);
  ok(await s.locator('#chkListened').count() === 0, 'Ya no está la casilla «Ya lo he escuchado»');
  ok(await s.locator('.modal [data-action=ls-send]').count() === 1, 'Botón «Enviar respuestas»');
  ok(/0\/6/.test(await s.locator('.modal .ls-prog').innerText()), 'Progreso 0/6');
  ok(await s.locator('.modal [data-action=ls-send].off').count() === 1, 'El botón se ve apagado mientras faltan respuestas');
  for (const k of KEYS.slice(0, 3)) await s.fill(`[data-q="${k}"]`, 'Respuesta ' + k);
  ok(/3\/6/.test(await s.locator('.modal .ls-prog').innerText()), 'El progreso sube al escribir (3/6)');
  ok(/faltan 3 respuestas/.test(await s.locator('.modal .ls-send').innerText()), 'Dice cuántas faltan');
  await s.click('.modal [data-action=ls-send]'); await s.waitForTimeout(1300);
  let r = await row(s);
  ok(!r.listened, 'Con 3 de 6 no se envía');
  ok(r.answers.highlights === 'Respuesta highlights', 'Pero lo escrito se guarda como borrador');
  ok(await s.locator('.modal textarea.q-miss').count() === 3, 'Se marcan las 3 vacías');
  const fa = await s.evaluate(() => { const e = document.activeElement; return e ? e.tagName + '|' + (e.dataset.q || e.id || e.className) : '-'; });
  ok(fa === 'TEXTAREA|learned', 'Lleva a la primera vacía (' + fa + ')');
  await shot(s, 'enviar-1-borrador');

  // Ni saltándose la app: la base de datos lo rechaza
  const forced = await s.evaluate(async () => (await sb.from('listening_assignments').update({ listened: true }).eq('id', 'a1').select()).error);
  ok(forced && /answers_incomplete/.test(forced.message), 'La base de datos rechaza enviarla incompleta (answers_incomplete)');
  ok(await s.evaluate(() => errEs({ message: 'answers_incomplete' })) === 'Para enviarla tienes que responder las 6 preguntas.', 'Error traducido');

  // Exportar también pide las 6
  ok(!(await s.locator('.modal [data-action=exp-txt]').isVisible()), 'Exportar va plegado: los botones no se ven');
  await s.click('.modal .exp-more > summary'); await s.waitForTimeout(100);
  ok(await s.locator('.modal .exp-more .btn').count() >= 3, 'Al pulsar «Exportar mis respuestas» salen las opciones');
  await s.click('.modal [data-action=exp-txt]'); await s.waitForTimeout(150);
  ok(await s.locator('.toast').last().innerText().then(t => /responde las 6/.test(t)).catch(() => false), 'Exportar avisa de que faltan respuestas');

  // ---------- El profesor no ve el borrador en su cola ----------
  const dbDraft = await s.evaluate(() => JSON.parse(JSON.stringify(__DB)));
  const t = await open('t1', dbDraft);
  ok(await t.evaluate(() => !ansUnread(S.assigns.find(a => a.id === 'a1'))), 'El borrador no cuenta como «Sin leer»');
  ok(await t.evaluate(() => !modAnswers('all').some(a => a.id === 'a1')), 'Ni sale en la cola de Moderación');
  ok(await t.evaluate(() => /Borrador/.test(ansReadChip(S.assigns.find(a => a.id === 'a1')))), 'En su ficha sale como «Borrador»');
  ok(await t.evaluate(() => ansUnread(S.assigns.find(a => a.id === 'a2'))), 'Las enviadas a medias de antes siguen en la cola');
  await t.close();

  // ---------- Completa y envía ----------
  for (const k of KEYS.slice(3)) await s.fill(`[data-q="${k}"]`, 'Respuesta ' + k);
  ok(await s.locator('.modal [data-action=ls-send].off').count() === 0, 'Con las 6, el botón se enciende');
  await s.click('.modal [data-action=ls-send]'); await s.waitForTimeout(600);
  r = await row(s);
  ok(r.listened && !!r.completed_at, 'Enviada: cuenta como hecha (listened y completed_at)');
  ok(await s.locator('.modal .ls-sent').count() === 1, 'Aviso «Enviada»');
  ok(await s.locator('.modal .ls-cta').count() === 1, 'Invitación a comentar en el grupo');
  ok(/ya han dejado 1 comentario/.test(await s.locator('.modal .ls-cta').innerText()), 'Con el comentario de Luis: «ya han dejado 1 comentario»');
  ok(await s.locator('.modal [data-action=ls-comments-see]').count() === 1, 'Botón «Ver los comentarios»');
  await shot(s, 'enviar-2-invitacion');
  await s.click('.modal [data-action=ls-comment]'); await s.waitForTimeout(150);
  ok(await s.evaluate(() => document.activeElement && document.activeElement.id) === 'cmInput-listening-i1', '«Comentar» lleva a la caja de comentarios');
  await s.fill('#cmInput-listening-i1', '¡Qué temazo!');
  await s.click('.modal [data-action=comment-send][data-pid=i1]'); await s.waitForTimeout(300);
  ok(await s.locator('.modal .ls-cta').count() === 0, 'Tras comentar, la invitación desaparece');

  // Vaciar una respuesta la devuelve a borrador
  await s.fill('[data-q="learned"]', ''); await s.waitForTimeout(1300);
  r = await row(s);
  ok(!r.listened && !!r.completed_at, 'Vaciar una respuesta la devuelve a borrador (los puntos ya ganados se quedan)');
  ok(await s.locator('.modal [data-action=ls-send]').count() === 1, 'Vuelve a salir «Enviar respuestas»');
  await s.fill('[data-q="learned"]', 'Otra vez'); await s.click('.modal [data-action=ls-send]'); await s.waitForTimeout(600);
  ok((await row(s)).listened, 'Se puede volver a enviar');
  await s.click('.modal [data-action=ls-unsend]'); await s.waitForTimeout(600);
  ok(!(await row(s)).listened, '«Deshacer el envío» la deja en borrador');
  await s.close();

  // ---------- Sin comentarios: «estrena la conversación» ----------
  const db2 = JSON.parse(JSON.stringify(dbDraft));
  db2.listening_assignments.find(a => a.id === 'a1').answers = Object.fromEntries(KEYS.map(k => [k, 'R']));
  db2.listening_comments = (db2.listening_comments || []).filter(c => c.item_id !== 'i1');
  const s2 = await open('s1', db2, { width: 390, height: 800 });
  await s2.evaluate(() => studentModal('a1')); await s2.waitForTimeout(200);
  await s2.click('.modal [data-action=ls-send]'); await s2.waitForTimeout(600);
  ok(/Nadie ha comentado todavía/.test(await s2.locator('.modal .ls-cta').innerText()), 'Sin comentarios: «estrena la conversación»');
  ok(await s2.locator('.modal [data-action=ls-comments-see]').count() === 0, 'Sin comentarios no sale «Ver los comentarios»');
  await shot(s2, 'enviar-3-movil');
  await s2.close();

  // ---------- Vista de alumno del profesor: se simula el envío y se ve la invitación ----------
  const pv = await open('t1');
  await pv.evaluate(async () => { await enterPreview(); }); await pv.waitForTimeout(300);
  const pid = await pv.evaluate(() => { const a = S.assigns.find(x => !x.listened && !x.redo_at); studentModal(a.id); return a.id; }); await pv.waitForTimeout(200);
  for (const k of KEYS) await pv.fill(`[data-q="${k}"]`, 'Prueba ' + k);
  await pv.click('.modal [data-action=ls-send]'); await pv.waitForTimeout(500);
  ok(await pv.locator('.modal .ls-sent').count() === 1 && await pv.locator('.modal .ls-cta').count() === 1, 'Vista de alumno: «Enviada» y la invitación a comentar');
  ok(await pv.evaluate(id => !__DB.listening_assignments.some(a => a.id === id && a.listened), pid), 'Vista de alumno: no se guarda nada');
  await shot(pv, 'enviar-4-vista-alumno');
  await pv.close();

  console.log(errors.length ? 'ERRORES:\n' + errors.join('\n') : 'Sin errores de consola');
  console.log(fails ? `${fails} FALLOS` : 'TODO OK');
  await browser.close();
  process.exit(fails || errors.length ? 1 : 0);
})();
