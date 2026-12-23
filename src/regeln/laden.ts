import type { Db } from '../db/db.ts';
import type { Fahrzeug, Kontakt, Leistung, Sonderregel, Werkstatt } from '../typen.ts';

export function ladeFahrzeug(db: Db, id: string): Fahrzeug {
  const f = db.eine<Fahrzeug>(`
    SELECT f.*, k.name AS kunde, k.ansprech_kontakt_id, v.nr AS vertrag_nr, v.vertragsart, v.leasinggeber_id,
           l.name AS leasinggeber, l.firmenname AS leasing_firma, l.adresse AS leasing_adresse,
           z.fin, z.fin_gueltig, z.erstzulassung, z.besitzer, z.quelle AS zulassung_quelle
    FROM fahrzeug f
    JOIN kunde k ON k.id = f.kunde_id
    LEFT JOIN vertrag v ON v.id = f.vertrag_id
    LEFT JOIN leasinggeber l ON l.id = v.leasinggeber_id
    LEFT JOIN zulassung z ON z.fahrzeug_id = f.id
    WHERE f.id = ?`, id);
  if (!f) throw new Error(`Fahrzeug ${id} nicht gefunden`);
  return f;
}

export const ladeKontakt = (db: Db, id: string | null) =>
  id ? db.eine<Kontakt>('SELECT * FROM kontakt WHERE id = ?', id) ?? null : null;

export function ladeWerkstaetten(db: Db): Werkstatt[] {
  return db.alle<Omit<Werkstatt, 'marken'> & { marken: string | null }>(`
    SELECT w.*, (SELECT email FROM werkstatt_email e WHERE e.werkstatt_id = w.id ORDER BY bevorzugt DESC LIMIT 1) AS email
    FROM werkstatt w ORDER BY w.id`)
    .map(w => ({ ...w, marken: w.marken ? JSON.parse(w.marken) as string[] : null }));
}

export function ladeLeistung(db: Db, f: Fahrzeug, code: string): Leistung {
  const bezeichnung = db.eine<{ bezeichnung: string }>('SELECT bezeichnung FROM serviceart WHERE code = ?', code)!.bezeichnung;
  if (!f.vertrag_id) {
    return { code, bezeichnung, enthalten: 'nein', sicherheit: 'vermutet', begruendung: 'Kein Leasingvertrag vorhanden, Zulassungsbesitzer ist der Kunde.' };
  }
  const l = db.eine<Omit<Leistung, 'code' | 'bezeichnung'>>(
    'SELECT enthalten, sicherheit, begruendung FROM vertrag_leistung WHERE vertrag_id = ? AND serviceart = ?', f.vertrag_id, code)!;
  return { code, bezeichnung, enthalten: l.enthalten, sicherheit: l.sicherheit, begruendung: l.begruendung };
}

export const ladeSonderregeln = (db: Db, leasinggeberId: number | null) =>
  leasinggeberId ? db.alle<Sonderregel>("SELECT * FROM sonderregel WHERE leasinggeber_id = ? AND status = 'aktiv'", leasinggeberId) : [];
