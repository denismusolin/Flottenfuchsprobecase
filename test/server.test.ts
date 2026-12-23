import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { erzeugeServer } from '../src/server.ts';
import { demoDateien } from '../src/demo/bauen.ts';

const server = erzeugeServer(':memory:');
await new Promise<void>(r => { server.listen(0, '127.0.0.1', r); });
after(() => server.close());
const basis = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const post = async (aktion: string, daten: unknown) => {
  const r = await fetch(`${basis}/api/${aktion}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(daten) });
  return { status: r.status, json: await r.json() as { fehler?: string; ergebnis?: unknown; stand?: { anfragen: unknown[]; wartend: number } } };
};

test('Seite und Stand werden ausgeliefert, andere Dateien nicht', async () => {
  assert.equal((await fetch(basis)).status, 200);
  assert.equal(((await (await fetch(`${basis}/api/stand`)).json()) as { anfragen: unknown[] }).anfragen.length, 9);
  assert.equal((await fetch(`${basis}/package.json`)).status, 404);
});

test('Buchen, einspielen, zurücksetzen', async () => {
  const b = await post('buchen', { fahrzeug: 'FZ03', serviceart: 'GLAS', notiz: '' });
  assert.equal(b.json.ergebnis, 'R10');
  assert.equal((await post('alle', {})).json.stand!.wartend, 0);
  const z = await post('zuruecksetzen', {});
  assert.deepEqual([z.json.stand!.anfragen.length, z.json.stand!.wartend], [9, 10]);
});

test('Falsche Eingaben geben eine verständliche Meldung, keinen Absturz', async () => {
  assert.deepEqual((await post('buchen', { fahrzeug: 'gibtsnicht', serviceart: 'SERVICE' })).status, 400);
  assert.equal((await post('buchen', { fahrzeug: 'FZ01', serviceart: 'SERVICE', ausgeloest_von: 'K05' })).status, 400);
  assert.equal((await post('erledigen', { id: 'x' })).status, 400);
  assert.equal((await post('buchen', [])).status, 400);
  assert.equal((await post('toString', {})).status, 404);
  assert.equal((await fetch(`${basis}/api/alle`, { method: 'POST', body: '{}' })).status, 415);
});

test('Browser-Demo in docs/ ist aktuell (sonst: npm run demo)', async () => {
  for (const [pfad, inhalt] of await demoDateien()) assert.ok(readFileSync(new URL(`../${pfad}`, import.meta.url)).equals(Buffer.from(inhalt)), pfad);
});
