# Testdaten Praxis-Case „Servicetermin buchen“

Alle Daten sind frei erfunden: Leasinggeber („Leasing A/B/C“), Werkstätten, Personen, Kennzeichen, Telefonnummern und Mailadressen (@example.com). Die Freigabelisten bilden keine echten Regeln realer Leasinggeber ab. Die Service-Adresse von Flottenfuchs ist hier ein Platzhalter: `service@flottenfuchs.example.com`. FIN-Nummern sind Fantasiewerte (TESTFIN…).

Abrechnungsarten: **Leasing** (in der Leasingrate inkludiert), **Selbstzahler** (Kunde zahlt die Werkstatt direkt), **über Flottenfuchs** (wir zahlen und verrechnen weiter).

Vertragsarten in den Daten: Restwertleasing, Operating Leasing, Finanzierungsleasing, Kauf. Welche Leistungen enthalten sind, hängt vom Vertrag ab, nicht von der Vertragsart.

Stichtag für den Case: **30.11.2026**.

| Datei | Inhalt |
|---|---|
| `fahrzeuge.csv` | Fahrzeugliste (Export aus der Plattform), inkl. Standard-Abrechnung pro Fahrzeug |
| `zulassung.csv` | Zulassungsdaten (Kennzeichen, FIN, Erstzulassung, Zulassungsbesitzer), teils aus Scans, teils aus Kundenlisten |
| `abrechnung_ausnahmen.csv` | Abweichende Abrechnung pro Fahrzeug und Serviceart |
| `leasingvertraege.csv` | Leasingverträge: Vertragsart, Leistungspaket und/oder einzelne inkludierte Leistungen |
| `leistungspakete.csv` | Leistungspakete je Leasinggeber, in deren eigener Benennung |
| `kontakte.csv` | Fahrer:innen, Teamleitungen, Fuhrpark-Ansprechpersonen |
| `kunden.csv` | Kunden mit Hinweisen |
| `werkstaetten.csv` | Unsere interne Werkstattliste |
| `servicearten.csv` | Unsere internen Serviceart-Codes |
| `freigaben_leasing_a.csv` | Freigabeliste Leasing A (eine Zeile pro Werkstatt) |
| `freigaben_leasing_b.csv` | Freigabeliste Leasing B (eine Zeile pro Werkstatt und Leistung; Codes: SRV = Service, 57A = Pickerl, TYR = Reifen, GLS = Glas, BRK = Bremsen) |
| `freigaben_leasing_c_mail.txt` | Freigaben Leasing C, nur als Mailtext |
| `servicetermin_anfragen.json` | Neun Klicks auf „Servicetermin buchen“ |
| `antworten/` | Antworten, die danach an der Service-Adresse eingehen |

Die Dateien stimmen nicht immer überein. Das ist Absicht.
