# MD Editor — Projekt-Notizen für Claude

Minimalistischer WYSIWYG-Markdown-Editor für Windows, Electron-basiert.

## Struktur

- `main.js` — Electron-Hauptprozess. Window, IPC-Handler (File-IO, Dialoge, Fensterkontrolle, ShellNew-Registry-Toggle).
- `preload.js` — kleine Bridge, `window.electronAPI` im Renderer. `contextIsolation: true`, `nodeIntegration: false`.
- `index.html` — App-Shell, custom Frame (kein Windows-Titlebar), Menüleiste, Editor-Container, Modal.
- `script.js` — Renderer-Logik. Editor-Init, i18n (de/en inline in `translations`-Objekt), Theme, Lang-Switch, Menüs, Auto-Save, Focus-Mode, Registry-Toggle.
- `style.css` — CSS-Variablen für Themes, custom Menü, Focus-Mode, About-Modal.
- `lib/` — vendored Bibliotheken (Toast UI Editor + html2pdf lazy). Siehe SPICKZETTEL für Cleanup-Historie.
- `build/installer.nsh` — NSIS Custom Uninstall Hook (electron-builder lädt automatisch).

## Toolchain

```bash
npm start        # Dev-Run: electron .
npm run dist     # Build: dist/MD Editor Setup X.Y.Z.exe
```

Node-Packages: nur devDeps (`electron`, `electron-builder`, `eslint`). **Keine Runtime-Deps** — alle Libs sind vendored in `lib/`. Deshalb erzeugt `npm run dist` kein `node_modules` im Installer.

## Kernentscheidungen

- **Toast UI Editor bleibt.** Wechsel auf CodeMirror/Milkdown/TipTap wurde diskutiert und verworfen: das WYSIWYG↔Markdown-Modus-Umschalten ist genau Toast UIs Stärke, Migration wäre 12–20 h für ~200–250 KB Ersparnis.
- **Kein Auto-Start / kein Tray.** Von Nutzer explizit abgelehnt: „keine passive RAM zu verschenken". Nicht wieder vorschlagen.
- **Kein echtes Code-Signing.** SmartScreen-Warnung wird toleriert.
- **CHANGELOG auf Englisch.** Repo ist öffentlich auf GitHub, EN ist die Norm.
- **`.claude/` ist gitignored.** War in Commit `2451e32` aus Versehen mit reingerutscht.

## Feature-Flags in localStorage

- `md-editor-theme` — `dark` (Default) | `light`
- `md-editor-lang` — `en` (Default) | `de`
- `md-editor-recent` — JSON-Array letzter Pfade (max 5)
- `md-editor-autosave` — `1` (Default) | `0`

Focus-Mode wird **nicht** persistiert (bewusst pro-Session).

## Registry (Windows)

- File-Assoziation `.md → MD Editor`: von electron-builder-Installer via `build.fileAssociations` gesetzt.
- **„Neu → Markdown" Toggle** schreibt zur Laufzeit unter `HKCU\Software\Classes\.md\ShellNew`, `Markdown File\` (Default) und `Markdown File\ShellNew`. Details in SPICKZETTEL. Uninstaller räumt via `build/installer.nsh` auf.

## Release-Workflow

Siehe [DEPLOY.md](DEPLOY.md).

## Perf-Baseline (Stand v1.4.2)

- Cold Start nach PC-Boot: ~1–2 s (Electron-Baseline, nicht wegoptimierbar)
- 2. Start: deutlich schneller (V8-Code-Cache aktiv)
- RAM im Betrieb: ~120–180 MB
- Installer: 94 MB
- `dist/win-unpacked/` (ASAR-Größe): siehe Build-Output

## Öffentliche Dokumentation

- `README.md` — für GitHub-Besucher
- `CHANGELOG.md` — Release-History (Englisch)
- `IDEAS.md` — Backlog (Auto-save + Focus-Mode sind abgehakt, Rest offen)
- `LICENSE` — ISC

## Interne Doku (nicht im Installer)

- `CLAUDE.md` (diese Datei) — Struktur, Entscheidungen
- `SPICKZETTEL.md` — Rezepte und Fallen
- `DEPLOY.md` — Release-Ablauf
