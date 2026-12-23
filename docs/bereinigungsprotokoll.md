# Bereinigungsprotokoll

<!-- Erzeugt mit „npm run bericht“, bitte nicht von Hand ändern. -->

Rohdaten in `daten/` bleiben unverändert. Was unklar ist, bleibt als unklar markiert.

## Offen, jemand muss nachfragen (26)

| Bereich | Betrifft | Befund | Umgang |
| --- | --- | --- | --- |
| Abrechnung | L-TEST10J | Keine Standard-Abrechnung hinterlegt. | Bleibt leer. Die Abrechnung ergibt sich erst aus dem geklärten Leistungsumfang. |
| Abrechnung | W-TEST7G, SERVICE | Standard „über Flottenfuchs“, Ausnahme „Selbstzahler“ (Kundenliste). | Die Ausnahme ist genauer und gewinnt vorläufig (vermutet). Vor der Rechnung beim Kunden bestätigen. |
| Abrechnung | G-TEST3C, PICKERL | Ausnahme „über Flottenfuchs“ (ohne Quelle), laut Vertrag ist die Leistung aber enthalten. | Der Vertrag gewinnt, weil die Ausnahme keine Quelle hat. Rückfrage an den Kunden läuft parallel. |
| Fahrzeuge | L-TEST4D; G-TEST8H | Kein Pickerl-Termin hinterlegt. | Beim nächsten Werkstattbesuch die Plakette ablesen lassen. |
| Fahrzeuge | MD-TEST6F | Nächstes Service: „demnächst“, kein Datum. | Ohne Zieldatum planen, Fälligkeit beim Fahrer erfragen. |
| Freigaben | Leasing B, Code BRK | Bremsen (BRK) haben in unseren Servicearten keine Entsprechung. | Freigabe wird gespeichert, aber nicht verwendet. Vorschlag: eigene Serviceart „Reparatur/Bremsen“ anlegen. |
| Freigaben | Leasing A: Reifen Testner, REIFEN; Leasing B: Reifen Testner OG, TYR | Kein Ablaufdatum angegeben, als unbefristet angenommen. | Als vermutet gekennzeichnet. |
| Freigaben | Leasing A: AH Musterhofer, SERVICE; Leasing A: AH Musterhofer, PICKERL | Zweite Zeile mit kürzerer Gültigkeit (31.12.2026 statt 31.12.2027, freigaben_leasing_a.csv, Zeile 9). | Die weitergehende Zeile gilt. Bis zum früheren Datum stimmen beide überein, danach beim Leasinggeber nachfragen. |
| Freigaben | Leasing C: Autohaus Musterhofer GmbH, SERVICE; Leasing C: Autohaus Musterhofer GmbH, PICKERL; Leasing C: Autohaus Musterhofer – Filiale Mödling, SERVICE; Leasing C: Autohaus Musterhofer – Filiale Mödling, PICKERL; Leasing C: Reifen Testner OG, REIFEN; Leasing C: Autohaus Fiktiva Graz, SERVICE; Leasing C: Autohaus Fiktiva Graz, PICKERL | Mail nennt kein Ablaufdatum, Stand 03/2026. | Als vermutet gekennzeichnet. |
| Freigaben | Leasing C: Werkstatt Platzhalter KG, SERVICE; Leasing C: Werkstatt Platzhalter KG, PICKERL | Die Mail nennt für Platzhalter keine Leistungen. Angenommen: Service und Pickerl, da Reifen nur über Testner laufen. | Als vermutet gekennzeichnet. |
| Pakete | Leasing C Komfort | Pickerl: „siehe AGB“. Die AGB liegen nicht vor. | Pickerl gilt als unklar. AGB bei Leasing C anfordern. |
| Pickerl | W-TEST1A | Hinterlegt ist 01/2027. Aus der Erstzulassung 09/2024 ergäben sich nach der 3-2-1-Regel 09/2027 und 09/2029. | Hinterlegten Termin verwenden, aber Lochung der Plakette prüfen lassen. |
| Pickerl | W-TEST2B | Hinterlegt ist 09/2027. Aus der Erstzulassung 05/2023 ergäben sich nach der 3-2-1-Regel 05/2026 und 05/2028. | Hinterlegten Termin verwenden, aber Lochung der Plakette prüfen lassen. |
| Pickerl | G-TEST3C | Hinterlegt ist 12/2026. Aus der Erstzulassung 02/2025 ergäben sich nach der 3-2-1-Regel 02/2028 und 02/2030. | Hinterlegten Termin verwenden, aber Lochung der Plakette prüfen lassen. |
| Pickerl | W-TEST5E | Hinterlegt ist 05/2027. Aus der Erstzulassung 01/2024 ergäben sich nach der 3-2-1-Regel 01/2027 und 01/2029. | Hinterlegten Termin verwenden, aber Lochung der Plakette prüfen lassen. |
| Verträge | LB-88812, REIFEN | Widerspruch: Paket B-ALLIN sagt „ja“, Einzelangabe sagt „nein“. Abrechnungsliste: Leasing (Kundenliste). | Gilt als unklar. Vertragskopie bzw. Bestätigung vom Leasinggeber einholen. |
| Verträge | LA-2024-0190 | Einzelangaben unvollständig, es fehlen: ERSATZWAGEN, GLAS. | Fehlende Leistungen gelten als unklar, nicht als „nein“. |
| Verträge | LB-90377, SERVICE | Widerspruch: Paket B-NONE sagt „nein“, Einzelangabe sagt „ja“. Abrechnungsliste: über Flottenfuchs (Mail Kunde 05/2026). | Gilt als unklar. Vertragskopie bzw. Bestätigung vom Leasinggeber einholen. |
| Verträge | LC-4502 | Leistungsumfang fehlt ganz. Notiz: Kunde: "irgendwas mit Service dabei" | Alle Leistungen gelten als unklar. Beim Leasinggeber anfragen. |
| Werkstätten | Autohaus Fiktiva Graz | Marken laut Liste: Skoda. Notiz: macht laut eigener Aussage auch Fremdmarken. | Fremdmarken gelten nur als vermutet, die Mail fragt ausdrücklich nach. |
| Werkstätten | Autoservice Dummy | Keine Mailadresse, nur Telefon. | Kein Mailentwurf möglich. Nur vorschlagen, wenn keine Werkstatt mit Mailadresse passt. |
| Zulassung | W-TEST2B | Operating Leasing, aber Zulassungsbesitzer ist der Kunde (Beispiel Bau GmbH). Bei allen anderen Operating- und Restwertverträgen ist es der Leasinggeber. | Kein Einfluss auf Umfang oder Abrechnung, beide folgen dem Vertrag. Beim Kunden bestätigen lassen. |
| Zulassung | L-TEST4D | Keine Zulassungsdaten vorhanden: FIN, Erstzulassung und Besitzer fehlen. | Zulassungsschein beim Kunden anfordern. Die Mail sagt offen, dass die FIN nachgereicht wird. |
| Zulassung | W-TEST7G | Erstzulassung nur als Monat (12.2020). | Für die Pickerl-Berechnung ausreichend, Tag nachtragen. |
| Zulassung | G-TEST8H | FIN „TESTFIN000000008“ hat 16 statt 17 Zeichen. | FIN nicht in die Mail übernehmen, Zulassungsschein anfordern. |
| Zulassung | L-TEST10J | Erstzulassung fehlt. | Zulassungsschein anfordern. |

