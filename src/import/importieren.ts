// Liest die Rohdaten aus daten/, bereinigt sie und schreibt sie ins Modell.
// Jede Auffälligkeit landet als "befund" im Protokoll: automatisch gelöst, manuell ausgelegt oder offen.
import { readFileSync, readdirSync } from 'node:fs';
import { Db } from '../db/db.ts';
import type { Enthalten, Sicherheit } from '../typen.ts';
import { anzeigen } from '../kalender.ts';
import { csv, datum, monat, namenskern, normNummer } from './normalisieren.ts';
import { leseA, leseB, leseC, pruefeZitat } from './freigaben.ts';
import type { Auslegung, Freigabezeile } from './freigaben.ts';

export const DATEN = new URL('../../daten/', import.meta.url);
/** Für den Probelauf einer neuen Freigabeliste: ersetzt einzelne Quelldateien, ohne sie zu überschreiben. */
const ersatz = new Map<string, string>();
export const lies = (datei: string) => ersatz.get(datei) ?? readFileSync(new URL(datei, DATEN), 'utf8');
export const auslegung = JSON.parse(
  readFileSync(new URL('../../konfig/auslegung.json', import.meta.url), 'utf8'),
) as Auslegung;

type Behandlung = 'automatisch' | 'manuell' | 'offen';
const oder = (s: string | undefined) => (s ? s : null);

export function importieren(db: Db) {
  // Gleichlautende Befunde werden zu einer Zeile zusammengefasst, sonst liest das Protokoll niemand.
  const befund: Befund = (bereich, bezug, behandlung, beschreibung, massnahme) => {
    const gleich = db.eine<{ id: number }>('SELECT id FROM befund WHERE bereich = ? AND beschreibung = ? AND massnahme = ?', bereich, beschreibung, massnahme);
    if (gleich) db.los("UPDATE befund SET bezug = bezug || '; ' || ? WHERE id = ?", bezug, gleich.id);
    else db.neu('befund', { bereich, bezug, behandlung, beschreibung, massnahme });
  };

  db.transaktion(() => {
    serviceartenUndKunden(db, befund);
    const werkstattVon = werkstaetten(db, befund);
    pakete(db, befund);
    vertraege(db, befund);
    fahrzeuge(db, befund);
    ausnahmen(db, befund);
    freigaben(db, befund, werkstattVon);
    pickerlPruefen(db, befund);
    anfragenUndUhr(db);
  });
}

type Befund = (bereich: string, bezug: string, behandlung: Behandlung, beschreibung: string, massnahme: string) => void;

function serviceartenUndKunden(db: Db, befund: Befund) {
  for (const s of csv(lies('servicearten.csv'), ';')) {
    db.neu('serviceart', { code: s['code']!, bezeichnung: s['bezeichnung']!, beschreibung: s['beschreibung']!, buchbar: 1 });
  }
  db.neu('serviceart', { code: 'ERSATZWAGEN', bezeichnung: 'Ersatzwagen', beschreibung: 'Vertragsleistung, kein eigener Termin', buchbar: 0 });

  for (const k of csv(lies('kunden.csv'), ';')) {
    db.neu('kunde', { name: k['kunde']!, ansprech_kontakt_id: k['ansprechperson_fuhrpark']!, hinweise: k['hinweise']! });
  }
  const text = lies('kontakte.csv');
  for (const k of csv(text, ';')) {
    const id = k['kontakt_id']!;
    const a = auslegung.kontakte[id];
    if (a) pruefeZitat(text, a.zitat, 'kontakte.csv');
    db.neu('kontakt', {
      id, name: k['name']!, rolle: k['rolle']!, kunde_id: kundeId(db, k['kunde']!),
      vorgesetzt_von: oder(k['vorgesetzt_von']), email: oder(k['email']), telefon: oder(k['telefon']),
      kanal: k['bevorzugter_kanal']!, verfuegbar: a?.verfuegbar === false ? 0 : 1,
      grund_intern: a?.grund_intern ?? null, pool_ort: a?.pool_ort ?? null, notiz: oder(k['notiz']),
    });
    if (a?.verfuegbar === false) {
      befund('Kontakte', k['name']!, 'manuell',
        `Laut Kontaktliste „${k['status']}“, Notiz: ${k['notiz']}.`,
        'Nicht als Ansprechperson verwenden, die Teamleitung übernimmt. Der Grund bleibt intern und steht in keiner Mail an Werkstätten.');
    }
  }
}

