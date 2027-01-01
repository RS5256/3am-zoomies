// Bundles everything (engine, fonts, code) into one file that works offline: index.html
import { buildSync } from 'esbuild'; import fs from 'fs';
const js = buildSync({ entryPoints: ['src/game.js'], bundle: true, minify: true, write: false, format: 'iife', target: 'es2021', charset: 'utf8' }).outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const b64 = f => fs.readFileSync(f).toString('base64'), face = (n, w, f) => `@font-face{font-family:${n};font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${b64('node_modules/@fontsource/' + f)}) format("woff2")}`;
const fonts = [face('Shrikhand', 400, 'shrikhand/files/shrikhand-latin-400-normal.woff2'), face('Figtree', 500, 'figtree/files/figtree-latin-500-normal.woff2'), face('Figtree', '700 800', 'figtree/files/figtree-latin-700-normal.woff2')].join('');
fs.writeFileSync('index.html', fs.readFileSync('src/index.html', 'utf8').replace('/*FONTS*/', () => fonts).replace('/*GAME*/', () => js)); console.log('index.html', (fs.statSync('index.html').size / 1024 | 0) + ' KB');
