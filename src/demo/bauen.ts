// Baut die Browser-Demo nach docs/, von dort veröffentlicht sie GitHub Pages.
//   npm run demo
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const wurzel = new URL('../../', import.meta.url);
const pfad = (p: string) => fileURLToPath(new URL(p, wurzel));
const lies = (p: string) => readFileSync(pfad(p), 'utf8');

const quellen = ['konfig/auslegung.json', ...['daten/', 'daten/antworten/'].flatMap(o => readdirSync(pfad(o)).filter(d => /\.(csv|json|txt)$/.test(d)).map(d => o + d))].sort();
const dateien = { ...Object.fromEntries(quellen.map(p => [p, lies(p)])), 'schema.sql': lies('src/db/schema.sql') };

const ERSATZ: Record<string, string> = { 'node:sqlite': 'src/demo/sqlite.ts', 'node:fs': 'src/demo/dateien.ts', './api.js': 'src/demo/api.ts' };
const baue = async (version: string) => (await build({
  entryPoints: [pfad('public/app.js')], bundle: true, format: 'esm', target: 'es2022', minify: true, write: false, logLevel: 'warning', charset: 'utf8',
  external: ['fs', 'path', 'crypto'],
  define: { __DATEIEN__: JSON.stringify(dateien), __VERSION__: JSON.stringify(version) },
  plugins: [{ name: 'browser', setup(b) { b.onResolve({ filter: /^(node:sqlite|node:fs|\.\/api\.js)$/ }, a => ({ path: pfad(ERSATZ[a.path]!) })); } }],
})).outputFiles[0]!.text;

export async function demoDateien(): Promise<Map<string, string | Buffer>> {
  // Die Version hängt am Inhalt: Nach einer Änderung lädt der Browser keinen alten Stand.
  const version = createHash('sha256').update(await baue('')).update(lies('public/style.css')).digest('hex').slice(0, 10);
  return new Map<string, string | Buffer>([
    ['docs/app.js', await baue(version)],
    ['docs/index.html', lies('public/index.html')
      .replace('app.js"', `app.js?v=${version}"`).replace('style.css"', `style.css?v=${version}"`)
      .replace('<main', '<p class="demo">Demo mit erfundenen Daten. Alles läuft nur in Ihrem Browser, nichts wird versendet. <a href="https://github.com/denismusolin/Flottenfuchsprobecase">Code und Dokumentation</a></p>\n  <main')],
    ['docs/style.css', lies('public/style.css')],
    ['docs/sql-wasm-browser.wasm', readFileSync(fileURLToPath(import.meta.resolve('sql.js/dist/sql-wasm-browser.wasm')))],
    ['docs/.nojekyll', ''],
  ]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [p, inhalt] of await demoDateien()) { writeFileSync(pfad(p), inhalt); console.log(p); }
}