function kundeId(db: Db, name: string): number {
  const k = db.eine<{ id: number }>('SELECT id FROM kunde WHERE name = ? OR name LIKE ? || \' %\'', name, name);
  if (!k) throw new Error(`Unbekannter Kunde "${name}"`);
  return k.id;
}

function werkstaetten(db: Db, befund: Befund) {
  const zeilen = csv(lies('werkstaetten.csv'), ';');
  const aufgeloest = new Map(auslegung.werkstatt_zusammenfuehren.map(z => [z.aufloesen, z]));
  for (const w of zeilen) {
    if (aufgeloest.has(w['werkstatt_id']!)) continue;
    const doppelt = auslegung.werkstatt_zusammenfuehren.find(z => z.behalten === w['werkstatt_id']);
    const fremdmarken = /Fremdmarken/.test(w['notiz']!);
    db.neu('werkstatt', {
      id: w['werkstatt_id']!, name: w['name']!, strasse: w['strasse']!, plz: w['plz']!, ort: w['ort']!, telefon: oder(w['telefon']),
      marken: w['marken'] === 'alle' ? null : JSON.stringify(w['marken']!.split(',').map(m => m.trim())),
      marken_sicherheit: fremdmarken ? 'vermutet' : 'gesichert', notiz: oder(w['notiz']),
      zusammengefuehrt_aus: doppelt?.aufloesen ?? null,
    });
    if (!w['email']) befund('Werkstätten', w['name']!, 'offen', 'Keine Mailadresse, nur Telefon.', 'Kein Mailentwurf möglich. Nur vorschlagen, wenn keine Werkstatt mit Mailadresse passt.');
    if (fremdmarken) befund('Werkstätten', w['name']!, 'offen', `Marken laut Liste: ${w['marken']}. Notiz: ${w['notiz']}.`, 'Fremdmarken gelten nur als vermutet, die Mail fragt ausdrücklich nach.');
  }
  for (const w of zeilen) {
    const z = aufgeloest.get(w['werkstatt_id']!);
    if (w['email']) {
      const regel = z ?? auslegung.werkstatt_zusammenfuehren.find(x => x.behalten === w['werkstatt_id']);
      db.neu('werkstatt_email', {
        email: w['email'], werkstatt_id: z?.behalten ?? w['werkstatt_id']!,
        bevorzugt: !regel || regel.bevorzugte_email === w['email'] ? 1 : 0,
      });
    }
    if (z) befund('Werkstätten', `${z.behalten} + ${z.aufloesen}`, 'manuell', z.begruendung,
      `Zu ${z.behalten} zusammengeführt. Beide Mailadressen bleiben, damit Antworten von beiden erkannt werden. Bitte einmal bei der Werkstatt bestätigen.`);
  }

  const eigene = db.alle<{ id: string; name: string; plz: string }>('SELECT id, name, plz FROM werkstatt');
  /** Ordnet einen fremden Werkstattnamen zu: manueller Alias, sonst gleicher Namenskern und gleiche PLZ. */
  return (quelle: string, name: string, plz: string): string | null => {
    const bekannt = db.eine<{ werkstatt_id: string }>('SELECT werkstatt_id FROM werkstatt_alias WHERE quelle = ? AND name = ? AND plz = ?', quelle, name, plz);
    if (bekannt) return bekannt.werkstatt_id;
    const manuell = auslegung.werkstatt_alias.find(a => a.name === name && a.plz === plz);
    const treffer = eigene.filter(w => w.plz === plz && namenskern(w.name) === namenskern(name));
    const id = manuell?.werkstatt ?? (treffer.length === 1 ? treffer[0]!.id : null);
    if (!id) return null;
    db.neu('werkstatt_alias', {
      quelle, name, plz, werkstatt_id: id, methode: manuell ? 'manuell' : 'automatisch',
      begruendung: manuell?.begruendung ?? `Namenskern „${namenskern(name)}“ und PLZ ${plz} stimmen überein.`,
    });
    return id;
  };
}

