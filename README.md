# Aufmaß

Android-App zum Einmessen von Flächen, Linien und Punkten per Handy-GPS, für den Garten- und Landschaftsbau.
Export als JSON (Format „gartenplaner-aufmass“), PDF und PNG.

## Installieren

Neueste Version herunterladen: **[aufmass.apk](../../releases/latest/download/aufmass.apk)**

1. Den Link oben auf dem Handy öffnen, die Datei wird heruntergeladen.
2. Die Datei antippen. Android fragt beim ersten Mal, ob der Browser Apps installieren darf: erlauben.
3. „Installieren“ tippen.

## Updates

Die App prüft beim Start, ob es eine neue Version gibt, und zeigt dann oben „Jetzt aktualisieren“.
Deine Projekte bleiben bei Updates erhalten.

## Entwicklung

- Web-Oberfläche in `www/` (HTML, CSS, JavaScript ohne Build-Schritt), verpackt mit Capacitor.
- Eigene Android-Funktionen (Version, Bildschirm an, Selbst-Update): `android/app/src/main/java/de/mtheile/aufmass/AppToolsPlugin.java`.
- Jeder Push auf `main` baut über GitHub Actions eine signierte APK und veröffentlicht sie als Release `v<Nummer>`.
