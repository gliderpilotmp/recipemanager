# Rezepte

Eine App für Handy und Browser (PWA): Rezepte sammeln, vom Foto einlesen, für mehrere Gerichte auf einmal einkaufen.

- **Rezepte** eintippen, aus Textdateien oder der Zwischenablage übernehmen oder vom Foto einlesen
- **Fotos** werden am Gerät gelesen (Tesseract, kostenlos, auch offline) oder auf Knopfdruck mit Claude, dann mit eigenem API-Schlüssel
- **Englische Rezepte**: Überschriften, Einheiten und gängige Zutaten werden am Gerät übersetzt, das ganze Rezept auf Knopfdruck mit Claude
- **Einkaufsliste** für ein oder mehrere Rezepte: gleiche Zutaten werden zusammengezählt und nach Abteilung sortiert
- **Portionen** umrechnen, **Kochmodus** mit großer Schrift und eingeschaltetem Bildschirm
- **Quelle** zu jedem Rezept als Link oder Text, Links aus importierten Anmerkungen werden übernommen
- **Export** als Sicherung (alles, mit Fotos), Textdatei oder PDF

## Wo liegen die Daten?

Auf dem eigenen Server, gedacht für eine Synology mit Container Manager. Ein kleiner Node-Server ohne Zusatzpakete liefert die App aus und speichert alles in einer SQLite-Datei. Es gibt ein Konto, mit dem man sich auf allen Geräten anmeldet. Jedes Gerät hält eine Kopie, damit die App offline weiterläuft, und gleicht später ab.

Der Claude-Schlüssel bleibt nur am jeweiligen Gerät. Bitte weder Sicherungen noch Schlüssel in dieses Repository legen.

**Einrichten:** [Anleitung für die Synology](synology/ANLEITUNG.md)

## Entwickeln

```bash
npm install
npm run server   # Server auf Port 8080, Daten in ./daten
npm run dev      # App dazu, in einem zweiten Terminal
npm test         # Tests für Mengen, Import, Einkaufsliste, Abgleich und Server
npm run paket    # fertiger Ordner für die Synology in paket/rezepte
```
