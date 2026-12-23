-- Datenmodell "Servicetermin buchen".
-- Leitidee: Vertragsart, Leistungsumfang, Werkstattfreigabe und Abrechnung sind vier getrennte Dinge.
-- Jede abgeleitete Angabe trägt eine Sicherheit: gesichert | vermutet | fehlt.

-- ---------- Stammdaten ----------
CREATE TABLE kunde (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  ansprech_kontakt_id TEXT,
  hinweise TEXT
);

CREATE TABLE kontakt (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rolle TEXT NOT NULL,
  kunde_id INTEGER NOT NULL REFERENCES kunde(id),
  vorgesetzt_von TEXT,
  email TEXT,
  telefon TEXT,
  kanal TEXT NOT NULL,              -- Mail | Telefon | WhatsApp
  verfuegbar INTEGER NOT NULL,      -- 0 = nicht als Ansprechperson verwenden
  grund_intern TEXT,                -- NIE an Werkstätten weitergeben (HR-Daten)
  pool_ort TEXT,                    -- zuständig für Poolfahrzeuge an diesem Ort
  notiz TEXT
);

-- buchbar = 0: Vertragsleistung, für die man keinen Termin bucht (Ersatzwagen)
CREATE TABLE serviceart (
  code TEXT PRIMARY KEY,
  bezeichnung TEXT NOT NULL,
  beschreibung TEXT,
  buchbar INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE leasinggeber (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  firmenname TEXT,                  -- aus der Zulassung, falls dort Besitzer
  adresse TEXT
);

-- ---------- Verträge und Leistungsumfang ----------
CREATE TABLE paket (
  id INTEGER PRIMARY KEY,
  leasinggeber_id INTEGER NOT NULL REFERENCES leasinggeber(id),
  code TEXT,
  name TEXT NOT NULL,
  originaltext TEXT NOT NULL,
  stand TEXT
);

CREATE TABLE paket_leistung (
  paket_id INTEGER NOT NULL REFERENCES paket(id),
  serviceart TEXT NOT NULL REFERENCES serviceart(code),
  enthalten TEXT NOT NULL CHECK (enthalten IN ('ja','nein','unklar')),
  hinweis TEXT,
  PRIMARY KEY (paket_id, serviceart)
);

CREATE TABLE vertrag (
  id INTEGER PRIMARY KEY,
  nr TEXT NOT NULL UNIQUE,
  leasinggeber_id INTEGER NOT NULL REFERENCES leasinggeber(id),
  vertragsart TEXT NOT NULL,        -- Restwertleasing | Operating Leasing | ...; steuert NICHT den Umfang
  paket_id INTEGER REFERENCES paket(id),
  laufzeit_bis TEXT,
  notiz TEXT
);

-- Beide Quellen bleiben sichtbar, das Ergebnis wird daraus abgeleitet.
CREATE TABLE vertrag_leistung (
  vertrag_id INTEGER NOT NULL REFERENCES vertrag(id),
  serviceart TEXT NOT NULL REFERENCES serviceart(code),
  laut_paket TEXT,                  -- ja | nein | unklar | NULL (kein Paket)
  laut_einzelangabe TEXT,           -- ja | nein | NULL (nicht angegeben)
  enthalten TEXT NOT NULL CHECK (enthalten IN ('ja','nein','unklar')),
  sicherheit TEXT NOT NULL CHECK (sicherheit IN ('gesichert','vermutet','fehlt')),
  begruendung TEXT NOT NULL,
  PRIMARY KEY (vertrag_id, serviceart)
);

-- ---------- Fahrzeuge, Zulassung, Abrechnung ----------
CREATE TABLE fahrzeug (
  id TEXT PRIMARY KEY,
  kennzeichen TEXT NOT NULL UNIQUE,
  kennzeichen_norm TEXT NOT NULL UNIQUE,
  marke TEXT NOT NULL,
  modell TEXT NOT NULL,
  kunde_id INTEGER NOT NULL REFERENCES kunde(id),
  plz TEXT NOT NULL,
  ort TEXT NOT NULL,
  vertrag_id INTEGER REFERENCES vertrag(id),
  fahrer_id TEXT REFERENCES kontakt(id),
  km_stand INTEGER,
  service_faellig TEXT,             -- ISO-Datum, Monatsangaben = Monatsletzter
  service_faellig_original TEXT,
  pickerl_faellig TEXT,             -- JJJJ-MM
  standard_abrechnung TEXT,         -- niedrigste Priorität
  zusammengefuehrt_aus TEXT         -- weitere Quell-IDs
);

CREATE TABLE zulassung (
  fahrzeug_id TEXT PRIMARY KEY REFERENCES fahrzeug(id),
  fin TEXT,
  fin_gueltig INTEGER NOT NULL,
  erstzulassung TEXT,               -- JJJJ-MM-TT oder JJJJ-MM
  besitzer TEXT,
  besitzer_adresse TEXT,
  kraftstoff TEXT,
  quelle TEXT NOT NULL,
  sicherheit TEXT NOT NULL
);

CREATE TABLE abrechnung_ausnahme (
  fahrzeug_id TEXT NOT NULL REFERENCES fahrzeug(id),
  serviceart TEXT NOT NULL REFERENCES serviceart(code),
  abrechnung TEXT NOT NULL,         -- Leasing | Selbstzahler | über Flottenfuchs
  quelle TEXT,
  belegt INTEGER NOT NULL,          -- 1 = Vertrag oder Kundenmail
  notiz TEXT,
  PRIMARY KEY (fahrzeug_id, serviceart)
);

-- ---------- Werkstätten und Freigaben ----------
CREATE TABLE werkstatt (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  strasse TEXT, plz TEXT NOT NULL, ort TEXT NOT NULL,
  telefon TEXT,
  marken TEXT,                      -- JSON-Liste, NULL = alle
  marken_sicherheit TEXT NOT NULL,
  notiz TEXT,
  zusammengefuehrt_aus TEXT
);

-- Eine Werkstatt kann von mehreren Adressen antworten.
CREATE TABLE werkstatt_email (
  email TEXT PRIMARY KEY,
  werkstatt_id TEXT NOT NULL REFERENCES werkstatt(id),
  bevorzugt INTEGER NOT NULL
);

CREATE TABLE werkstatt_alias (
  quelle TEXT NOT NULL,
  name TEXT NOT NULL,
  plz TEXT NOT NULL,
  werkstatt_id TEXT NOT NULL REFERENCES werkstatt(id),
  methode TEXT NOT NULL,            -- automatisch | manuell
  begruendung TEXT NOT NULL,
  PRIMARY KEY (quelle, name, plz)
);

CREATE TABLE fremdcode (
  leasinggeber_id INTEGER NOT NULL REFERENCES leasinggeber(id),
  code TEXT NOT NULL,
  serviceart TEXT REFERENCES serviceart(code), -- NULL = keine Entsprechung bei uns
  PRIMARY KEY (leasinggeber_id, code)
);

-- Freigabe-Matrix: Leasinggeber x Werkstatt x Serviceart, dazu Marke und Gültigkeit.
-- Region ist bewusst KEIN Feld: sie ergibt sich aus der Adresse der Werkstatt.
CREATE TABLE freigabe (
  id INTEGER PRIMARY KEY,
  leasinggeber_id INTEGER NOT NULL REFERENCES leasinggeber(id),
  werkstatt_id TEXT NOT NULL REFERENCES werkstatt(id),
  serviceart TEXT REFERENCES serviceart(code), -- NULL = fremder Code ohne Entsprechung
  fremdcode TEXT,
  marken TEXT,                      -- JSON-Liste, NULL = alle bzw. nicht eingeschränkt
  gueltig_von TEXT,
  gueltig_bis TEXT,
  sicherheit TEXT NOT NULL,
  quelle TEXT NOT NULL,             -- Datei und Zeile bzw. Zitat
  hinweis TEXT
);

-- Sonderregeln als Daten, nicht als Code. serviceart NULL = gilt für alle.
CREATE TABLE sonderregel (
  id INTEGER PRIMARY KEY,
  leasinggeber_id INTEGER NOT NULL REFERENCES leasinggeber(id),
  serviceart TEXT REFERENCES serviceart(code),
  typ TEXT NOT NULL CHECK (typ IN ('NUR_HOTLINE','KV_AB','FREIGABENUMMER')),
  betrag INTEGER,
  text TEXT NOT NULL,
  quelle TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('aktiv','vorgeschlagen','verworfen'))
);

