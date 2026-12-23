// Mailtexte. Nur Fakten aus der Entscheidung, keine eigenen Annahmen.
import type { Abrechnung, Fahrzeug, Kandidat, Kontakt, Leistung, Sonderregel } from '../typen.ts';
import type { Notiz } from './notiz.ts';
import { anzeigen } from '../kalender.ts';

export const SERVICE_ADRESSE = 'service@flottenfuchs.example.com';
const GRUSS = '\n\nFreundliche Grüße\nFlottenfuchs Service\n' + SERVICE_ADRESSE;
const mehrere = (teile: string[]) => teile.length < 2 ? teile.join('') : `${teile.slice(0, -1).join(', ')} und ${teile.at(-1)}`;
export const leistungstext = (l: Leistung[]) => mehrere(l.map(x => x.bezeichnung));

export function rechnungsempfaenger(f: Fahrzeug, a: Abrechnung): string | null {
  if (a.art === 'Leasing') return f.leasing_firma ? `${f.leasing_firma}, ${f.leasing_adresse}` : f.leasinggeber;
  if (a.art === 'Selbstzahler') return f.kunde;
  if (a.art === 'über Flottenfuchs') return 'Flottenfuchs FlexCo';
  return null;
}

function abrechnungstext(f: Fahrzeug, a: Abrechnung, umfangUnklar: boolean, regeln: Sonderregel[]): string {
  const zeilen: string[] = [];
  const kv = regeln.find(r => r.typ === 'KV_AB');
  if (umfangUnklar || !a.art || (a.sicherheit === 'vermutet' && a.art !== 'Leasing')) {
    zeilen.push('Der Rechnungsempfänger wird gerade geklärt. Bitte reservieren Sie den Termin, beginnen Sie mit kostenpflichtigen Arbeiten aber erst nach unserer schriftlichen Bestätigung, und stellen Sie vorher keine Rechnung.');
  } else if (a.art === 'Leasing') {
    zeilen.push(`Die Leistung ist im Leasingvertrag enthalten. Rechnung bitte an ${rechnungsempfaenger(f, a)}, Vertragsnummer ${f.vertrag_nr}. Bitte nicht an den Fahrer oder den Kunden verrechnen.`);
    if (regeln.some(r => r.typ === 'FREIGABENUMMER')) zeilen.push(`Die Freigabenummer von ${f.leasinggeber} schicken wir Ihnen vor dem Termin.`);
  } else if (a.art === 'Selbstzahler') {
    zeilen.push(`Die Leistung ist nicht im Leasing enthalten. Rechnung bitte direkt an ${f.kunde}. Eine Freigabe des Leasinggebers ist nicht nötig.`);
  } else {
    zeilen.push('Rechnung bitte an Flottenfuchs FlexCo, mit dem Kennzeichen als Referenz.');
  }
  zeilen.push(kv && a.art === 'Leasing'
    ? `Ab ${kv.betrag} € netto brauchen wir vorab einen Kostenvoranschlag, den ${f.leasinggeber} freigeben muss.`
    : 'Zusätzliche Arbeiten bitte nur nach Kostenvoranschlag und unserer schriftlichen Freigabe.');
  return zeilen.join('\n');
}

