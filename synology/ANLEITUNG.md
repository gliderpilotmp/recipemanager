# Rezepte auf der Synology einrichten

## 1. Ordner hochladen

Öffne die File Station und lade den Ordner `rezepte` aus diesem Paket in den gemeinsamen Ordner `docker`. Danach gibt es dort `docker/rezepte` mit `app`, `daten`, `server.mjs` und `docker-compose.yml`.

## 2. Projekt anlegen

1. Container Manager öffnen, links **Projekt**, dann **Erstellen**.
2. Als Namen `rezepte` eintragen und als Pfad `/docker/rezepte` wählen.
3. Die vorhandene `docker-compose.yml` verwenden. Fragt das NAS nicht danach, lade die Datei aus dem Paket hoch.
4. Einen Webportal-Schritt überspringen und das Projekt starten.

Jetzt läuft die App im Heimnetz unter `http://IP-DEINES-NAS:8480`. **Öffne sie gleich und lege dein Konto an.** Bis dahin könnte das jeder in deinem Netz tun, danach ist die Registrierung geschlossen.

## 3. Sichere Adresse über Tailscale

Zum Installieren am Handy und für die Offline-Kopie verlangt der Browser HTTPS. Das übernimmt Tailscale:

1. In der [Tailscale-Verwaltung unter DNS](https://login.tailscale.com/admin/dns) MagicDNS und **HTTPS Certificates** einschalten. Der Name deines NAS erscheint dadurch in öffentlichen Zertifikatslisten, erreichbar ist es trotzdem nur in deinem Tailnet.
2. In DSM unter *Systemsteuerung → Terminal & SNMP* SSH kurz einschalten, dann am Computer im Terminal:

   ```
   ssh DEIN-DSM-NAME@IP-DEINES-NAS
   sudo tailscale serve --bg --https=8443 8480
   ```

   Der Befehl zeigt die Adresse an, etwa `https://nas.dein-netz.ts.net:8443`. Er gilt auch nach einem Neustart.
3. SSH in DSM wieder ausschalten.

Rückgängig: `sudo tailscale serve --https=8443 off`

## 4. Am Handy

Tailscale einschalten, die `https`-Adresse öffnen, anmelden und „Zum Home-Bildschirm“ (iPhone: Safari, Teilen) oder „App installieren“ (Android: Chrome) wählen. Ohne Verbindung zum NAS arbeitest du mit der Kopie am Gerät weiter, abgeglichen wird später.

Verwende auf jedem Gerät immer dieselbe Adresse, denn jede Adresse hat eine eigene Kopie.

## Sicherung

Der Server legt täglich eine Kopie in `docker/rezepte/daten/sicherung` ab und behält sieben Tage. Die Kopien liegen auf demselben NAS. Nimm `docker/rezepte/daten` deshalb zusätzlich in Hyper Backup auf.

## Neue Version

Projekt stoppen, `app` und `server.mjs` ersetzen, Projekt starten. **Den Ordner `daten` nicht anfassen.**

## Passwort vergessen

Es gibt keinen Weg zurück zum alten Passwort. Die Daten bleiben erhalten, wenn du bei laufendem Projekt über SSH nur das Konto löschst und danach neu anlegst:

```
sudo docker exec rezepte node -e "const{DatabaseSync}=require('node:sqlite');new DatabaseSync('/daten/rezepte.db').exec('DELETE FROM account; DELETE FROM sessions')"
```
