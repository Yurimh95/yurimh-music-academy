// Escucha analítica: carpetas, géneros, artista, buscador y filtros (catálogo del profesor y lista del alumno)
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = []; let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  const open = async (me, width = 1100) => {
    const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
    page.on('pageerror', e => errors.push(me + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(me + ' console: ' + m.text()); });
    page.on('dialog', d => d.accept());
    await page.addInitScript(`window.__ME="${me}"`);
    // Comprueba que dentro de cada carpeta las filas van por duración (dir 1 = de menor a mayor) y las sin duración al final
    await page.addInitScript(() => { window.foldDurOk = (sel, dir) => [...document.querySelectorAll(sel + ' details.fold')].every(f => {
      const ds = [...f.querySelectorAll('.track .tmain b')].map(b => { const it = S.items.find(i => i.title === b.textContent) || ((S.assigns || []).find(a => a.item && a.item.title === b.textContent) || {}).item; return Number(it && it.duration_sec) || 0; });
      const k = ds.findIndex(d => !d), w = k < 0 ? ds : ds.slice(0, k);
      return (k < 0 || ds.slice(k).every(d => !d)) && w.every((d, i) => !i || dir * (d - w[i - 1]) >= 0); }); });
    return page;
  };
  // Estado común: 4 escuchas, 2 carpetas, géneros con subgéneros
  const extra = () => {
    const D = window.__DB;
    D.listening_items.push(
      { id: 'i3', title: 'Judas Priest Essentials', url: 'https://open.spotify.com/playlist/y', kind: 'playlist', brief: null, created_at: '2026-01-03', artist: 'Judas Priest', folder_id: 'fo1' },
      { id: 'i4', title: 'Catchy Ultimate', url: 'https://open.spotify.com/playlist/z', kind: 'playlist', brief: null, created_at: '2026-01-04', artist: '', folder_id: 'fo2' });
    const i1 = D.listening_items.find(i => i.id === 'i1'); i1.folder_id = 'fo1'; i1.artist = 'Miles Davis';
    D.listening_folders.push({ id: 'fo1', name: 'Essentials', position: 0 }, { id: 'fo2', name: 'Yuri Nichos', position: 1 });
    D.listening_genres.push({ id: 'g1', name: 'Metal', parent_id: null, position: 1 }, { id: 'g11', name: 'Heavy metal', parent_id: 'g1', position: 1 },
      { id: 'g2', name: 'Jazz', parent_id: null, position: 2 }, { id: 'g3', name: 'Pop', parent_id: null, position: 3 });
    D.listening_item_genres.push({ item_id: 'i3', genre_id: 'g11' }, { item_id: 'i1', genre_id: 'g2' }, { item_id: 'i4', genre_id: 'g3' }, { item_id: 'i4', genre_id: 'g1' });
  };
  const start = async (me, width) => {
    const p = await open(me, width);
    await p.goto(require('url').pathToFileURL(path.join(__dirname, 'test.html')).href);
    await p.waitForTimeout(300);
    await p.evaluate(extra);
    await p.evaluate(async () => { await loadData(); S.section = 'listening'; render(); });
    await p.waitForTimeout(150);
    return p;
  };

  /* ---------- Profesor ---------- */
  const t = await start('t1');
  const rows = () => t.$$eval('#catList .track', els => els.map(e => e.querySelector('.tmain b').textContent));
  const groups = () => t.$$eval('#catList details.fold summary .fold-name', els => els.map(e => e.textContent.trim()));
  ok(JSON.stringify(await groups()) === JSON.stringify(['Essentials', 'Yuri Nichos', 'Sin carpeta']), 'El catálogo sale agrupado por carpetas, en su orden, y "Sin carpeta" al final');
  ok((await rows()).length === 4, 'Salen las 4 escuchas');
  ok((await t.textContent('#catList')).includes('Miles Davis') && (await t.textContent('#catList')).includes('Heavy metal'), 'Cada fila enseña el artista y sus géneros');

  await t.fill('#catQ', 'judas'); await t.waitForTimeout(80);
  ok(JSON.stringify(await rows()) === '["Judas Priest Essentials"]', 'El buscador filtra por título');
  ok(await t.evaluate(() => document.activeElement && document.activeElement.id === 'catQ'), 'Al escribir no se pierde el cursor del buscador');
  await t.fill('#catQ', 'miles'); await t.waitForTimeout(80);
  ok(JSON.stringify(await rows()) === '["Kind of Blue"]', 'Busca también por artista');
  await t.fill('#catQ', 'nichos'); await t.waitForTimeout(80);
  ok(JSON.stringify(await rows()) === '["Catchy Ultimate"]', 'Busca también por carpeta');
  await t.fill('#catQ', ''); await t.waitForTimeout(80);

  await t.selectOption('[data-cat=genre]', 'g1'); await t.waitForTimeout(80);
  ok(JSON.stringify((await rows()).sort()) === JSON.stringify(['Catchy Ultimate', 'Judas Priest Essentials']), 'Filtrar por "Metal" incluye a la que solo tiene el subgénero "Heavy metal"');
  await t.selectOption('[data-cat=genre]', 'g11'); await t.waitForTimeout(80);
  ok(JSON.stringify(await rows()) === '["Judas Priest Essentials"]', 'Filtrar por subgénero');
  await t.selectOption('[data-cat=genre]', ''); await t.selectOption('[data-cat=folder]', '__none'); await t.waitForTimeout(80);
  ok(JSON.stringify(await rows()) === '["Cliffs of Dover"]', 'Filtro "Sin carpeta"');
  await t.click('[data-action=cat-clear]'); await t.waitForTimeout(80);
  ok((await rows()).length === 4 && await t.inputValue('[data-cat=folder]') === '', '"Quitar filtros" lo deja todo como al principio');

  // Por alumno
  await t.selectOption('[data-cat=status]', 'unassigned'); await t.waitForTimeout(80);
  ok(JSON.stringify((await rows()).sort()) === JSON.stringify(['Catchy Ultimate', 'Judas Priest Essentials']), 'Sin alumno: "Sin asignar a nadie"');
  // Selector de alumno con fotos
  await t.click('[data-spk=cat] .spk-btn');
  ok(await t.locator('[data-spk=cat] .spk-list').isVisible(), 'El selector de alumno se abre');
  ok(await t.locator('[data-spk=cat] .spk-opt[data-v=s1] .av').count() === 1 && await t.locator('[data-spk=cat] .spk-opt[data-v=s2] .av').count() === 1, 'Cada alumno sale con su foto delante del nombre');
  ok(await t.evaluate(() => !document.querySelector('[data-spk=cat] .spk-opt[data-v=s2] img[src^="javascript"]')), 'La foto maliciosa no se pinta');
  await t.keyboard.press('Escape'); await t.waitForTimeout(50);
  ok(!(await t.locator('[data-spk=cat] .spk-list').isVisible()), 'Esc cierra el selector');
  await t.click('[data-spk=cat] .spk-btn'); await t.click('body', { position: { x: 5, y: 5 } }); await t.waitForTimeout(50);
  ok(!(await t.locator('[data-spk=cat] .spk-list').isVisible()), 'Pulsar fuera cierra el selector');
  await t.click('[data-spk=cat] .spk-btn'); await t.click('[data-spk=cat] .spk-opt[data-v=s2]'); await t.waitForTimeout(80);
  ok(await t.locator('[data-spk=cat] .spk-btn .av').count() === 1 && (await t.textContent('[data-spk=cat] .spk-btn')).includes('Luis'), 'El botón muestra la foto y el nombre del elegido');
  ok(await t.inputValue('[data-cat=status]') === 'pend', 'Al elegir alumno, se abren directamente sus pendientes');
  ok(JSON.stringify(await rows()) === '["Cliffs of Dover"]', 'Luis: pendientes nada más elegirlo');
  await t.selectOption('[data-cat=status]', ''); await t.waitForTimeout(80);
  ok(JSON.stringify((await rows()).sort()) === JSON.stringify(['Cliffs of Dover', 'Kind of Blue']), 'Luis: todas las suyas');
  await t.selectOption('[data-cat=status]', 'done'); await t.waitForTimeout(80);
  ok(JSON.stringify(await rows()) === '["Kind of Blue"]', 'Luis: escuchadas');
  ok(await t.locator('[data-catpend]').count() === 0, 'Con "Escuchadas" no sale el tiempo pendiente');
  await t.selectOption('[data-cat=status]', 'pend'); await t.waitForTimeout(80);
  ok(JSON.stringify(await rows()) === '["Cliffs of Dover"]', 'Luis: pendientes');
  { const tx = (await t.textContent('#catList [data-catpend]') || '').replace(/\s+/g, ' ');
    ok(tx.includes('7 min') && tx.includes('1 escucha de'), 'Arriba sale la suma de minutos pendientes de Luis: ' + tx); }
  ok(await t.evaluate(() => document.querySelector('#catList').firstElementChild.matches('[data-catpend]')), 'El total va arriba del todo de la lista');
  { const r = await t.evaluate(() => { const a = S.assigns.find(x => x.item_id === 'i2' && x.student_id === 's2'), k = { ...a };
      Object.assign(a, { listened: true, redo_at: '2026-11-30' }); const h = catPendSum(S.items.filter(i => i.id === 'i2'), catState());
      Object.assign(a, k); return h; });
    ok(r === '', 'Las devueltas "Para revisar" no cuentan en el tiempo pendiente del profesor'); }
  await t.selectOption('[data-cat=status]', 'none'); await t.waitForTimeout(80);
  ok(JSON.stringify((await rows()).sort()) === JSON.stringify(['Catchy Ultimate', 'Judas Priest Essentials']), 'Luis: las que aún no tiene');
  await t.screenshot({ path: path.join(__dirname, 'shots', 'biblioteca-alumno-filtro.png') });
  await t.click('#catList .track:has-text("Catchy Ultimate") .tans [data-action=cat-assign]'); await t.waitForTimeout(250);
  ok(await t.evaluate(() => __DB.listening_assignments.some(a => a.item_id === 'i4' && a.student_id === 's2')), '"+ Asignar" se la asigna a Luis sin abrir la escucha');
  ok(JSON.stringify(await rows()) === '["Judas Priest Essentials"]', 'Y desaparece de "Aún no la tiene"');
  ok(await t.evaluate(() => __DB.notifications.some(n => n.user_id === 's2' && n.kind === 'assignment' && n.target_id === 'i4')), 'Luis recibe el aviso de la escucha');
  await t.click('[data-action=cat-clear]'); await t.waitForTimeout(80);

  // Plegar una carpeta se recuerda
  await t.click('#catList details.fold[data-fold=fo1] summary'); await t.waitForTimeout(80);
  await t.evaluate(() => render()); await t.waitForTimeout(80);
  ok(!(await t.$eval('details.fold[data-fold=fo1]', d => d.open)), 'Una carpeta plegada sigue plegada al repintar');
  await t.click('#catList details.fold[data-fold=fo1] summary'); await t.waitForTimeout(80);

  // Orden del catálogo (2026-12-01): por duración DENTRO de cada carpeta y, con alumno, por sus últimas entregadas (sin carpetas)
  { const nFolds = await t.locator('#catList details.fold').count();
    ok(!(await t.$$eval('[data-cat-sort] option', o => o.map(x => x.value))).includes('recent'), 'Sin alumno elegido no sale "Últimas entregadas"');
    await t.selectOption('[data-cat-sort]', 'short'); await t.waitForTimeout(80);
    ok(await t.locator('#catList details.fold').count() === nFolds && await t.evaluate(() => foldDurOk('#catList', 1)), '"Más cortas primero": mismas carpetas, de menor a mayor dentro de cada una, las sin duración al final');
    await t.selectOption('[data-cat-sort]', 'long'); await t.waitForTimeout(80);
    ok(await t.locator('#catList details.fold').count() === nFolds && await t.evaluate(() => foldDurOk('#catList', -1)), '"Más largas primero" al revés, también dentro de cada carpeta');
    let r;
    ok(await t.evaluate(() => localStorage.getItem('ya-catsort')) === 'long', 'Se recuerda en el dispositivo');
    await t.click('[data-spk=cat] .spk-btn'); await t.click('[data-spk=cat] .spk-opt[data-v=s1]'); await t.waitForTimeout(80);
    await t.selectOption('[data-cat=status]', ''); await t.waitForTimeout(80);
    const exp = await t.evaluate(() => { const other = S.items.find(i => !S.assigns.some(a => a.item_id === i.id && a.student_id === 's1'));
      S.assigns.push({ id: 'zz1', item_id: other.id, student_id: 's1', item: other, listened: false, answers: {}, assigned_at: '2026-11-01' });
      const as = S.assigns.filter(a => a.student_id === 's1');
      as.forEach((a, i) => { a.listened = i < 2; a.listened_at = i === 0 ? '2026-11-05T10:00:00Z' : i === 1 ? '2026-11-29T10:00:00Z' : null; });
      return as.slice(0, 2).map(a => S.items.find(i => i.id === a.item_id).title).reverse(); });
    await t.selectOption('[data-cat-sort]', 'recent'); await t.waitForTimeout(80);
    r = await rows();
    ok(exp.length === 2 && r[0] === exp[0] && r[1] === exp[1], 'Con alumno elegido: sus últimas entregadas primero');
    ok((await t.textContent('#catList .track-head')).includes('Entregada') && (await t.textContent('#catList .track:first-of-type .tdue')).includes('29/11/2026'), 'Columna "Entregada" con la fecha');
    await t.screenshot({ path: path.join(__dirname, 'shots', 'biblioteca-catalogo-orden.png'), fullPage: true });
    await t.evaluate(() => { S.assigns = S.assigns.filter(a => a.id !== 'zz1'); });
    await t.click('[data-action=cat-clear]'); await t.waitForTimeout(80);
    ok(await t.locator('#catList details.fold').count() > 0, 'Sin alumno, "Últimas entregadas" vuelve al orden de siempre');
    await t.selectOption('[data-cat-sort]', 'folders'); await t.waitForTimeout(80); }

  // Carpetas: crear, renombrar, ordenar y borrar
  await t.click('[data-action=folders-edit]'); await t.waitForTimeout(120);
  await t.fill('#folderForm [name=name]', "Yuri's Tops"); await t.press('#folderForm [name=name]', 'Enter'); await t.waitForTimeout(150);
  ok(await t.evaluate(() => __DB.listening_folders.some(f => f.name === "Yuri's Tops" && f.position === 2)), 'Crear carpeta (va al final)');
  await t.fill('#folderForm [name=name]', 'essentials'); await t.press('#folderForm [name=name]', 'Enter'); await t.waitForTimeout(150);
  ok(await t.evaluate(() => __DB.listening_folders.length) === 3, 'No deja dos carpetas con el mismo nombre');
  const ren = t.locator('[data-lib-rename=folder][data-id=fo2]');
  await ren.fill('Nichos'); await ren.press('Tab'); await t.waitForTimeout(150);
  ok(await t.evaluate(() => __DB.listening_folders.find(f => f.id === 'fo2').name) === 'Nichos', 'Renombrar al salir del campo');
  await t.click('[data-action=folder-move][data-id=fo2][data-d="-1"]'); await t.waitForTimeout(150);
  ok(await t.evaluate(() => __DB.listening_folders.slice().sort((a, b) => a.position - b.position).map(f => f.id).join()) .then(x => x.startsWith('fo2,fo1')), 'Subir una carpeta cambia el orden');
  await t.click('[data-action=folder-del][data-id=fo1]'); await t.waitForTimeout(150);
  ok(await t.evaluate(() => !__DB.listening_folders.some(f => f.id === 'fo1') && __DB.listening_items.filter(i => ['i1', 'i3'].includes(i.id)).every(i => i.folder_id === null)), 'Borrar carpeta: sus escuchas pasan a "Sin carpeta" y no se borra ninguna');
  ok(await t.evaluate(() => __DB.listening_items.length) === 4, 'Siguen las 4 escuchas');
  await t.click('#modalRoot [data-action=close]'); await t.waitForTimeout(120);
  ok(JSON.stringify(await groups()) === JSON.stringify(['Nichos', 'Sin carpeta']), 'Al cerrar, el catálogo se repinta con las carpetas nuevas');

  // Géneros: crear subgénero, no más de dos niveles, borrar
  await t.click('[data-action=genres-edit]'); await t.waitForTimeout(120);
  await t.fill('#genreForm [name=name]', 'Power metal'); await t.selectOption('#genreForm [name=parent]', 'g1'); await t.press('#genreForm [name=name]', 'Enter'); await t.waitForTimeout(150);
  const pm = await t.evaluate(() => __DB.listening_genres.find(g => g.name === 'Power metal'));
  ok(pm && pm.parent_id === 'g1', 'Crear subgénero dentro de Metal');
  ok(await t.inputValue('#genreForm [name=parent]') === 'g1', 'Se queda elegido "Dentro de Metal" para añadir otro seguido');
  ok(await t.evaluate(id => { try { return !__DB.listening_genres.some(g => g.parent_id === id); } catch { return false; } }, pm.id), 'Los subgéneros no tienen hijos');
  const deep = await t.evaluate(async id => (await sb.from('listening_genres').insert({ name: 'Nivel 3', parent_id: id, position: 0 })).error, pm.id);
  ok(!!deep, 'La base de datos no deja un tercer nivel');
  await t.click('[data-action=genre-del][data-id=g1]'); await t.waitForTimeout(150);
  ok(await t.evaluate(() => !__DB.listening_genres.some(g => g.id === 'g1' || g.parent_id === 'g1') && !__DB.listening_item_genres.some(x => ['g1', 'g11'].includes(x.genre_id))), 'Borrar un género borra sus subgéneros y lo quita de las escuchas');
  await t.click('#modalRoot [data-action=close]'); await t.waitForTimeout(120);

  // Formulario: carpeta, artista y géneros
  await t.click('#catList .track:has-text("Cliffs of Dover")'); await t.waitForTimeout(150);
  await t.click('[data-action=edit-item]'); await t.waitForTimeout(150);
  ok(await t.locator('#itemForm [name=folder]').count() === 1 && await t.locator('#itemForm input[name=genre]').count() === 2, 'El formulario tiene carpeta y las casillas de géneros');
  await t.fill('#itemForm [name=artist]', 'Eric Johnson');
  await t.selectOption('#itemForm [name=folder]', 'fo2');
  await t.check('#itemForm input[name=genre][value=g2]');
  await t.screenshot({ path: path.join(__dirname, 'shots', 'biblioteca-form.png') });
  await t.click('#itemForm button[type=submit]'); await t.waitForTimeout(300);
  const i2 = await t.evaluate(() => __DB.listening_items.find(i => i.id === 'i2'));
  ok(i2.artist === 'Eric Johnson' && i2.folder_id === 'fo2', 'Se guardan el artista y la carpeta');
  ok(await t.evaluate(() => __DB.listening_item_genres.some(x => x.item_id === 'i2' && x.genre_id === 'g2')), 'Se guarda el género');
  await t.click('#catList .track:has-text("Cliffs of Dover")'); await t.waitForTimeout(150);
  ok((await t.textContent('#modalRoot .imeta')).includes('Eric Johnson') && (await t.textContent('#modalRoot .imeta')).includes('Nichos'), 'La ficha de la escucha enseña artista, carpeta y géneros');
  await t.click('[data-action=edit-item]'); await t.waitForTimeout(150);
  await t.uncheck('#itemForm input[name=genre][value=g2]');
  await t.click('#itemForm button[type=submit]'); await t.waitForTimeout(300);
  ok(await t.evaluate(() => !__DB.listening_item_genres.some(x => x.item_id === 'i2')), 'Desmarcar un género lo quita');

  // Artista automático al crear (YouTube: canal de oEmbed sin "VEVO"/"Official")
  await t.evaluate(() => { window.__META_STUB = u => ({ title: 'Black Betty', thumb: null, artist: ytArtist('Ram Jam VEVO') }); window.__DUR_STUB = () => ({ duration_sec: 240, track_count: null, partial: false, artist: null }); });
  await t.click('[data-action=new-item]'); await t.waitForTimeout(150);
  await t.fill('#itemForm [name=url]', 'https://www.youtube.com/watch?v=I_2D8Eo15wE'); await t.waitForTimeout(100);
  await t.click('#itemForm button[type=submit]'); await t.waitForTimeout(400);
  const bb = await t.evaluate(() => __DB.listening_items.find(i => i.title === 'Black Betty'));
  ok(bb && bb.artist === 'Ram Jam', 'Al crear, el artista sale solo del canal de YouTube (sin "VEVO")');
  ok(await t.evaluate(() => ytArtist('TEARS OF TRAGEDY Official') === 'TEARS OF TRAGEDY' && ytArtist('Muse - Topic') === 'Muse'), 'Limpia "Official" y " - Topic"');
  await t.screenshot({ path: path.join(__dirname, 'shots', 'biblioteca-catalogo.png'), fullPage: true });

  /* ---------- Alumno ---------- */
  const s = await start('s2');
  const srows = () => s.$$eval('#slList .track', els => els.map(e => e.querySelector('.tmain b').textContent));
  await s.click('[data-action=filter][data-f=all]'); await s.waitForTimeout(100);
  ok(await s.evaluate(() => S.folders.map(f => f.id).join()) === 'fo1', 'El alumno solo recibe las carpetas de sus escuchas');
  ok(await s.evaluate(() => S.itemGenres.every(x => ['i1', 'i2'].includes(x.item_id))), 'Y solo los géneros de sus escuchas');
  ok((await s.textContent('#slList')).includes('Essentials') && (await s.textContent('#slList')).includes('Jazz'), 'En su lista ve la carpeta y los géneros');
  ok(await s.locator('#slQ').count() === 1, 'El buscador sale siempre');
  // "Solo te quedan X min": solo con menos de 1 h pendiente y con todas las duraciones conocidas
  { const lit = await s.evaluate(() => {
      const keep = S.assigns, it = (sec, extra = {}) => ({ id: 'x' + Math.random(), item_id: 'iz', listened: false, answers: {}, item: { id: 'iz', title: 'Z', kind: 'song', duration_sec: sec }, ...extra });
      const run = list => { S.assigns = list; const h = slLittleLeft(); return h; };
      const r = {
        short: run([it(600), it(900)]),
        long: run([it(2400), it(1500)]),
        noDur: run([it(600), it(null)]),
        redo: run([it(600), it(4000, { listened: true, redo_at: '2026-11-30' })]),
        none: run([it(600, { listened: true, answers: { highlights: 'a', likes: 'a', dislikes: 'a', learned: 'a', would_use: 'a', would_never_use: 'a' } })])
      };
      S.assigns = keep; return r; });
    ok(lit.short.includes('25 min') && lit.short.includes('Escuchar ahora'), 'Con 25 min pendientes sale "Solo te quedan 25 min" y el botón');
    ok(lit.long === '', 'Con 1 h o más no sale nada');
    ok(lit.noDur === '', 'Si alguna pendiente no tiene duración, no sale');
    ok(lit.redo.includes('10 min'), 'Las devueltas para revisar no suman (ya están escuchadas)');
    ok(lit.none === '', 'Sin nada pendiente no sale'); }
  { const fy = await s.evaluate(() => {
      const keep = S.assigns, it = sec => ({ id: 'y' + sec, item_id: 'iz', listened: false, answers: {}, item: { id: 'iz', title: 'Zeta', kind: 'song', duration_sec: sec } });
      S.assigns = [it(600), it(900)]; const d = document.createElement('div'); d.innerHTML = forYou();
      const first = d.querySelector('.fy-chip'), little = first && first.matches('[data-fylittle]') ? first.textContent : '';
      S.assigns = [it(2400), it(1500)]; d.innerHTML = forYou();
      const big = { little: !!d.querySelector('[data-fylittle]'), normal: d.textContent.includes('Zeta') };
      S.assigns = keep; return { little, big }; });
    ok(fy.little.includes('Solo 25 min de escucha') && fy.little.includes('Escúchala ahora'), 'Para ti: con poco pendiente, la cápsula destacada va la primera');
    ok(!fy.big.little && fy.big.normal, 'Para ti: con 1 h o más, la cápsula de siempre (título de la escucha)'); }
  // Le asignan 2 más
  await s.evaluate(async () => {
    __DB.listening_assignments.push({ id: 'a8', item_id: 'i3', student_id: 's2', note: null, due_date: null, assigned_at: '2026-11-03', listened: false, listened_at: null, answers: {}, updated_at: '2026-11-03T10:00:00Z' },
      { id: 'a9', item_id: 'i4', student_id: 's2', note: null, due_date: null, assigned_at: '2026-11-03', listened: false, listened_at: null, answers: {}, updated_at: '2026-11-03T10:00:00Z' });
    await loadData(); render();
  });
  await s.waitForTimeout(150);
  ok(await s.locator('[data-sl=folder]').count() === 1 && await s.locator('[data-sl=genre]').count() === 1 && await s.locator('[data-sl=kind]').count() === 1, 'Filtros de carpeta, género y tipo');
  const sgroups = () => s.$$eval('#slList details.fold summary .fold-name', els => els.map(e => e.textContent.trim()));
  ok(JSON.stringify(await sgroups()) === JSON.stringify(['Essentials', 'Yuri Nichos', 'Sin carpeta']), 'Su lista sale agrupada por carpetas, como la del profesor');
  ok(await s.locator('#slList .fchip').count() === 0, 'Sin etiqueta de carpeta repetida en cada fila (ya va agrupado)');
  await s.click('[data-action=filter][data-f=pend]'); await s.waitForTimeout(100);
  ok(JSON.stringify(await sgroups()) === JSON.stringify(['Essentials', 'Yuri Nichos', 'Sin carpeta']) && !(await srows()).includes('Kind of Blue'), 'Las pestañas siguen funcionando dentro de las carpetas');
  await s.click('[data-action=filter][data-f=all]'); await s.waitForTimeout(100);
  await s.click('#slList details.fold[data-fold=fo1] summary'); await s.waitForTimeout(80);
  await s.evaluate(() => render()); await s.waitForTimeout(80);
  ok(!(await s.$eval('#slList details.fold[data-fold=fo1]', d => d.open)), 'Una carpeta plegada sigue plegada');
  await s.fill('#slQ', 'judas'); await s.waitForTimeout(80);
  ok(JSON.stringify(await srows()) === '["Judas Priest Essentials"]', 'El buscador del alumno funciona (y abre las carpetas plegadas)');
  ok(await s.evaluate(() => document.activeElement && document.activeElement.id === 'slQ') && await s.locator('[data-action=sl-clear]').count() === 1, 'No pierde el cursor y sale "Quitar filtros"');
  await s.fill('#slQ', ''); await s.selectOption('[data-sl=genre]', 'g1'); await s.waitForTimeout(80);
  ok(JSON.stringify((await srows()).sort()) === JSON.stringify(['Catchy Ultimate', 'Judas Priest Essentials']), 'Filtro por género (con subgéneros) en la lista del alumno');
  await s.selectOption('[data-sl=kind]', 'song'); await s.waitForTimeout(80);
  ok(await s.locator('#slList .empty').count() === 1, 'Filtro por tipo (ninguna canción de Metal)');
  await s.click('[data-action=sl-clear]'); await s.waitForTimeout(80);
  ok((await srows()).length === 4 && await s.locator('[data-action=sl-clear]').count() === 0, '"Quitar filtros" lo deja todo como al principio');
  await s.click('#slList details.fold[data-fold=fo1] summary'); await s.waitForTimeout(80);
  await s.screenshot({ path: path.join(__dirname, 'shots', 'biblioteca-alumno.png'), fullPage: true });
  // Orden "Últimas entregadas primero" (2026-12-01): sin carpetas, por fecha de envío, lo no entregado al final
  await s.evaluate(() => { const set = (id, at) => { const a = S.assigns.find(x => x.id === id); a.listened = true; a.listened_at = at; };
    const ids = S.assigns.map(a => a.id); set(ids[0], '2026-11-10T10:00:00Z'); set(ids[1], '2026-11-28T10:00:00Z');
    S.assigns.slice(2).forEach(a => { a.listened = false; a.listened_at = null; }); render(); });
  await s.waitForTimeout(80);
  ok(await s.locator('[data-sl-sort]').count() === 1, 'En Todos sale el selector de orden');
  await s.selectOption('[data-sl-sort]', 'recent'); await s.waitForTimeout(80);
  { const exp = await s.evaluate(() => { const ids = S.assigns.map(a => a.item.title); return [ids[1], ids[0]]; });
    const r = await srows();
    ok(r[0] === exp[0] && r[1] === exp[1] && r.length === 4, 'La última entregada sale la primera; las no entregadas, al final');
    ok(await s.locator('#slList details.fold').count() === 0 && (await s.textContent('#slList .track-head')).includes('Entregada'), 'Sin carpetas y con la columna "Entregada"');
    ok((await s.textContent('#slList .track:first-of-type .tdue')).includes('28/11/2026'), 'Enseña la fecha de entrega'); }
  ok(await s.evaluate(() => localStorage.getItem('ya-slsort')) === 'recent', 'Se recuerda en el dispositivo');
  await s.click('[data-action=filter][data-f=pend]'); await s.waitForTimeout(80);
  ok(await s.locator('#slList details.fold').count() > 0 && !(await s.$$eval('[data-sl-sort] option', o => o.map(x => x.value))).includes('recent'), 'En Pendientes tiene su propio orden (por carpetas) y sin "Últimas entregadas"');
  // Por duración (2026-12-01, Yuri): las más cortas primero; sin duración, al final
  { await s.evaluate(() => { const p = S.assigns.filter(a => !lDone(a)); p[0].item.duration_sec = 3000; p[1].item.duration_sec = 200; p[1].item.folder_id = p[0].item.folder_id; render(); });
    const nF = await s.locator('#slList details.fold').count();
    await s.selectOption('[data-sl-sort]', 'short'); await s.waitForTimeout(80);
    ok(await s.locator('#slList details.fold').count() === nF && await s.evaluate(() => foldDurOk('#slList', 1)), 'Pendientes: "Más cortas primero" ordena dentro de cada carpeta');
    await s.selectOption('[data-sl-sort]', 'long'); await s.waitForTimeout(80);
    ok(await s.evaluate(() => foldDurOk('#slList', -1)), '"Más largas primero" al revés');
    ok(await s.evaluate(() => localStorage.getItem('ya-slsortp')) === 'long' && await s.evaluate(() => localStorage.getItem('ya-slsort')) === 'recent', 'Pendientes recuerda su orden aparte'); }
  await s.selectOption('[data-sl-sort]', 'folders'); await s.waitForTimeout(80);
  await s.click('[data-action=filter][data-f=done]'); await s.waitForTimeout(80);
  ok((await srows()).length === 2 && await s.locator('#slList details.fold').count() === 0, 'En Escuchados también se aplica');
  await s.screenshot({ path: path.join(__dirname, 'shots', 'biblioteca-alumno-recientes.png'), fullPage: true });
  await s.selectOption('[data-sl-sort]', 'folders'); await s.waitForTimeout(80);
  ok(await s.locator('#slList details.fold').count() > 0, 'Volver al orden de siempre las agrupa otra vez');
  await s.click('[data-action=filter][data-f=all]'); await s.waitForTimeout(80);
  const sm = await start('s2', 390);
  await sm.click('[data-action=filter][data-f=all]'); await sm.waitForTimeout(100);
  ok(await sm.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Alumno en el móvil: sin scroll horizontal');
  await sm.screenshot({ path: path.join(__dirname, 'shots', 'biblioteca-alumno-movil.png'), fullPage: true });
  // No puede tocar carpetas ni géneros
  const w = await s.evaluate(async () => [(await sb.from('listening_folders').insert({ name: 'Hack', position: 9 })).error, (await sb.from('listening_item_genres').insert({ item_id: 'i1', genre_id: 'g3' })).error]);
  ok(w.every(Boolean), 'El alumno no puede crear carpetas ni etiquetar escuchas');

  // Móvil
  const m = await start('t1', 390);
  await m.click('[data-spk=cat] .spk-btn'); await m.click('[data-spk=cat] .spk-opt[data-v=s1]'); await m.waitForTimeout(100);
  ok(await m.locator('#catList .tstat-m:visible').count() > 0, 'En el móvil, con alumno elegido, el estado se ve en cada fila');
  ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'En el móvil no hay scroll horizontal');
  await m.screenshot({ path: path.join(__dirname, 'shots', 'biblioteca-movil.png'), fullPage: true });

  ok(errors.length === 0, 'Sin errores en consola' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(fails ? `\n${fails} FALLOS` : '\nTodo OK');
  process.exit(fails ? 1 : 0);
})();
