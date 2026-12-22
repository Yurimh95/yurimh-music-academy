// Lanza las pruebas en paralelo: node tests/run-all.js [a la vez = 5] [nombre,nombre] (antes, node tests/build-test.js)
const { spawn } = require('child_process'); const fs = require('fs');
const [n = '5', only] = process.argv.slice(2), dir = __dirname;
let q = fs.readdirSync(dir).filter(f => /^test-.*\.m?js$/.test(f));
if (only) q = q.filter(f => only.split(',').includes(f.replace(/^test-|\.m?js$/g, '')));
const total = q.length; let bad = 0, live = 0; const t0 = Date.now();
function next() {
  if (!q.length) { if (!live) console.log(`FIN: ${total} archivos, ${bad} con fallos, ${Math.round((Date.now() - t0) / 1000)} s`); return; }
  const f = q.shift(); live++; let out = '';
  const p = spawn(process.execPath, [f], { cwd: dir, env: { ...process.env, CHROME_PATH: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' } });
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', c => { live--; if (c) { bad++; console.log(`== ${f} exit=${c}\n` + out.split('\n').filter(l => !l.startsWith('OK')).slice(0, 15).join('\n')); } else if (only) console.log(`${f} bien (${out.split('\n').filter(l => l.startsWith('OK')).length})`); next(); });
}
for (let i = 0; i < +n; i++) next();
