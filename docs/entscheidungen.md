# Entscheidungen, Annahmen, Grenzen, offene Fragen

## So entscheidet das System

**Leistung im Vertrag**
- Paket und Einzelangabe müssen zusammenpassen. Widerspruch oder Lücke heißt „unklar“, nie „nein“.
- Unklar und eine Werkstatt passt in jedem Fall (R5): Termin mit Vorbehalt anfragen, keine kostenpflichtigen Arbeiten vor der Klärung.
- Unklar und keine Werkstatt passt sicher (R8): keine Mail an eine Werkstatt, zuerst Leasinggeber und Kunde fragen.
- Nicht enthalten (R4): keine Leasing-Freigabe nötig, Werkstatt aus unserer Liste.

**Abrechnung**, von stark nach schwach:
1. Leistungsumfang des Vertrags
2. Ausnahme mit Beleg (Vertrag, Kundenmail)
3. Ausnahme ohne Beleg
4. Standard pro Fahrzeug

Eine schwächere Quelle überschreibt nie eine stärkere, sie löst eine Rückfrage aus (R3, R9).

Bei unklarer Abrechnung geht die Anfrage trotzdem hinaus, wenn die Werkstatt feststeht. Zur Rechnung steht darin: Empfänger wird geklärt, bis dahin nichts verrechnen und keine kostenpflichtigen Arbeiten beginnen.

**Kostenvoranschlag:** Bei Leasing stimmt der Leasinggeber zu, sonst der Kunde. Wir leiten ihn nur weiter.

**Werkstatt**
- Bei Leasing Pflicht: Freigabe für Leistung und Marke, gültig heute und am Zieldatum, dazu dieselbe Region.
- Ohne Leasing: aus unserer Liste, weil wir Kontakt und Marken dort kennen. Ein Kundenwunsch geht vor.
- Mehrere passen: gleiche Postleitzahl vor gleicher Region, dann erreichbar per Mail und ohne Vorbehalt. Bei Gleichstand wählt ein Mensch. Die Alternativen bleiben sichtbar und wählbar.
- Keine passt: keine Mail, sondern Anfrage beim Leasinggeber. Glas bei Leasing C läuft nur über die Hotline (R6).

**Kontaktperson**
- Wer fährt, stimmt den Termin ab. Die Teamleitung wird informiert.
- Nicht erreichbar (R2, R6): Teamleitung. Poolfahrzeug: zuständige Person am Standort. Sonst: Fuhrpark.
- Karenz oder Austritt bleiben intern und stehen in keiner Mail.

**Termin bestätigt** heißt: Die angefragte Werkstatt nennt Datum und Uhrzeit, das Fahrzeug ist eindeutig, und keine offene Aufgabe steht dagegen. Alles andere ist „vorläufig“ oder kein Termin. Telefonische Termine trägt ein Mensch mit Quelle ein.

**Antworten**
- Zuordnung über Kennzeichen, Absender, Ansprechperson, Modell und bisherigen Termin. Ohne exaktes Kennzeichen braucht es mindestens zwei Hinweise und klaren Abstand zur nächsten Anfrage. Sonst ordnet ein Mensch zu.
- Mehrdeutig („Donnerstag um 9“): kein Termin, Rückfrage mit beiden möglichen Daten.
- Verschiebung: Der neue Termin ersetzt den alten samt Erinnerungen.
- Absage: Der bisherige Termin gilt nicht mehr als bestätigt. Nennt die Werkstatt später Datum und Uhrzeit, ist die Absage erledigt.
- Falsche Person (Hans Demo, private Adresse): zählt nicht als Bestätigung. Wir rufen an und antworten nicht an die private Adresse.

**Erinnerungen**
- Teamleitung sofort bei Bestätigung. Ansprechperson sieben Tage vorher und am letzten Werktag davor, über ihren bevorzugten Kanal.
- Wir intern: zwei Werktage ohne Antwort der Werkstatt, und am Werktag nach dem Termin wegen Rechnung und km-Stand.

## Annahmen

- Stichtag ist der 30.11.2026. Danach läuft die Uhr mit dem Datum der eingespielten Mails. Die Werkstattmails gelten dabei als am Stichtag versendet.
- Ein Fahrzeug ohne Leasinggeber und Vertrag ist gekauft (W-TEST7G).
- W02 und W08 sind dieselbe Werkstatt: gleiche Adresse, gleiches Telefon.
- Eine Freigabe ohne Ablaufdatum gilt weiter, aber nur als „vermutet“.
- Unsere Werkstattliste nennt keine Leistungen. Als Beleg gilt, dass irgendein Leasinggeber die Leistung dort freigegeben hat.
- „Umgebung“ von Wien umfasst die Postleitzahlen 1xxx und 23xx.

## Was das System nie allein tut

- Mails versenden. Jeder Entwurf wartet auf eine Freigabe.
- Kosten oder Kostenvoranschläge freigeben.
- Bei widersprüchlichen Verträgen festlegen, wer zahlt.
- Einen Termin aus einer fremden oder mehrdeutigen Nachricht eintragen.
- Beurteilen, ob ein Auto fahrsicher ist. Bei auffälligen Bremsen entsteht sofort eine Aufgabe zum Anrufen.

## Grenzen des Prototyps

- Kein echter Mailversand und Mailempfang. Erinnerungen werden geplant, aber nicht verschickt.
- Keine Anmeldung und keine Rollen. Der Server ist deshalb nur lokal erreichbar.
- Die öffentliche Demo läuft allein im Browser. Zwei Personen sehen dort nicht denselben Stand, und mit dem Schließen des Tabs sind Änderungen weg.
- Antworten und Notizen werden mit festen Mustern gelesen. Getestet sind die zehn Beispiele und einige Varianten. Unbekannte Formulierungen landen meist bei einem Menschen, einzelne können aber falsch verstanden werden.
- Die Region ist eine Liste von Postleitzahlen, keine Entfernung.
- Feiertage sind bis Ende 2027 hinterlegt.
- Eine neue Freigabeliste lässt sich prüfen, das Übernehmen setzt laufende Anfragen zurück.

**Nächste Schritte:** Postfach anbinden, Anmeldung, Freigabelisten im laufenden Betrieb tauschen. Danach ein Sprachmodell als zweite Meinung für Mails, die die Muster nicht verstehen. Entscheiden würden weiterhin die Regeln.

## Offene Fragen an Flottenfuchs

1. **Was gilt bei Widerspruch, Paket oder Einzelangabe?** Betrifft LB-90377 (Service) und LB-88812 (Reifen). Bisher: unklar.
2. **Wer fordert bei Leasing B die Freigabenummer an,** wir oder die Werkstatt, und über welche Adresse?
3. **Darf ein Kunde wünschen, dass wir abrechnen, obwohl die Leistung im Leasing enthalten ist?** Betrifft G-TEST3C. Bisher: Der Vertrag gewinnt.
4. **Wer gibt Kostenvoranschläge frei, und ab welchem Betrag?** Bekannt ist nur Leasing C mit 600 € netto.
5. **Wie erreichen wir Leasing A und B?** In den Daten fehlen die Adressen.
6. **Wofür ist Werkstatt Platzhalter bei Leasing C freigegeben,** und geht es 2027 weiter? Die Mail nennt keine Leistungen.
7. **Brauchen wir eine Serviceart für Reparaturen?** Leasing B führt Bremsen als eigenen Code, wir nicht.
