import { app, BrowserWindow, ipcMain, dialog, shell, Menu, IpcMainInvokeEvent } from 'electron';
import path from 'path';
import os from 'os';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pty = require('node-pty');
import fs from 'fs';
import { encrypt, decrypt, obfuscateFilename, deobfuscateFilename, reverseString } from './encryption.js';

let mainWindow: InstanceType<typeof BrowserWindow> | null = null;
let settingsWindow: InstanceType<typeof BrowserWindow> | null = null;
let splashWindow: InstanceType<typeof BrowserWindow> | null = null;

async function getCurrentUserKey(): Promise<string> {
    const sshDir = path.join(os.homedir(), '.ssh');
    const keyPaths = [
        path.join(sshDir, 'vault_app_key.pub'),
        path.join(sshDir, 'id_ed25519.pub'),
        path.join(sshDir, 'id_rsa.pub')
    ];

    for (const p of keyPaths) {
        if (fs.existsSync(p)) {
            return fs.readFileSync(p, 'utf8').trim();
        }
    }
    return '';
}

function createSettingsWindow() {
    if (settingsWindow) {
        settingsWindow.focus();
        return;
    }

    settingsWindow = new BrowserWindow({
        width: 1000,
        height: 700,
        title: 'Settings - Identity',
        resizable: false,
        minimizable: false,
        webPreferences: {
            preload: path.join(app.getAppPath(), 'dist-electron/preload.mjs'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });

    const settingsUrl = process.env.VITE_DEV_SERVER_URL
        ? `${process.env.VITE_DEV_SERVER_URL}#settings`
        : `file://${path.join(app.getAppPath(), 'dist/index.html')}#settings`;

    settingsWindow.loadURL(settingsUrl);

    settingsWindow.on('closed', () => {
        settingsWindow = null;
    });
}

function createWindow() {
    // 1. Create Splash Window
    splashWindow = new BrowserWindow({
        width: 400,
        height: 500,
        transparent: false,
        frame: false,
        alwaysOnTop: true,
        resizable: false,
        center: true,
        backgroundColor: '#020617'
    });

    const splashPath = process.env.VITE_DEV_SERVER_URL
        ? path.join(app.getAppPath(), 'splash.html')
        : path.join(app.getAppPath(), 'dist/splash.html');

    // In dev, we might need to copy splash.html to proper place or just load from root if easier
    // For simplicity in both modes:
    const splashFile = path.join(app.getAppPath(), 'splash.html');
    splashWindow.loadFile(splashFile);

    // 2. Create Main Window (Hidden initially)
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        show: false, // Don't show immediately
        webPreferences: {
            preload: path.join(app.getAppPath(), 'dist-electron/preload.mjs'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });

    // 3. Handle Switch
    mainWindow.once('ready-to-show', () => {
        // Simulate a small delay for the "loading" effect or to ensure React is definitely painted
        setTimeout(() => {
            if (splashWindow) {
                splashWindow.close();
                splashWindow = null;
            }
            if (mainWindow) mainWindow.show();
        }, 2000);
    });

    const { Menu } = require('electron');

    const template = [
        {
            label: app.name,
            submenu: [
                { role: 'about' },
                { type: 'separator' },
                {
                    label: 'Settings',
                    accelerator: 'CmdOrCtrl+,',
                    click: () => {
                        createSettingsWindow();
                    }
                },
                { type: 'separator' },
                { role: 'services' },
                { type: 'separator' },
                { role: 'hide' },
                { role: 'hideOthers' },
                { role: 'unhide' },
                { type: 'separator' },
                { role: 'quit' }
            ]
        },
        {
            label: 'Edit',
            submenu: [
                { role: 'undo' },
                { role: 'redo' },
                { type: 'separator' },
                { role: 'cut' },
                { role: 'copy' },
                { role: 'paste' },
                { role: 'selectAll' }
            ]
        },
        {
            label: 'View',
            submenu: [
                { role: 'reload' },
                { role: 'forceReload' },
                { role: 'toggleDevTools' },
                { type: 'separator' },
                { role: 'resetZoom' },
                { role: 'zoomIn' },
                { role: 'zoomOut' },
                { type: 'separator' },
                { role: 'togglefullscreen' }
            ]
        }
    ];

    const menu = Menu.buildFromTemplate(template);
    Menu.setApplicationMenu(menu);

    if (process.env.VITE_DEV_SERVER_URL) {
        mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
    } else {
        mainWindow.loadFile(path.join(app.getAppPath(), 'dist/index.html'));
    }
}

app.whenReady().then(createWindow);



// IPC Handlers
const ptyProcesses = new Map<string, any>();
const trackedTempPaths = new Set<string>();

app.on('will-quit', () => {
    console.log('Cleaning up secure temp files...');
    for (const tempPath of trackedTempPaths) {
        try {
            if (fs.existsSync(tempPath)) {
                fs.rmSync(tempPath, { recursive: true, force: true });
                console.log('Deleted:', tempPath);
            }
        } catch (e) {
            console.error('Failed to cleanup:', tempPath, e);
        }
    }
});

ipcMain.handle('terminal.create', (event: IpcMainInvokeEvent, { id, cwd }) => {
    if (ptyProcesses.has(id)) return;

    const shell = os.platform() === 'win32' ? 'powershell.exe' : 'bash';
    const activeCwd = cwd || process.env.HOME;

    // Ensure cwd exists
    if (!fs.existsSync(activeCwd)) {
        console.error(`Terminal CWD not found: ${activeCwd}`);
        return false;
    }

    const ptyProc = pty.spawn(shell, [], {
        name: 'xterm-color',
        cols: 80,
        rows: 24,
        cwd: activeCwd,
        env: process.env
    });

    ptyProc.on('data', (data: any) => {
        if (mainWindow) mainWindow.webContents.send(`terminal.incoming.${id}`, data);
    });

    ptyProcesses.set(id, ptyProc);
    return true;
});

// ... (keep terminal.write/resize)

ipcMain.handle('mount-project', async (event: IpcMainInvokeEvent, { folderPath, password }) => {
    console.log('Mounting project:', folderPath);
    try {
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-session-'));
        trackedTempPaths.add(tempDir);
        console.log('Temp dir created:', tempDir);

        let fileCount = 0;

        const processDir = (source: string, target: string) => {
            if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true });

            const list = fs.readdirSync(source);
            list.forEach(item => {
                // SKIP HEAVY FOLDERS
                if (item === 'node_modules' || item === '.git' || item === '.DS_Store') return;

                const fullSource = path.join(source, item);
                let stat;
                try { stat = fs.lstatSync(fullSource); } catch (e) { return; } // Skip if stat fails (perms)

                if (stat.isSymbolicLink()) return; // Skip symlinks to avoid loops

                if (stat.isDirectory()) {
                    processDir(fullSource, path.join(target, item));
                } else if (item.endsWith('.svault')) {
                    // Decrypt
                    try {
                        const content = fs.readFileSync(fullSource);
                        const { data: decrypted } = decrypt(content, password);

                        const parts = item.slice(0, -7).split('.');
                        let originalName = '';
                        if (parts.length >= 2) {
                            const revExt = parts.pop();
                            const obfName = parts.join('.');
                            const realName = deobfuscateFilename(obfName, password);
                            const realExt = reverseString(revExt!);
                            originalName = `${realName}.${realExt}`;
                        } else {
                            const obfName = parts[0];
                            originalName = deobfuscateFilename(obfName, password);
                        }

                        if (originalName.includes('unknown_file')) originalName = `decrypted_${item}`;

                        // Sanity check: verify originalName isn't empty or '..'
                        if (!originalName || originalName === '.' || originalName === '..') originalName = `restored_${item}`;

                        fs.writeFileSync(path.join(target, originalName), decrypted);
                        fileCount++;

                        // Emit progress occasionally
                        if (fileCount % 10 === 0) {
                            event.sender.send('encryption-progress', {
                                currentFile: `Decrypting: ${originalName}`,
                                current: fileCount,
                                total: 0
                            });
                        }
                    } catch (e: any) {
                        console.error(`Failed to decrypt ${item}:`, e.message);
                        // Using 'bad decrypt' keyword to trigger UI error
                        throw new Error('bad decrypt');
                    }
                }
            });
        };

        processDir(folderPath, tempDir);
        console.log(`Mount success. ${fileCount} files decrypted.`);
        return tempDir;
    } catch (err) {
        console.error('Mount failed in main:', err);
        throw err;
    }
});

