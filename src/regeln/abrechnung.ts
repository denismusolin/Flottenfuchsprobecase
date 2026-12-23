import type { Db } from '../db/db.ts';
import type { Abrechnung, Abrechnungsart, Fahrzeug, Leistung } from '../typen.ts';

/**
 * Abrechnung hängt an Fahrzeug x Leistung. Rangfolge der Quellen:
 *   1. Leistungsumfang des Vertrags   2. belegte Ausnahme (Vertrag, Kundenmail)
 *   3. unbelegte Ausnahme             4. Standard pro Fahrzeug
 * Eine niedrigere Quelle überschreibt nie eine höhere, sie löst höchstens eine Rückfrage aus.
 */
export function bestimmeAbrechnung(db: Db, f: Fahrzeug, l: Leistung): Abrechnung {
  const a = db.eine<{ abrechnung: Abrechnungsart; quelle: string | null; belegt: number }>(
    'SELECT abrechnung, quelle, belegt FROM abrechnung_ausnahme WHERE fahrzeug_id = ? AND serviceart = ?', f.id, l.code);
  const quelle = a?.quelle ?? 'ohne Quelle';
  const fuhrpark = `Kunde (${f.kunde})`;

  if (l.enthalten === 'ja') {
    if (!a || a.abrechnung === 'Leasing') {
      return { art: 'Leasing', sicherheit: 'gesichert', begruendung: 'Die Leistung ist im Vertrag enthalten, also zahlt der Leasinggeber.', rueckfrage: null };
    }
    return {
      art: 'Leasing', sicherheit: 'vermutet',
      begruendung: `Laut Vertrag enthalten, daher Leasing. Die Ausnahmeliste sagt „${a.abrechnung}“ (${quelle}), das überschreibt den Vertrag nicht.`,
      rueckfrage: { mit: fuhrpark, text: `${l.bezeichnung} ist im Leasing enthalten. In unserer Liste steht „${a.abrechnung}“ (${quelle}). Wir rechnen über das Leasing ab, sonst würden Sie doppelt zahlen. Spricht etwas dagegen?` },
    };
  }

  if (l.enthalten === 'nein' && f.vertrag_id) {
    if (a && a.abrechnung !== 'Leasing') {
      return { art: a.abrechnung, sicherheit: a.belegt ? 'gesichert' : 'vermutet', begruendung: `Nicht im Vertrag enthalten. Ausnahmeliste: ${a.abrechnung} (${quelle}).`, rueckfrage: null };
    }
    return {
      art: null, sicherheit: 'fehlt',
      begruendung: 'Nicht im Vertrag enthalten, und es ist nicht hinterlegt, ob der Kunde direkt zahlt oder wir weiterverrechnen.',
      rueckfrage: { mit: fuhrpark, text: `${l.bezeichnung} ist nicht im Leasing enthalten. Soll die Werkstatt direkt an Sie verrechnen oder über Flottenfuchs?` },
    };
  }

  if (l.enthalten === 'nein') {
    const art = a?.abrechnung ?? f.standard_abrechnung;
    const widerspruch = a && f.standard_abrechnung && a.abrechnung !== f.standard_abrechnung;
    return {
      art, sicherheit: widerspruch ? 'vermutet' : art ? 'gesichert' : 'fehlt',
      begruendung: widerspruch
        ? `Kein Leasing. Standard „${f.standard_abrechnung}“ und Ausnahme „${a.abrechnung}“ (${quelle}) widersprechen sich. Die Ausnahme ist genauer und gilt vorläufig.`
        : `Kein Leasing. Hinterlegt: ${art ?? 'nichts'}.`,
      rueckfrage: widerspruch || !art
        ? { mit: fuhrpark, text: `Wer zahlt ${l.bezeichnung} für ${f.kennzeichen}? ${widerspruch ? `Hinterlegt sind „${f.standard_abrechnung}“ und „${a.abrechnung}“.` : 'Es ist nichts hinterlegt.'}` }
        : null,
    };
  }

  const art = a?.belegt && a.abrechnung !== 'Leasing' ? a.abrechnung : null;
  return {
    art, sicherheit: art ? 'vermutet' : 'fehlt',
    begruendung: art
      ? `Leistungsumfang ungeklärt. Eine belegte Quelle (${quelle}) spricht für „${art}“.`
      : 'Leistungsumfang ungeklärt, daher ist auch offen, wer zahlt.',
    rueckfrage: null,
  };
}
