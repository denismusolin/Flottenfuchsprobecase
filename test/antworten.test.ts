import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frisch, anfrage, offene, entwurf } from './hilfe.ts';
import { alleAntworten, gibFrei, naechsteAntwort, neueMail } from '../src/dienst.ts';
import { ordneManuellZu } from '../src/antworten/verarbeiten.ts';
import type { Auswertung } from '../src/antworten/verarbeiten.ts';
import { leseTermin } from '../src/antworten/lesen.ts';
import { plusWerktage } from '../src/kalender.ts';
import type { Db } from '../src/db/db.ts';

const auswertung = (db: Db, id: number) => JSON.parse(db.eine<{ auswertung: string }>('SELECT auswertung FROM nachricht WHERE id = ?', id)!.auswertung) as Auswertung[];

test('Alle zehn Antworten landen bei der richtigen Anfrage', () => {
  const db = frisch(), ist: string[][] = [];
  for (let id; (id = naechsteAntwort(db)) !== null;) {
    const datei = db.eine<{ datei: string }>('SELECT datei FROM nachricht WHERE id = ?', id)!.datei.slice(0, 2);
    ist.push([datei, ...auswertung(db, id).map(a => `${a.anfrage} ${a.klasse}`)]);
  }
  assert.deepEqual(ist, [
    ['06', 'R7 Abwesenheit'], ['01', 'R1 Bestätigung'], ['02', 'R2 Mehrdeutig'], ['03', 'R3 Unvollständig'], ['08', 'R2 Rückfrage'],
    ['04', 'R4 Rückfrage'], ['10', 'R4 Rückfrage'], ['05', 'R5 Falscher Absender'], ['09', 'R3 Bestätigung', 'R5 Bestätigung'], ['07', 'R1 Verschiebung'],
  ]);
  const t = (id: string) => { const x = anfrage(db, id).termin; return x && [x.datum, x.uhrzeit, x.status]; };
  assert.deepEqual(t('R1'), ['2026-12-17', '08:00', 'bestaetigt']);
  assert.equal(t('R2'), null);
  assert.deepEqual(t('R3'), ['2027-01-07', '08:00', 'bestaetigt']);
  assert.deepEqual(t('R4'), ['2026-12-16', '10:00', 'vorlaeufig']);
  assert.deepEqual(t('R5'), ['2027-01-07', '10:30', 'vorlaeufig']);
  for (const id of ['R6', 'R7', 'R8', 'R9']) assert.equal(t(id), null, id);
});

test('Verschiebung: Erinnerungen gelten nur noch für den neuen Termin', () => {
  const db = frisch();
  alleAntworten(db);
  const e = anfrage(db, 'R1').erinnerungen;
  assert.ok(e.length >= 3);
  for (const x of e) assert.doesNotMatch(x.text, /15\.12\./);
});

test('Erinnerung am letzten Werktag davor überspringt Dreikönig', () => {
  assert.equal(plusWerktage('2027-01-07', -1), '2027-01-05');
  const db = frisch();
  alleAntworten(db);
  assert.ok(anfrage(db, 'R3').erinnerungen.some(e => e.faellig === '2027-01-05'));
});

test('Antwort auf die Rechnungsfrage freigeben bestätigt den Reifentermin', () => {
  const db = frisch();
  alleAntworten(db);
  const n = entwurf(db, 'R4', 'Antwort Werkstatt')!;
  assert.match(n.text, /direkt an Muster Pflege GmbH/);
  assert.match(n.text, /Freigabenummer von Leasing B brauchen Sie daher nicht/);
  gibFrei(db, n.id);
  assert.equal(anfrage(db, 'R4').termin?.status, 'bestaetigt');
});

test('Datumsangaben', () => {
  const t = (s: string, tag = '2026-12-03', v = false) => leseTermin(s, tag, v);
  assert.equal(t('am 7.1. passt').datum, '2027-01-07', 'ohne Jahr: nächster kommender Tag');
  assert.deepEqual(t('Donnerstag um 9').moeglich, ['2026-12-03', '2026-12-10']);
  assert.deepEqual(t('nächste Woche Mittwoch', '2026-12-04').moeglich, ['2026-12-09']);
  assert.match(t('Montag, 15.12.2026, 08:00').widerspruch ?? '', /dienstag/);
  assert.equal(t('vom 15.12. auf 17.12., 08:00', '2026-12-10', true).altesDatum, '2026-12-15');
  assert.deepEqual(t('Frei wäre 14.12. oder 16.12., 08:00').moeglich, ['2026-12-14', '2026-12-16']);
  assert.equal(t('um 9 Uhr am 14.12.2026').uhrzeit, '09:00');
  assert.equal(t('31.02.2027, 08:00').datum, null);
  assert.equal(t('Danke, wir melden uns.').datum, null);
});

