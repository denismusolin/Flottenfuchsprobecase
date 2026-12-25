// Wertet eine eingehende Mail aus und übernimmt das Ergebnis in Termine, Aufgaben und Antwortentwürfe.
import type { Db } from '../db/db.ts';
import { Eingabefehler, aktuellerTermin, aufgabe, entwurf, ladeAnfrage, ladeEntscheidung, protokoll, pruefeTermin, schliesse, speichereTermin, stelleUhr } from '../ablauf.ts';
import { anzeigen, plusTage, plusWerktage } from '../kalender.ts';
import { ladeFahrzeug } from '../regeln/laden.ts';
import { leasingAnfrage, rechnungsempfaenger } from '../regeln/mail.ts';
import { abschnitte } from './lesen.ts';
import type { Abschnitt, Mail } from './lesen.ts';
import { bestimmeAbsender, ordneZu } from './zuordnen.ts';
import type { Absender, Zuordnung } from './zuordnen.ts';

export type Klasse = 'Bestätigung' | 'Verschiebung' | 'Unvollständig' | 'Mehrdeutig' | 'Rückfrage' | 'Abwesenheit' | 'Absage' | 'Falscher Absender' | 'Nicht zugeordnet' | 'Ohne Termin';

export interface Auswertung {
  anfrage: string | null; klasse: Klasse; text: string; zuordnung: Zuordnung; absender: Absender; ergebnis: string[];
}

const GRUSS = '\n\nFreundliche Grüße\nFlottenfuchs Service';

export function verarbeite(db: Db, m: Mail, datei: string | null = null): number {
  return db.transaktion(() => {
    stelleUhr(db, m.datum);
    const id = db.neu('nachricht', { richtung: 'ein', art: 'Antwort', von: m.von, an: m.an, betreff: m.betreff, text: m.text, zeitpunkt: m.datum, status: 'verarbeitet', datei });
    werteAus(db, id, m, null);
    return id;
  });
}

/** Ein Mensch ordnet eine offene Mail zu. Nur das WOZU wird vorgegeben, alle anderen Prüfungen bleiben. */
export function ordneManuellZu(db: Db, nachrichtId: number, anfrage: string) {
  const n = db.eine<{ von: string; an: string; betreff: string; text: string; zeitpunkt: string; status: string }>("SELECT * FROM nachricht WHERE id = ? AND richtung = 'ein'", nachrichtId);
  if (!n) throw new Eingabefehler('Nachricht nicht gefunden');
  if (n.status !== 'offen') throw new Eingabefehler('Diese Mail ist bereits zugeordnet');
  ladeAnfrage(db, anfrage);
  db.transaktion(() => {
    db.los("UPDATE aufgabe SET status = 'erledigt', erledigt_durch = ? WHERE anfrage_id IS NULL AND schluessel = ?", `Manuell ${anfrage} zugeordnet`, `zuordnen_${nachrichtId}`);
    werteAus(db, nachrichtId, { von: n.von, an: n.an, betreff: n.betreff, text: n.text, datum: n.zeitpunkt }, anfrage);
  });
}

function werteAus(db: Db, id: number, m: Mail, vorgabe: string | null) {
  const absender = bestimmeAbsender(db, m.von);
  const teile = abschnitte(m);
  const auswertungen = teile.map(a => {
    const z = ordneZu(db, m, a, absender, teile.length === 1);
    const offen = z.anfrage === null;
    if (vorgabe && offen) Object.assign(z, { anfrage: vorgabe, sicherheit: 'sicher', vorschlag: null, signale: [...z.signale, 'Von einem Menschen zugeordnet'] });
    return verarbeiteAbschnitt(db, id, m, a, absender, z);
  });
  const erste = auswertungen.find(x => x.anfrage)?.anfrage ?? null;
  db.los('UPDATE nachricht SET anfrage_id = ?, auswertung = ?, status = ? WHERE id = ?', erste, JSON.stringify(auswertungen), auswertungen.every(x => x.anfrage) ? 'verarbeitet' : 'offen', id);
}

