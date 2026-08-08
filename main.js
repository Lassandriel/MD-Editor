const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const fsSync = require('fs');
const { spawn } = require('child_process');

let mainWindow;
let closeApproved = false;

function findFileArg(argv) {
    return argv.slice(1).find(arg => {
        if (arg.startsWith('-')) return false;
        const lower = arg.toLowerCase();
        if (!lower.endsWith('.md') && !lower.endsWith('.txt')) return false;
        try { return fsSync.statSync(arg).isFile(); } catch { return false; }
    });
}

// Single-Instance: zweiter Start (z. B. Doppelklick auf .md im Explorer)
// reicht den Pfad an das bestehende Fenster weiter, statt eine neue App-Instanz zu öffnen.
if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', (_event, argv) => {
        if (!mainWindow) return;
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
        const filePath = findFileArg(argv);
        if (filePath) mainWindow.webContents.send('open-file', filePath);
    });

    app.whenReady().then(createWindow);
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        frame: false, // Custom frame for Windows-look
        show: false,                 // Erst zeigen, wenn Inhalt bereit → kein weißer Flash
        backgroundColor: '#1e1e1e',  // Dark-Default; verhindert Weiß beim ersten Frame
        icon: path.join(__dirname, 'public/logo.png'),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            spellcheck: false,       // spart Init-Zeit
            backgroundThrottling: false,
            v8CacheOptions: 'code'   // Cached kompilierten JS-Code → schnellerer 2. Start
        }
    });

    mainWindow.once('ready-to-show', () => mainWindow.show());
    mainWindow.loadFile('index.html');

    const filePath = findFileArg(process.argv);
    if (filePath) {
        mainWindow.webContents.on('did-finish-load', () => {
            mainWindow.webContents.send('open-file', filePath);
        });
    }

    // Schließen abfangen (Alt+F4, Taskbar, OS-Shutdown) und Dirty-Check durchführen.
    mainWindow.on('close', async (e) => {
        if (closeApproved) return;
        e.preventDefault();
        let dirty = false;
        try {
            dirty = await mainWindow.webContents.executeJavaScript('window.mdEditorIsDirty === true');
        } catch { /* Renderer schon weg → einfach zumachen */ }
        if (!dirty) { closeApproved = true; mainWindow.close(); return; }
        const choice = await dialog.showMessageBox(mainWindow, {
            type: 'question',
            buttons: ['Verwerfen', 'Abbrechen'],
            defaultId: 1,
            cancelId: 1,
            title: 'MD Editor',
            message: 'Ungespeicherte Änderungen verwerfen?'
        });
        if (choice.response === 0) { closeApproved = true; mainWindow.close(); }
    });
}

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// Window control IPCs (einmalig registriert, operieren auf BrowserWindow vom Sender)
ipcMain.on('window-min', (event) => BrowserWindow.fromWebContents(event.sender)?.minimize());
ipcMain.on('window-max', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
});
ipcMain.on('window-close', (event) => BrowserWindow.fromWebContents(event.sender)?.close());
ipcMain.on('open-external', (event, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) shell.openExternal(url);
});

// IPC File operations
ipcMain.handle('read-file', async (event, filePath) => {
    try {
        return { ok: true, content: await fs.readFile(filePath, 'utf-8') };
    } catch (err) {
        return { ok: false, error: err.message };
    }
});

ipcMain.handle('write-file', async (event, filePath, content) => {
    try {
        await fs.writeFile(filePath, content, 'utf-8');
        return { ok: true };
    } catch (err) {
        return { ok: false, error: err.message };
    }
});

ipcMain.handle('show-save-dialog', async () => {
    return dialog.showSaveDialog({
        filters: [{ name: 'Markdown', extensions: ['md'] }, { name: 'Text', extensions: ['txt'] }]
    });
});

ipcMain.handle('show-open-dialog', async () => {
    return dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Markdown', extensions: ['md'] }, { name: 'Text', extensions: ['txt'] }]
    });
});

