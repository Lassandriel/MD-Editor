// Globaler Editor-Scope
let editor;
let currentFilePath = null;
let isDirty = false;
let savedSnapshot = '';
let fileEol = '\n'; // line ending of the open file; new documents use LF
let currentLang = 'en';

const translations = {
    de: {
        'menu-file': 'Datei',
        'menu-new': 'Neu',
        'menu-open': 'Öffnen...',
        'menu-save': 'Speichern',
        'menu-export-pdf': 'Als PDF exportieren',
        'menu-edit': 'Bearbeiten',
        'menu-undo': 'Rückgängig',
        'menu-redo': 'Wiederholen',
        'menu-clear': 'Alles löschen',
        'menu-view': 'Ansicht',
        'menu-toggle-theme': 'Theme umschalten',
        'menu-fullscreen': 'Vollbild',
        'menu-language': 'Sprache',
        'menu-help': 'Hilfe',
        'menu-about': 'Über MD Editor',
        'untitled': 'Unbenannt',
        'status-counts': (w, c) => `${w} Wörter, ${c} Zeichen`,
        'status-cursor': (l, col) => `Zeile ${l}, Spalte ${col}`,
        'confirm-new': 'Neues Dokument erstellen? Ungespeicherte Änderungen gehen verloren.',
        'confirm-discard': 'Ungespeicherte Änderungen verwerfen?',
        'save-error': 'Fehler beim Speichern: ',
        'load-error': 'Fehler beim Laden: ',
        'pdf-missing': 'PDF-Export nicht verfügbar (html2pdf nicht geladen).',
        'menu-recent': 'Zuletzt geöffnet',
        'menu-no-recent': 'Keine letzten Dateien',
        'menu-clear-recent': 'Verlauf löschen',
        'menu-focus-mode': 'Fokus-Modus',
        'menu-autosave': 'Automatisch speichern',
        'autosave-hint': 'Auto-Speichern nur möglich, wenn die Datei mindestens einmal gespeichert wurde.',
        'menu-shellnew-md': 'Explorer „Neu → Markdown"',
        'shellnew-md-err': 'Registry-Änderung fehlgeschlagen: ',
        'shellnew-md-hint': 'Explorer wurde benachrichtigt — der Eintrag sollte sofort verfügbar sein. Falls nicht: Task-Manager → Explorer neu starten.'
    },
    en: {
        'menu-file': 'File',
        'menu-new': 'New',
        'menu-open': 'Open...',
        'menu-save': 'Save',
        'menu-export-pdf': 'Export to PDF',
        'menu-edit': 'Edit',
        'menu-undo': 'Undo',
        'menu-redo': 'Redo',
        'menu-clear': 'Clear all',
        'menu-view': 'View',
        'menu-toggle-theme': 'Toggle Theme',
        'menu-fullscreen': 'Fullscreen',
        'menu-language': 'Language',
        'menu-help': 'Help',
        'menu-about': 'About MD Editor',
        'untitled': 'Untitled',
        'status-counts': (w, c) => `${w} words, ${c} chars`,
        'status-cursor': (l, col) => `Line ${l}, Col ${col}`,
        'confirm-new': 'Create new document? Unsaved changes will be lost.',
        'confirm-discard': 'Discard unsaved changes?',
        'save-error': 'Save failed: ',
        'load-error': 'Load failed: ',
        'pdf-missing': 'PDF export unavailable (html2pdf not loaded).',
        'menu-recent': 'Recent Files',
        'menu-no-recent': 'No recent files',
        'menu-clear-recent': 'Clear Recent Files',
        'menu-focus-mode': 'Focus Mode',
        'menu-autosave': 'Auto-Save',
        'autosave-hint': 'Auto-Save only works after the file has been saved at least once.',
        'menu-shellnew-md': 'Explorer "New → Markdown"',
        'shellnew-md-err': 'Registry update failed: ',
        'shellnew-md-hint': 'Explorer was notified — the entry should be available immediately. If not: Task Manager → Restart Explorer.'
    }
};

function t(key) {
    return (translations[currentLang] || translations.en)[key];
}

function setLanguage(lang) {
    currentLang = lang;
    localStorage.setItem('md-editor-lang', lang);
    const tbl = translations[lang] || translations.en;
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (typeof tbl[key] === 'string') el.textContent = tbl[key];
    });
    updateStatusBar();
    updateCursorPos();
    updateTitle();
}

