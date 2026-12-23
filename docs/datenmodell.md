# Datenmodell

Vollständig in [src/db/schema.sql](../src/db/schema.sql), SQLite.

```mermaid
erDiagram
  KUNDE ||--o{ KONTAKT : hat
  KUNDE ||--o{ FAHRZEUG : nutzt
  KONTAKT |o--o{ FAHRZEUG : faehrt
  FAHRZEUG ||--o| ZULASSUNG : hat
  FAHRZEUG }o--o| VERTRAG : "laeuft ueber"
  FAHRZEUG ||--o{ ABRECHNUNG_AUSNAHME : hat
  LEASINGGEBER ||--o{ VERTRAG : schliesst
  LEASINGGEBER ||--o{ PAKET : definiert
  PAKET |o--o{ VERTRAG : "gilt fuer"
  PAKET ||--|{ PAKET_LEISTUNG : enthaelt
  VERTRAG ||--|{ VERTRAG_LEISTUNG : "Umfang je Serviceart"
  LEASINGGEBER ||--o{ FREIGABE : erteilt
  WERKSTATT ||--o{ FREIGABE : bekommt
  WERKSTATT ||--o{ WERKSTATT_EMAIL : "antwortet von"
  WERKSTATT ||--o{ WERKSTATT_ALIAS : "heisst auch"
  LEASINGGEBER ||--o{ SONDERREGEL : verlangt
  FAHRZEUG ||--o{ ANFRAGE : "Termin fuer"
  ANFRAGE ||--o{ NACHRICHT : "Entwurf und Antwort"
  ANFRAGE ||--o{ TERMIN : "mit Historie"
  ANFRAGE ||--o{ AUFGABE : "Mensch noetig"
  TERMIN ||--o{ ERINNERUNG : plant
```

## Die wichtigsten Entscheidungen

- **Vier Dinge bleiben getrennt:** Vertragsart, Leistungsumfang, Werkstattfreigabe und Abrechnung. „Operating Leasing“ sagt nichts darüber, ob Reifen enthalten sind.
- **`vertrag_leistung` zeigt beide Quellen**, Paket und Einzelangabe, und das Ergebnis `ja`, `nein` oder `unklar`. Widersprechen sie sich, ist das Ergebnis `unklar`.
- **`freigabe` ist die Matrix:** Leasinggeber × Werkstatt × Serviceart, dazu Marken, gültig von/bis und die Quellzeile. Die Region steht nicht darin, sie ergibt sich aus der Adresse der Werkstatt.
- **Jede abgeleitete Angabe hat eine Sicherheit:** `gesichert`, `vermutet` oder `fehlt`.
- **Regeln der Leasinggeber sind Daten:** Hotline-Pflicht, Kostenvoranschlag ab 600 €, Freigabenummer. Eine Regel aus einer Mail beginnt als Vorschlag.
- **Eine Werkstatt hat mehrere Namen und Mailadressen.** Beispielmayr antwortet von zwei Adressen.
- **Alte Termine bleiben erhalten** und verweisen auf ihren Nachfolger.

## Erweitern

| Neu | Was zu tun ist |
| --- | --- |
| Leasinggeber | Adapter in `src/import/freigaben.ts`, eintragen in `freigabezeilen()` und `vergleich.ts`, seine Begriffe in `konfig/auslegung.json` |
| Paket | Zeile in `daten/leistungspakete.csv`, unbekannte Begriffe meldet der Import |
| Serviceart | Zeile in `daten/servicearten.csv`, Begriffe der Leasinggeber zuordnen |
| Abrechnungsart | Wert in `src/typen.ts`, Rechnungstext in `src/regeln/mail.ts` |
| Kunde | Zeilen in `kunden.csv`, `kontakte.csv`, `fahrzeuge.csv` |
| Region | Postleitzahlen in `konfig/auslegung.json` |
| Werkstatt | Zeile in `daten/werkstaetten.csv` |