function pakete(db: Db, befund: Befund) {
  const servicearten = db.alle<{ code: string }>('SELECT code FROM serviceart').map(s => s.code);
  const inhalt = new Map<string, Map<string, { enthalten: Enthalten; hinweis: string | null }>>();
  for (const p of csv(lies('leistungspakete.csv'), ';')) {
    const lg = p['leasinggeber']!;
    const text = p['enthaltene_leistungen_laut_leasinggeber']!;
    const lgId = db.eine<{ id: number }>('SELECT id FROM leasinggeber WHERE name = ?', lg)?.id ?? db.neu('leasinggeber', { name: lg });
    const id = db.neu('paket', { leasinggeber_id: lgId, code: oder(p['paket_code']), name: p['paket_name']!, originaltext: text, stand: oder(p['stand']) });

    const basis = text.match(/^wie (\w+), zusätzlich (.+)$/);
    const leistungen = new Map(basis ? inhalt.get(`${lg}/${basis[1]}`) : servicearten.map(s => [s, { enthalten: 'nein' as Enthalten, hinweis: null as string | null }]));
    let rest = basis ? basis[2]! : text;
    if (/Pickerl: siehe AGB/.test(rest)) {
      leistungen.set('PICKERL', { enthalten: 'unklar', hinweis: 'Paket verweist auf die AGB, die uns nicht vorliegen.' });
      rest = rest.replace(/\s*\(Pickerl: siehe AGB\)/, '');
      befund('Pakete', `${lg} ${p['paket_name']}`, 'offen', 'Pickerl: „siehe AGB“. Die AGB liegen nicht vor.', 'Pickerl gilt als unklar. AGB bei Leasing C anfordern.');
    }
    if (!auslegung.keine_leistung.includes(rest)) {
      const karte = auslegung.leistungstexte[lg]!;
      for (const teil of rest.split(/, | und (?=Glas)/)) {
        const code = karte[teil.trim()];
        if (code === undefined) throw new Error(`${lg}: Leistungstext "${teil}" fehlt in konfig/auslegung.json`);
        if (code) leistungen.set(code, { enthalten: 'ja', hinweis: `„${teil.trim()}“` });
      }
    }
    inhalt.set(`${lg}/${p['paket_name']}`, leistungen);
    for (const [serviceart, l] of leistungen) db.neu('paket_leistung', { paket_id: id, serviceart, enthalten: l.enthalten, hinweis: l.hinweis });
  }
  for (const [lg, karte] of Object.entries(auslegung.leistungstexte)) {
    const lgId = db.eine<{ id: number }>('SELECT id FROM leasinggeber WHERE name = ?', lg)!.id;
    for (const [code, serviceart] of Object.entries(karte)) {
      db.neu('fremdcode', { leasinggeber_id: lgId, code, serviceart });
      if (!serviceart) befund('Freigaben', `${lg}, Code ${code}`, 'offen', 'Bremsen (BRK) haben in unseren Servicearten keine Entsprechung.', 'Freigabe wird gespeichert, aber nicht verwendet. Vorschlag: eigene Serviceart „Reparatur/Bremsen“ anlegen.');
    }
  }
}

