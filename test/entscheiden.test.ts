import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frisch, anfrage, offene, entwurf } from './hilfe.ts';
import { buche, entscheideAnfrage, entscheideRegel, erledige, gibFrei, trageUmfangEin, trageTerminEin, alleAntworten } from '../src/dienst.ts';
import { alleAnfragen } from '../src/stand.ts';

// Anfrage, im Vertrag, Abrechnung, Sicherheit, Werkstatt, Kontakt, Status
const ERWARTET = [
  ['R1', 'ja', 'Leasing', 'gesichert', 'W01', 'Anna Beispiel', 'entwurf'],
  ['R2', 'ja', 'Leasing', 'gesichert', 'W02', 'Jakob Vorlage', 'entwurf'],
  ['R3', 'ja', 'Leasing', 'vermutet', 'W04', 'Eva Platzhalter', 'entwurf'],
  ['R4', 'nein', 'Selbstzahler', 'gesichert', 'W07', 'Felix Dummy', 'entwurf'],
  ['R5', 'unklar', 'über Flottenfuchs', 'vermutet', 'W04', 'Hans Demo', 'entwurf'],
  ['R6', 'ja', 'Leasing', 'gesichert', null, 'Jakob Vorlage', 'sonderweg'],
  ['R7', 'ja', 'Leasing', 'gesichert', 'W06', 'David Probe', 'entwurf'],
  ['R8', 'unklar', null, 'fehlt', null, 'Ines Exempel', 'klaerung'],
  ['R9', 'nein', 'Selbstzahler', 'vermutet', 'W02', 'Gerda Fiktiv', 'entwurf'],
];

test('Alle neun Anfragen werden wie dokumentiert entschieden', () => {
  assert.deepEqual(alleAnfragen(frisch()).map(({ id, status, entscheidung: e }) =>
    [id, e.leistungen[0]!.enthalten, e.abrechnung.art, e.abrechnung.sicherheit, e.werkstatt?.id ?? null, e.kontakt.person.name, status]), ERWARTET);
});

test('Ohne geklärte Werkstatt gibt es keine Mail an eine Werkstatt', () => {
  const db = frisch();
  for (const id of ['R6', 'R8']) assert.equal(entwurf(db, id, 'Werkstatt'), undefined, id);
});

test('Interne Personalgründe stehen in keiner Mail', () => {
  const db = frisch();
  alleAntworten(db);
  for (const a of alleAnfragen(db)) for (const n of a.nachrichten) assert.doesNotMatch(n.betreff + n.text, /[Kk]arenz|[Aa]usgeschieden|\bHR\b|Bernd Test|Clara Muster/, `${a.id} ${n.art}`);
});

test('Unsichere Daten stehen nicht als Tatsache in der Mail', () => {
  const db = frisch();
  const r5 = entwurf(db, 'R5', 'Werkstatt')!.text;
  assert.match(r5, /FIN: wird nachgereicht/);
  assert.match(r5, /Rechnungsempfänger wird gerade geklärt/);
  assert.match(entwurf(db, 'R4', 'Werkstatt')!.text, /Erstzulassung: wird nachgereicht/);
});

test('Jedes Fahrzeug mit jeder Leistung ergibt eine vollständige Entscheidung', () => {
  const db = frisch();
  const arten = db.alle<{ code: string }>('SELECT code FROM serviceart WHERE buchbar = 1');
  for (const f of db.alle<{ id: string }>('SELECT id FROM fahrzeug')) for (const s of arten) {
    const a = anfrage(db, buche(db, { fahrzeug: f.id, serviceart: s.code, ausgeloest_von: null, notiz: '' }));
    const wo = `${f.id} ${s.code}`;
    assert.ok(a.naechsterSchritt && a.entscheidung.kontakt.person, wo);
    assert.equal(Boolean(a.entscheidung.werkstatt), a.status === 'entwurf', wo);
    if (a.status !== 'entwurf') assert.ok(a.entscheidung.keineWerkstattGrund && a.aufgaben.length, wo);
    for (const n of a.nachrichten) assert.doesNotMatch(n.text, /undefined|null|NaN/, wo);
  }
});

