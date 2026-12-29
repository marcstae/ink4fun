# Widgets auf 800 × 480 Pixeln

Die Karte bleibt der Mittelpunkt. Beim Wechsel der Widgets setzt der Server eines der drei vorbereiteten Raster unverändert ein. Nur die freie Fläche wird neu gezeichnet. Anregungen aus dem [Tesserae-Katalog](https://tesserae.ink/catalog/) und den [Dashboards](https://tesserae.ink/dashboards/) waren die klare Rangfolge von Messwerten und die Zusammengehörigkeit von Beschriftung, Wert und Zeitpunkt.

| Freie Fläche | Nutzfläche je Widget | Anordnung |
| --- | --- | --- |
| Unten, volle Breite | 776 × 72 | Titel und Bezug links, zugehörige Details direkt daneben |
| Unten, neben der Seitenspalte | 576 × 96 | Zwei zusammenhängende Gruppen mit gemeinsamer Trennlinie |
| Unten, zwei Widgets | 276 × 96 | Kurze Kopfzeile, Hauptwert, wichtigste Ergänzung |
| Rechts, zwei Widgets | 176 × 216 | Von oben nach unten lesen, Nebenwerte unter dem Hauptwert |
| Rechts, ein Widget | 176 × 456 | Raum für Foto, Monatskalender oder weitere Zeilen der Vorhersage |

## Typografie und Ausfälle

- Innen bleiben zwölf Pixel Abstand. Auf breiten Streifen folgt die Zeitangabe dem Titel. Ein Zusatz zum Messwert sitzt im gleichen Block. Einzelne Wörter am Zeilenende werden nach Möglichkeit auf die letzten beiden Zeilen verteilt.
- Die Pixelschrift bleibt in ihrer ursprünglichen Auflösung. Lange Namen wechseln zuerst zu einer kleineren passenden Schrift. Bei Platzmangel entfallen nachrangige Angaben, bevor der Hauptwert gekürzt wird.
- Die Schrift liefert die Höhe jedes Zeichens über und unter der Versalhöhe. Reicht der normale Zeilenabstand für einen Akzent unter einem «g» nicht aus, lässt der Renderer mindestens eine Pixelzeile frei. Direkt unter dem Kalendersymbol bleiben zwei Zeilen frei.
- Tagesfotos haben Vorrang in der rechten Spalte. Ein defektes Foto lässt die übrigen Widgets und die Karte intakt. Ein angeheftetes Widget ohne aktuelle Daten nennt die fehlende Information. Ein abgelaufener Countdown gibt den Platz frei.

## Raster und Schrift auf Fotos

Für Farbfotos und Sticker verwendet [ink4fun](../src/lib/dither.ts) das Fan-Verfahren mit wechselnder Laufrichtung aus [EPD Optimize 1.4.2](https://github.com/paperlesspaper/epdoptimize/tree/v1.4.2). Es lag im lokalen Paarvergleich vorn. Für einen eindeutigen Gesamtsieg reichten die Vergleiche nicht. Sehr lange, gleichfarbige Fotobereiche erhalten eine kleine, reproduzierbare Helligkeitsvariation gegen Streifenbildung. Weisse Ränder und reine Tintenfarben bleiben erhalten. Das historische Schwarzweiss-Luftbild nutzt weiterhin Floyd–Steinberg.

Bei selbst gesetzter Schrift kennt der Editor jedes Zeichen. Der [Export](../src/lib/export.ts) legt zuerst das Bildraster an, dann die Stiftstriche und zuletzt die Buchstaben. Fototext sitzt auf ganzen Displaypixeln, mit etwas kräftigerem Schnitt und derselben Zeilenaufteilung. Die gewählte Farbe bleibt bis zur Buchstabenkante erhalten. Es gibt keine Zusatzkontur. Bei bereits in ein Foto eingebrannter Schrift fehlt diese separate Ebene.

Die [Versuche zum Textschutz](https://github.com/paperlesspaper/epdoptimize/blob/v1.4.2/docs/comparisons/text-protection/README.md) und die Korrekturen für [Cyan](https://github.com/paperlesspaper/epdoptimize/pull/29) und [kalibrierte Paletten](https://github.com/paperlesspaper/epdoptimize/pull/34) helfen bei der Einordnung. Vorschau und Bildschirmvergleich simulieren das Panel. Für eine Farbabstimmung am E1002 braucht es einen Vergleich auf dem echten Rahmen bei gleichem Licht.

## Prüfen

Mit `npm test` laufen die [Anordnungen](../tests/daily.test.mjs), [Umbruch und Datumswechsel](../tests/widgets.test.mjs), [Sportdaten und Berechtigungen](../tests/sport.test.mjs) und die [Rasterprüfungen](../tests/core.test.mjs). Bei Änderungen jede betroffene Grösse mit kurzem, langem und fehlendem Inhalt in Originalauflösung ansehen. Die [Browsertests](aufbau.md#entwicklung-und-tests) prüfen zusätzlich den Export, das Speichern und die Vorschau.