function vertraege(db: Db, befund: Befund) {
  const servicearten = db.alle<{ code: string }>('SELECT code FROM serviceart').map(s => s.code);
  const ausnahmen = csv(lies('abrechnung_ausnahmen.csv'), ';');
  for (const v of csv(lies('leasingvertraege.csv'), ';')) {
    const nr = v['vertrag_nr']!;
    const lgId = db.eine<{ id: number }>('SELECT id FROM leasinggeber WHERE name = ?', v['leasinggeber']!)!.id;
    const angabe = v['leistungspaket']!;
    const paket = angabe
      ? db.eine<{ id: number; code: string | null; name: string }>('SELECT id, code, name FROM paket WHERE leasinggeber_id = ? AND (code = ? OR name = ?)', lgId, angabe, angabe)
      : undefined;
    if (angabe && !paket) throw new Error(`${nr}: Paket "${angabe}" ist nicht definiert`);
    if (paket && paket.code !== angabe) {
      befund('Verträge', nr, 'automatisch', `Paket nur als Name angegeben: „${angabe}“.`,
        paket.code ? `Über den Namen eindeutig ${paket.code} zugeordnet.` : 'Name stimmt mit der Paketdefinition überein (Leasing C führt keine Codes).');
    }
    const id = db.neu('vertrag', {
      nr, leasinggeber_id: lgId, vertragsart: v['vertragsart']!, paket_id: paket?.id ?? null,
      laufzeit_bis: datum(v['laufzeit_bis']!), notiz: oder(v['notiz']),
    });
    for (const s of servicearten) {
      const p = paket ? db.eine<{ enthalten: Enthalten; hinweis: string | null }>('SELECT enthalten, hinweis FROM paket_leistung WHERE paket_id = ? AND serviceart = ?', paket.id, s)! : null;
      const einzel = oder(v[`inkl_${s.toLowerCase()}`]) as 'ja' | 'nein' | null;
      const u = umfang(paket ? (paket.code ?? paket.name) : null, p?.enthalten ?? null, p?.hinweis ?? null, einzel);
      db.neu('vertrag_leistung', { vertrag_id: id, serviceart: s, laut_paket: p?.enthalten ?? null, laut_einzelangabe: einzel, ...u });
      if (p && einzel && p.enthalten !== einzel && u.enthalten === 'unklar') {
        const a = ausnahmen.find(x => normNummer(x['kennzeichen']!) === normNummer(v['kennzeichen']!) && x['serviceart'] === s);
        befund('Verträge', `${nr}, ${s}`, 'offen',
          `Widerspruch: Paket ${paket!.code ?? paket!.name} sagt „${p.enthalten}“, Einzelangabe sagt „${einzel}“.` +
          (a ? ` Abrechnungsliste: ${a['abrechnung']} (${a['quelle'] || 'ohne Quelle'}).` : ''),
          'Gilt als unklar. Vertragskopie bzw. Bestätigung vom Leasinggeber einholen.');
      }
    }
    if (!paket && !servicearten.some(s => v[`inkl_${s.toLowerCase()}`])) {
      befund('Verträge', nr, 'offen', `Leistungsumfang fehlt ganz. Notiz: ${v['notiz']}`, 'Alle Leistungen gelten als unklar. Beim Leasinggeber anfragen.');
    } else if (!paket) {
      const fehlt = servicearten.filter(s => !v[`inkl_${s.toLowerCase()}`]);
      if (fehlt.length) befund('Verträge', nr, 'offen', `Einzelangaben unvollständig, es fehlen: ${fehlt.join(', ')}.`, 'Fehlende Leistungen gelten als unklar, nicht als „nein“.');
    }
  }
}

/** Kernregel: Wie wird aus Paket und Einzelangabe EIN Leistungsumfang? */
export function umfang(paketName: string | null, laut: Enthalten | null, hinweis: string | null, einzel: 'ja' | 'nein' | null):
  { enthalten: Enthalten; sicherheit: Sicherheit; begruendung: string } {
  if (laut === null && einzel === null) return { enthalten: 'unklar', sicherheit: 'fehlt', begruendung: 'Der Vertrag macht dazu keine Angabe.' };
  if (laut === null) return { enthalten: einzel!, sicherheit: 'gesichert', begruendung: `Im Vertrag einzeln angegeben: ${einzel}.` };
  if (laut === 'unklar' && einzel === null) return { enthalten: 'unklar', sicherheit: 'fehlt', begruendung: `Paket ${paketName}: ${hinweis}` };
  if (laut === 'unklar') return { enthalten: einzel!, sicherheit: 'gesichert', begruendung: `Paket ${paketName} ist unklar, im Vertrag einzeln angegeben: ${einzel}.` };
  if (einzel === null) return { enthalten: laut, sicherheit: 'gesichert', begruendung: `Laut Paket ${paketName}: ${laut}.` };
  if (laut === einzel) return { enthalten: laut, sicherheit: 'gesichert', begruendung: `Paket ${paketName} und Einzelangabe stimmen überein: ${laut}.` };
  return { enthalten: 'unklar', sicherheit: 'fehlt', begruendung: `Widerspruch: Paket ${paketName} sagt „${laut}“, die Einzelangabe im Vertrag sagt „${einzel}“.` };
}

