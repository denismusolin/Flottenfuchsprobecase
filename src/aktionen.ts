// Alle Knöpfe der Oberfläche. Der Server und die Browser-Demo benutzen dieselbe Liste.
import type { Db } from './db/db.ts';
import { neueDb } from './import/importieren.ts';
import * as dienst from './dienst.ts';
import { Eingabefehler } from './ablauf.ts';
import { ordneManuellZu } from './antworten/verarbeiten.ts';

export type Eingabe = Record<string, unknown>;
const text = (e: Eingabe, k: string) => (typeof e[k] === 'string' ? e[k] as string : '');
const zahl = (e: Eingabe, k: string) => { const n = Number(e[k]); if (!Number.isInteger(n)) throw new Eingabefehler(`${k} fehlt`); return n; };

const AKTIONEN: Record<string, (db: Db, e: Eingabe) => unknown> = {
  buchen: (db, e) => dienst.buche(db, { fahrzeug: text(e, 'fahrzeug'), serviceart: text(e, 'serviceart'), ausgeloest_von: text(e, 'ausgeloest_von') || null, notiz: text(e, 'notiz') }),
  werkstatt: (db, e) => { dienst.entscheideAnfrage(db, text(e, 'anfrage'), text(e, 'werkstatt')); },
  freigeben: (db, e) => dienst.gibFrei(db, zahl(e, 'id'), { an: text(e, 'an'), betreff: text(e, 'betreff') || undefined, text: text(e, 'text') || undefined }),
  erledigen: (db, e) => dienst.erledige(db, zahl(e, 'id')),
  umfang: (db, e) => {
    const enthalten = text(e, 'enthalten');
    if (enthalten !== 'ja' && enthalten !== 'nein') throw new Eingabefehler('Bitte „enthalten“ oder „nicht enthalten“ wählen');
    dienst.trageUmfangEin(db, text(e, 'anfrage'), enthalten, text(e, 'quelle'));
  },
  termin: (db, e) => dienst.trageTerminEin(db, text(e, 'anfrage'), text(e, 'datum'), text(e, 'uhrzeit'), text(e, 'quelle')),
  regel: (db, e) => dienst.entscheideRegel(db, zahl(e, 'id'), e['annehmen'] === true),
  zuordnen: (db, e) => ordneManuellZu(db, zahl(e, 'id'), text(e, 'anfrage')),
  mail: (db, e) => dienst.neueMail(db, { von: text(e, 'von'), betreff: text(e, 'betreff'), text: text(e, 'text') }),
  naechste: db => dienst.naechsteAntwort(db),
  alle: db => dienst.alleAntworten(db),
};

export const findeAktion = (name: string) => (Object.hasOwn(AKTIONEN, name) ? AKTIONEN[name] : undefined);

/** Frisch importierte Daten, alle neun Anfragen entschieden. */
export function neuerStart(pfad = ':memory:'): Db {
  const db = neueDb(pfad);
  dienst.alleEntscheiden(db);
  return db;
}
