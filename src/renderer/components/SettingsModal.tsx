import React, { useEffect, useState } from 'react';
import { X, Key, Copy, RefreshCw, ShieldCheck, Check, BookMarked, Trash2, Plus, Settings as SettingsIcon, Globe } from 'lucide-react';
import { translations, Language } from '../i18n';

interface SettingsModalProps {
    onClose: () => void;
    language: Language;
    setLanguage: (lang: Language) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ onClose, language, setLanguage }) => {
    const [activeTab, setActiveTab] = useState<'general' | 'identity' | 'bookmarks'>('general');
    const t = translations[language];

    // Identity State
    const [identity, setIdentity] = useState<{ path: string, key: string } | null>(null);
    const [loadingIdentity, setLoadingIdentity] = useState(false);
    const [generating, setGenerating] = useState(false);
    const [copied, setCopied] = useState(false);

    // Bookmarks State
    const [bookmarks, setBookmarks] = useState<{ id: string, label: string, key: string }[]>([]);
    const [loadingBookmarks, setLoadingBookmarks] = useState(false);
    const [newLabel, setNewLabel] = useState('');
    const [newKey, setNewKey] = useState('');
    const [addingBookmark, setAddingBookmark] = useState(false);

    // Initial Load
    useEffect(() => {
        loadIdentity();
        loadBookmarks();

        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [onClose]);

    // Identity Functions
    const loadIdentity = async () => {
        setLoadingIdentity(true);
        try {
            const result = await window.electronAPI.getIdentityKey();
            if (result) setIdentity(result);
        } catch (error) { console.error('Failed to load identity:', error); }
        finally { setLoadingIdentity(false); }
    };

    const handleGenerate = async () => {
        setGenerating(true);
        try {
            const success = await window.electronAPI.generateIdentityKey();
            if (success) await loadIdentity();
        } catch (error) { console.error('Failed to generate:', error); }
        finally { setGenerating(false); }
    };

    const copyToClipboard = () => {
        if (identity) {
            navigator.clipboard.writeText(identity.key);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    };

    // Bookmarks Functions
    const loadBookmarks = async () => {
        setLoadingBookmarks(true);
        try {
            const result = await window.electronAPI.getBookmarks();
            setBookmarks(result || []);
        } catch (e) { console.error(e); }
        finally { setLoadingBookmarks(false); }
    };

    const handleAddBookmark = async () => {
        if (!newLabel || !newKey) return;
        setAddingBookmark(true);
        try {
            const success = await window.electronAPI.addBookmark({ label: newLabel, key: newKey });
            if (success) {
                setNewLabel('');
                setNewKey('');
                loadBookmarks();
            }
        } catch (e) { console.error(e); }
        finally { setAddingBookmark(false); }
    };

    const handleDeleteBookmark = async (id: string) => {
        if (confirm('Delete this bookmark?')) {
            await window.electronAPI.deleteBookmark({ id });
            loadBookmarks();
        }
    };

    return (
        <div className="settings-overlay">
            <div className="settings-window">
                <div className="sidebar">
                    <div className="sidebar-header">
                        <span>{t.settingsTitle}</span>
                    </div>
                    <div className="sidebar-nav">
                        <div
                            className={`nav-item ${activeTab === 'general' ? 'active' : ''}`}
                            onClick={() => setActiveTab('general')}
                        >
                            <SettingsIcon size={16} /> {t.general}
                        </div>
                        <div
                            className={`nav-item ${activeTab === 'identity' ? 'active' : ''}`}
                            onClick={() => setActiveTab('identity')}
                        >
                            <Key size={16} /> {t.keysPermissions}
                        </div>
                        <div
                            className={`nav-item ${activeTab === 'bookmarks' ? 'active' : ''}`}
                            onClick={() => setActiveTab('bookmarks')}
                        >
                            <BookMarked size={16} /> {t.bookmarkPermissions}
                        </div>
                    </div>
                    <div className="sidebar-footer">
                        <div className="version-info">Vault v1.0.0</div>
                    </div>
                </div>

                <div className="content-area">
                    <div className="window-header-actions">
                        <button className="btn-close" onClick={onClose}><X size={20} /></button>
                    </div>

                    {activeTab === 'general' && (
                        <div className="tab-content fade-in">
                            <div className="section-header">
                                <SettingsIcon size={24} color="var(--accent)" />
                                <h2>{t.general}</h2>
                            </div>

                            <div className="card-box">
                                <div className="card-header">
                                    <h3>{t.language}</h3>
                                </div>
                                <p className="section-desc" style={{ marginBottom: '16px' }}>{t.languageDesc}</p>
                                <div className="language-selector">
                                    <button
                                        className={`lang-btn ${language === 'en' ? 'active' : ''}`}
                                        onClick={() => setLanguage('en')}
                                    >
                                        <Globe size={16} /> English (Default)
                                    </button>
                                    <button
                                        className={`lang-btn ${language === 'id' ? 'active' : ''}`}
                                        onClick={() => setLanguage('id')}
                                    >
                                        <Globe size={16} /> Bahasa Indonesia
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'identity' && (
                        <div className="tab-content fade-in">
                            <div className="section-header">
                                <ShieldCheck size={24} color="var(--accent)" />
                                <h2>{t.identityAccess}</h2>
                            </div>
                            <p className="section-desc">
                                {t.identityDesc}
                            </p>

                            <div className="card-box">
                                <div className="card-header">
                                    <h3>{t.yourPublicKey}</h3>
                                    <span className="badge">{t.active}</span>
                                </div>

                                {loadingIdentity ? (
                                    <div className="loading-state"><RefreshCw className="spin" size={20} /> Loading...</div>
                                ) : identity ? (
                                    <>
                                        <div className="key-display">
                                            <code onClick={copyToClipboard} title="Click to copy">{identity.key}</code>
                                        </div>
                                        <div className="card-actions">
                                            <span className="path-info">{t.source}: {identity.path}</span>
                                            <button className={`btn-secondary ${copied ? 'success' : ''}`} onClick={copyToClipboard}>
                                                {copied ? <Check size={14} /> : <Copy size={14} />}
                                                {copied ? t.copied : t.copyKey}
                                            </button>
                                        </div>
                                    </>
                                ) : (
                                    <div className="empty-state">
                                        <p>{t.noKey}</p>
                                        <button className="btn-primary" onClick={handleGenerate} disabled={generating}>
                                            {generating ? <RefreshCw className="spin" size={14} /> : <Plus size={14} />} {t.generateKey}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {activeTab === 'bookmarks' && (
                        <div className="tab-content fade-in">
                            <div className="section-header">
                                <BookMarked size={24} color="var(--accent)" />
                                <h2>{t.bookmarksTitle}</h2>
                            </div>
                            <p className="section-desc">
                                {t.bookmarksDesc}
                            </p>

                            <div className="add-bookmark-form">
                                <h3>{t.addBookmark}</h3>
                                <div className="form-row">
                                    <input
                                        type="text"
                                        placeholder={t.labelPlaceholder}
                                        value={newLabel}
                                        onChange={(e) => setNewLabel(e.target.value)}
                                        className="input-text"
                                    />
                                </div>
                                <div className="form-row">
                                    <input
                                        type="text"
                                        placeholder={t.keyPlaceholder}
                                        value={newKey}
                                        onChange={(e) => setNewKey(e.target.value)}
                                        className="input-text monospace"
                                    />
                                </div>
                                <button className="btn-primary" onClick={handleAddBookmark} disabled={addingBookmark || !newLabel || !newKey}>
                                    {addingBookmark ? <RefreshCw className="spin" size={14} /> : <Plus size={14} />} {t.add}
                                </button>
                            </div>

                            <div className="bookmarks-list">
                                <h3>{t.savedPermissions} ({bookmarks.length})</h3>
                                {loadingBookmarks ? (
                                    <div className="loading-state"><RefreshCw className="spin" size={20} /> Loading...</div>
                                ) : bookmarks.length === 0 ? (
                                    <div className="empty-list">{t.noBookmarks}</div>
                                ) : (
                                    <div className="list-container">
                                        {bookmarks.map(b => (
                                            <div key={b.id} className="bookmark-row">
                                                <div className="b-info">
                                                    <span className="b-label-row">{b.label}</span>
                                                    <span className="b-key-row">{b.key.substring(0, 40)}...</span>
                                                </div>
                                                <button className="btn-icon-danger" onClick={() => handleDeleteBookmark(b.id)}>
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <style>{`
                .settings-overlay {
                    position: fixed; top: 0; left: 0; right: 0; bottom: 0;
                    background: rgba(0,0,0,0.6); backdrop-filter: blur(4px);
                    display: flex; align-items: center; justify-content: center;
                    z-index: 9999;
                }
                .settings-window {
                    width: 1000px; height: 700px; /* Widened as requested */
                    background: #0f172a;
                    border-radius: 12px;
                    border: 1px solid rgba(255,255,255,0.1);
                    box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5);
                    display: flex; overflow: hidden;
                    color: #fff; font-family: 'Inter', system-ui, sans-serif;
                }
                
                /* Sidebar */
                .sidebar {
                    width: 260px; background: #020617;
                    border-right: 1px solid rgba(255,255,255,0.05);
                    display: flex; flex-direction: column;
                }
                .sidebar-header {
                    padding: 24px; font-weight: 700; font-size: 14px; 
                    letter-spacing: 1px; color: #94a3b8; text-transform: uppercase;
                }
                .sidebar-nav { flex: 1; padding: 0 12px; }
                .nav-item {
                    padding: 12px 16px; margin-bottom: 4px; border-radius: 6px;
                    cursor: pointer; display: flex; align-items: center; gap: 10px;
                    color: #94a3b8; font-size: 13px; font-weight: 500;
                    transition: all 0.2s;
                }
                .nav-item:hover { background: rgba(255,255,255,0.03); color: #fff; }
                .nav-item.active { background: rgba(59, 130, 246, 0.1); color: var(--accent); }
                .sidebar-footer { padding: 20px; text-align: center; color: #475569; font-size: 11px; }

                /* Content */
                .content-area { flex: 1; padding: 40px; position: relative; overflow-y: auto; }
                .window-header-actions { position: absolute; top: 20px; right: 20px; }
                .btn-close { background: transparent; border: none; color: #64748b; cursor: pointer; padding: 8px; border-radius: 50%; }
                .btn-close:hover { background: rgba(255,255,255,0.1); color: #fff; }

                .section-header { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
                .section-header h2 { font-size: 24px; font-weight: 700; margin: 0; }
                .section-desc { color: #94a3b8; margin-bottom: 32px; line-height: 1.6; font-size: 14px; max-width: 500px; }

                /* Cards */
                .card-box {
                    background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05);
                    border-radius: 12px; padding: 24px; margin-bottom: 24px;
                }
                .card-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
                .card-header h3 { font-size: 14px; font-weight: 600; margin: 0; color: #fff; }
                .badge { background: rgba(34, 197, 94, 0.1); color: #22c55e; padding: 4px 8px; border-radius: 12px; font-size: 10px; font-weight: 700; }
                
                .key-display {
                    background: #020617; padding: 16px; border-radius: 8px; 
                    font-family: 'JetBrains Mono', monospace; font-size: 12px; color: #cbd5e1;
                    word-break: break-all; border: 1px solid rgba(255,255,255,0.05);
                    cursor: pointer; transition: border-color 0.2s;
                }
                .key-display:hover { border-color: var(--accent); }
                .card-actions { display: flex; justify-content: space-between; align-items: center; margin-top: 16px; }
                .path-info { font-size: 11px; color: #64748b; font-family: monospace; }
                
                .btn-secondary {
                    background: #1e293b; border: 1px solid #334155; color: #e2e8f0;
                    padding: 8px 16px; border-radius: 6px; font-size: 12px; font-weight: 500;
                    cursor: pointer; display: flex; align-items: center; gap: 6px; transition: all 0.2s;
                }
                .btn-secondary:hover { background: #334155; }

                /* Bookmarks Form */
                .add-bookmark-form { margin-bottom: 40px; padding-bottom: 30px; border-bottom: 1px solid rgba(255,255,255,0.05); }
                .add-bookmark-form h3 { font-size: 14px; font-weight: 600; margin-bottom: 16px; }
                .form-row { margin-bottom: 12px; }
                .input-text {
                    width: 100%; padding: 12px; background: rgba(0,0,0,0.3);
                    border: 1px solid rgba(255,255,255,0.1); border-radius: 8px;
                    color: #fff; font-size: 13px; outline: none; transition: border-color 0.2s;
                }
                .input-text:focus { border-color: var(--accent); }
                .input-text.monospace { font-family: 'Mono', monospace; font-size: 12px; }
                
                .bookmarks-list h3 { font-size: 14px; font-weight: 600; margin-bottom: 16px; }
                .bookmark-row {
                    display: flex; justify-content: space-between; align-items: center;
                    padding: 16px; background: rgba(255,255,255,0.02);
                    border: 1px solid rgba(255,255,255,0.03); border-radius: 8px;
                    margin-bottom: 8px; transition: background 0.2s;
                }
                .bookmark-row:hover { background: rgba(255,255,255,0.04); }
                .b-info { display: flex; flex-direction: column; gap: 4px; }
                .b-label-row { font-weight: 600; font-size: 13px; }
                .b-key-row { font-size: 11px; color: #64748b; font-family: monospace; }
                
                .btn-icon-danger {
                    background: transparent; border: none; color: #64748b;
                    padding: 8px; border-radius: 6px; cursor: pointer; transition: all 0.2s;
                }
                .btn-icon-danger:hover { background: rgba(239, 68, 68, 0.1); color: #ef4444; }
                
                .btn-primary { 
                    background: var(--accent); border: none; color: white; 
                    padding: 10px 20px; border-radius: 8px; font-size: 13px; font-weight: 600;
                    cursor: pointer; display: inline-flex; align-items: center; gap: 8px; 
                }
                .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }

                /* Language Selector */
                .language-selector { display: flex; gap: 12px; }
                .lang-btn {
                    flex: 1; padding: 16px; background: rgba(255,255,255,0.03);
                    border: 1px solid rgba(255,255,255,0.05); border-radius: 8px;
                    color: #94a3b8; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 10px;
                    font-weight: 500; transition: all 0.2s;
                }
                .lang-btn:hover { background: rgba(255,255,255,0.05); color: #fff; }
                .lang-btn.active { background: rgba(59, 130, 246, 0.1); border-color: var(--accent); color: var(--accent); }
            `}</style>
        </div>
    );
};
