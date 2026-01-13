import React, { useState, useEffect } from 'react';
import {
    Lock, FilePlus, FolderPlus, FolderOpen, Shield, Save,
    ArrowLeft, Loader2, AlertCircle, HardDrive, Package,
    ChevronRight, ChevronDown, ChevronUp, File, Folder, X,
    FileDigit, FolderSearch, Unlock as UnlockIcon, Terminal as TerminalIcon, FileText, Settings, ShieldCheck
} from 'lucide-react';
import { translations, Language } from './i18n';
import { ImageViewer, CodeViewer } from './components/viewers/Viewers';
import { TerminalPane } from './components/TerminalPane';
import { SettingsModal } from './components/SettingsModal';
import { QuickOpenModal } from './components/QuickOpenModal';

declare global {
    interface Window {
        electronAPI: {
            selectFile: () => Promise<{ path: string, content: Uint8Array } | null>;
            selectFolder: () => Promise<string | null>;
            selectVaultFile: () => Promise<{ path: string, isDirectory: boolean } | null>;
            encryptFolderIndividual: (data: { folderPath: string, password: string, makeProject: boolean, whitelistedKeys?: string[] }) => Promise<{ count: number, path: string }>;
            encryptFolderBundle: (data: { folderPath: string, password: string, whitelistedKeys?: string[] }) => Promise<boolean>;
            saveVault: (data: { content: Uint8Array, password: string, originalPath?: string, whitelistedKeys?: string[] }) => Promise<string | false>;
            openExternal: (filePath: string) => Promise<boolean>;
            createTempFile: (data: { content: Uint8Array, extension: string }) => Promise<string | null>;
            getIdentityKey: () => Promise<{ path: string, key: string } | null>;
            generateIdentityKey: () => Promise<boolean>;
            getBookmarks: () => Promise<{ id: string, label: string, key: string }[]>;
            addBookmark: (data: { label: string, key: string }) => Promise<boolean>;
            deleteBookmark: (data: { id: string }) => Promise<boolean>;
            openSettingsWindow: () => void;
            onOpenSettings: (callback: () => void) => void;
            onEncryptionProgress: (callback: (data: { currentFile: string, current: number, total: number }) => void) => void;
            listProjectFiles: (data: { folderPath: string, password: string }) => Promise<any[]>;
            openVault: (data: { password: string, filePath: string }) => Promise<{ path: string, content: Uint8Array, checksum: string, isReadOnly: boolean } | null>;
            decryptVault: (data: { filePath: string, password: string }) => Promise<boolean>;
            decryptFolderIndividual: (data: { folderPath: string, password: string }) => Promise<{ count: number, path: string }>;

            mountProject: (data: { folderPath: string, password: string }) => Promise<string>;
            unmountProject: (tempPath: string) => Promise<boolean>;
            scanDirectory: (folderPath: string) => Promise<any[]>;
            readFile: (data: {
                filePath: string,
                sessionPath?: string | null,
                activeProjectPath?: string | null,
                password?: string
            }) => Promise<{ content: Uint8Array, checksum: string, isReadOnly: boolean } | null>;
            writeFile: (data: {
                filePath: string,
                content: Uint8Array,
                sessionPath?: string | null,
                activeProjectPath?: string | null,
                password?: string
            }) => Promise<{ success: boolean, error?: string }>;

            createTerminal: (id: string, cwd?: string) => Promise<boolean>;
            resizeTerminal: (id: string, cols: number, rows: number) => void;
            writeTerminal: (id: string, data: string) => void;
            onTerminalData: (id: string, callback: (data: string) => void) => void;
        }
    }
}

type WorkflowStep = 'idle' | 'password' | 'mode-selection' | 'processing';
type ActionType = 'open' | 'encrypt-file' | 'encrypt-folder-individual' | 'encrypt-folder-bundle' | 'decrypt-file' | 'decrypt-folder';


interface Tab {
    path: string;
    name: string;
    content: Uint8Array;
    isPreview?: boolean;
    isDirty?: boolean;
    checksum?: string;
    originChecksum?: string;
    currentChecksum?: string;
    lastEdited?: string;
    isReadOnly?: boolean;
}

interface FileState {
    path: string;
    content: Uint8Array;
    name?: string;
    checksum?: string;
    isReadOnly?: boolean;
}

interface FileNode {
    name: string;
    path: string;
    isDirectory: boolean;
    children?: FileNode[];
}

const TreeItem: React.FC<{
    node: FileNode,
    depth: number,
    onFileClick: (node: FileNode) => void,
    activePath?: string
}> = ({ node, depth, onFileClick, activePath }) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <div className="tree-item-container">
            <div
                className={`tree-item ${activePath === node.path ? 'active' : ''}`}
                style={{ paddingLeft: `${depth * 12 + 12}px` }}
                onClick={() => {
                    if (node.isDirectory) setIsOpen(!isOpen);
                    else onFileClick(node);
                }}
            >
                <span className="icon">
                    {node.isDirectory ? (
                        isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />
                    ) : (
                        <File size={14} className="file-icon" />
                    )}
                </span>
                {node.isDirectory && <Folder size={14} className="folder-icon" />}
                <span className="name">{node.name}</span>
            </div>
            {node.isDirectory && isOpen && node.children && (
                <div className="tree-children">
                    {node.children.map(child => (
                        <TreeItem
                            key={child.path}
                            node={child}
                            depth={depth + 1}
                            onFileClick={onFileClick}
                            activePath={activePath}
                        />
                    ))}
                </div>
            )}
        </div>
    );
};