-- ---------- Protokoll der Bereinigung ----------
CREATE TABLE befund (
  id INTEGER PRIMARY KEY,
  bereich TEXT NOT NULL,
  bezug TEXT NOT NULL,
  behandlung TEXT NOT NULL CHECK (behandlung IN ('automatisch','manuell','offen')),
  beschreibung TEXT NOT NULL,
  massnahme TEXT NOT NULL
);

-- ---------- Ablauf ----------
CREATE TABLE anfrage (
  id TEXT PRIMARY KEY,
  zeitpunkt TEXT NOT NULL,
  fahrzeug_id TEXT NOT NULL REFERENCES fahrzeug(id),
  serviceart TEXT NOT NULL REFERENCES serviceart(code),
  ausgeloest_von TEXT REFERENCES kontakt(id),
  notiz TEXT NOT NULL,
  status TEXT NOT NULL,             -- neu | entwurf | klaerung | sonderweg | angefragt | termin_vorlaeufig | termin_bestaetigt
  werkstatt_id TEXT REFERENCES werkstatt(id),
  kontakt_id TEXT REFERENCES kontakt(id),
  entscheidung TEXT                 -- JSON: vollständiger Entscheidungsweg zum Nachlesen
);

CREATE TABLE nachricht (
  id INTEGER PRIMARY KEY,
  richtung TEXT NOT NULL CHECK (richtung IN ('aus','ein')),
  art TEXT NOT NULL,
  anfrage_id TEXT REFERENCES anfrage(id),
  von TEXT, an TEXT, cc TEXT,
  betreff TEXT NOT NULL,
  text TEXT NOT NULL,
  zeitpunkt TEXT NOT NULL,
  status TEXT NOT NULL,             -- aus: entwurf | freigegeben; ein: offen | verarbeitet
  schliesst_aufgabe INTEGER,        -- Freigabe des Entwurfs erledigt diese Aufgabe
  datei TEXT UNIQUE,
  auswertung TEXT                   -- JSON: Zuordnung, Klasse, Signale
);

