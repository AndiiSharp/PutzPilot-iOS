// Buendelt src-web nach www (Ziel: iOS 16.4+).
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
rmSync('www', { recursive: true, force: true }); mkdirSync('www');
await build({ entryPoints: ['src-web/app.js'], bundle: true, format: 'esm', target: 'safari16.4', minify: true, outfile: 'www/app.js', logLevel: 'info' });
for (const f of ['index.html', 'style.css']) cpSync('src-web/' + f, 'www/' + f);
