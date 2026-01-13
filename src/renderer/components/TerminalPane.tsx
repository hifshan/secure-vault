import React, { useEffect, useRef, useState } from 'react';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import 'xterm/css/xterm.css';
import { X, ChevronUp, ChevronDown } from 'lucide-react';

interface TerminalPaneProps {
    isVisible: boolean;
    onToggle: () => void;
    cwd?: string | null;
}

export const TerminalPane: React.FC<TerminalPaneProps> = ({ isVisible, onToggle, cwd }) => {
    const terminalRef = useRef<HTMLDivElement>(null);
    const xtermRef = useRef<Terminal | null>(null);
    const fitAddonRef = useRef<FitAddon | null>(null);
    const [terminalId] = useState('term-1');

    useEffect(() => {
        if (!isVisible || !terminalRef.current) return;
        if (xtermRef.current) {
            // If already exists, just fit
            setTimeout(() => fitAddonRef.current?.fit(), 100);
            return;
        }

        const term = new Terminal({
            cursorBlink: true,
            theme: {
                background: '#020617',
                foreground: '#f8fafc',
                cursor: '#3b82f6',
                selectionBackground: 'rgba(59, 130, 246, 0.3)',
            },
            fontFamily: "'Fira Code', monospace",
            fontSize: 13,
            rows: 15,
        });

        const fitAddon = new FitAddon();
        term.loadAddon(fitAddon);

        term.open(terminalRef.current);
        fitAddon.fit();

        xtermRef.current = term;
        fitAddonRef.current = fitAddon;

        // Initialize backend terminal with CWD
        // We pass cwd only if it's defined (it might be null)
        window.electronAPI.createTerminal(terminalId, cwd || undefined).then(() => {
            term.onData(data => {
                window.electronAPI.writeTerminal(terminalId, data);
            });

            window.electronAPI.onTerminalData(terminalId, (data) => {
                term.write(data);
            });

            // Initial resize
            window.electronAPI.resizeTerminal(terminalId, term.cols, term.rows);
        });

        const handleResize = () => {
            fitAddon.fit();
            if (xtermRef.current) {
                window.electronAPI.resizeTerminal(terminalId, xtermRef.current.cols, xtermRef.current.rows);
            }
        };
        window.addEventListener('resize', handleResize);

        return () => {
            window.removeEventListener('resize', handleResize);
            // Don't dispose terminal on toggle off to keep state? 
            // For now, let's keep it simple.
        };
    }, [isVisible]);

    // Re-fit when visibility changes
    useEffect(() => {
        if (isVisible && fitAddonRef.current) {
            setTimeout(() => {
                fitAddonRef.current?.fit();
                if (xtermRef.current) {
                    window.electronAPI.resizeTerminal(terminalId, xtermRef.current.cols, xtermRef.current.rows);
                }
            }, 50);
        }
    }, [isVisible]);


    return (
        <div className="terminal-pane" style={{ display: isVisible ? 'flex' : 'none' }}>
            <div className="terminal-header">
                <span>TERMINAL</span>
                <div onClick={onToggle} style={{ cursor: 'pointer' }}><X size={14} /></div>
            </div>
            <div className="terminal-body" ref={terminalRef}></div>
            <style>{`
                .terminal-pane {
                    height: 250px;
                    background: #020617;
                    border-top: 1px solid #1e293b;
                    flex-direction: column;
                    flex-shrink: 0;
                }
                .terminal-header {
                    padding: 8px 16px;
                    background: #0f172a;
                    border-bottom: 1px solid #1e293b;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    font-size: 11px;
                    font-weight: 700;
                    color: #64748b;
                }
                .terminal-body {
                    flex: 1;
                    padding: 4px;
                    overflow: hidden;
                }
                /* Hide scrollbar in terminal customized */
                .xterm-viewport::-webkit-scrollbar { width: 8px; }
                .xterm-viewport::-webkit-scrollbar-thumb { background: #334155; border-radius: 4px; }
            `}</style>
        </div>
    );
};