function updateStatusBar(cachedText) {
    if (!editor) return;
    const text = cachedText != null ? cachedText : editor.getMarkdown();
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    document.getElementById('word-count').textContent = t('status-counts')(words, text.length);
}

// Zeile/Spalte (ab 1) aus dem ProseMirror-Dokument, in beiden Modi.
// Markdown: ein Absatz pro Quelltextzeile. WYSIWYG: gezählt wird, was man sieht
// (Textblöcke, Umbrüche im Codeblock, Trennlinien; eine Tabellenzeile = eine Zeile).
function getLineAndColumn(doc, pos) {
    let line = 0, col = 1, sameRow = false;
    doc.nodesBetween(0, pos + 1, (node, start, parent, index) => {
        if (parent && parent.type.name === 'tableRow') sameRow = index > 0;
        if (!node.isTextblock) {
            if (node.isBlock && node.isLeaf) { line++; col = 1; }
            return true;
        }
        const end = Math.max(0, Math.min(pos - start - 1, node.content.size));
        // Bilder u. ä. zählen als ein Zeichen
        const lines = node.textBetween(0, end, '\n', ' ').split('\n');
        line += lines.length - (sameRow ? 1 : 0);
        col = lines[lines.length - 1].length + 1;
        sameRow = false;
        return false;
    });
    return [Math.max(line, 1), col];
}

function updateCursorPos() {
    if (!editor) return;
    const { doc, selection } = editor.getCurrentModeEditor().view.state;
    const [line, col] = getLineAndColumn(doc, selection.head);
    document.getElementById('cursor-pos').textContent = t('status-cursor')(line, col);
}

// Ein einziger rAF-Tick pro Event-Sturm — nur EIN getMarkdown() pro Frame.
let _statusScheduled = false;
let _statusIncludesContent = false;
function scheduleStatusUpdate(contentChanged) {
    if (contentChanged) _statusIncludesContent = true;
    if (_statusScheduled) return;
    _statusScheduled = true;
    requestAnimationFrame(() => {
        _statusScheduled = false;
        const includeContent = _statusIncludesContent;
        _statusIncludesContent = false;
        if (!editor) return;
        // getMarkdown nur EINMAL pro Frame
        const md = includeContent ? editor.getMarkdown() : null;
        if (includeContent) {
            updateStatusBar(md);
            markDirtyFromText(md);
        }
        updateCursorPos();
    });
}

// The editor only works with LF. Remember what the file used (majority wins if mixed)
// and restore it when saving.
function detectEol(text) {
    const crlf = (text.match(/\r\n/g) || []).length;
    const lf = (text.match(/\n/g) || []).length - crlf;
    return crlf > lf ? '\r\n' : '\n';
}

function getTextForSaving() {
    return editor.getMarkdown().replace(/\r\n|\r|\n/g, fileEol);
}

function updateTitle() {
    const fileTitle = document.getElementById('file-title');
    if (!fileTitle) return;
    const name = currentFilePath ? currentFilePath.split(/[\\/]/).pop() : t('untitled');
    fileTitle.textContent = `MD Editor - ${name}${isDirty ? ' •' : ''}`;
}

function markDirty() {
    if (!editor) return;
    markDirtyFromText(editor.getMarkdown());
}
function markDirtyFromText(text) {
    const dirty = text !== savedSnapshot;
    if (dirty !== isDirty) {
        isDirty = dirty;
        window.mdEditorIsDirty = dirty; // für Electron-Close-Handler im Main-Prozess lesbar
        updateTitle();
    }
}

function markSaved() {
    savedSnapshot = editor ? editor.getMarkdown() : '';
    isDirty = false;
    window.mdEditorIsDirty = false;
    updateTitle();
}

function confirmDiscardIfDirty() {
    if (!isDirty) return true;
    return confirm(t('confirm-discard'));
}

