import React from 'react';
import Editor from '@monaco-editor/react';

export const ImageViewer: React.FC<{ content: Uint8Array }> = ({ content }) => {
    const blob = new Blob([content as any]);
    const url = URL.createObjectURL(blob);

    return (
        <div className="image-viewer">
            <img src={url} alt="Vault Content" />
            <style>{`
        .image-viewer { display: flex; justify-content: center; align-items: center; height: 100%; width: 100%; background: #020617; }
        .image-viewer img { max-width: 90%; max-height: 90%; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5); border-radius: 12px; }
      `}</style>
        </div>
    );
};

export const CodeViewer: React.FC<{
    content: Uint8Array,
    filename: string,
    onChange?: (value: string) => void,
    originChecksum?: string,
    currentChecksum?: string,
    lastEdited?: string,
    readOnly?: boolean
}> = ({ content, filename, onChange, originChecksum, currentChecksum, lastEdited, readOnly }) => {
    const text = new TextDecoder().decode(content);

    const getLanguage = (fname: string) => {
        const ext = fname.split('.').pop()?.toLowerCase();
        const map: Record<string, string> = {
            'js': 'javascript',
            'ts': 'typescript',
            'tsx': 'typescript',
            'jsx': 'javascript',
            'css': 'css',
            'html': 'html',
            'json': 'json',
            'md': 'markdown',
            'py': 'python',
            'go': 'go',
            'rs': 'rust',
            'yml': 'yaml',
            'yaml': 'yaml',
            'svault': 'markdown'
        };
        return map[ext || ''] || 'plaintext';
    };

    return (
        <div className="editor-container">
            <div className="editor-main">
                <Editor
                    key={filename}
                    height="100%"
                    defaultLanguage={getLanguage(filename)}
                    value={text}
                    theme="vs-dark"
                    onChange={(value) => onChange?.(value || '')}
                    options={{
                        minimap: { enabled: true },
                        fontSize: 14,
                        fontFamily: "'Fira Code', 'Cascadia Code', monospace",
                        cursorSmoothCaretAnimation: "on",
                        padding: { top: 20 },
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        readOnly: !!readOnly
                    }}
                />
            </div>

            <div className="editor-status-bar">
                {readOnly && (
                    <div className="status-badge readonly">READ ONLY</div>
                )}
                <div className="status-item">
                    <span className="label">ORIGIN</span>
                    <span className="value truncate" title={originChecksum}>{originChecksum?.substring(0, 12)}...</span>
                </div>
                <div className="status-item">
                    <span className="label">OVERWRITTEN</span>
                    <span className="value truncate" title={currentChecksum}>{currentChecksum?.substring(0, 12)}...</span>
                </div>
                <div className="status-separator" />
                <div className="status-item">
                    <span className="label">LAST EDITED:</span>
                    <span className="value">{lastEdited || '-'}</span>
                </div>
            </div>

            <style>{`
                .editor-container { 
                    height: 100%; 
                    width: 100%; 
                    border-radius: 12px;
                    border: 1px solid #1e293b;
                    display: flex;
                    flex-direction: column;
                    background: #1e1e1e;
                    overflow: visible;
                }
                .editor-main { flex: 1; min-height: 0; padding-top: 10px; }
                
                .editor-status-bar {
                    height: 24px;
                    background: #0f172a;
                    border-top: 1px solid #1e293b;
                    display: flex;
                    align-items: center;
                    padding: 0 12px;
                    gap: 16px;
                    font-size: 10px;
                    font-family: inherit;
                }
                .status-item { display: flex; align-items: center; gap: 6px; color: #94a3b8; }
                .status-item .label { font-weight: 700; color: #64748b; }
                .status-item .value { color: #3b82f6; font-family: monospace; }
                .status-separator { flex: 1; }
                .truncate { max-width: 100px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

                .status-badge {
                    padding: 2px 6px;
                    border-radius: 4px;
                    font-weight: 800;
                    letter-spacing: 0.5px;
                    font-size: 9px;
                }
                .status-badge.readonly {
                    background: rgba(245, 158, 11, 0.1);
                    color: #f59e0b;
                    border: 1px solid rgba(245, 158, 11, 0.3);
                }
            `}</style>
        </div>
    );
};
