// Probelauf für eine neue Freigabeliste: Was ändert sich in der Matrix, und welche Anfragen trifft es?
//   npm run freigaben:vergleich -- "Leasing B" neue_liste.csv
// Es wird nichts überschrieben. Passt das Ergebnis, ersetzt man die Datei in daten/ und startet neu.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { Db } from '../db/db.ts';
import { entscheide } from '../regeln/entscheiden.ts';
import type { Anfrage } from '../regeln/entscheiden.ts';
import { auslegung, neueDb, neueDbMitErsatz } from './importieren.ts';

export const DATEI: Record<string, string> = {
  'Leasing A': 'freigaben_leasing_a.csv', 'Leasing B': 'freigaben_leasing_b.csv', 'Leasing C': 'freigaben_leasing_c_mail.txt',
};

function matrix(db: Db) {
  return new Map(db.alle<{ k: string; v: string }>(`
    SELECT l.name || ' | ' || w.name || ', ' || w.ort || ' | ' || coalesce(f.serviceart, f.fremdcode) || coalesce(' | ' || f.marken, '') AS k,
           coalesce(f.gueltig_von, 'sofort') || ' bis ' || coalesce(f.gueltig_bis, 'unbefristet') AS v
    FROM freigabe f JOIN leasinggeber l ON l.id = f.leasinggeber_id JOIN werkstatt w ON w.id = f.werkstatt_id ORDER BY k`).map(z => [z.k, z.v]));
}

const wahl = (db: Db) => new Map(db.alle<Anfrage>('SELECT * FROM anfrage ORDER BY id').map(a => [a.id, entscheide(db, a, auslegung.stichtag).werkstatt?.name ?? 'keine']));

export function vergleiche(leasinggeber: string, inhalt: string) {
  const datei = DATEI[leasinggeber];
  if (!datei) throw new Error(`Unbekannter Leasinggeber "${leasinggeber}". Möglich: ${Object.keys(DATEI).join(', ')}`);
  const alt = neueDb(), neu = neueDbMitErsatz(datei, inhalt);
  const a = matrix(alt), n = matrix(neu), wa = wahl(alt), wn = wahl(neu);
  return {
    neu: [...n].filter(([k]) => !a.has(k)).map(([k, v]) => `${k}: ${v}`),
    entfallen: [...a].filter(([k]) => !n.has(k)).map(([k, v]) => `${k}: ${v}`),
    geaendert: [...n].filter(([k, v]) => a.has(k) && a.get(k) !== v).map(([k, v]) => `${k}: ${a.get(k)} -> ${v}`),
    unbekannteWerkstatt: neu.alle<{ bezug: string }>("SELECT bezug FROM befund WHERE beschreibung LIKE 'Werkstatt ist in unserer Liste nicht bekannt%'").map(b => b.bezug),
    anfragen: [...wn].filter(([id, w]) => wa.get(id) !== w).map(([id, w]) => `${id}: ${wa.get(id)} -> ${w}`),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [lg, pfad] = process.argv.slice(2);
  if (!lg || !pfad) { console.error('Aufruf: npm run freigaben:vergleich -- "Leasing B" neue_liste.csv'); process.exit(1); }
  try {
    const r = vergleiche(lg, readFileSync(pfad, 'utf8'));
    for (const [titel, zeilen] of [['Neu', r.neu], ['Entfallen', r.entfallen], ['Geändert', r.geaendert], ['Werkstatt unbekannt, bitte zuordnen', r.unbekannteWerkstatt], ['Andere Werkstattwahl bei Anfragen', r.anfragen]] as const) {
      console.log(`\n${titel} (${zeilen.length})`);
      for (const z of zeilen) console.log(`  ${z}`);
    }
    console.log('\nNichts wurde geändert. Zum Übernehmen die Datei in daten/ ersetzen und die App zurücksetzen.');
  } catch (fehler) { console.error((fehler as Error).message); process.exit(1); }
}