function verarbeiteAbschnitt(db: Db, nachrichtId: number, m: Mail, a: Abschnitt, absender: Absender, z: Zuordnung): Auswertung {
  const tag = m.datum.slice(0, 10);
  const ergebnis: string[] = [];
  const fertig = (klasse: Klasse): Auswertung => {
    if (z.anfrage) protokoll(db, z.anfrage, `Antwort von ${absender.name}: ${klasse}`);
    return { anfrage: z.anfrage, klasse, text: a.text, zuordnung: z, absender, ergebnis };
  };

  if (!z.anfrage) {
    aufgabe(db, null, { schluessel: `zuordnen_${nachrichtId}`, mit: 'Flottenfuchs', titel: `Mail von ${m.von} zuordnen`, text: `Betreff „${m.betreff}“. ${z.vorschlag ? `Am ehesten ${z.vorschlag}: ${z.signale.join(', ')}.` : 'Keine Anhaltspunkte gefunden.'}`, faellig: plusWerktage(tag, 1) });
    ergebnis.push('Keine sichere Zuordnung, ein Mensch entscheidet. Es wurde nichts eingetragen.');
    return fertig('Nicht zugeordnet');
  }

  const anfrage = ladeAnfrage(db, z.anfrage);
  const e = ladeEntscheidung(anfrage);
  const f = ladeFahrzeug(db, anfrage.fahrzeug_id);
  const id = anfrage.id;

  // Nur die angefragte Werkstatt darf einen Termin setzen.
  if (absender.art !== 'werkstatt' || absender.id !== anfrage.werkstatt_id) {
    const wann = a.termin.datum ?? a.termin.moeglich[0];
    aufgabe(db, id, {
      schluessel: 'absender', mit: absender.art === 'werkstatt' ? absender.name : e.kontakt.person.name, blockiert: 'bestaetigung', faellig: plusWerktage(tag, 1),
      titel: absender.art === 'werkstatt' ? 'Andere Werkstatt hat geantwortet' : 'Aussage zum Termin bei der Werkstatt prüfen',
      text: `${m.von} schreibt: „${a.text.replace(/\s+/g, ' ')}“ ${wann ? `Gemeint ist vermutlich ${anzeigen(wann)}. ` : ''}Das zählt nicht als Bestätigung.${absender.art === 'unbekannt' ? ` Die Adresse ist nicht hinterlegt: ${e.kontakt.person.name} unter ${e.kontakt.person.telefon} anrufen, nicht an die private Adresse antworten.` : ''}${anfrage.werkstatt_id ? ` Termin bei ${e.werkstatt!.name} bestätigen lassen.` : ''}`,
    });
    ergebnis.push('Kein Termin eingetragen, weil die Nachricht nicht von der angefragten Werkstatt kommt.');
    pruefeTermin(db, id);
    return fertig('Falscher Absender');
  }

  db.los("UPDATE erinnerung SET status = 'storniert' WHERE anfrage_id = ? AND termin_id IS NULL", id);

  if (a.abwesendBis) {
    const nachfassen = plusWerktage(a.abwesendBis, 1);
    const vertretung = db.alle<{ email: string; id: string; name: string }>('SELECT e.email, w.id, w.name FROM werkstatt_email e JOIN werkstatt w ON w.id = e.werkstatt_id').find(w => w.id !== anfrage.werkstatt_id && a.text.toLowerCase().includes(w.email));
    const k = vertretung && e.kandidaten.find(x => x.id === vertretung.id);
    aufgabe(db, id, {
      schluessel: 'nachfassen', mit: absender.name, titel: `Bei ${absender.name} nachfassen`, faellig: nachfassen,
      text: `Serviceannahme bis ${anzeigen(a.abwesendBis)} nicht besetzt. ${vertretung ? `Als Vertretung wird ${vertretung.name} genannt, ${k?.geeignet ? `das ebenfalls für ${f.leasinggeber ?? 'dieses Fahrzeug'} freigegeben ist. Bei Eile dorthin wechseln.` : 'das für dieses Fahrzeug aber nicht freigegeben ist. Nicht dorthin ausweichen.'}` : ''}`,
    });
    ergebnis.push(`Automatische Antwort, kein Termin. Wiedervorlage am ${anzeigen(nachfassen)}.`);
    return fertig('Abwesenheit');
  }

  if (a.absage) {
    aufgabe(db, id, { schluessel: 'absage', mit: absender.name, titel: 'Werkstatt sagt ab oder kann nicht', text: `„${a.text}“ Neuen Termin vereinbaren oder eine andere Werkstatt anfragen.`, faellig: plusWerktage(tag, 1), blockiert: 'bestaetigung' });
    ergebnis.push('Klingt nach einer Absage. Kein neuer Termin eingetragen, ein bestehender gilt nicht mehr als bestätigt.');
    pruefeTermin(db, id);
    return fertig('Absage');
  }

  let klasse: Klasse = 'Ohne Termin';
  const t = a.termin;

  if (a.reifenGefunden) {
    schliesse(db, id, 'winterreifen', `${absender.name} hat die Reifen gefunden`);
    db.los("DELETE FROM nachricht WHERE anfrage_id = ? AND art = 'Zwischenbescheid Werkstatt' AND status = 'entwurf'", id);
    ergebnis.push('Reifen gefunden, Aufgabe geschlossen.');
  }

  if (t.datum) {
    const vorher = aktuellerTermin(db, id);
    const maengel: string[] = [];
    if (!t.uhrzeit) maengel.push('Uhrzeit fehlt');
    if (z.genanntesKennzeichen) maengel.push(`Kennzeichen „${z.genanntesKennzeichen}“ statt ${f.kennzeichen}`);
    if (t.widerspruch) maengel.push(t.widerspruch);
    if (!a.verschiebung && !offen(db, id, 'absage') && vorher && vorher.datum !== t.datum) maengel.push(`anderes Datum als bisher (${anzeigen(vorher.datum)}), aber keine Verschiebung angekündigt`);
    speichereTermin(db, id, t.datum, t.uhrzeit, nachrichtId, terminhinweise(db, f, anfrage.serviceart, e.abrechnung.art === 'Leasing', anfrage.werkstatt_id!, t.datum));
    if (maengel.length) {
      aufgabe(db, id, { schluessel: 'rueckfrage_werkstatt', mit: absender.name, titel: 'Termindaten bei der Werkstatt klären', text: `${maengel.join('. ')}.`, faellig: plusWerktage(tag, 1), blockiert: 'bestaetigung' });
      entwurf(db, id, {
        art: 'Rückfrage Werkstatt', an: m.von, betreff: `AW: ${m.betreff}`,
        text: `Guten Tag,\n\ndanke für die Rückmeldung. Bitte bestätigen Sie uns kurz:\n\nFahrzeug: ${f.kennzeichen} (${f.marke} ${f.modell})${z.genanntesKennzeichen ? `, Sie haben ${z.genanntesKennzeichen} geschrieben` : ''}\nDatum: ${anzeigen(t.datum)}\nUhrzeit: ${t.uhrzeit ?? 'fehlt noch'}${/vormittag/i.test(anfrage.notiz) && !t.uhrzeit ? ' (wenn möglich am Vormittag)' : ''}${GRUSS}`,
      });
      klasse = 'Unvollständig';
      ergebnis.push(`Nur vorläufig eingetragen: ${maengel.join('; ')}.`);
    } else {
      schliesse(db, id, 'rueckfrage_werkstatt', `Vollständige Angaben von ${absender.name}`);
      schliesse(db, id, 'nachfassen', `Antwort von ${absender.name}`);
      schliesse(db, id, 'absage', `Neuer Termin von ${absender.name}`);
      // Eine beantwortete Rückfrage braucht ihren Entwurf nicht mehr.
      db.los("DELETE FROM nachricht WHERE anfrage_id = ? AND art = 'Rückfrage Werkstatt' AND status = 'entwurf'", id);
      klasse = a.verschiebung ? 'Verschiebung' : 'Bestätigung';
      ergebnis.push(`${a.verschiebung ? 'Neuer Termin' : 'Termin'}: ${anzeigen(t.datum)}, ${t.uhrzeit} Uhr.${a.verschiebung && vorher ? ` Der alte Termin am ${anzeigen(vorher.datum)} und seine Erinnerungen sind aufgehoben.` : ''}`);
    }
    if (offen(db, id, 'bremsen') && t.datum > plusTage(tag, 7)) {
      aufgabe(db, id, { schluessel: 'bremsen_frueher', mit: absender.name, titel: 'Bremsen vorher prüfen lassen', text: `Der Termin ist erst am ${anzeigen(t.datum)}, die Bremsen quietschen aber schon jetzt. Früheren Bremsencheck organisieren oder das Fahrzeug bis dahin nicht einsetzen.`, faellig: tag });
      ergebnis.push('Achtung: Termin ist zu spät für die Bremsen, eigene Aufgabe angelegt.');
    }
  } else if (t.moeglich.length) {
    klasse = 'Mehrdeutig';
    const tage = t.moeglich.map(d => anzeigen(d));
    aufgabe(db, id, { schluessel: 'rueckfrage_werkstatt', mit: absender.name, titel: 'Datum bei der Werkstatt klären', text: `„${a.text.split('\n')[0]}“ kann heißen: ${tage.join(' oder ')}.`, faellig: plusWerktage(tag, 1), blockiert: 'bestaetigung' });
    entwurf(db, id, { art: 'Rückfrage Werkstatt', an: m.von, betreff: `AW: ${m.betreff}`, text: `Guten Tag,\n\ndanke für die schnelle Antwort. Welches Datum meinen Sie genau: ${tage.join(' oder ')}${t.uhrzeit ? `, jeweils ${t.uhrzeit} Uhr` : ''}? Bitte bestätigen Sie uns Datum, Uhrzeit und das Kennzeichen ${f.kennzeichen}.${GRUSS}` });
    ergebnis.push(`Kein Termin eingetragen, das Datum ist nicht eindeutig: ${tage.join(' oder ')}.`);
  }

  if (a.frageReifen) {
    klasse = 'Rückfrage';
    aufgabe(db, id, { schluessel: 'winterreifen', mit: e.kontakt.person.name, titel: 'Sofort klären: Wo sind die Winterreifen?', text: `${absender.name} hat sie nicht eingelagert.${a.frist ? ` Ohne Antwort bis ${anzeigen(a.frist)} verfällt der Termin.` : ''} ${e.kontakt.person.name} (${e.kontakt.person.kanal}, ${e.kontakt.person.telefon}) und die Teamleitung fragen.`, faellig: a.frist ?? plusWerktage(tag, 1), blockiert: 'bestaetigung' });
    entwurf(db, id, { art: 'Zwischenbescheid Werkstatt', an: m.von, betreff: `AW: ${m.betreff}`, text: `Guten Tag,\n\ndanke für den Hinweis. Wir klären gerade, wo die Winterreifen für ${f.kennzeichen} liegen, und melden uns${a.frist ? ` spätestens am ${anzeigen(a.frist)}` : ' rasch'}. Bitte halten Sie den Termin${t.datum ? ` am ${anzeigen(t.datum)}${t.uhrzeit ? `, ${t.uhrzeit} Uhr,` : ''}` : ''} so lange frei.${GRUSS}` });
    ergebnis.push(`Lagerort der Reifen ist offen${a.frist ? `, Frist ${anzeigen(a.frist)}` : ''}. Der Termin bleibt vorläufig.`);
  }

  if (a.frageFreigabenummer && f.leasinggeber_id) {
    lerneFreigabenummer(db, f.leasinggeber_id, f.leasinggeber!, absender.name, tag);
    if (e.abrechnung.art === 'Leasing') {
      klasse = 'Rückfrage';
      aufgabe(db, id, { schluessel: 'freigabenummer', mit: f.leasinggeber!, titel: `Freigabenummer bei ${f.leasinggeber} anfordern`, text: `${absender.name} arbeitet ohne Nummer nur auf Rechnung an den Kunden. Das lehnen wir ab, weil die Leistung im Vertrag ${f.vertrag_nr} enthalten ist.`, faellig: plusWerktage(tag, 1), blockiert: 'bestaetigung' });
      entwurf(db, id, { art: 'Anfrage Leasinggeber', an: '(Adresse fehlt, bitte ergänzen)', ...leasingAnfrage(f, 'Freigabenummer', `Bitte schicken Sie uns die Freigabenummer für „${e.leistungen.map(l => l.bezeichnung).join(', ')}“ bei ${absender.name}.`) });
      ergebnis.push('Freigabenummer nötig, Anfrage an den Leasinggeber vorbereitet. Keine Rechnung an den Kunden.');
    }
  }

  if (a.frageRechnung) {
    klasse = 'Rückfrage';
    const an = rechnungsempfaenger(f, e.abrechnung);
    const klar = e.abrechnung.sicherheit === 'gesichert' && an;
    const nr = aufgabe(db, id, { schluessel: 'rechnungsfrage', mit: absender.name, titel: 'Rechnungsfrage der Werkstatt beantworten', text: klar ? `Rechnung an ${an} (${e.abrechnung.art}). Antwort liegt als Entwurf bereit.` : 'Abrechnung ist noch nicht geklärt, daher kein Antwortentwurf. Zuerst klären.', faellig: tag, blockiert: 'bestaetigung' });
    if (klar) {
      entwurf(db, id, {
        art: 'Antwort Werkstatt', an: m.von, betreff: `AW: ${m.betreff}`,
        text: `Guten Tag,\n\ndie Rechnung geht direkt an ${an}, mit dem Kennzeichen ${f.kennzeichen} als Referenz.${e.abrechnung.art !== 'Leasing' && f.leasinggeber ? ` ${e.leistungen[0]!.bezeichnung} ist nicht im Leasingvertrag enthalten. Eine Freigabenummer von ${f.leasinggeber} brauchen Sie daher nicht.` : ''}${terminzeile(db, id)}${GRUSS}`,
      }, nr);
      ergebnis.push(`Antwort vorbereitet: Rechnung an ${an}.`);
    }
  }

  if (a.kvFolgt) {
    const wer = e.abrechnung.art === 'Leasing' ? f.leasinggeber! : f.kunde;
    aufgabe(db, id, { schluessel: 'kostenvoranschlag', mit: wer, titel: 'Kostenvoranschlag freigeben lassen', text: `${absender.name} schickt einen Kostenvoranschlag. Zustimmen muss ${wer}. Bis dahin keine Arbeiten.`, faellig: t.datum });
    ergebnis.push(`Kostenvoranschlag angekündigt, Zustimmung durch ${wer}.`);
  }
  if (a.sonstigeFrage) {
    klasse = 'Rückfrage';
    aufgabe(db, id, { schluessel: `frage_${nachrichtId}`, mit: absender.name, titel: 'Frage der Werkstatt beantworten', text: `„${a.text}“`, faellig: plusWerktage(tag, 1), blockiert: 'bestaetigung' });
    ergebnis.push('Enthält eine Frage, die ein Mensch beantworten muss.');
  }
  if (klasse === 'Ohne Termin') {
    aufgabe(db, id, { schluessel: `lesen_${nachrichtId}`, mit: 'Flottenfuchs', titel: 'Mail lesen', text: `Kein Termin und keine bekannte Frage erkannt: „${a.text}“`, faellig: plusWerktage(tag, 1) });
    ergebnis.push('Kein Termin erkannt, bitte lesen.');
  }
  pruefeTermin(db, id);
  if (aktuellerTermin(db, id)?.status === 'vorlaeufig' && (klasse === 'Bestätigung' || klasse === 'Verschiebung')) ergebnis.push('Bleibt vorläufig, weil noch Aufgaben offen sind.');
  return fertig(klasse);
}

