import React, { useState, useEffect, useRef } from 'react';
import { Search, File, Folder } from 'lucide-react';

interface QuickOpenItem {
    name: string;
    path: string;
    displayPath?: string;
    isDirectory: boolean;
}

interface QuickOpenModalProps {
    items: QuickOpenItem[];
    onSelect: (item: QuickOpenItem) => void;
    onClose: () => void;
}

export const QuickOpenModal: React.FC<QuickOpenModalProps> = ({ items, onSelect, onClose }) => {
    const [query, setQuery] = useState('');
    const [selectedIndex, setSelectedIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const modalRef = useRef<HTMLDivElement>(null);

    const filteredItems = items
        .filter(item => !item.isDirectory)
        .filter(item =>
            item.name.toLowerCase().includes(query.toLowerCase()) ||
            (item.displayPath || item.path).toLowerCase().includes(query.toLowerCase())
        )
        .slice(0, 10);

    useEffect(() => {
        inputRef.current?.focus();

        const handleClickOutside = (e: MouseEvent) => {
            if (modalRef.current && !modalRef.current.contains(e.target as Node)) {
                onClose();
            }
        };

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex(prev => (prev + 1) % (filteredItems.length || 1));
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex(prev => (prev - 1 + (filteredItems.length || 1)) % (filteredItems.length || 1));
            }
            if (e.key === 'Enter') {
                if (filteredItems[selectedIndex]) {
                    onSelect(filteredItems[selectedIndex]);
                }
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [filteredItems, selectedIndex, onClose, onSelect]);

    return (
        <div className="quick-open-overlay">
            <div className="quick-open-modal" ref={modalRef}>
                <div className="search-box">
                    <Search size={18} className="search-icon" />
                    <input
                        ref={inputRef}
                        type="text"
                        placeholder="Cari file..."
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setSelectedIndex(0);
                        }}
                    />
                </div>
                <div className="results-list">
                    {filteredItems.length === 0 ? (
                        <div className="no-results">Tidak ada file ditemukan</div>
                    ) : (
                        filteredItems.map((item, index) => (
                            <div
                                key={item.path}
                                className={`result-item ${index === selectedIndex ? 'selected' : ''}`}
                                onClick={() => onSelect(item)}
                            >
                                <File size={16} className="file-icon" />
                                <div className="file-info">
                                    <span className="file-name">{item.name}</span>
                                    <span className="file-path">{item.displayPath || item.path}</span>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
            <style>{`
                .quick-open-overlay {
                    position: fixed; top: 0; left: 0; right: 0; bottom: 0;
                    background: rgba(0,0,0,0.5);
                    display: flex; justify-content: center; align-items: flex-start;
                    padding-top: 80px; z-index: 9999;
                    backdrop-filter: blur(4px);
                }
                .quick-open-modal {
                    width: 600px;
                    background: #1e293b;
                    border: 1px solid #334155;
                    border-radius: 12px;
                    box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5);
                    overflow: hidden;
                    animation: slideDown 0.2s ease-out;
                    text-align: left !important;
                }
                @keyframes slideDown {
                    from { transform: translateY(-20px); opacity: 0; }
                    to { transform: translateY(0); opacity: 1; }
                }
                .search-box {
                    display: flex; align-items: center; padding: 12px 16px;
                    border-bottom: 1px solid #334155; gap: 12px;
                    justify-content: flex-start !important;
                }
                .search-icon { color: #94a3b8; }
                .search-box input {
                    flex: 1; background: transparent; border: none; outline: none;
                    color: white; font-size: 16px; text-align: left;
                }
                .results-list { max-height: 400px; overflow-y: auto; display: block; }
                .result-item {
                    display: flex; align-items: center; padding: 10px 16px;
                    gap: 14px; cursor: pointer; transition: all 0.2s;
                    justify-content: flex-start !important;
                    width: 100%; box-sizing: border-box;
                }
                .result-item.selected { background: #334155; }
                .result-item:hover { background: #334155; }
                .file-icon { color: #94a3b8; flex-shrink: 0; }
                .file-info { display: flex; flex-direction: column; overflow: hidden; align-items: flex-start !important; text-align: left !important; }
                .file-name { color: #e2e8f0; font-size: 14px; font-weight: 500; display: block; width: 100%; text-align: left; }
                .file-path { color: #64748b; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; width: 100%; text-align: left; }
                .no-results { padding: 20px; text-align: center; color: #64748b; font-size: 14px; }
            `}</style>
        </div>
    );
};
