// Zu welcher Anfrage gehört eine Antwort? Mehrere Signale werden gesammelt und offen ausgewiesen.
// Ein exaktes Kennzeichen genügt. Sonst braucht es mindestens zwei Signale und klaren Abstand zum Zweitbesten.
import type { Db } from '../db/db.ts';
import { abstand, normNummer } from '../import/normalisieren.ts';
import { anzeigen } from '../kalender.ts';
import type { Abschnitt, Mail } from './lesen.ts';

export type Absender =
  | { art: 'werkstatt'; id: string; name: string }
  | { art: 'kontakt'; id: string; name: string }
  | { art: 'unbekannt'; name: string };

export interface Zuordnung {
  anfrage: string | null; sicherheit: 'sicher' | 'vermutet' | 'offen'; exaktesKennzeichen: boolean;
  genanntesKennzeichen: string | null; signale: string[]; vorschlag: string | null;
}

export function bestimmeAbsender(db: Db, von: string): Absender {
  const w = db.eine<{ id: string; name: string }>('SELECT w.id, w.name FROM werkstatt_email e JOIN werkstatt w ON w.id = e.werkstatt_id WHERE e.email = ?', von);
  if (w) return { art: 'werkstatt', ...w };
  const k = db.eine<{ id: string; name: string }>('SELECT id, name FROM kontakt WHERE lower(email) = ?', von);
  return k ? { art: 'kontakt', ...k } : { art: 'unbekannt', name: von };
}

interface Kandidat {
  id: string; werkstatt_id: string | null; werkstatt: string | null; kennzeichen: string; kennzeichen_norm: string; modell: string; ort: string;
  kontakt: string; kontakt_id: string; kunde: string; termin: string | null;
}

export function ordneZu(db: Db, m: Mail, a: Abschnitt, absender: Absender, einziger: boolean): Zuordnung {
  const kandidaten = db.alle<Kandidat>(`
    SELECT a.id, a.werkstatt_id, w.name AS werkstatt, f.kennzeichen, f.kennzeichen_norm, f.modell, f.ort, k.name AS kontakt, k.id AS kontakt_id, ku.name AS kunde,
      (SELECT datum FROM termin t WHERE t.anfrage_id = a.id AND t.status <> 'abgeloest' ORDER BY t.id DESC LIMIT 1) AS termin
    FROM anfrage a JOIN fahrzeug f ON f.id = a.fahrzeug_id JOIN kunde ku ON ku.id = f.kunde_id
    JOIN kontakt k ON k.id = a.kontakt_id LEFT JOIN werkstatt w ON w.id = a.werkstatt_id`);
  // Bei Sammelmails darf der Betreff nur schwach zählen, das Kennzeichen muss im Abschnitt stehen.
  const eigen = einziger ? `${m.betreff}\n${a.text}` : a.text;
  const alles = `${m.betreff}\n${m.text}`;
  const woerter = eigen.split(/[\s,;:()?!]+/).map(w => w.replace(/\.+$/, '')).filter(Boolean);
  const kennungen = [...woerter, ...woerter.slice(1).map((w, i) => woerter[i]! + w)].map(normNummer).filter(w => w.length >= 6 && /\d/.test(w));

  const bewertet = kandidaten.map(k => {
    const signale: string[] = [];
    let punkte = 0, tippfehler: string | null = null;
    const plus = (p: number, s: string) => { punkte += p; signale.push(s); };
    const exakt = kennungen.includes(k.kennzeichen_norm);
    if (exakt) plus(10, `Kennzeichen ${k.kennzeichen} genannt`);
    else {
      tippfehler = woerter.find(w => /\d/.test(w) && normNummer(w).length >= 6 && abstand(normNummer(w), k.kennzeichen_norm) === 1
        && !kandidaten.some(x => x.kennzeichen_norm === normNummer(w))) ?? null;
      if (tippfehler) plus(4, `Kennzeichen „${tippfehler}“ weicht nur in einem Zeichen von ${k.kennzeichen} ab`);
    }
    if (absender.art === 'werkstatt' && absender.id === k.werkstatt_id) plus(3, `Absender ist die angefragte Werkstatt (${k.werkstatt})`);
    if (absender.art === 'kontakt' && absender.id === k.kontakt_id) plus(3, `Absender ist die Ansprechperson ${k.kontakt}`);
    const [vor, nach] = k.kontakt.split(' ') as [string, string];
    if (new RegExp(`(Frau|Herrn?) ${nach}\\b`, 'i').test(alles)) plus(3, `${k.kontakt} wird genannt`);
    if (absender.art === 'unbekannt' && new RegExp(`\\b${vor}\\b`, 'i').test(m.text) && m.von.includes(nach.toLowerCase())) plus(5, `Unterschrift und Adresse deuten auf ${k.kontakt}`);
    if (new RegExp(`\\b${k.modell.split(' ')[0]}\\b`, 'i').test(eigen)) plus(3, `Modell ${k.modell} genannt`);
    if (a.termin.altesDatum && a.termin.altesDatum === k.termin) plus(4, `Der alte Termin am ${anzeigen(k.termin, false)} passt`);
    if (alles.includes(k.kunde.replace(' GmbH', ''))) plus(1, `Kunde ${k.kunde} genannt`);
    if (new RegExp(`\\b${k.ort}\\b`, 'i').test(m.text)) plus(1, `Ort ${k.ort} genannt`);
    return { id: k.id, exakt, tippfehler, punkte, signale };
  }).sort((x, y) => y.punkte - x.punkte);

  const [erster, zweiter] = bewertet;
  const leer: Zuordnung = { anfrage: null, sicherheit: 'offen', exaktesKennzeichen: false, genanntesKennzeichen: null, signale: [], vorschlag: null };
  if (!erster || erster.punkte === 0) return leer;
  const vorsprung = erster.punkte - (zweiter?.punkte ?? 0);
  const basis = { exaktesKennzeichen: erster.exakt, genanntesKennzeichen: erster.tippfehler, signale: erster.signale };
  if (erster.exakt && vorsprung > 0) return { ...basis, anfrage: erster.id, sicherheit: 'sicher', vorschlag: null };
  if (erster.punkte >= 6 && erster.signale.length >= 2 && vorsprung >= 3) {
    return { ...basis, anfrage: erster.id, sicherheit: erster.tippfehler || absender.art === 'unbekannt' ? 'vermutet' : 'sicher', vorschlag: null };
  }
  return { ...basis, anfrage: null, sicherheit: 'offen', vorschlag: erster.id };
}
