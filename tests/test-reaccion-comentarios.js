// Escucha analítica: el alumno reacciona con un emoji a los comentarios de revisión del profesor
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
  // Desplazar cierra la burbuja (como en los mensajes): primero se lleva el botón a la vista y luego se pulsa
  const tap = async (p, sel) => { await p.locator(sel).first().scrollIntoViewIfNeeded(); await p.waitForTimeout(120); await p.click(sel); };
  const shot = (p, n) => p.screenshot({ path: path.join(__dirname, 'shots', n + '.png') });
  const FULL = { highlights: 'El solo de trompeta', likes: 'El bajo', dislikes: 'Nada', learned: 'Modos', would_use: 'Los silencios', would_never_use: 'Nada' };

  // Luis (s2, a2) ha terminado y el profe le ha dejado dos comentarios
  const t0 = await open('t1');
  const db0 = await t0.evaluate(full => { const a = __DB.listening_assignments.find(a => a.id === 'a2');
    Object.assign(a, { listened: true, listened_at: new Date().toISOString(), answers: full, completed_at: new Date().toISOString(), points: 60,
      teacher_read_at: new Date().toISOString(), review_notes: { _: 'Muy bien en general', learned: '¿Qué modo? Pon un ejemplo' } });
    return JSON.parse(JSON.stringify(__DB)); }, FULL);
  await t0.close();

  // ---------- Alumno ----------
  const s = await open('s2', db0);
  await s.evaluate(() => { S.section = 'listening'; render(); studentModal('a2'); }); await s.waitForTimeout(200);
  ok(await s.locator('.modal [data-nrx-open="a2"][data-q="_"]').count() === 1, 'Botón de reaccionar en el comentario general');
  ok(await s.locator('.modal .an-rxbtn[data-nrx-open="a2"][data-q="learned"]').count() === 1, 'Botón de reaccionar en el comentario de una respuesta');
  ok(await s.locator('.modal .an-rxbtn[data-q="likes"]').count() === 0, 'Sin botón donde no hay comentario');
  ok(await s.locator('.modal [data-action=note-dm][data-q=learned]').count() === 1, 'Enlace "Hablarlo por privado"');

  await tap(s, '.modal .an-rxbtn[data-q="learned"]'); await s.waitForTimeout(100);
  ok(await s.locator('#dmRxBox [data-arx-pick]').count() === 6, 'Se abre la burbuja de 6 emojis');
  await s.click('#dmRxBox [data-arx-pick="❤️"]'); await s.waitForTimeout(250);
  let rows = await s.evaluate(() => __DB.listening_note_reactions.map(r => [r.assignment_id, r.note_key, r.user_id, r.emoji].join(':')));
  ok(rows.length === 1 && rows[0] === 'a2:learned:s2:❤️', 'Se guarda la reacción');
  ok((await s.locator('.modal [data-noterx="a2|learned"] .msg-rx').textContent()).includes('❤️'), 'La reacción se ve bajo el comentario');
  await shot(s, 'reaccion-comentario-alumno');

  // Cambiarla y quitarla
  await tap(s, '.modal [data-noterx="a2|learned"] .msg-rx'); await s.waitForTimeout(100);
  await s.click('#dmRxBox [data-arx-pick="😂"]'); await s.waitForTimeout(250);
  rows = await s.evaluate(() => __DB.listening_note_reactions.map(r => r.emoji));
  ok(rows.length === 1 && rows[0] === '😂', 'Cambiar la reacción la sustituye (una por comentario)');
  await tap(s, '.modal [data-noterx="a2|learned"] .msg-rx'); await s.waitForTimeout(100);
  await s.click('#dmRxBox [data-arx-pick="😂"]'); await s.waitForTimeout(250);
  ok(await s.evaluate(() => __DB.listening_note_reactions.length) === 0, 'Pulsar la misma la quita');

  // Selector completo
  await tap(s, '.modal .an-rxbtn[data-q="_"]'); await s.waitForTimeout(100);
  await s.click('#dmRxBox [data-arx-more]'); await s.waitForTimeout(200);
  ok(await s.locator('#emojiBox').isVisible(), 'El "+" abre el selector completo');
  await s.locator('#emojiBox [data-emoji]').first().click(); await s.waitForTimeout(250);
  rows = await s.evaluate(() => __DB.listening_note_reactions.map(r => r.note_key));
  ok(rows.length === 1 && rows[0] === '_', 'Reacción desde el selector completo al comentario general');

  // Permisos (simulados)
  const noNote = await s.evaluate(async () => (await sb.from('listening_note_reactions').insert({ assignment_id: 'a2', note_key: 'likes', user_id: 's2', emoji: '👍🏼' })).error);
  ok(!!noNote, 'No se puede reaccionar a un comentario que no existe');
  const asOther = await s.evaluate(async () => (await sb.from('listening_note_reactions').insert({ assignment_id: 'a2', note_key: 'learned', user_id: 's1', emoji: '👍🏼' })).error);
  ok(!!asOther, 'No se puede reaccionar en nombre de otro');

  // Aviso al profesor
  const nt = await s.evaluate(() => __DB.notifications.filter(n => n.user_id === 't1' && n.kind === 'note_reaction'));
  ok(nt.length >= 1 && nt[0].actor_id === 's2' && nt[0].target_id === 'i1' && nt[0].extra.endsWith('Kind of Blue'), 'El profesor recibe el aviso "note_reaction"');

  // Hablarlo por privado: abre el chat con el profe y el comentario citado, sin enviar
  const dms0 = await s.evaluate(() => __DB.dm_messages.length);
  await s.click('.modal [data-action=note-dm][data-q=learned]'); await s.waitForTimeout(400);
  ok(await s.evaluate(() => S.section) === 'messages' && await s.evaluate(() => S.dmWith) === 't1', 'Abre el chat con el profesor');
  const draft = await s.inputValue('#dmForm textarea');
  ok(draft.includes('Kind of Blue') && draft.includes('> ¿Qué modo? Pon un ejemplo'), 'La caja lleva el comentario citado');
  ok(await s.evaluate(() => __DB.dm_messages.length) === dms0, 'No se envía nada solo');
  await shot(s, 'reaccion-comentario-dm');
  const dbS = await s.evaluate(() => JSON.parse(JSON.stringify(__DB)));
  await s.close();

  // ---------- Profesor: ve la reacción, no puede ponerla ----------
  const t = await open('t1', dbS);
  await t.evaluate(() => { S.section = 'listening'; render(); itemModal('i1'); }); await t.waitForTimeout(200);
  ok(await t.locator('[data-noterx="a2|_"] .msg-rx.static').count() >= 1, 'El profesor ve la reacción del alumno a su comentario');
  ok(await t.locator('.an-rxbtn').count() === 0 && await t.locator('[data-action=note-dm]').count() === 0, 'El profesor no tiene botón de reaccionar ni de privado en sus comentarios');
  const tIns = await t.evaluate(async () => (await sb.from('listening_note_reactions').insert({ assignment_id: 'a2', note_key: 'learned', user_id: 't1', emoji: '👍🏼' })).error);
  ok(!!tIns, 'El profesor no puede reaccionar a sus propios comentarios');
  const txt = await t.evaluate(() => notifText(__DB.notifications.find(n => n.kind === 'note_reaction')));
  ok(txt.includes('ha reaccionado') && txt.includes('Kind of Blue'), 'Texto del aviso: ' + txt.replace(/<[^>]+>/g, ''));
  await shot(t, 'reaccion-comentario-profe');

  // Tiempo real: el profe ve la reacción nueva al momento
  await t.evaluate(() => __rtExternal('listening_note_reactions', { assignment_id: 'a2', note_key: 'learned', user_id: 's2', emoji: '😮' }));
  await t.waitForTimeout(150);
  ok((await t.locator('[data-noterx="a2|learned"]').first().textContent()).includes('😮'), 'Tiempo real: la reacción aparece sin recargar');
  await t.close();

  // ---------- Otro alumno no ve nada ----------
  const o = await open('s1', dbS);
  ok(await o.evaluate(() => (S.noteRx || []).length) === 0, 'Otro alumno no lee las reacciones de Luis');
  await o.close();

  if (errors.length) { console.log(errors.join('\n')); fails += errors.length; }
  console.log(fails ? `\n${fails} FALLOS` : '\nTodo bien');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
