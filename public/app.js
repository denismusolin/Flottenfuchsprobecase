// Oberfläche ohne Framework: Zustand holen, HTML erzeugen, Klicks über data-aktion verteilen.
const STATUS = {
  neu: ['Neu', 'grau'], entwurf: ['Entwurf prüfen', 'blau'], klaerung: ['Klärung nötig', 'rot'], sonderweg: ['Hotline', 'gelb'],
  angefragt: ['Angefragt', 'blau'], termin_vorlaeufig: ['Termin vorläufig', 'gelb'], termin_bestaetigt: ['Termin bestätigt', 'gruen'],
};
const REITER = [['anfragen', 'Anfragen'], ['aufgaben', 'Mensch nötig'], ['posteingang', 'Posteingang'], ['matrix', 'Freigaben'], ['daten', 'Datenqualität']];
const WOCHENTAG = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const TERMINSTATUS = { vorlaeufig: 'vorläufig', bestaetigt: 'bestätigt' };

let stand = null;
const inhalt = document.getElementById('inhalt');

// ---------- Hilfen ----------
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const sicher = w => w instanceof Html ? w.s : Array.isArray(w) ? w.map(sicher).join('') : w === null || w === undefined || w === false ? '' : String(w).replace(/[&<>"']/g, z => `&#${z.charCodeAt(0)};`);
/** Template, das alle eingesetzten Werte maskiert. */
const h = (teile, ...werte) => new Html(teile.reduce((s, t, i) => s + sicher(werte[i - 1]) + t));

const datum = (iso, mitTag = true) => {
  if (!iso) return '';
  const [j, m, t] = iso.slice(0, 10).split('-');
  return `${mitTag ? WOCHENTAG[new Date(`${iso.slice(0, 10)}T12:00Z`).getUTCDay()] + ', ' : ''}${t}.${m}.${j}`;
};
const zeit = iso => `${datum(iso)}, ${iso.slice(11, 16)}`;
const marke = ([text, farbe]) => h`<span class="marke ${farbe}">${text}</span>`;
const offene = a => a.aufgaben.filter(x => x.status === 'offen');
const leistung = a => a.entscheidung.leistungen.map(l => l.bezeichnung).join(' + ');
const faelligText = d => !d ? '' : d < stand.heute ? `überfällig seit ${datum(d, false)}` : d === stand.heute ? 'heute fällig' : `bis ${datum(d)}`;

const ort = () => { const [reiter, id] = location.hash.slice(1).split('/'); return { reiter: REITER.some(r => r[0] === reiter) ? reiter : 'anfragen', id }; };

// ---------- Rahmen ----------
function zeichne() {
  const { reiter, id } = ort();
  const zahlen = { aufgaben: alleAufgaben().length, posteingang: stand.posteingang.length };
  document.getElementById('reiter').innerHTML = h`${REITER.map(([k, t]) => h`<a href="#${k}" ${k === reiter ? new Html('aria-current="page"') : ''}>${t}${zahlen[k] ? h` <span class="zahl">${zahlen[k]}</span>` : ''}</a>`)}`;
  document.getElementById('uhr').textContent = `Simulierter Zeitpunkt: ${zeit(stand.jetzt)}`;
  inhalt.innerHTML = { anfragen: () => anfragen(id), aufgaben, posteingang, matrix, daten }[reiter]();
}

// ---------- Anfragen ----------
function anfragen(id) {
  const a = stand.anfragen.find(x => x.id === id);
  return h`<div class="geteilt ${id ? 'mit-auswahl' : ''}">
    <aside class="liste">
      <a class="knopf haupt breit" href="#anfragen/neu">Servicetermin buchen</a>
      <ul>${stand.anfragen.map(x => h`<li><a href="#anfragen/${x.id}" ${x.id === id ? new Html('aria-current="true"') : ''}>
        <span class="zeile"><b>${x.fahrzeug.kennzeichen}</b>${marke(STATUS[x.status])}</span>
        <span class="neben">${leistung(x)}</span>
        <span class="neben">${x.termin ? `${datum(x.termin.datum)}${x.termin.uhrzeit ? `, ${x.termin.uhrzeit}` : ''}` : x.entscheidung.werkstatt?.name ?? 'Keine Werkstatt'}</span>
      </a></li>`)}</ul>
    </aside>
    <section class="detail">${id === 'neu' ? buchen() : a ? detail(a) : uebersicht()}</section>
  </div>`.s;
}

const zurueck = () => h`<a class="zurueck" href="#anfragen">Zur Liste</a>`;

function uebersicht() {
  const zaehle = s => stand.anfragen.filter(a => s.includes(a.status)).length;
  return h`<h2>${stand.anfragen.length} Anfragen</h2>
    <p class="gross">${zaehle(['termin_bestaetigt'])} bestätigt, ${zaehle(['termin_vorlaeufig'])} vorläufig, ${zaehle(['entwurf', 'angefragt', 'neu'])} in Arbeit, ${zaehle(['klaerung', 'sonderweg'])} mit Klärung oder Hotline.</p>
    <div class="scroll"><table><thead><tr><th>Anfrage</th><th>Im Vertrag</th><th>Abrechnung</th><th>Werkstatt</th><th>Kontakt</th><th>Nächster Schritt</th></tr></thead>
    <tbody>${stand.anfragen.map(a => h`<tr>
      <td><a href="#anfragen/${a.id}">${a.id} ${a.fahrzeug.kennzeichen}</a><br><span class="neben">${leistung(a)}</span></td>
      <td>${a.entscheidung.leistungen[0].enthalten}</td>
      <td>${a.entscheidung.abrechnung.art ?? 'offen'}${a.entscheidung.abrechnung.art && a.entscheidung.abrechnung.sicherheit !== 'gesichert' ? h`<br><span class="neben">vermutet</span>` : ''}</td>
      <td>${a.entscheidung.werkstatt?.name ?? (a.status === 'sonderweg' ? 'Hotline' : 'keine')}</td>
      <td>${a.entscheidung.kontakt.person.name}</td>
      <td>${a.naechsterSchritt}</td></tr>`)}</tbody></table></div>`;
}

function detail(a) {
  const e = a.entscheidung, f = a.fahrzeug;
  const entwuerfe = a.nachrichten.filter(n => n.status === 'entwurf'), frei = a.nachrichten.filter(n => n.status === 'freigegeben');
  const antworten = stand.posteingang.flatMap(n => n.auswertung.filter(x => x.anfrage === a.id).map(x => ({ n, x })));
  const wechselbar = !a.termin && !frei.some(n => n.art === 'Werkstatt');
  const geeignet = e.kandidaten.filter(k => k.geeignet);
  const erledigt = a.aufgaben.filter(x => x.status !== 'offen');
  return h`${zurueck()}
    <div class="titelzeile"><h2>${f.kennzeichen}, ${leistung(a)}</h2>${marke(STATUS[a.status])}</div>
    <p class="neben">${a.id}, ${f.marke} ${f.modell}, ${f.kunde}, ${f.plz} ${f.ort}. Angelegt am ${zeit(a.zeitpunkt)}${a.ausgeloest_von ? ` von ${a.ausgeloest_von}` : ''}.</p>
    ${a.notiz ? h`<blockquote>${a.notiz}</blockquote>` : ''}
    <div class="naechster"><b>Nächster Schritt</b><p>${a.naechsterSchritt}</p></div>
    ${a.termin ? h`<div class="termin ${a.termin.status}"><p class="gross">${datum(a.termin.datum)}${a.termin.uhrzeit ? `, ${a.termin.uhrzeit} Uhr` : ', Uhrzeit fehlt'} <span class="neben">(${TERMINSTATUS[a.termin.status]})</span></p>
      <p>${e.werkstatt?.name}, ${e.werkstatt?.ort}</p>${a.termin.hinweis ? h`<p>${a.termin.hinweis}</p>` : ''}
      ${a.alteTermine.length ? h`<p class="neben">Davor: ${a.alteTermine.map(t => `${datum(t.datum)}${t.uhrzeit ? `, ${t.uhrzeit}` : ', ohne Uhrzeit'}`).join('; ')}</p>` : ''}</div>` : ''}

    ${a.status === 'klaerung' ? '' : h`<details><summary>Termin aus einem Telefonat eintragen</summary><form class="reihe" data-aktion="termin" data-anfrage="${a.id}">
      <label>Datum<input type="date" name="datum" required min="${stand.heute}"></label><label>Uhrzeit<input type="time" name="uhrzeit" required></label>
      <label>Vereinbart mit<input name="quelle" required placeholder="z. B. Serviceannahme, Telefonat 07.12."></label><button>Eintragen</button></form></details>`}

    ${offene(a).length ? h`<h3>Offene Aufgaben</h3><ul class="karten">${offene(a).map(x => aufgabe(x, a))}</ul>` : ''}

    <h3>So wurde entschieden</h3>
    <ol class="schritte">${e.schritte.map(s => h`<li class="${s.ampel}"><span class="neben">${s.titel}</span><b>${s.ergebnis}</b><ul>${s.details.map(d => h`<li>${d}</li>`)}</ul></li>`)}</ol>

    ${e.kandidaten.length ? h`<details><summary>Alle Werkstätten im Vergleich (${geeignet.length} geeignet)</summary>
      <div class="scroll"><table><thead><tr><th>Werkstatt</th><th>Ergebnis</th><th>Warum</th><th></th></tr></thead><tbody>
      ${e.kandidaten.map(k => h`<tr><td>${k.name}<br><span class="neben">${k.plz} ${k.ort}</span></td><td>${k.id === e.werkstatt?.id ? 'gewählt' : k.geeignet ? 'möglich' : 'nein'}</td>
        <td>${(k.geeignet ? [...k.gruende, ...k.vorbehalt] : k.ausschluss).join('; ')}</td>
        <td>${wechselbar && k.geeignet && k.id !== e.werkstatt?.id ? h`<button data-aktion="werkstatt" data-anfrage="${a.id}" data-werkstatt="${k.id}">Wählen</button>` : ''}</td></tr>`)}
      </tbody></table></div></details>` : ''}

    ${entwuerfe.length ? h`<h3>Mailentwürfe</h3>${entwuerfe.map(entwurf)}` : ''}
    ${antworten.length ? h`<h3>Antworten</h3>${antworten.map(({ n, x }) => h`<article class="mail"><p class="neben">${n.von}, ${zeit(n.zeitpunkt)}</p><p class="mailtext">${x.text}</p><p><b>${x.klasse}.</b> ${x.ergebnis.join(' ')}</p></article>`)}` : ''}
    ${a.erinnerungen.length ? h`<h3>Geplante Erinnerungen</h3><div class="scroll"><table><tbody>${a.erinnerungen.map(r => h`<tr><td class="fest">${datum(r.faellig)}</td><td>${r.an}<br><span class="neben">${r.kanal}</span></td><td>${r.text}</td></tr>`)}</tbody></table></div>` : ''}
    ${frei.length ? h`<details><summary>Freigegebene Mails (${frei.length})</summary>${frei.map(n => h`<article class="mail"><p class="neben">${n.art} an ${n.an}${n.cc ? `, CC ${n.cc}` : ''}, ${zeit(n.zeitpunkt)}</p><b>${n.betreff}</b><p class="mailtext">${n.text}</p></article>`)}</details>` : ''}
    ${erledigt.length ? h`<details><summary>Erledigte Aufgaben (${erledigt.length})</summary><ul>${erledigt.map(x => h`<li>${x.titel}: ${x.erledigt_durch}</li>`)}</ul></details>` : ''}
    <details><summary>Verlauf</summary><ul>${a.ereignisse.map(x => h`<li>${zeit(x.zeitpunkt)}: ${x.text}</li>`)}</ul></details>`;
}

function entwurf(n) {
  const adresse = /^[^\s@()]+@[^\s@()]+$/.test(n.an);
  return h`<details class="entwurf"><summary><b>${n.art}</b> <span class="neben">${adresse ? n.an : 'Empfänger fehlt'}</span><br>${n.betreff}</summary>
    <form data-aktion="freigeben" data-id="${n.id}">
      <label>An<input name="an" type="email" required value="${adresse ? n.an : ''}" ${adresse ? '' : new Html('placeholder="Adresse fehlt in den Daten"')}></label>
      ${n.cc ? h`<p class="neben">CC: ${n.cc}</p>` : ''}
      <label>Betreff<input name="betreff" required value="${n.betreff}"></label>
      <label>Text<textarea name="text" required rows="${Math.min(28, n.text.split('\n').length + 2)}">${n.text}</textarea></label>
      <button class="haupt">Freigeben</button> <span class="neben">Der Prototyp versendet nichts.</span>
    </form></details>`;
}

function aufgabe(x, a, mitLink = false) {
  const spaet = x.faellig && x.faellig < stand.heute;
  return h`<li class="${x.blockiert ? 'sperrt' : ''}">
    <div class="zeile"><b>${x.titel}</b><span class="neben ${spaet ? 'spaet' : ''}">${faelligText(x.faellig)}</span></div>
    ${mitLink && a ? h`<p><a href="#anfragen/${a.id}">${a.id}, ${a.fahrzeug.kennzeichen}, ${leistung(a)}</a></p>` : ''}
    <p class="mailtext">${x.text}</p>
    <p class="neben">Klären mit: ${x.mit}${x.blockiert === 'versand' ? '. Blockiert die Mail an die Werkstatt.' : x.blockiert === 'bestaetigung' ? '. Blockiert die Terminbestätigung.' : ''}</p>
    ${x.schluessel === 'umfang' ? h`<form class="reihe" data-aktion="umfang" data-anfrage="${a.id}">
        <label>Antwort des Leasinggebers<select name="enthalten"><option value="ja">Enthalten</option><option value="nein">Nicht enthalten</option></select></label>
        <label>Quelle<input name="quelle" required placeholder="z. B. Mail vom 02.12.2026"></label><button>Eintragen</button></form>`
      : x.schluessel.startsWith('zuordnen_') ? h`<a href="#posteingang">Im Posteingang zuordnen</a>`
      : h`<button data-aktion="erledigen" data-id="${x.id}">Erledigt</button>`}</li>`;
}

function buchen() {
  const erstes = stand.fahrzeuge[0];
  return h`${zurueck()}<h2>Servicetermin buchen</h2>
    <form class="buchen" data-aktion="buchen">
      <label>Fahrzeug<select name="fahrzeug">${stand.fahrzeuge.map(f => h`<option value="${f.id}">${f.kennzeichen}, ${f.marke} ${f.modell}, ${f.kunde}</option>`)}</select></label>
      <label>Leistung<select name="serviceart">${stand.servicearten.map(s => h`<option value="${s.code}">${s.bezeichnung}</option>`)}</select></label>
      <label>Angefragt von<select name="ausgeloest_von">${personen(erstes)}</select></label>
      <label>Notiz<textarea name="notiz" rows="3" placeholder="z. B. Bitte vormittags."></textarea></label>
      <button class="haupt">Prüfen und Entwurf erstellen</button>
    </form>`;
}
const personen = f => h`<option value="">Nicht angegeben</option>${stand.kontakte.filter(k => k.kunde_id === f.kunde_id).map(k => h`<option value="${k.id}">${k.name}, ${k.rolle}</option>`)}`;

// ---------- Mensch nötig ----------
function alleAufgaben() {
  return [...stand.aufgabenOhneAnfrage.map(x => ({ x, a: null })), ...stand.anfragen.flatMap(a => offene(a).map(x => ({ x, a })))]
    .sort((p, q) => (q.x.blockiert ? 1 : 0) - (p.x.blockiert ? 1 : 0) || (p.x.faellig ?? '9999').localeCompare(q.x.faellig ?? '9999'));
}
function aufgaben() {
  const alle = alleAufgaben();
  const faellig = stand.anfragen.flatMap(a => a.erinnerungen.filter(r => r.faellig <= stand.heute).map(r => ({ a, r })));
  const vorschlaege = stand.regeln.filter(r => r.status === 'vorgeschlagen');
  const gruppen = [['Blockiert eine Mail oder einen Termin', alle.filter(p => p.x.blockiert)], ['Weitere Aufgaben', alle.filter(p => !p.x.blockiert)]];
  return h`<div class="seite">
    ${vorschlaege.length ? h`<h2>Neue Regel erkannt</h2><ul class="karten">${vorschlaege.map(r => h`<li><b>${r.text}</b><p class="neben">Beleg: ${r.quelle}</p>
      <p>Nach dem Übernehmen legt jede neue Anfrage über ${r.leasinggeber} diese Aufgabe von selbst an.</p>
      <button class="haupt" data-aktion="regel" data-id="${r.id}" data-annehmen="1">Übernehmen</button> <button data-aktion="regel" data-id="${r.id}">Verwerfen</button></li>`)}</ul>` : ''}
    ${faellig.length ? h`<h2>Heute zu erinnern</h2><ul class="karten">${faellig.map(({ a, r }) => h`<li><div class="zeile"><b>${r.an}</b><span class="neben">${r.kanal}</span></div><p><a href="#anfragen/${a.id}">${a.id}, ${a.fahrzeug.kennzeichen}</a></p><p>${r.text}</p></li>`)}</ul>` : ''}
    ${gruppen.map(([t, l]) => l.length ? h`<h2>${t} (${l.length})</h2><ul class="karten">${l.map(({ x, a }) => aufgabe(x, a, true))}</ul>` : '')}
    ${alle.length ? '' : h`<p class="leer">Keine offenen Aufgaben.</p>`}</div>`.s;
}

// ---------- Posteingang ----------
function posteingang() {
  return h`<div class="seite"><h2>Posteingang</h2>
    <p>${stand.wartend ? `${stand.wartend} Testantworten warten. Sie werden nach Eingangszeit verarbeitet, die Werkstattmails gelten dabei als versendet.` : 'Alle Testantworten sind verarbeitet.'}</p>
    <p class="knoepfe">${stand.wartend ? h`<button class="haupt" data-aktion="naechste">Nächste Antwort einspielen</button> <button data-aktion="alle">Alle einspielen</button>` : ''} <button data-aktion="zuruecksetzen">Zurücksetzen</button></p>
    <details><summary>Eigene Antwort testen</summary><form data-aktion="mail">
      <label>Von<input name="von" type="email" required placeholder="werkstatt@beispielmayr.example.com"></label>
      <label>Betreff<input name="betreff" placeholder="AW: Servicetermin W-TEST2B"></label>
      <label>Text<textarea name="text" rows="4" required placeholder="Termin am 14.12.2026 um 9:00 Uhr passt."></textarea></label><button class="haupt">Verarbeiten</button></form></details>
    ${[...stand.posteingang].reverse().map(n => h`<article class="mail">
      <div class="zeile"><b>${n.betreff}</b><span class="neben">${zeit(n.zeitpunkt)}</span></div><p class="neben">${n.von}</p><p class="mailtext">${n.text}</p>
      ${n.auswertung.map(x => h`<div class="auswertung">
        <p><b>${x.klasse}</b>${x.anfrage ? h`, <a href="#anfragen/${x.anfrage}">${x.anfrage} ${stand.anfragen.find(a => a.id === x.anfrage)?.fahrzeug.kennzeichen}</a>` : ''}${x.zuordnung.sicherheit === 'vermutet' ? ' (Zuordnung vermutet)' : ''}</p>
        ${x.ergebnis.map(z => h`<p>${z}</p>`)}<p class="neben">Zugeordnet über: ${x.zuordnung.signale.join('; ') || 'nichts gefunden'}</p></div>`)}
      ${n.status === 'offen' ? h`<form class="reihe" data-aktion="zuordnen" data-id="${n.id}"><label>Gehört zu<select name="anfrage">${stand.anfragen.map(a => h`<option value="${a.id}" ${n.auswertung.some(x => x.zuordnung.vorschlag === a.id) ? new Html('selected') : ''}>${a.id} ${a.fahrzeug.kennzeichen}, ${leistung(a)}</option>`)}</select></label><button>Zuordnen</button></form>` : ''}
    </article>`)}</div>`.s;
}

// ---------- Freigaben ----------
function matrix() {
  const geber = [...new Set(stand.matrix.map(m => m.leasinggeber))];
  const arten = stand.servicearten.map(s => s.code);
  const zustand = m => m.gueltig_bis && m.gueltig_bis < stand.heute ? 'aus' : m.gueltig_von && m.gueltig_von > stand.heute ? 'spaeter' : m.sicherheit === 'vermutet' ? 'vermutet' : 'ok';
  const feld = m => {
    const z = zustand(m);
    const t = z === 'aus' ? `abgelaufen ${datum(m.gueltig_bis, false)}` : z === 'spaeter' ? `ab ${datum(m.gueltig_von, false)}` : m.gueltig_bis ? `bis ${datum(m.gueltig_bis, false)}` : 'ohne Ablaufdatum';
    return h`<div class="feld ${z}" title="${m.quelle}">${t}${m.marken ? h`<br><span class="neben">nur ${JSON.parse(m.marken).join(', ')}</span>` : ''}${m.sicherheit === 'vermutet' ? h`<br><span class="neben">vermutet</span>` : ''}</div>`;
  };
  return h`<div class="seite breit"><h2>Freigabe-Matrix</h2><p>Eine leere Zelle heißt: keine Freigabe. Die Quelle steht im Tooltip und in <code>ergebnisse/freigabe_matrix.csv</code>.</p>
    ${geber.map(g => { const z = stand.matrix.filter(m => m.leasinggeber === g); return h`<h3>${g}</h3>
      ${stand.regeln.filter(r => r.leasinggeber === g && r.status !== 'verworfen').map(r => h`<p>Regel${r.status === 'vorgeschlagen' ? ' (Vorschlag)' : ''}: ${r.text}</p>`)}
      <div class="scroll"><table class="matrix"><thead><tr><th>Werkstatt</th>${stand.servicearten.map(s => h`<th>${s.bezeichnung}</th>`)}</tr></thead><tbody>
      ${[...new Set(z.map(m => m.werkstatt_id))].map(w => { const r = z.filter(m => m.werkstatt_id === w); return h`<tr><td>${r[0].werkstatt}<br><span class="neben">${r[0].plz} ${r[0].ort}</span></td>${arten.map(s => h`<td>${r.filter(m => m.serviceart === s).map(feld)}</td>`)}</tr>`; })}
      </tbody></table></div>${z.filter(m => !m.serviceart).map(m => h`<p class="neben">Nicht verwendet: Code ${m.fremdcode} bei ${m.werkstatt}, keine passende Serviceart bei uns.</p>`)}`; })}</div>`.s;
}

// ---------- Datenqualität ----------
function daten() {
  const texte = { offen: 'Offen: jemand muss nachfragen', manuell: 'Von einem Menschen ausgelegt', automatisch: 'Automatisch bereinigt' };
  return h`<div class="seite breit"><h2>Datenqualität</h2>${Object.entries(texte).map(([k, t]) => { const l = stand.befunde.filter(b => b.behandlung === k); return h`<h3>${t} (${l.length})</h3>
    <div class="scroll"><table><thead><tr><th>Bereich</th><th>Betrifft</th><th>Befund</th><th>Umgang</th></tr></thead><tbody>${l.map(b => h`<tr><td>${b.bereich}</td><td>${b.bezug}</td><td>${b.beschreibung}</td><td>${b.massnahme}</td></tr>`)}</tbody></table></div>`; })}</div>`.s;
}

// ---------- Aktionen ----------
let meldungUhr;
function melde(text, fehler = false) {
  const m = document.getElementById('meldung');
  m.textContent = text; m.className = fehler ? 'sichtbar fehler' : 'sichtbar';
  clearTimeout(meldungUhr); meldungUhr = setTimeout(() => { m.className = ''; }, 5000);
}

const FERTIG = { termin: 'Termin eingetragen.', freigeben: 'Freigegeben. Der Prototyp versendet nichts.', erledigen: 'Aufgabe erledigt.', werkstatt: 'Werkstatt gewechselt, Entwurf neu erstellt.', umfang: 'Leistungsumfang eingetragen.', regel: 'Regel gespeichert.', zuordnen: 'Mail zugeordnet.', mail: 'Mail verarbeitet.', naechste: 'Antwort verarbeitet.', alle: 'Alle Antworten verarbeitet.', zuruecksetzen: 'Auf den Stand vom 30.11.2026 zurückgesetzt.', buchen: 'Anfrage geprüft.' };

async function sende(aktion, daten) {
  try {
    const r = await fetch(`/api/${aktion}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(daten) });
    const j = await r.json();
    if (!r.ok) return melde(j.fehler, true);
    stand = j.stand;
    if (aktion === 'buchen') location.hash = `anfragen/${j.ergebnis}`;
    zeichne();
    melde(FERTIG[aktion]);
  } catch { melde('Server nicht erreichbar. Läuft „npm start“?', true); }
}

document.addEventListener('click', e => {
  const k = e.target.closest('button[data-aktion]');
  if (!k) return;
  const { aktion, annehmen, ...rest } = k.dataset;
  sende(aktion, aktion === 'regel' ? { ...rest, annehmen: annehmen === '1' } : rest);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const { aktion, ...rest } = e.target.dataset;
  sende(aktion, { ...rest, ...Object.fromEntries(new FormData(e.target)) });
});
document.addEventListener('change', e => {
  if (e.target.name !== 'fahrzeug') return;
  e.target.form.elements.ausgeloest_von.innerHTML = personen(stand.fahrzeuge.find(f => f.id === e.target.value)).s;
});
addEventListener('hashchange', () => { zeichne(); scrollTo(0, 0); });

try { stand = await (await fetch('/api/stand')).json(); zeichne(); }
catch { inhalt.textContent = 'Server nicht erreichbar. Läuft „npm start“?'; }