ipcMain.handle('unmount-project', async (event: IpcMainInvokeEvent, tempPath) => {
    if (tempPath && fs.existsSync(tempPath)) {
        // Simple validation to ensure we only delete our temps
        if (tempPath.includes('vault-session-')) {
            fs.rmSync(tempPath, { recursive: true, force: true });
            trackedTempPaths.delete(tempPath);
            return true;
        }
    }
    return false;
});

ipcMain.handle('scan-directory', async (event: IpcMainInvokeEvent, folderPath) => {
    if (!fs.existsSync(folderPath)) return [];

    const scan = (dir: string): any[] => {
        try {
            const result = fs.readdirSync(dir).map(name => {
                if (['node_modules', '.git', 'dist', 'build', '.DS_Store'].includes(name)) return null;
                const full = path.join(dir, name);
                let stat;
                try { stat = fs.lstatSync(full); } catch (e) { return null; }

                if (!stat || stat.isSymbolicLink()) return null;

                if (stat.isDirectory()) {
                    return {
                        name,
                        path: full,
                        isDirectory: true,
                        children: scan(full)
                    };
                }
                return {
                    name,
                    path: full,
                    isDirectory: false
                };
            }).filter(Boolean);

            // Sort: Directories first, then alphabetical
            return result.sort((a: any, b: any) => {
                if (a.isDirectory === b.isDirectory) {
                    return a.name.localeCompare(b.name);
                }
                return a.isDirectory ? -1 : 1;
            });
        } catch (e) {
            console.error('Scan dir error:', e);
            return [];
        }
    };
    return scan(folderPath);
});

