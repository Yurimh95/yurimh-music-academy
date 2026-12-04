// Página de presentación: lo primero que ve quien entra sin sesión. Unirme / Entrar / Pedir clases llevan al
// registro o al inicio de sesión con la opción ya marcada. La app instalada (standalone) va directa al inicio de sesión.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = []; let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  const url = require('url').pathToFileURL(require('path').join(__dirname, 'test.html')).href;
  async function open(vp = { width: 1300, height: 900 }, init = 'window.__LANDING=true') {
    const ctx = await browser.newContext({ viewport: vp });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    await page.addInitScript(init);
    await page.goto(url); await page.waitForTimeout(500);
    return page;
  }
  const shot = (p, n) => p.screenshot({ path: require('path').join(__dirname, 'shots', n), fullPage: true });

  let p = await open();
  ok(await p.locator('.lp').count() === 1 && await p.locator('#authForm').count() === 0, 'Sin sesión: sale la presentación, no el inicio de sesión');
  const txt = await p.textContent('.lp');
  ok(txt.includes('Tocar es la mitad') && txt.includes('10 €') && txt.includes('Sin permanencia'), 'Título, precio y sin permanencia');
  ok(txt.includes('entra en el precio de las clases') && txt.includes('Ya doy clases con Yuri'), 'Deja claro que los alumnos de clases no pagan los 10 €');
  ok(txt.includes('Yuri te explica la escucha') && txt.includes('él te explica lo que hay detrás'), 'Lo que se vende es que Yuri explica cada escucha (tercera persona)');
  ok(!/mes de prueba|socio fundador/i.test(txt) && !/gratis/i.test(await p.textContent('.lp-plan')), 'Miembros: sin mes de prueba, gratis ni socio fundador');
  ok((await p.textContent('.lp-stamp')).includes('GRATIS') && (await p.textContent('.lp-classes')).includes('30 €'), 'Clases: 30 € la hora y el sello de primera clase gratis');
  ok(await p.locator('.lp-qs li').count() === 6, 'Enseña las 6 preguntas de verdad');
  ok(txt.includes('Garantía de 7 días') && txt.includes('te devuelve el dinero completo'), 'Garantía de devolución bien visible');
  ok(txt.includes('Rachmaninoff') && txt.includes('Nikolái Dahl'), 'La escucha de ejemplo es una real del catálogo, con su texto');
  ok(await p.locator('.lp-medals svg.emb').count() === 4, 'Medallas de rango pintadas');
  ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark' && await p.locator('.lp [data-action=theme]').count() === 0, 'La presentación va siempre en oscuro, sin botón de tema');
  ok(await p.locator('.lp-top .lp-brand img').isVisible() && await p.locator('.lp-top [data-mode=login]').isVisible(), 'Arriba se ven el logo y «Entrar»');
  ok(await p.locator('.lp-about img[src="yuri.jpg"]').count() === 1 && (await p.locator('.lp-about img').boundingBox()).width >= 200, 'Quién es Yuri: su foto, grande');
  ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'Sin desbordarse a lo ancho');
  ok(await p.locator('.lp a[href="https://www.instagram.com/yurimh_/"][target=_blank]').count() === 2, 'Enlace a su Instagram (en Quién es Yuri y abajo)');
  await shot(p, 'presentacion.png');
  // Así son las clases: 6 fotos que se amplían, con flechas, Esc y Atrás
  ok(await p.locator('.lp-gal.d .lp-gph:visible').count() === 6 && await p.locator('.lp-gal.d .lp-gtag').count() === 2 && await p.locator('.lp-gal.m').isHidden(), 'Galería de clases: 6 fotos (versión de ordenador)');
  await p.click('.lp-gal.d [data-i="3"]'); await p.waitForTimeout(150);
  ok(await p.locator('#lightbox.gal img[src="clases-4.jpg"]').count() === 1 && (await p.textContent('#lightbox .lb-count')) === '4 / 6', 'Al pulsar una foto se ve en grande');
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(100);
  ok(await p.locator('#lightbox img[src="clases-5.jpg"]').count() === 1, 'Las flechas pasan a la siguiente');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  ok(await p.locator('#lightbox').count() === 0 && await p.locator('.lp').count() === 1, 'Esc la cierra y sigue la presentación');
  await p.click('.lp-gal.d [data-i="0"]'); await p.waitForTimeout(150);
  await p.goBack(); await p.waitForTimeout(300);
  ok(await p.locator('#lightbox').count() === 0 && await p.locator('.lp').count() === 1, 'Atrás la cierra sin salir de la presentación');
  await p.click('.lp-hero [data-join=member]'); await p.waitForTimeout(200);
  ok(await p.locator('#authForm[data-mode=register]').count() === 1 && await p.locator('input[name=join][value=member]').isChecked(), 'Unirme: registro con "Ser miembro" marcado');
  ok((await p.textContent('#authForm')).includes('10 € al mes') && !(await p.textContent('.join-opt:has(input[value=member])')).includes('gratis'), 'El registro dice 10 € al mes, sin mes gratis (lo gratis es solo la primera clase)');
  await p.click('[data-action=landing]'); await p.waitForTimeout(200);
  ok(await p.locator('.lp').count() === 1, '"Qué es…" vuelve a la presentación');
  await p.click('.lp-classes [data-join=class]'); await p.waitForTimeout(200);
  ok(await p.locator('input[name=join][value=class]').isChecked(), 'Pedir clases: registro con "Clases particulares" marcado');
  await p.click('[data-action=landing]'); await p.waitForTimeout(200);
  await p.click('.lp-top [data-mode=login]'); await p.waitForTimeout(200);
  ok(await p.locator('#authForm[data-mode=login]').count() === 1, 'Entrar: inicio de sesión');
  await p.goBack(); await p.waitForTimeout(250);
  ok(await p.locator('.lp').count() === 1 && await p.locator('#authForm').count() === 0, 'Atrás (botón del ratón o del navegador) vuelve a la presentación');
  await p.goForward(); await p.waitForTimeout(250);
  ok(await p.locator('#authForm[data-mode=login]').count() === 1, 'Y Adelante vuelve al inicio de sesión');
  await p.context().close();

  p = await open({ width: 375, height: 812 });
  ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'Móvil: sin desbordarse');
  await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await shot(p, 'presentacion-movil-claro.png');
  await p.context().close();

  // Contacto sin cuenta
  p = await open();
  ok(await p.locator('#lpContactForm').count() === 1 && (await p.locator('.lp-classes').getAttribute('class')).includes('g-sello') && await p.locator('.lp-stamp').count() === 1, 'Hay formulario de contacto y el sello de la primera clase gratis');
  await p.click('.lp-foot [data-action=lp-contact]'); await p.waitForTimeout(700);
  await p.fill('#lpContactForm [name=name]', 'Laura'); await p.fill('#lpContactForm [name=email]', 'laura@ejemplo.com');
  await p.fill('#lpContactForm [name=body]', '¿Hay clases los sábados?');
  await p.click('#lpContactForm [type=submit]'); await p.waitForTimeout(400);
  ok(await p.locator('.lp-sent').count() === 1 && (await p.textContent('.lp-sent')).includes('laura@ejemplo.com'), 'Enviar: dice que Yuri contestará a su email');
  const db1 = await p.evaluate(() => ({ m: __DB.contact_messages, n: __DB.notifications.filter(n => n.kind === 'contact') }));
  ok(db1.m.length === 1 && db1.m[0].body.includes('sábados') && db1.n.length === 1 && db1.n[0].user_id === 't1', 'El mensaje se guarda y al profesor le llega un aviso');
  const bot = await p.evaluate(async () => { await sb.rpc('contact_send', { p_name: 'Bot', p_contact: 'b@b.com', p_body: 'spam spam', p_hp: 'http://x' }); return __DB.contact_messages.length; });
  ok(bot === 1, 'Lo que rellena el campo trampa (robots) no se guarda');
  const peek = await p.evaluate(async () => { const r = await sb.from('contact_messages').select('*'); return (r.data || []).length; });
  ok(peek === 0, 'Sin sesión nadie puede leer los mensajes');
  await p.click('.lp-foot [data-action=legal]'); await p.waitForTimeout(200);
  ok(await p.locator('.modal .legal').count() === 1 && (await p.textContent('.modal')).includes('Bizum'), 'Aviso legal y condiciones');
  const dbc = await p.evaluate(() => JSON.parse(JSON.stringify(__DB)));
  await p.context().close();
  // Profesor: Moderación → Mensajes desde la web
  p = await open(undefined, `window.__ME="t1"; window.__DB_OVERRIDE=${JSON.stringify(dbc)};`);
  await p.evaluate(() => { S.section = 'mod'; render(); }); await p.waitForTimeout(200);
  ok(await p.locator('#modContact').count() === 1 && (await p.textContent('#modContact')).includes('Laura') && await p.locator('#modContact a[href^="mailto:laura%40ejemplo.com"]').count() === 1, 'Moderación: el mensaje con «Responder por email»');
  await p.click('#modContact [data-action=contact-done]'); await p.waitForTimeout(250);
  ok((await p.textContent('#modContact')).includes('No hay mensajes pendientes'), 'Marcar como atendido');
  await shot(p, 'contacto-moderacion.png');
  await p.context().close();

  // App instalada en el móvil: directa al inicio de sesión
  p = await open(undefined, 'window.__LANDING=true; const mm=window.matchMedia; window.matchMedia=q=>q.includes("standalone")?{matches:true,addEventListener(){},removeEventListener(){}}:mm(q);');
  ok(await p.locator('.lp').count() === 0 && await p.locator('#authForm').count() === 1, 'App instalada: va directa al inicio de sesión');
  ok(await p.locator('[data-action=landing]').count() === 0, 'Y sin enlace a la presentación');
  await p.context().close();

  // ?presentacion: se ve aunque sea la app instalada y haya sesión; «Entrar» vuelve a la app
  p = await open(undefined, 'window.__ME="t1"; history.replaceState(null,"",location.pathname+"?presentacion"); const mm2=window.matchMedia; window.matchMedia=q=>q.includes("standalone")?{matches:true,addEventListener(){},removeEventListener(){}}:mm2(q);');
  await p.goto(url + '?presentacion'); await p.waitForTimeout(500);
  ok(await p.locator('.lp').count() === 1, '?presentacion: se ve la presentación con sesión y en la app instalada');
  await p.click('.lp-top [data-mode=login]'); await p.waitForTimeout(500);
  ok(await p.locator('.lp').count() === 0 && await p.locator('#authForm').count() === 0 && !(await p.evaluate(() => location.search)), 'Y «Entrar» lleva a la app con la sesión abierta');
  await p.context().close();

  ok(errors.length === 0, 'Sin errores de JavaScript' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} FALLO(S)` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