const offen = (db: Db, anfrage: string, schluessel: string) => !!db.eine("SELECT 1 FROM aufgabe WHERE anfrage_id = ? AND schluessel = ? AND status = 'offen'", anfrage, schluessel);

function terminzeile(db: Db, anfrage: string): string {
  const t = aktuellerTermin(db, anfrage);
  return t?.uhrzeit ? `\n\nDamit bleibt es beim Termin am ${anzeigen(t.datum)}, ${t.uhrzeit} Uhr.` : '';
}

/** Dinge, die am konkreten Datum hängen und beim Buchen noch nicht bekannt waren. */
export function terminhinweise(db: Db, f: ReturnType<typeof ladeFahrzeug>, serviceart: string, leasing: boolean, werkstatt: string | null, datum: string): string[] {
  const h: string[] = [];
  if (serviceart === 'PICKERL' && f.pickerl_faellig && datum.slice(0, 7) > f.pickerl_faellig) h.push(`Liegt nach der Pickerl-Fälligkeit ${f.pickerl_faellig.slice(5)}/${f.pickerl_faellig.slice(0, 4)}. Bis zu vier Monate danach ist das in Österreich derzeit noch toleriert.`);
  if (serviceart === 'SERVICE' && f.service_faellig && datum > f.service_faellig) h.push(`Liegt nach der Service-Fälligkeit am ${anzeigen(f.service_faellig, false)}.`);
  if (leasing && werkstatt && !db.eine('SELECT 1 FROM freigabe WHERE leasinggeber_id = ? AND werkstatt_id = ? AND serviceart = ? AND (gueltig_von IS NULL OR gueltig_von <= ?) AND (gueltig_bis IS NULL OR gueltig_bis >= ?)', f.leasinggeber_id!, werkstatt, serviceart, datum, datum)) h.push('Achtung: Am Termintag ist die Leasing-Freigabe der Werkstatt nicht gültig.');
  return h;
}

/** Wissen aus Mails soll nicht verloren gehen: Es wird ein Regelvorschlag, den ein Mensch annimmt oder verwirft. */
function lerneFreigabenummer(db: Db, leasinggeberId: number, name: string, werkstatt: string, tag: string) {
  const beleg = `${werkstatt}, Mail vom ${anzeigen(tag, false)}`;
  const alt = db.eine<{ id: number; quelle: string }>("SELECT id, quelle FROM sonderregel WHERE leasinggeber_id = ? AND typ = 'FREIGABENUMMER'", leasinggeberId);
  if (alt) { if (!alt.quelle.includes(beleg)) db.los("UPDATE sonderregel SET quelle = quelle || '; ' || ? WHERE id = ?", beleg, alt.id); return; }
  db.neu('sonderregel', { leasinggeber_id: leasinggeberId, serviceart: null, typ: 'FREIGABENUMMER', betrag: null, text: `${name} verlangt vor jeder Leistung über Leasing eine Freigabenummer.`, quelle: beleg, status: 'vorgeschlagen' });
}
