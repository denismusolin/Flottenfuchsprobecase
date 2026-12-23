// Liest eine eingehende Mail: Kopf, Abschnitte, Datum, Uhrzeit, Anliegen. Ordnet noch nichts zu.
import { WOCHENTAGE, plusTage, wochentag } from '../kalender.ts';

export interface Mail { von: string; an: string; datum: string; betreff: string; text: string }

export function leseMail(roh: string): Mail {
  const [kopf, ...rest] = roh.replace(/\r/g, '').split('\n\n');
  const feld = (name: string) => kopf!.match(new RegExp(`^${name}: (.*)$`, 'm'))?.[1]?.trim() ?? '';
  const d = feld('Datum').match(/^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}:\d{2})$/);
  if (!d) throw new Error(`Mailkopf ohne lesbares Datum: "${feld('Datum')}"`);
  return { von: feld('Von').toLowerCase(), an: feld('An'), datum: `${d[3]}-${d[2]}-${d[1]}T${d[4]}`, betreff: feld('Betreff'), text: rest.join('\n\n').trim() };
}

export interface Terminangabe {
  /** Vollständiges Datum, wenn eindeutig. */
  datum: string | null;
  uhrzeit: string | null;
  /** Nur Wochentag genannt: alle Tage, die gemeint sein könnten. */
  moeglich: string[];
  /** Bei Verschiebungen: das alte Datum. */
  altesDatum: string | null;
  widerspruch: string | null;
}

export interface Abschnitt {
  text: string; termin: Terminangabe; abwesendBis: string | null; verschiebung: boolean; absage: boolean;
  frageFreigabenummer: boolean; frageRechnung: boolean; frageReifen: boolean; reifenGefunden: boolean;
  kvFolgt: boolean; sonstigeFrage: boolean; frist: string | null;
}

/** Eine Mail kann mehrere Fahrzeuge betreffen: jede Listenzeile mit Datum wird ein eigener Abschnitt. */
export function abschnitte(m: Mail): Abschnitt[] {
  const punkte = m.text.split('\n').filter(z => /^\s*[-•*]\s/.test(z) && /\d{1,2}\.\d{1,2}\./.test(z));
  return (punkte.length > 1 ? punkte : [m.text]).map(t => leseAbschnitt(t, m));
}

function leseAbschnitt(text: string, m: Mail): Abschnitt {
  const tag = m.datum.slice(0, 10);
  const verschiebung = /verschieb|verleg|terminänderung/i.test(`${m.betreff} ${text}`);
  const abwesend = /automatische antwort|out of office|abwesenheit/i.test(m.betreff);
  const termin = leseTermin(text, tag, verschiebung);
  const frist = text.match(new RegExp(`bis (${WOCHENTAGE.join('|')})`, 'i'));
  const frageFreigabenummer = /freigabenummer/i.test(text);
  const frageRechnung = /geht die rechnung|rechnung an wen|wohin .*rechnung/i.test(text);
  const frageReifen = /reifen/i.test(text) && /\bwo\b[^.]*\?/i.test(text);
  const absage = !verschiebung && /\b(geht|klappt|passt|ist)\b[^.?!]{0,30}\bnicht\b|nicht (mehr )?möglich|ausgebucht|absag|stornier/i.test(`${m.betreff}\n${text}`.replace(/\d\./g, m => m[0]!));
  return {
    text: text.trim(), termin, verschiebung, absage, frageFreigabenummer, frageRechnung, frageReifen,
    abwesendBis: abwesend ? termin.datum ?? tag : null,
    reifenGefunden: /reifen (sind|wurden|haben wir) gefunden/i.test(text),
    kvFolgt: /kostenvoranschlag/i.test(text),
    sonstigeFrage: /\?/.test(text) && !frageFreigabenummer && !frageRechnung && !frageReifen,
    frist: frist ? naechster(frist[1]!, tag) : null,
  };
}

