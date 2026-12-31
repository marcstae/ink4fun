# ink4fun

**Zwei Menschen, zwei E-Ink-Displays.** Alina zeichnet auf dem Handy einen Otter und fragt «Schlitteln am Samstag?». Die Karte erscheint auf Marcs Rahmen. Seine Antwort mit den beiden Pinguinen landet auf Alinas Display.

![Alina schickt ihre Zeichnung an Marcs Rahmen. Marc schickt «Abgmacht!» zurück an Alinas Rahmen.](docs/bilder/ink4fun.webp)

Die Web-App läuft auf dem Handy, dem Tablet und dem Computer. Auf dem iPhone und iPad lässt sie sich als Progressive Web App auf dem Home-Bildschirm installieren. Jeder Rahmen zeigt die letzte Karte auch ohne Strom.

[Geschenk](#die-erste-karte) · [Zeichnen](#zeichnen-und-sticker) · [Post](#post-für-später) · [Widgets](#widgets-und-display) · [Raumklima](#raumklima-und-lüftcoach) · [Akku und WLAN](#akku-und-verbindung) · [Architektur](#architektur-und-datenfluss) · [Schnellstart](#selbst-ausprobieren)

## Die erste Karte

ink4fun ist als Weihnachtsgeschenk für Alina entstanden. Beim Auspacken ist Marcs Rahmen weiss. Auf Alinas Rahmen treiben zwei Otter im Wasser. Zwischen ihren Pfoten fehlt ein Herz.

Alina scannt den QR-Code. Die App vergrössert die freie Stelle, damit sie das Herz mit dem Finger zeichnen kann. Ein Tipp auf **An Marc senden** füllt den zweiten Rahmen. Marc ergänzt die Zeichnung um einen Stern und schickt sie zurück.

<p align="center">
  <img src="docs/bilder/einstieg.webp" width="32%" alt="Alinas Einstieg mit den Ottern und der Einladung, ein Herz zu zeichnen">
  <img src="docs/bilder/herz.webp" width="32%" alt="Alinas rotes Herz im vergrösserten Bildausschnitt mit der Taste «An Marc senden»">
  <img src="docs/bilder/antwort.webp" width="32%" alt="Marc ergänzt das gemeinsame Bild um einen Stern und antwortet Alina">
</p>

<details>
<summary>Das Startbild auf Alinas Rahmen</summary>

<p align="center"><img src="docs/bilder/tuerchen.png" width="720" alt="Töörlii Nummer 24 ❤️ mit den beiden Ottern, QR-Code und der Signatur «Made with love by Marc»"></p>

Der QR-Code im Beispiel öffnet dieses Repository. Auf dem eingerichteten Rahmen führt er zur eigenen Web-App. Das Passwort steht auf einer separaten Zugangskarte.

</details>

## Zeichnen und Sticker

Mit einem Finger lässt sich zeichnen, mit zweien das Blatt verschieben und vergrössern. Auf dem iPad kann der Apple Pencil allein den Stift führen. Am Computer übernehmen Maus, Mausrad und Leertaste diese Aufgaben.

![Die Zeichenfläche am Computer mit Werkzeugen links, sechs Displayfarben rechts und der Schlittelkarte in der Mitte](docs/bilder/schreibtisch.webp)

Fineliner, Pinsel und Filzstift nutzen die sechs Farben des Displays. Mit «+» im Fotowerkzeug fügst du weitere Fotos ein. Tippe ein Bild an oder wechsle mit dem Ebenensymbol, um es einzeln zu verschieben, zuzuschneiden, zu drehen oder zu skalieren. «Ganzes Foto» setzt den Zuschnitt zurück. Das Auge öffnet die E-Ink-Vorschau. Die fertige Karte lässt sich auch als PNG sichern.

**Beide haben dieselbe Stickersammlung.** Für eine schnelle Antwort reicht ein Tipp auf die Katze mit dem «mwah». Auf der Zeichenfläche lassen sich mehrere Sticker unabhängig voneinander verschieben und vergrössern. Die Vorlagen bleiben erhalten.

![Die gemeinsame Sammlung mit zwölf Beispielen, darunter die Katze, zwei Enten, ein Geburtstagsfrosch und ein Dackel](docs/bilder/stickerbogen.webp)

<details>
<summary>Vom Wintersticker zur Verabredung</summary>

<p align="center">
  <img src="docs/bilder/sticker.webp" width="32%" alt="Die Kategorie Winter mit Schlitten, Enten und Pinguinen">
  <img src="docs/bilder/zeichnen.webp" width="32%" alt="Alina ergänzt den Otter um vier Schneeflocken und die Frage nach Samstag">
  <img src="docs/bilder/abgmacht.webp" width="32%" alt="Marc schreibt «Abgmacht!» über die Pinguine und zeichnet ein Herz dazu">
</p>

**Sticker → Sticker hochladen** öffnet die Bildauswahl. Bei Bedarf lässt sich der Hintergrund entfernen. Anschliessend bekommen die Sticker einen Namen und eine Kategorie. Eine Zeichnung lässt sich über das Menü unter **Zeichnen** als gemeinsamer Sticker speichern.

</details>

## Post für später

Eine Karte kann am Freitagabend entstehen und erst am Samstag um neun Uhr im Postfach der anderen Person erscheinen. Bis zur Freigabe bleibt sie für diese Person unsichtbar. Unter **Post → Geplant** lässt sie sich bearbeiten, verschieben oder löschen. Es gilt die Schweizer Ortszeit.

<p align="center">
  <img src="docs/bilder/planung.webp" width="36%" alt="Die Karte für Marc wird im Kalender für Samstag, den 26. Dezember, um 09.00 Uhr eingeplant">
  <img src="docs/bilder/post.webp" width="36%" alt="Unter Gesendet markiert ein grüner Punkt die Karte auf dem Display. Frühere Karten tragen ein Häkchen.">
</p>

Der Papierflieger bedeutet **unterwegs**. Der grüne Punkt erscheint, sobald der Rahmen die Anzeige bestätigt. Ein Häkchen kennzeichnet früher angezeigte Karten. Direkt nach dem Senden ist die Zeichenfläche wieder frei.

<details>
<summary>Wie schnell kommt eine Karte an?</summary>

Die geplante Zeit legt fest, ab wann die Karte bereitliegt. Schläft der Rahmen, erscheint sie beim nächsten Abruf. Treffen mehrere Karten ein, zeigt er die jüngste fällige Karte. Die übrigen bleiben in der Post.

| Betriebsart | Abruf neuer Post |
| --- | --- |
| Am USB-C-Kabel | Etwa alle 10 Sekunden |
| Auf Akku von 07 bis 23 Uhr | Regulär alle 30 Minuten, bei geplanter Post auch früher |
| Auf Akku von 23 bis 07 Uhr | Bis zu zwei Stunden Abstand, von 01 bis 05 Uhr Nachtruhe |
| Linke Taste | Eine Stunde Live-Empfang auf Akku |
| Rechte Taste | Sofort nachsehen oder einen Lüfttipp schliessen |

Ein Farbwechsel dauerte auf den beiden Testgeräten rund **26 Sekunden**. Pro Rahmen sind bis zu drei Wechsel direkt nacheinander möglich. Je drei Minuten Ruhe geben einen Wechsel frei. Auch kürzere Pausen zählen zusammen.

**Post hat Vorrang.** Ist nur noch ein Wechsel frei, warten Änderungen an den Widgets. Eine neue Karte kann diesen Wechsel sofort nutzen. Wird ein Bildwechsel unterbrochen, wartet der Rahmen zur Sicherheit drei Minuten. Der Versuch zählt einmal.

</details>

## Widgets und Display

**Widgets** bestimmt, was neben der Karte steht. **Display** zeigt Akku, letzten Kontakt und Raumklima. Dort hat der Lüftcoach einen eigenen Schalter. Beim Wechsel zwischen diesen beiden Tabs bleiben noch nicht gespeicherte Änderungen erhalten.

<p align="center">
  <img src="docs/bilder/widget-auswahl.webp" width="32%" alt="Tab Widgets mit der Auswahl Vollbild oder Mit Widgets und aktiven Schaltern für Raumklima und Wetter">
  <img src="docs/bilder/display.webp" width="32%" alt="Tab Display mit 72 Prozent Akku, drei Messwerten und dem separat schaltbaren Lüftcoach">
  <img src="docs/bilder/laufzeit.webp" width="32%" alt="Displaystatus mit geschätzter Laufzeit, letztem Kontakt, nächstem Abruf und aufklappbaren Details">
</p>

Jede Person wählt für ihren Rahmen **Vollbild** oder **Mit Widgets**. Ein einzelnes Widget steht je nach Inhalt unten oder rechts, zwei stehen rechts. Drei oder vier teilen sich beide Ränder. Die Karte bleibt ganz sichtbar. Die Bilder öffnen sich in der Originalauflösung von 800 × 480 Pixeln.

<p align="center">
  <a href="docs/bilder/postkarte.png"><img src="docs/bilder/rahmen-postkarte.webp" width="48%" alt="Vollbild mit der Schlittelkarte"></a>
  <a href="docs/bilder/countdown.png"><img src="docs/bilder/rahmen-countdown.webp" width="48%" alt="Unten zählt der Countdown neun Tage bis zu den Winterferien"></a>
</p>
<p align="center">
  <a href="docs/bilder/kalender-wetter.png"><img src="docs/bilder/rahmen-kalender-wetter.webp" width="48%" alt="Rechts stehen die nächsten Termine und das Wetter in Luzern"></a>
  <a href="docs/bilder/unterwegs.png"><img src="docs/bilder/rahmen-unterwegs.webp" width="48%" alt="Rechts stehen ein Luftbild von Locarno und eine Ausflugsidee, unten die Abfahrten und der Countdown"></a>
</p>

Pro Konto stehen **18 Widgets** zur Wahl. Bis zu vier passen gleichzeitig aufs Display. Die mittlere Taste am Rahmen blendet die Zusatzinfos vorübergehend aus und wieder ein.

Unter **Widgets → Mit Widgets → Draussen** findet Marc Garmin und Alina COROS. Nach dem [Verbinden des Sportkontos](docs/aufbau.md#garmin-und-coros) kannst du die letzte Aktivität, Tageswerte oder beides anzeigen. **Automatisch** bevorzugt eine Aktivität von heute, dann heutige Tageswerte und schliesslich die letzte verfügbare Aktivität.

<details>
<summary>Welche Widgets haben Vorrang?</summary>

Unter **Widgets → Immer anzeigen** lassen sich Plätze reservieren. Der Kalender erhält beim Einschalten einen freien Platz, sofern verfügbar. Er kann auch an Tagen ohne Termine sichtbar bleiben. Fehlt der Tagesbericht des angehefteten Skigebiets, bleiben der Name und ein Hinweis stehen. Ein abgelaufener Countdown gibt seinen Platz frei.

Beim fünften Widget schaltet sich die automatische Auswahl ein. Bei Platzmangel bevorzugt sie zum Beispiel ÖV-Abfahrten an Werktagen von 06 bis 09 Uhr und die Schneehöhe im Winter. Die Reihenfolge lässt sich unter **Sortieren** ändern. Bleiben mehr passende Widgets als Plätze, wechselt die letzte freie Position täglich. Die **Vorschau** zeigt die aktuelle Auswahl.

</details>

<details>
<summary>Gemeinsamer Kalender und anonyme Anzeige</summary>

Unter **Widgets → Mit Widgets → Kalender** stehen ein eigener iCloud- oder Google-iCal-Link und, falls [eingerichtet](docs/aufbau.md#gemeinsamer-kalender), **Unser Kalender** zur Auswahl. Der Rahmen überspringt Tage ohne Termine.

Mit **Anonyme Anzeige** wird aus «18:30 Kino am See» auf dem Rahmen «18:30 Belegt». Wer den Freigabelink hat, kann die Termine weiterhin lesen. Der Link gehört deshalb an einen geschützten Ort.

</details>

## Raumklima und Lüftcoach

Draussen zeigt das Wetter **79 %** Luftfeuchte, drinnen misst der Rahmen **65,5 %**. Warum empfiehlt er trotzdem zu lüften? Im Beispiel enthält die kalte Aussenluft nur **5,2 g** Wasser pro Kubikmeter, die Zimmerluft **13,0 g**. Beim Luftaustausch kann Feuchtigkeit entweichen.

<p align="center">
  <a href="docs/bilder/lueften.png"><img src="docs/bilder/lueften.png" width="720" alt="Der Vollbildtipp um 12.12 Uhr empfiehlt fünf Minuten Stosslüften und vergleicht den Wassergehalt drinnen und draussen. Rechts steht der Verlauf der Luftfeuchte."></a>
</p>

Der **Lüftcoach** ist standardmässig eingeschaltet. Er berücksichtigt auch, wann die Aussenluft einen warmen Raum kühlen kann. Der Tipp bleibt tagsüber höchstens 15 Minuten im Vollbild. Die empfohlene Lüftdauer steht direkt unter dem Titel. Neue Post hat Vorrang. Die rechte Taste holt die Karte sofort zurück und pausiert grosse Hinweise für drei Stunden.

<p align="center">
  <a href="docs/bilder/raumklima.png"><img src="docs/bilder/raumklima.png" width="48%" alt="Vor dem Tipp zeigt das Raumklima neben der Otterkarte Temperatur, relative Feuchte, Taupunkt und Wassergehalt"></a>
  <a href="docs/bilder/nach-dem-lueften.png"><img src="docs/bilder/nach-dem-lueften.png" width="48%" alt="Nach dem Vollbild meldet die nächste Messung noch 63,9 Prozent Luftfeuchte. Im Widget steht klein «Noch feucht»."></a>
</p>

Links die normale Ansicht, rechts die Karte nach dem Vollbildtipp. Nur wenn eine neue Messung denselben Lüftbedarf bestätigt, erscheint im aktiven **Raumklima** ein kleiner Hinweis. Das Widget lässt sich unter **Widgets → Alltag** unabhängig vom Coach einschalten. Der Sensor misst am Rahmen. Sonne und Ladewärme können die Werte beeinflussen. CO₂ misst er nicht.

## Akku und Verbindung

Ein Tipp auf den Akku öffnet den **Displaystatus**. Sobald mindestens ein Tag mit messbarem Verbrauch vorliegt, schätzt die App die Zeit bis zur Ladewarnung. Neuere Messungen zählen stärker.

Bei etwa **10 %** geht der Rahmen in den Stromsparmodus. Er nutzt die Reserve, um «Akku leer» anzuzeigen. Das klappt auch ohne WLAN. Die letzte Karte bleibt gespeichert. Fällt der Strom vor oder während des Bildwechsels aus, kann der Hinweis fehlen.

<p align="center"><img src="docs/bilder/akku.png" width="560" alt="Ein kleines Batteriesymbol über dem Hinweis «Akku leer · Bitte per USB-C laden»"></p>

Zum Laden USB-C anschliessen und kurz rechts drücken. Der Rahmen holt die aktuelle Karte. Fehlt die Verbindung, greift er auf die gespeicherte Karte zurück. Ohne Tastendruck prüft er den Ladestand nach vier Stunden, während der Nachtruhe gegebenenfalls später.

Ein kurzer Netzausfall lässt die Karte unverändert. Frühestens 30 Minuten nach dem ersten fehlgeschlagenen Abruf unterscheidet der Rahmen zwischen fehlendem WLAN und einer nicht erreichbaren App. Er versucht es selbständig wieder.

<p align="center">
  <img src="docs/bilder/wlan.png" width="48%" alt="Kein WLAN. Der Rahmen versucht es automatisch erneut.">
  <img src="docs/bilder/dienst.png" width="48%" alt="WLAN verbunden, aber die App ist nicht erreichbar. Die letzte Karte bleibt sichtbar.">
</p>

## Architektur und Datenfluss

Eine Installation verbindet zwei Konten mit je einem **Seeed Studio reTerminal E1002**. Der Linux-Host betreibt die Web-App und PocketBase mit [Docker Compose](compose.yaml). Beide Rahmen öffnen ihre Verbindungen selbst. Sie können in getrennten WLANs stehen und brauchen zu Hause keine Portfreigabe.

![Wer stellt welche Anfrage? Browser und Rahmen sprechen über HTTPS mit dem Webdienst. Dieser erreicht PocketBase im internen Docker-Netz und ruft externe Quellen ab. Der Rahmen holt Firmware über einen separaten Dienst.](docs/bilder/architektur.svg)

Die Pfeile zeigen, wer die Anfrage startet. Ein Reverse-Proxy oder Tunnel nimmt HTTPS entgegen. Im Standardsetup ist `web` auf dem Host an `127.0.0.1:3240` gebunden. Nur dieser Dienst verbindet das Netz `ingress` mit dem internen Netz `storage`. Dort erreicht er PocketBase unter `http://db:8090`. Der Datenbankdienst veröffentlicht keinen Host-Port.

### Eine Karte von Alina an Marc

1. **Im Browser.** Der [Editor](src/ui/Editor.tsx) speichert Alinas Entwurf in IndexedDB. Beim [Export](src/lib/export.ts) entstehen drei Bildgrössen. Für Fotos und Sticker verteilt [EPD Optimize](https://github.com/paperlesspaper/epdoptimize) die sechs Panel-Farben mit dem Fan-Verfahren. Stiftstriche und Schrift kommen anschliessend in der [gewählten Tintenfarbe](docs/widgetdesign.md) dazu.
2. **Auf dem Server.** Die PWA sendet das Bildpaket mit `POST /api/publish`. Die [Next.js-API](src/server/api.ts) prüft Sitzung und Eingaben. Ein [PocketBase-Hook](pb/pb_hooks/post.pb.js) schreibt Bild und Posteintrag in einer SQLite-Transaktion. Bei einem erneuten Sendeversuch erkennt er denselben Auftrag an Anfrage-ID und Inhalt. So entsteht nach einem Verbindungsabbruch keine zweite Karte.
3. **Beim Abruf.** Marcs Rahmen schickt mit `GET /api/device` seinen Geräteschlüssel, den Hash des sichtbaren Bildes, Akkustand und verfügbare Messwerte. [PocketBase](pb/pb_hooks/post.js) ermittelt anhand der Serverzeit die jüngste fällige Karte von Alina. Ein geplanter Versand braucht damit weder Cronjob noch Warteschlange.
4. **Beim Rendern.** Der [Webdienst](src/server/widgets.ts) wählt die passende Bildgrösse und ergänzt Marcs Widgets. Bei einem bereits bestätigten, unveränderten Bild genügt in der Regel `204 No Content`. Sonst liefert er mit `200 OK` das vollständige Raster. `X-Next` gibt dem Rahmen einen Hinweis für den nächsten Abruf.
5. **Am Rahmen.** Die [Firmware](firmware/ink4fun/panel.h) prüft Länge und Prüfsumme. Sie schreibt die Karte in den inaktiven Speicherplatz und wartet beim Bildwechsel auf das Ende des BUSY-Signals. Erst nach Erfolg bestätigt der Rahmen mit `POST /api/device` die Karten-ID und den Bild-Hash. Diese Rückmeldung aktualisiert den Status in Alinas Postfach.

<details>
<summary>Warum drei Bildgrössen, wenn der Rahmen nur ein Display hat?</summary>

Das 7,3-Zoll-Panel mit Spectra 6 hat **800 × 480 Pixel**. Vier Bit pro Pixel reichen für Schwarz, Weiss, Rot, Gelb, Grün und Blau. Zwei Pixel teilen sich ein Byte. Das fertige Bild ist damit immer **192 000 Byte** gross.

| Platz für Widgets | Vorbereitete Karte | Position der Karte |
| --- | --- | --- |
| Kein Rand | 800 × 480 | Vollbild |
| Unten | 640 × 384 | Oben zentriert |
| Rechts | 600 × 360 | Links zentriert |
| Rechts und unten | 600 × 360 | Links oben |

Ein [Bildpaket](src/lib/panel.ts) belegt vor der Base64-Kodierung 422 880 Byte. Der Server kann die Karte [pixelgenau einsetzen](src/server/render.ts). So bleiben feine Linien und das Farbraster erhalten, wenn Marc später ein Widget einschaltet.

</details>

### Wo die Daten bleiben

| Ort | Inhalt und Lebensdauer |
| --- | --- |
| Browser | [Entwürfe](src/lib/drafts.ts) bleiben im jeweiligen Browserprofil. Trennt der Browser die Verbindung zu seinem Speicher, öffnet die App ihn erneut und sichert den neuesten Stand. Bis zu 60 [Vorschaubilder](src/ui/Thumbnail.tsx) lassen sich zwei Minuten lang im Arbeitsspeicher wiederverwenden. Der [Service Worker](public/sw.js) speichert nur öffentliche Ressourcen und die Offline-Seite. |
| PocketBase | Das Docker-Volume `data` liegt im Container unter `/pb/pb_data`. In SQLite verknüpft `love_entries` Absender, Freigabezeit und Anzeigestatus mit dem Bild in `love_pictures`. `love_people` enthält pro Konto Einstellungen, Gerätestatus, das letzte gültige Messpaar und bis zu 28 Tage Akkuverlauf. |
| Webdienst | Der Arbeitsspeicher hält zwischengespeicherte Quelldaten und bis zu zwölf Stunden Raumwerte für die Verlaufskurve. Nach einem Neustart füllt sich die Kurve mit neuen Messungen. Die App zeigt die Raumwerte jeweils nur im zugehörigen Konto. |
| Rahmen | Im internen Flash liegen zwei Bildspeicher in LittleFS. Die Firmware vermerkt den aktiven Speicherplatz in NVS. Bei einem Netzausfall kann sie die letzte Karte nach einem Lüfttipp lokal wiederherstellen. Eine SD-Karte ist dafür entbehrlich. |

<details>
<summary>Wer holt Wetter, Termine und Messwerte?</summary>

Der SHT40 liefert Temperatur und relative Luftfeuchte am Rahmen. Die Firmware prüft beide Werte und übermittelt sie beim nächsten Abruf. Der [Lüftcoach](src/lib/climate.ts) berechnet auf dem Server Taupunkt und Wassergehalt und vergleicht sie mit den Wetterdaten für den gewählten Ort.

Der [Webdienst](src/server/sources.ts) fragt benötigte Quellen parallel ab. Gleichzeitige Anfragen an dieselbe Quelle teilen sich einen [laufenden Abruf](src/server/feed.ts). Wetterdaten werden regulär nach 30 Minuten erneuert, Kalender nach 15 Minuten. Bei einem leeren Kalender versucht es der Dienst schon nach einer Minute erneut. Ein Ausfall einer Quelle lässt die übrigen Widgets weiterarbeiten.

Ein persönlicher Kalenderlink liegt verschlüsselt bei den Kontoeinstellungen. Der gemeinsame Link steht verschlüsselt in der privaten Serverkonfiguration. Der Server lädt den iCal-Feed und verarbeitet Terminserien in einem [separaten Worker](src/server/calendar.ts). Die App kann den gemeinsamen Kalender auswählen, ohne den hinterlegten Link zu erhalten.

</details>

### Wie die Karten geschützt sind

Der Browser erhält nach der Anmeldung ein Sitzungscookie. Jeder Rahmen hat einen eigenen Geräteschlüssel. Der Webdienst prüft die [Zugänge](src/server/security.ts) und meldet sich separat bei PocketBase an. Wer den Server verwaltet, kann die gespeicherten Karten lesen.

| Situation | Was passiert |
| --- | --- |
| Alina gibt fünfmal in einer Minute das falsche Passwort ein. | Beim nächsten Versuch sieht sie, wie lange sie warten muss. Marc kann sich weiterhin anmelden. Die Rahmen holen ihre Post wie gewohnt ab. |
| Beide laden gleichzeitig grosse Bilder hoch. | Der Server verarbeitet die Uploads nacheinander. [Vorschauen](src/server/image-work.ts) haben eigene Plätze. Die Rahmen rufen ihre Karten unabhängig von beiden Warteschlangen ab. |
| Während jemand zeichnet, erscheint eine neue Version. | Die App lädt sich erst neu, wenn kein Versand läuft und nichts Ungespeichertes offen ist. Uhr und Einführung laufen bis dahin weiter. |
| Das Handy verliert die Verbindung. | Der [Service Worker](public/sw.js) zeigt beim nächsten Öffnen die Offline-Seite. Im App-Cache liegen nur diese Seite, drei Symbole und die Otterillustration. Angefangene Zeichnungen bleiben separat im lokalen Entwurfsspeicher. |

In der privaten Installation lässt Cloudflare für App, Rahmen und Firmware-Updates nur **Schweizer IP-Adressen** zu. Unterwegs ist entscheidend, über welches Land die Verbindung ins Internet geht. Die [eigene Installation](docs/aufbau.md#schutz-im-laufenden-betrieb) lässt sich auch ohne Länderfilter betreiben.

<details>
<summary>Betrieb, Datensicherung und Firmware-Updates</summary>

**Web-App.** Bei jedem Öffnen der Startseite erzeugt der [Next.js-Proxy](src/proxy.ts) eine neue Kennung für die Startskripte. Der Browser prüft sie anhand der [Content Security Policy](src/server/csp.mjs). Die Startseite und private API-Antworten bleiben aus dem gemeinsamen Cache. Für Webdienst, Datenbank und Update-Dienst legt [Docker Compose](compose.yaml) eigene Grenzen für CPU, Arbeitsspeicher und Prozesszahl fest.

**Sicherung.** Für eine Wiederherstellung gehören eine konsistente SQLite-Sicherung, das passende Profil und die private Konfiguration zusammen. Bei laufender Datenbank eignet sich die SQLite-Backup-Funktion. Eine einzelne kopierte `data.db` kann noch nicht übernommene Änderungen aus dem Write-Ahead-Log vermissen. Der Kalender-Schlüssel liegt in der Serverkonfiguration. Auch deren Sicherung enthält damit vertrauliche Daten.

**Updates.** Das optionale Compose-Profil `ota` ist vom Kartendienst getrennt. Das [Release-Werkzeug](tools/ota_tool.py) verschlüsselt die Firmware und signiert das Manifest auf dem Build-Rechner. Der [Update-Dienst](deploy/ota.mjs) prüft den Cloudflare-Access-Nachweis und liest die Release-Dateien aus einem schreibgeschützten Verzeichnis. Der [ESP32-S3](firmware/ink4fun/ota.cpp) prüft das Paket vor der Aktivierung. Den neuen Stand bestätigt er erst nach erfolgreichem Kontakt mit dem Kartendienst.

Der Live-Modus beschleunigt den Postabruf. Für Firmware gilt ein eigener Zeitplan. Wer eine neue Version gleich testen möchte, kann die [Update-Prüfung vorziehen](docs/aufbau.md#update-prüfung-vorziehen).

</details>

<details>
<summary>Fehlersuche, wenn eine Karte unterwegs bleibt</summary>

Zuerst unter **Display → Displaystatus** den letzten Kontakt und den nächsten Abruf prüfen. Ist der Rahmen erreichbar, zeigen diese Befehle auf dem Linux-Host den Zustand der Container und die letzten Meldungen.

```sh
docker compose ps
docker compose logs --since 15m --tail 100 web db
curl -fsS http://127.0.0.1:3240/manifest.webmanifest
```

Der letzte Aufruf prüft die Web-App auf der Standardadresse des Hosts. Eine Antwort dort bestätigt nur den lokalen HTTP-Zugriff. Bleibt der letzte Gerätekontakt alt, prüfe WLAN, DNS, HTTPS und den Tunnel. Bei einem Länderfilter helfen die Firewall-Ereignisse zur Uhrzeit des erwarteten Abrufs. Bei aktuellem Kontakt zuerst Freigabezeit, Bildwechselpause und Bestätigung des Rahmens prüfen. Der optionale OTA-Dienst ist an der Postzustellung unbeteiligt.

</details>

## Selbst ausprobieren

Für die lokale Demo reichen **Node.js ab 24** und **[PocketBase 0.43.1](https://ganigeorgiev.com/pocketbase/pocketbase/releases)**. Die ausführbare Datei muss als `pocketbase` im Suchpfad liegen oder über `POCKETBASE_BIN` mit absolutem Pfad erreichbar sein.

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm ci
npm run setup
npm run invitations
npm run build
npm run local
```

[127.0.0.1:3240](http://127.0.0.1:3240/) in zwei getrennten Browserprofilen öffnen. Die beiden Zugangskarten liegen unter `.private/Zugang-<Name>.html`. Mit der Karte «Töörlii Nummer 24» beginnen und im zweiten Profil antworten. Zeichnen, Post und Vorschau funktionieren auch ohne Hardware.

**[Eigene App und Displays einrichten →](docs/aufbau.md)**

---

Die Screenshots stammen aus WebKit mit Testkonten für Alina und Marc. Die Displaybilder zeigen gerenderte Beispieldaten. Die [Warnhinweise](firmware/ink4fun/notice.h) erzeugt die Firmware. Auf echtem E-Paper hängt die Farbwiedergabe vom Licht ab.

Der Stickerbogen zeigt die Sammlung der beiden Testkonten. Die öffentliche Demo enthält [28 Otter- und Entensticker](output/starter). Historisches Luftbild von Locarno aus SWISSIMAGE HIST 1946, © [swisstopo](https://map.geo.admin.ch/).