// ... (keep select-file etc)

ipcMain.on('terminal.write', (event, { id, data }) => {
    const process = ptyProcesses.get(id);
    if (process) process.write(data);
});

ipcMain.on('terminal.resize', (event, { id, cols, rows }) => {
    const process = ptyProcesses.get(id);
    if (process) process.resize(cols, rows);
});

ipcMain.handle('read-file', async (event: IpcMainInvokeEvent, { filePath, sessionPath, activeProjectPath, password }) => {
    if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath);
        const checksum = require('crypto').createHash('sha256').update(content).digest('hex');

        let isReadOnly = false;
        if (sessionPath && activeProjectPath && password) {
            try {
                const relativePath = path.relative(sessionPath, filePath);
                const dirName = path.dirname(relativePath);
                const fileName = path.basename(relativePath);
                const ext = path.extname(fileName).slice(1);
                const baseName = path.basename(fileName, ext ? '.' + ext : '');
                const obfName = obfuscateFilename(baseName, password);
                const revExt = reverseString(ext);
                const targetVaultName = ext ? `${obfName}.${revExt}.svault` : `${obfName}.svault`;
                const sourceVaultPath = path.join(activeProjectPath, dirName, targetVaultName);

                if (fs.existsSync(sourceVaultPath)) {
                    const currentIdKey = await getCurrentUserKey();
                    const existingEnc = fs.readFileSync(sourceVaultPath);
                    const { authorizedKeys } = decrypt(existingEnc, password);
                    const normalizeKey = (k: string) => k.split(' ').slice(0, 2).join(' ');
                    const normalizedCurrent = normalizeKey(currentIdKey);

                    if (authorizedKeys && authorizedKeys.length > 0) {
                        isReadOnly = !authorizedKeys.some(k => normalizeKey(k) === normalizedCurrent);
                    }
                }
            } catch (e) {
                console.error('Failed to check read-only status:', e);
            }
        }

        return { content, checksum, isReadOnly };
    }
    return null;
});

