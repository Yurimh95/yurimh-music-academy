// Bienvenida a usuarios nuevos (2026-12-01): mensaje automático de solo lectura y tarjeta "Primeros pasos"
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = []; let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  const url = require('url').pathToFileURL(path.join(__dirname, 'test.html')).href;
  const open = async (me, w = 1100) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push('pageerror: ' + e.message));
    p.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await p.addInitScript(`window.__ME="${me}";`);
    await p.goto(url); await p.waitForTimeout(400);
    return p;
  };

  // --- Cuenta de antes (sin welcome o con skip): no ve nada ---
  let p = await open('s1');
  ok(await p.locator('[data-welcome]').count() === 0, 'Cuenta antigua: sin tarjeta de primeros pasos');
  await p.evaluate(() => { S.profile.welcome = { skip: true }; S.section = 'messages'; render(); });
  ok(await p.locator('.dm-conv[data-id="academy"]').count() === 0, 'Cuenta antigua: sin mensaje de bienvenida');

  // --- Usuario nuevo ---
  await p.evaluate(() => { S.profile.welcome = {}; S.profile.avatar = null; S.fposts = S.fposts.filter(x => x.author_id !== 's1'); welcomeInit(); S.section = 'feed'; render(); });
  await p.waitForTimeout(200);
  ok(await p.evaluate(() => !!(window.__DB.profiles.find(x => x.id === 's1').welcome || {}).at), 'Nuevo: se guarda cuándo entró por primera vez');
  ok(await p.locator('[data-welcome]').count() === 1, 'Nuevo: sale la tarjeta en el Inicio');
  ok(await p.locator('[data-welcome] .wlc-steps li').count() === 4, 'La tarjeta tiene 4 pasos');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'bienvenida-tarjeta.png') });
  ok(await p.evaluate(() => unreadDms() >= 1), 'El mensaje de bienvenida cuenta como no leído');

  // Abrir el mensaje: solo lectura
  await p.click('[data-welcome] [data-action="dm-open"][data-id="academy"]'); await p.waitForTimeout(300);
  ok(await p.locator('.dm-thread-head').innerText().then(t => t.includes('Yurimh Music Academy')), 'El chat es de Yurimh Music Academy');
  ok(await p.locator('#dmForm').count() === 0, 'No hay caja para contestar');
  ok(await p.locator('.dm-cant').innerText().then(t => /no se puede contestar/.test(t)), 'Dice que no se puede contestar');
  ok(await p.locator('#dmThread .msg-more, #dmThread .msg-rxbtn').count() === 0, 'Sin menú ni reacciones en el mensaje');
  ok(await p.locator('.dm-thread-head [data-action=block]').count() === 0, 'Sin botón de bloquear');
  ok(await p.locator('#dmThread .mention').count() >= 4, 'Las secciones del mensaje son pulsables');
  ok(await p.locator('#dmThread .rt-list li').count() === 4, 'Los 4 pasos salen como lista');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'bienvenida-mensaje.png') });
  ok(await p.evaluate(() => !!S.profile.welcome.read && !welcomeDm().read_at === false), 'Al abrirlo queda leído');
  await p.waitForTimeout(150);
  ok(await p.evaluate(() => !!window.__DB.profiles.find(x => x.id === 's1').welcome.read), '…y se guarda en la base de datos');
  // Pulsar una sección del mensaje lleva allí
  await p.locator('#dmThread .mention[data-s="listening"]').first().click(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => S.section === 'listening'), 'La mención lleva a Escucha analítica');
  ok(await p.evaluate(() => !!S.profile.welcome.ls), 'Abrir Escucha analítica tacha ese paso');

  // Presentarse
  await p.evaluate(() => { S.section = 'feed'; render(); });
  await p.click('[data-welcome] [data-action="welcome-post"]'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.activeElement && document.activeElement.matches('#feedForm textarea')), '"Escribir mi presentación" pone el cursor en la caja de publicar');
  await p.fill('#feedForm textarea', '¡Hola! Me gusta el rock y toco la eléctrica.');
  await p.click('#feedForm button[type=submit]'); await p.waitForTimeout(500);
  ok(await p.locator('[data-welcome] .wlc-steps li.done').count() >= 2, 'Al publicar se tacha "Preséntate"');

  // Cerrar la tarjeta
  await p.click('[data-welcome] [data-action="welcome-close"]'); await p.waitForTimeout(200);
  ok(await p.locator('[data-welcome]').count() === 0, 'La ✕ cierra la tarjeta');
  await p.evaluate(() => render());
  ok(await p.locator('[data-welcome]').count() === 0, '…y no vuelve al repintar');
  await p.evaluate(() => { S.section = 'messages'; S.dmWith = null; render(); });
  ok(await p.locator('.dm-conv[data-id="academy"]').count() === 1, 'El mensaje sigue en Mensajes');
  await p.context().close();

  // --- El profesor no la ve ---
  p = await open('t1');
  await p.evaluate(() => { S.profile.welcome = {}; render(); });
  ok(await p.locator('[data-welcome]').count() === 0, 'Profesor: sin tarjeta');
  ok(await p.evaluate(() => welcomeDm() === null), 'Profesor: sin mensaje');
  await p.context().close();

  // --- Móvil ---
  p = await open('s1', 390);
  await p.evaluate(() => { S.profile.welcome = {}; S.profile.avatar = null; welcomeInit(); S.section = 'feed'; render(); });
  await p.waitForTimeout(200);
  ok(await p.locator('[data-welcome]').isVisible(), 'Móvil: se ve la tarjeta');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Móvil: nada se sale por la derecha');
  await p.locator('[data-welcome]').screenshot({ path: path.join(__dirname, 'shots', 'bienvenida-movil.png') });
  await p.evaluate(() => openDm('academy')); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(__dirname, 'shots', 'bienvenida-mensaje-movil.png') });
  ok(await p.locator('.dm.open #dmThread .msg').count() === 1, 'Móvil: el mensaje se abre a pantalla completa');
  await p.context().close();

  errors.forEach(e => console.log('ERR  ' + e));
  console.log(fails || errors.length ? `\n${fails} fallos, ${errors.length} errores` : '\nTodo bien');
  await browser.close();
  process.exit(fails || errors.length ? 1 : 0);
})();
