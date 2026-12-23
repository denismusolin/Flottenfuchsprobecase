export type Enthalten = 'ja' | 'nein' | 'unklar';
export type Sicherheit = 'gesichert' | 'vermutet' | 'fehlt';
export type Abrechnungsart = 'Leasing' | 'Selbstzahler' | 'über Flottenfuchs';

export interface Kontakt {
  id: string; name: string; rolle: string; kunde_id: number; vorgesetzt_von: string | null;
  email: string | null; telefon: string | null; kanal: string; verfuegbar: number;
  grund_intern: string | null; pool_ort: string | null; notiz: string | null;
}

/** Fahrzeug samt Kunde, Vertrag und Zulassung, wie es die Regeln brauchen. */
export interface Fahrzeug {
  id: string; kennzeichen: string; kennzeichen_norm: string; marke: string; modell: string;
  plz: string; ort: string; km_stand: number | null; fahrer_id: string | null;
  service_faellig: string | null; service_faellig_original: string | null;
  pickerl_faellig: string | null; standard_abrechnung: Abrechnungsart | null;
  kunde_id: number; kunde: string; ansprech_kontakt_id: string | null;
  vertrag_id: number | null; vertrag_nr: string | null; vertragsart: string | null;
  leasinggeber_id: number | null; leasinggeber: string | null;
  leasing_firma: string | null; leasing_adresse: string | null;
  fin: string | null; fin_gueltig: number | null; erstzulassung: string | null;
  besitzer: string | null; zulassung_quelle: string | null;
}

export interface Werkstatt {
  id: string; name: string; plz: string; ort: string; telefon: string | null;
  marken: string[] | null; marken_sicherheit: Sicherheit; notiz: string | null; email: string | null;
}

export interface Sonderregel {
  id: number; serviceart: string | null; typ: 'NUR_HOTLINE' | 'KV_AB' | 'FREIGABENUMMER';
  betrag: number | null; text: string; quelle: string; status: string;
}

export interface Leistung {
  code: string; bezeichnung: string; enthalten: Enthalten; sicherheit: Sicherheit; begruendung: string;
}

export interface Abrechnung {
  art: Abrechnungsart | null; sicherheit: Sicherheit; begruendung: string;
  /** Konflikt, den ein Mensch klären soll. */
  rueckfrage: { mit: string; text: string } | null;
}

export interface Kandidat {
  id: string; name: string; plz: string; ort: string; email: string | null; telefon: string | null;
  geeignet: boolean; punkte: number; gruende: string[]; ausschluss: string[]; vorbehalt: string[];
}

export interface KontaktWahl {
  person: Kontakt; begruendung: string; info: Kontakt[]; infoBegruendung: string;
}

export interface NeueAufgabe {
  schluessel: string; mit: string; titel: string; text: string;
  faellig?: string | null; blockiert?: 'versand' | 'bestaetigung' | null;
}

export interface NeuerEntwurf {
  art: string; an: string; cc?: string; betreff: string; text: string; schliesstAufgabe?: string;
}

export interface Schritt {
  titel: string; ampel: 'ok' | 'achtung' | 'stopp'; ergebnis: string; details: string[];
}

export interface Entscheidung {
  status: 'entwurf' | 'klaerung' | 'sonderweg';
  leistungen: Leistung[]; abrechnung: Abrechnung; rechnungsempfaenger: string | null;
  werkstatt: Kandidat | null; keineWerkstattGrund: string | null; kandidaten: Kandidat[];
  werkstattweg: string; kontakt: KontaktWahl; zieldatum: string;
  schritte: Schritt[]; aufgaben: NeueAufgabe[]; entwuerfe: NeuerEntwurf[]; naechsterSchritt: string;
}
