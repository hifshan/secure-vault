import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
    selectFile: () => ipcRenderer.invoke('select-file'),
    selectFolder: () => ipcRenderer.invoke('select-folder'),
    selectVaultFile: () => ipcRenderer.invoke('select-vault-file'),
    encryptFolderIndividual: (data: any) => ipcRenderer.invoke('encrypt-folder-individual', data),
    encryptFolderBundle: (data: any) => ipcRenderer.invoke('encrypt-folder-bundle', data),
    saveVault: (data: any) => ipcRenderer.invoke('save-vault', data),
    openExternal: (filePath: string) => ipcRenderer.invoke('open-external', filePath),
    createTempFile: (data: any) => ipcRenderer.invoke('create-temp-file', data),
    openVault: (data: any) => ipcRenderer.invoke('open-vault', data),
    onEncryptionProgress: (callback: any) => ipcRenderer.on('encryption-progress', (_, data) => callback(data)),
    listProjectFiles: (data: any) => ipcRenderer.invoke('list-project-files', data),
    decryptVault: (data: any) => ipcRenderer.invoke('decrypt-vault', data),
    decryptFolderIndividual: (data: any) => ipcRenderer.invoke('decrypt-folder-individual', data),

    // Session / Temporary Mount
    mountProject: (data: any) => ipcRenderer.invoke('mount-project', data),
    unmountProject: (tempPath: string) => ipcRenderer.invoke('unmount-project', tempPath),
    scanDirectory: (folderPath: string) => ipcRenderer.invoke('scan-directory', folderPath),
    readFile: (data: any) => ipcRenderer.invoke('read-file', data),
    writeFile: (data: any) => ipcRenderer.invoke('write-file', data),

    // Identity
    getIdentityKey: () => ipcRenderer.invoke('get-identity-key'),
    generateIdentityKey: () => ipcRenderer.invoke('generate-identity-key'),
    getBookmarks: () => ipcRenderer.invoke('get-bookmarks'),
    addBookmark: (data: any) => ipcRenderer.invoke('add-bookmark', data),
    deleteBookmark: (data: any) => ipcRenderer.invoke('delete-bookmark', data),
    openSettingsWindow: () => ipcRenderer.send('open-settings-window'),
    onOpenSettings: (callback: any) => ipcRenderer.on('open-settings', () => callback()),

    // Terminal
    createTerminal: (id: string, cwd?: string) => ipcRenderer.invoke('terminal.create', { id, cwd }),
    resizeTerminal: (id: string, cols: number, rows: number) => ipcRenderer.send('terminal.resize', { id, cols, rows }),
    writeTerminal: (id: string, data: string) => ipcRenderer.send('terminal.write', { id, data }),
    onTerminalData: (id: string, callback: (data: string) => void) => {
        const listener = (_: any, data: string) => callback(data);
        ipcRenderer.on(`terminal.incoming.${id}`, listener);
        // Return a cleaner if needed, but for now simple
    }
});
