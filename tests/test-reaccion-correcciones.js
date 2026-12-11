// Escucha analítica: el profesor reacciona con un emoji a cada corrección del alumno (2026-12-11, Yuri)
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = []; let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  const open = async (me, db) => {
    const page = await (await browser.newContext({ viewport: { width: 1100, height: 900 } })).newPage();
    page.on('pageerror', e => errors.push(me + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(me + ' console: ' + m.text()); });
    page.on('dialog', d => d.accept());
    await page.addInitScript(`window.__ME=${JSON.stringify(me)};${db ? `window.__DB_OVERRIDE=${JSON.stringify(db)};` : ''}`);
    await page.goto(require('url').pathToFileURL(path.join(__dirname, 'test.html')).href);
    await page.waitForTimeout(400);
    return page;
  };
  const shot = (p, n) => p.screenshot({ path: path.join(__dirname, 'shots', n + '.png') });
  const FULL = { highlights: 'El solo de trompeta', likes: 'El bajo', dislikes: 'Nada', learned: 'Modos', would_use: 'Los silencios', would_never_use: 'Nada' };

  // Luis (a2) la envió, se la devolvieron una vez y ya la ha reenviado con una corrección en "learned"
  const t0 = await open('t1');
  const db0 = await t0.evaluate(full => { const a = __DB.listening_assignments.find(a => a.id === 'a2');
    const now = new Date().toISOString();
    Object.assign(a, { listened: true, listened_at: now, answers: full, completed_at: now, points: 60, teacher_read_at: null,
      redo_at: null, redo_count: 1, review_notes: { learned: '¿Qué modo?' }, review_kinds: { learned: 'redo' }, answer_fixes: { 1: { learned: 'El modo dórico, en So What' } }, updated_at: now });
    return JSON.parse(JSON.stringify(__DB)); }, FULL);
  await t0.close();

  // ---------- Profesor ----------
  const t = await open('t1', db0);
  await t.evaluate(() => { S.section = 'mod'; render(); }); await t.waitForTimeout(150);
  await t.click('.mrow[data-id=a2]'); await t.waitForTimeout(200);
  const btn = '.modal [data-arx-open=a2][data-q="learned@1"]';
  ok(await t.locator(btn).count() === 1, 'La corrección lleva su botón de reaccionar');
  ok(await t.locator('.modal [data-arx-open=a2][data-q="likes@1"]').count() === 0, 'Sin corrección, no hay botón de corrección');
  await t.click(btn); await t.waitForTimeout(100);
  ok(await t.locator('#dmRxBox').isVisible(), 'Se abre la burbuja de emojis');
  await t.click('#dmRxBox [data-arx-pick="❤️"]'); await t.waitForTimeout(300);
  let rows = await t.evaluate(() => __DB.listening_fix_reactions.map(r => [r.assignment_id, r.round, r.question, r.emoji].join(':')));
  ok(rows.join() === 'a2:1:learned:❤️', 'Se guarda en listening_fix_reactions (' + rows.join() + ')');
  ok(await t.evaluate(() => __DB.listening_answer_reactions.filter(r => r.assignment_id === 'a2').length) === 0, 'No toca las reacciones a la respuesta original');
  ok((await t.locator('.modal [data-ansrx="a2|learned@1"]').textContent()).includes('❤️'), 'La reacción sale bajo la corrección');
  ok(!(await t.locator('.modal [data-ansrx="a2|learned"]').textContent()).includes('❤️'), 'Y no bajo la respuesta original');
  const nf = await t.evaluate(() => __DB.notifications.filter(n => n.user_id === 's2' && n.kind === 'listening_feedback').length);
  ok(nf === 1, 'Luis recibe el aviso de reacción');
  await shot(t, 'reaccion-correccion-1-profesor');
  // Cambiarla y quitarla
  await t.click(btn); await t.waitForTimeout(100); await t.click('#dmRxBox [data-arx-pick="😂"]'); await t.waitForTimeout(300);
  ok(await t.evaluate(() => __DB.listening_fix_reactions.map(r => r.emoji).join()) === '😂', 'Cambiarla deja una sola');
  await t.click(btn); await t.waitForTimeout(100); await t.click('#dmRxBox [data-arx-pick="😂"]'); await t.waitForTimeout(300);
  ok(await t.evaluate(() => __DB.listening_fix_reactions.length) === 0, 'La misma otra vez la quita');
  await t.click(btn); await t.waitForTimeout(100); await t.click('#dmRxBox [data-arx-pick="👍🏼"]'); await t.waitForTimeout(300);
  const db1 = await t.evaluate(() => JSON.parse(JSON.stringify(__DB)));

  // ---------- Alumno ----------
  const s = await open('s2', db1);
  await s.evaluate(() => studentModal('a2')); await s.waitForTimeout(200);
  ok((await s.locator('.modal [data-ansrx="a2|learned@1"]').textContent()).includes('👍🏼'), 'Luis ve la reacción en su corrección (aún editable)');
  ok(await s.locator('.modal [data-arx-open]').count() === 0, 'El alumno no tiene botón de reaccionar');
  const ins = await s.evaluate(async () => (await sb.from('listening_fix_reactions').insert({ assignment_id: 'a2', round: 1, question: 'likes', user_id: 's2', emoji: '😂' })).error);
  ok(!!ins, 'El alumno no puede crear reacciones a correcciones');
  await s.evaluate(() => __rtExternal('listening_fix_reactions', { assignment_id: 'a2', round: 1, question: 'learned', user_id: 't1', emoji: '🔥' })); await s.waitForTimeout(200);
  ok((await s.locator('.modal [data-ansrx="a2|learned@1"]').textContent()).includes('🔥'), 'Tiempo real: la reacción nueva aparece sola');
  await shot(s, 'reaccion-correccion-2-alumno');
  const s3 = await open('s1', db1);
  ok(await s3.evaluate(() => (S.fixRx || []).length) === 0, 'Otra alumna no ve reacciones ajenas');

  // Aprobada: Luis ve la corrección fija con su reacción
  const db2 = JSON.parse(JSON.stringify(db1)); db2.listening_assignments.find(a => a.id === 'a2').teacher_read_at = new Date().toISOString();
  const s2 = await open('s2', db2);
  await s2.evaluate(() => studentModal('a2')); await s2.waitForTimeout(200);
  ok((await s2.locator('.modal .ans-fix + *, .modal [data-ansrx="a2|learned@1"]').last().textContent()).includes('👍🏼'), 'Aprobada: la reacción sigue bajo la corrección');

  ok(!errors.length, 'Sin errores en consola' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTodo bien');
  process.exit(fails ? 1 : 0);
})();
