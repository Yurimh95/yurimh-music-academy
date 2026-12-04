// Diplomas (2026-12-04): uno por bloque de objetivos (Guitarra, Bandas Sonoras para Medios Audiovisuales, Producción Musical y Mezcla), al tener
// conseguidos TODOS los generales de ese bloque. El PDF se genera en el navegador.
// También la pregunta «¿Cómo has conocido la academia?» del registro y dónde la ve el profesor.
// Seed: etapas 1-3 (aquí la 3 pasa a Composición); g1-g4 generales; Marta (s1) tiene g1 y g2.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = []; let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  // Servidor http: desde file:// el navegador no deja exportar un canvas con imágenes (el logo)
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
  const srv = require('http').createServer((q, r) => { const f = path.join(__dirname, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise(ok => srv.listen(0, ok));
  const url = `http://localhost:${srv.address().port}/test.html`;
  async function open(me, db = null, vp = { width: 1400, height: 900 }) {
    const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    if (me) await page.addInitScript(`window.__ME=${JSON.stringify(me)}`);
    if (db) await page.addInitScript(`window.__DB_OVERRIDE=${JSON.stringify(db)}`);
    await page.goto(url); await page.waitForTimeout(500);
    return page;
  }
  const w = (p, ms = 250) => p.waitForTimeout(ms);
  const shot = (p, n, full) => p.screenshot({ path: path.join(__dirname, 'shots', n), fullPage: !!full });

  // Estado de partida: etapa 3 en Composición; Marta consigue g3 → completa Guitarra (g1-g3); le falta g4 (Composición)
  let p = await open('s1');
  const db = await p.evaluate(() => JSON.parse(JSON.stringify(window.__DB)));
  await p.context().close();
  db.goals_stages.find(s => s.stage === 3).block = 'composition';
  db.goals_stages.forEach(s => { if (!s.block) s.block = 'guitar'; });
  db.goals_items.find(g => g.id === 'g3').stage = 2; // g1-g3 en Guitarra (etapas 1-2), g4 en Composición (etapa 3)
  db.goals_done.forEach(d => { d.done_at = '2026-11-20T10:00:00Z'; });
  db.goals_done.push({ id: 'gd9', goal_id: 'g3', student_id: 's1', done_at: '2026-12-02T18:00:00Z', seen_at: '2026-12-02T18:05:00Z' });
  const s1 = db.profiles.find(x => x.id === 's1'); s1.heard_from = 'friend'; s1.heard_detail = 'Òscar';

  console.log('Alumna: sus diplomas en «Mis objetivos»');
  p = await open('s1', db);
  await p.evaluate(() => { S.section = 'homework'; render(); }); await w(p);
  await p.click('.tab[data-t=goals]'); await w(p);
  ok(await p.locator('#goalsPanel .dipl .dipl-c').count() === 1, 'Solo sale el diploma conseguido (ni bloqueados ni por conseguir)');
  ok(await p.locator('.dipl-c.on').count() === 1 && (await p.textContent('.dipl-c.on')).includes('Guitarra') && (await p.textContent('.dipl-c.on')).includes('02/12/2026'), 'Guitarra completo: diploma conseguido, con su fecha (la del último objetivo)');
  ok(!(await p.textContent('#goalsPanel .dipl')).includes('Composición') && await p.locator('.dipl-c:not(.on)').count() === 0, 'Composición (sin completar) no aparece');
  await p.locator('#goalsPanel').screenshot({ path: path.join(__dirname, 'shots', 'diplomas-alumna.png') });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.dipl-c.on [data-action=diploma]')]);
  const file = path.join(__dirname, 'shots', 'diploma-guitarra.pdf'); await dl.saveAs(file);
  const pdf = fs.readFileSync(file), head = pdf.slice(0, 8).toString('latin1'), tail = pdf.slice(-6).toString('latin1');
  ok(dl.suggestedFilename() === 'Diploma Guitarra - Marta.pdf', 'Se descarga con nombre claro: ' + dl.suggestedFilename());
  ok(head.startsWith('%PDF-1.4') && tail.includes('%%EOF') && pdf.includes('/DCTDecode') && pdf.includes('/MediaBox [0 0 842 595]') && pdf.length > 100000, `Es un PDF A4 apaisado con la imagen (${Math.round(pdf.length / 1024)} KB)`);
  const xref = +pdf.toString('latin1').match(/startxref\n(\d+)/)[1];
  ok(pdf.slice(xref, xref + 4).toString('latin1') === 'xref', 'La tabla del PDF apunta donde debe (se abre sin errores)');
  const png = await p.evaluate(async () => (await diplomaCanvas('s1', 'guitar')).toDataURL('image/png'));
  fs.writeFileSync(path.join(__dirname, 'shots', 'diploma-guitarra.png'), Buffer.from(png.split(',')[1], 'base64'));
  ok(await p.evaluate(async () => (await diplomaCanvas('s1', 'composition')) !== null && !diplomaInfo('s1').find(b => b.k === 'composition').earned), 'Un diploma sin conseguir no se puede descargar desde la app');

  console.log('Nombre en el diploma: se cambia sin tocar el de la app');
  ok((await p.textContent('#goalsPanel [data-dn=s1]')).includes('a nombre de Marta'), 'Dice a nombre de quién salen (por defecto, su nombre de la app)');
  await p.click('#goalsPanel [data-action=dn-edit]'); await w(p, 120);
  ok(await p.locator('#goalsPanel .dn-form input[name=dn]').count() === 1 && await p.locator('#modalRoot .modal').count() === 0, 'Se edita en línea, sin abrir ventana');
  await p.fill('#goalsPanel .dn-form input[name=dn]', '  Marta   García López '); await p.click('#goalsPanel .dn-form [type=submit]'); await w(p, 300);
  ok(await p.evaluate(() => window.__DB.profiles.find(x => x.id === 's1').diploma_name) === 'Marta García López', 'Se guarda limpio (sin espacios de más)');
  ok(await p.evaluate(() => window.__DB.profiles.find(x => x.id === 's1').display_name) === 'Marta', 'El nombre de la app no cambia');
  ok((await p.textContent('#goalsPanel [data-dn=s1]')).includes('a nombre de Marta García López'), 'La línea muestra el nombre nuevo');
  const [dl3] = await Promise.all([p.waitForEvent('download'), p.click('.dipl-c.on [data-action=diploma]')]);
  ok(dl3.suggestedFilename() === 'Diploma Guitarra - Marta García López.pdf', 'El PDF sale con el nombre formal: ' + dl3.suggestedFilename());
  await p.click('#goalsPanel [data-action=dn-edit]'); await w(p, 120);
  await p.fill('#goalsPanel .dn-form input[name=dn]', 'Marta'); await p.click('#goalsPanel .dn-form [type=submit]'); await w(p, 300);
  ok(await p.evaluate(() => window.__DB.profiles.find(x => x.id === 's1').diploma_name) === null, 'Si vuelve a poner su nombre de la app, no se guarda aparte');
  await p.click('#goalsPanel [data-action=dn-edit]'); await w(p, 120); await p.click('#goalsPanel [data-action=dn-cancel]'); await w(p, 120);
  ok(await p.locator('#goalsPanel .dn-form').count() === 0, 'Cancelar deja la línea como estaba');
  await p.context().close();

  console.log('Alumna sin diplomas: no sale nada');
  const db0 = JSON.parse(JSON.stringify(db)); db0.goals_done = db0.goals_done.filter(d => d.id !== 'gd9');
  p = await open('s1', db0);
  await p.evaluate(() => { S.section = 'homework'; render(); }); await w(p);
  await p.click('.tab[data-t=goals]'); await w(p);
  ok(await p.locator('#goalsPanel .dipl').count() === 0, 'Sin bloques completos, no hay apartado de diplomas');
  await p.context().close();

  console.log('Celebración: al completar un bloque, el diploma sale en la ventana');
  const db2 = JSON.parse(JSON.stringify(db));
  db2.goals_done.push({ id: 'gd10', goal_id: 'g4', student_id: 's1', done_at: '2026-12-04T10:00:00Z', seen_at: null });
  p = await open('s1', db2); await w(p, 400);
  ok(await p.locator('.modal .celebrate').count() === 1 && (await p.textContent('.modal')).includes('¡Has conseguido tu diploma!') && (await p.textContent('.modal')).includes('programa Composición') && await p.locator('.modal [data-action=diploma][data-b=composition]').count() === 1, 'La celebración anuncia el diploma nuevo con su botón');
  ok(!(await p.textContent('.modal')).includes('Guitarra'), 'No repite el diploma que ya tenía');
  ok(await p.locator('.modal .celebrate [data-dn=s1] [data-action=dn-edit]').count() === 1, 'En la celebración también se puede cambiar el nombre del diploma');
  await p.locator('.modal').screenshot({ path: path.join(__dirname, 'shots', 'diploma-celebracion.png') });
  await p.context().close();

  console.log('Profesor: diplomas y «Nos conoció por» en la ficha');
  p = await open('t1', db);
  await p.evaluate(() => { studentDetailModal('s1'); }); await w(p, 400);
  ok(await p.locator('.stu-page [data-sp=goals] .dipl-c.on').count() === 1 && (await p.textContent('.stu-page [data-sp=goals] .dipl-c:not(.on)')).includes('Lleva 0 de 1 objetivos'), 'Ficha: el diploma conseguido y el progreso del otro');
  ok((await p.textContent('.stu-page [data-heard]')).includes('un alumno o amigo (Òscar)'), 'Ficha: «Nos conoció por un alumno o amigo (Òscar)»');
  ok((await p.textContent('.stu-page [data-dn=s1]')).includes('Sus diplomas salen a nombre de Marta'), 'Ficha: el profesor ve a nombre de quién sale (y puede corregirlo)');
  const [dl2] = await Promise.all([p.waitForEvent('download'), p.click('.stu-page .dipl-c.on [data-action=diploma]')]);
  ok(dl2.suggestedFilename() === 'Diploma Guitarra - Marta.pdf', 'El profesor también puede descargarlo (para imprimirlo o mandarlo)');
  await p.evaluate(() => { S.students.find(x => x.id === 's1').approved = false; S.stuPage = null; S.section = 'students'; render(); }); await w(p);
  ok((await p.textContent('.stu-pend')).includes('Nos conoció por un alumno o amigo (Òscar)'), 'Pendientes de aprobar: también se ve cómo nos conoció');
  await p.context().close();

  console.log('Registro: «¿Cómo has conocido la academia?»');
  p = await open(null);
  await p.evaluate(() => { viewAuth('register'); }); await w(p, 150);
  ok(await p.locator('#authForm select[name=heard][required]').count() === 1 && await p.locator('#authForm select[name=heard] option').count() === 7, 'Pregunta obligatoria con 6 opciones');
  ok(await p.locator('#heardMore').isHidden(), 'El campo «¿Quién?» empieza oculto');
  await p.selectOption('#authForm [name=heard]', 'friend'); await w(p, 80);
  ok(await p.locator('#heardMore').isVisible() && (await p.textContent('#heardMoreL')).includes('¿Quién?'), 'Si se lo recomendaron, pregunta quién (opcional)');
  await p.selectOption('#authForm [name=heard]', 'instagram'); await w(p, 80);
  ok(await p.locator('#heardMore').isHidden(), 'Con Instagram no hace falta más');
  await p.selectOption('#authForm [name=heard]', 'friend');
  await p.fill('#authForm [name=heard_detail]', 'Yann');
  await p.fill('#authForm [name=name]', 'Prueba'); await p.fill('#authForm [name=birth]', '1995-05-05');
  await p.fill('#authForm [name=email]', 'h@ejemplo.com'); await p.fill('#authForm [name=password]', 'contrasena123');
  await p.evaluate(() => { const o = sb.auth.signUp; sb.auth.signUp = x => { window.__su = x; return o(x); }; });
  await p.click('#authBtn'); await w(p);
  const meta = await p.evaluate(() => window.__su && window.__su.options.data);
  ok(meta && meta.heard_from === 'friend' && meta.heard_detail === 'Yann', 'El registro guarda la respuesta y el detalle');
  await shot(p, 'registro-como-conociste.png');
  await p.context().close();

  ok(errors.length === 0, 'Sin errores de JavaScript' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close(); srv.close();
  console.log(fails ? `\n${fails} FALLO(S)` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})();
