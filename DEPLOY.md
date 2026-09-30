# Release-Workflow

Von Code-Änderung bis GitHub-Release mit Installer.

## 1. Version bumpen

An **drei** Stellen synchron:
- `package.json` — `"version": "X.Y.Z"`
- `index.html` — About-Modal: `<p><strong>Version X.Y.Z</strong></p>`
- `CHANGELOG.md` — neuer Abschnitt oben (unter dem `[Unreleased]`-Konzept gibt's nicht, direkt datierter Eintrag)

**Semver-Faustregel:**
- Patch (X.Y.**Z**): Bugfix, Perf, Sicherheitsupdate, keine sichtbare API-Änderung
- Minor (X.**Y**.0): neues Feature, rückwärtskompatibel
- Major (**X**.0.0): Breaking Change (kam bisher nicht vor)

## 2. Changelog schreiben

**Englisch** — der CHANGELOG landet öffentlich auf GitHub. Format vom Rest der Datei übernehmen: `### Added / ### Changed / ### Fixed / ### Performance / ### Security`. Kurze Sätze, konkrete Registry-Keys / Dateipfade / Werte nennen wenn's die Ursache erklärt.

Datum: `## [X.Y.Z] - YYYY-MM-DD` — heutiges Datum, absolut.

## 3. Commit, Tag, Push

```bash
git add -A
git status --short   # NIE ohne diesen Check → .claude/ könnte reingerutscht sein
git commit -m "type: kurze Zusammenfassung (vX.Y.Z)

Ausführliche Beschreibung...

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
git tag vX.Y.Z
git push origin main --follow-tags
```

Falls `--follow-tags` den Tag nicht mitzieht: `git push origin vX.Y.Z` explizit.

## 4. Installer bauen

```bash
npm run dist
```

Output: `dist/MD Editor Setup X.Y.Z.exe` (~94 MB, x64, NSIS one-click).
Beim ersten Build in einem Repo lädt electron-builder Electron + NSIS-Tools herunter — dauert 1–2 Min. Danach ~30 s pro Build.

## 5. GitHub Release

```bash
gh release create vX.Y.Z \
  "dist/MD Editor Setup X.Y.Z.exe" \
  --title "vX.Y.Z — kurze Beschreibung" \
  --notes-file "path/to/release-notes.md"
```

`--notes-file` verwenden statt `--notes-from-tag`, weil der Tag nur die Commit-Message hat, nicht den Changelog-Eintrag. Release-Notes in den Scratchpad schreiben, nicht ins Repo.

Upload dauert bei 94 MB **1–3 Minuten** — Bash-Timeout ggf. auf 600 s setzen oder `run_in_background`.

## Wichtig

- **Push nur wenn Jean es will.** Für lokale Iteration reicht Commit ohne Push.
- **Tag NIE zurückziehen wenn schon gepusht.** Bei Fehler: nächste Patch-Version (siehe v1.4.1 → v1.4.2, wo Fix nach v1.4.1-Push kam).
- **`.claude/` ist gitignored** (seit Commit `24cc5e2`). Falls trotzdem mal reinrutscht: `git rm -r --cached .claude` und `.gitignore` prüfen.
- **`BUG_report.png`, `IDEAS.md`, `LICENSE`, `package-lock.json`** sind über `build.files` im `package.json` aus dem Installer exkludiert. Neue nicht-Runtime-Dateien → dort ergänzen.