CREATE TABLE termin (
  id INTEGER PRIMARY KEY,
  anfrage_id TEXT NOT NULL REFERENCES anfrage(id),
  datum TEXT NOT NULL,
  uhrzeit TEXT,
  status TEXT NOT NULL CHECK (status IN ('vorlaeufig','bestaetigt','abgeloest')),
  nachricht_id INTEGER REFERENCES nachricht(id),
  ersetzt_termin_id INTEGER REFERENCES termin(id),
  hinweis TEXT
);

CREATE TABLE aufgabe (
  id INTEGER PRIMARY KEY,
  anfrage_id TEXT REFERENCES anfrage(id),
  schluessel TEXT NOT NULL,         -- fachlicher Schlüssel, verhindert Doppelte
  mit TEXT NOT NULL,                -- wen man dafür braucht
  titel TEXT NOT NULL,
  text TEXT NOT NULL,
  faellig TEXT,
  blockiert TEXT,                   -- versand | bestaetigung | NULL
  status TEXT NOT NULL DEFAULT 'offen',
  erledigt_durch TEXT,
  UNIQUE (anfrage_id, schluessel)
);

CREATE TABLE erinnerung (
  id INTEGER PRIMARY KEY,
  anfrage_id TEXT NOT NULL REFERENCES anfrage(id),
  termin_id INTEGER REFERENCES termin(id),
  an TEXT NOT NULL,
  kanal TEXT NOT NULL,
  faellig TEXT NOT NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'geplant' -- geplant | storniert
);

CREATE TABLE ereignis (
  id INTEGER PRIMARY KEY,
  anfrage_id TEXT,
  zeitpunkt TEXT NOT NULL,
  text TEXT NOT NULL
);

CREATE TABLE uhr (id INTEGER PRIMARY KEY CHECK (id = 1), jetzt TEXT NOT NULL);
