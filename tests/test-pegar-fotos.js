// Pegar (Ctrl+V) o arrastrar imágenes en el Inicio, comentarios y mensajes privados (2026-12-01)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = []; let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await p.addInitScript(`window.__ME="s1";`);
  await p.goto(require('url').pathToFileURL(path.join(__dirname, 'test.html')).href);
  await p.waitForTimeout(400);
  const PNG = fs.readFileSync(path.join(__dirname, 'icon-192.png')).toString('base64');
  // Simula Ctrl+V con una imagen (como una captura: se llama "image.png") y, opcionalmente, texto
  const paste = (sel, n = 1, text = '') => p.evaluate(({ sel, n, text, b64 }) => {
    const el = sel ? document.querySelector(sel) : document.body;
    if (sel) el.focus();
    const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const dt = new DataTransfer();
    for (let i = 0; i < n; i++) dt.items.add(new File([bin], 'image.png', { type: 'image/png' }));
    if (text) dt.setData('text/plain', text);
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  }, { sel, n, text, b64: PNG });
  const settle = () => p.waitForFunction(() => !document.querySelector('.ph-chip.busy'), null, { timeout: 15000 }).then(() => p.waitForTimeout(100));
  const chips = key => p.locator(`[data-ph-strip="${key}"] .ph-chip`).count();

  // --- Inicio ---
  ok(await paste('#feedForm textarea', 2) === true, 'Inicio: pegar una imagen no pega nada raro en el texto');
  await settle();
  ok(await chips('feed-new') === 2, 'Inicio: las 2 imágenes pegadas salen como fotos del post');
  ok(await p.locator('#feedForm .composer-main>.actions button[type=submit]:visible').count() === 1, 'Inicio: aparece "Publicar"');
  await p.click('#feedForm button[type=submit]'); await p.waitForTimeout(500);
  ok(await p.evaluate(() => window.__DB.feed_posts.some(x => x.author_id === 's1' && x.photos && x.photos.length === 2)), 'Inicio: se publica el post con las fotos pegadas');
  ok(await paste('#feedForm textarea', 1, 'hola') === false, 'Con texto en el portapapeles se pega el texto, no la imagen');
  await settle();
  ok(await chips('feed-new') === 0, '…y no se añade ninguna foto');

  // --- Comentario (1 foto como mucho) ---
  const cmSel = '[id^="cmInput-feed-"]';
  if (await p.locator(cmSel).count()) {
    const id = await p.locator(cmSel).first().getAttribute('id');
    await paste('#' + id, 1); await settle();
    const key = id.replace('cmInput-', 'cm-');
    ok(await chips(key) === 1, 'Comentario: la imagen pegada va a ese comentario');
    ok(await chips('feed-new') === 0, 'Comentario: no se cuela en el cuadro de publicar');
  } else {
    await p.locator('[data-action=fpost-peek]').first().click(); await p.waitForTimeout(300);
    const id = await p.locator('.modal ' + cmSel).first().getAttribute('id');
    await paste('#' + id, 1); await settle();
    ok(await chips(id.replace('cmInput-', 'cm-')) === 1, 'Comentario: la imagen pegada va a ese comentario');
    await p.click('.modal [data-action=close]'); await p.waitForTimeout(200);
  }

  // --- Mensaje privado ---
  await p.evaluate(() => { S.section = 'messages'; render(); openDm('t1'); }); await p.waitForTimeout(300);
  await paste('#dmForm textarea', 3); await settle();
  ok(await chips('dm-t1') === 3, 'Chat: las 3 imágenes pegadas salen encima de la caja');
  await p.click('#dmForm button[type=submit]'); await p.waitForTimeout(600);
  ok(await p.evaluate(() => window.__DB.dm_messages.some(x => x.sender_id === 's1' && x.photos && x.photos.length === 3)), 'Chat: se envía con las 3 fotos');
  await paste(null, 1); await settle();
  ok(await chips('dm-t1') === 1, 'Chat: también se pega sin tener el cursor en la caja');
  // --- Arrastrar y soltar ---
  const drop = (sel, n = 1, type = 'image/png') => p.evaluate(({ sel, n, type, b64 }) => {
    const el = document.querySelector(sel);
    const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const dt = new DataTransfer();
    for (let i = 0; i < n; i++) dt.items.add(new File([bin], `foto${i}.${type === 'image/png' ? 'png' : 'pdf'}`, { type }));
    const r = el.getBoundingClientRect(), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5 };
    const over = new DragEvent('dragover', o); el.dispatchEvent(over);
    const marked = !!document.querySelector('.ph-drop');
    const ev = new DragEvent('drop', o); el.dispatchEvent(ev);
    return { prevented: ev.defaultPrevented, marked, left: !!document.querySelector('.ph-drop') };
  }, { sel, n, type, b64: PNG });
  let d = await drop('#dmForm textarea', 2); await settle();
  ok(d.prevented && d.marked && !d.left, 'Arrastrar: el cuadro se marca mientras se arrastra y se desmarca al soltar');
  ok(await chips('dm-t1') === 3, 'Arrastrar: 2 fotos soltadas en el chat se suman a la pegada');
  d = await drop('.dm-thread, .msgs, .dm .thread', 1); await settle();
  ok(await chips('dm-t1') === 4, 'Arrastrar: soltarla sobre la conversación también vale');
  await p.click('#dmForm button[type=submit]'); await p.waitForTimeout(800);
  const g = await p.evaluate(() => [...document.querySelectorAll('.ph-grid.dmph')].map(x => x.getBoundingClientRect()).map(r => [r.width, r.height]));
  ok(g.length >= 2 && g.every(([w, h]) => w <= 262 && h <= 320), 'Chat: las fotos se ven pequeñas (no ocupan toda la pantalla): ' + JSON.stringify(g.map(a => a.map(Math.round))));
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.ph-grid.dmph .ph-cell img')).objectFit) === 'contain', 'Chat: las fotos se ven enteras, sin recortar');
  await p.evaluate(() => { S.section = 'feed'; render(); }); await p.waitForTimeout(300);
  d = await drop('#feedForm textarea', 1); await settle();
  ok(await chips('feed-new') === 1, 'Arrastrar: en el cuadro de publicar del Inicio también');
  d = await drop('#feedForm textarea', 1, 'application/pdf'); await settle();
  ok(await chips('feed-new') === 1, 'Arrastrar: un archivo que no es foto ni vídeo no se añade');
  d = await drop('.feed .card, .feed > *', 1);
  ok(d.prevented, 'Soltar una foto fuera de un cuadro no saca de la app');
  await p.evaluate(() => { S.section = 'messages'; render(); openDm('t1'); }); await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(__dirname, 'shots', 'pegar-chat.png') });

  ok(!errors.length, 'Sin errores en la consola' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTodo OK');
  process.exit(fails ? 1 : 0);
})();
