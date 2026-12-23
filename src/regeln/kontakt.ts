import type { Db } from '../db/db.ts';
import type { Fahrzeug, Kontakt, KontaktWahl } from '../typen.ts';
import { ladeKontakt } from './laden.ts';

/**
 * Wen soll die Werkstatt anrufen? Grundsatz: wer das Auto tatsächlich hat und den Termin zusagen kann.
 * Nur diese eine Person steht in der Mail an die Werkstatt. Die Teamleitung bekommt eine eigene Info,
 * damit keine internen Adressen und Gründe nach außen gehen.
 */
export function waehleKontakt(db: Db, f: Fahrzeug, ausgeloestVon: string | null): KontaktWahl {
  const fahrer = ladeKontakt(db, f.fahrer_id);
  const fuhrpark = ladeKontakt(db, f.ansprech_kontakt_id)!;
  let person: Kontakt, begruendung: string;

  if (fahrer && fahrer.verfuegbar) {
    person = fahrer;
    begruendung = fahrer.id === fuhrpark.id
      ? 'Kein fester Fahrer, das Fahrzeug wird von wechselnden Personen genutzt. Die Fuhrpark-Ansprechperson koordiniert.'
      : `Fährt das Auto selbst und kann den Termin direkt zusagen.${fahrer.email ? '' : ' Keine Mailadresse, daher nur Telefon.'}`;
  } else if (fahrer) {
    person = ladeKontakt(db, fahrer.vorgesetzt_von) ?? fuhrpark;
    begruendung = `${fahrer.name} ist nicht erreichbar (${fahrer.grund_intern}, nur intern). ${person.name} (${person.rolle}) übernimmt, bis klar ist, wer das Fahrzeug jetzt fährt.`;
  } else {
    person = db.eine<Kontakt>('SELECT * FROM kontakt WHERE kunde_id = ? AND pool_ort = ? AND verfuegbar = 1', f.kunde_id, f.ort) ?? fuhrpark;
    begruendung = `Poolfahrzeug ohne festen Fahrer. ${person.name} ist dafür zuständig.`;
  }

  const info = new Map<string, Kontakt>();
  const gruende: string[] = [];
  const leitung = ladeKontakt(db, person.vorgesetzt_von);
  if (leitung) { info.set(leitung.id, leitung); gruende.push(`${leitung.name} als ${leitung.rolle}`); }
  const ausloeser = ladeKontakt(db, ausgeloestVon);
  if (ausloeser && ausloeser.id !== person.id && !info.has(ausloeser.id) && ausloeser.verfuegbar) {
    info.set(ausloeser.id, ausloeser);
    gruende.push(`${ausloeser.name}, weil die Anfrage von dort kam`);
  }
  return { person, begruendung, info: [...info.values()], infoBegruendung: gruende.length ? `Info an ${gruende.join(' und ')}.` : 'Niemand sonst muss informiert werden.' };
}
