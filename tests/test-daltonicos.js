// Ajustes → Colores (modo daltónicos, 2026-11-29): uno por tipo, solo colores, guardado en la cuenta
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = []; let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  const open = async (me, db, theme = 'dark', viewport = { width: 1280, height: 900 }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    page.on('pageerror', e => errors.push(me + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(me + ' console: ' + m.text()); });
    await page.addInitScript(`window.__ME=${JSON.stringify(me)};try{localStorage.setItem('ya-theme',${JSON.stringify(theme)})}catch(e){};${db ? `window.__DB_OVERRIDE=${JSON.stringify(db)};` : ''}`);
    await page.goto(require('url').pathToFileURL(path.join(__dirname, 'test.html')).href);
    await page.waitForTimeout(400);
    return page;
  };
  const shot = (p, n) => p.screenshot({ path: path.join(__dirname, 'shots', n + '.png'), fullPage: true });
  const vars = p => p.evaluate(() => { const s = getComputedStyle(document.documentElement); return Object.fromEntries(['--ok', '--warn', '--bad', '--note', '--accent'].map(v => [v, s.getPropertyValue(v).trim()])); });

  const p = await open('s1');
  await p.evaluate(() => { S.section = 'settings'; render(); }); await p.waitForTimeout(150);
  ok(await p.locator('.cvd-panel .cvd-opt').count() === 4, 'Ajustes: panel Colores con 4 opciones (Normal y 3 tipos)');
  ok(await p.locator('.cvd-opt.on[data-v=""]').count() === 1, 'Por defecto, Normal');
  const normal = await vars(p);
  for (const [v, name] of [['protan', 'Protanopía'], ['deutan', 'Deuteranopía'], ['tritan', 'Tritanopía']]) {
    await p.click(`.cvd-opt[data-v=${v}]`); await p.waitForTimeout(250);
    const now = await vars(p);
    ok(await p.evaluate(() => document.documentElement.dataset.cvd) === v, `${name}: se aplica al momento`);
    ok(now['--ok'] !== normal['--ok'] || now['--bad'] !== normal['--bad'], `${name}: cambian los colores de estado (${now['--ok']} ${now['--warn']} ${now['--bad']})`);
    ok(now['--accent'] === normal['--accent'], `${name}: el azul de la app no cambia`);
    ok(await p.evaluate(() => __DB.profiles.find(x => x.id === 's1').color_vision) === v, `${name}: se guarda en la cuenta`);
    ok(await p.locator(`.cvd-opt.on[data-v=${v}]`).count() === 1, `${name}: queda marcado`);
  }
  await shot(p, 'daltonicos-oscuro');
  const bad = await p.evaluate(async () => (await sb.from('profiles').update({ color_vision: 'rojo' }).eq('id', 's1').select()).error);
  ok(!!bad, 'Un valor desconocido se rechaza');
  const db = await p.evaluate(() => JSON.parse(JSON.stringify(__DB)));

  // Se recuerda en otro dispositivo (otra sesión, sin la copia local) y en el tema claro
  const q = await open('s1', db, 'light');
  ok(await q.evaluate(() => document.documentElement.dataset.cvd) === 'tritan', 'En otro dispositivo sale ya aplicado (viene de la cuenta)');
  const lt = await vars(q);
  ok(lt['--note'] === '#8e24aa' && lt['--bad'] === '#c40a2f', 'Tema claro: su propia paleta (' + JSON.stringify(lt) + ')');
  await q.evaluate(() => { S.section = 'settings'; render(); }); await q.waitForTimeout(150);
  await shot(q, 'daltonicos-claro');
  await q.click('.cvd-opt[data-v=""]'); await q.waitForTimeout(250);
  ok(await q.evaluate(() => !document.documentElement.dataset.cvd && __DB.profiles.find(x => x.id === 's1').color_vision === null), 'Volver a Normal lo quita y lo guarda');
  // Otra persona en el mismo navegador no hereda el modo
  const r = await open('s1', db);
  await r.evaluate(() => sb.auth.signOut()); await r.waitForTimeout(250);
  ok(await r.evaluate(() => !document.documentElement.dataset.cvd), 'Al cerrar sesión se quita');

  ok(!errors.length, 'Sin errores de página ' + errors.join('; '));
  await browser.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK'); process.exit(fails ? 1 : 0);
})();