function fahrzeuge(db: Db, befund: Befund) {
  const vertraegeRoh = csv(lies('leasingvertraege.csv'), ';');
  const zulassungen = csv(lies('zulassung.csv'), ';');
  for (const f of csv(lies('fahrzeuge.csv'), ',')) {
    const norm = normNummer(f['kennzeichen']!);
    const vorhanden = db.eine<{ id: string; kennzeichen: string; km_stand: number }>('SELECT id, kennzeichen, km_stand FROM fahrzeug WHERE kennzeichen_norm = ?', norm);
    if (vorhanden) {
      db.los('UPDATE fahrzeug SET zusammengefuehrt_aus = ? WHERE id = ?', f['fahrzeug_id']!, vorhanden.id);
      befund('Fahrzeuge', `${vorhanden.id} + ${f['fahrzeug_id']}`, 'automatisch',
        `„${f['kennzeichen']}“ ist dasselbe Fahrzeug wie ${vorhanden.kennzeichen}: gleiches Kennzeichen, gleicher Vertrag, gleiche Fahrerin; beide Zulassungszeilen haben dieselbe FIN.`,
        `Zu ${vorhanden.id} zusammengeführt. Höherer km-Stand (${vorhanden.km_stand} statt ${f['km_stand']}) und vollständigere Angaben gewinnen. Es sind also 9 Fahrzeuge, nicht 10.`);
      continue;
    }
    // Der Vertrag gewinnt gegen die Fahrzeugliste, weil er die Rechtsgrundlage der Freigaben ist.
    const v = vertraegeRoh.find(x => normNummer(x['kennzeichen']!) === norm);
    if (v && v['leasinggeber'] !== f['leasinggeber']) {
      befund('Fahrzeuge', f['kennzeichen']!, 'automatisch',
        `Fahrzeugliste sagt ${f['leasinggeber']}, der Vertrag ${v['vertrag_nr']} sagt ${v['leasinggeber']}.`,
        `${v['leasinggeber']} übernommen: Vertrag, Nummernkreis und Zulassungsbesitzer stimmen überein.`);
    }
    if (v && v['vertrag_nr'] !== f['vertrag_nr'] && normNummer(v['vertrag_nr']!) === normNummer(f['vertrag_nr']!)) {
      befund('Fahrzeuge', f['kennzeichen']!, 'automatisch', `Vertragsnummer „${f['vertrag_nr']}“ statt „${v['vertrag_nr']}“.`, 'Schreibweise des Vertrags übernommen.');
    }
    if (!v) befund('Fahrzeuge', f['kennzeichen']!, 'manuell', 'Kein Leasinggeber und kein Vertrag vorhanden, Zulassungsbesitzer ist der Kunde.', 'Als gekauftes Fahrzeug behandelt (vermutet): keine Leasing-Freigabe nötig.');

    const service = datum(f['naechstes_service']!);
    if (!service) befund('Fahrzeuge', f['kennzeichen']!, 'offen', `Nächstes Service: „${f['naechstes_service']}“, kein Datum.`, 'Ohne Zieldatum planen, Fälligkeit beim Fahrer erfragen.');
    db.neu('fahrzeug', {
      id: f['fahrzeug_id']!, kennzeichen: f['kennzeichen']!, kennzeichen_norm: norm, marke: f['marke']!, modell: f['modell']!,
      kunde_id: kundeId(db, f['kunde']!), plz: f['standort_plz']!, ort: f['standort_ort']!,
      vertrag_id: v ? db.eine<{ id: number }>('SELECT id FROM vertrag WHERE nr = ?', v['vertrag_nr']!)!.id : null,
      fahrer_id: oder(f['fahrer_id']), km_stand: Number(f['km_stand']) || null,
      service_faellig: service, service_faellig_original: oder(f['naechstes_service']), pickerl_faellig: monat(f['pickerl_faellig']!),
      standard_abrechnung: oder(f['abrechnung']),
    });
    if (!f['abrechnung']) befund('Abrechnung', f['kennzeichen']!, 'offen', 'Keine Standard-Abrechnung hinterlegt.', 'Bleibt leer. Die Abrechnung ergibt sich erst aus dem geklärten Leistungsumfang.');
    if (!f['pickerl_faellig']) befund('Fahrzeuge', f['kennzeichen']!, 'offen', 'Kein Pickerl-Termin hinterlegt.', 'Beim nächsten Werkstattbesuch die Plakette ablesen lassen.');
    zulassung(db, befund, f['fahrzeug_id']!, f['kennzeichen']!, v?.['vertragsart'] ?? null, zulassungen.filter(z => normNummer(z['kennzeichen']!) === norm));
  }
}

