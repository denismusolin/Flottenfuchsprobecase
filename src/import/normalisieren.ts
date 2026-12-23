import { monatsletzter } from '../kalender.ts';

/** Kleiner CSV-Parser mit Anführungszeichen; die erste Zeile ist die Kopfzeile. */
export function csv(text: string, trenner: string): Record<string, string>[] {
  const zeilen: string[][] = [];
  let feld = '', zeile: string[] = [], inZitat = false;
  for (let i = 0; i < text.length; i++) {
    const z = text[i]!;
    if (inZitat) {
      if (z === '"' && text[i + 1] === '"') { feld += '"'; i++; }
      else if (z === '"') inZitat = false;
      else feld += z;
    } else if (z === '"') inZitat = true;
    else if (z === trenner) { zeile.push(feld); feld = ''; }
    else if (z === '\n') { zeile.push(feld); zeilen.push(zeile); feld = ''; zeile = []; }
    else if (z !== '\r') feld += z;
  }
  if (feld || zeile.length) { zeile.push(feld); zeilen.push(zeile); }
  const [kopf, ...rest] = zeilen;
  if (!kopf) return [];
  return rest.filter(r => r.some(f => f.trim())).map((r, i) => {
    if (r.length !== kopf.length) throw new Error(`CSV-Zeile ${i + 2}: ${r.length} statt ${kopf.length} Spalten`);
    return Object.fromEntries(kopf.map((k, j) => [k.trim(), r[j]!.trim()]));
  });
}

/** Kennzeichen und Vertragsnummern vergleichbar machen: "w-test 1a" -> "WTEST1A". */
export const normNummer = (s: string) => s.toUpperCase().replace(/[^A-ZÄÖÜ0-9]/g, '');

/** Datumsangaben in allen vorkommenden Schreibweisen. null = nicht lesbar (z. B. "demnächst"). */
export function datum(s: string): string | null {
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return s;
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  m = s.match(/^(\d{2})[/.](\d{4})$/);
  if (m) return monatsletzter(Number(m[2]), Number(m[1]));
  return null;
}

/** "01/2027" oder "12.2020" -> "2027-01" */
export function monat(s: string): string | null {
  const m = s.match(/^(\d{2})[/.](\d{4})$/);
  return m ? `${m[2]}-${m[1]}` : null;
}

const FUELLWOERTER = new Set([
  'autohaus', 'ah', 'auto', 'kfz', 'technik', 'gmbh', 'og', 'kg', 'eu', 'filiale', 'werkstatt', 'demo',
  'wien', 'vienna', 'graz', 'linz', 'moedling',
]);

/** Kern eines Werkstattnamens ohne Rechtsform, Branche und Ort: "AH Musterhofer" -> "musterhofer". */
export function namenskern(name: string): string {
  return name.toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/e\.\s?u\./g, 'eu').replace(/glas-blitz/g, 'glasblitz')
    .split(/[^a-z0-9]+/).filter(w => w && !FUELLWOERTER.has(w)).sort().join(' ');
}

/** Editierabstand für Tippfehler in Kennzeichen. */
export function abstand(a: string, b: string): number {
  let vorige = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const zeile = [i];
    for (let j = 1; j <= b.length; j++) {
      zeile[j] = Math.min(zeile[j - 1]! + 1, vorige[j]! + 1, vorige[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    vorige = zeile;
  }
  return vorige[b.length]!;
}
