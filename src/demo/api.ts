// Browser-Demo: dieselbe Logik wie der Server, aber die Datenbank läuft im Browser.
// Jeder Besuch hat eigene Daten. Sie bleiben beim Neuladen erhalten, solange der Tab offen ist.
import { Db } from '../db/db.ts';
import { Eingabefehler } from '../ablauf.ts';
import { findeAktion, neuerStart } from '../aktionen.ts';
import type { Eingabe } from '../aktionen.ts';
import { stand } from '../stand.ts';
import { exportiere, naechsteAus } from './sqlite.ts';

const SCHLUESSEL = `servicetermin-${__VERSION__}`;
declare const __VERSION__: string;

let db = laden() ?? neuerStart();

function laden(): Db | null {
  try {
    const s = sessionStorage.getItem(SCHLUESSEL);
    if (!s) return null;
    naechsteAus(Uint8Array.from(atob(s), z => z.charCodeAt(0)));
    return new Db();
  } catch { return null; }
}

function sichern() {
  try {
    let s = '';
    for (const b of exportiere(db.roh)) s += String.fromCharCode(b);
    sessionStorage.setItem(SCHLUESSEL, btoa(s));
  } catch { /* Ohne Speicher läuft die Demo weiter, nur das Neuladen beginnt von vorne. */ }
}

export const holeStand = async () => stand(db);

export async function fuehreAus(name: string, eingabe: Eingabe) {
  try {
    if (name === 'zuruecksetzen') { db.roh.close(); db = neuerStart(); sichern(); return { stand: stand(db) }; }
    const aktion = findeAktion(name);
    if (!aktion) return { fehler: 'Unbekannte Aktion' };
    const ergebnis = aktion(db, eingabe) ?? null;
    sichern();
    return { ergebnis, stand: stand(db) };
  } catch (fehler) {
    if (fehler instanceof Eingabefehler) return { fehler: fehler.message };
    console.error(fehler);
    return { fehler: 'Interner Fehler, Details in der Browser-Konsole' };
  }
}
