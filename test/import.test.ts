import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lies, neueDb, neueDbMitErsatz, umfang } from '../src/import/importieren.ts';
import { vergleiche } from '../src/import/vergleich.ts';
import { dateien } from '../src/bericht.ts';

const db = neueDb();
const eins = (sql: string) => Object.values(db.eine<Record<string, unknown>>(sql)!)[0];

test('Doppeltes Fahrzeug und doppelte Werkstatt sind zusammengeführt', () => {
  assert.equal(eins('SELECT count(*) FROM fahrzeug'), 9);
  assert.equal(eins("SELECT zusammengefuehrt_aus FROM fahrzeug WHERE id = 'FZ01'"), 'FZ09');
  assert.equal(eins("SELECT count(*) FROM werkstatt WHERE id = 'W08'"), 0);
  assert.equal(eins("SELECT count(*) FROM werkstatt_email WHERE werkstatt_id = 'W02'"), 2);
});

test('Der Vertrag gewinnt gegen die Fahrzeugliste (MD-TEST6F ist Leasing A)', () => {
  assert.equal(eins("SELECT l.name FROM fahrzeug f JOIN vertrag v ON v.id = f.vertrag_id JOIN leasinggeber l ON l.id = v.leasinggeber_id WHERE f.kennzeichen = 'MD-TEST6F'"), 'Leasing A');
});

test('Leistungsumfang: Widerspruch und Lücke bleiben unklar', () => {
  assert.equal(umfang('P', 'ja', null, 'nein').enthalten, 'unklar');
  assert.equal(umfang(null, null, null, null).enthalten, 'unklar');
  assert.equal(umfang('P', 'unklar', 'AGB', 'ja').enthalten, 'ja');
  assert.equal(umfang('P', 'ja', null, null).enthalten, 'ja');
});

test('Kaputte Quelldateien brechen den Import mit klarer Meldung ab', () => {
  assert.throws(() => neueDbMitErsatz('freigaben_leasing_b.csv', lies('freigaben_leasing_b.csv') + 'X,1,2\n'), /Spalten/);
  assert.throws(() => neueDbMitErsatz('freigaben_leasing_c_mail.txt', 'Neue Mail, anderer Text'), /hat sich geändert/);
  assert.equal(neueDb().alle('SELECT * FROM freigabe').length, db.alle('SELECT * FROM freigabe').length, 'Ersatz wirkt nicht nach');
});

test('Vergleich einer neuen Freigabeliste zeigt Änderungen und betroffene Anfragen', () => {
  const alt = lies('freigaben_leasing_b.csv');
  assert.deepEqual(vergleiche('Leasing B', alt), { neu: [], entfallen: [], geaendert: [], unbekannteWerkstatt: [], anfragen: [] });
  const neu = alt.split('\n').filter(z => !/Beispielmayr.*,SRV,/.test(z)).join('\n').trimEnd() + '\nB-9999,Unbekannt GmbH,1100,Vienna,SRV,2026-01-01,2027-12-31\n';
  const r = vergleiche('Leasing B', neu);
  assert.equal(r.entfallen.length, 1);
  assert.equal(r.unbekannteWerkstatt.length, 1);
  assert.deepEqual(r.anfragen, ['R2: Kfz-Technik Beispielmayr -> keine']);
});

test('Abgabedateien sind aktuell (sonst: npm run bericht)', () => {
  for (const [pfad, inhalt] of dateien()) assert.equal(readFileSync(new URL(`../${pfad}`, import.meta.url), 'utf8'), inhalt, pfad);
});
