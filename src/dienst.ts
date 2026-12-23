// Anwendungsfälle. Server, Bericht und Tests benutzen nur diese Funktionen.
import type { Db } from './db/db.ts';
import { antwortdateien, lies } from './import/importieren.ts';
import { Eingabefehler, aktuellerTermin, aufgabe, entwurf, heute, jetzt, ladeAnfrage, ladeEntscheidung, protokoll, pruefeTermin, schliesse, speichereTermin } from './ablauf.ts';
import { plusWerktage } from './kalender.ts';
import { ladeFahrzeug } from './regeln/laden.ts';
import { entscheide } from './regeln/entscheiden.ts';
import { leseMail } from './antworten/lesen.ts';
import type { Mail } from './antworten/lesen.ts';
import { terminhinweise, verarbeite } from './antworten/verarbeiten.ts';

export { Eingabefehler };

/** Berechnet die Entscheidung (neu). Nicht freigegebene Entwürfe und offene Aufgaben werden dabei ersetzt. */
export function entscheideAnfrage(db: Db, id: string, wunschwerkstatt: string | null = null) {
  const a = ladeAnfrage(db, id);
  if (aktuellerTermin(db, id)) throw new Eingabefehler('Es gibt schon einen Termin. Bitte zuerst mit der Werkstatt klären.');
  if (db.eine("SELECT 1 FROM nachricht WHERE anfrage_id = ? AND art = 'Werkstatt' AND status = 'freigegeben'", id)) throw new Eingabefehler('Die Werkstatt wurde schon angeschrieben.');
  const e = entscheide(db, a, heute(db), wunschwerkstatt);
  db.transaktion(() => {
    db.los("DELETE FROM nachricht WHERE anfrage_id = ? AND richtung = 'aus' AND status = 'entwurf'", id);
    db.los("DELETE FROM aufgabe WHERE anfrage_id = ? AND status = 'offen'", id);
    db.los('UPDATE anfrage SET status = ?, werkstatt_id = ?, kontakt_id = ?, entscheidung = ? WHERE id = ?', e.status, e.werkstatt?.id ?? null, e.kontakt.person.id, JSON.stringify(e), id);
    for (const x of e.aufgaben) aufgabe(db, id, x);
    for (const x of e.entwuerfe) entwurf(db, id, x);
    protokoll(db, id, `Entscheidung berechnet: ${e.naechsterSchritt}`);
  });
  return e;
}

export function alleEntscheiden(db: Db) {
  for (const { id } of db.alle<{ id: string }>("SELECT id FROM anfrage WHERE status = 'neu' ORDER BY id")) entscheideAnfrage(db, id);
}

export function buche(db: Db, p: { fahrzeug: string; serviceart: string; ausgeloest_von: string | null; notiz: string }): string {
  const f = db.eine<{ kunde_id: number }>('SELECT kunde_id FROM fahrzeug WHERE id = ?', p.fahrzeug);
  if (!f) throw new Eingabefehler('Fahrzeug nicht gefunden');
  if (!db.eine('SELECT 1 FROM serviceart WHERE code = ? AND buchbar = 1', p.serviceart)) throw new Eingabefehler('Diese Leistung kann man nicht buchen');
  if (p.ausgeloest_von && !db.eine('SELECT 1 FROM kontakt WHERE id = ? AND kunde_id = ?', p.ausgeloest_von, f.kunde_id)) throw new Eingabefehler('Diese Person gehört nicht zum Kunden des Fahrzeugs');
  const nr = db.eine<{ n: number }>('SELECT max(CAST(substr(id, 2) AS INTEGER)) + 1 AS n FROM anfrage')!.n;
  const id = `R${nr}`;
  db.neu('anfrage', { id, zeitpunkt: jetzt(db), fahrzeug_id: p.fahrzeug, serviceart: p.serviceart, ausgeloest_von: p.ausgeloest_von, notiz: p.notiz.slice(0, 1000), status: 'neu' });
  entscheideAnfrage(db, id);
  return id;
}

