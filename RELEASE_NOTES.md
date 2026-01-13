# Secure Vault v1.0.0 - Genesis Release 🚀

We are proud to announce the first production release of **Secure Vault**, a local-first, zero-knowledge workspace for your most sensitive digital assets. This release introduces a paradigm shift in how encrypted data is handled—moving from static storage to dynamic, editable project virtualization.

## 🌟 Key Features

### 🔐 Zero-Knowledge Security
-   **Local-First Architecture:** No cloud dependencies, no trackers, no external key servers. keys/data never leave your machine.
-   **Military-Grade Crypto:** Files are encrypted using **AES-256-GCM** (Authenticated Encryption) derived via **Scrypt**.
-   **Filename Obfuscation:** All filenames are encrypted and extensions reversed to prevent metadata leakage.

### 🛡 Identity-Based Access Control
-   **SSH Key Integration:** Uses your existing `~/.ssh/id_ed25519` keys for identity.
-   **Permission Whitelists:** Granular control over who can modify files. Unauthorized users (with the password) get Read-Only access, preventing accidental overwrites.

### 📂 Project Mode (Folder Virtualization)
-   **Seamless Workflow:** Open an entire encrypted folder (`.sfoldvault`) as a workspace.
-   **Live Sync:** Edit files in VS Code or the built-in editor; changes are automatically re-encrypted and synced back to the vault in real-time.
-   **Secure Temp Handling:** Decrypted data exists only in a secure, ephemeral RAM-disk-like session that is shredded upon exit.

### 💻 Developer Experience
-   **Integrated Editor:** Built-in **Monaco Editor** (VS Code engine) for quick edits.
-   **Terminal:** Integrated **xterm.js** terminal to run commands within the secure context.
-   **Localization:** Fully localized interface in **English** and **Bahasa Indonesia**.

## 🛠 Technical Highlights
-   **Stack:** Electron, React, TypeScript, Node.js Native Crypto.
-   **Format:** `.svault` custom binary container with header integrity checks.
-   **Performance:** Node-pty and Chokidar for responsive filesystem events.

## 📦 Installation
Clone the repository and build from source:

```bash
git clone https://github.com/hifshan/secure-vault.git
cd secure-vault
npm install
npm run build
```

---
*Created with ❤️ for privacy and sovereignty.*