ipcMain.handle('write-file', async (event: IpcMainInvokeEvent, { filePath, content, sessionPath, activeProjectPath, password }) => {
    try {
        // 1. Mirror back to source vault folder if in Project Mode
        if (sessionPath && activeProjectPath && password) {
            const relativePath = path.relative(sessionPath, filePath);
            const dirName = path.dirname(relativePath);
            const fileName = path.basename(relativePath);

            const ext = path.extname(fileName).slice(1);
            const baseName = path.basename(fileName, ext ? '.' + ext : '');

            const obfName = obfuscateFilename(baseName, password);
            const revExt = reverseString(ext);
            const targetVaultName = ext ? `${obfName}.${revExt}.svault` : `${obfName}.svault`;

            const sourceVaultPath = path.join(activeProjectPath, dirName, targetVaultName);

            if (fs.existsSync(sourceVaultPath)) {
                // Check permissions
                const currentIdKey = await getCurrentUserKey();
                const existingEnc = fs.readFileSync(sourceVaultPath);
                const { authorizedKeys } = decrypt(existingEnc, password);

                if (authorizedKeys && authorizedKeys.length > 0) {
                    const normalizeKey = (k: string) => k.split(' ').slice(0, 2).join(' ');
                    const normalizedCurrent = normalizeKey(currentIdKey);

                    if (currentIdKey && !authorizedKeys.some(k => normalizeKey(k) === normalizedCurrent)) {
                        console.error('Akses Ditolak: User not authorized to sync back');
                        return { success: false, error: 'Akses Ditolak: Identity Key Anda tidak terdaftar sebagai pemilik sah file ini.' };
                    }
                }

                // Re-encrypt and write back
                const updatedEnc = encrypt(Buffer.from(content), password, authorizedKeys);
                fs.writeFileSync(sourceVaultPath, updatedEnc);
                console.log('Project file synced back to vault:', sourceVaultPath);
            }
        }

        // 2. Write the current temp file (decrypted)
        fs.writeFileSync(filePath, Buffer.from(content));

        return { success: true };
    } catch (e: any) {
        console.error('Write/Sync file failed:', e);
        return { success: false, error: e.message };
    }
});

ipcMain.handle('select-file', async () => {
    const result = await dialog.showOpenDialog({
        properties: ['openFile'],
    });
    if (result.canceled) return null;

    const filePath = result.filePaths[0];
    const content = fs.readFileSync(filePath);
    return { path: filePath, content };
});

ipcMain.handle('select-folder', async () => {
    const result = await dialog.showOpenDialog({
        properties: ['openDirectory'],
    });
    if (result.canceled) return null;
    return result.filePaths[0];
});

ipcMain.handle('encrypt-folder-individual', async (event: IpcMainInvokeEvent, { folderPath, password, makeProject, whitelistedKeys = [] }) => {
    const currentIdKey = await getCurrentUserKey();
    const authorizedKeys = currentIdKey ? [currentIdKey, ...whitelistedKeys] : whitelistedKeys;

    const targetDir = makeProject ? folderPath + '.sfoldvault' : folderPath + '_vault';
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });

    let filesToProcess: { source: string, targetDir: string }[] = [];
    const collectFiles = (source: string, target: string) => {
        const list = fs.readdirSync(source);
        list.forEach(item => {
            const fullSource = path.join(source, item);
            const stat = fs.statSync(fullSource);
            if (stat.isDirectory()) {
                const subTarget = path.join(target, item);
                if (!fs.existsSync(subTarget)) fs.mkdirSync(subTarget, { recursive: true });
                collectFiles(fullSource, subTarget);
            } else {
                filesToProcess.push({ source: fullSource, targetDir: target });
            }
        });
    };

    collectFiles(folderPath, targetDir);
    const total = filesToProcess.length;
    let successCount = 0;

    for (let i = 0; i < filesToProcess.length; i++) {
        const { source, targetDir: subTarget } = filesToProcess[i];
        try {
            event.sender.send('encryption-progress', {
                currentFile: path.basename(source),
                current: i + 1,
                total: total
            });

            const content = fs.readFileSync(source);
            const encrypted = encrypt(content, password, authorizedKeys);

            const ext = path.extname(source).slice(1);
            const name = path.basename(source, ext ? '.' + ext : '');
            const obfuscatedName = obfuscateFilename(name, password);
            const reversedExt = reverseString(ext);
            const targetName = ext ? `${obfuscatedName}.${reversedExt}.svault` : `${obfuscatedName}.svault`;

            fs.writeFileSync(path.join(subTarget, targetName), encrypted);
            successCount++;
        } catch (err) {
            console.error(`Failed to encrypt ${source}:`, err);
        }
    }

    return { count: successCount, path: targetDir };
});

// Since we need AdmZip, we'll import it at the top or inside if needed
import AdmZip from 'adm-zip';

