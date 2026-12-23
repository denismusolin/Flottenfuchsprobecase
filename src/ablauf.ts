// Gemeinsame Bausteine des Ablaufs: Uhr, Aufgaben, Termine, Erinnerungen, Protokoll.
import type { Db } from './db/db.ts';
import type { Entscheidung, NeueAufgabe, NeuerEntwurf } from './typen.ts';
import { anzeigen, plusTage, plusWerktage } from './kalender.ts';

/** Fehler durch eine Eingabe: Die Meldung darf der Mensch sehen. */
export class Eingabefehler extends Error {}

export const jetzt = (db: Db) => db.eine<{ jetzt: string }>('SELECT jetzt FROM uhr')!.jetzt;
export const heute = (db: Db) => jetzt(db).slice(0, 10);
export function stelleUhr(db: Db, zeit: string) { if (zeit > jetzt(db)) db.los('UPDATE uhr SET jetzt = ?', zeit); }

export const protokoll = (db: Db, anfrage: string | null, text: string) => db.neu('ereignis', { anfrage_id: anfrage, zeitpunkt: jetzt(db), text });

export function aufgabe(db: Db, anfrage: string | null, a: NeueAufgabe): number {
  const alt = db.eine<{ id: number }>('SELECT id FROM aufgabe WHERE anfrage_id IS ? AND schluessel = ?', anfrage, a.schluessel);
  const werte = { mit: a.mit, titel: a.titel, text: a.text, faellig: a.faellig ?? null, blockiert: a.blockiert ?? null };
  if (alt) {
    db.los("UPDATE aufgabe SET mit = ?, titel = ?, text = ?, faellig = ?, blockiert = ?, status = 'offen', erledigt_durch = NULL WHERE id = ?", ...Object.values(werte), alt.id);
    return alt.id;
  }
  return db.neu('aufgabe', { anfrage_id: anfrage, schluessel: a.schluessel, ...werte });
}

export function schliesse(db: Db, anfrage: string, schluessel: string, durch: string) {
  const r = db.los("UPDATE aufgabe SET status = 'erledigt', erledigt_durch = ? WHERE anfrage_id = ? AND schluessel = ? AND status = 'offen'", durch, anfrage, schluessel);
  if (r.changes) protokoll(db, anfrage, `Aufgabe erledigt (${schluessel}): ${durch}`);
}

export const entwurf = (db: Db, anfrage: string | null, e: NeuerEntwurf, schliesstAufgabe: number | null = null) => db.neu('nachricht', {
  richtung: 'aus', art: e.art, anfrage_id: anfrage, von: 'service@flottenfuchs.example.com', an: e.an, cc: e.cc || null, betreff: e.betreff, text: e.text,
  zeitpunkt: jetzt(db), status: 'entwurf', schliesst_aufgabe: schliesstAufgabe,
});

export interface AnfrageZeile {
  id: string; zeitpunkt: string; fahrzeug_id: string; serviceart: string; ausgeloest_von: string | null; notiz: string;
  status: string; werkstatt_id: string | null; kontakt_id: string | null; entscheidung: string | null;
}
export function ladeAnfrage(db: Db, id: string) {
  const a = db.eine<AnfrageZeile>('SELECT * FROM anfrage WHERE id = ?', id);
  if (!a) throw new Eingabefehler(`Anfrage ${id} nicht gefunden`);
  return a;
}
export const ladeEntscheidung = (a: AnfrageZeile) => JSON.parse(a.entscheidung!) as Entscheidung;

export interface TerminZeile { id: number; anfrage_id: string; datum: string; uhrzeit: string | null; status: string; hinweis: string | null }
export const aktuellerTermin = (db: Db, anfrage: string) =>
  db.eine<TerminZeile>("SELECT * FROM termin WHERE anfrage_id = ? AND status <> 'abgeloest' ORDER BY id DESC LIMIT 1", anfrage);

/** Speichert einen Termin und löst den bisherigen ab. Der alte bleibt in der Historie. */
export function speichereTermin(db: Db, anfrage: string, datum: string, uhrzeit: string | null, nachricht: number | null, hinweise: string[]) {
  const alt = aktuellerTermin(db, anfrage);
  if (alt) db.los("UPDATE termin SET status = 'abgeloest' WHERE id = ?", alt.id);
  db.neu('termin', { anfrage_id: anfrage, datum, uhrzeit, status: 'vorlaeufig', nachricht_id: nachricht, ersetzt_termin_id: alt?.id ?? null, hinweis: hinweise.join(' ') || null });
  protokoll(db, anfrage, `Termin eingetragen: ${anzeigen(datum)}${uhrzeit ? `, ${uhrzeit}` : ', Uhrzeit fehlt'}${alt ? ` (ersetzt ${anzeigen(alt.datum)})` : ''}`);
}