## Von einem Menschen ausgelegt (konfig/auslegung.json) (4)

| Bereich | Betrifft | Befund | Umgang |
| --- | --- | --- | --- |
| Fahrzeuge | W-TEST7G | Kein Leasinggeber und kein Vertrag vorhanden, Zulassungsbesitzer ist der Kunde. | Als gekauftes Fahrzeug behandelt (vermutet): keine Leasing-Freigabe nötig. |
| Kontakte | Bernd Test | Laut Kontaktliste „ausgeschieden 31.10.2026“, Notiz: Fahrzeug seither bei der Teamleitung. | Nicht als Ansprechperson verwenden, die Teamleitung übernimmt. Der Grund bleibt intern und steht in keiner Mail an Werkstätten. |
| Kontakte | Clara Muster | Laut Kontaktliste „aktiv“, Notiz: in Karenz bis 03/2027 laut HR-Info des Kunden. | Nicht als Ansprechperson verwenden, die Teamleitung übernimmt. Der Grund bleibt intern und steht in keiner Mail an Werkstätten. |
| Werkstätten | W02 + W08 | Gleiche Adresse (Beispielgasse 3, 1210 Wien) und gleiche Telefonnummer, nur die Schreibweise des Namens unterscheidet sich. | Zu W02 zusammengeführt. Beide Mailadressen bleiben, damit Antworten von beiden erkannt werden. Bitte einmal bei der Werkstatt bestätigen. |

