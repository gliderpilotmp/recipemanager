# Rezepte

Eine App für Handy und Browser (PWA): Rezepte sammeln, vom Foto einlesen, für mehrere Gerichte auf einmal einkaufen.

- **Rezepte** eintippen, aus Textdateien importieren oder vom Foto einlesen
- **Fotos** werden am Gerät gelesen (Tesseract, kostenlos, auch offline) oder auf Knopfdruck mit Claude, dann mit eigenem API-Schlüssel
- **Einkaufsliste** für ein oder mehrere Rezepte: gleiche Zutaten werden zusammengezählt und nach Abteilung sortiert
- **Portionen** umrechnen, **Kochmodus** mit großer Schrift und eingeschaltetem Bildschirm
- **Export** als Sicherung (alles, mit Fotos), Textdatei oder PDF

## Wo liegen die Daten?

Nur auf dem jeweiligen Gerät, im Speicher des Browsers. Es gibt keinen Server und kein Konto. Zum Übertragen dient „Dateien → Alle Rezepte sichern“ und „Sicherung einspielen“. Der Claude-Schlüssel liegt ebenfalls nur am Gerät und kommt in keine Sicherung. Bitte weder Sicherungen noch Schlüssel in dieses Repository legen.

## Entwickeln

```bash
npm install
npm run dev      # lokal starten
npm test         # Tests für Mengen, Import, Einkaufsliste, Sicherung
npm run build    # fertige App in dist/
```

## Veröffentlichen

Jeder Push auf `main` testet und baut die App und stellt sie über GitHub Pages online (`.github/workflows/pages.yml`). Dafür muss einmalig unter *Settings → Pages → Source* „GitHub Actions“ gewählt sein. Am Handy die Seite öffnen und „Zum Home-Bildschirm“ wählen.