/**
 * Ein Termin ist nur bestätigt, wenn (1) er von der angefragten Werkstatt kommt, (2) Datum UND Uhrzeit feststehen
 * und (3) keine Aufgabe offen ist, die die Bestätigung blockiert. (1) stellt verarbeiten.ts sicher.
 */
export function pruefeTermin(db: Db, anfrage: string) {
  const t = aktuellerTermin(db, anfrage);
  if (!t) return;
  const blockiert = db.eine("SELECT 1 FROM aufgabe WHERE anfrage_id = ? AND status = 'offen' AND blockiert = 'bestaetigung'", anfrage);
  const status = t.uhrzeit && !blockiert ? 'bestaetigt' : 'vorlaeufig';
  if (status !== t.status) protokoll(db, anfrage, status === 'bestaetigt' ? 'Termin bestätigt' : 'Termin wieder vorläufig');
  db.los('UPDATE termin SET status = ? WHERE id = ?', status, t.id);
  db.los('UPDATE anfrage SET status = ? WHERE id = ?', `termin_${status}`, anfrage);
  // Nur neu planen, wenn sich etwas geändert hat, sonst bekäme die Teamleitung die Info mehrfach.
  if (status !== t.status || !db.eine("SELECT 1 FROM erinnerung WHERE termin_id = ? AND status = 'geplant'", t.id)) planeErinnerungen(db, anfrage, { ...t, status });
}

function planeErinnerungen(db: Db, anfrageId: string, t: TerminZeile) {
  db.los("UPDATE erinnerung SET status = 'storniert' WHERE anfrage_id = ? AND status = 'geplant'", anfrageId);
  const a = ladeAnfrage(db, anfrageId);
  const e = ladeEntscheidung(a);
  const kennzeichen = db.eine<{ kennzeichen: string }>('SELECT kennzeichen FROM fahrzeug WHERE id = ?', a.fahrzeug_id)!.kennzeichen;
  const tag = heute(db);
  const neu = (an: string, kanal: string, faellig: string, text: string) => {
    // Vergangene Erinnerungen sind nutzlos, außer sie sind heute fällig.
    if (faellig >= tag) db.neu('erinnerung', { anfrage_id: anfrageId, termin_id: t.id, an, kanal, faellig, text });
  };
  if (t.status !== 'bestaetigt') {
    neu('Flottenfuchs Ops', 'intern', plusWerktage(tag, 1), `Termin ${kennzeichen} am ${anzeigen(t.datum)} ist noch nicht bestätigt. Offene Aufgaben prüfen.`);
    return;
  }
  const p = e.kontakt.person;
  const wann = `${anzeigen(t.datum)}, ${t.uhrzeit} Uhr`;
  const wo = e.werkstatt ? `${e.werkstatt.name}, ${e.werkstatt.plz} ${e.werkstatt.ort}` : 'Werkstatt laut Hotline';
  const kanal = p.kanal === 'Telefon' ? 'Anruf durch Ops' : p.kanal;
  const mitnehmen = a.serviceart === 'REIFEN' ? 'Zulassungsschein mitnehmen und klären, ob die Winterreifen schon dort sind.' : 'Zulassungsschein und Serviceheft ins Auto legen, private Sachen ausräumen.';
  for (const k of e.kontakt.info) neu(k.name, k.kanal === 'Telefon' ? 'Anruf durch Ops' : k.kanal, tag, `Info: ${kennzeichen} ist am ${wann} bei ${wo}. Fahrzeug an diesem Tag nicht einplanen.`);
  neu(p.name, kanal, plusTage(t.datum, -7), `In einer Woche: ${kennzeichen}, ${wann}, ${wo}. ${mitnehmen}`);
  neu(p.name, kanal, plusWerktage(t.datum, -1), `Erinnerung: ${kennzeichen}, ${wann}, ${wo}. Keine Zusatzarbeiten zusagen, bei Fragen uns anrufen.`);
  neu('Flottenfuchs Ops', 'intern', plusWerktage(t.datum, 1), `War ${kennzeichen} beim Termin? Rechnung an ${e.rechnungsempfaenger ?? 'noch offen'} prüfen, km-Stand und nächste Fälligkeit eintragen.`);
}
