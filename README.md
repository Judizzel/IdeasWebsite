# Orbit

Orbit öffnet Markdown-Notizen und zeigt Dateien aus GitHub-Repositories an. Die Seite läuft als statische Website ohne Build-Schritt. Alle Dateien in diesem Ordner einschließlich `vendor/` gehören zur Website. Die Notizen und Assets bleiben in den jeweiligen separaten Repositories.

## Einrichtung

Unter **Einstellungen** pro Zeile ein Repository im Format `Benutzer/Projekt` eintragen. So lassen sich etwa ein Ideen-, Asset- und Unity-Repository parallel verbinden. Für private Projekte benötigt die Seite einen GitHub-Token mit Lesezugriff auf die ausgewählten Repositories; zum Speichern von Markdown-Notizen ist Schreibzugriff nötig. Vorhandene Projekteinstellungen der alten Seite werden übernommen.

Token, Entwürfe und Offline-Kopien liegen im Browserprofil. Nur auf einem eigenen Gerät verwenden. Das Löschen der Websitedaten entfernt auch ungespeicherte Entwürfe. Der Offline-Start benötigt HTTPS oder localhost und mindestens einen erfolgreichen Online-Aufruf. Bilder stehen nach dem ersten Anzeigen im Cache zur Verfügung, solange der Browser sie aufbewahrt.

## Notizen

- **Strg + K** öffnet die Suche. Eingabe bestätigt den ersten Treffer. Die Filter berücksichtigen Ordner, Status und Glossarkategorie.
- Mit einem Rechtsklick oder über das Drei-Punkte-Menü lassen sich Markdown-Dateien und reine Notizordner umbenennen, verschieben oder löschen. Drag-and-drop verschiebt Markdown-Dateien in einen Ordner. Diese Dateiaktionen wirken sofort auf GitHub.
- **Bearbeiten** öffnet den Texteditor. **Markdown** zeigt den Quelltext. Für besondere Markdown-Formate empfiehlt sich die Quelltextansicht, da der Texteditor die Formatierung beim Bearbeiten vereinheitlicht.
- **Zurücksetzen** verwirft nach Bestätigung die lokalen Änderungen der geöffneten Notiz einschließlich ihres Status. Beim Wechsel zu einer anderen Notiz bleibt der Entwurf erhalten.
- **Strg + S** oder **Speichern** schreibt die aktuelle Notiz mit neu eingefügten Bildern auf den Standardbranch. Bei einem Konflikt das Projekt neu laden und beide Fassungen vergleichen. Ein übernommener Stand bleibt bis zum Speichern ein Entwurf.
- Das Uhrsymbol öffnet bis zu 50 aktuelle GitHub-Versionen unter dem jeweiligen Dateipfad. Zwei beliebige angezeigte Stände lassen sich vergleichen. Nach einer Umbenennung kann die frühere Historie unter dem alten Pfad liegen.
- **Offene Punkte** sammelt Absätze mit Fragezeichen und nicht abgehakte Markdown-Aufgaben. Ein Klick führt zur jeweiligen Notiz.
- Ein optionaler Status steht als HTML-Kommentar am Dateianfang, beispielsweise `<!-- Status: Entwurf -->`. Bestehende Notizen ohne Status bleiben unverändert.

## Repository-Dateien

Im Verzeichnis werden alle Dateien angezeigt. Markdown-Dateien behalten die Notizfunktionen; andere Dateien werden nur gelesen und nicht auf GitHub bearbeitet. Quellcode und Unity-Textdateien (etwa `.cs`, `.unity`, `.prefab` und `.asset`) erscheinen als Textvorschau. Bilder, Audio, Video und PDFs werden direkt angezeigt bzw. abgespielt. `.glb`- und `.fbx`-Modelle lassen sich interaktiv drehen; die FBX-Vorschau kann passende Texturen aus demselben Ordner anhand von Suffixen wie `_albedo`, `_normal` und `_height` anwenden. Dafür werden Three.js-Module bei Bedarf von jsDelivr geladen. Blender-Dateien (`.blend`) lassen sich nicht direkt im Browser darstellen; exportiere sie als FBX oder GLB. Andere Binärformate lassen sich über GitHub öffnen oder herunterladen. Vorschauen sind auf 1 MiB für Text und 25 MiB für andere Dateien begrenzt.

## Glossar

Das Glossar liegt in `glossar.md` im Hauptverzeichnis eines Notizprojekts. Im Bearbeitungsmodus lassen sich Begriff, Schreibweisen, Kategorie und Erklärung getrennt pflegen.

```md
# Glossar

- **Time of Collapse** (T.O.C., Collapse) [Expedition]: Das Ereignis verändert Teile der Planetenoberfläche.
- **Expedition** (Expeditionen) [Erkundung]: Ausflug auf einen Planeten.
```

Einfache Zeilen im Format `- Begriff: Erklärung` funktionieren ebenfalls. Ein Klick auf eine unterstrichene Schreibweise zeigt im Lesemodus die Erklärung und die zugehörigen Notizen. Die Liste verwandter Notizen basiert auf der Anzahl gemeinsam verwendeter Begriffe.

## Dateien

- `index.html` und `style.css` enthalten Oberfläche und Layout.
- `model.js` verarbeitet Markdown, Suche und Glossar.
- `github.js` verwaltet GitHub-Zugriffe, lokale Entwürfe und Offline-Kopien.
- `app.js` verbindet Editor, Navigation und Versionsvergleich.
- `sw.js` speichert die statischen Dateien für den Offline-Start.
- `vendor/LICENSES.txt` enthält die Lizenzen der mitgelieferten Bibliotheken und der verwendeten Lucide-Symbole.