test('Fremde Mail: nichts wird eingetragen, ein Mensch ordnet zu, die Prüfungen bleiben', () => {
  const db = frisch();
  const id = neueMail(db, { von: 'jemand@example.org', betreff: 'Termin', text: 'Passt am 14.12.2026 um 9:00 Uhr.' });
  assert.equal(auswertung(db, id)[0]!.klasse, 'Nicht zugeordnet');
  ordneManuellZu(db, id, 'R7');
  assert.equal(anfrage(db, 'R7').termin, null, 'fremder Absender setzt auch nach Zuordnung keinen Termin');
  assert.ok(offene(db, 'R7').includes('absender'));
  assert.throws(() => ordneManuellZu(db, id, 'R1'), /bereits zugeordnet/);
});

test('Falsche Werkstatt mit richtigem Kennzeichen setzt keinen Termin', () => {
  const db = frisch();
  neueMail(db, { von: 'termin@platzhalter.example.com', betreff: 'W-TEST1A', text: 'Termin am 14.12.2026, 08:00 Uhr' });
  assert.equal(anfrage(db, 'R1').termin, null);
});

test('Zwei passende Anfragen ohne Kennzeichen: keine geratene Zuordnung', () => {
  const db = frisch();
  const id = neueMail(db, { von: 'werkstatt@beispielmayr.example.com', betreff: 'Termin', text: 'Termin am 14.12.2026 um 08:00 Uhr passt.' });
  assert.equal(auswertung(db, id)[0]!.anfrage, null, 'R2 und R9 sind bei derselben Werkstatt');
});

test('Unmögliches oder vergangenes Datum bestätigt nichts', () => {
  const db = frisch();
  neueMail(db, { von: 'service@musterhofer.example.com', betreff: 'W-TEST1A', text: 'Termin am 31.02.2027 um 08:00 Uhr' });
  assert.notEqual(anfrage(db, 'R1').termin?.status, 'bestaetigt');
  neueMail(db, { von: 'service@musterhofer.example.com', betreff: 'W-TEST1A', text: 'Termin am 15.11.2026 um 08:00 Uhr' });
  assert.notEqual(anfrage(db, 'R1').termin?.status, 'bestaetigt');
});

test('Absage nach einer Bestätigung macht den Termin wieder vorläufig', () => {
  const db = frisch();
  const von = 'service@musterhofer.example.com';
  neueMail(db, { von, betreff: 'AW: W-TEST1A', text: 'Termin am 15.12.2026 um 08:00 Uhr.' });
  assert.equal(anfrage(db, 'R1').termin?.status, 'bestaetigt');
  neueMail(db, { von, betreff: 'AW: W-TEST1A', text: 'Wir müssen den Termin am 15.12. leider absagen.' });
  assert.equal(anfrage(db, 'R1').termin?.status, 'vorlaeufig');
});

test('Absage oder „geht nicht“ gilt nicht als Bestätigung', () => {
  const db = frisch();
  neueMail(db, { von: 'service@musterhofer.example.com', betreff: 'AW: W-TEST1A', text: 'Der 15.12.2026 um 08:00 Uhr geht leider nicht, wir sind ausgebucht.' });
  assert.notEqual(anfrage(db, 'R1').termin?.status, 'bestaetigt');
});

test('Neuer Termin nach einer Absage: Absage erledigt, Termin bestätigt', () => {
  for (const neu of ['Neuer Termin: 17.12.2026, 09:00 Uhr.', 'Es geht doch: 15.12.2026, 08:00 Uhr.']) {
    const db = frisch();
    const mail = (text: string) => neueMail(db, { von: 'service@musterhofer.example.com', betreff: 'AW: W-TEST1A', text });
    mail('Termin am 15.12.2026 um 08:00 Uhr.');
    mail('Wir müssen den Termin am 15.12. leider absagen.');
    assert.ok(offene(db, 'R1').includes('absage'));
    mail(neu);
    assert.deepEqual(offene(db, 'R1'), [], neu);
    assert.equal(anfrage(db, 'R1').termin?.status, 'bestaetigt', neu);
  }
});

test('Nach einer Absage reicht ein Datum ohne Uhrzeit nicht', () => {
  const db = frisch();
  const mail = (text: string) => neueMail(db, { von: 'service@musterhofer.example.com', betreff: 'AW: W-TEST1A', text });
  mail('Den Termin müssen wir leider absagen.');
  mail('Neuer Termin am 17.12.2026.');
  assert.equal(anfrage(db, 'R1').termin?.status, 'vorlaeufig');
  mail('Uhrzeit für den 17.12.2026: 09:00 Uhr.');
  assert.equal(anfrage(db, 'R1').termin?.status, 'bestaetigt');
});
