# Changelog

All notable changes to this project will be documented in this file.

## [1.4.4] - 2027-01-02

### Fixed
- **Saving changed the line endings**: Files with Windows line endings (CRLF) were written back with LF. The editor now remembers what the file used and keeps it, for manual save, auto-save and the web version's download. Files with mixed line endings are saved with the more common one; new documents use LF as before.
- **Line and column after switching between Markdown and WYSIWYG** could show the old position while the window was in the background, mainly in the web version. The display is now updated as part of the switch.

---

## [1.4.3] - 2027-01-01

### Fixed
- **Ctrl+S could change the text**: Toast UI binds Ctrl+S to strikethrough, so saving also inserted `~~~~` in Markdown mode or struck through the current selection. Ctrl+O had the same problem with its ordered-list shortcut. The app's own shortcuts now run first and no longer reach the editor.
- **Switching the language broke the editor**: The status bar was refreshed while the old editor was already destroyed, so the new one was never built. The editor is now rebuilt first.
- **Line and column in the status bar** now follow the cursor in both modes.

### Security
- Updated Electron to 42 and the build tooling to close reported security alerts.

---

## [1.4.2] - 2026-08-08

### Changed
- **Uninstaller now cleans up the "Explorer → New → Markdown" registry entries**. The runtime toggle (v1.4.x) writes `ShellNew` subkeys under `HKCU\Software\Classes\.md` and `HKCU\Software\Classes\Markdown File` — these were previously left behind after uninstall because the installer never knew about them. Added `build/installer.nsh` with a `customUnInstall` hook that removes both keys. Combined with the existing `deleteAppDataOnUninstall: true` (removes `%APPDATA%\md-editor` — LocalStorage, V8 cache, recent files), an uninstall now truly leaves no MD-Editor trace. **User `.md`/`.txt` files are never touched.**

---

## [1.4.1] - 2026-08-08

