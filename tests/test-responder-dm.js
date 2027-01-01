// Mensajes privados: envío inmediato (con reintento si falla) y responder citando un mensaje.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = []; let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  async function open(me, opt) {
    const ctx = await browser.newContext(opt || { viewport: { width: 1400, height: 900 } }), p = await ctx.newPage();
    p.on('pageerror', e => errors.push('pageerror: ' + e.message));
    p.on('dialog', d => d.accept());
    await p.addInitScript(`window.__ME=${JSON.stringify(me)}`);
    await p.goto(require('url').pathToFileURL(path.join(__dirname, 'test.html')).href); await p.waitForTimeout(450);
    // __net: 'slow' (tarda 1,2 s), 'fail' (sin conexión) o 'lost' (se guarda, pero la respuesta se pierde)
    await p.evaluate(() => {
      const real = sb.from; window.__net = '';
      sb.from = n => { const q = real(n); if (n !== 'dm_messages') return q;
        const ins = q.insert.bind(q);
        q.insert = row => { const mode = window.__net; if (!mode) return ins(row);
          const run = async () => { if (mode === 'slow') await new Promise(r => setTimeout(r, 1200));
            if (mode === 'fail') return { data: null, error: { message: 'TypeError: Failed to fetch' } };
            const r = await ins(row).select().single(); return mode === 'lost' ? { data: null, error: { message: 'TypeError: Failed to fetch' } } : r; };
          return { select: () => ({ single: run }) }; };
        return q; };
    });
    return p;
  }
  const wait = (p, ms = 250) => p.waitForTimeout(ms);
  const send = async (p, t) => { await p.fill('#dmForm textarea', t); await p.click('#dmForm button[type=submit]'); };
  const row = t => `#dmThread .msg-row:has(.msg-body:text-is("${t}"))`;
  const saved = (p, t) => p.evaluate(t => window.__DB.dm_messages.filter(m => m.body === t), t);

  let p = await open('s1');
  await p.evaluate(() => openDm('t1')); await wait(p, 350);
  // ---- Envío inmediato ----
  await p.evaluate(() => { window.__net = 'slow'; });
  await send(p, 'uno'); await wait(p, 40);
  ok(await p.locator(row('uno')).count() === 1 && (await saved(p, 'uno')).length === 0, 'Sale en el chat al momento, antes de guardarse');
  ok(await p.inputValue('#dmForm textarea') === '' && await p.locator(row('uno') + ' .msg-wait').count() === 1, 'Caja vacía y reloj de "enviando"');
  await send(p, 'dos'); await wait(p, 40);
  await p.evaluate(() => rtResync()); await wait(p, 200);
  ok(await p.evaluate(() => S.dms.filter(m => m._st === 'sending').length) === 2, 'Una recarga de datos no pierde lo que se está enviando');
  await wait(p, 2700);
  ok((await saved(p, 'uno')).length === 1 && (await saved(p, 'dos')).length === 1 && await p.locator('.msg-wait').count() === 0
    && await p.locator(row('uno')).count() === 1, 'Los dos se guardan una sola vez y se quita el reloj');
  ok(await p.evaluate(() => { const i = b => window.__DB.dm_messages.findIndex(m => m.body === b); return i('uno') < i('dos'); }), 'En el orden en que se escribieron');
  // ---- Fallos ----
  await p.evaluate(() => { window.__net = 'fail'; });
  await send(p, 'tres'); await wait(p, 200);
  ok((await p.textContent(row('tres'))).includes('No enviado') && await p.locator(row('tres') + ' .msg-rxbtn').count() === 0, 'Sin conexión: "No enviado", sin reaccionar ni responder');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'dm_fallo.png') });
  await p.evaluate(() => { window.__net = ''; }); await p.click('[data-action=dm-retry]'); await wait(p, 300);
  ok((await saved(p, 'tres')).length === 1 && await p.locator('.msg-fail').count() === 0, 'Reintentar lo envía');
  await p.evaluate(() => { window.__net = 'lost'; }); await send(p, 'cuatro'); await wait(p, 300);
  await p.evaluate(() => { window.__net = ''; window.dispatchEvent(new Event('online')); }); await wait(p, 300);
  ok((await saved(p, 'cuatro')).length === 1 && await p.locator(row('cuatro')).count() === 1 && await p.locator('.msg-fail').count() === 0, 'Si llegó pero se perdió la respuesta, no se duplica');
  await p.evaluate(() => { window.__net = 'fail'; }); await send(p, 'cinco'); await wait(p, 200);
  await p.click('[data-action=dm-discard]'); await wait(p, 200);
  ok(await p.locator(row('cinco')).count() === 0 && (await saved(p, 'cinco')).length === 0, 'Descartar lo quita');
  await p.evaluate(() => { window.__net = ''; });
  // ---- Responder (PC) ----
  const d3 = '#dmThread .msg-row:has([data-dmid=d3])';
  await p.hover(d3 + ' .msg'); await p.click(d3 + ' .msg-rebtn'); await wait(p, 150);
  ok((await p.textContent('#dmRe')).includes('Respondiendo a Yuri') && (await p.textContent('#dmRe')).includes('repasa el ejercicio')
    && await p.evaluate(() => document.activeElement.matches('#dmForm textarea')), 'Responder: barra con el mensaje y cursor en la caja');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'dm_respondiendo.png') });
  await p.keyboard.press('Escape'); ok(await p.locator('.dm-re').count() === 0, 'Esc cancela la respuesta');
  await p.hover(d3 + ' .msg'); await p.click(d3 + ' .msg-more'); await wait(p, 150);
  await p.click('#dmMenu [data-action=dm-reply]'); await wait(p, 250);
  ok(await p.locator('.dm-re').count() === 1 && await p.locator('#dmMenu').count() === 0, 'También desde el menú del mensaje');
  await send(p, 'respuesta a escalas'); await wait(p, 300);
  ok((await saved(p, 'respuesta a escalas'))[0].reply_to === 'd3' && (await p.textContent(row('respuesta a escalas') + ' .msg-quote')).includes('repasa el ejercicio')
    && await p.locator('.dm-re').count() === 0, 'Se envía con la cita y la barra se cierra');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'dm_respuesta.png') });
  await p.click(row('respuesta a escalas') + ' .msg-quote'); await wait(p, 100);
  ok(await p.locator('.msg-row.flash [data-dmid=d3]').count() === 1, 'Pulsar la cita lleva al original y lo resalta');
  ok(await p.evaluate(async () => (await sb.from('dm_messages').insert({ id: crypto.randomUUID(), sender_id: 's1', recipient_id: 't1', body: 'ajena', reply_to: 'd1' }).select().single()).data.reply_to) === null, 'No se puede citar un mensaje de otra conversación');
  await p.evaluate(() => { const d = new Date().toISOString(); window.__rtExternal('dm_messages', { id: 'dxss', sender_id: 't1', recipient_id: 's1', body: '<img src=x onerror=alert(1)>', created_at: d, read_at: null }); });
  await wait(p, 300); await p.evaluate(() => dmReplyTo('dxss')); await wait(p, 100);
  ok(await p.locator('.dm-re img').count() === 0, 'La cita no ejecuta HTML');
  await p.evaluate(() => window.__rtExternalDelete('dm_messages', 'dxss')); await wait(p, 300);
  ok(await p.locator('.dm-re').count() === 0, 'Si borran el mensaje mientras respondes, la barra se va');
  await p.evaluate(() => window.__rtExternalDelete('dm_messages', 'd3')); await wait(p, 300);
  ok((await p.textContent(row('respuesta a escalas') + ' .msg-quote')).includes('Mensaje no disponible'), 'Original borrado: "Mensaje no disponible"');

  // ---- Móvil: deslizar ----
  const m = await open('s1', { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  await m.evaluate(() => openDm('t1')); await wait(m, 350);
  const cdp = await m.context().newCDPSession(m);
  const swipe = async (dx, shot) => { const b = await m.locator('[data-dmid=d3]').boundingBox(), x = b.x + 40, y = b.y + b.height / 2;
    const t = (type, px) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: px === null ? [] : [{ x: px, y }] });
    await t('touchStart', x); for (let i = 1; i <= 8; i++) { await t('touchMove', x + dx * i / 8); await wait(m, 16); }
    if (shot) await m.screenshot({ path: path.join(__dirname, 'shots', shot) });
    await t('touchEnd', null); await wait(m, 300); };
  await swipe(35); ok(await m.locator('.dm-re').count() === 0, 'Móvil: un deslizamiento corto no hace nada');
  await swipe(110, 'dm_deslizar.png');
  ok(await m.locator('.dm-re').count() === 1 && await m.locator('.msg-swipe').count() === 0, 'Móvil: deslizar a la derecha responde');
  await m.fill('#dmForm textarea', 'desde el móvil'); await m.tap('#dmForm button[type=submit]'); await wait(m, 300);
  ok((await saved(m, 'desde el móvil'))[0].reply_to === 'd3', 'Móvil: se envía con la cita');
  ok(await m.evaluate(() => document.activeElement.matches('#dmForm textarea')), 'Móvil: el teclado sigue abierto tras enviar');
  await m.screenshot({ path: path.join(__dirname, 'shots', 'dm_respuesta_movil.png') });
  await m.evaluate(() => { document.activeElement.blur(); dmRxOpen('d3', document.querySelector('[data-dmid=d3]'), true); }); await wait(m, 200);
  ok((await m.textContent('#dmMenu')).includes('Responder'), 'Móvil: mantener pulsado ofrece "Responder"');
  await m.screenshot({ path: path.join(__dirname, 'shots', 'dm_menu_movil.png') });

  ok(!errors.length, 'Sin errores de JavaScript ' + errors.join(' | '));
  await browser.close(); console.log(fails ? `\n${fails} FALLOS` : '\nTODO OK'); process.exit(fails ? 1 : 0);
})();