// Optionale Assets werden erst geladen, wenn sie gebraucht werden.
// Spart Startup-Zeit im Default-Fall (English, Dark).
function loadStylesheetOnce(href, id) {
    if (document.getElementById(id)) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href = href;
        link.onload  = () => resolve();
        link.onerror = () => reject(new Error('CSS load failed: ' + href));
        document.head.appendChild(link);
    });
}
function loadScriptOnce(src, id) {
    if (document.getElementById(id)) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.id = id;
        s.src = src;
        s.onload  = () => resolve();
        s.onerror = () => reject(new Error('JS load failed: ' + src));
        document.head.appendChild(s);
    });
}
function removeStylesheet(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
}
async function ensureThemeCss(theme) {
    if (theme === 'dark') await loadStylesheetOnce('lib/toastui-editor-dark.min.css', 'css-toastui-dark');
    else removeStylesheet('css-toastui-dark');
}
async function ensureLangPack(lang) {
    if (lang === 'de') await loadScriptOnce('lib/de-de.js', 'js-toastui-de');
    // en-US ist Toast UIs Default und braucht keinen Pack
}

// Initialisierung erst wenn DOM bereit
window.addEventListener('DOMContentLoaded', async () => {
    // 1. Sicherheits-Check für Bibliotheken
    if (typeof toastui === 'undefined' || !toastui.Editor) {
        alert("Kritischer Fehler: Die Editor-Bibliothek wurde nicht geladen.");
        return;
    }

    // 2. UI Status Setup (Vor dem Editor, damit die Sprache stimmt)
    const savedTheme = localStorage.getItem('md-editor-theme') || 'dark';
    const savedLang = localStorage.getItem('md-editor-lang') || 'en';

    function buildEditor(theme, lang, initialMarkdown) {
        const el = document.querySelector('#editor-widget');
        el.innerHTML = '';
        const inst = new toastui.Editor({
            el,
            height: '100%',
            initialEditType: 'wysiwyg',
            previewStyle: 'vertical',
            hideModeSwitch: false,
            usageStatistics: false,
            initialValue: initialMarkdown || '',
            toolbarItems: [
                ['heading', 'bold', 'italic', 'strike'],
                ['hr', 'quote'],
                ['ul', 'ol', 'task', 'indent', 'outdent'],
                ['table', 'image', 'link'],
                ['code', 'codeblock']
            ],
            theme,
            language: lang === 'de' ? 'de-DE' : 'en-US',
            events: {
                // Getippt wird viel — Status/Dirty/Cursor gebündelt und gedrosselt
                change: () => scheduleStatusUpdate(true),
                caretChange: () => scheduleStatusUpdate(false),
                // Not via requestAnimationFrame: browsers throttle it in covered windows, which left
                // the old line on screen. The microtask runs once the new mode has its cursor.
                changeMode: () => queueMicrotask(updateCursorPos),
                focus: () => scheduleStatusUpdate(false)
            }
        });
        if (theme === 'dark') el.classList.add('toastui-editor-dark');
        else el.classList.remove('toastui-editor-dark');
        return inst;
    }

    // 3. Editor-Initialisierung
    //    Vorher nur die tatsächlich benötigten Assets laden (Dark-CSS, DE-Sprachpack).
    try {
        await Promise.all([ensureThemeCss(savedTheme), ensureLangPack(savedLang)]);
        editor = buildEditor(savedTheme, savedLang, '');
        const overlay = document.getElementById('loading-overlay');
        if (overlay) overlay.classList.add('hidden');
    } catch (e) {
        console.error("Detaillierter Fehler:", e);
        alert("Fehler bei der Konfiguration: " + e.message);
        return;
    }

    document.body.setAttribute('data-theme', savedTheme);
    setLanguage(savedLang);
    markSaved();

    // 4. Electron vs. Web
    if (window.electronAPI) {
        document.body.classList.add('is-electron');
        window.electronAPI.onOpenFile((filePath) => loadFile(filePath));

        document.querySelector('.win-btn.minify').addEventListener('click', () => window.electronAPI.minimize());
        document.querySelector('.win-btn.expand').addEventListener('click', () => window.electronAPI.maximize());
        document.querySelector('.win-btn.close').addEventListener('click', () => {
            if (confirmDiscardIfDirty()) window.electronAPI.close();
        });

        // Zuletzt geöffnete Dateien: nur in Electron verfügbar
        document.getElementById('menu-recent-parent').style.display = '';
    }

    // Browser/Tab-Schließen-Warnung
    window.addEventListener('beforeunload', (e) => {
        if (isDirty) { e.preventDefault(); e.returnValue = ''; }
    });

    async function loadFile(filePath) {
        if (!confirmDiscardIfDirty()) return;
        try {
            const res = await window.electronAPI.readFile(filePath);
            if (!res.ok) { alert(t('load-error') + res.error); return; }
            editor.setMarkdown(res.content);
            fileEol = detectEol(res.content);
            currentFilePath = filePath;
            markSaved();
            addToRecentFiles(filePath);
        } catch (err) {
            alert(t('load-error') + err.message);
        }
    }

    // Menü-Events
    document.getElementById('menu-open').addEventListener('click', async () => {
        if (window.electronAPI) {
            const result = await window.electronAPI.showOpenDialog();
            if (!result.canceled && result.filePaths.length > 0) {
                loadFile(result.filePaths[0]);
            }
        } else {
            if (!confirmDiscardIfDirty()) return;
            const input = document.getElementById('web-file-input');
            input.value = '';
            input.click();
        }
    });

    document.getElementById('web-file-input').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (ev) => {
                editor.setMarkdown(ev.target.result);
                fileEol = detectEol(ev.target.result);
                currentFilePath = file.name;
                markSaved();
            };
            reader.readAsText(file);
        }
    });

    document.getElementById('menu-save').addEventListener('click', async () => {
        if (window.electronAPI) {
            if (!currentFilePath) {
                const result = await window.electronAPI.showSaveDialog();
                if (!result.canceled && result.filePath) {
                    let p = result.filePath;
                    // Fehlende Endung ergänzen (Dialog-Filter sind nur visuelle Suggestion)
                    if (!/\.(md|txt|markdown)$/i.test(p)) p += '.md';
                    currentFilePath = p;
                } else return;
            }
            const res = await window.electronAPI.writeFile(currentFilePath, getTextForSaving());
            if (!res.ok) { alert(t('save-error') + res.error); return; }
            markSaved();
            addToRecentFiles(currentFilePath);
        } else {
            const blob = new Blob([getTextForSaving()], { type: 'text/markdown' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const base = (currentFilePath && currentFilePath.replace(/\.[^.]+$/, '')) || t('untitled');
            a.download = `${base}.md`;
            a.click();
            URL.revokeObjectURL(url);
            // Optimistisch: Browser meldet nicht zurück, ob der Download tatsächlich gespeichert wurde.
            markSaved();
        }
    });

    document.getElementById('menu-new').addEventListener('click', () => {
        if (!isDirty || confirm(t('confirm-new'))) {
            editor.setMarkdown('');
            currentFilePath = null;
            fileEol = '\n';
            markSaved();
        }
    });

    // Menü-Dropdowns:
    //  - Hover öffnet (CSS),
    //  - Klick aufs Label togglet `.active` für „angepinnt offen halten",
    //  - Klicks aus dem Dropdown selbst togglen NICHT erneut (sonst bleibt es offen nach Action).
    document.querySelectorAll('.menu-bar > .menu-item').forEach(item => {
        item.addEventListener('click', (e) => {
            // Klick stammt aus einem Dropdown-Eintrag (Action) → nicht togglen
            if (e.target.closest('.dropdown')) return;
            e.stopPropagation();
            const wasActive = item.classList.contains('active');
            closeAllMenus();
            if (!wasActive) item.classList.add('active');
        });
    });
    // Submenü-Klicks dürfen das Eltern-Menü NICHT schließen
    document.querySelectorAll('.menu-item.submenu').forEach(sub => {
        sub.addEventListener('click', (e) => e.stopPropagation());
    });
    // Action-Klick aus einem Dropdown → Menü schließen (außer Submenü-Container)
    document.querySelectorAll('.menu-bar .dropdown > div').forEach(item => {
        if (item.classList.contains('divider') || item.classList.contains('menu-item')) return;
        item.addEventListener('click', () => closeAllMenus());
    });

    function closeAllMenus() {
        document.querySelectorAll('.menu-bar .menu-item').forEach(el => el.classList.remove('active'));
    }

    // === Zuletzt geöffnete Dateien ===
    const MAX_RECENT = 5;

    function getRecentFiles() {
        try { return JSON.parse(localStorage.getItem('md-editor-recent') || '[]'); }
        catch { return []; }
    }

    function addToRecentFiles(filePath) {
        if (!filePath) return;
        let recent = getRecentFiles().filter(p => p !== filePath);
        recent.unshift(filePath);
        recent = recent.slice(0, MAX_RECENT);
        localStorage.setItem('md-editor-recent', JSON.stringify(recent));
        updateRecentFilesMenu();
    }

    function updateRecentFilesMenu() {
        const list        = document.getElementById('recent-files-list');
        const placeholder = document.getElementById('no-recent-placeholder');
        const clearDiv    = document.getElementById('recent-clear-divider');
        const clearBtn    = document.getElementById('recent-clear');
        const recent      = getRecentFiles();

        list.innerHTML = '';

        if (recent.length === 0) {
            placeholder.style.display = '';
            clearDiv.style.display    = 'none';
            clearBtn.style.display    = 'none';
        } else {
            placeholder.style.display = 'none';
            clearDiv.style.display    = '';
            clearBtn.style.display    = '';
            recent.forEach(filePath => {
                const name = filePath.split(/[/\\]/).pop();
                const dir  = filePath.replace(/[/\\][^/\\]+$/, '');
                const div  = document.createElement('div');
                div.className = 'recent-file-item';
                div.title     = filePath;

                const spanName = document.createElement('span');
                spanName.className   = 'recent-file-name';
                spanName.textContent = name; // textContent statt innerHTML → kein XSS

                const spanDir = document.createElement('span');
                spanDir.className   = 'recent-file-dir';
                spanDir.textContent = dir;

                div.appendChild(spanName);
                div.appendChild(spanDir);
                div.addEventListener('click', () => {
                    closeAllMenus();
                    loadFile(filePath);
                });
                list.appendChild(div);
            });
        }
    }

    // Sonstige UI Events
    document.getElementById('menu-undo').addEventListener('click', () => editor.exec('undo'));
    document.getElementById('menu-redo').addEventListener('click', () => editor.exec('redo'));

    // Keyboard shortcuts. Capture phase + stopPropagation: Toast UI binds Ctrl+S to
    // strikethrough and Ctrl+O to ordered list, which would otherwise change the text too.
    window.addEventListener('keydown', (e) => {
        const ctrl = e.ctrlKey || e.metaKey;
        if (ctrl && !e.shiftKey && !e.altKey) {
            const key = e.key.toLowerCase();
            const map = { s: 'menu-save', o: 'menu-open', n: 'menu-new', p: 'menu-export-pdf' };
            if (map[key]) {
                e.preventDefault();
                e.stopPropagation();
                document.getElementById(map[key]).click();
                return;
            }
        }
        if (e.key === 'F11') {
            e.preventDefault();
            toggleFullscreen();
            return;
        }
        // Focus Mode: Ctrl+Shift+F (Enter) / Esc (Exit)
        if (ctrl && e.shiftKey && e.key.toLowerCase() === 'f') {
            e.preventDefault();
            toggleFocusMode();
            return;
        }
        if (e.key === 'Escape' && document.body.classList.contains('focus-mode')) {
            e.preventDefault();
            toggleFocusMode();
        }
    }, true);
    document.getElementById('menu-clear').addEventListener('click', () => {
        if (!isDirty || confirm(t('confirm-discard'))) {
            editor.setMarkdown('');
            currentFilePath = null;
            fileEol = '\n';
            markSaved();
        }
    });
    document.getElementById('menu-toggle-theme').addEventListener('click', toggleTheme);
    document.getElementById('menu-fullscreen').addEventListener('click', toggleFullscreen);
    document.getElementById('menu-focus-mode').addEventListener('click', toggleFocusMode);
    document.getElementById('menu-autosave').addEventListener('click', toggleAutoSave);
    document.getElementById('menu-export-pdf').addEventListener('click', exportToPDF);
    document.getElementById('recent-clear').addEventListener('click', () => {
        localStorage.removeItem('md-editor-recent');
        updateRecentFilesMenu();
        closeAllMenus();
    });

    // Initiales Befüllen der Zuletzt-geöffnet-Liste (Dateien aus vorheriger Session)
    if (window.electronAPI) updateRecentFilesMenu();
    
    async function switchLanguage(lang) {
        if (lang === currentLang) return;
        try { await ensureLangPack(lang); } catch (e) { console.warn(e); }
        const md = editor.getMarkdown();
        const theme = document.body.getAttribute('data-theme') || 'dark';
        const prevSnapshot = savedSnapshot; // letzter gespeicherter Stand sichern
        const wasDirty = isDirty;
        try { editor.destroy(); } catch {}
        editor = buildEditor(theme, lang, md);
        setLanguage(lang); // after the rebuild: it reads text and cursor from the editor
        markSaved(); // setzt savedSnapshot = aktueller Inhalt
        if (wasDirty) {
            savedSnapshot = prevSnapshot; // korrekten Snapshot wiederherstellen
            isDirty = true;
            window.mdEditorIsDirty = true;
            updateTitle();
        }
    }
    document.getElementById('lang-de').addEventListener('click', () => switchLanguage('de'));
    document.getElementById('lang-en').addEventListener('click', () => switchLanguage('en'));

    document.getElementById('menu-github').addEventListener('click', () => {
        const url = 'https://github.com/Lassandriel/MD-Editor';
        if (window.electronAPI) window.electronAPI.openExternal(url);
        else window.open(url, '_blank');
    });

    const aboutModal = document.getElementById('about-modal');
    document.getElementById('menu-about').addEventListener('click', () => aboutModal.style.display = 'block');
    document.getElementById('close-about').addEventListener('click', () => aboutModal.style.display = 'none');

    // Globaler Click: schließt Menüs und Modal bei Klick außerhalb
    window.addEventListener('click', (e) => {
        closeAllMenus();
        if (e.target === aboutModal) aboutModal.style.display = 'none';
    });

    async function toggleTheme() {
        const currentTheme = document.body.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        try { await ensureThemeCss(newTheme); } catch (e) { console.warn(e); }
        document.body.setAttribute('data-theme', newTheme);
        localStorage.setItem('md-editor-theme', newTheme);
        const md = editor.getMarkdown();
        const prevSnapshot = savedSnapshot; // letzter gespeicherter Stand sichern
        const wasDirty = isDirty;
        try { editor.destroy(); } catch {}
        editor = buildEditor(newTheme, currentLang, md);
        markSaved(); // setzt savedSnapshot = aktueller Inhalt
        if (wasDirty) {
            savedSnapshot = prevSnapshot; // korrekten Snapshot wiederherstellen
            isDirty = true;
            window.mdEditorIsDirty = true;
            updateTitle();
        }
    }

    function toggleFullscreen() {
        const el = document.querySelector('.editor-container');
        if (!document.fullscreenElement) el.requestFullscreen();
        else document.exitFullscreen();
    }

    // === Focus Mode ===
    // Blendet Header, Menü und Statusbar aus; nur Editor bleibt sichtbar.
    // Wird NICHT persistiert — soll bewusst pro Session entschieden werden.
    function toggleFocusMode() {
        document.body.classList.toggle('focus-mode');
    }

    // === Auto-Save ===
    // Alle 60 s speichern, wenn:
    //  - Electron-Modus
    //  - Datei bereits einen Pfad hat (kein SaveDialog beim Auto-Save)
    //  - Dirty
    // Silent — Fehler landen in der Konsole, kein Alert.
    const AUTOSAVE_INTERVAL_MS = 60_000;
    let autoSaveTimer = null;
    let autoSaveEnabled = localStorage.getItem('md-editor-autosave') !== '0'; // Default: an

    function updateAutoSaveCheck() {
        const check = document.getElementById('autosave-check');
        if (check) check.style.visibility = autoSaveEnabled ? 'visible' : 'hidden';
    }

    async function autoSaveTick() {
        if (!autoSaveEnabled) return;
        if (!window.electronAPI) return;
        if (!currentFilePath) return; // erst nach erstem manuellen Save
        if (!isDirty) return;
        try {
            const res = await window.electronAPI.writeFile(currentFilePath, getTextForSaving());
            if (res.ok) markSaved();
            else console.warn('Auto-Save fehlgeschlagen:', res.error);
        } catch (err) {
            console.warn('Auto-Save-Ausnahme:', err);
        }
    }

    function startAutoSaveTimer() {
        if (autoSaveTimer) clearInterval(autoSaveTimer);
        autoSaveTimer = setInterval(autoSaveTick, AUTOSAVE_INTERVAL_MS);
    }

    function toggleAutoSave() {
        autoSaveEnabled = !autoSaveEnabled;
        localStorage.setItem('md-editor-autosave', autoSaveEnabled ? '1' : '0');
        updateAutoSaveCheck();
    }

    // Menü-Item nur in Electron sinnvoll (Web hat keinen persistenten Pfad)
    if (window.electronAPI) {
        updateAutoSaveCheck();
        startAutoSaveTimer();
    } else {
        document.getElementById('menu-autosave').style.display = 'none';
    }

    // === Windows Explorer „Neu → Markdown" Toggle ===
    // Status kommt live aus der Registry — kein localStorage-Mirror, weil der Nutzer
    // die Registry auch anderweitig ändern könnte. Der Menü-Haken bleibt so ehrlich.
    const shellNewMenuEl  = document.getElementById('menu-shellnew-md');
    const shellNewCheckEl = document.getElementById('shellnew-md-check');
    function setShellNewCheck(on) {
        if (shellNewCheckEl) shellNewCheckEl.style.visibility = on ? 'visible' : 'hidden';
    }
    async function refreshShellNewStatus() {
        if (!window.electronAPI || !window.electronAPI.shellNewMdStatus) return;
        try {
            const res = await window.electronAPI.shellNewMdStatus();
            if (!res.supported) { shellNewMenuEl.style.display = 'none'; return; }
            setShellNewCheck(!!res.enabled);
        } catch { /* leise — Menü bleibt sichtbar, Haken evtl. falsch */ }
    }
    async function toggleShellNewMd() {
        if (!window.electronAPI || !window.electronAPI.shellNewMdSet) return;
        const cur = await window.electronAPI.shellNewMdStatus();
        const next = !cur.enabled;
        const res = await window.electronAPI.shellNewMdSet(next);
        if (!res.ok) { alert(t('shellnew-md-err') + res.error); return; }
        setShellNewCheck(next);
        // Beim Einschalten einmal den Explorer-Refresh-Hinweis zeigen — nur beim ERSTEN Aktivieren pro Session.
        if (next && !sessionStorage.getItem('md-editor-shellnew-hinted')) {
            sessionStorage.setItem('md-editor-shellnew-hinted', '1');
            alert(t('shellnew-md-hint'));
        }
    }
    if (window.electronAPI) {
        shellNewMenuEl.addEventListener('click', toggleShellNewMd);
        refreshShellNewStatus();
    } else {
        shellNewMenuEl.style.display = 'none';
    }

    // html2pdf wird erst beim ersten Export nachgeladen (~888 KB weg vom Startup)
    let _html2pdfLoading = null;
    function ensureHtml2Pdf() {
        if (typeof html2pdf !== 'undefined') return Promise.resolve();
        if (_html2pdfLoading) return _html2pdfLoading;
        _html2pdfLoading = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'lib/html2pdf.bundle.min.js';
            s.onload  = () => resolve();
            s.onerror = () => { _html2pdfLoading = null; reject(new Error('html2pdf konnte nicht geladen werden')); };
            document.head.appendChild(s);
        });
        return _html2pdfLoading;
    }

    async function exportToPDF() {
        try { await ensureHtml2Pdf(); }
        catch { alert(t('pdf-missing')); return; }
        if (typeof html2pdf === 'undefined') { alert(t('pdf-missing')); return; }
        const renderArea = document.getElementById('pdf-render-area');
        renderArea.innerHTML = editor.getHTML();
        // Off-screen rendern statt sichtbar zu flashen
        renderArea.style.cssText = 'position:fixed;left:-10000px;top:0;display:block;width:800px;';
        const base = (currentFilePath && currentFilePath.split(/[\\/]/).pop().replace(/\.[^.]+$/, '')) || t('untitled');
        const opt = { margin: 10, filename: `${base}.pdf`, jsPDF: { unit: 'mm', format: 'a4' } };
        try {
            await html2pdf().set(opt).from(renderArea).save();
        } catch (err) {
            console.error('PDF export failed:', err);
            alert('PDF: ' + err.message);
        } finally {
            renderArea.style.cssText = 'display:none;';
            renderArea.innerHTML = '';
        }
    }
});