## Automatisch bereinigt (17)

| Bereich | Betrifft | Befund | Umgang |
| --- | --- | --- | --- |
| Abrechnung | L-TEST4D, REIFEN | Standard „Leasing“, die Leistung ist aber nicht im Vertrag. Ausnahme: Selbstzahler (Vertrag). | Vertrag und Ausnahme stimmen überein, der Standard pro Fahrzeug ist zu grob und verliert. |
| Fahrzeuge | W-TEST5E | Vertragsnummer „LC 4471“ statt „LC-4471“. | Schreibweise des Vertrags übernommen. |
| Fahrzeuge | MD-TEST6F | Fahrzeugliste sagt Leasing B, der Vertrag LA-2024-0190 sagt Leasing A. | Leasing A übernommen: Vertrag, Nummernkreis und Zulassungsbesitzer stimmen überein. |
| Fahrzeuge | FZ01 + FZ09 | „w-test 1a“ ist dasselbe Fahrzeug wie W-TEST1A: gleiches Kennzeichen, gleicher Vertrag, gleiche Fahrerin; beide Zulassungszeilen haben dieselbe FIN. | Zu FZ01 zusammengeführt. Höherer km-Stand (58200 statt 57900) und vollständigere Angaben gewinnen. Es sind also 9 Fahrzeuge, nicht 10. |
| Freigaben | Leasing A: KFZ Beispielmayr, SERVICE; Leasing A: KFZ Beispielmayr, PICKERL | Abgelaufen am 30.06.2026. | Bleibt gespeichert, wird nicht verwendet. |
| Freigaben | Leasing B: Beispielmayr KFZ-Technik e.U., 57A | Doppelte Zeile (freigaben_leasing_b.csv, Zeile 4). | Einmal übernommen. |
| Freigaben | Leasing B: Autohaus Musterhofer GmbH, SRV | Abgelaufen am 31.10.2026. | Bleibt gespeichert, wird nicht verwendet. |
| Freigaben | Leasing B: Musterhofer Moedling, SRV | Erst ab 01.01.2027 gültig. | Bleibt gespeichert, wird vorher nicht verwendet. |
| Freigaben | Leasing A: AH Musterhofer | Schreibweise weicht ab von W01 Autohaus Musterhofer GmbH. | Über Namenskern und PLZ zugeordnet. |
| Freigaben | Leasing A: Musterhofer Mödling; Leasing B: Musterhofer Moedling | Schreibweise weicht ab von W06 Autohaus Musterhofer – Filiale Mödling. | Über Namenskern und PLZ zugeordnet. |
| Freigaben | Leasing A: KFZ Beispielmayr; Leasing B: Beispielmayr KFZ-Technik e.U. | Schreibweise weicht ab von W02 Kfz-Technik Beispielmayr. | Über Namenskern und PLZ zugeordnet. |
| Freigaben | Leasing A: Reifen Testner | Schreibweise weicht ab von W03 Reifen Testner OG. | Über Namenskern und PLZ zugeordnet. |
| Freigaben | Leasing A: Fiktiva Graz; Leasing B: Auto Fiktiva GmbH | Schreibweise weicht ab von W04 Autohaus Fiktiva Graz. | Über Namenskern und PLZ zugeordnet. |
| Freigaben | Leasing A: Glas-Blitz; Leasing B: Glasblitz Demo | Schreibweise weicht ab von W05 Glas-Blitz Demo GmbH. | Über Namenskern und PLZ zugeordnet. |
| Verträge | LA-2025-0033 | Paket nur als Name angegeben: „Wartung ohne Reifen“. | Über den Namen eindeutig A-WOR zugeordnet. |
| Verträge | LC-4471 | Paket nur als Name angegeben: „Komfort Plus“. | Name stimmt mit der Paketdefinition überein (Leasing C führt keine Codes). |
| Zulassung | W-TEST1A | Zwei Zulassungszeilen mit derselben FIN (Scan und Kundenliste). | Der Scan gewinnt, die Kundenliste ist unvollständig. |
