// Der gesamte Stand für die Oberfläche und den Bericht. Bei dieser Datenmenge genügt eine Abfrage für alles.
import type { Db } from './db/db.ts';
import { aktuellerTermin, heute, jetzt, ladeEntscheidung } from './ablauf.ts';
import type { AnfrageZeile } from './ablauf.ts';
import { anzahlWartend } from './dienst.ts';
import { ladeFahrzeug } from './regeln/laden.ts';
import type { Auswertung } from './antworten/verarbeiten.ts';

export interface NachrichtZeile {
  id: number; richtung: 'aus' | 'ein'; art: string; anfrage_id: string | null; von: string; an: string; cc: string | null;
  betreff: string; text: string; zeitpunkt: string; status: string; datei: string | null; auswertung: string | null;
}
export interface AufgabeZeile {
  id: number; anfrage_id: string | null; schluessel: string; mit: string; titel: string; text: string;
  faellig: string | null; blockiert: string | null; status: string; erledigt_durch: string | null;
}

export function anfrageStand(db: Db, a: AnfrageZeile) {
  const aufgaben = db.alle<AufgabeZeile>("SELECT * FROM aufgabe WHERE anfrage_id = ? ORDER BY status = 'erledigt', blockiert IS NULL, faellig IS NULL, faellig", a.id);
  const entscheidung = ladeEntscheidung(a);
  return {
    id: a.id, zeitpunkt: a.zeitpunkt, serviceart: a.serviceart, notiz: a.notiz, status: a.status,
    ausgeloest_von: db.eine<{ name: string }>('SELECT name FROM kontakt WHERE id = ?', a.ausgeloest_von)?.name ?? null,
    fahrzeug: ladeFahrzeug(db, a.fahrzeug_id), entscheidung, aufgaben,
    naechsterSchritt: naechsterSchritt(a, entscheidung.naechsterSchritt, aufgaben),
    nachrichten: db.alle<NachrichtZeile>("SELECT * FROM nachricht WHERE anfrage_id = ? AND richtung = 'aus' ORDER BY id", a.id),
    termin: aktuellerTermin(db, a.id) ?? null,
    alteTermine: db.alle<{ datum: string; uhrzeit: string | null }>("SELECT datum, uhrzeit FROM termin WHERE anfrage_id = ? AND status = 'abgeloest' ORDER BY id", a.id),
    erinnerungen: db.alle<{ an: string; kanal: string; faellig: string; text: string }>("SELECT an, kanal, faellig, text FROM erinnerung WHERE anfrage_id = ? AND status = 'geplant' ORDER BY faellig, id", a.id),
    ereignisse: db.alle<{ zeitpunkt: string; text: string }>('SELECT zeitpunkt, text FROM ereignis WHERE anfrage_id = ? ORDER BY id', a.id),
  };
}

function naechsterSchritt(a: AnfrageZeile, geplant: string, aufgaben: AufgabeZeile[]): string {
  const offen = aufgaben.filter(x => x.status === 'offen');
  const sperre = offen.find(x => x.blockiert);
  const auch = !offen.length ? '' : offen.length === 1 ? ' Daneben ist eine Aufgabe offen.' : ` Daneben sind ${offen.length} Aufgaben offen.`;
  switch (a.status) {
    case 'termin_bestaetigt': return `Termin steht, Erinnerungen sind geplant.${auch}`;
    case 'termin_vorlaeufig': return sperre ? `${sperre.titel}. Erst danach gilt der Termin als bestätigt.` : 'Uhrzeit bei der Werkstatt nachfragen.';
    case 'angefragt': return sperre ? `${sperre.titel}. Noch kein Termin.` : aufgaben.some(x => x.schluessel === 'nachfassen' && x.status === 'offen') ? 'Werkstatt nicht erreichbar, zum Wiedervorlagetermin nachfassen.' : `Auf die Antwort der Werkstatt warten.${auch}`;
    default: return geplant;
  }
}

export const alleAnfragen = (db: Db) => db.alle<AnfrageZeile>('SELECT * FROM anfrage ORDER BY CAST(substr(id, 2) AS INTEGER)').map(a => anfrageStand(db, a));

export const posteingang = (db: Db) => db.alle<NachrichtZeile>("SELECT * FROM nachricht WHERE richtung = 'ein' ORDER BY id")
  .map(n => ({ ...n, auswertung: JSON.parse(n.auswertung ?? '[]') as Auswertung[] }));

export const matrix = (db: Db) => db.alle<{
  leasinggeber: string; werkstatt_id: string; werkstatt: string; plz: string; ort: string; serviceart: string | null; fremdcode: string | null;
  marken: string | null; gueltig_von: string | null; gueltig_bis: string | null; sicherheit: string; quelle: string; hinweis: string | null;
}>(`
  SELECT l.name AS leasinggeber, w.id AS werkstatt_id, w.name AS werkstatt, w.plz, w.ort, f.serviceart, f.fremdcode, f.marken,
         f.gueltig_von, f.gueltig_bis, f.sicherheit, f.quelle, f.hinweis
  FROM freigabe f JOIN leasinggeber l ON l.id = f.leasinggeber_id JOIN werkstatt w ON w.id = f.werkstatt_id
  ORDER BY l.name, w.id, f.serviceart`);

export const befunde = (db: Db) => db.alle<{ bereich: string; bezug: string; behandlung: string; beschreibung: string; massnahme: string }>(
  "SELECT * FROM befund ORDER BY CASE behandlung WHEN 'offen' THEN 0 WHEN 'manuell' THEN 1 ELSE 2 END, bereich, id");

export function stand(db: Db) {
  return {
    jetzt: jetzt(db), heute: heute(db), wartend: anzahlWartend(db),
    anfragen: alleAnfragen(db), posteingang: posteingang(db),
    aufgabenOhneAnfrage: db.alle<AufgabeZeile>("SELECT * FROM aufgabe WHERE anfrage_id IS NULL AND status = 'offen'"),
    matrix: matrix(db), befunde: befunde(db),
    regeln: db.alle('SELECT r.*, l.name AS leasinggeber FROM sonderregel r JOIN leasinggeber l ON l.id = r.leasinggeber_id ORDER BY r.id'),
    fahrzeuge: db.alle('SELECT f.id, f.kennzeichen, f.marke, f.modell, f.kunde_id, k.name AS kunde FROM fahrzeug f JOIN kunde k ON k.id = f.kunde_id ORDER BY f.id'),
    servicearten: db.alle('SELECT code, bezeichnung FROM serviceart WHERE buchbar = 1'),
    kontakte: db.alle('SELECT id, name, rolle, kunde_id FROM kontakt WHERE verfuegbar = 1 ORDER BY name'),
  };
}
export type Stand = ReturnType<typeof stand>;