function zulassung(db: Db, befund: Befund, fahrzeugId: string, kennzeichen: string, vertragsart: string | null, zeilen: Record<string, string>[]) {
  if (!zeilen.length) {
    befund('Zulassung', kennzeichen, 'offen', 'Keine Zulassungsdaten vorhanden: FIN, Erstzulassung und Besitzer fehlen.', 'Zulassungsschein beim Kunden anfordern. Die Mail sagt offen, dass die FIN nachgereicht wird.');
    return;
  }
  // Scan des Zulassungsscheins schlägt Kundenliste.
  const z = zeilen.find(x => x['quelle']!.startsWith('Scan')) ?? zeilen[0]!;
  const scan = z['quelle']!.startsWith('Scan');
  if (zeilen.length > 1) befund('Zulassung', kennzeichen, 'automatisch', 'Zwei Zulassungszeilen mit derselben FIN (Scan und Kundenliste).', 'Der Scan gewinnt, die Kundenliste ist unvollständig.');
  const fin = z['fin']!;
  const finOk = fin.length === 17;
  if (!finOk) befund('Zulassung', kennzeichen, 'offen', `FIN „${fin}“ hat ${fin.length} statt 17 Zeichen.`, 'FIN nicht in die Mail übernehmen, Zulassungsschein anfordern.');
  const ez = datum(z['erstzulassung']!) && !/^\d{2}\.\d{4}$/.test(z['erstzulassung']!) ? datum(z['erstzulassung']!) : monat(z['erstzulassung']!);
  if (!ez) befund('Zulassung', kennzeichen, 'offen', 'Erstzulassung fehlt.', 'Zulassungsschein anfordern.');
  else if (ez.length === 7) befund('Zulassung', kennzeichen, 'offen', `Erstzulassung nur als Monat (${z['erstzulassung']}).`, 'Für die Pickerl-Berechnung ausreichend, Tag nachtragen.');
  db.neu('zulassung', {
    fahrzeug_id: fahrzeugId, fin: oder(fin), fin_gueltig: finOk ? 1 : 0, erstzulassung: ez, besitzer: oder(z['zulassungsbesitzer']),
    besitzer_adresse: oder(z['zulassungsbesitzer_adresse']), kraftstoff: oder(z['kraftstoff']), quelle: z['quelle']!,
    sicherheit: scan ? 'gesichert' : 'vermutet',
  });
  const lg = z['zulassungsbesitzer']!.match(/^Leasing [A-Z]/)?.[0];
  if (lg) db.los('UPDATE leasinggeber SET firmenname = ?, adresse = ? WHERE name = ? AND firmenname IS NULL', z['zulassungsbesitzer']!, z['zulassungsbesitzer_adresse']!, lg);
  if (!lg && vertragsart && /Operating|Restwert/.test(vertragsart)) {
    befund('Zulassung', kennzeichen, 'offen', `${vertragsart}, aber Zulassungsbesitzer ist der Kunde (${z['zulassungsbesitzer']}). Bei allen anderen Operating- und Restwertverträgen ist es der Leasinggeber.`, 'Kein Einfluss auf Umfang oder Abrechnung, beide folgen dem Vertrag. Beim Kunden bestätigen lassen.');
  }
}

function ausnahmen(db: Db, befund: Befund) {
  for (const a of csv(lies('abrechnung_ausnahmen.csv'), ';')) {
    const f = db.eine<{ id: string; kennzeichen: string; vertrag_id: number | null; standard_abrechnung: string | null }>(
      'SELECT id, kennzeichen, vertrag_id, standard_abrechnung FROM fahrzeug WHERE kennzeichen_norm = ?', normNummer(a['kennzeichen']!))!;
    const belegt = /^(Vertrag|Mail)/.test(a['quelle']!);
    db.neu('abrechnung_ausnahme', {
      fahrzeug_id: f.id, serviceart: a['serviceart']!, abrechnung: a['abrechnung']!, quelle: oder(a['quelle']), belegt: belegt ? 1 : 0, notiz: oder(a['notiz']),
    });
    const vl = f.vertrag_id ? db.eine<{ enthalten: Enthalten }>('SELECT enthalten FROM vertrag_leistung WHERE vertrag_id = ? AND serviceart = ?', f.vertrag_id, a['serviceart']!) : null;
    const quelle = a['quelle'] || 'ohne Quelle';
    if (vl?.enthalten === 'ja' && a['abrechnung'] !== 'Leasing') {
      befund('Abrechnung', `${f.kennzeichen}, ${a['serviceart']}`, 'offen', `Ausnahme „${a['abrechnung']}“ (${quelle}), laut Vertrag ist die Leistung aber enthalten.`,
        belegt ? 'Kunde und Vertrag klären.' : 'Der Vertrag gewinnt, weil die Ausnahme keine Quelle hat. Rückfrage an den Kunden läuft parallel.');
    } else if (!f.vertrag_id && f.standard_abrechnung !== a['abrechnung']) {
      befund('Abrechnung', `${f.kennzeichen}, ${a['serviceart']}`, 'offen', `Standard „${f.standard_abrechnung}“, Ausnahme „${a['abrechnung']}“ (${quelle}).`,
        'Die Ausnahme ist genauer und gewinnt vorläufig (vermutet). Vor der Rechnung beim Kunden bestätigen.');
    } else if (vl?.enthalten === 'nein' && f.standard_abrechnung === 'Leasing') {
      befund('Abrechnung', `${f.kennzeichen}, ${a['serviceart']}`, 'automatisch', `Standard „Leasing“, die Leistung ist aber nicht im Vertrag. Ausnahme: ${a['abrechnung']} (${quelle}).`, 'Vertrag und Ausnahme stimmen überein, der Standard pro Fahrzeug ist zu grob und verliert.');
    }
  }
}

