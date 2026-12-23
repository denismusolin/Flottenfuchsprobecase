// Der Entscheidungsweg für einen Klick auf "Servicetermin buchen".
// Reihenfolge: Umfang -> Abrechnung -> Werkstattweg -> Werkstatt -> Kontakt -> Entwürfe und offene Punkte.
import type { Db } from '../db/db.ts';
import type { Entscheidung, Fahrzeug, Leistung, NeueAufgabe, NeuerEntwurf, Schritt } from '../typen.ts';
import { anzeigen, monatsletzter, plusTage, plusWerktage } from '../kalender.ts';
import { ladeFahrzeug, ladeKontakt, ladeLeistung, ladeSonderregeln } from './laden.ts';
import { bestimmeAbrechnung } from './abrechnung.ts';
import { bewerteWerkstaetten } from './werkstatt.ts';
import type { Weg } from './werkstatt.ts';
import { waehleKontakt } from './kontakt.ts';
import { leseNotiz } from './notiz.ts';
import type { Notiz } from './notiz.ts';
import { infoMail, kundenRueckfrage, leasingAnfrage, leistungstext, rechnungsempfaenger, werkstattMail } from './mail.ts';

export interface Anfrage {
  id: string; fahrzeug_id: string; serviceart: string; ausgeloest_von: string | null; notiz: string;
}

// Einzige bekannte Adresse eines Leasinggebers, aus der Freigabe-Mail. Für A und B fehlt sie.
const LEASING_ADRESSE: Record<string, string> = { 'Leasing C': 'partnernetz@leasing-c.example.com' };
const ADRESSE_FEHLT = '(Adresse fehlt, bitte ergänzen)';

