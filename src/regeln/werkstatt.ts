import type { Db } from '../db/db.ts';
import type { Fahrzeug, Kandidat, Leistung, Werkstatt } from '../typen.ts';
import { anzeigen } from '../kalender.ts';
import { auslegung } from '../import/importieren.ts';
import { ladeWerkstaetten } from './laden.ts';

export type Weg = 'leasing' | 'eigene_liste' | 'beides';

interface FreigabeZeile {
  leasinggeber_id: number; werkstatt_id: string; serviceart: string; marken: string | null;
  gueltig_von: string | null; gueltig_bis: string | null; sicherheit: string; quelle: string; hinweis: string | null;
}

export const regionVon = (plz: string) =>
  Object.entries(auslegung.regionen).find(([, praefixe]) => praefixe.some(p => plz.startsWith(p)))?.[0] ?? null;

/**
 * Bewertet jede Werkstatt und sagt bei jeder, warum sie geeignet ist oder nicht.
 *  - leasing:       Freigabe des Leasinggebers für JEDE Leistung ist Pflicht.
 *  - eigene_liste:  unsere Werkstattliste, keine Leasing-Freigabe nötig.
 *  - beides:        Umfang ungeklärt, daher muss die Werkstatt in beiden Fällen passen.
 */
export function bewerteWerkstaetten(db: Db, f: Fahrzeug, leistungen: Pick<Leistung, 'code' | 'bezeichnung'>[], weg: Weg, heute: string, zieldatum: string): Kandidat[] {
  const freigaben = db.alle<FreigabeZeile>('SELECT * FROM freigabe WHERE serviceart IS NOT NULL');
  const region = regionVon(f.plz);
  return ladeWerkstaetten(db).map(w => bewerte(w, f, leistungen, weg, heute, zieldatum, freigaben, region))
    .sort((a, b) => Number(b.geeignet) - Number(a.geeignet) || b.punkte - a.punkte || a.ausschluss.length - b.ausschluss.length || a.id.localeCompare(b.id));
}

function bewerte(w: Werkstatt, f: Fahrzeug, leistungen: Pick<Leistung, 'code' | 'bezeichnung'>[], weg: Weg, heute: string, zieldatum: string, freigaben: FreigabeZeile[], region: string | null): Kandidat {
  const k: Kandidat = { id: w.id, name: w.name, plz: w.plz, ort: w.ort, email: w.email, telefon: w.telefon, geeignet: false, punkte: 0, gruende: [], ausschluss: [], vorbehalt: [] };

  if (!region || regionVon(w.plz) !== region) k.ausschluss.push(`nicht in der Region ${region ?? f.ort}`);
  else if (w.plz === f.plz) { k.punkte += 30; k.gruende.push(`gleiche PLZ wie der Standort (${w.plz})`); }
  else { k.punkte += 10; k.gruende.push(`in der Region ${region}`); }

  if (weg !== 'eigene_liste') {
    for (const { code, bezeichnung } of leistungen) {
      const zeilen = freigaben.filter(z => z.leasinggeber_id === f.leasinggeber_id && z.werkstatt_id === w.id && z.serviceart === code);
      if (!zeilen.length) { k.ausschluss.push(`keine Freigabe von ${f.leasinggeber} für ${bezeichnung}`); continue; }
      const marke = zeilen.filter(z => !z.marken || (JSON.parse(z.marken) as string[]).includes(f.marke));
      if (!marke.length) { k.ausschluss.push(`Freigabe von ${f.leasinggeber} für ${bezeichnung} gilt nicht für ${f.marke}`); continue; }
      // Gültig muss die Freigabe bei der Anfrage UND am Zieldatum sein.
      const gueltig = marke.find(z => [heute, zieldatum].every(t => (!z.gueltig_von || z.gueltig_von <= t) && (!z.gueltig_bis || z.gueltig_bis >= t)));
      if (!gueltig) {
        const z = marke[0]!;
        k.ausschluss.push(z.gueltig_von && z.gueltig_von > heute
          ? `Freigabe für ${bezeichnung} gilt erst ab ${anzeigen(z.gueltig_von, false)}`
          : `Freigabe für ${bezeichnung} ${z.gueltig_bis! < heute ? 'abgelaufen' : 'endet'} am ${anzeigen(z.gueltig_bis!, false)}${z.gueltig_bis! < heute ? '' : `, Zieldatum ist ${anzeigen(zieldatum, false)}`}`);
        continue;
      }
      k.gruende.push(`Freigabe ${f.leasinggeber} für ${bezeichnung}${gueltig.gueltig_bis ? ` bis ${anzeigen(gueltig.gueltig_bis, false)}` : ' ohne Ablaufdatum'}`);
      if (gueltig.sicherheit !== 'gesichert') k.vorbehalt.push(gueltig.hinweis ?? 'Freigabe nur vermutet');
    }
  }

  if (weg !== 'leasing') {
    // Unsere Liste nennt keine Leistungen. Beleg ist, dass irgendein Leasinggeber sie dort freigegeben hat.
    for (const { code, bezeichnung } of leistungen) {
      if (freigaben.some(z => z.werkstatt_id === w.id && z.serviceart === code)) k.gruende.push(`bietet ${bezeichnung} an (laut Freigabelisten)`);
      else k.ausschluss.push(`kein Beleg, dass sie ${bezeichnung} anbietet`);
    }
    if (w.marken && !w.marken.includes(f.marke)) {
      if (w.marken_sicherheit === 'vermutet') k.vorbehalt.push(`${f.marke} steht nicht in unserer Markenliste, die Werkstatt macht laut eigener Aussage aber Fremdmarken`);
      else k.ausschluss.push(`macht laut unserer Liste kein ${f.marke}`);
    }
  }

  if (w.email) k.punkte += 5;
  else k.vorbehalt.push('keine Mailadresse, nur telefonisch erreichbar');
  k.punkte -= k.vorbehalt.length * 3;
  k.geeignet = !k.ausschluss.length;
  return k;
}
