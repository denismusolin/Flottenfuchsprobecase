// Je Leasinggeber ein kleiner Adapter. Alle liefern dieselbe Zeilenform.
// Neuer Leasinggeber = neuer Adapter + Eintrag in freigabezeilen() (importieren.ts) und DATEI (vergleich.ts).
import type { Sicherheit } from '../typen.ts';
import { csv, datum } from './normalisieren.ts';

export interface Freigabezeile {
  werkstatt: string; plz: string;
  code: string;                    // unsere Serviceart oder der fremde Code
  marken: string[] | null;
  von: string | null; bis: string | null;
  sicherheit: Sicherheit; quelle: string; hinweis: string | null;
}

export interface Auslegung {
  stichtag: string;
  regionen: Record<string, string[]>;
  leistungstexte: Record<string, Record<string, string | null>>;
  keine_leistung: string[];
  werkstatt_zusammenfuehren: { behalten: string; aufloesen: string; begruendung: string; bevorzugte_email: string }[];
  werkstatt_alias: { name: string; plz: string; werkstatt: string; begruendung: string }[];
  leasing_c_freigaben: {
    datei: string; stand: string;
    eintraege: { werkstaetten: string[]; leistungen: string[]; bis: string | null; zitat: string; sicherheit?: Sicherheit; hinweis?: string }[];
    sonderregeln: { typ: string; serviceart: string | null; betrag: number | null; text: string; zitat: string }[];
  };
  kontakte: Record<string, { verfuegbar?: boolean; grund_intern?: string; pool_ort?: string; zitat: string }>;
  nutzfahrzeuge: string[];
}

const LEISTUNG_A: Record<string, string> = { Service: 'SERVICE', Pickerl: 'PICKERL', Reifen: 'REIFEN', Glas: 'GLAS' };

/** Leasing A: eine Zeile pro Werkstatt, Leistungen und Marken als Aufzählung. */
export function leseA(text: string): Freigabezeile[] {
  return csv(text, ';').flatMap((z, i) => z['Leistungen']!.split(',').map(l => {
    const leistung = l.trim();
    if (!LEISTUNG_A[leistung]) throw new Error(`Leasing A, Zeile ${i + 2}: unbekannte Leistung "${leistung}"`);
    const bis = z['Gültig bis']!;
    return {
      werkstatt: z['Werkstatt']!, plz: z['PLZ']!, code: LEISTUNG_A[leistung]!,
      marken: z['Marken'] === 'alle' ? null : z['Marken']!.split(',').map(m => m.trim()),
      von: null, bis: bis ? pflichtdatum(bis, `Leasing A, Zeile ${i + 2}`) : null,
      sicherheit: bis ? 'gesichert' : 'vermutet',
      quelle: `freigaben_leasing_a.csv, Zeile ${i + 2}`,
      hinweis: bis ? null : 'Kein Ablaufdatum angegeben, als unbefristet angenommen.',
    };
  }));
}

/** Leasing B: eine Zeile pro Werkstatt und Leistung, eigene Codes, keine Marken. */
export function leseB(text: string): Freigabezeile[] {
  return csv(text, ',').map((z, i) => ({
    werkstatt: z['partner_name']!, plz: z['zip']!, code: z['service_code']!, marken: null,
    von: z['valid_from'] ? pflichtdatum(z['valid_from'], `Leasing B, Zeile ${i + 2}`) : null,
    bis: z['valid_to'] ? pflichtdatum(z['valid_to'], `Leasing B, Zeile ${i + 2}`) : null,
    sicherheit: z['valid_to'] ? 'gesichert' : 'vermutet',
    quelle: `freigaben_leasing_b.csv, Zeile ${i + 2}`,
    hinweis: z['valid_to'] ? null : 'Kein Ablaufdatum angegeben, als unbefristet angenommen.',
  }));
}

/** Leasing C: Mailtext. Ein Mensch hat ihn in konfig/auslegung.json übertragen, hier wird jedes Zitat geprüft. */
export function leseC(text: string, auslegung: Auslegung, plzVon: (id: string) => { name: string; plz: string }): Freigabezeile[] {
  const c = auslegung.leasing_c_freigaben;
  for (const e of [...c.eintraege, ...c.sonderregeln]) pruefeZitat(text, e.zitat, c.datei);
  return c.eintraege.flatMap(e => e.werkstaetten.flatMap(id => e.leistungen.map(code => {
    const w = plzVon(id);
    return {
      werkstatt: w.name, plz: w.plz, code, marken: null, von: c.stand, bis: e.bis,
      sicherheit: e.sicherheit ?? (e.bis ? 'gesichert' : 'vermutet'),
      quelle: `${c.datei}: „${e.zitat}“`,
      hinweis: e.hinweis ?? (e.bis ? null : 'Mail nennt kein Ablaufdatum, Stand 03/2026.'),
    } satisfies Freigabezeile;
  })));
}

export function pruefeZitat(quelle: string, zitat: string, datei: string) {
  if (!quelle.includes(zitat)) {
    throw new Error(`${datei} hat sich geändert: Zitat „${zitat}“ nicht gefunden. Bitte konfig/auslegung.json neu prüfen.`);
  }
}

function pflichtdatum(s: string, wo: string): string {
  const d = datum(s);
  if (!d) throw new Error(`${wo}: Datum "${s}" nicht lesbar`);
  return d;
}