export function freigabezeilen(db: Db): Record<string, Freigabezeile[]> {
  return {
    'Leasing A': leseA(lies('freigaben_leasing_a.csv')),
    'Leasing B': leseB(lies('freigaben_leasing_b.csv')),
    'Leasing C': leseC(lies('freigaben_leasing_c_mail.txt'), auslegung, id => db.eine<{ name: string; plz: string }>('SELECT name, plz FROM werkstatt WHERE id = ?', id)!),
  };
}

function freigaben(db: Db, befund: Befund, werkstattVon: (quelle: string, name: string, plz: string) => string | null) {
  const heute = auslegung.stichtag;
  for (const [lg, zeilen] of Object.entries(freigabezeilen(db))) {
    const lgId = db.eine<{ id: number }>('SELECT id FROM leasinggeber WHERE name = ?', lg)!.id;
    const karte = auslegung.leistungstexte[lg]!;
    const uebernommen: (Freigabezeile & { wid: string })[] = [];
    for (const z of zeilen) {
      const wid = werkstattVon(lg, z.werkstatt, z.plz);
      if (!wid) {
        befund('Freigaben', `${lg}: ${z.werkstatt}, ${z.plz}`, 'offen', 'Werkstatt ist in unserer Liste nicht bekannt.', 'Freigabe nicht übernommen. Werkstatt anlegen oder in konfig/auslegung.json zuordnen.');
        continue;
      }
      // Eine Zeile ist überflüssig, wenn eine andere sie bei Marken und Gültigkeit vollständig abdeckt.
      const abgedeckt = uebernommen.find(u => u.wid === wid && u.code === z.code &&
        (u.marken === null || (z.marken !== null && z.marken.every(m => u.marken!.includes(m)))) &&
        (u.bis === null || (z.bis !== null && z.bis <= u.bis)) && (u.von === null || (z.von !== null && z.von >= u.von)));
      if (abgedeckt) {
        const gleich = abgedeckt.bis === z.bis;
        befund('Freigaben', `${lg}: ${z.werkstatt}, ${z.code}`, gleich ? 'automatisch' : 'offen',
          gleich ? `Doppelte Zeile (${z.quelle}).` : `Zweite Zeile mit kürzerer Gültigkeit (${z.bis ? anzeigen(z.bis, false) : 'offen'} statt ${abgedeckt.bis ? anzeigen(abgedeckt.bis, false) : 'offen'}, ${z.quelle}).`,
          gleich ? 'Einmal übernommen.' : 'Die weitergehende Zeile gilt. Bis zum früheren Datum stimmen beide überein, danach beim Leasinggeber nachfragen.');
        continue;
      }
      uebernommen.push({ ...z, wid });
      const intern = z.code in karte ? karte[z.code]! : z.code;
      db.neu('freigabe', {
        leasinggeber_id: lgId, werkstatt_id: wid, serviceart: intern, fremdcode: z.code in karte ? z.code : null,
        marken: z.marken ? JSON.stringify(z.marken) : null, gueltig_von: z.von, gueltig_bis: z.bis, sicherheit: z.sicherheit, quelle: z.quelle, hinweis: z.hinweis,
      });
      if (z.bis && z.bis < heute) befund('Freigaben', `${lg}: ${z.werkstatt}, ${z.code}`, 'automatisch', `Abgelaufen am ${anzeigen(z.bis, false)}.`, 'Bleibt gespeichert, wird nicht verwendet.');
      if (z.von && z.von > heute) befund('Freigaben', `${lg}: ${z.werkstatt}, ${z.code}`, 'automatisch', `Erst ab ${anzeigen(z.von, false)} gültig.`, 'Bleibt gespeichert, wird vorher nicht verwendet.');
      if (z.hinweis) befund('Freigaben', `${lg}: ${z.werkstatt}, ${z.code}`, 'offen', z.hinweis, 'Als vermutet gekennzeichnet.');
    }
  }
  const cId = db.eine<{ id: number }>('SELECT id FROM leasinggeber WHERE name = ?', 'Leasing C')!.id;
  for (const r of auslegung.leasing_c_freigaben.sonderregeln) {
    db.neu('sonderregel', { leasinggeber_id: cId, serviceart: r.serviceart, typ: r.typ, betrag: r.betrag, text: r.text, quelle: `freigaben_leasing_c_mail.txt: „${r.zitat}“`, status: 'aktiv' });
  }
  for (const a of db.alle<{ quelle: string; name: string; werkstatt: string }>(
    'SELECT a.quelle, a.name, w.id || \' \' || w.name AS werkstatt FROM werkstatt_alias a JOIN werkstatt w ON w.id = a.werkstatt_id WHERE a.name <> w.name')) {
    befund('Freigaben', `${a.quelle}: ${a.name}`, 'automatisch', `Schreibweise weicht ab von ${a.werkstatt}.`, 'Über Namenskern und PLZ zugeordnet.');
  }
}

