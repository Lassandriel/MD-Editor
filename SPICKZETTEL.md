# Spickzettel — Fallen und Rezepte

Wissen, das Zeit gekostet hat. Ergänzt CHANGELOG (was), erklärt hier das warum.

## Windows Explorer „Neu → Markdown" (v1.4.x)

Der Eintrag erscheint nur, wenn **drei** Registry-Sachen stimmen:

1. `HKCU\Software\Classes\.md\ShellNew\NullFile` = `""` (leerer REG_SZ) — der klassische Trigger
2. `HKCU\Software\Classes\Markdown File\` (Default) = `"Markdown-Datei"` — **Friendly-Name** der Klasse. **Leer bedeutet: Eintrag wird stumm ausgeblendet.** Der electron-builder-NSIS-Installer setzt diesen Wert leer, deshalb ist der Fix im Toggle nötig.
3. `HKCU\Software\Classes\Markdown File\ShellNew\NullFile` = `""` — Fallback für Windows-Builds, die auf der Klasse statt der Extension suchen.

Dann sofort `SHChangeNotify(SHCNE_ASSOCCHANGED, 0, 0, 0)` broadcasten — sonst greift's erst nach Session-Logout. Aus Node via PowerShell-P/Invoke: siehe `notifyShellAssocChanged()` in `main.js`.

Alles unter `HKCU` → kein Admin nötig, gilt nur für den aktuellen User.

## reg.exe aus Node testen — Bash vs. PowerShell

**Bash-Inline-Tests sind irreführend.** Git-Bash macht Path-Mangling (`\.md` → `.md` verloren, oder MSYS interpretiert `.md` als Windows-Pfad). PowerShell wiederum verschluckt leere String-Args (`/d ''` wird zu `/d` und `/f` wird zum Daten-Wert).

**Node's `spawn('reg.exe', [...])` mit Array-Args funktioniert korrekt** — Backslashes und leere Strings werden sauber übergeben. Zum Testen ein Script-File schreiben (nicht `-e` inline aus Bash), dann mit `node file.js` ausführen.

## electron-builder NSIS custom hook

**`build/installer.nsh` wird automatisch eingebunden**, kein Config-Eintrag nötig. Verfügbare Macros:
- `customHeader`, `preInit`, `customInit`
- `customInstall`, `customUnInstall`, `customRemoveFiles`

`DeleteRegKey HKCU "..."` löscht den ganzen Subtree still — auch wenn der Key nicht existiert, kein Fehler. Perfekt für Cleanup runtime-geschriebener Keys.

## Startup-Perf-Rezepte (v1.2.2, v1.3.1)

- `BrowserWindow`: `show: false` + `backgroundColor: '#1e1e1e'` + `mainWindow.once('ready-to-show', ...)` → kein weißer Flash
- `webPreferences.v8CacheOptions: 'code'` → cached kompilierten JS zwischen Launches, spürbar schnellerer 2. Start
- `webPreferences.spellcheck: false` → spart Dictionary-Load beim Init
- Lib-Scripts im `<head>` mit `defer` → HTML-Parse läuft parallel
- **html2pdf (888 KB) lazy laden** — erst beim ersten PDF-Export. Größter Einzelgewinn.
- **Dark-Theme-CSS und `de-de.js` lazy laden** — nur wenn Theme/Sprache aktiv
- Toast UI change/caret Events in **einen rAF-Tick bündeln** — `editor.getMarkdown()` ist teuer, max. 1× pro Frame reicht. Siehe `scheduleStatusUpdate()` in `script.js`.

## Zeile/Spalte in der Statusleiste

- `editor.getSelection()` liefert je nach Modus etwas anderes: Markdown `[[zeile, spalte], …]` (**schon ab 1 gezählt**), WYSIWYG ProseMirror-Positionen — das sind **keine** Offsets im Markdown-Text.
- Deshalb liest `getLineAndColumn()` in `script.js` in beiden Modi direkt das ProseMirror-Dokument. Im WYSIWYG zählen sichtbare Zeilen, nicht Quelltextzeilen.

- Beim Ansichtswechsel aktualisiert `changeMode` die Anzeige direkt. `requestAnimationFrame` reicht dort nicht: In verdeckten Browserfenstern läuft es nur etwa einmal pro Sekunde.

## Zeilenenden (v1.4.4)

- Toast UI kennt intern nur LF. `fileEol` in `script.js` merkt sich beim Öffnen die Art der Datei, `getTextForSaving()` stellt sie beim Speichern wieder her. Jeder neue Speicherweg muss `getTextForSaving()` benutzen, nicht `editor.getMarkdown()`.

## Tastenkürzel: Toast UI hat eigene (v1.4.3)

- Toast UI belegt u. a. **Strg+S = durchstreichen** und **Strg+O = nummerierte Liste**. Ohne Gegenmaßnahme speichert Strg+S und schreibt zugleich `~~~~` in den Text.
- Deshalb hört `script.js` in der Capture-Phase (`addEventListener(..., true)`) und ruft `stopPropagation()` auf. Neue App-Kürzel dort eintragen, dann gewinnen sie.

## Dead-Code-Fallen in `lib/` (v1.3.1)

- `toastui-editor-plugin-color-syntax` + `tui-color-picker` waren geladen, aber im Editor-Konstruktor **nie als `plugins:` registriert**. ~52 KB toter Parse-Overhead.
- `Fira Code` @font-face: deklariert, `--font-mono` gesetzt, **aber nie irgendwo als `font-family` verwendet**. Font wird zwar nicht heruntergeladen (Browser lädt @font-face nur bei tatsächlicher Anwendung), aber 175 KB `.ttf` lag sinnlos im ASAR.
- `toastui-editor-all.min.js` war eine **404-HTML-Seite** als `.js` gespeichert. Vermutlich ein alter Download-Fehler.

Faustregel: alles in `lib/` mit Nutzung im Code cross-checken bevor's als „gehört dazu" durchgeht.

## Signierung — SmartScreen-Warnung

`signtool.exe` läuft im Build, aber ohne echtes Code-Signing-Zertifikat: signiert mit electron-builders Default. Windows SmartScreen warnt Nutzer beim ersten Start (`"Unbekannter Herausgeber"`) — technisch normal für unsigned Freeware. Kein Bug.

Echtes Cert: Standard ~200 €/Jahr, EV ~700 €/Jahr. Für Nebenprojekt üblicherweise nicht wirtschaftlich.