/** Freigabe durch einen Menschen. Es wird nichts versendet, der Status zeigt nur, dass es versendet werden dürfte. */
export function gibFrei(db: Db, nachrichtId: number, aenderung: { an?: string; betreff?: string; text?: string } = {}) {
  const n = db.eine<{ anfrage_id: string; art: string; an: string; betreff: string; text: string; schliesst_aufgabe: number | null }>("SELECT * FROM nachricht WHERE id = ? AND richtung = 'aus' AND status = 'entwurf'", nachrichtId);
  if (!n) throw new Eingabefehler('Entwurf nicht gefunden oder schon freigegeben');
  const an = aenderung.an?.trim() || n.an;
  if (!/^[^\s@()]+@[^\s@()]+$/.test(an)) throw new Eingabefehler('Bitte zuerst eine gültige Empfängeradresse eintragen');
  db.transaktion(() => {
    db.los("UPDATE nachricht SET status = 'freigegeben', zeitpunkt = ?, an = ?, betreff = ?, text = ? WHERE id = ?", jetzt(db), an, aenderung.betreff ?? n.betreff, aenderung.text ?? n.text, nachrichtId);
    protokoll(db, n.anfrage_id, `Mail freigegeben (${n.art}) an ${an}`);
    if (n.schliesst_aufgabe) db.los("UPDATE aufgabe SET status = 'erledigt', erledigt_durch = 'Antwort freigegeben' WHERE id = ?", n.schliesst_aufgabe);
    if (n.art === 'Werkstatt') {
      if (!aktuellerTermin(db, n.anfrage_id)) db.los("UPDATE anfrage SET status = 'angefragt' WHERE id = ?", n.anfrage_id);
      db.neu('erinnerung', { anfrage_id: n.anfrage_id, an: 'Flottenfuchs Ops', kanal: 'intern', faellig: plusWerktage(heute(db), 2), text: 'Noch keine Antwort der Werkstatt? Anrufen und nachfassen.' });
    }
    pruefeTermin(db, n.anfrage_id);
  });
}

export function erledige(db: Db, aufgabeId: number) {
  const a = db.eine<{ anfrage_id: string | null; titel: string; schluessel: string }>("SELECT * FROM aufgabe WHERE id = ? AND status = 'offen'", aufgabeId);
  if (!a) throw new Eingabefehler('Aufgabe nicht gefunden oder schon erledigt');
  if (a.schluessel === 'umfang') throw new Eingabefehler('Bitte das Ergebnis eintragen: enthalten oder nicht enthalten');
  if (a.schluessel.startsWith('zuordnen_')) throw new Eingabefehler('Bitte die Mail im Posteingang einer Anfrage zuordnen');
  db.transaktion(() => {
    db.los("UPDATE aufgabe SET status = 'erledigt', erledigt_durch = 'Von Hand erledigt' WHERE id = ?", aufgabeId);
    if (a.anfrage_id) { protokoll(db, a.anfrage_id, `Aufgabe erledigt: ${a.titel}`); pruefeTermin(db, a.anfrage_id); }
  });
}

/** Antwort des Leasinggebers eintragen. Wirkt auf den Vertrag und damit auch auf alle künftigen Anfragen. */
export function trageUmfangEin(db: Db, id: string, enthalten: 'ja' | 'nein', quelle: string) {
  const a = ladeAnfrage(db, id);
  if (!quelle.trim()) throw new Eingabefehler('Bitte angeben, woher die Information kommt');
  const v = db.eine<{ vertrag_id: number | null }>('SELECT vertrag_id FROM fahrzeug WHERE id = ?', a.fahrzeug_id)!.vertrag_id;
  if (!v) throw new Eingabefehler('Dieses Fahrzeug hat keinen Leasingvertrag');
  db.los("UPDATE vertrag_leistung SET enthalten = ?, sicherheit = 'gesichert', begruendung = ? WHERE vertrag_id = ? AND serviceart = ?", enthalten, `Geklärt: ${enthalten}. Quelle: ${quelle.trim()}`, v, a.serviceart);
  protokoll(db, id, `Leistungsumfang geklärt: ${enthalten} (${quelle.trim()})`);
  const angeschrieben = db.eine("SELECT 1 FROM nachricht WHERE anfrage_id = ? AND art = 'Werkstatt' AND status = 'freigegeben'", id);
  if (!angeschrieben && !aktuellerTermin(db, id)) { entscheideAnfrage(db, id); return; }
  // Die Werkstatt ist schon informiert: Anfrage nicht neu aufrollen, sondern die Abrechnung nachreichen.
  db.los("UPDATE aufgabe SET status = 'erledigt', erledigt_durch = ? WHERE anfrage_id = ? AND schluessel = 'umfang'", quelle.trim(), id);
  const neu = entscheide(db, a, heute(db), a.werkstatt_id);
  const alt = JSON.parse(a.entscheidung!) as typeof neu;
  Object.assign(alt, { leistungen: neu.leistungen, abrechnung: neu.abrechnung, rechnungsempfaenger: neu.rechnungsempfaenger });
  alt.schritte.splice(0, 2, ...neu.schritte.slice(0, 2));
  db.los('UPDATE anfrage SET entscheidung = ? WHERE id = ?', JSON.stringify(alt), id);
  aufgabe(db, id, { schluessel: 'abrechnung_nachreichen', mit: alt.werkstatt!.name, titel: 'Werkstatt den Rechnungsempfänger mitteilen', text: `Abrechnung: ${neu.abrechnung.art ?? 'noch offen'}. Rechnung an: ${neu.rechnungsempfaenger ?? 'noch offen'}. Gewählte Werkstatt ${neu.werkstatt?.id === alt.werkstatt!.id ? 'passt weiterhin' : 'bitte prüfen, sie ist jetzt nicht mehr erste Wahl'}.`, faellig: plusWerktage(heute(db), 1) });
}

