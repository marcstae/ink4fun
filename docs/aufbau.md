# Eine eigene Installation

[Zurück zur Übersicht](../README.md) · [Architektur und Datenfluss](../README.md#architektur-und-datenfluss)

Eine Installation gehört genau zwei Personen. Beide verwenden dieselbe Web-App, aber jedes Konto hat eine eigene Anmeldung, ein eigenes Display und eigene Widget-Einstellungen. Der Geschenkablauf ist optional.

## 1. Das Paar festlegen

`npm ci` legt beim ersten Aufruf eine lokale Kopie von [profile.example.json](../pb/pb_hooks/profile.example.json) als `pb/pb_hooks/profile.json` an. Der [Schnellstart](../README.md#selbst-ausprobieren) verwendet zwei Beispielkonten. Für eigene Namen bearbeite die Kopie **vor dem ersten `npm run setup` und vor dem Build**.

| Feld | Bedeutung |
| --- | --- |
| `sender` | Schenkt den Rahmen und wartet zuerst vor einem weissen Display. |
| `recipient` | Öffnet das Türchen und zeichnet das Herz. |
| `defaults` | Ausgangswerte für Ort, Kanton und Tankkosten. Später pro Display änderbar. |
| `library` und `stickers` | Der mitgelieferte Katalog heisst `starter`. Einträge und Dateinummern gehören zusammen. Nummer 24 ist die Otterkarte. Der Katalog fasst 24 bis 99 Einträge, jeder braucht eine Bilddatei mit seiner zweistelligen Nummer. |
| `otaHost` | Hostname für optionale Firmware-Updates, ohne `https://` und ohne Pfad. |

Die beiden Kontonamen beginnen mit einem Kleinbuchstaben und verwenden bis zu 24 Zeichen aus `a–z`, `0–9` und Bindestrich. Die App schreibt den ersten Buchstaben gross. Die Namen sind zugleich Kennungen in Datenbank und Firmware. Ein späteres Umbenennen erfordert eine Migration. Für die endgültige Einrichtung nach einer Probe ist ein frischer Projektordner am einfachsten.

**Das Profil ist Teil der App.** Darin dürfen nur Anzeigedaten stehen. Passwörter, WLAN-Profile und Schlüssel gehören ausschliesslich in die privaten Dateien. Das [Setup](../tools/setup.mjs) erzeugt zufällige Zugangsdaten. `npm run invitations` erstellt zwei getrennte HTML-Karten, die du lokal öffnen und drucken kannst. Für die Adresse auf den Karten setze vorher `LOVE_ORIGIN` auf die endgültige HTTPS-Adresse ohne abschliessenden Schrägstrich.

## 2. App und Datenbank betreiben

Für die Probe startet `npm run local` die gebaute App und PocketBase auf dem eigenen Rechner. Zwei getrennte Browserprofile verhindern, dass die zweite Anmeldung die erste ersetzt. Du kannst das Herz und die Antwort durchspielen, auch wenn während der Probe kein Gerät den Empfang bestätigt. Über **Hilfe → Einführung beenden** wechseln beide Konten direkt in den Alltag.

Für den Betrieb mit zwei Rahmen eignet sich [Docker Compose](../compose.yaml). Auf dem Rechner mit dem fertig eingerichteten Profil einmal `npm run setup` ausführen. Die Web-App braucht auf dem Server `.private/server.json`, PocketBase zusätzlich `.private/internal`. Die Zugangskarten, `access.json`, `devices.json` und die Signaturschlüssel bleiben auf dem Einrichtungsrechner.

```sh
cp deploy/config.example .env
# In .env die eigene HTTPS-Adresse als LOVE_ORIGIN eintragen.
docker compose up -d --build --wait
```

Die App lauscht standardmässig auf `127.0.0.1:3240`. Ein HTTPS-Reverse-Proxy oder Tunnel leitet die konfigurierte Adresse dorthin. PocketBase bleibt im internen Docker-Netz. Beim Umzug von einem lokalen Test in Docker entsteht ein neuer Datenbestand im Volume `data`. Für ein vorhandenes System Datenbank, Profil und zugehörige Schlüssel gemeinsam sichern und wiederherstellen.

### Schutz im laufenden Betrieb

Die Startseite gibt bei jedem Abruf einen neuen Zufallswert für ihre Skripte aus. Der Browser prüft ihn anhand der Content Security Policy. Beim Reverse-Proxy müssen HTML und Sicherheitsheader aus derselben Antwort stammen. Die Startseite, `/api/` und die Firmware-Pfade vom gemeinsamen Cache ausnehmen. Für `/sw.js` das vom Server gesetzte `no-cache` beibehalten, damit der Browser auf eine neue Version prüfen kann.

Bei der Passwortanmeldung zählen Fehlversuche je Konto über beide App-Adressen hinweg. Nach fünf Fehlern innerhalb einer Minute nennt die nächste Antwort mit Status `429` die verbleibende Wartezeit in `Retry-After`. Pro Konto läuft höchstens eine Passwortprüfung gleichzeitig. Die gemeinsame Obergrenze liegt bei zwölf Prüfungen pro Minute, davon höchstens zehn für ein Konto. Die Zähler liegen im Webprozess. Sie starten bei einem Neustart neu und gelten für die hier beschriebene einzelne Webinstanz. Ein Browser, in dem du dich schon einmal angemeldet hast, zählt getrennt. Fremde Fehlversuche sperren ihn deshalb nicht aus.

Ein neues Passwort in `server.json` beendet nach dem Neustart des Webdienstes alle Sitzungen dieses Kontos. Ein Wechsel zu Pocket ID beendet die Sitzungen beider Konten.

Nach einem Update vergleicht die geöffnete App ihre Build-Nummer mit dem Server. Sie lädt sich einmal neu, sobald nichts mehr in Arbeit ist: kein Versand, keine angefangene Zeichnung, kein Dialog und keine ungespeicherte Einstellung. Bis dahin laufen Uhr und Einführung weiter und sie bietet «Neu laden» an, ausser die Zeichnung liess sich nicht lokal sichern. Während eines Neustarts zeigt sie eine eigene Seite und versucht es wieder, ohne neue Anmeldung.

Ein grosser Bildauftrag und zwei Vorschauen können gleichzeitig laufen. Hochgeladene Daten liest der Server vorher vollständig ein, damit eine abgebrochene Verbindung niemanden blockiert. Bei voller Warteschlange antwortet der Server mit `503` und einer Wartezeit. Die Displays holen ihre Karten unabhängig von diesen Warteschlangen ab. Die [Compose-Datei](../compose.yaml) begrenzt zusätzlich CPU, Arbeitsspeicher und Prozesszahl für jeden Dienst.

**Optionaler Länderfilter.** Der Filter gehört zum vorgeschalteten Proxy. Die lokale Demo und Docker Compose enthalten keine Ländersperre. Für eine Installation in der Schweiz kannst du bei Cloudflare die Aktion «Block» mit der Bedingung [`ip.src.country ne "CH"`](https://developers.cloudflare.com/ruleset-engine/rules-language/fields/reference/ip.src.country/) verwenden. Verknüpfe sie mit den App-Hostnamen und den zugehörigen OTA-Pfaden. Bei einem gemeinsam genutzten Update-Host bleiben die Pfade anderer Projekte ausserhalb des Filters.

Prüfe im [Regelsimulator](https://developers.cloudflare.com/rules/simulator/) die App, `/api/device` und das Update-Manifest mit einem erlaubten und einem gesperrten Land. Frühere Ausnahmeregeln dürfen die Sperre für diese Ziele nicht überspringen. Teste anschliessend die App und die Geräte über ihre tatsächlichen Internetanschlüsse. Ein VPN oder Roaming kann die Länderzuordnung verändern. Die Anmeldung, Geräteschlüssel und Cloudflare Access bleiben erforderlich.

### Eine Installation aktualisieren

Zuerst Datenbank, Profil und private Dateien gemeinsam sichern. Danach den laufenden Webstand markieren und nur die Web-App ersetzen. Die Datenbank läuft dabei weiter.

```sh
docker tag "$(docker inspect -f '{{.Image}}' "$(docker compose ps -q web)")" ink4fun-web:previous
docker compose build web
docker compose up -d --no-build --wait --no-deps web
```

Der Name `ink4fun-web` gilt für den Compose-Projektnamen `ink4fun`. Bei einem anderen Projektnamen beginnt das Image entsprechend anders.

**Änderungen unter `pb/`.** Die Hooks und Migrationen stecken im Datenbank-Image. Ein neuer Webdienst allein übernimmt sie nicht. Dafür nach einer frischen Sicherung zusätzlich die Datenbank neu bauen:

```sh
docker compose build db
docker compose up -d --no-build --wait db
```

**Zurück zum vorigen Stand.** Die Datenbank bleibt, wie sie ist. So gehen später eingegangene Karten nicht verloren.

```sh
docker tag ink4fun-web:previous ink4fun-web:latest
docker compose up -d --no-build --wait --no-deps web
```

Kennt der ältere Stand ein Widget noch nicht, lässt er es weg und zeigt die übrigen. Diese Nachsicht gibt es erst seit Dezember 2026. Ältere Stände weisen gespeicherte Einstellungen mit unbekannten Widgets ab.

**Während der Einführung** weder aktualisieren noch zurückwechseln. Der Fortschritt steht zwar in der Datenbank und übersteht den Wechsel, die geöffnete App ist aber kurz unterbrochen.

### Eine bestehende Installation umbenennen

1. Sichere zuerst die Datenbank, das Profil und die privaten Dateien. Ein neuer Compose-Projektname legt ein leeres Volume an. Behalte den bisherigen Projektnamen mit `docker compose -p <bisheriger-name>` bei oder übertrage das Volume bei gestoppten Diensten. Prüfe vor der Freigabe die Konten und die Post.
2. Richte die neue HTTPS-Adresse als `LOVE_ORIGIN` ein. Falls du die Domain wechselst, leite auch die bisherige Adresse zur selben App und setze `LOVE_PREVIOUS_ORIGIN` auf diese Adresse. Der Proxy muss den jeweiligen Host beibehalten. So funktionieren alte QR-Codes und installierte Web-Apps weiter. Lokale Entwürfe bleiben an die Adresse gebunden, unter der sie entstanden sind.
3. Übernimm den bisherigen Schlüsselordner vollständig nach `~/.local/share/ink4fun/ota/`. Für den Wechsel der Display-Adresse setze beide Variablen auch beim Aufruf von `tools/build.sh`. Die Firmware ersetzt ausschliesslich die angegebene alte Adresse und speichert die neue nach erfolgreichem Kontakt.
4. Ältere Geräte erwarten ein Paket mit der ursprünglichen Projektkennung. Signiere für sie denselben neuen Firmware-Build zusätzlich mit dem bisherigen Release-Werkzeug. Lege dieses Paket samt eigenem Manifest in `releases/legacy/` ab und schütze auch den bisherigen OTA-Pfad mit Cloudflare Access. Halte den Übergang bereit, bis beide Geräte die neue Version gemeldet haben.

### Gemeinsamer Kalender

Ein gemeinsamer iCloud-Leselink oder eine Google-iCal-Adresse kann für beide Konten zur Auswahl stehen. Wer den Link hat, kann die Termine lesen. Führe den folgenden Befehl im Projektordner mit der passenden `.private/server.json` in Bash oder Zsh aus. Füge den Link erst nach dem ersten Befehl ein und drücke die Eingabetaste.

```sh
read -rs kalender
printf '%s' "$kalender" | node tools/shared-calendar.mjs
unset kalender
docker compose up -d --force-recreate --no-deps web
```

Die App speichert den Link verschlüsselt in der privaten Serverkonfiguration. Der Schlüssel liegt in derselben Datei. Schütze sie und ihre Backups wie ein Passwort. Die App übermittelt dem Browser nur die Verfügbarkeit der Quelle. Für eine lokale Installation genügt ein Neustart der Web-App. Die Quelle lässt sich mit `node tools/shared-calendar.mjs --remove` und einem erneuten Start entfernen. Eigene Kalenderlinks und die Vollbildauswahl bleiben erhalten.

### Garmin und COROS

Beide Sportwidgets sind anfangs aus. Öffne **Widgets → Mit Widgets → Draussen**. Pro Konto erscheint nur der passende Anbieter. Das Verbinden gilt sofort. Wähle anschliessend die Anzeige, prüfe die **Vorschau** und tippe auf **Speichern**.

- **Garmin** gehört zum ersten Konto (`sender`). Erstelle im eigenen [Garmin Connect](https://connect.garmin.com/app/settings/personalApiToken) einen persönlichen API-Schlüssel. Garmin zeigt ihn einmal an. Kopiere ihn direkt in das Schlüsselfeld und tippe auf **Garmin verbinden**. Die [Personal API](https://developer.garmin.com/gc-developer-program/personal/personal-api/) dient der privaten, nicht kommerziellen Nutzung eigener Daten. Die [Garmin-FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) erklärt Ablauf und Widerruf. Bei Ablauf den alten Zugang entfernen und einen neuen Schlüssel eintragen.
- **COROS** gehört zum zweiten Konto (`recipient`). Öffne ink4fun über die konfigurierte HTTPS-Adresse `LOVE_ORIGIN`. Über die bisherige Adresse `LOVE_PREVIOUS_ORIGIN` erscheint stattdessen ein Hinweis auf die Hauptadresse. Tippe auf **COROS verbinden**, bestätige die Freigabe und kehre zur App zurück. Die [europäische COROS-Schnittstelle](https://github.com/coroslab/COROS-MCP/blob/main/docs/en/getting-started.md) verwendet OAuth mit PKCE. Die Rückleitung führt zu `/api/coros-callback`. Die Freigabe umfasst `mcp.tools offline_access`. ink4fun ruft ausschliesslich die beiden [Lesefunktionen](https://github.com/coroslab/COROS-MCP/blob/main/docs/en/tools.md) `querySportRecords` für die jüngste Aktivität der letzten 30 Tage, ersatzweise des vergangenen Jahres, und `queryDailyHealthData` für heute auf.

**Automatisch** wählt zuerst eine Aktivität des heutigen Schweizer Kalendertags, dann heutige Tageswerte, sonst die letzte Aktivität. **Beides** nutzt einen gemeinsamen Platz. Liefert nur eine Quelle Werte, bekommt sie diesen Platz ganz. Fehlende Werte entfallen, gemeldete null Schritte bleiben sichtbar. Ohne Daten gibt ein unangeheftetes Sportwidget den Platz frei.

Der Dienst speichert die Zugangsdaten verschlüsselt und an Anbieter und Konto gebunden in `love_people.sport`. Die App erhält den Verbindungsstatus. Die angezeigten Sportwerte sind auf dem eigenen Rahmen für alle lesbar, die ihn sehen. Aktivität und Tageswerte werden getrennt zwischengespeichert, bei Garmin für 15 Minuten und bei COROS [auf Wunsch des Anbieters](https://github.com/coroslab/COROS-MCP/blob/main/docs/en/developers.md) für eine Stunde. Scheitert eine Abfrage, bleibt der letzte Wert noch bis zu zwei Stunden sichtbar. Der nächste Versuch folgt frühestens nach einer Minute. Lehnt der Anbieter den Zugang ab, zeigt die App das Konto als nicht verbunden. **Zugang jetzt entfernen** löscht den Zugang in ink4fun. Für einen vollständigen Widerruf die Freigabe auch beim Anbieter entziehen. Bereits angezeigte Pixel bleiben bis zum nächsten Bildwechsel erhalten.

## 3. Zwei reTerminal E1002 vorbereiten

Die Firmware ist für das **E1002 mit 7,3 Zoll Spectra 6**, ESP32-S3, 32 MiB Flash und 8 MiB OPI-PSRAM gebaut. Die letzte geprüfte Karte liegt im internen Flash. Eine SD-Karte ist dafür optional.

### Bildwechsel und Schonpause

Jeder Rahmen hat Platz für drei schnelle Bildwechsel. Ein Wechsel kostet 180 Sekunden Ruhe. Die [Firmware](../firmware/ink4fun/panel.h) addiert auch kurze Pausen. Liegen zwischen drei Wechseln 90 und 60 Sekunden Ruhe, kann die nächste Karte nach weiteren 30 Sekunden erscheinen. Die Zeit für den Farbwechsel zählt dabei nicht mit.

Vor der Bildausgabe merkt sich der Rahmen den begonnenen Versuch im Flash. Bricht die Ausgabe ab, schützt eine separate dreiminütige Pause das Panel. Ein Neustart während der Pause belastet das Kontingent kein zweites Mal.

Beim nächsten Abruf meldet der Rahmen zwei Wartezeiten. `X-Wait` gilt für neue Post, `X-Widget-Wait` für Änderungen an einer bereits bestätigten Karte. Der [Server](../src/server/device.ts) wartet mit solchen Änderungen, bis mindestens zwei Wechsel frei sind. Steht in den nächsten 250 Sekunden eine geplante Karte an, hat diese ebenfalls Vorrang. Ältere Firmware sendet nur `X-Wait` und kann weiterhin Post abrufen.

### Firmware bauen

Die Hardwarewerkzeuge sind auf macOS ausgelegt. Die getestete Kombination verwendet Python 3.12, Arduino CLI 1.6.0, ESP32-Core 4.0.0, GxEPD2 1.6.9, Adafruit GFX 2.0.0 und ArduinoJson 7.4.3. Prüfe bei anderen Installationen die Pfade zum ESP32-Werkzeugpaket in [build.sh](../tools/build.sh), [backup.py](../tools/backup.py) und [flash.py](../tools/flash.py).

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r tools/requirements.txt
./tools/build.sh
```

Der Build erzeugt beim ersten Mal Schlüssel unter `~/.local/share/ink4fun/ota/`. Sichere diesen Ordner vertraulich. Ein anderer Schlüsselsatz erfordert eine Neueinrichtung der Geräte über USB.

### Zuordnung und WLAN

Stecke zuerst nur einen Rahmen an. Bestimme seinen seriellen Anschluss und die WLAN-MAC des ESP32 mit `esptool --port "$PORT" read-mac`. Wiederhole das für den zweiten Rahmen. Lege die Zuordnung als `.private/displays.json` an. Ersetze die Beispieladressen durch je zwölf kleingeschriebene Hex-Zeichen ohne Doppelpunkte. Verwende für die Namen genau die Werte aus deinem lokalen Profil. Das Beispiel zeigt die Zuordnung für `sender` = `marc` und `recipient` = `alina`.

```json
{
  "020000000001": "marc",
  "020000000002": "alina"
}
```

In der von `setup` angelegten `.private/devices.json` stehen die App-Adresse und bis zu zwei 2,4-GHz-Netze. Für nur ein Netz den zweiten Eintrag weglassen. Die Werte hier sind Platzhalter.

```json
{
  "host": "https://ink4fun.example.org",
  "wifi": [
    { "ssid": "Netz 1", "pass": "<WLAN-Passwort 1>" },
    { "ssid": "Netz 2", "pass": "<WLAN-Passwort 2>" }
  ]
}
```

### Erstinstallation

**`install` löscht den Flash des gewählten Geräts.** Prüfe Anschluss, MAC und Person vor jedem Durchlauf. Das [Backup-Werkzeug](../tools/backup.py) liest den 32-MiB-Flash aus, verifiziert ihn am Gerät und speichert eine Prüfsumme. `flash.py` setzt diese Sicherung voraus. Setze `PORT` auf den seriellen Anschluss, `MAC` auf die zwölf Hex-Zeichen und `PERSON` auf die zugeordnete Kennung aus `.private/displays.json`.

```sh
.venv/bin/python tools/backup.py "$PORT" "$MAC"
.venv/bin/python tools/flash.py install "$PORT" "$MAC"
.venv/bin/python tools/usb.py configure "$PORT" "$MAC" --owner "$PERSON"
.venv/bin/python tools/usb.py info "$PORT" "$MAC"
```

Nach der Einrichtung den ersten Bildwechsel abwarten. Ein Rahmen zeigt den QR-Code, der andere bleibt weiss. Ein kurzer Druck links schaltet für eine Stunde den Live-Empfang ein. Die mittlere Taste blendet Zusatzinfos aus und wieder ein. Ein kurzer Druck rechts ruft Post ab oder beendet einen Lüfttipp.

Zum Leeren und Pausieren die rechte Taste fünf Sekunden halten und dann loslassen. Ab zehn Sekunden gilt eine Taste als blockiert. So bleibt das Bild bei dauerhaftem Druck erhalten und die anderen Tasten können den Rahmen weiterhin wecken.

Bei etwa 10 % Restladung hat der [Ladehinweis](bilder/akku.png) Vorrang. Er benötigt weder eine Verbindung noch die gespeicherte Bilddatei. Die Schonpause gilt weiterhin. Bei bereits gemessenen 0 % startet der Rahmen keinen weiteren Bildwechsel. Zum Fortsetzen USB-C anschliessen und rechts kurz drücken. Im Akkubetrieb setzt der Rahmen den Empfang nach der Warnung bei über 15 % fort.

## 4. Optionale Funkupdates

Die normale Kartenübertragung funktioniert ohne Update-Dienst. Für OTA braucht es den eigenen Hostnamen im Profil, eine eigene Cloudflare-Access-Anwendung und je Gerät ein Service-Token. In der Serverkonfiguration stehen `CF_TEAM` und `CF_AUD`. In `.private/devices.json` erhält jedes Konto neben `host` und `wifi` einen eigenen Eintrag mit `client` und `secret`. Diese Werte gelangen beim Konfigurieren per USB aufs Gerät.

Der [OTA-Dienst](../deploy/ota.mjs) läuft im Compose-Profil `ota` auf Port 8188. Verbinde deinen Tunnel gezielt mit diesem Dienst für den Pfad `/ink4fun/`. Das [Beispiel für eine Docker-Bridge](../deploy/compose.dev.yaml) setzt eine passende lokale Netzwerkumgebung voraus. Prüfe die Bindung vor dem Einsatz. Der Dienst prüft die Access-Identität und liefert nur das Manifest und verschlüsselte Firmwaredateien.

Das [Release-Werkzeug](../tools/ota_tool.py) prüft das signierte Paket gegen den lokalen Build und legt es im Ordner `releases/` ab.

```sh
./tools/build.sh
.venv/bin/python tools/ota_tool.py publish --target local
```

Übertrage aus `releases/` zuerst die neue `fw-<Version>.enc` und zuletzt `manifest.bin` in das gleichnamige Verzeichnis auf dem Server. Starte dort den Dienst mit `docker compose --profile ota up -d --build ota`. Der Container muss die Dateien lesen können. Die Firmware prüft das Update vor dem Wechsel der Startpartition. Der erste erfolgreiche Abgleich mit der App bestätigt die neue Version. Bei einem fehlgeschlagenen Start ist ein Rückfall auf die vorherige Firmware vorgesehen.

Nach dem Geschenkablauf prüft der Rahmen bei einem regulären Abruf etwa einmal täglich auf Updates. Die 24 Stunden zählen ab der letzten Prüfung des jeweiligen Geräts. Eine Veröffentlichung auf dem Server startet diese Frist nicht neu. Auf Akku braucht es mindestens 50 % Ladung, am Kabel bei bekanntem Ladestand mindestens 30 %. Der Rahmen wacht für die Prüfung nicht eigens auf.

### Update-Prüfung vorziehen

Für einen gezielten Test einen Rahmen per USB-C-Datenkabel mit dem Rechner verbinden. `PORT` und `MAC` bezeichnen denselben Rahmen wie bei der [Erstinstallation](#erstinstallation). Das [USB-Werkzeug](../tools/usb.py) löst die Prüfung aus. Der Rahmen lädt das signierte Update selbst über WLAN.

```sh
.venv/bin/python tools/usb.py ota-update "$PORT" "$MAC"
```

Während des Updates die Stromversorgung aufrechterhalten. Der Befehl wartet nach dem Neustart auf die Bestätigung der neuen Startpartition. Anschliessend in der App unter **Display → Displaystatus** die Firmware-Version und den letzten Kontakt prüfen.

**Ohne Rechner** kann ein Kaltstart die Prüfung vorziehen. Nur wenn gerade kein Update oder Bildwechsel läuft, das Ladekabel abziehen, den Rahmen am Schalter ausschalten, fünf Sekunden warten und wieder einschalten. Kurz links drücken und das Kabel wieder anschliessen. Bei vollständiger Stromunterbrechung geht der Zeitpunkt der letzten Prüfung im [RTC-Speicher](../firmware/ink4fun/ink4fun.ino) verloren. Der Rahmen kann dann beim nächsten geeigneten Abruf erneut prüfen. Im Tiefschlaf bleibt der Zeitpunkt erhalten.

## 5. Raumklima und Lüftcoach

Unter **Display** stehen die Messwerte, der Schalter für den standardmässig aktiven Lüftcoach und der gemeinsame Wetterort dieses Rahmens. Unter **Widgets → Mit Widgets → Alltag → Raumklima** lässt sich die Anzeige neben der Karte einschalten. Beide Einstellungen funktionieren unabhängig voneinander. Alle Änderungen mit **Speichern** übernehmen.

Der SHT40 misst Temperatur und Luftfeuchte am Rahmen. Die Firmware liest beide Werte beim regulären Aufwachen vor dem WLAN-Start, im Live-Betrieb höchstens alle fünf Minuten. Sie prüft beide Prüfsummen. Ungültige Messungen lässt sie aus, die Post kommt trotzdem an. Sonne und die Wärme beim Laden können den Messwert am Gerät beeinflussen.

In PocketBase steht nur das letzte gültige Wertepaar pro Rahmen. Der Server berechnet daraus Taupunkt und absolute Feuchte. Für den Lüftcoach nutzt er die Aussenwerte am Wetterort dieses Displays. Die Feuchte an einer kalten Wand ist eine Schätzung mit einem Temperaturfaktor von 0,60. Es gibt keinen Wand- oder CO₂-Sensor. Für die Verlaufskurve hält der Server bis zu zwölf Stunden Messwerte im Arbeitsspeicher. Nach einem Neustart baut sich die Kurve neu auf.

Ein Vollbildtipp kann nach dem Geschenkablauf zwischen 07.00 und 22.45 Uhr beginnen. Die aktuelle Karte muss seit mindestens 30 Minuten bestätigt sein und in den nächsten 20 Minuten darf keine geplante Karte anstehen. Der Rahmen braucht drei freie Bildwechsel und mindestens 20 % Akku oder USB-Strom. Die mittlere Taste blendet Widgets und Vollbildtipps gemeinsam aus. Mit der rechten Taste beendest du den Tipp. Die Karte bleibt für die Rückkehr lokal gespeichert, auch wenn das WLAN ausfällt.

Nach spätestens 15 Minuten kehrt die Karte zurück. Der Rahmen pausiert weitere Vollbildtipps anschliessend drei Stunden. Hat er den Tipp bestätigt, kann das aktive Raumklima-Widget bei der nächsten frischen Messung einen kurzen Hinweis wie «Noch feucht» zeigen. Der Hinweis entfällt, wenn die Empfehlung ausläuft, die Karte oder Einstellung wechselt oder seit Beginn des Tipps drei Stunden vergangen sind. Eine App-Vorschau löst keinen Tipp aus.

## Entwicklung und Tests

```sh
npm run typecheck
npm test
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
npx playwright install chromium webkit
npm run build
npm run test:browser
```

Bei jedem Push und Pull-Request führt [GitHub](../.github/workflows/test.yml) Typprüfung, Node-Tests, zwei Firmware-Simulationen und den Build aus. Die übrigen Python-Tests und die Browsertests laufen lokal.

Der [Paneltest](../tests/test_panel.py) prüft alle Sekundenwerte der Schonpause und des Kontingents mit einer simulierten Uhr und einem simulierten BUSY-Signal. Der [Zustellungstest](../tests/test_air_firmware.py) unterbricht die Stromversorgung an zehn Stellen und prüft unter anderem Tiefschlaf, doppelte Abrufe und eine neue Karte während eines laufenden Farbwechsels. Er simuliert auch einen klemmenden Knopf, eine beschädigte Bilddatei und die Ladewarnung mit anschliessender Rückkehr zur Karte. Beide Tests führen den C++-Code der Firmware aus. Das elektrische Verhalten des Panels lässt sich nur am Gerät prüfen.

Die [Browsertests](../tests/run.mjs) verwenden temporäre Datenbanken, zwei Browser und simulierte Displays. Dafür müssen die lokalen Ports 8243, 8244 und 3244 frei sein. Mit `CLOCK_TEST=1 npm run test:browser` wartet der Test zusätzlich bis zur nächsten geplanten Freigabe und kontrolliert die Empfangsbestätigung.

Der [Anmeldetest](../tests/server.mjs) prüft, ob das zweite Konto und die Geräte während einer Anmeldepause erreichbar bleiben. Der [Geschenkablauf](../tests/flow.mjs) kontrolliert die Skriptfreigaben, den Offline-Cache und den Wiederanlauf in Chromium und WebKit. Die [Störungstests](../tests/resilience.mjs) prüfen langsame Netze, neue Versionen, Neustarts und eine verlorene Browser-Datenbank. Die [Entwurfstests](../tests/drafts.test.mjs) prüfen, dass nach einem Speicherfehler dieselbe Datenbank offen bleibt und der neueste Stand gewinnt. Die [Tests für die Bildverarbeitung](../tests/image-work.test.mjs) prüfen volle Warteschlangen, abgebrochene Anfragen und die Freigabe nach einem Fehler.

| Bereich | Einstieg in den Code |
| --- | --- |
| Eingabe und Entwürfe | [Zeichenfläche](../src/ui/Paper.tsx), [lokale Entwürfe](../src/lib/drafts.ts), [Fotoimport](../src/lib/photo.ts) |
| Farbe und Schrift | [Dithering](../src/lib/dither.ts), [Bildformat](../src/lib/panel.ts), [Pixelschriften](../src/server/typeset.ts) |
| Widgets | [Auswahl](../src/lib/visibility.ts), [Datenquellen](../src/server/sources.ts), [Platzierung](../src/server/widgets.ts) |
| Sport | [Garmin und Auswahl](../src/server/sport.ts), [COROS](../src/server/coros.ts), [Anzeige](../src/server/sport-tile.ts), [Tests mit Beispieldaten](../tests/sport.test.mjs) |
| Raumklima | [Sensor](../firmware/ink4fun/climate.h), [Lüftempfehlung](../src/lib/climate.ts), [Widget](../src/server/climate-tile.ts), [Vollbild](../src/server/air.ts) |
| Versand | [API](../src/server/api.ts), [PocketBase-Transaktionen](../pb/pb_hooks/post.js), [Geräteabruf](../src/server/device.ts) |
| Schutz | [Anmeldung](../src/server/security.ts), [Skriptfreigabe](../src/proxy.ts), [Bildaufträge](../src/server/image-work.ts), [Containerlimits](../compose.yaml) |
| Display | [Firmware](../firmware/ink4fun/ink4fun.ino), [Ruhezeiten](../firmware/ink4fun/schedule.h), [Warnungen](../firmware/ink4fun/notice.h) |

Die [Tagesillustrationen](../output/tiere/README.md) bilden die Grundlage des öffentlichen Stickerkatalogs. Hinweise zu den mitgelieferten [Schriften](../public/widget-fonts.txt) und zum [Modell für freigestellte Fotos](../models/README.md) liegen bei den jeweiligen Dateien.
