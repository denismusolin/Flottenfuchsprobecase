// Erzeugt die Abgabedateien aus dem echten Stand: ergebnisse/*.csv und zwei Dokumente.
//   npm run bericht
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { neueDb } from './import/importieren.ts';
import { alleAntworten, alleEntscheiden } from './dienst.ts';
import { alleAnfragen, befunde, matrix, posteingang } from './stand.ts';
import { anzeigen } from './kalender.ts';

type Wert = string | number | null | undefined;
/** Mit BOM und Strichpunkt, damit Excel Umlaute und Spalten richtig öffnet. */
const csv = (kopf: string[], zeilen: Wert[][]) => '\uFEFF' + [kopf, ...zeilen].map(z => z.map(w => {
  const s = String(w ?? '');
  return /[;"\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}).join(';')).join('\n') + '\n';
const zelle = (s: string) => s.replaceAll('|', '\\|').replaceAll('\n', ' ');
const tabelle = (kopf: string[], zeilen: string[][]) => [kopf, kopf.map(() => '---'), ...zeilen].map(z => `| ${z.map(zelle).join(' | ')} |`).join('\n');
const liste = (json: string | null) => (json ? (JSON.parse(json) as string[]).join(', ') : 'alle');
const ERZEUGT = '<!-- Erzeugt mit „npm run bericht“, bitte nicht von Hand ändern. -->\n\n';

export function dateien(): Map<string, string> {
  const db = neueDb();
  alleEntscheiden(db);
  const vorher = alleAnfragen(db);
  const aus = new Map<string, string>();

  aus.set('ergebnisse/freigabe_matrix.csv', csv(
    ['leasinggeber', 'werkstatt_id', 'werkstatt', 'plz', 'ort', 'serviceart', 'fremdcode', 'marken', 'gueltig_von', 'gueltig_bis', 'sicherheit', 'quelle', 'hinweis'],
    matrix(db).map(m => [m.leasinggeber, m.werkstatt_id, m.werkstatt, m.plz, m.ort, m.serviceart ?? 'keine Entsprechung', m.fremdcode, liste(m.marken), m.gueltig_von, m.gueltig_bis, m.sicherheit, m.quelle, m.hinweis])));

  aus.set('ergebnisse/leistungspakete.csv', csv(
    ['leasinggeber', 'paket_code', 'paket_name', 'stand', 'originaltext', 'serviceart', 'enthalten', 'grundlage'],
    db.alle<Record<string, Wert>>(`SELECT l.name AS lg, p.code, p.name, p.stand, p.originaltext, pl.serviceart, pl.enthalten, pl.hinweis
      FROM paket_leistung pl JOIN paket p ON p.id = pl.paket_id JOIN leasinggeber l ON l.id = p.leasinggeber_id ORDER BY p.id, pl.serviceart`).map(z => Object.values(z))));

  aus.set('ergebnisse/vertraege_leistungen.csv', csv(
    ['vertrag', 'leasinggeber', 'vertragsart', 'kennzeichen', 'paket', 'serviceart', 'laut_paket', 'laut_einzelangabe', 'enthalten', 'sicherheit', 'begruendung'],
    db.alle<Record<string, Wert>>(`SELECT v.nr, l.name AS lg, v.vertragsart, f.kennzeichen, coalesce(p.code, p.name) AS paket, vl.serviceart, vl.laut_paket, vl.laut_einzelangabe, vl.enthalten, vl.sicherheit, vl.begruendung
      FROM vertrag_leistung vl JOIN vertrag v ON v.id = vl.vertrag_id JOIN leasinggeber l ON l.id = v.leasinggeber_id LEFT JOIN paket p ON p.id = v.paket_id
      LEFT JOIN fahrzeug f ON f.vertrag_id = v.id ORDER BY v.nr, vl.serviceart`).map(z => Object.values(z))));

  aus.set('ergebnisse/fahrzeuge.csv', csv(
    ['fahrzeug_id', 'zusammengefuehrt_aus', 'kennzeichen', 'marke', 'modell', 'kunde', 'plz', 'ort', 'leasinggeber', 'vertrag', 'fahrer', 'km_stand', 'service_faellig', 'pickerl_faellig',
      'fin', 'fin_gueltig', 'erstzulassung', 'zulassungsbesitzer', 'zulassung_quelle', 'standard_abrechnung', 'ausnahmen_abrechnung'],
    db.alle<Record<string, Wert>>(`SELECT f.id, f.zusammengefuehrt_aus, f.kennzeichen, f.marke, f.modell, k.name AS kunde, f.plz, f.ort, l.name AS lg, v.nr, ko.name AS fahrer, f.km_stand, f.service_faellig, f.pickerl_faellig,
      z.fin, CASE z.fin_gueltig WHEN 1 THEN 'ja' WHEN 0 THEN 'nein' END AS ok, z.erstzulassung, z.besitzer, z.quelle, f.standard_abrechnung,
      (SELECT group_concat(a.serviceart || ': ' || a.abrechnung || ' (' || coalesce(a.quelle, 'ohne Quelle') || ')', '; ') FROM abrechnung_ausnahme a WHERE a.fahrzeug_id = f.id) AS ausnahmen
      FROM fahrzeug f JOIN kunde k ON k.id = f.kunde_id LEFT JOIN vertrag v ON v.id = f.vertrag_id LEFT JOIN leasinggeber l ON l.id = v.leasinggeber_id
      LEFT JOIN kontakt ko ON ko.id = f.fahrer_id LEFT JOIN zulassung z ON z.fahrzeug_id = f.id ORDER BY f.id`).map(z => Object.values(z))));

  const b = befunde(db);
  const TITEL: Record<string, string> = { offen: 'Offen, jemand muss nachfragen', manuell: 'Von einem Menschen ausgelegt (konfig/auslegung.json)', automatisch: 'Automatisch bereinigt' };
  aus.set('docs/bereinigungsprotokoll.md', `# Bereinigungsprotokoll\n\n${ERZEUGT}Rohdaten in \`daten/\` bleiben unverändert. Was unklar ist, bleibt als unklar markiert.\n` +
    Object.entries(TITEL).map(([k, t]) => { const z = b.filter(x => x.behandlung === k); return `\n## ${t} (${z.length})\n\n${tabelle(['Bereich', 'Betrifft', 'Befund', 'Umgang'], z.map(x => [x.bereich, x.bezug, x.beschreibung, x.massnahme]))}\n`; }).join(''));

  alleAntworten(db);
  const nachher = new Map(alleAnfragen(db).map(a => [a.id, a]));
  const zeile = (a: (typeof vorher)[number]) => {
    const e = a.entscheidung;
    return {
      anfrage: a.id, fahrzeug: `${a.fahrzeug.kennzeichen}, ${a.fahrzeug.marke} ${a.fahrzeug.modell}`, leistung: e.leistungen.map(l => l.bezeichnung).join(' + '),
      vertrag: a.fahrzeug.vertrag_id ? e.leistungen[0]!.enthalten : 'nein (kein Leasing)',
      abrechnung: e.abrechnung.art ? `${e.abrechnung.art}${e.abrechnung.sicherheit === 'gesichert' ? '' : ' (vermutet)'}` : 'offen',
      werkstatt: e.werkstatt ? `${e.werkstatt.name}, ${e.werkstatt.ort}` : `Keine. ${e.keineWerkstattGrund}`,
      kontakt: `${e.kontakt.person.name} (${e.kontakt.person.kanal})`,
      begruendung: [e.leistungen[0]!.begruendung, e.abrechnung.begruendung, ...(e.werkstatt ? [`Werkstatt: ${[...e.werkstatt.gruende, ...e.werkstatt.vorbehalt].join(', ')}.`] : []), e.kontakt.begruendung].join(' '),
      schritt: e.naechsterSchritt,
    };
  };
  const SPALTEN = ['Anfrage', 'Fahrzeug', 'Leistung', 'Im Vertrag', 'Abrechnung', 'Werkstatt', 'Kontakt', 'Begründung', 'Nächster Schritt'];
  aus.set('ergebnisse/anfragen.csv', csv(SPALTEN, vorher.map(a => Object.values(zeile(a)))));

  const antworten = posteingang(db).flatMap(n => n.auswertung.map(x => ({ n, x })));
  const terminText = (a: (typeof vorher)[number]) => a.termin ? `${anzeigen(a.termin.datum)}${a.termin.uhrzeit ? `, ${a.termin.uhrzeit}` : ''} (${a.termin.status === 'bestaetigt' ? 'bestätigt' : 'vorläufig'})` : 'kein Termin';
  aus.set('docs/anfragen.md', `# Die neun Anfragen\n\n${ERZEUGT}Stand 30.11.2026, vor den Antworten. Dieselbe Tabelle für Excel: \`ergebnisse/anfragen.csv\`.\n\n` +
    tabelle(SPALTEN, vorher.map(a => Object.values(zeile(a)))) +
    `\n\n## Nach den zehn Antworten (10.12.2026)\n\n${tabelle(['Anfrage', 'Termin', 'Nächster Schritt', 'Offene Aufgaben'], vorher.map(a => { const n = nachher.get(a.id)!; const o = n.aufgaben.filter(x => x.status === 'offen'); return [`${a.id} ${a.fahrzeug.kennzeichen}`, terminText(n), n.naechsterSchritt, o.map(x => x.titel).join('; ') || 'keine']; }))}\n` +
    `\n## Wie die Antworten zugeordnet wurden\n\n${tabelle(['Eingang', 'Datei', 'Anfrage', 'Einstufung', 'Ergebnis', 'Zugeordnet über'], antworten.map(({ n, x }) => [`${anzeigen(n.zeitpunkt)} ${n.zeitpunkt.slice(11)}`, n.datei ?? '', x.anfrage ?? 'offen', x.klasse, x.ergebnis.join(' '), x.zuordnung.signale.join('; ')]))}\n`);

  // Eine vollständige Mail pro Anfrage zum Nachlesen
  aus.set('docs/mailentwuerfe.md', `# Mailentwürfe vom 30.11.2026\n\n${ERZEUGT}Alle Entwürfe warten auf Freigabe, versendet wird nichts.\n` +
    vorher.map(a => `\n## ${a.id} ${a.fahrzeug.kennzeichen}\n` + a.nachrichten.map(n => `\n**${n.art}** an ${n.an}${n.cc ? `, CC ${n.cc}` : ''}  \nBetreff: ${n.betreff}\n\n\`\`\`text\n${n.text}\n\`\`\`\n`).join('')).join(''));
  return aus;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [pfad, inhalt] of dateien()) { writeFileSync(new URL(`../${pfad}`, import.meta.url), inhalt); console.log(pfad); }
}