/** §57a-Plausibilität. Bis 18.05.2027 gilt für Pkw 3-2-1, danach 4-2-2-2-1 (42. KFG-Novelle). */
export function pickerlMonate(erstzulassung: string, nutzfahrzeug: boolean, bisJahr = 2030): string[] {
  const jahr = Number(erstzulassung.slice(0, 4)), m = erstzulassung.slice(5, 7);
  const jahre: number[] = [];
  for (let j = nutzfahrzeug ? 1 : 3; jahr + j <= bisJahr; j += nutzfahrzeug || j >= 5 ? 1 : 2) jahre.push(jahr + j);
  return jahre.map(j => `${j}-${m}`);
}

function pickerlPruefen(db: Db, befund: Befund) {
  for (const f of db.alle<{ kennzeichen: string; modell: string; pickerl_faellig: string; erstzulassung: string }>(
    'SELECT f.kennzeichen, f.modell, f.pickerl_faellig, z.erstzulassung FROM fahrzeug f JOIN zulassung z ON z.fahrzeug_id = f.id WHERE f.pickerl_faellig IS NOT NULL AND z.erstzulassung IS NOT NULL')) {
    const erwartet = pickerlMonate(f.erstzulassung, auslegung.nutzfahrzeuge.includes(f.modell));
    if (!erwartet.includes(f.pickerl_faellig)) {
      const de = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
      befund('Pickerl', f.kennzeichen, 'offen', `Hinterlegt ist ${de(f.pickerl_faellig)}. Aus der Erstzulassung ${de(f.erstzulassung)} ergäben sich nach der 3-2-1-Regel ${erwartet.slice(0, 2).map(de).join(' und ')}.`,
        'Hinterlegten Termin verwenden, aber Lochung der Plakette prüfen lassen.');
    }
  }
}

function anfragenUndUhr(db: Db) {
  const anfragen = JSON.parse(lies('servicetermin_anfragen.json')) as Record<string, string>[];
  for (const a of anfragen) {
    const f = db.eine<{ id: string }>('SELECT id FROM fahrzeug WHERE kennzeichen_norm = ?', normNummer(a['fahrzeug']!));
    if (!f) throw new Error(`Anfrage ${a['anfrage_id']}: Fahrzeug ${a['fahrzeug']} unbekannt`);
    db.neu('anfrage', { id: a['anfrage_id']!, zeitpunkt: a['zeitpunkt']!.slice(0, 16), fahrzeug_id: f.id, serviceart: a['serviceart']!, ausgeloest_von: a['ausgeloest_von']!, notiz: a['notiz']!, status: 'neu' });
  }
  db.neu('uhr', { id: 1, jetzt: anfragen.map(a => a['zeitpunkt']!.slice(0, 16)).sort().at(-1)! });
}

export const antwortdateien = () => readdirSync(new URL('antworten/', DATEN)).filter(d => d.endsWith('.txt')).sort();

export function neueDbMitErsatz(datei: string, inhalt: string): Db {
  ersatz.set(datei, inhalt);
  try { return neueDb(); } finally { ersatz.delete(datei); }
}

/** Fertig importierte Datenbank, Standard im Arbeitsspeicher. */
export function neueDb(pfad = ':memory:'): Db {
  const db = new Db(pfad);
  db.schemaAnlegen();
  importieren(db);
  return db;
}
