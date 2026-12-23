# Servicetermin buchen

Praxis-Case Flottenfuchs, **Option A: Servicetermin-Automatisierung**.

Ein Klick auf „Servicetermin buchen“ prüft: Ist die Leistung im Vertrag? Wer zahlt? Welche Werkstatt darf und kann? Wen ruft sie an? Daraus entstehen Mailentwürfe, die ein Mensch freigibt. Antworten der Werkstätten werden zugeordnet und zu Terminen, Aufgaben und Erinnerungen. Was die Daten nicht hergeben, wird eine Rückfrage und keine Vermutung.

![Anfrage mit Entscheidungsweg](docs/bild.png)

## Ausprobieren

**Demo im Browser: https://denismusolin.github.io/Flottenfuchsprobecase/**

Die Demo braucht keinen Server. Regeln und Datenbank laufen im Browser, jeder Besuch hat eigene Daten.

## Lokal starten

Node.js ab 22.18, sonst nichts:

```bash
npm start        # http://localhost:3000
```

Zum Entwickeln einmal `npm install`, dann `npm test` und `npm run typecheck`.

**Durchspielen in drei Minuten:** Anfrage R5 öffnen und den Entscheidungsweg lesen. Unter „Posteingang“ die zehn Antworten einzeln einspielen. Danach unter „Mensch nötig“ ansehen, was offen bleibt. „Zurücksetzen“ beginnt von vorne.

## Abgabe

| Gefragt | Wo |
| --- | --- |
| Datenmodell | [docs/datenmodell.md](docs/datenmodell.md), [src/db/schema.sql](src/db/schema.sql) |
| Bereinigte Freigabe-Matrix | [ergebnisse/freigabe_matrix.csv](ergebnisse/freigabe_matrix.csv) |
| Verträge und Leistungen | [ergebnisse/vertraege_leistungen.csv](ergebnisse/vertraege_leistungen.csv) |
| Leistungspakete, in unsere Servicearten übersetzt | [ergebnisse/leistungspakete.csv](ergebnisse/leistungspakete.csv) |
| Fahrzeuge, Zulassung, Abrechnung | [ergebnisse/fahrzeuge.csv](ergebnisse/fahrzeuge.csv) |
| Bereinigungsprotokoll | [docs/bereinigungsprotokoll.md](docs/bereinigungsprotokoll.md) |
| Alle neun Anfragen, dazu der Stand nach den Antworten | [docs/anfragen.md](docs/anfragen.md) |
| Mailentwürfe zum Nachlesen | [docs/mailentwuerfe.md](docs/mailentwuerfe.md) |
| Entscheidungen, Annahmen, Grenzen, offene Fragen | [docs/entscheidungen.md](docs/entscheidungen.md) |

`npm run bericht` erzeugt alle Tabellen neu. Ein Test prüft, dass sie zum Code passen.

## Aufbau

```
daten/              Rohdaten, unverändert
konfig/             Auslegungen durch Menschen, jede mit wörtlichem Zitat aus der Quelle
src/import/         Lesen und Bereinigen, ein Adapter pro Leasinggeber
src/regeln/         Umfang, Abrechnung, Werkstatt, Kontakt, Mailtexte
src/antworten/      Antworten lesen, zuordnen, verarbeiten
src/ablauf.ts       Aufgaben, Termine, Erinnerungen
src/dienst.ts       alles, was ein Mensch auslösen kann
src/server.ts       HTTP-API
public/             Oberfläche
src/demo/           baut die Browser-Demo nach docs/ (npm run demo)
```

## Wenn ein Leasinggeber eine neue Freigabeliste schickt

1. Probelauf: `npm run freigaben:vergleich -- "Leasing B" neue_liste.csv` zeigt neue, entfallene und geänderte Freigaben, unbekannte Werkstätten und die Anfragen, die dadurch eine andere Werkstatt bekämen. Er ändert nichts.
2. Datei in `daten/` ersetzen, App stoppen, `servicetermin.db` löschen, neu starten.
3. Bei einer Mail statt einer Liste (Leasing C) zuerst `konfig/auslegung.json` anpassen. Der Import bricht ab, wenn ein Zitat nicht mehr in der Mail steht. So bleibt keine alte Auslegung unbemerkt.

Schritt 2 setzt im Prototyp auch laufende Anfragen zurück. Im Betrieb würde nur die Freigabe-Matrix getauscht.