export function werkstattMail(p: {
  f: Fahrzeug; w: Kandidat; leistungen: Leistung[]; kontakt: Kontakt; abrechnung: Abrechnung;
  umfangUnklar: boolean; notiz: Notiz; regeln: Sonderregel[]; terminwunsch: string;
}) {
  const { f, kontakt: k, notiz: n } = p;
  const erreichbar = [k.kanal === 'Mail' || !k.telefon ? k.email : null, k.telefon].filter(Boolean).join(', ');
  const wuensche = [p.terminwunsch];
  if (n.vormittags) wuensche.push('Bitte am Vormittag.');
  if (n.winterreifenUnklar) wuensche.push('Bitte prüfen Sie, ob die Winterreifen bei Ihnen eingelagert sind. Wenn nicht, geben Sie uns bitte gleich Bescheid.');
  if (n.bremsen) wuensche.push('Achtung, die Bremsen quietschen. Bitte so rasch wie möglich prüfen und einen Kostenvoranschlag schicken, falls etwas zu reparieren ist.');
  if (n.ersatzwagen) wuensche.push('Bitte teilen Sie uns mit, ob ein Ersatzwagen verfügbar wäre und was er kostet. Noch nicht verbindlich reservieren.');
  if (p.w.vorbehalt.some(v => v.includes('Fremdmarken'))) wuensche.push(`Bitte bestätigen Sie kurz, dass Sie ${f.marke} betreuen.`);
  const fin = f.fin && f.fin_gueltig ? f.fin : 'wird nachgereicht';
  const ez = f.erstzulassung ? (f.erstzulassung.length === 7 ? `${f.erstzulassung.slice(5)}/${f.erstzulassung.slice(0, 4)}` : anzeigen(f.erstzulassung, false)) : 'wird nachgereicht';

  return {
    betreff: `${p.leistungen.length === 1 && p.leistungen[0]!.code === 'REIFEN' ? 'Reifenwechsel' : 'Servicetermin'} ${f.kennzeichen} – Bitte um Terminabstimmung`,
    text: `Guten Tag,

bitte vereinbaren Sie für folgendes Fahrzeug einen Termin: ${leistungstext(p.leistungen)}.

Ansprechperson für den Termin
${k.name}, ${erreichbar}${k.kanal === 'Telefon' ? ' (bitte anrufen)' : k.kanal === 'WhatsApp' ? ' (Anruf oder WhatsApp)' : ''}

Fahrzeug
Kennzeichen: ${f.kennzeichen}
Marke und Modell: ${f.marke} ${f.modell}
FIN: ${fin}
Erstzulassung: ${ez}
Zulassungsbesitzer: ${f.besitzer ?? 'wird nachgereicht'}
Kilometerstand: ca. ${f.km_stand?.toLocaleString('de-AT') ?? 'unbekannt'}

Terminwunsch
${wuensche.join('\n')}

Abrechnung
${abrechnungstext(f, p.abrechnung, p.umfangUnklar, p.regeln)}

Bitte bestätigen Sie den Termin mit Datum, Uhrzeit und Kennzeichen an ${SERVICE_ADRESSE}.${GRUSS}`,
  };
}

export function infoMail(f: Fahrzeug, w: Kandidat, leistungen: Leistung[], k: Kontakt) {
  return {
    betreff: `Info: ${leistungstext(leistungen)} für ${f.kennzeichen}`,
    text: `Guten Tag ${k.name},

wir haben ${w.name} in ${w.ort} gebeten, sich bei Ihnen wegen ${leistungstext(leistungen)} für ${f.marke} ${f.modell} (${f.kennzeichen}) zu melden. Bitte stimmen Sie den Termin direkt mit der Werkstatt ab.

Bitte sagen Sie keine zusätzlichen Arbeiten zu und unterschreiben Sie keine Kostenübernahme, das klären wir.${GRUSS}`,
  };
}

export function leasingAnfrage(f: Fahrzeug, betreff: string, frage: string) {
  return {
    betreff: `${betreff} – Vertrag ${f.vertrag_nr}, ${f.kennzeichen}`,
    text: `Guten Tag,

wir betreuen den Fuhrpark von ${f.kunde}. Zum Vertrag ${f.vertrag_nr} (${f.kennzeichen}, ${f.marke} ${f.modell}) haben wir eine Frage:

${frage}

Eine kurze schriftliche Bestätigung genügt uns.${GRUSS}`,
  };
}

export function kundenRueckfrage(f: Fahrzeug, k: Kontakt, frage: string) {
  return {
    betreff: `Kurze Rückfrage zu ${f.kennzeichen}`,
    text: `Guten Tag ${k.name},

zu ${f.marke} ${f.modell} (${f.kennzeichen}) brauchen wir eine kurze Auskunft:

${frage}

Vielen Dank!${GRUSS}`,
  };
}
