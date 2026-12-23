// Freitext-Notizen: nur eindeutige Stichwörter, keine Interpretation. Was hier nicht erkannt wird,
// steht trotzdem in der Entscheidung und muss vom Menschen gelesen werden.
export interface Notiz {
  auchPickerl: boolean; vormittags: boolean; winterreifenUnklar: boolean; bremsen: boolean;
  ersatzwagen: boolean; dringend: boolean; wunschmonat: number | null; erkannt: string[];
}

const MONATE: [RegExp, number][] = [
  [/j[äa]n(ner|uar)/i, 1], [/feber|februar/i, 2], [/märz/i, 3], [/april/i, 4], [/\bmai\b/i, 5], [/juni/i, 6],
  [/juli/i, 7], [/august/i, 8], [/september/i, 9], [/oktober/i, 10], [/november/i, 11], [/dezember/i, 12],
];

export function leseNotiz(text: string, serviceart: string): Notiz {
  const n: Notiz = {
    auchPickerl: serviceart !== 'PICKERL' && /pickerl|§\s?57a/i.test(text),
    vormittags: /vormittag/i.test(text),
    winterreifenUnklar: serviceart === 'REIFEN' && /winterreifen/i.test(text) && /glaub|vielleicht|weiß nicht|unsicher/i.test(text),
    bremsen: /brems/i.test(text),
    ersatzwagen: /ersatz(auto|wagen|fahrzeug)/i.test(text),
    dringend: /dringend|sofort|asap/i.test(text),
    // "Lieber im Februar, Jänner ist eng": Wunsch ist der Monat nach "im", nicht irgendein Monat.
    wunschmonat: MONATE.find(([m]) => new RegExp(`\\b(im|ab|erst)\\s+(${m.source})`, 'i').test(text))?.[1] ?? null,
    erkannt: [],
  };
  if (n.auchPickerl) n.erkannt.push('Pickerl gleich miterledigen');
  if (n.vormittags) n.erkannt.push('Termin am Vormittag');
  if (n.winterreifenUnklar) n.erkannt.push('Lagerort der Winterreifen unsicher');
  if (n.bremsen) n.erkannt.push('Bremsen auffällig: Sicherheit');
  if (n.ersatzwagen) n.erkannt.push('Ersatzwagen gewünscht');
  if (n.dringend) n.erkannt.push('dringend');
  if (n.wunschmonat) n.erkannt.push(`Wunschmonat ${String(n.wunschmonat).padStart(2, '0')}`);
  return n;
}