export function entscheide(db: Db, a: Anfrage, heute: string, wunschwerkstatt: string | null = null): Entscheidung {
  const f = ladeFahrzeug(db, a.fahrzeug_id);
  const notiz = leseNotiz(a.notiz, a.serviceart);
  const regeln = ladeSonderregeln(db, f.leasinggeber_id).filter(r => !r.serviceart || r.serviceart === a.serviceart);
  const aufgaben: NeueAufgabe[] = [];
  const entwuerfe: NeuerEntwurf[] = [];
  const schritte: Schritt[] = [];
  const fuhrpark = ladeKontakt(db, f.ansprech_kontakt_id)!;

  // 1. Umfang: der Vertrag steuert alles Weitere
  const haupt = ladeLeistung(db, f, a.serviceart);
  const leistungen: Leistung[] = [haupt];
  const { zieldatum, terminwunsch } = planeZiel(f, a.serviceart, notiz, heute);
  if (notiz.auchPickerl) {
    const pickerl = ladeLeistung(db, f, 'PICKERL');
    if (pickerl.enthalten === haupt.enthalten && pickerl.enthalten !== 'unklar') leistungen.push(pickerl);
    else aufgaben.push({ schluessel: 'pickerl_getrennt', mit: 'Flottenfuchs', titel: 'Pickerl getrennt anfragen', text: `Gewünscht ist auch das Pickerl, es wird aber anders abgerechnet (${pickerl.begruendung}). Bitte als eigene Anfrage anlegen.` });
  }
  const umfangUnklar = haupt.enthalten === 'unklar';
  schritte.push({
    titel: 'Leistung im Vertrag enthalten?', ampel: umfangUnklar ? 'stopp' : haupt.sicherheit === 'gesichert' ? 'ok' : 'achtung',
    ergebnis: f.vertrag_id ? leistungen.map(l => `${l.bezeichnung}: ${l.enthalten}`).join(', ') : 'Kein Leasingvertrag',
    details: [f.vertrag_id ? `Vertrag ${f.vertrag_nr}, ${f.leasinggeber}, ${f.vertragsart}` : 'Als gekauftes Fahrzeug behandelt', ...leistungen.map(l => (leistungen.length > 1 ? `${l.bezeichnung}: ` : '') + l.begruendung)],
  });

  // 2. Abrechnung
  const abrechnung = bestimmeAbrechnung(db, f, haupt);
  const empfaenger = rechnungsempfaenger(f, abrechnung);
  schritte.push({
    titel: 'Wer zahlt?', ampel: abrechnung.sicherheit === 'gesichert' ? 'ok' : abrechnung.sicherheit === 'vermutet' ? 'achtung' : 'stopp',
    ergebnis: abrechnung.art ? `${abrechnung.art}${abrechnung.sicherheit === 'vermutet' ? ' (vermutet)' : ''}` : 'Offen',
    details: [abrechnung.begruendung, ...(empfaenger ? [`Rechnungsempfänger: ${empfaenger}`] : []), ...regeln.filter(r => r.typ !== 'NUR_HOTLINE').map(r => r.text)],
  });
  if (abrechnung.rueckfrage) {
    const m = kundenRueckfrage(f, fuhrpark, abrechnung.rueckfrage.text);
    aufgaben.push({ schluessel: 'abrechnung', mit: abrechnung.rueckfrage.mit, titel: 'Abrechnung klären', text: abrechnung.rueckfrage.text, faellig: plusWerktage(heute, 2) });
    entwuerfe.push({ art: 'Rückfrage Kunde', an: fuhrpark.email!, ...m });
  }

  // 3. Werkstatt
  const kontakt = waehleKontakt(db, f, a.ausgeloest_von);
  const hotline = haupt.enthalten === 'ja' ? regeln.find(r => r.typ === 'NUR_HOTLINE') : undefined;
  const weg: Weg = haupt.enthalten === 'ja' ? 'leasing' : umfangUnklar ? 'beides' : 'eigene_liste';
  const werkstattweg = {
    leasing: `Die Leistung ist enthalten, daher nur Werkstätten mit Freigabe von ${f.leasinggeber} für genau diese Leistung.`,
    eigene_liste: 'Die Leistung läuft nicht über Leasing, daher keine Leasing-Freigabe nötig. Auswahl aus unserer Werkstattliste, ein Kundenwunsch geht vor.',
    beides: 'Der Umfang ist ungeklärt, daher nur Werkstätten, die in beiden Fällen passen: mit und ohne Leasing.',
  }[weg];
  const kandidaten = hotline ? [] : bewerteWerkstaetten(db, f, leistungen, weg, heute, zieldatum);
  const geeignet = kandidaten.filter(k => k.geeignet);
  const werkstatt = geeignet.find(k => k.id === wunschwerkstatt) ?? geeignet[0] ?? null;
  const gleichauf = geeignet.filter(k => k.punkte === geeignet[0]?.punkte);
  const mehrdeutig = !wunschwerkstatt && gleichauf.length > 1;
  const keineWerkstattGrund = werkstatt ? null : hotline ? hotline.text
    : `Keine passende Werkstatt in der Region. ${kandidaten.filter(k => !k.ausschluss.some(x => x.startsWith('nicht in der Region'))).map(k => `${k.name}: ${k.ausschluss.join('; ')}`).join('. ')}.`;
  schritte.push({
    titel: 'Welche Werkstatt?', ampel: werkstatt ? (werkstatt.vorbehalt.length || mehrdeutig ? 'achtung' : 'ok') : hotline ? 'achtung' : 'stopp',
    ergebnis: werkstatt ? `${werkstatt.name}, ${werkstatt.ort}` : hotline ? 'Keine, nur über die Hotline' : 'Keine passende Werkstatt',
    details: [
      ...(hotline ? [] : [werkstattweg]),
      ...(werkstatt ? [...werkstatt.gruende, ...werkstatt.vorbehalt.map(v => `Vorbehalt: ${v}`)] : [keineWerkstattGrund!]),
      ...(mehrdeutig ? [`Gleich gut geeignet: ${gleichauf.map(k => k.name).join(', ')}. Bitte Auswahl bestätigen.`] : []),
    ],
  });

  // 4. Kontakt
  schritte.push({ titel: 'Wer ist die Ansprechperson?', ampel: 'ok', ergebnis: kontakt.person.name, details: [kontakt.begruendung, kontakt.infoBegruendung] });

  // 5. Offene Punkte aus Daten und Notiz
  const probleme: string[] = [];
  if (!f.fin || !f.fin_gueltig || !f.erstzulassung) {
    probleme.push(!f.fin ? 'keine Zulassungsdaten' : !f.fin_gueltig ? 'FIN unvollständig' : 'Erstzulassung fehlt');
    aufgaben.push({ schluessel: 'zulassung', mit: `Kunde (${f.kunde})`, titel: 'Zulassungsschein anfordern', text: `${f.kennzeichen}: ${probleme.at(-1)}. In der Mail steht dafür „wird nachgereicht“.`, faellig: plusWerktage(heute, 3) });
  }
  if (notiz.bremsen) {
    probleme.push('Bremsen quietschen');
    aufgaben.push({ schluessel: 'bremsen', mit: kontakt.person.name, titel: 'Heute anrufen: Ist das Auto fahrsicher?', text: `Laut Notiz quietschen die Bremsen. Das ist kein Fall für einen Termin in einigen Wochen. ${kontakt.person.name} anrufen (${kontakt.person.telefon}). Im Zweifel Auto stehen lassen. Reparatur ist nicht Teil des Service und braucht einen Kostenvoranschlag, den ${f.kunde} freigibt.`, faellig: heute });
  }
  if (notiz.winterreifenUnklar) {
    probleme.push('Lagerort der Winterreifen unbekannt');
    aufgaben.push({ schluessel: 'winterreifen', mit: kontakt.person.name, titel: 'Lagerort der Winterreifen klären', text: 'Laut Notiz sind die Reifen „glaub ich in der Werkstatt“, es steht aber nicht fest, in welcher. Bis 15. April gilt bei winterlichen Verhältnissen Winterreifenpflicht, daher bald klären.', faellig: plusWerktage(heute, 1) });
  }
  if (notiz.ersatzwagen) {
    const e = ladeLeistung(db, f, 'ERSATZWAGEN');
    probleme.push(`Ersatzwagen im Vertrag: ${e.enthalten}`);
    if (e.enthalten === 'unklar') {
      const frage = 'Ist ein Ersatzwagen während des Service im Vertrag enthalten, und wenn ja, wie wird er gebucht?';
      aufgaben.push({ schluessel: 'ersatzwagen', mit: f.leasinggeber!, titel: 'Ersatzwagen: im Vertrag enthalten?', text: `${e.begruendung} Bis zur Antwort keine Zusage an ${kontakt.person.name}.`, faellig: plusWerktage(heute, 3) });
      entwuerfe.push({ art: 'Anfrage Leasinggeber', an: LEASING_ADRESSE[f.leasinggeber!] ?? ADRESSE_FEHLT, ...leasingAnfrage(f, 'Ersatzwagen', frage) });
    } else if (e.enthalten === 'nein') {
      aufgaben.push({ schluessel: 'ersatzwagen', mit: `Kunde (${f.kunde})`, titel: 'Ersatzwagen: Kosten freigeben lassen', text: 'Nicht im Vertrag enthalten. Vor einer Buchung zahlt und entscheidet der Kunde.', faellig: plusWerktage(heute, 3) });
    }
  }
  const pickerlBald = f.pickerl_faellig && f.pickerl_faellig <= plusTage(heute, 92).slice(0, 7);
  if (a.serviceart === 'SERVICE' && !notiz.auchPickerl && pickerlBald) {
    aufgaben.push({ schluessel: 'pickerl_mit', mit: kontakt.person.name, titel: 'Pickerl gleich miterledigen?', text: `Das Pickerl ist ${f.pickerl_faellig!.slice(5)}/${f.pickerl_faellig!.slice(0, 4)} fällig. Ein gemeinsamer Termin spart einen Werkstattbesuch.` });
  }
  if (abrechnung.art === 'Leasing' && regeln.some(r => r.typ === 'FREIGABENUMMER')) {
    aufgaben.push({ schluessel: 'freigabenummer', mit: f.leasinggeber!, titel: `Freigabenummer bei ${f.leasinggeber} anfordern`, text: `Vertrag ${f.vertrag_nr}. Ohne Nummer rechnet die Werkstatt an den Kunden ab.`, faellig: plusWerktage(heute, 1), blockiert: 'bestaetigung' });
  }

  if (umfangUnklar) {
    const ausweich = werkstatt ? '' : ` Außerdem: Welche Partnerwerkstatt in ${f.ort} können wir für einen Termin um den ${anzeigen(zieldatum, false)} nutzen?`;
    const frage = `Ist „${haupt.bezeichnung}“ im Vertrag enthalten? Bitte nennen Sie uns das Leistungspaket oder die enthaltenen Leistungen.${ausweich}`;
    aufgaben.push({ schluessel: 'umfang', mit: f.leasinggeber!, titel: 'Leistungsumfang klären', text: haupt.begruendung, faellig: plusWerktage(heute, 2), blockiert: werkstatt ? null : 'versand' });
    entwuerfe.push({ art: 'Anfrage Leasinggeber', an: LEASING_ADRESSE[f.leasinggeber!] ?? ADRESSE_FEHLT, ...leasingAnfrage(f, 'Leistungsumfang', frage) });
    if (!werkstatt) {
      entwuerfe.push({ art: 'Rückfrage Kunde', an: fuhrpark.email!, ...kundenRueckfrage(f, fuhrpark, `Uns fehlt der Leistungsumfang zum Vertrag ${f.vertrag_nr}. Können Sie uns eine Kopie des Vertrags schicken? Den Termin planen wir, sobald das geklärt ist.`) });
    }
  } else if (!werkstatt && !hotline) {
    aufgaben.push({
      schluessel: 'werkstatt', mit: weg === 'leasing' ? f.leasinggeber! : `Kunde (${f.kunde})`, titel: 'Werkstatt klären', text: keineWerkstattGrund!, faellig: plusWerktage(heute, 2), blockiert: 'versand',
    });
    if (weg === 'leasing') {
      entwuerfe.push({ art: 'Anfrage Leasinggeber', an: LEASING_ADRESSE[f.leasinggeber!] ?? ADRESSE_FEHLT, ...leasingAnfrage(f, 'Partnerwerkstatt', `Welche Partnerwerkstatt in der Nähe von ${f.plz} ${f.ort} können wir für „${haupt.bezeichnung}“ bei einem ${f.marke} nutzen?`) });
    }
  }

  // 6. Entwürfe an Werkstatt und Ansprechperson
  if (hotline) {
    aufgaben.push({
      schluessel: 'hotline', mit: `${f.leasinggeber} Hotline`, titel: `Glasschaden über die Hotline von ${f.leasinggeber} melden`,
      text: `${hotline.text} Bereithalten: Vertrag ${f.vertrag_nr}, ${f.kennzeichen}, FIN ${f.fin ?? 'fehlt'}, Schaden: „${a.notiz}“, Ansprechperson ${kontakt.person.name} (${kontakt.person.telefon}).`, faellig: heute, blockiert: 'bestaetigung',
    });
    entwuerfe.push({
      art: 'Info Ansprechperson', an: kontakt.person.email!, betreff: `Glasschaden ${f.kennzeichen}: bitte Foto schicken`,
      text: `Guten Tag ${kontakt.person.name},\n\nwir melden den Glasschaden am ${f.marke} ${f.modell} (${f.kennzeichen}) bei ${f.leasinggeber}. Bitte beauftragen Sie selbst keine Werkstatt, sonst sind die Kosten nicht gedeckt.\n\nDafür brauchen wir:\n- ein Foto mit einer Münze als Größenvergleich\n- die genaue Stelle: Windschutzscheibe oder Seitenscheibe, im Sichtfeld oder nicht\n- wer das Auto derzeit fährt\n\nVielen Dank!\n\nFreundliche Grüße\nFlottenfuchs Service`,
    });
  } else if (werkstatt) {
    const m = werkstattMail({ f, w: werkstatt, leistungen, kontakt: kontakt.person, abrechnung, umfangUnklar, notiz, regeln, terminwunsch });
    if (werkstatt.email) entwuerfe.unshift({ art: 'Werkstatt', an: werkstatt.email, ...m });
    else aufgaben.push({ schluessel: 'anrufen', mit: werkstatt.name, titel: `${werkstatt.name} anrufen`, text: `Keine Mailadresse bekannt. Telefon ${werkstatt.telefon}. Inhalt:\n\n${m.text}`, faellig: plusWerktage(heute, 1) });

    const i = infoMail(f, werkstatt, leistungen, kontakt.person);
    const cc = kontakt.info.map(k => k.email).filter(Boolean).join(', ');
    if (kontakt.person.kanal === 'Mail' && kontakt.person.email) entwuerfe.push({ art: 'Info Ansprechperson', an: kontakt.person.email, cc, ...i });
    else {
      aufgaben.push({ schluessel: 'info_kontakt', mit: kontakt.person.name, titel: `${kontakt.person.name} per ${kontakt.person.kanal} informieren`, text: `${kontakt.person.telefon}: ${werkstatt.name} meldet sich wegen ${leistungstext(leistungen)}. Keine Zusatzarbeiten zusagen.`, faellig: plusWerktage(heute, 1) });
      const leitung = kontakt.info.find(k => k.email);
      if (leitung) entwuerfe.push({ art: 'Info Teamleitung', an: leitung.email!, betreff: i.betreff, text: `Guten Tag ${leitung.name},\n\nwir haben ${werkstatt.name} um einen Termin für ${f.kennzeichen} (${leistungstext(leistungen)}) gebeten. Die Werkstatt stimmt ihn mit ${kontakt.person.name} ab. Sobald der Termin steht, bekommen Sie Bescheid.\n\nFreundliche Grüße\nFlottenfuchs Service` });
    }
  }

  if (notiz.erkannt.length || a.notiz || probleme.length) {
    schritte.push({
      titel: 'Was ist noch zu beachten?', ampel: probleme.length ? 'achtung' : 'ok',
      ergebnis: [...notiz.erkannt, ...probleme.filter(p => !/Bremsen|Winterreifen/.test(p))].join(', ') || 'Nichts Auffälliges',
      details: [...(a.notiz ? [`Notiz: „${a.notiz}“`] : []), terminwunsch],
    });
  }

  const status = hotline ? 'sonderweg' : werkstatt ? 'entwurf' : 'klaerung';
  return {
    status, leistungen, abrechnung, rechnungsempfaenger: empfaenger, werkstatt, keineWerkstattGrund, kandidaten, werkstattweg, kontakt, zieldatum,
    schritte, aufgaben, entwuerfe,
    naechsterSchritt: hotline ? 'Schaden über die Hotline melden, keine Werkstatt anschreiben.'
      : status === 'klaerung' ? `${aufgaben.find(x => x.blockiert === 'versand')!.titel}. Bis dahin geht keine Mail an eine Werkstatt.`
      : umfangUnklar ? 'Termin mit Vorbehalt anfragen, parallel den Umfang beim Leasinggeber klären.'
      : abrechnung.sicherheit !== 'gesichert' && abrechnung.art !== 'Leasing' ? 'Termin mit Vorbehalt anfragen, parallel die Abrechnung beim Kunden klären.'
      : 'Mailentwurf prüfen und freigeben.',
  };
}