test('Freigabe braucht eine echte Adresse und geht nur einmal', () => {
  const db = frisch();
  const n = entwurf(db, 'R5', 'Anfrage Leasinggeber')!;
  assert.throws(() => gibFrei(db, n.id), /Empfängeradresse/);
  gibFrei(db, n.id, { an: 'service@leasing-b.example.com' });
  assert.throws(() => gibFrei(db, n.id), /schon freigegeben/);
});

test('Geklärter Leistungsumfang ändert Abrechnung und Werkstattwahl', () => {
  const db = frisch();
  trageUmfangEin(db, 'R8', 'nein', 'Mail Leasing C');
  const e = anfrage(db, 'R8').entscheidung;
  assert.equal(e.leistungen[0]!.enthalten, 'nein');
  assert.equal(e.werkstatt?.id, 'W07', 'ohne Leasing spielt die auslaufende Freigabe keine Rolle');
  assert.throws(() => trageUmfangEin(db, 'R8', 'ja', ' '), /Quelle|woher/);
});

test('Umfang nach Versand geklärt: Abrechnung wird nachgereicht statt neu entschieden', () => {
  const db = frisch();
  gibFrei(db, entwurf(db, 'R5', 'Werkstatt')!.id);
  trageUmfangEin(db, 'R5', 'ja', 'Mail Leasing B');
  assert.equal(anfrage(db, 'R5').entscheidung.abrechnung.art, 'Leasing');
  assert.ok(offene(db, 'R5').includes('abrechnung_nachreichen'));
  assert.ok(!offene(db, 'R5').includes('umfang'));
});

test('Übernommene Regel wirkt auf neue Anfragen', () => {
  const db = frisch();
  alleAntworten(db);
  const r = db.eine<{ id: number }>("SELECT id FROM sonderregel WHERE status = 'vorgeschlagen'")!;
  entscheideRegel(db, r.id, true);
  assert.ok(offene(db, buche(db, { fahrzeug: 'FZ02', serviceart: 'PICKERL', ausgeloest_von: null, notiz: '' })).includes('freigabenummer'));
  assert.ok(!offene(db, buche(db, { fahrzeug: 'FZ04', serviceart: 'REIFEN', ausgeloest_von: null, notiz: '' })).includes('freigabenummer'), 'nicht über Leasing, also keine Nummer');
});

test('Andere Werkstatt wählen geht nur vor dem Versand', () => {
  const db = frisch();
  entscheideAnfrage(db, 'R1', 'W06');
  assert.equal(anfrage(db, 'R1').entscheidung.werkstatt?.id, 'W06');
  gibFrei(db, entwurf(db, 'R1', 'Werkstatt')!.id);
  assert.throws(() => entscheideAnfrage(db, 'R1', 'W01'), /schon angeschrieben/);
});

test('Telefonisch vereinbarter Termin: prüft Eingaben, andere Sperren bleiben', () => {
  const db = frisch();
  alleAntworten(db);
  assert.throws(() => trageTerminEin(db, 'R2', '2026-12-01', '09:00', 'Telefonat'), /Datum/);
  assert.throws(() => trageTerminEin(db, 'R8', '2027-02-10', '09:00', 'Telefonat'), /Zuerst klären/);
  trageTerminEin(db, 'R2', '2026-12-17', '09:00', 'Telefonat mit Beispielmayr');
  assert.equal(anfrage(db, 'R2').termin?.status, 'vorlaeufig', 'Freigabenummer fehlt noch');
  erledige(db, anfrage(db, 'R2').aufgaben.find(x => x.schluessel === 'freigabenummer')!.id);
  assert.equal(anfrage(db, 'R2').termin?.status, 'bestaetigt');
  trageTerminEin(db, 'R6', '2026-12-14', '10:00', 'Hotline Leasing C');
  assert.equal(anfrage(db, 'R6').termin?.status, 'bestaetigt');
});
