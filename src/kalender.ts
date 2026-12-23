// Datumslogik auf reinen Datumsstrings (JJJJ-MM-TT), Ortszeit Wien. Keine Zeitzonenrechnung nötig.
const TAG = 86_400_000;
const zuMs = (iso: string) => Date.parse(iso.slice(0, 10) + 'T00:00:00Z');
const zuIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const WOCHENTAGE = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag'];

// Gesetzliche Feiertage in Österreich. Bewusst als Liste: vor 2028 ergänzen.
const FEIERTAGE = new Set([
  '2026-11-01', '2026-12-08', '2026-12-25', '2026-12-26',
  '2027-01-01', '2027-01-06', '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-17', '2027-05-27',
  '2027-08-15', '2027-10-26', '2027-11-01', '2027-12-08', '2027-12-25', '2027-12-26',
]);

export const plusTage = (iso: string, tage: number) => zuIso(zuMs(iso) + tage * TAG);
export const wochentag = (iso: string) => new Date(zuMs(iso)).getUTCDay();
export const istWerktag = (iso: string) => {
  const w = wochentag(iso);
  return w !== 0 && w !== 6 && !FEIERTAGE.has(iso.slice(0, 10));
};

/** Verschiebt um n Werktage (Mo-Fr ohne Feiertage), n darf negativ sein. */
export function plusWerktage(iso: string, n: number): string {
  let tag = iso.slice(0, 10);
  const richtung = Math.sign(n);
  for (let rest = Math.abs(n); rest > 0;) {
    tag = plusTage(tag, richtung);
    if (istWerktag(tag)) rest--;
  }
  return tag;
}

export const monatsletzter = (jahr: number, monat: number) => zuIso(Date.UTC(jahr, monat, 0));

/** "15.12.2026" -> "15.12.2026", "2026-12-15" -> "Di, 15.12.2026" */
export function anzeigen(iso: string, mitWochentag = true): string {
  const [j, m, t] = iso.slice(0, 10).split('-');
  const kurz = WOCHENTAGE[wochentag(iso)]!.slice(0, 2);
  return `${mitWochentag ? kurz[0]!.toUpperCase() + kurz[1] + ', ' : ''}${t}.${m}.${j}`;
}