const App: React.FC = () => {
    const [password, setPassword] = useState('');
    const [isLocked, setIsLocked] = useState(true);
    const [showTerminal, setShowTerminal] = useState(false);
    const [language, setLanguage] = useState<Language>(() => (localStorage.getItem('app_language') as Language) || 'en');
    const t = translations[language];

    const handleSetLanguage = (lang: Language) => {
        setLanguage(lang);
        localStorage.setItem('app_language', lang);
    };

    // Tabs State
    const [tabs, setTabs] = useState<Tab[]>([]);
    const [activeTabPath, setActiveTabPath] = useState<string | null>(null);

    // Legacy support for "Encrypt New" flow which uses currentFile logic momentarily
    const [currentFile, setCurrentFile] = useState<FileState | null>(null);

    const [pendingFile, setPendingFile] = useState<{ path: string, isDirectory?: boolean } | null>(null);
    const [pendingFolder, setPendingFolder] = useState<string | null>(null);
    const [workflowStep, setWorkflowStep] = useState<WorkflowStep>('idle');
    const [actionType, setActionType] = useState<ActionType>('open');
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [progress, setProgress] = useState<{ currentFile: string, current: number, total: number } | null>(null);
    const [makeProject, setMakeProject] = useState(true);
    const [whitelistedKeys, setWhitelistedKeys] = useState('');
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [availableBookmarks, setAvailableBookmarks] = useState<{ id: string, label: string, key: string }[]>([]);
    const [showBookmarkSelect, setShowBookmarkSelect] = useState(false);

    const [projectStructure, setProjectStructure] = useState<FileNode[] | null>(null);
    const [activeProjectPath, setActiveProjectPath] = useState<string | null>(null);
    const [showQuickOpen, setShowQuickOpen] = useState(false);
    const [sessionPath, setSessionPath] = useState<string | null>(null);
    const [showSettings, setShowSettings] = useState(false);

    // Settings Window Check
    const isSettingsWindow = window.location.hash === '#settings';

    // Derived active tab
    const activeTab = tabs.find(t => t.path === activeTabPath);

    useEffect(() => {
        if (isSettingsWindow) return; // Don't run main app logic in settings window

        window.electronAPI.onEncryptionProgress((data) => {
            setProgress(data);
        });

        if (window.electronAPI.onOpenSettings) {
            window.electronAPI.onOpenSettings(() => setShowSettings(true));
        }
    }, [isSettingsWindow]);

    if (isSettingsWindow) {
        return (
            <div style={{ padding: 0, background: '#0f172a', height: '100vh', color: 'white', display: 'flex' }}>
                <SettingsModal onClose={() => window.close()} language={language} setLanguage={handleSetLanguage} />
                <style>{`
                    .settings-modal { width: 100vw !important; height: 100vh !important; border: none !important; border-radius: 0 !important; box-shadow: none !important; animation: none !important; }
                    .modal-overlay { background: transparent !important; position: static !important; padding: 0 !important; backdrop-filter: none !important; }
                    .modal-content { max-width: none !important; width: 100% !important; background: transparent !important; border: none !important; box-shadow: none !important; }
                    .modal-header h2 { font-size: 20px; }
                    .app-container { display: none !important; } 
                `}</style>
            </div>
        );
    }

    // Terminal Toggle Shortcut
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.code === 'Backquote') {
                e.preventDefault();
                setShowTerminal(prev => !prev);
            }
            if ((e.metaKey || e.ctrlKey) && e.key === 'p') {
                e.preventDefault();
                setShowQuickOpen(true);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    useEffect(() => {
        if (workflowStep === 'password') {
            const input = document.querySelector('input[type="password"]') as HTMLInputElement;
            input?.focus();
        }
    }, [workflowStep]);

    const handleSelectVault = async () => {
        try {
            const result = await window.electronAPI.selectVaultFile();
            if (result) {
                setPendingFile(result);
                setActionType('open');
                setWorkflowStep('password');
                setError('');
            }
        } catch (err: any) {
            setError(err.message);
        }
    };

    const handleOpenVault = async (filePathOverride?: string, displayNameOverride?: string) => {
        const targetPath = filePathOverride || pendingFile?.path;
        const isDir = filePathOverride ? false : pendingFile?.isDirectory;

        if (!password) {
            setError(t.msgEnterPassword);
            return;
        }

        setIsLoading(true);
        setError('');

        try {
            if (isDir) {
                console.log('Rendering: Starting mountProject...');
                // Mount new project session
                const tempSession = await window.electronAPI.mountProject({
                    folderPath: targetPath!,
                    password
                });
                console.log('Rendering: mountProject done. Temp:', tempSession);
                setSessionPath(tempSession);

                console.log('Rendering: Starting scanDirectory...');
                // Scan the decrypted temp directory
                const structure = await window.electronAPI.scanDirectory(tempSession);
                console.log('Rendering: scanDirectory done. Count:', structure.length);
                setProjectStructure(structure);

                setActiveProjectPath(targetPath!);
                setIsLocked(false);
                setWorkflowStep('idle');
            } else {
                const result = await window.electronAPI.openVault({
                    password,
                    filePath: targetPath!
                });
                if (result) {
                    console.log('Vault opened successfully:', result.path);
                    const newTab: Tab = {
                        path: result.path,
                        name: displayNameOverride || result.path.split('/').pop() || 'Untitled',
                        content: result.content,
                        checksum: result.checksum,
                        originChecksum: result.checksum,
                        currentChecksum: result.checksum,
                        lastEdited: new Date().toLocaleTimeString(),
                        isPreview: true, // Default to preview mode
                        isDirty: false,
                        isReadOnly: result.isReadOnly
                    };

                    setTabs(prev => {
                        // If already open, keep it
                        if (prev.find(t => t.path === newTab.path)) return prev;

                        // Identify if there is an existing PREVIEW tab to overwrite
                        const previewIndex = prev.findIndex(t => t.isPreview);
                        if (previewIndex !== -1) {
                            const newTabs = [...prev];
                            newTabs[previewIndex] = newTab;
                            return newTabs;
                        }

                        return [...prev, newTab];
                    });
                    setActiveTabPath(newTab.path);

                    setIsLocked(false);
                    setWorkflowStep('idle');
                }
            }
        } catch (err: any) {
            console.error('Open vault error:', err);
            const msg = err.message || '';
            // Improve error message for bad passwords
            if (msg.includes('bad decrypt') ||
                msg.includes('decrypt') ||
                msg.includes('corrupt') ||
                msg.includes('athenicate data') || // typo check
                msg.includes('authenticate data') ||
                msg.includes('mac check failed') ||
                msg.includes('Ciphertext too short')) {
                setError(t.msgWrongPassword);
            } else {
                setError(`${t.msgVaultOpenFailed} ${msg}`);
            }
        } finally {
            setIsLoading(false);
        }
    };

    const handleCreateVault = async () => {
        const file = await window.electronAPI.selectFile();
        if (file) {
            setPendingFile({ path: file.path, isDirectory: false });
            setActionType('encrypt-file');
            setWorkflowStep('password');
            setCurrentFile(file);
        }
    };

    const handleCreateFolderVault = async () => {
        const folder = await window.electronAPI.selectFolder();
        if (folder) {
            setPendingFolder(folder);
            setWorkflowStep('mode-selection');
        }
    };

    const handleSelectForDecrypt = async () => {
        try {
            const result = await window.electronAPI.selectVaultFile();
            if (result) {
                setPendingFile(result);
                setActionType(result.isDirectory ? 'decrypt-folder' : 'decrypt-file');
                setWorkflowStep('password');
                setError('');
            }
        } catch (err: any) {
            setError(err.message);
        }
    };

    const selectFolderMode = (mode: 'folder-individual' | 'folder-bundle') => {
        setActionType(mode === 'folder-individual' ? 'encrypt-folder-individual' : 'encrypt-folder-bundle');
        setWorkflowStep('password');
    };

    const handleProcessAction = async () => {
        switch (actionType) {
            case 'encrypt-file': handleEncryptNew(); break;
            case 'encrypt-folder-individual': handleEncryptFolderIndividual(); break;
            case 'encrypt-folder-bundle': handleEncryptFolderBundle(); break;
            case 'decrypt-file': handleDecryptFile(); break;
            case 'decrypt-folder': handleDecryptFolder(); break;
            default: handleOpenVault();
        }
    };

    const handleEncryptNew = async () => {
        if (!password) { setError(t.msgEnterPassword); return; }
        setIsLoading(true);
        try {
            // Auto-append .svault to avoid overwriting original plain file
            const targetPath = currentFile!.path.endsWith('.svault') ? currentFile!.path : currentFile!.path + '.svault';

            const keys = whitelistedKeys.split('\n').map(k => k.trim()).filter(k => k.length > 0);
            const savedPath = await window.electronAPI.saveVault({
                content: currentFile!.content, password, originalPath: targetPath, whitelistedKeys: keys
            });
            if (savedPath) {
                resetState();
                alert(`${t.msgFileSecured}\n${t.msgEncryptedSave} ${savedPath}`);
            }
        } catch (err: any) { setError(err.message); } finally { setIsLoading(false); }
    };

    const handleEncryptFolderIndividual = async () => {
        if (!password) { setError(t.msgEnterPassword); return; }
        setIsLoading(true); setWorkflowStep('processing');
        setProgress({ currentFile: 'Memulai...', current: 0, total: 100 });
        try {
            const keys = whitelistedKeys.split('\n').map(k => k.trim()).filter(k => k.length > 0);
            const result = await window.electronAPI.encryptFolderIndividual({
                folderPath: pendingFolder!, password, makeProject, whitelistedKeys: keys
            });
            resetState();
            resetState();
            alert(`${result.count} ${t.msgFolderSecured} Folder: ${result.path}`);
        } catch (err: any) { setError(err.message); setWorkflowStep('password'); } finally { setIsLoading(false); }
    };

    const handleEncryptFolderBundle = async () => {
        if (!password) { setError(t.msgEnterPassword); return; }
        setIsLoading(true); setWorkflowStep('processing');
        try {
            const keys = whitelistedKeys.split('\n').map(k => k.trim()).filter(k => k.length > 0);
            const success = await window.electronAPI.encryptFolderBundle({
                folderPath: pendingFolder!, password, whitelistedKeys: keys
            });
            if (success) { resetState(); alert(`${t.msgFileSecured}`); }
        } catch (err: any) { setError(err.message); setWorkflowStep('password'); } finally { setIsLoading(false); }
    };

    const handleDecryptFile = async () => {
        if (!password) { setError(t.msgEnterPassword); return; }
        setIsLoading(true);
        try {
            const success = await window.electronAPI.decryptVault({ filePath: pendingFile!.path, password });
            if (success) { resetState(); alert(t.msgFileDecrypted); }
        } catch (err: any) { setError(err.message); } finally { setIsLoading(false); }
    };

    const handleDecryptFolder = async () => {
        if (!password) { setError(t.msgEnterPassword); return; }
        setIsLoading(true); setWorkflowStep('processing');
        try {
            const result = await window.electronAPI.decryptFolderIndividual({ folderPath: pendingFile!.path, password });
            resetState();
            resetState();
            alert(`${result.count} ${t.msgFileDecrypted} Folder: ${result.path}`);
        } catch (err: any) { setError(err.message); setWorkflowStep('password'); } finally { setIsLoading(false); }
    };

    const resetState = () => {
        if (sessionPath) {
            window.electronAPI.unmountProject(sessionPath);
        }
        setIsLocked(true); setWorkflowStep('idle'); setPendingFile(null); setPendingFolder(null);
        setCurrentFile(null); setPassword(''); setProgress(null); setProjectStructure(null); setActiveProjectPath(null);
        setTabs([]); setActiveTabPath(null); setSessionPath(null);
    };

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 's') {
                e.preventDefault();
                handleSave();
            }
            if ((e.metaKey || e.ctrlKey) && e.key === 'p') {
                e.preventDefault();
                setShowQuickOpen(true);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [activeTab, currentFile, password, tabs, sessionPath, activeProjectPath, showQuickOpen]); // Explicit dependencies for save logic since handleSave isn't memoized properly yet


    const handleSave = async () => {
        const target = activeTab || currentFile;
        // If it's a tab, we use activeTabPath to find it in the array to update isDirty
        if (target) {
            let success = false;

            if (sessionPath) {
                // Save plain file to session
                const result = await window.electronAPI.writeFile({
                    filePath: target.path,
                    content: target.content,
                    sessionPath,
                    activeProjectPath,
                    password
                });
                success = result.success;
                if (!success && result.error) {
                    setError(result.error);
                }
            } else if (password) {
                // Encrypted save
                const result = await window.electronAPI.saveVault({
                    content: target.content, password, originalPath: target.path
                });
                success = !!result;
            } else {
                setError(t.msgEnterPassword);
                return;
            }

            if (success) {
                // Update dirty state
                if (activeTab) {
                    setTabs(prev => prev.map(t => t.path === target.path ? {
                        ...t,
                        isDirty: false,
                        originChecksum: t.currentChecksum
                    } : t));
                }
            }
        }
    };

    const handleContentChange = async (newText: string) => {
        if (!activeTabPath) return;

        // Calculate current checksum for status bar
        const encoder = new TextEncoder();
        const data = encoder.encode(newText);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

        const time = new Date().toLocaleTimeString();

        setTabs(prev => prev.map(t => {
            if (t.path === activeTabPath) {
                return {
                    ...t,
                    content: data,
                    isDirty: true,
                    currentChecksum: hashHex,
                    lastEdited: time,
                    isPreview: false
                };
            }
            return t;
        }));
    };

    const handleCloseTab = (path: string, e: React.MouseEvent) => {
        e.stopPropagation();
        const newTabs = tabs.filter(t => t.path !== path);
        setTabs(newTabs);
        if (activeTabPath === path) {
            setActiveTabPath(newTabs.length > 0 ? newTabs[newTabs.length - 1].path : null);
        }
    };

    const handleTabClick = (path: string) => {
        setActiveTabPath(path);
    };

    const handleFileClick = async (file: FileNode) => {
        if (file.isDirectory) return;

        // Check if already open
        if (tabs.find(t => t.path === file.path)) {
            setActiveTabPath(file.path);
            return;
        }

        if (sessionPath) {
            // We are in session mode, directly read plain file
            try {
                const result = await window.electronAPI.readFile({
                    filePath: file.path,
                    sessionPath,
                    activeProjectPath,
                    password
                });
                if (result) {
                    // Reuse open logic (create tab)
                    const newTab: Tab = {
                        path: file.path,
                        name: file.name,
                        content: result.content,
                        checksum: result.checksum,
                        originChecksum: result.checksum,
                        currentChecksum: result.checksum,
                        lastEdited: new Date().toLocaleTimeString(),
                        isPreview: true,
                        isDirty: false,
                        isReadOnly: result.isReadOnly
                    };

                    setTabs(prev => {
                        if (prev.find(t => t.path === newTab.path)) return prev;
                        const previewIndex = prev.findIndex(t => t.isPreview);
                        if (previewIndex !== -1) {
                            const newTabs = [...prev];
                            newTabs[previewIndex] = newTab;
                            return newTabs;
                        }
                        return [...prev, newTab];
                    });
                    setActiveTabPath(newTab.path);
                }
            } catch (e) { console.error('Read file error', e); }
            return;
        }

        if (file.path.endsWith('.svault')) {
            handleOpenVault(file.path, file.name);
        } else {
            setError(t.msgNotSvault);
        }
    };

    const flattenStructure = (nodes: FileNode[], prefix = ''): any[] => {
        let flat: any[] = [];
        nodes.forEach(node => {
            const currentDisplay = prefix ? `${prefix}/${node.name}` : node.name;
            if (node.isDirectory && node.children) {
                flat = [...flat, ...flattenStructure(node.children, currentDisplay)];
            } else {
                flat.push({ ...node, displayPath: currentDisplay });
            }
        });
        return flat;
    };

    const renderContent = () => {
        const file = activeTab || currentFile;

        if (!file) {
            return (
                <div className="empty-state">
                    <Shield size={64} color="var(--border)" />
                    <p>{t.selectFilePrompt}</p>
                </div>
            );
        }

        const fileName = file.name || file.path;
        let extension = fileName.split('.').pop()?.toLowerCase() || '';

        // Handle .svault double extension (e.g. image.png.svault)
        if (extension === 'svault') {
            const parts = fileName.split('.');
            if (parts.length >= 2) {
                extension = parts[parts.length - 2].toLowerCase();
            }
        }

        if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(extension)) {
            return <ImageViewer content={file.content} />;
        }

        if (['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'pdf', 'zip', 'rar', '7z', 'psd', 'ai'].includes(extension)) {
            const handleExternal = async () => {
                if (sessionPath) {
                    // In project mode, file.path is the decrypted temp path
                    await window.electronAPI.openExternal(file.path);
                } else {
                    // Single file mode: write memory content to temp file first
                    const tempPath = await window.electronAPI.createTempFile({
                        content: file.content,
                        extension
                    });

                    if (tempPath) {
                        await window.electronAPI.openExternal(tempPath);
                    } else {
                        alert(t.msgTempFileFail);
                    }
                }
            };

            return (
                <div className="empty-state">
                    <FileText size={64} color="var(--accent)" style={{ marginBottom: 16 }} />
                    <h3>{t.externalFile}: {extension.toUpperCase()}</h3>
                    <p style={{ maxWidth: 400, color: 'var(--text-muted)' }}>
                        {t.externalFileDesc}
                    </p>
                    <div className="checksum-verified">
                        <ShieldCheck size={14} />
                        <span>{t.integrityVerified}</span>
                    </div>
                    <div className="checksum-display">{file.checksum || 'Authenticating...'}</div>

                    <button className="btn-primary" onClick={handleExternal} style={{ marginTop: 16 }}>
                        <UnlockIcon size={18} />
                        <span>{t.openDefault}</span>
                    </button>
                    {!sessionPath && (
                        <div style={{ marginTop: 12, fontSize: 12, color: 'var(--accent)' }}>
                            <b>{t.singleFileWarn}</b>
                        </div>
                    )}
                    {sessionPath && (
                        <div style={{ marginTop: 12, fontSize: 12, color: '#64748b' }}>
                            {t.projectModeInfo}
                        </div>
                    )}
                </div>
            );
        }

        // Need to cast file to include potential isDirty/isPreview properties not in legacy currentFile
        const codeValue = file.content;
        return (
            <CodeViewer
                content={codeValue}
                filename={fileName}
                onChange={handleContentChange}
                originChecksum={activeTab?.originChecksum}
                currentChecksum={activeTab?.currentChecksum}
                lastEdited={activeTab?.lastEdited}
                readOnly={activeTab?.isReadOnly}
            />
        );
    };


    if (isLocked) {
        return (
            <div className="login-screen">
                <div className={`login-card ${workflowStep === 'idle' ? '' : workflowStep}`}>
                    {workflowStep === 'idle' ? (
                        <div className="step-content fade-in">
                            <div className="icon-wrapper"><Shield size={80} className="glow-icon" /></div>
                            <h1>{t.appName}</h1>
                            <p className="subtitle">{t.welcomeSubtitle}</p>
                            <div className="main-actions">
                                <button className="btn-huge btn-primary-gradient" onClick={handleSelectVault}>
                                    <FolderOpen size={32} />
                                    <div className="btn-text">
                                        <span className="title">{t.openVault}</span>
                                        <span className="desc">{t.descDecrypt}</span>
                                    </div>
                                </button>

                                <div className="action-grid-3">
                                    <button className="btn-box" onClick={handleCreateVault}>
                                        <FilePlus size={24} className="icon-blue" />
                                        <div className="btn-text">
                                            <span className="title">{t.actionEncryptFile}</span>
                                            <span className="desc">{t.descEncryptFile}</span>
                                        </div>
                                    </button>
                                    <button className="btn-box" onClick={handleCreateFolderVault}>
                                        <FolderPlus size={24} className="icon-blue" />
                                        <div className="btn-text">
                                            <span className="title">{t.actionEncryptFolder}</span>
                                            <span className="desc">{t.descEncryptFolder}</span>
                                        </div>
                                    </button>
                                    <button className="btn-box" onClick={handleSelectForDecrypt}>
                                        <UnlockIcon size={24} className="icon-red" />
                                        <div className="btn-text">
                                            <span className="title">{t.unlock}</span>
                                            <span className="desc">{t.descDecrypt}</span>
                                        </div>
                                    </button>
                                    <button className="btn-box" onClick={() => window.electronAPI.openSettingsWindow()}>
                                        <Settings size={22} style={{ color: '#94a3b8' }} />
                                        <div className="btn-text">
                                            <span className="title">{t.settingsTitle}</span>
                                            <span className="desc">{t.identityAccess}</span>
                                        </div>
                                    </button>
                                </div>
                            </div>
                        </div>
                    ) : workflowStep === 'mode-selection' ? (
                        <div className="step-content slide-in">
                            <button className="btn-back" onClick={() => { setWorkflowStep('idle'); setPendingFolder(null); }}><ArrowLeft size={16} /> {t.back}</button>
                            <h2>{t.chooseEncryptionMode}</h2>
                            <p className="subtitle">{t.folderLabel}: {pendingFolder?.split('/').pop()}</p>
                            <div className="main-actions">
                                <button className="btn-huge btn-secondary" onClick={() => selectFolderMode('folder-individual')}>
                                    <HardDrive size={24} /><div className="btn-text"><span className="title">{t.modeIndividual}</span><span className="desc">{t.modeIndividualDesc}</span></div>
                                </button>
                                <button className="btn-huge btn-secondary" onClick={() => selectFolderMode('folder-bundle')}>
                                    <Package size={24} /><div className="btn-text"><span className="title">{t.modeBundle}</span><span className="desc">{t.modeBundleDesc}</span></div>
                                </button>
                            </div>
                        </div>
                    ) : workflowStep === 'processing' ? (
                        <div className="step-content fade-in">
                            <h2>{t.processing}</h2>
                            <div className="progress-container">
                                <div className="progress-header">
                                    <span className="current-file">📄 {progress?.currentFile || t.preparing}</span>
                                    <span className="percentage">{progress ? Math.round((progress.current / progress.total) * 100) : 0}%</span>
                                </div>
                                <div className="progress-bar-bg"><div className="progress-bar-fill" style={{ width: `${progress ? (progress.current / progress.total) * 100 : 0}%` }}></div></div>
                                <div className="progress-footer">{progress ? `${progress.current} dari ${progress.total} file` : ''}</div>
                            </div>
                            <div className="spinner-wrapper"><Loader2 className="spin" size={40} color="var(--accent)" /></div>
                        </div>
                    ) : (
                        <div className="step-content slide-in">
                            <button className="btn-back" onClick={() => { setWorkflowStep(pendingFolder ? 'mode-selection' : 'idle'); setError(''); }}><ArrowLeft size={16} /> {t.back}</button>
                            <div className="file-preview">
                                <div className="file-icon"><Lock size={32} /></div>
                                <div className="file-meta">
                                    <span className="filename">{pendingFolder?.split('/').pop() || pendingFile?.path.split('/').pop()}</span>
                                    <span className="file-status">{t.waitingPassword}</span>
                                </div>
                            </div>
                            <div className={`input-group ${error ? 'has-error' : ''}`}>
                                <UnlockIcon size={18} />
                                <input type="password" placeholder={t.passwordPlaceholder} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleProcessAction()} disabled={isLoading} />
                            </div>
                            {actionType.startsWith('encrypt-') && (
                                <div className="advanced-options">
                                    <button className="btn-text-only" onClick={() => setShowAdvanced(!showAdvanced)}>
                                        {showAdvanced ? (
                                            <><ChevronUp size={14} /> {t.hideOptions}</>
                                        ) : (
                                            <><ChevronDown size={14} /> {t.showOptions}</>
                                        )}
                                    </button>

                                    {showAdvanced && (
                                        <div className="advanced-panel fade-in">
                                            {actionType === 'encrypt-folder-individual' && (
                                                <div className="options-group" style={{ marginBottom: '16px' }}>
                                                    <label className="checkbox-label">
                                                        <input type="checkbox" checked={makeProject} onChange={(e) => setMakeProject(e.target.checked)} />
                                                        <span style={{ fontSize: '13px' }}>{t.makeProject}</span>
                                                    </label>
                                                </div>
                                            )}

                                            <div className="whitelist-section">
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                                    <label className="input-label" style={{ marginBottom: 0 }}>{t.identityWhitelist}</label>
                                                    <button className="btn-text-only" style={{ fontSize: '11px', gap: '4px', margin: 0 }} onClick={async () => {
                                                        const bookmarks = await window.electronAPI.getBookmarks();
                                                        setAvailableBookmarks(bookmarks);
                                                        setShowBookmarkSelect(!showBookmarkSelect);
                                                    }}>
                                                        <FolderSearch size={12} /> {t.selectBookmark}
                                                    </button>
                                                </div>

                                                {showBookmarkSelect && availableBookmarks.length > 0 && (
                                                    <div className="bookmark-selector fade-in">
                                                        {availableBookmarks.map(b => (
                                                            <div key={b.id} className="bookmark-item" onClick={() => {
                                                                const current = whitelistedKeys ? whitelistedKeys + '\n' : '';
                                                                setWhitelistedKeys(current + b.key + ' ' + b.label); // Append key + label as comment
                                                                setShowBookmarkSelect(false);
                                                            }}>
                                                                <span className="b-label">{b.label}</span>
                                                                <span className="b-key">{b.key.substring(0, 20)}...</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}

                                                <p className="input-hint">{t.whitelistHint}</p>
                                                <textarea
                                                    className="whitelist-input"
                                                    placeholder="Contoh: ssh-ed25519 AAAAC3... user@machine"
                                                    value={whitelistedKeys}
                                                    onChange={(e) => setWhitelistedKeys(e.target.value)}
                                                    rows={4}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                            {error && <div className="error-box"><AlertCircle size={14} /><span>{error}</span></div>}
                            <button className="btn-primary btn-block" onClick={handleProcessAction} disabled={isLoading}>
                                {isLoading ? <><Loader2 size={18} className="spin" /> {t.processing}</> : t.processNow}
                            </button>
                        </div>
                    )}
                </div>
                <style>{`
                    :root { --bg-deep: #020617; --bg-card: #0f172a; --accent: #3b82f6; --accent-hover: #2563eb; --text-main: #f8fafc; --text-muted: #94a3b8; --border: #1e293b; --error: #ef4444; }
                    .login-screen { 
                        height: 100vh; display: flex; align-items: center; justify-content: center; 
                        background: radial-gradient(circle at center, #0f172a 0%, #020617 100%); 
                        color: var(--text-main); font-family: 'Inter', system-ui, sans-serif; 
                    }
                    .login-card { 
                        background: rgba(15, 23, 42, 0.7); 
                        backdrop-filter: blur(20px);
                        padding: 48px; border-radius: 28px; width: 540px; 
                        border: 1px solid rgba(255, 255, 255, 0.1); 
                        box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
                        position: relative; 
                    }
                    h1 { font-size: 36px; text-align: center; margin-bottom: 8px; font-weight: 800; letter-spacing: -0.5px; }
                    .subtitle { color: var(--text-muted); text-align: center; margin-bottom: 40px; font-size: 14px; opacity: 0.8; }
                    .main-actions { display: flex; flex-direction: column; gap: 16px; width: 100%; }
                    
                    .btn-huge {
                        display: flex;
                        align-items: center;
                        gap: 20px;
                        padding: 24px;
                        border-radius: 16px;
                        text-align: left;
                        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                        border: 1px solid rgba(59, 130, 246, 0.4);
                        background: linear-gradient(135deg, rgba(59, 130, 246, 0.2) 0%, rgba(59, 130, 246, 0.05) 100%);
                        color: var(--text-main);
                        cursor: pointer;
                        width: 100%;
                        position: relative;
                        overflow: hidden;
                    }

                    .btn-huge:hover { 
                        transform: translateY(-3px); 
                        border-color: var(--accent); 
                        background: linear-gradient(135deg, rgba(59, 130, 246, 0.3) 0%, rgba(59, 130, 246, 0.1) 100%);
                        box-shadow: 0 15px 35px -10px rgba(59, 130, 246, 0.5);
                    }
                    
                    .btn-huge .title { display: block; font-weight: 700; font-size: 18px; margin-bottom: 4px; }
                    .btn-huge .desc { font-size: 13px; color: var(--text-muted); opacity: 0.9; }
                    
                    .btn-primary-gradient { 
                        background: linear-gradient(135deg, var(--accent) 0%, #1d4ed8 100%) !important; 
                        border: none !important;
                    }
                    .btn-primary-gradient:hover {
                        box-shadow: 0 15px 35px -10px rgba(59, 130, 246, 0.6) !important;
                    }

                    .action-grid-3 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 8px; }
                    
                    .btn-box {
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        gap: 12px;
                        padding: 24px 12px;
                        border-radius: 16px;
                        background: rgba(255, 255, 255, 0.04);
                        border: 1px solid rgba(255, 255, 255, 0.08);
                        color: var(--text-muted);
                        cursor: pointer;
                        transition: all 0.25s ease;
                        text-align: center;
                    }

                    .btn-box .btn-text { display: flex; flex-direction: column; gap: 2px; }
                    .btn-box .title { color: var(--text-main); font-size: 14px; font-weight: 700; }
                    .btn-box .desc { font-size: 11px; color: var(--text-muted); font-weight: 400; opacity: 0.8; }

                    .btn-box:hover {
                        background: rgba(255, 255, 255, 0.06);
                        border-color: var(--accent);
                        color: var(--text-main);
                        transform: translateY(-4px);
                        box-shadow: 0 12px 25px -8px rgba(0, 0, 0, 0.4);
                    }

                    .icon-blue { color: var(--accent); }
                    .icon-red { color: #ef4444; }
                    .btn-box:hover .icon-red { filter: drop-shadow(0 0 8px rgba(239, 68, 68, 0.4)); }
                    .input-group { display: flex; align-items: center; background: rgba(0,0,0,0.2); padding: 12px; border-radius: 8px; border: 1px solid var(--border); margin: 20px 0; }
                    .input-group input { background: transparent; border: none; color: white; flex: 1; margin-left: 10px; outline: none; }
                    .error-box { color: var(--error); font-size: 12px; margin-bottom: 12px; display: flex; align-items: center; gap: 6px; }
                    .btn-block { width: 100%; padding: 14px; border-radius: 8px; font-weight: 600; cursor: pointer; border: none; }
                    .btn-primary { background: var(--accent); color: white; }
                    .btn-back { position: absolute; top: 20px; left: 20px; background: transparent; border: none; color: var(--text-muted); cursor: pointer; font-size: 12px; display: flex; align-items: center; gap: 4px; }
                    .progress-bar-bg { height: 6px; background: rgba(255,255,255,0.1); border-radius: 3px; margin: 10px 0; }
                    .progress-bar-fill { height: 100%; background: var(--accent); border-radius: 3px; }
                    .spin { animation: spin 1s linear infinite; }
                    @keyframes spin { from {transform: rotate(0deg);} to {transform: rotate(360deg);} }
                    
                    /* Added for Password Screen */
                    .file-preview { background: rgba(255, 255, 255, 0.02); border: 1px solid var(--border); border-radius: 12px; padding: 16px; display: flex; align-items: center; gap: 16px; margin-bottom: 24px; margin-top: 10px; }
                    .file-meta { display: flex; flex-direction: column; gap: 4px; overflow: hidden; }
                    .filename { font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                    .file-status { font-size: 12px; color: var(--text-muted); }
                    .icon-wrapper { display: flex; justify-content: center; margin-bottom: 24px; } 

                    .advanced-options { margin-top: 16px; text-align: left; }
                    .btn-text-only { 
                        background: transparent; border: none; color: var(--accent); 
                        font-size: 13px; font-weight: 600; cursor: pointer; padding: 4px 0; 
                        margin-bottom: 8px; display: flex; align-items: center; gap: 6px;
                        transition: all 0.2s;
                        opacity: 0.8;
                    }
                    .btn-text-only:hover { opacity: 1; color: var(--text-main); }
                    
                    .advanced-panel { 
                        background: rgba(0, 0, 0, 0.3); 
                        border-radius: 16px; 
                        padding: 20px; 
                        border: 1px solid var(--border); 
                        margin-bottom: 24px;
                        box-shadow: inset 0 2px 4px rgba(0,0,0,0.2);
                    }
                    .input-label { display: block; font-size: 13px; font-weight: 700; color: var(--text-main); margin-bottom: 6px; }
                    .input-hint { font-size: 11px; color: var(--text-muted); margin-bottom: 12px; line-height: 1.4; }
                    .whitelist-input { 
                        width: 100%; background: rgba(15, 23, 42, 0.5); border: 1px solid var(--border); 
                        border-radius: 12px; color: #cbd5e1; font-family: 'JetBrains Mono', 'Fira Code', monospace; 
                        font-size: 11px; padding: 12px; outline: none; resize: vertical; box-sizing: border-box;
                        transition: all 0.2s;
                        min-height: 80px;
                    }
                    .whitelist-input:focus { border-color: var(--accent); background: rgba(15, 23, 42, 0.8); color: white; box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.1); }
                    
                    .checkbox-label { display: flex; align-items: center; gap: 8px; cursor: pointer; color: var(--text-muted); font-size: 13px; }
                    .checkbox-label input { accent-color: var(--accent); width: 16px; height: 16px; }
                `}</style>
            </div>
        );
    }

    return (
        <div className="app-container">
            <header>
                <div className="file-info"><Shield size={18} color="var(--accent)" /><span>{activeProjectPath?.split('/').pop() || activeTab?.name || 'Secure Vault'}</span></div>
                <div className="header-actions">
                    <button title="Settings (Identity)" onClick={() => setShowSettings(true)}>
                        <Settings size={18} />
                    </button>
                    <button onClick={() => setShowTerminal(!showTerminal)} title="Toggle Terminal" style={{ color: showTerminal ? '#fff' : '#94a3b8' }}><TerminalIcon size={18} /></button>
                    {(activeTab || currentFile) && <button onClick={handleSave}><Save size={18} /></button>}
                    <button onClick={resetState}><Lock size={18} /></button>
                </div>
            </header>
            <div className="main-layout">
                {projectStructure && (
                    <aside className="sidebar">
                        <div className="sidebar-header">EXPLORER</div>
                        <div className="tree-root">
                            {projectStructure.map(node => <TreeItem key={node.path} node={node} depth={0} onFileClick={handleFileClick} activePath={activeTabPath || ''} />)}
                        </div>
                    </aside>
                )}
                <main className="content-area">
                    {error && <div className="error-toast" onClick={() => setError('')}><AlertCircle size={16} /><span>{error}</span><X size={14} /></div>}

                    {tabs.length > 0 && (
                        <div className="tabs-bar">
                            {tabs.map(tab => (
                                <div
                                    key={tab.path}
                                    className={`tab-item ${activeTabPath === tab.path ? 'active' : ''} ${tab.isPreview ? 'preview' : ''} ${tab.isDirty ? 'dirty' : ''}`}
                                    onClick={() => handleTabClick(tab.path)}
                                >
                                    <span className="tab-name">{tab.name}</span>
                                    <span className="tab-close" onClick={(e) => handleCloseTab(tab.path, e)}><X size={12} /></span>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="content-viewer">
                        {renderContent()}
                    </div>
                    <TerminalPane isVisible={showTerminal} onToggle={() => setShowTerminal(false)} cwd={sessionPath} />
                </main>
            </div>
            {showSettings && <SettingsModal onClose={() => setShowSettings(false)} language={language} setLanguage={handleSetLanguage} />}
            {showQuickOpen && projectStructure && (
                <QuickOpenModal
                    items={flattenStructure(projectStructure)}
                    onSelect={(item) => {
                        handleFileClick(item);
                        setShowQuickOpen(false);
                    }}
                    onClose={() => setShowQuickOpen(false)}
                />
            )}
            <style>{`
                :root { 
                    --bg-deep: #020617; 
                    --bg-card: #0f172a; 
                    --accent: #3b82f6; 
                    --accent-hover: #2563eb; 
                    --text-main: #f8fafc; 
                    --text-muted: #94a3b8; 
                    --border: #1e293b; 
                    --error: #ef4444; 
                }
                .app-container { height: 100vh; display: flex; flex-direction: column; background: #020617; color: white; font-family: sans-serif; }
                header { height: 56px; background: #0f172a; display: flex; align-items: center; justify-content: space-between; padding: 0 20px; border-bottom: 1px solid #1e293b; }
                .file-info { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; }
                .header-actions { display: flex; gap: 8px; }
                .header-actions button { 
                    display: flex; align-items: center; justify-content: center;
                    width: 36px; height: 36px; padding: 0;
                    border-radius: 8px; border: none; background: transparent; color: #94a3b8; cursor: pointer; transition: all 0.2s; 
                }
                .header-actions button:hover { background: rgba(255, 255, 255, 0.1); color: white; }
                
                .main-layout { display: flex; flex: 1; overflow: hidden; }
                .sidebar { width: 250px; background: #0f172a; border-right: 1px solid #1e293b; display: flex; flex-direction: column; overflow: hidden; }
                .sidebar-header { padding: 12px; font-size: 11px; color: #64748b; font-weight: 700; flex-shrink: 0; }
                .tree-root { flex: 1; overflow-y: auto; }
                .tree-item { display: flex; align-items: center; gap: 6px; padding: 6px 12px; cursor: pointer; font-size: 13px; color: #94a3b8; }
                .tree-item:hover { background: rgba(255,255,255,0.03); color: white; }
                .tree-item.active { background: rgba(59, 130, 246, 0.1); color: #3b82f6; }
                
                .content-area { flex: 1; position: relative; display: flex; flex-direction: column !important; justify-content: flex-start; overflow: hidden; }
                .tabs-bar { display: flex; background: #020617; border-bottom: 1px solid #1e293b; overflow-x: auto; flex-shrink: 0; min-height: 40px; }
                .tab-item { display: flex; align-items: center; gap: 8px; padding: 10px 16px; font-size: 13px; color: #94a3b8; cursor: pointer; border-right: 1px solid #1e293b; max-width: 200px; justify-content: space-between; transition: 0.1s; border-bottom: 2px solid transparent; }
                .tab-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .tab-item.preview .tab-name { font-style: italic; color: #64748b; }
                .tab-item.dirty::after { content: '●'; font-size: 10px; color: var(--text-main); margin-left: 5px; }
                .tab-item:hover { background: #0f172a; }
                .tab-item.active { background: #0f172a; color: #f8fafc; border-bottom: 2px solid var(--accent); border-top: none; }
                .tab-close { opacity: 0; padding: 2px; border-radius: 4px; }
                .tab-item:hover .tab-close { opacity: 1; }
                .tab-close:hover { background: rgba(255,255,255,0.1); color: #ef4444; }

                .content-viewer { flex: 1; overflow: hidden; position: relative; display: flex; flex-direction: column; }
                
                /* Buttons */
                .btn-primary {
                    background: var(--accent);
                    color: white;
                    border: none;
                    padding: 8px 16px;
                    border-radius: 8px;
                    font-weight: 600;
                    font-size: 14px;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 10px;
                    transition: all 0.2s;
                    line-height: normal;
                }
                .btn-primary:hover { background: var(--accent-hover); transform: translateY(-1px); }
                .btn-primary:active { transform: translateY(0); }
                .btn-primary svg { width: 18px !important; height: 18px !important; flex-shrink: 0; }

                .error-toast { position: absolute; top: 20px; right: 20px; background: #1e293b; color: #ef4444; border: 1px solid #ef4444; padding: 12px; border-radius: 8px; display: flex; align-items: center; gap: 10px; cursor: pointer; z-index: 100; }
                .empty-state { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--text-muted); gap: 16px; }
                .empty-state h3 { color: white; margin: 0; }
                .empty-state p { margin: 0; color: #64748b; font-size: 14px; line-height: 1.6; }
                .empty-state > svg { width: 64px; height: 64px; opacity: 0.4; }
                
                .checksum-verified { 
                    display: flex; align-items: center; gap: 6px; 
                    background: rgba(34, 197, 94, 0.1); color: #22c55e;
                    padding: 4px 12px; border-radius: 20px; font-size: 11px; font-weight: 600;
                    margin-top: 4px; border: 1px solid rgba(34, 197, 94, 0.2);
                }

                .advanced-options { margin-top: 16px; text-align: left; }
                .btn-text-only { 
                    background: transparent; border: none; color: var(--accent); 
                    font-size: 13px; font-weight: 600; cursor: pointer; padding: 4px 0; 
                    margin-bottom: 8px; display: flex; align-items: center; gap: 6px;
                    transition: all 0.2s;
                    opacity: 0.8;
                }
                .btn-text-only:hover { opacity: 1; color: var(--text-main); }
                
                .advanced-panel { 
                    background: rgba(0, 0, 0, 0.3); 
                    border-radius: 16px; 
                    padding: 20px; 
                    border: 1px solid var(--border); 
                    margin-bottom: 24px;
                    box-shadow: inset 0 2px 4px rgba(0,0,0,0.2);
                }
                .whitelist-section { margin-top: 0; }
                .input-label { display: block; font-size: 13px; font-weight: 700; color: var(--text-main); margin-bottom: 6px; }
                .input-hint { font-size: 11px; color: var(--text-muted); margin-bottom: 12px; line-height: 1.4; }
                .whitelist-input { 
                    width: 100%; background: rgba(15, 23, 42, 0.5); border: 1px solid var(--border); 
                    border-radius: 12px; color: #cbd5e1; font-family: 'JetBrains Mono', 'Fira Code', monospace; 
                    font-size: 11px; padding: 12px; outline: none; resize: vertical; box-sizing: border-box;
                    transition: all 0.2s;
                    min-height: 80px;
                }
                .whitelist-input:focus { border-color: var(--accent); background: rgba(15, 23, 42, 0.8); color: white; box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.1); }
                .checksum-display {
                    font-family: monospace; font-size: 10px; color: #64748b; 
                    background: rgba(0,0,0,0.2); padding: 4px 8px; border-radius: 4px;
                    max-width: 400px; word-break: break-all; margin-top: 4px;
                    text-align: center;
                }

                .folder-icon { color: #3b82f6; }

                .bookmark-selector {
                    background: var(--bg-card); border: 1px solid var(--border); border-radius: 8px;
                    margin-bottom: 12px; max-height: 150px; overflow-y: auto;
                    box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.5);
                }
                .bookmark-item {
                    padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.05); cursor: pointer;
                    display: flex; justify-content: space-between; align-items: center; transition: background 0.15s;
                }
                .bookmark-item:hover { background: rgba(59, 130, 246, 0.1); }
                .bookmark-item:last-child { border-bottom: none; }
                .b-label { font-size: 12px; font-weight: 600; color: white; }
                .b-key { font-size: 10px; font-family: monospace; color: var(--text-muted); opacity: 0.7; }
            `}</style>
        </div >
    );
};

export default App;