ipcMain.handle('encrypt-folder-bundle', async (_, { folderPath, password, whitelistedKeys = [] }) => {
    try {
        const currentIdKey = await getCurrentUserKey();
        const authorizedKeys = currentIdKey ? [currentIdKey, ...whitelistedKeys] : whitelistedKeys;

        const zip = new AdmZip();
        zip.addLocalFolder(folderPath);
        const zipBuffer = zip.toBuffer();
        const encrypted = encrypt(zipBuffer, password, authorizedKeys);

        const savePath = folderPath + '.svault';
        fs.writeFileSync(savePath, encrypted);
        return true;
    } catch (err) {
        console.error('Bundle encryption failed:', err);
        throw err;
    }
});

ipcMain.handle('save-vault', async (_, { content, password, originalPath, whitelistedKeys = [] }) => {
    // 1. Get current Identity Key
    const currentIdKey = await getCurrentUserKey();

    let authorizedKeys: string[] = whitelistedKeys;
    let savePath = originalPath;

    // 2. If existing file, check permissions
    if (savePath && fs.existsSync(savePath)) {
        try {
            const existingEncrypted = fs.readFileSync(savePath);
            const { authorizedKeys: existingKeys } = decrypt(existingEncrypted, password);
            authorizedKeys = existingKeys;

            if (authorizedKeys && authorizedKeys.length > 0) {
                const normalizeKey = (k: string) => k.split(' ').slice(0, 2).join(' ');
                const normalizedCurrent = normalizeKey(currentIdKey);

                if (currentIdKey && !authorizedKeys.some(k => normalizeKey(k) === normalizedCurrent)) {
                    throw new Error('Akses Ditolak: Anda tidak memiliki izin (Identity Key) untuk mengubah file ini.');
                }
            }
        } catch (e: any) {
            if (e.message.includes('Akses Ditolak')) throw e;
        }
    }

    // 3. Ensure current user is always an authorized owner
    if (currentIdKey) {
        const normalizeKey = (k: string) => k.split(' ').slice(0, 2).join(' ');
        const normalizedCurrent = normalizeKey(currentIdKey);

        const alreadyAuth = authorizedKeys.some(k => normalizeKey(k) === normalizedCurrent);
        if (!alreadyAuth) {
            authorizedKeys = [currentIdKey, ...authorizedKeys];
        }
    }

    // 4. Encrypt with updated content (and preserving/setting authorizedKeys)
    const encrypted = encrypt(Buffer.from(content), password, authorizedKeys);

    // Use dialog only if no path provided
    if (!savePath) {
        const result = await dialog.showSaveDialog({
            defaultPath: 'new_vault.svault',
            filters: [{ name: 'Secure Vault', extensions: ['svault'] }]
        });
        if (result.canceled) return false;
        savePath = result.filePath;
    }

    fs.writeFileSync(savePath, encrypted);
    return savePath;
});

ipcMain.handle('select-vault-file', async () => {
    const result = await dialog.showOpenDialog({
        filters: [
            { name: 'Secure Vault', extensions: ['svault'] },
            { name: 'Secure Folder Vault', extensions: ['sfoldvault'] }
        ],
        properties: ['openFile', 'openDirectory']
    });
    if (result.canceled) return null;

    const filePath = result.filePaths[0];
    const isDirectory = fs.statSync(filePath).isDirectory();
    return { path: filePath, isDirectory };
});

ipcMain.handle('open-vault', async (_, { password, filePath }) => {
    let targetPath = filePath;

    if (!targetPath) {
        const result = await dialog.showOpenDialog({
            filters: [{ name: 'Secure Vault', extensions: ['svault'] }],
            properties: ['openFile']
        });
        if (result.canceled) return null;
        targetPath = result.filePaths[0];
    }

    try {
        const encrypted = fs.readFileSync(targetPath);
        const { data: decrypted, checksum, authorizedKeys } = decrypt(encrypted, password);
        const currentIdKey = await getCurrentUserKey();

        // Robust comparison: Ignore comments in SSH keys (type key comment)
        const normalizeKey = (k: string) => k.split(' ').slice(0, 2).join(' ');
        const normalizedCurrent = normalizeKey(currentIdKey);

        const isReadOnly = (authorizedKeys && authorizedKeys.length > 0)
            ? !authorizedKeys.some(k => normalizeKey(k) === normalizedCurrent)
            : false;

        return { path: targetPath, content: decrypted, checksum, authorizedKeys, isReadOnly };
    } catch (error: any) {
        console.error('Decryption failed for:', targetPath, 'Error:', error);
        throw new Error(error.message || 'Gagal membuka vault.');
    }
});