/** Termin aus einem Telefonat. Andere offene Punkte, etwa eine fehlende Freigabenummer, blockieren weiterhin. */
export function trageTerminEin(db: Db, id: string, datum: string, uhrzeit: string, quelle: string) {
  const a = ladeAnfrage(db, id);
  if (a.status === 'klaerung') throw new Eingabefehler('Zuerst klären, dann Termin eintragen: Es ist noch keine Werkstatt festgelegt.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || Number.isNaN(Date.parse(datum)) || datum < heute(db)) throw new Eingabefehler('Bitte ein gültiges Datum ab heute eintragen');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(uhrzeit)) throw new Eingabefehler('Bitte eine Uhrzeit eintragen');
  if (!quelle.trim()) throw new Eingabefehler('Bitte angeben, mit wem der Termin vereinbart wurde');
  db.transaktion(() => {
    protokoll(db, id, `Termin von Hand eingetragen, Quelle: ${quelle.trim()}`);
    speichereTermin(db, id, datum, uhrzeit, null, terminhinweise(db, ladeFahrzeug(db, a.fahrzeug_id), a.serviceart, ladeEntscheidung(a).abrechnung.art === 'Leasing', a.werkstatt_id, datum));
    for (const s of ['rueckfrage_werkstatt', 'absender', 'nachfassen', 'hotline', 'absage']) schliesse(db, id, s, quelle.trim());
    db.los("DELETE FROM nachricht WHERE anfrage_id = ? AND art = 'Rückfrage Werkstatt' AND status = 'entwurf'", id);
    db.los("UPDATE erinnerung SET status = 'storniert' WHERE anfrage_id = ? AND termin_id IS NULL", id);
    pruefeTermin(db, id);
  });
}

export function entscheideRegel(db: Db, id: number, annehmen: boolean) {
  const r = db.los("UPDATE sonderregel SET status = ? WHERE id = ? AND status = 'vorgeschlagen'", annehmen ? 'aktiv' : 'verworfen', id);
  if (!r.changes) throw new Eingabefehler('Regelvorschlag nicht gefunden');
  protokoll(db, null, `Regelvorschlag ${id} ${annehmen ? 'übernommen' : 'verworfen'}`);
}

const wartende = (db: Db) => antwortdateien()
  .filter(d => !db.eine('SELECT 1 FROM nachricht WHERE datei = ?', d))
  .map(d => ({ datei: d, mail: leseMail(lies(`antworten/${d}`)) }))
  .sort((a, b) => a.mail.datum.localeCompare(b.mail.datum));

export const anzahlWartend = (db: Db) => wartende(db).length;

/**
 * Spielt die nächste Testantwort ein, in der Reihenfolge des Eingangs, nicht der Dateinummer.
 * Nur für die Simulation: Die Testantworten setzen voraus, dass die Werkstattmails am Stichtag hinausgingen.
 */
export function naechsteAntwort(db: Db): number | null {
  const n = wartende(db)[0];
  if (n) for (const e of db.alle<{ id: number }>("SELECT id FROM nachricht WHERE art = 'Werkstatt' AND status = 'entwurf'")) gibFrei(db, e.id);
  return n ? verarbeite(db, n.mail, n.datei) : null;
}

export function alleAntworten(db: Db) { while (naechsteAntwort(db) !== null); }

export function neueMail(db: Db, p: { von: string; betreff: string; text: string }): number {
  if (!p.von.includes('@') || !p.text.trim()) throw new Eingabefehler('Absender und Text sind nötig');
  const m: Mail = { von: p.von.trim().toLowerCase(), an: 'service@flottenfuchs.example.com', datum: jetzt(db), betreff: p.betreff.trim(), text: p.text.trim() };
  return verarbeite(db, m);
}
