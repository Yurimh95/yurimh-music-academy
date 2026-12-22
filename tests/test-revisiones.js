// Escucha analítica: varias revisiones de una misma respuesta, cada una en su recuadro y numerada (2026-12-23)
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
  const row = p => p.evaluate(() => JSON.parse(JSON.stringify(__DB.listening_assignments.find(a => a.id === 'a2'))));
  const dump = p => p.evaluate(() => JSON.parse(JSON.stringify(__DB)));
  const FULL = { highlights: 'El solo de trompeta', likes: 'El bajo', dislikes: 'Nada', learned: 'Modos', would_use: 'Los silencios', would_never_use: 'Nada' };

  // Luis (a2) ya la corrigió una vez y la ha reenviado
  const t0 = await open('t1');
  const db0 = await t0.evaluate(full => { const now = new Date().toISOString(), a = __DB.listening_assignments.find(a => a.id === 'a2');
    Object.assign(a, { listened: true, listened_at: now, answers: full, completed_at: now, points: 60, teacher_read_at: null, redo_at: null, redo_count: 1,
      review_notes: { _: 'Profundiza más', learned: '¿Qué modo?' }, review_kinds: { _: 'redo', learned: 'redo' }, answer_fixes: { 1: { learned: 'El dórico' } } });
    __DB.listening_note_reactions.push({ assignment_id: 'a2', note_key: 'learned', user_id: 's2', emoji: '❤️', created_at: now });
    return JSON.parse(JSON.stringify(__DB)); }, FULL);
  await t0.close();

  // ---------- Profesor: la devuelve con una revisión nueva ----------
  const t = await open('t1', db0);
  await t.evaluate(() => ansReviewModal('a2')); await t.waitForTimeout(200);
  ok(!(await t.locator('.modal [data-anote="a2|learned"]').textContent()).includes('1ª'), 'Con una sola revisión no se numera');
  await t.click('.modal .rv-nav [data-action=ans-redo]'); await t.waitForTimeout(200);
  ok(await t.inputValue('#rnForm textarea[data-rn="learned"]') === '¿Qué modo?', 'La 1ª revisión sigue en su recuadro');
  ok(await t.inputValue('#rnForm textarea[data-rn="learned@2"]') === '', 'Y debajo hay uno vacío para la 2ª');
  ok(await t.locator('#rnForm textarea[data-rn="likes"]').count() === 1 && await t.locator('#rnForm textarea[data-rn="likes@2"]').count() === 0, 'Donde no hay ninguna, una sola caja');
  await t.fill('#rnForm textarea[data-rn="learned@2"]', 'Bien. ¿Y en qué compás se nota?');
  await t.locator('#rnForm textarea[data-rn="learned"]').scrollIntoViewIfNeeded(); await shot(t, 'revisiones-1-ventana');
  await t.click('#rnForm [type=submit]'); await t.waitForTimeout(400);
  let r = await row(t);
  ok(r.review_notes.learned === '¿Qué modo?' && r.review_notes['learned@2'].startsWith('Bien.') && r.redo_count === 2, 'Se guarda aparte, sin pisar la 1ª');
  ok(r.review_kinds['learned@2'] === 'redo', 'La nueva va "Para revisar"');
  // Una 3ª, de tipo comentario, sin cambiar el estado
  await t.evaluate(() => reviewNotesModal('a2', 'notes')); await t.waitForTimeout(150);
  await t.fill('#rnForm textarea[data-rn="learned@3"]', 'Vas por buen camino');
  await t.locator('#rnForm [data-rnk="learned@3"] label.k-note').click();
  await t.click('#rnForm [type=submit]'); await t.waitForTimeout(400);
  r = await row(t);
  ok(r.review_kinds['learned@3'] === 'note' && r.review_kinds['learned@2'] === 'redo' && r.review_kinds.learned === 'redo', 'Cada una con su tipo');
  await t.evaluate(() => ansReviewModal('a2')); await t.waitForTimeout(200);
  const heads = await t.locator('.modal [data-anote="a2|learned"] .ans-note b').allTextContents();
  ok(heads.length === 3 && heads.every((h, i) => h.includes(`${i + 1}ª revisión`)), 'Tres recuadros numerados: ' + heads.join(' / '));
  await t.locator('.modal [data-anote="a2|learned"]').scrollIntoViewIfNeeded(); await shot(t, 'revisiones-2-profesor');
  const order = p => p.evaluate(() => [...document.querySelectorAll('.modal [data-anote="a2|learned"] b, .modal [data-fix=learned], .modal [data-anote-post="a2|learned"] b')].map(e => e.tagName === 'TEXTAREA' ? 'caja' : (e.textContent.match(/\dª (revisión|corrección)/) || ['?'])[0]).join(' > '));
  let o = await order(t);
  ok(o === '1ª revisión > 1ª corrección > 2ª revisión > 3ª revisión', 'Intercaladas: ' + o);
  const rr = r.review_rounds;
  ok(rr._ === 0 && rr.learned === 0 && rr['learned@2'] === 1 && rr['learned@3'] === 1, 'Se guarda tras qué corrección va cada una (' + JSON.stringify(rr) + ')');
  const bad = await t.evaluate(async () => (await sb.from('listening_assignments').update({ review_notes: { 'learned@1': 'x' } }).eq('id', 'a2').select()).error);
  ok(!!bad, 'Una clave no válida se rechaza');
  const db1 = await dump(t);

  // ---------- Alumno ----------
  for (const [n, vp] of [['pc', { width: 1100, height: 900 }], ['movil', { width: 390, height: 844 }]]) {
    const s = await open('s2', db1, vp);
    await s.evaluate(() => studentModal('a2')); await s.waitForTimeout(200);
    ok(await s.locator('.modal [data-anote="a2|learned"] .ans-note').count() === 3, n + ': el alumno ve las tres');
    ok((await s.locator('.modal [data-noterx="a2|learned"]').textContent()).includes('❤️') && !(await s.locator('.modal [data-noterx="a2|learned@2"]').textContent()).trim(), n + ': la reacción de antes sigue en la 1ª');
    if (n === 'pc') {
      await s.locator('.modal .an-rxbtn[data-q="learned@2"]').scrollIntoViewIfNeeded(); await s.waitForTimeout(300); // al desplazar se cierra la burbuja
      await s.locator('.modal .an-rxbtn[data-q="learned@2"]').click(); await s.waitForTimeout(100);
      await s.click('#dmRxBox [data-arx-pick="😂"]'); await s.waitForTimeout(250);
      const rx = await s.evaluate(() => __DB.listening_note_reactions.map(x => x.note_key + x.emoji).sort().join());
      ok(rx === 'learned@2😂,learned❤️', 'Reacciona a la 2ª por separado (' + rx + ')');
    }
    await s.locator('.modal [data-anote="a2|learned"]').scrollIntoViewIfNeeded(); await shot(s, 'revisiones-3-alumno-' + n);
    if (n === 'pc') {
      await s.click('.modal [data-action=note-dm][data-q="learned@2"]'); await s.waitForTimeout(400);
      const d = await s.inputValue('#dmForm textarea');
      ok(d.includes('> Bien. ¿Y en qué compás') && d.includes('('), 'Hablarlo por privado cita la 2ª, con su pregunta');
      const forge = await s.evaluate(async () => (await sb.from('listening_note_reactions').insert({ assignment_id: 'a2', note_key: 'learned@9', user_id: 's2', emoji: '👍🏼' })).error);
      ok(!!forge, 'No se reacciona a una revisión que no existe');
    }
    await s.close();
  }

  // ---------- El alumno corrige y el profesor comenta después, con la caja del alumno aún a la vista ----------
  { const s = await open('s2', db1);
    await s.evaluate(() => studentModal('a2')); await s.waitForTimeout(200);
    o = await order(s); ok(o === '1ª revisión > 1ª corrección > 2ª revisión > 3ª revisión > caja', 'Alumno: su caja va al final (' + o + ')');
    const forge = await s.evaluate(async () => (await sb.from('listening_assignments').update({ review_rounds: { learned: 9 } }).eq('id', 'a2').select()).data);
    ok(forge && forge[0].review_rounds.learned === 0, 'El alumno no puede mover las revisiones');
    await s.fill('.modal textarea[data-fix=learned]', 'En el compás 9'); await s.waitForTimeout(1300);
    await s.click('.modal #lsSend [data-action=redo-send]'); await s.waitForTimeout(300);
    const t2 = await open('t1', await dump(s)); await s.close();
    await t2.evaluate(() => reviewNotesModal('a2', 'notes')); await t2.waitForTimeout(150);
    await t2.fill('#rnForm textarea[data-rn="learned@4"]', 'Ahora sí'); await t2.click('#rnForm [type=submit]'); await t2.waitForTimeout(400);
    await t2.evaluate(() => ansReviewModal('a2')); await t2.waitForTimeout(200);
    o = await order(t2); ok(o === '1ª revisión > 1ª corrección > 2ª revisión > 3ª revisión > 2ª corrección > 4ª revisión', 'Segunda vuelta completa: ' + o);
    await t2.evaluate(() => document.querySelector('.modal [data-anote="a2|learned"]').scrollIntoView({ block: 'center' })); await t2.waitForTimeout(3500); await shot(t2, 'revisiones-4-intercaladas');
    const s2 = await open('s2', await dump(t2)); await t2.close();
    await s2.evaluate(() => studentModal('a2')); await s2.waitForTimeout(200);
    o = await order(s2); ok(o.endsWith('3ª revisión > caja > 4ª revisión'), 'Alumno: lo comentado después va bajo su caja (' + o + ')');
    await s2.evaluate(() => updateAnsRead('a2')); ok(await order(s2) === o, 'Y al actualizarse en directo no se descoloca');
    await s2.close(); }

  // ---------- Borrar una y aprobar ----------
  await t.evaluate(() => reviewNotesModal('a2', 'notes')); await t.waitForTimeout(150);
  await t.fill('#rnForm textarea[data-rn="learned"]', '');
  await t.click('#rnForm [type=submit]'); await t.waitForTimeout(400);
  r = await row(t);
  ok(!('learned' in r.review_notes) && r.review_notes['learned@2'] && r.review_notes['learned@3'], 'Vaciar una borra solo esa');
  const h2 = await t.evaluate(() => { const a = S.assigns.find(x => x.id === 'a2'); return [ansNoteInner(a, 'learned'), noteNextKey(a, 'learned')]; });
  ok(h2[0].includes('1ª revisión') && h2[0].includes('2ª revisión') && !h2[0].includes('3ª') && h2[1] === 'learned@4', 'Se renumeran a la vista y la siguiente estrena clave');
  await t.evaluate(async () => { await sb.from('listening_assignments').update({ teacher_read_at: new Date().toISOString() }).eq('id', 'a2').select(); });
  r = await row(t);
  ok(r.review_kinds['learned@2'] === 'fixed' && r.review_kinds['learned@3'] === 'note', 'Al aprobar, las de revisar quedan corregidas');

  if (errors.length) { console.log(errors.join('\n')); fails += errors.length; }
  console.log(fails ? `\n${fails} FALLOS` : '\nTodo bien');
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
