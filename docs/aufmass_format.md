# Austauschformat „gartenplaner-aufmass“ (Version 1)

Datei: JSON, UTF-8, Endung `.json`. Beispiel: `aufmass_beispiel.json`.

## Kopf
| Feld | Pflicht | Bedeutung |
|---|---|---|
| `format` | ja | immer `"gartenplaner-aufmass"` |
| `version` | ja | immer `1` |
| `name` | nein | Name des Aufmaßes / Kunden |
| `datum` | nein | `JJJJ-MM-TT` |
| `einheit` | nein | immer `"m"` (alle Maße in Metern, Dezimalpunkt) |
| `punkte_ref` | nein | 2 Bezugspunkte `{name, x, y}` zum passgenauen Anlegen im Planer |
| `elemente` | ja | Liste der eingemessenen Elemente |

## Koordinaten
- `x`, `y` in Metern ab einem frei gewählten Nullpunkt (z. B. Hausecke).
- Richtung der Achsen ist egal: Der Planer dreht/verschiebt beim Einfügen über die Bezugspunkte.

## Elemente mit Umriss (Linie oder Fläche)
`{ "typ", "name", "geschlossen", "punkte": [ {x, y}, … ] }`
- `geschlossen: true` = Fläche (letzter Punkt NICHT wiederholen), `false` = Linie.
- Mindestens 3 Punkte bei Flächen, 2 bei Linien.

Erlaubte `typ`-Werte (wie im Gartenplaner):
- Flächen: `gebaeude`, `ueberdachung`, `rasen`, `terrasse`, `pflaster`, `kies`, `beet`, `treppe`, `wasser` (Pool/Teich), `bodendecker`
- Linien: `mauer`, `zaun`, `hecke`, `einfassung`, `rinne`, `leitung`
- Unbekannte Typen werden als einfache Fläche bzw. Linie übernommen.
- Optional bei `leitung`: `"art": "wasser" | "strom" | "schmutz" | "regen" | "drainage" | "gas"`.

## Abzugsflächen (Erweiterung der Aufmaß-App)
Flächen dürfen zusätzlich diese optionalen Felder haben:
- `id`: kurze Kennung der Fläche, z. B. `"f1"` (eindeutig innerhalb der Datei)
- `abzug`: Liste von `id`s anderer Flächen, die aus dieser Gesamtfläche herausgerechnet werden, z. B. `["f2", "f3"]`
- `flaeche_brutto`: Fläche des Umrisses in m²
- `flaeche_netto`: Fläche nach Abzug in m² (nur der Teil der Abzugsflächen, der innerhalb liegt; Überlappungen zählen einmal)

Die abgezogenen Flächen stehen außerdem ganz normal mit allen Punkten als eigene Elemente in `elemente`.
Beispiel: `{ "typ": "rasen", "name": "Rasen", "geschlossen": true, "id": "f1", "abzug": ["f2"], "flaeche_brutto": 185.42, "flaeche_netto": 166.10, "punkte": [ … ] }`

Höhen an Eckpunkten von Flächen/Linien werden als eigene Höhenpunkte exportiert, Name `"<Elementname> P<Nr>"`.

## Einzelpunkte
- Höhenpunkt: `{ "typ": "hoehe", "name", "x", "y", "h" }` (h in m, z. B. OKFF = 0.00)
- Baum / Pflanze: `{ "typ": "baum", "name", "x", "y", "durchmesser" }` (Kronendurchmesser in m)
- Sonstiger Punkt: `{ "typ": "punkt", "art": "schacht" | "hofablauf" | "hahn" | "stromkasten", "name", "x", "y" }`

## Import im Gartenplaner (noch zu bauen)
- Alles kommt als **Bestand** in das geöffnete Projekt.
- Mit `punkte_ref`: die zwei Punkte im Plan (z. B. im Luftbild) anklicken → Aufmaß liegt passgenau. Ohne: Einfügen in der Planmitte.
