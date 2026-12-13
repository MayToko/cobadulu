#!/usr/bin/env node
// Render scene.json frame-by-frame in headless Chromium (Three.js) and encode with ffmpeg.
// usage: node render.mjs scene.json out_silent.mp4 [--workers 2] [--from 0] [--to <sec>] [--overlay-dir dir]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const [scenePath, outPath] = args;
if (!scenePath || !outPath) { console.error('usage: node render.mjs scene.json out.mp4 [--workers N]'); process.exit(1); }
const scene = JSON.parse(fs.readFileSync(scenePath, 'utf8'));
const workers = +opt('--workers', 2);
const fps = scene.fps;
const t0 = +opt('--from', 0), t1 = +opt('--to', scene.duration);
const overlayDir = opt('--overlay-dir', scene.overlay ? scene.overlay.dir : '');
const total = Math.max(1, Math.round((t1 - t0) * fps));

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  let f;
  if (u === '/' || u === '/scene.html') f = path.join(HERE, 'scene.html');
  else if (u.startsWith('/overlay/') && overlayDir) f = path.join(overlayDir, path.basename(u));
  else if (u.startsWith('/node_modules/')) f = path.join(HERE, u);
  if (!f || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const tmpDir = fs.mkdtempSync(path.join(path.dirname(path.resolve(outPath)), '.chunks-'));
const per = Math.ceil(total / workers);
let done = 0; const started = Date.now();

async function runChunk(w) {
  const a = w * per, b = Math.min(total, a + per);
  if (a >= b) return null;
  const page = await browser.newPage({ viewport: { width: scene.width, height: scene.height } });
  page.on('pageerror', e => console.error('[page]', e.message));
  await page.goto(`http://127.0.0.1:${port}/scene.html`);
  await page.waitForFunction(() => window.ready === true);
  await page.evaluate(s => window.setup(s), scene);
  const out = path.join(tmpDir, `c${String(w).padStart(3, '0')}.mp4`);
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(fps), out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = a; f < b; f++) {
    const t = t0 + f / fps;
    await page.evaluate(tt => window.renderAt(tt), t);
    const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    done++;
    if (done % 30 === 0) {
      const el = (Date.now() - started) / 1000;
      process.stderr.write(`\r${done}/${total} frames  ${(done / el).toFixed(1)} fps  eta ${((total - done) / (done / el)).toFixed(0)}s   `);
    }
  }
  ff.stdin.end();
  await new Promise((res, rej) => ff.on('close', c => c === 0 ? res() : rej(new Error('ffmpeg ' + c))));
  await page.close();
  return out;
}

const chunks = (await Promise.all([...Array(workers).keys()].map(runChunk))).filter(Boolean);
await browser.close(); server.close();
const list = path.join(tmpDir, 'list.txt');
fs.writeFileSync(list, chunks.map(c => `file '${c}'`).join('\n'));
await new Promise((res, rej) => spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', outPath], { stdio: 'inherit' })
  .on('close', c => c === 0 ? res() : rej(new Error('concat failed'))));
fs.rmSync(tmpDir, { recursive: true, force: true });
console.error(`\nrendered ${total} frames -> ${outPath} in ${((Date.now() - started) / 1000).toFixed(0)}s`);
