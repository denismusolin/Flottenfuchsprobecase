// Kleiner HTTP-Server: statische Oberfläche plus JSON-API. Jede Änderung liefert den neuen Gesamtstand zurück.
import { createServer } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Db } from './db/db.ts';
import { neueDb } from './import/importieren.ts';
import * as dienst from './dienst.ts';
import { ordneManuellZu } from './antworten/verarbeiten.ts';
import { stand } from './stand.ts';

const DATEIEN: Record<string, [string, string]> = {
  '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'],
};

type Eingabe = Record<string, unknown>;
const text = (e: Eingabe, k: string) => (typeof e[k] === 'string' ? e[k] as string : '');
const zahl = (e: Eingabe, k: string) => { const n = Number(e[k]); if (!Number.isInteger(n)) throw new dienst.Eingabefehler(`${k} fehlt`); return n; };

const AKTIONEN: Record<string, (db: Db, e: Eingabe) => unknown> = {
  buchen: (db, e) => dienst.buche(db, { fahrzeug: text(e, 'fahrzeug'), serviceart: text(e, 'serviceart'), ausgeloest_von: text(e, 'ausgeloest_von') || null, notiz: text(e, 'notiz') }),
  werkstatt: (db, e) => { dienst.entscheideAnfrage(db, text(e, 'anfrage'), text(e, 'werkstatt')); },
  freigeben: (db, e) => dienst.gibFrei(db, zahl(e, 'id'), { an: text(e, 'an'), betreff: text(e, 'betreff') || undefined, text: text(e, 'text') || undefined }),
  erledigen: (db, e) => dienst.erledige(db, zahl(e, 'id')),
  umfang: (db, e) => {
    const enthalten = text(e, 'enthalten');
    if (enthalten !== 'ja' && enthalten !== 'nein') throw new dienst.Eingabefehler('Bitte „enthalten“ oder „nicht enthalten“ wählen');
    dienst.trageUmfangEin(db, text(e, 'anfrage'), enthalten, text(e, 'quelle'));
  },
  termin: (db, e) => dienst.trageTerminEin(db, text(e, 'anfrage'), text(e, 'datum'), text(e, 'uhrzeit'), text(e, 'quelle')),
  regel: (db, e) => dienst.entscheideRegel(db, zahl(e, 'id'), e['annehmen'] === true),
  zuordnen: (db, e) => ordneManuellZu(db, zahl(e, 'id'), text(e, 'anfrage')),
  mail: (db, e) => dienst.neueMail(db, { von: text(e, 'von'), betreff: text(e, 'betreff'), text: text(e, 'text') }),
  naechste: db => dienst.naechsteAntwort(db),
  alle: db => dienst.alleAntworten(db),
};

export function erzeugeServer(pfad: string): Server {
  let db = oeffne(pfad);
  return createServer(async (req, res) => {
    const sende = (status: number, inhalt: unknown) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(inhalt)); };
    const weg = new URL(req.url ?? '/', 'http://localhost').pathname;
    try {
      if (req.method === 'GET' && DATEIEN[weg]) {
        const [datei, typ] = DATEIEN[weg];
        res.writeHead(200, { 'content-type': typ, 'cache-control': 'no-cache', 'content-security-policy': "default-src 'self'" });
        return res.end(readFileSync(new URL(`../public/${datei}`, import.meta.url)));
      }
      if (req.method === 'GET' && weg === '/api/stand') return sende(200, stand(db));
      if (req.method === 'POST' && weg.startsWith('/api/')) {
        // JSON-Pflicht verhindert, dass fremde Webseiten Formulare hierher schicken.
        if (!req.headers['content-type']?.startsWith('application/json')) return sende(415, { fehler: 'JSON erwartet' });
        const name = weg.slice(5);
        const eingabe = await liesKoerper(req);
        if (name === 'zuruecksetzen') { db.roh.close(); if (pfad !== ':memory:') rmSync(pfad, { force: true }); db = oeffne(pfad); return sende(200, { stand: stand(db) }); }
        const aktion = Object.hasOwn(AKTIONEN, name) ? AKTIONEN[name] : undefined;
        if (!aktion) return sende(404, { fehler: 'Unbekannte Aktion' });
        const ergebnis = aktion(db, eingabe) ?? null;
        return sende(200, { ergebnis, stand: stand(db) });
      }
      sende(404, { fehler: 'Nicht gefunden' });
    } catch (fehler) {
      if (fehler instanceof dienst.Eingabefehler) return sende(400, { fehler: fehler.message });
      console.error(fehler);
      sende(500, { fehler: 'Interner Fehler, Details im Serverprotokoll' });
    }
  });
}

function oeffne(pfad: string): Db {
  if (pfad !== ':memory:' && existsSync(pfad)) return new Db(pfad);
  const db = neueDb(pfad);
  dienst.alleEntscheiden(db);
  return db;
}

async function liesKoerper(req: IncomingMessage): Promise<Eingabe> {
  let roh = '';
  for await (const teil of req) { roh += teil; if (roh.length > 100_000) throw new dienst.Eingabefehler('Eingabe zu groß'); }
  try {
    const e: unknown = JSON.parse(roh || '{}');
    if (e && typeof e === 'object' && !Array.isArray(e)) return e as Eingabe;
  } catch { /* fällt durch */ }
  throw new dienst.Eingabefehler('Ungültiges JSON');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env['PORT'] ?? 3000), host = process.env['HOST'] ?? '127.0.0.1';
  erzeugeServer(process.env['DB'] ?? 'servicetermin.db').listen(port, host, () => console.log(`Servicetermin läuft auf http://localhost:${port}`));
}