### Fixed
- **Explorer "New → Markdown" entry stayed hidden**: The v1.4.0 toggle only wrote `ShellNew` under the extension key, but Windows 10/11 also requires the file class to have a non-empty *friendly name* (used as the menu label — empty means the entry is silently skipped) and, on some builds, its own `ShellNew` subkey. The toggle now writes all three: `HKCU\Software\Classes\.md\ShellNew\NullFile`, `HKCU\Software\Classes\Markdown File\` (Default) = `"Markdown-Datei"`, and `HKCU\Software\Classes\Markdown File\ShellNew\NullFile`.
- **Change now visible immediately**: Broadcasts `SHChangeNotify(SHCNE_ASSOCCHANGED)` after the registry edit, so Explorer picks up the new entry without needing a restart or sign-out.

---

## [1.4.0] - 2026-08-08

### Added
- **Windows Explorer "New → Markdown" toggle**: Optional entry in the desktop/folder right-click *New* submenu that creates an empty `.md` file. Enable via `View → Explorer "New → Markdown"`. Writes to `HKCU\Software\Classes\.md\ShellNew\NullFile` — no admin rights required, per-user only. The menu check reflects the live registry state, so external changes stay honest. On first activation per session, a hint appears in case the entry needs an Explorer restart to show up.

---

## [1.3.1] - 2026-08-06

### Performance
- **Removed dead vendored libs**: `toastui-editor-plugin-color-syntax` (JS+CSS ~13 KB) and its dependency `tui-color-picker` (JS+CSS ~40 KB) were loaded on every startup but never activated (no `plugins:` in the Editor constructor). Also removed a stray `toastui-editor-all.min.js` which was actually a 404 HTML page saved as `.js`. Total: ~52 KB less parsed on **every** startup.
- **Dark theme CSS loaded on demand**: `toastui-editor-dark.min.css` (16 KB) is now only fetched when the dark theme is active — Light-mode users save 16 KB parse time.
- **German language pack loaded on demand**: `lib/de-de.js` (6 KB) is only loaded when the UI is switched to German (English is Toast UI's default and needs no pack).
- **V8 code cache enabled**: `webPreferences.v8CacheOptions: 'code'` — Electron caches compiled JS between launches, making the second+ start noticeably faster.
- **Removed unused Fira Code font**: The `@font-face` declared `Fira Code` but `--font-mono` was never applied to any element. Dropped the declaration and the 175 KB `firacode.ttf` from the ASAR.

---

## [1.3.0] - 2026-08-06

### Added
- **Auto-Save** (Electron only): Automatically saves the current document every 60 seconds if it has an existing file path and unsaved changes. Runs silently in the background — no dialogs, errors are logged to the console. Toggle under `View → Auto-Save` (persisted in localStorage, default on). Files never saved manually still require the first `Save` to establish a path.
- **Focus Mode**: Hides the window header, menu bar, and status bar — only the editor remains. Toggle via `View → Focus Mode`, shortcut `Ctrl+Shift+F`, or exit with `Esc`. State is intentionally not persisted (per-session decision).

---

## [1.2.2] - 2026-08-06

### Performance
- **Startup ~40 % lighter**: `html2pdf.bundle.min.js` (888 KB) is no longer parsed on startup — it's dynamically loaded on the first "Export to PDF" click instead.
- **No more white flash on launch**: `BrowserWindow` now starts with `show: false` + `backgroundColor` and is revealed via `ready-to-show`. Noticeably shorter perceived startup time.
- **Parallel lib loading**: Added `defer` to all library scripts in `<head>` so HTML parsing is no longer blocked.
- **Leaner Electron init**: `spellcheck: false` in `webPreferences` — skips dictionary loading.

### Fixed
- **Typing lag in large documents**: `editor.getMarkdown()` was called up to **three times** per keystroke (statusbar + dirty check + cursor). Now bundled into a single `requestAnimationFrame` tick — at most one `getMarkdown()` per frame.
- **`updateCursorPos` unnecessarily expensive**: Called `getMarkdown()` on pure caret moves too. It's now only fetched when the Toast UI API returns offset-mode selection (the only case that actually needs it).

### Security
- **npm audit fix**: Resolved 11 vulnerabilities (2 moderate, 9 high) in devDependencies (electron, electron-builder transitive chain: `brace-expansion`, `tar`, `undici`, `app-builder-lib`). No runtime risk to end users — the electron advisories require custom protocols or sandboxed iframes, which this app does not use. Kept within existing semver ranges (electron 41.10.4, electron-builder 26.15.3).

---

## [1.2.1] - 2026-07-01

### Fixed
- **About Modal invisible**: CSS variables `--win-accent` and `--win-text` were never defined, making the About text and "Close" button transparent. Replaced with `var(--accent-color)` and `var(--text-primary)`.
- **Cursor position off-by-one**: In Markdown mode, the status bar showed `Line 0, Col 0` instead of `Line 1, Col 1` due to a missing `+1` offset in the array-branch of `updateCursorPos()`.
- **Dirty-state lost on language switch**: Switching language called `markSaved()` unconditionally, clearing the unsaved-changes indicator (`•` in title) and disabling the close-warning dialog. The dirty state is now preserved across the editor rebuild.
- **Dirty-state lost on theme toggle**: Same issue as above — toggling the theme no longer clears unsaved-changes tracking.
- **About Modal hidden behind dropdowns**: Modal `z-index` was `1000`, below the dropdown `z-index` of `5000`. Raised to `6000`.
- **Web file input missing `.markdown` extension**: The hidden file input now accepts `.md`, `.txt`, and `.markdown`, consistent with Electron's save/load dialogs.

---

## [1.2.0] - 2026-05-30

### Added
- **Keyboard Shortcuts**: Ctrl+S (Save), Ctrl+O (Open), Ctrl+N (New), Ctrl+P (Export PDF), F11 (Fullscreen). Shortcuts are also shown next to menu entries.
- **Hover Menus**: File / Edit / View / Help dropdowns now open on hover, not only on click.
- **Unsaved Changes Protection**: Confirms before discarding edits via New / Open / Clear / Close. Title shows a `•` marker when there are unsaved changes; Electron's window close (Alt+F4, taskbar, OS shutdown) also triggers the prompt.
- **Cursor Position**: Status bar now updates `Line / Col` while typing.
- **Single-Instance Lock (Electron)**: Opening a second `.md` file from Explorer now forwards the path to the existing window instead of spawning a new app instance.
- **Save Dialog Extension Enforcement**: Auto-appends `.md` when the user saves without an extension.

### Fixed
- **Undo / Redo**: Replaced deprecated `document.execCommand` with `editor.exec('undo'/'redo')` so the menu entries actually work.
- **Theme Toggle**: Full rebuild of the editor on theme switch — previously the Toast UI toolbar stayed in the old theme. Also fixed missing CSS variables (`--win-header-bg`, `--win-hover`) that caused transparent/broken toolbar backgrounds.
- **Language Switch**: Editor now actually reinitializes with the new language; dynamic strings (status bar, confirms, title) are now translated too.
- **Transparent Dropdowns**: Menu dropdowns were clashing with Toast UI's own `.dropdown` class. Scoped to `.menu-bar .dropdown` and made opaque.
- **Submenu Closing Parent**: Language submenu no longer closes the parent View menu on click.
- **Menu Stays Open After Action**: Clicking a dropdown item now properly closes the menu.
- **Web File Input Repeat-Open**: Reset input value so the same file can be re-opened.
- **PDF Export**: Adds a missing `html2pdf` check, off-screen rendering (no more flicker), proper error handling, filename derived from the current document.
- **Save / Load Error Feedback**: Failures in Electron's file IO now surface as alerts instead of silent console errors. Switched to async `fs/promises`.
- **IPC Handler Duplication**: Window-control handlers no longer get re-registered when the window is recreated; they operate on the sender's window.
- **File Association Robustness**: `.md`/`.txt` argument detection ignores flags and verifies the file actually exists.
- **Hardcoded Web Download Name**: Uses the current document name instead of always saving as `notiz.md`.
- **Cursor Status Bar**: Was previously hardcoded text that never updated.
- **Tooltip Position**: Toolbar tooltips moved below the toolbar (with a gap) so the cursor no longer blocks them.

### Security
- **External Link Validation**: `open-external` IPC now only accepts `http(s)://` URLs.