function planeZiel(f: Fahrzeug, serviceart: string, n: Notiz, heute: string): { zieldatum: string; terminwunsch: string } {
  if (n.wunschmonat) {
    const jahr = Number(heute.slice(0, 4)) + (n.wunschmonat < Number(heute.slice(5, 7)) ? 1 : 0);
    const mm = String(n.wunschmonat).padStart(2, '0');
    return { zieldatum: monatsletzter(jahr, n.wunschmonat), terminwunsch: `Bevorzugt im Zeitraum ${mm}/${jahr}.` };
  }
  if (n.bremsen) return { zieldatum: plusTage(heute, 7), terminwunsch: 'So bald wie möglich.' };
  if (serviceart === 'PICKERL' && f.pickerl_faellig) {
    const [j, m] = f.pickerl_faellig.split('-').map(Number);
    return { zieldatum: spaeter(monatsletzter(j!, m!), heute), terminwunsch: `Das Pickerl ist im ${String(m).padStart(2, '0')}/${j} fällig.` };
  }
  if (serviceart === 'SERVICE' && f.service_faellig) {
    const tag = anzeigen(f.service_faellig, false);
    return { zieldatum: spaeter(f.service_faellig, heute), terminwunsch: n.dringend ? `Dringend: Das Service ist am ${tag} fällig.` : `Das Service ist am ${tag} fällig, bitte möglichst davor.` };
  }
  return { zieldatum: plusTage(heute, 14), terminwunsch: 'So bald wie möglich.' };
}

const spaeter = (a: string, b: string) => (a > b ? a : b);