ipcMain.handle('list-project-files', async (_, { folderPath, password }) => {
    const scan = (dir: string): any[] => {
        const list = fs.readdirSync(dir);
        const nodes = list.filter(item => !['node_modules', '.git', 'dist', 'build', '.DS_Store'].includes(item)).map(item => {
            const fullPath = path.join(dir, item);
            const stat = fs.statSync(fullPath);
            if (stat.isDirectory()) {
                return {
                    name: item,
                    path: fullPath,
                    isDirectory: true,
                    children: scan(fullPath)
                };
            } else {
                if (item.endsWith('.svault')) {
                    const parts = item.split('.');
                    if (parts.length >= 3) {
                        const obfuscatedName = parts[0];
                        const reversedExt = parts[1];
                        const realName = deobfuscateFilename(obfuscatedName, password);
                        const realExt = reverseString(reversedExt);
                        return { name: realExt ? `${realName}.${realExt}` : realName, path: fullPath, isDirectory: false };
                    } else if (parts.length === 2) {
                        const realName = deobfuscateFilename(parts[0], password);
                        return { name: realName, path: fullPath, isDirectory: false };
                    }
                }
                return { name: item, path: fullPath, isDirectory: false };
            }
        });
        return nodes.sort((a, b) => {
            if (a.isDirectory && !b.isDirectory) return -1;
            if (!a.isDirectory && b.isDirectory) return 1;
            return a.name.localeCompare(b.name);
        });
    };
    return scan(folderPath);
});

ipcMain.handle('decrypt-vault', async (_, { filePath, password }) => {
    try {
        const encrypted = fs.readFileSync(filePath);
        const { data: decrypted } = decrypt(encrypted, password);

        const fileName = path.basename(filePath);
        let targetName = fileName.replace('.svault', '');

        const parts = targetName.split('.');
        if (parts.length >= 2) {
            const obfuscatedName = parts[0];
            const reversedExt = parts[1];
            try {
                const realName = deobfuscateFilename(obfuscatedName, password);
                const realExt = reverseString(reversedExt);
                targetName = realExt ? `${realName}.${realExt}` : realName;
            } catch (e) { }
        }

        // Auto-detect ZIP content (Magic Bytes: PK\x03\x04)
        if (decrypted.length > 4 && decrypted[0] === 0x50 && decrypted[1] === 0x4B && decrypted[2] === 0x03 && decrypted[3] === 0x04) {
            if (!targetName.toLowerCase().endsWith('.zip')) {
                targetName += '.zip';
            }
        }

        const result = await dialog.showSaveDialog({
            defaultPath: path.join(path.dirname(filePath), targetName),
            title: 'Simpan File Terdekripsi'
        });

        if (result.canceled || !result.filePath) return false;
        fs.writeFileSync(result.filePath, decrypted);
        return true;
    } catch (error: any) {
        console.error('Decryption for save failed:', error);
        throw new Error(error.message || 'Gagal mendekripsi file.');
    }
});

ipcMain.handle('decrypt-folder-individual', async (event: IpcMainInvokeEvent, { folderPath, password }) => {
    const targetDir = folderPath.replace('.sfoldvault', '') + '_decrypted';
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });

    let filesToProcess: { source: string, targetDir: string }[] = [];
    const collectFiles = (source: string, target: string) => {
        const list = fs.readdirSync(source);
        list.forEach(item => {
            const fullSource = path.join(source, item);
            const stat = fs.statSync(fullSource);
            if (stat.isDirectory()) {
                const subTarget = path.join(target, item);
                if (!fs.existsSync(subTarget)) fs.mkdirSync(subTarget, { recursive: true });
                collectFiles(fullSource, subTarget);
            } else {
                if (item.endsWith('.svault')) {
                    filesToProcess.push({ source: fullSource, targetDir: target });
                }
            }
        });
    };

    collectFiles(folderPath, targetDir);
    const total = filesToProcess.length;
    let successCount = 0;

    for (let i = 0; i < filesToProcess.length; i++) {
        const { source, targetDir: subTarget } = filesToProcess[i];
        const fileName = path.basename(source);
        let targetName = fileName.replace('.svault', '');

        const parts = targetName.split('.');
        if (parts.length >= 2) {
            const obfuscatedName = parts[0];
            const reversedExt = parts[1];
            try {
                const realName = deobfuscateFilename(obfuscatedName, password);
                const realExt = reverseString(reversedExt);
                targetName = realExt ? `${realName}.${realExt}` : realName;
            } catch (e) { }
        }

        try {
            event.sender.send('encryption-progress', {
                currentFile: targetName,
                current: i + 1,
                total: total
            });

            const content = fs.readFileSync(source);
            const { data: decrypted } = decrypt(content, password);
            fs.writeFileSync(path.join(subTarget, targetName), decrypted);
            successCount++;
        } catch (err) {
            console.error(`Failed to decrypt ${source}:`, err);
        }
    }

    return { count: successCount, path: targetDir };
});