### Changed
- **Loading Overlay**: Hidden immediately after the editor is ready instead of a hardcoded 300 ms delay.

---

## [1.1.0] - 2026-04-23

### Added
- **Hybrid Web Support**: The editor now works natively in the browser via GitHub Pages.
- **Web File Fallback**: Implemented a fallback system for opening and saving (downloading) files when running in non-Electron environments.
- **GitHub Pages Optimization**: Added `.nojekyll` file to bypass Jekyll processing for faster and more reliable deployments.
- **Theme Persistence**: Theme and language settings are now saved in `localStorage`.

### Fixed
- **Theme Color Fix**: Resolved an issue with invisible text (white-on-white) when switching themes.
- **Toolbar Theme Consistency**: Forced the editor toolbar to match the application's light/dark theme.
- **Code Block Readability**: Ensured code blocks remain legible regardless of the active theme.
- **Initialization Stability**: Improved script loading to ensure all components are ready before the editor starts.

### Changed
- **Build Optimization**: Enabled maximum compression and excluded unnecessary files from the installer (reduced size to ~95MB).
- **UI Polishing**: Refined toolbar buttons with a cleaner, borderless look and smooth hover effects.

---

## [1.0.0] - Initial Release
- Initial version of MD Editor with ToastUI integration.
- Windows window integration (Minimize, Close).
- PDF export functionality.
- Basic Dark/Light theme support.