// === Windows-Kontextmenü „Neu → Markdown-Datei" ===
// Damit der Eintrag wirklich erscheint, brauchen wir DREI Sachen:
//   1) ShellNew unter der Extension (.md) — Standard-Trigger
//   2) ShellNew unter der Klasse (Markdown File) — manche Windows-Builds prüfen hier
//   3) Friendly-Name auf der Klasse — leer bedeutet: „Neu"-Menü blendet den Eintrag stumm aus
// Dazu noch SHChangeNotify(SHCNE_ASSOCCHANGED) broadcasten, damit Explorer
// nicht erst nach Session-Logout aufwacht.
// Alles unter HKCU → kein Admin nötig, gilt nur für den aktuellen User.
const MD_EXT_SHELLNEW_KEY   = 'HKCU\\Software\\Classes\\.md\\ShellNew';
const MD_CLASS_KEY          = 'HKCU\\Software\\Classes\\Markdown File';
const MD_CLASS_SHELLNEW_KEY = 'HKCU\\Software\\Classes\\Markdown File\\ShellNew';

function runReg(args) {
    return new Promise((resolve, reject) => {
        if (process.platform !== 'win32') return reject(new Error('Nur unter Windows verfügbar'));
        const p = spawn('reg.exe', args, { windowsHide: true });
        let stderr = '';
        p.stderr.on('data', d => stderr += d.toString());
        p.on('error', reject);
        p.on('close', code => code === 0 ? resolve() : reject(new Error(stderr.trim() || `reg.exe exit ${code}`)));
    });
}

// Sagt Explorer Bescheid, dass Dateiassoziationen sich geändert haben — kein Reboot nötig.
function notifyShellAssocChanged() {
    return new Promise((resolve) => {
        if (process.platform !== 'win32') return resolve();
        const ps = spawn('powershell.exe', [
            '-NoProfile', '-NonInteractive', '-Command',
            "Add-Type -MemberDefinition '[DllImport(\"shell32.dll\")]public static extern void SHChangeNotify(int e,int f,IntPtr a,IntPtr b);' -Name S -Namespace W -PassThru | Out-Null; [W.S]::SHChangeNotify(0x08000000,0,[IntPtr]::Zero,[IntPtr]::Zero)"
        ], { windowsHide: true });
        // Wir warten aufs Ende, ignorieren aber Fehler — der Toggle soll auch dann funktionieren,
        // wenn PowerShell aus irgendeinem Grund nicht startet (Nutzer muss dann manuell Explorer neu starten).
        ps.on('close', () => resolve());
        ps.on('error', () => resolve());
    });
}

ipcMain.handle('shellnew-md-status', async () => {
    if (process.platform !== 'win32') return { ok: true, enabled: false, supported: false };
    try {
        await runReg(['query', MD_EXT_SHELLNEW_KEY, '/v', 'NullFile']);
        return { ok: true, enabled: true, supported: true };
    } catch {
        return { ok: true, enabled: false, supported: true };
    }
});

ipcMain.handle('shellnew-md-set', async (_event, enabled) => {
    if (process.platform !== 'win32') return { ok: false, error: 'Nur unter Windows verfügbar' };
    try {
        if (enabled) {
            // 1) ShellNew unter der Extension — /d "" = leerer REG_SZ = NullFile-Signal
            await runReg(['add', MD_EXT_SHELLNEW_KEY, '/v', 'NullFile', '/t', 'REG_SZ', '/d', '', '/f']);
            // 2) Friendly-Name auf der Klasse — leer wäre = Eintrag unsichtbar im „Neu"-Menü
            await runReg(['add', MD_CLASS_KEY, '/ve', '/t', 'REG_SZ', '/d', 'Markdown-Datei', '/f']);
            // 3) ShellNew auch auf der Klasse — Fallback für Windows-Builds die dort suchen
            await runReg(['add', MD_CLASS_SHELLNEW_KEY, '/v', 'NullFile', '/t', 'REG_SZ', '/d', '', '/f']);
        } else {
            // Nur die ShellNew-Einträge löschen; Klasse und Assoziation bleiben,
            // damit .md weiterhin mit MD Editor öffnet.
            // Fehler ignorieren, falls Keys gar nicht existieren.
            await runReg(['delete', MD_EXT_SHELLNEW_KEY, '/f']).catch(() => {});
            await runReg(['delete', MD_CLASS_SHELLNEW_KEY, '/f']).catch(() => {});
        }
        // Explorer sofort benachrichtigen — sonst greift's erst nach Reboot
        await notifyShellAssocChanged();
        return { ok: true };
    } catch (err) {
        return { ok: false, error: err.message };
    }
});