ipcMain.handle('open-external', async (event, filePath) => {
    if (fs.existsSync(filePath)) {
        await shell.openPath(filePath);
        return true;
    }
    return false;
});

ipcMain.handle('create-temp-file', async (event, { content, extension }) => {
    try {
        const tempDir = os.tmpdir();
        // Obfuscate: Use random hex string instead of timestamp
        const randomName = require('crypto').randomBytes(12).toString('hex');
        const fileName = `${randomName}.${extension}`;
        const filePath = path.join(tempDir, fileName);
        fs.writeFileSync(filePath, Buffer.from(content));
        trackedTempPaths.add(filePath);
        return filePath;
    } catch (e) {
        console.error('Create temp file failed:', e);
        return null;
    }
});

ipcMain.handle('get-identity-key', async () => {
    const currentIdKey = await getCurrentUserKey();
    if (currentIdKey) {
        // We need to find WHICH path it was, though getCurrentUserKey doesn't return path. 
        // Re-run the check to find path if needed, or just return key.
        const sshDir = path.join(os.homedir(), '.ssh');
        const paths = [path.join(sshDir, 'vault_app_key.pub'), path.join(sshDir, 'id_ed25519.pub'), path.join(sshDir, 'id_rsa.pub')];
        for (const p of paths) { if (fs.existsSync(p)) return { path: p, key: currentIdKey }; }
    }
    return null;
});

ipcMain.handle('generate-identity-key', async () => {
    const sshDir = path.join(os.homedir(), '.ssh');
    if (!fs.existsSync(sshDir)) fs.mkdirSync(sshDir);

    const keyPath = path.join(sshDir, 'vault_app_key');

    return new Promise((resolve, reject) => {
        require('child_process').exec(
            `ssh-keygen -t ed25519 -C "vault-app-identity" -f "${keyPath}" -N ""`,
            (error: any) => {
                if (error) {
                    console.error('Keygen failed:', error);
                    resolve(false);
                } else {
                    resolve(true);
                }
            }
        );
    });
});

// Bookmarks Management
const getBookmarksPath = () => path.join(app.getPath('userData'), 'bookmarks.json');

ipcMain.handle('get-bookmarks', async () => {
    try {
        const p = getBookmarksPath();
        if (fs.existsSync(p)) {
            return JSON.parse(fs.readFileSync(p, 'utf-8'));
        }
        return [];
    } catch (e) {
        console.error('Failed to get bookmarks:', e);
        return [];
    }
});

ipcMain.handle('add-bookmark', async (_, { label, key }) => {
    try {
        const p = getBookmarksPath();
        let bookmarks: any[] = [];
        if (fs.existsSync(p)) {
            bookmarks = JSON.parse(fs.readFileSync(p, 'utf-8'));
        }

        // Simple validation
        if (!label || !key) return false;

        // Add new bookmark
        bookmarks.push({ id: Date.now().toString(), label, key, createdAt: new Date().toISOString() });

        fs.writeFileSync(p, JSON.stringify(bookmarks, null, 2));
        return true;
    } catch (e) {
        console.error('Failed to add bookmark:', e);
        return false;
    }
});

ipcMain.handle('delete-bookmark', async (_, { id }) => {
    try {
        const p = getBookmarksPath();
        if (fs.existsSync(p)) {
            let bookmarks = JSON.parse(fs.readFileSync(p, 'utf-8'));
            bookmarks = bookmarks.filter((b: any) => b.id !== id);
            fs.writeFileSync(p, JSON.stringify(bookmarks, null, 2));
            return true;
        }
        return false;
    } catch (e) {
        console.error('Failed to delete bookmark:', e);
        return false;
    }
});

ipcMain.on('open-settings-window', () => {
    createSettingsWindow();
});