/** Der nächste genannte Wochentag ab dem Tag nach der Mail. */
function naechster(name: string, ab: string): string {
  const ziel = WOCHENTAGE.indexOf(name.toLowerCase());
  let tag = plusTage(ab, 1);
  while (wochentag(tag) !== ziel) tag = plusTage(tag, 1);
  return tag;
}

export function leseTermin(text: string, maildatum: string, verschiebung = false): Terminangabe {
  const leer: Terminangabe = { datum: null, uhrzeit: null, moeglich: [], altesDatum: null, widerspruch: null };
  const funde = [...text.matchAll(/(?:(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag),?\s+)?(?:den\s+)?\b(\d{1,2})\.(\d{1,2})\.(\d{4})?/gi)]
    .map(f => {
      const mm = f[3]!.padStart(2, '0'), tt = f[2]!.padStart(2, '0');
      if (Number(mm) < 1 || Number(mm) > 12 || Number(tt) < 1 || Number(tt) > 31) return null;
      const jahr = Number(maildatum.slice(0, 4));
      // Ohne Jahreszahl ist der nächste kommende Tag gemeint: "7.1." im Dezember ist im nächsten Jahr.
      let datum = `${f[4] ?? jahr}-${mm}-${tt}`;
      if (!f[4] && datum < maildatum) datum = `${jahr + 1}-${mm}-${tt}`;
      // Unmögliche Tage (31.02.) und längst vergangene Termine liest ein Mensch.
      if (plusTage(datum, 0) !== datum || (!verschiebung && datum < maildatum)) return null;
      const genannt = f[1]?.toLowerCase();
      const falsch = genannt && WOCHENTAGE[wochentag(datum)] !== genannt;
      return { datum, ende: f.index + f[0].length, widerspruch: falsch ? `„${f[0].trim()}“ passt nicht zusammen: Der ${tt}.${mm}. ist ein ${WOCHENTAGE[wochentag(datum)]}.` : null };
    }).filter(f => f !== null);

  if (funde.length) {
    const tage = [...new Set(funde.map(f => f.datum))];
    const ohneDatum = () => leseUhrzeit(text.replace(/\d{1,2}\.\d{1,2}\.(\d{4})?/g, ' '));
    if (!verschiebung && tage.length > 1) return { ...leer, moeglich: tage, uhrzeit: ohneDatum() };
    const neu = verschiebung ? funde.at(-1)! : funde[0]!;
    return { ...leer, datum: neu.datum, uhrzeit: leseUhrzeit(text.slice(neu.ende)) ?? (verschiebung ? null : ohneDatum()), altesDatum: verschiebung && funde.length > 1 ? funde[0]!.datum : null, widerspruch: neu.widerspruch };
  }

  const w = text.match(new RegExp(`(nächste woche\\s+)?(?<!bis )\\b(${WOCHENTAGE.join('|')})`, 'i'));
  if (!w) return leer;
  const name = w[2]!.toLowerCase();
  if (w[1]) {
    // "nächste Woche Mittwoch": Mittwoch der folgenden Kalenderwoche
    const montag = plusTage(maildatum, ((8 - wochentag(maildatum)) % 7) || 7);
    return { ...leer, uhrzeit: leseUhrzeit(text.slice(w.index!)), moeglich: [plusTage(montag, (WOCHENTAGE.indexOf(name) + 6) % 7)] };
  }
  const folgender = naechster(name, maildatum);
  const moeglich = wochentag(maildatum) === WOCHENTAGE.indexOf(name) ? [maildatum, folgender] : [folgender, plusTage(folgender, 7)];
  return { ...leer, uhrzeit: leseUhrzeit(text.slice(w.index!)), moeglich };
}

function leseUhrzeit(text: string): string | null {
  const f = text.match(/\b([01]?\d|2[0-3])[:.](\d{2})\b(?!\.)/) ?? text.match(/\bum\s+([01]?\d|2[0-3])()\b/i) ?? text.match(/\b([01]?\d|2[0-3])()\s*Uhr\b/i);
  return f ? `${f[1]!.padStart(2, '0')}:${f[2] || '00'}` : null;
}
