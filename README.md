# Secure Vault: Technical Whitepaper
**Version 1.0.0**

---

## Abstract
In an era of pervasive cloud surveillance and data breaches, the sovereignty of personal and organizational data has never been more critical. **Secure Vault** is a local-first, zero-knowledge desktop application designed to restore control to the user. By combining military-grade authenticated encryption (AES-256-GCM) with a decentralized identity model based on SSH keys, Secure Vault provides a secure enclave for sensitive digital assets. This whitepaper details the architectural decisions, cryptographic specifications, and operational workflows that enable Secure Vault to protect data against both physical theft and unauthorized digital access while maintaining usability for complex workflows like project management.

---

## 1. Introduction

### 1.1 The Problem
Standard encryption tools often suffer from a dichotomy: they are either user-friendly but cloud-reliant (compromising privacy for convenience), or secure but usability-hostile (command-line only, complex key management). Furthermore, most tools focus on single-file encryption, making them unsuitable for securing entire workspaces or projects that require read-write access to multiple inter-linked files.

### 1.2 The Solution
Secure Vault bridges this gap by offering:
1.  **Zero-Knowledge Architecture:** No keys, passwords, or data are ever sent to a server.
2.  **Project Virtualization:** A transparent "Project Mode" that allows users to work on encrypted folders as if they were plain directories.
3.  **Collaborative Security:** A whitelist-based permission system using standard SSH Public Keys.

### 1.3 Core Philosophy
-   **Local-First:** The filesystem is the source of truth.
-   **Exclusive Access:** Files are opaque blobs outside the application.
-   **Cryptographic Agility:** Built on standard, vetted primitives (AES, Scrypt, Ed25519) rather than proprietary crypto.

---

## 2. Threat Model

### 2.1 Assumptions
-   **Trusted Endpoint:** The user's device is not currently compromised by malware (keyloggers/rootkits) at the time of encryption/decryption.
-   **Physical Security:** The device may be lost or stolen (encrypted data at rest is protected).

### 2.2 Attack Vectors & Mitigations
| Threat | Description | Mitigation |
|:---|:---|:---|
| **Data Theft (At Rest)** | Attacker gains physical access to the hard drive. | All content is encrypted with AES-256-GCM. Filenames are obfuscated. |
| **Tampering** | Attacker modifies the ciphertext to corrupt data. | AES-GCM Auth Tag + SHA-256 Internal Checksum. Decryption fails instantly on tamper detection. |
| **Unauthorized Modification** | A valid user (with password) tries to overwrite a file they don't own. | Protocol checks `authorizedKeys` in the header against the user's Identity Key. |
| **Metadata Leakage** | Determining file types/names from the disk. | Filenames are encrypted (AES-CBC), extensions are reversed. |

---

## 3. Cryptographic Specifications

Secure Vault avoids "rolling its own crypto" by strictly adhering to industry standards.

### 3.1 Primitives
*   **Symmetric Encryption:** `AES-256-GCM` (Galois/Counter Mode).
    *   *Why?* Provides confidentiality AND integrity (AEAD). Hardware accelerated on modern CPUs.
*   **Key Derivation (KDF):** `scrypt`.
    *   *Parameters:* N=16384, r=8, p=1.
    *   *Why?* Memory-hard function, resistant to ASIC/GPU brute-force attacks compared to PBKDF2/SHA-256.
*   **Identity Keys:** `Ed25519` (via SSH protocol).
    *   *Why?* High performance, small key size (32 bytes), and widely standard.
*   **Hashing:** `SHA-256`.
    *   Used for integrity checksums and filename obfuscation keys.

![Encryption Flow Diagram](docs/images/encryption_flow.png)

---

## 4. The .svault File Specification

The `.svault` format is a custom binary container designed to be self-describing yet secure.

### 4.1 Binary Structure
The file layout is sequential, ensuring that metadata required for decryption (Salt, IV) is available immediately, while integrity data (Auth Tag) verifies the payload.

| Offset | Component | Size | Description |
|:---|:---|:---|:---|
| 0x00 | **Magic Bytes** | 6 B | Ascii `SVAULT`. Identifies the file type. |
| 0x06 | **Salt** | 16 B | Random salt for Scrypt KDF. |
| 0x16 | **IV** | 12 B | Initialization Vector for AES-GCM. |
| 0x22 | **Auth Tag** | 16 B | GCM Tag for ciphertext validation. |
| 0x32 | **Ciphertext** | Variable | The encrypted payload. |

![File Structure Diagram](docs/images/file_structure.png)

### 4.2 The Encrypted Payload
Once the outer layer is decrypted using the derived key, the payload reveals the actual data structure:

1.  **Original Checksum (32 Bytes):** SHA-256 hash of the *plaintext* before encryption. This allows the system to verify that the decrypted data is bit-for-bit identical to the source.
2.  **Metadata Length (4 Bytes):** Defines the size of the following JSON block.
3.  **Authorized Keys (JSON):** A list of Public Keys (strings) that have write access.
4.  **Content:** The raw file data.

---

## 5. Identity & Access Control

Unlike traditional password-only tools, Secure Vault implements a **Two-Layer Access Control Model**:

1.  **Layer 1: Confidentiality (Password)**
    *   Access requires the Encryption Password.
    *   Anyone with the password can *read* the file.

2.  **Layer 2: Integrity/Ownership (Identity Key)**
    *   Modifying/saving changes requires a valid **Identity Key**.
    *   When a file is created, the author's Public Key is embedded in the `Authorized Keys` list.
    *   **Whitelist Logic:**
        ```typescript
        function canWrite(fileKeys: string[], userKey: string): boolean {
          if (fileKeys.isEmpty()) return true; // Legacy/Unrestricted file
          return fileKeys.includes(userKey);
        }
        ```
    *   If `canWrite` returns false, the application enforces **Read-Only Mode** within the UI.

![Access Control & Identity Matching](docs/images/access_control.png)

---

## 6. Operational Workflows

### 6.1 Project Mode (Folder Virtualization)
The "Project Mode" is the flagship feature allowing secure collaboration on complex directory structures.

**Workflow:**
1.  **Mount:** User unlocks a `.sfoldvault` (encrypted folder).
2.  **Decrypt-to-Temp:** The application creates a secure, randomized directory in `%TEMP%` (e.g., `/tmp/vault-session-a1b2`). It decrypts the structure into this ephemeral space.
3.  **Watch & Sync:** A file watcher monitors this temp directory.
    *   *Event:* User saves `main.js` in VS Code.
    *   *Action:* Watcher triggers; App encrypts `main.js`; App updates `main.js.svault` in the original encrypted folder.
4.  **Unmount:** Closing the app triggers a recursive force-delete of the temp directory (shredding), leaving only the encrypted artifacts on the disk.

![Project Mode Workflow](docs/images/project_mode.png)

### 6.2 Filename Obfuscation Algorithm
To permit directory browsing without leaking content information, filenames are encrypted separately.

`EncryptedName = AES-CBC(SHA256(Password), filename)`

File extensions are reversed (e.g., `invoice.pdf` becomes `[hash].fdp.svault`). This allows the system to:
1.  Hide the true type of file (image vs document).
2.  Restore the correct extension upon decryption without storing it in the payload context.

---

## 7. Technology Stack

Secure Vault leverages a modern, cross-platform stack designed for security, performance, and developer experience.

### 7.1 Architecture Layers
The application is structured into three distinct layers, ensuring separation of concerns between the user interface, the secure processing core, and the underlying operating system.

![Technology Stack Architecture](docs/images/tech_stack.png)

### 7.2 Core Components

#### **Frontend (Renderer Process)**
*   **React + Vite:** Provides a high-performance, reactive user interface with rapid development cycles.
*   **Monaco Editor:** The industry-standard code editing experience (powering VS Code) embedded directly into the vault.
*   **xterm.js:** Enables a fully functional terminal interface for executing commands within the secure context.
*   **TypeScript:** Ensures type safety across the entire codebase, reducing runtime errors.

#### **Backend (Main Process & Node.js)**
*   **Electron:** Orchestrates the secure application window and bridges the gap between web technologies and native system access.
*   **Node.js Crypto Module:** Accesses OpenSSL primitives directly for high-speed encryption/decryption (AES-256-GCM, Scrypt).
*   **node-pty:** Manages pseudo-terminal processes, allowing interactive shell sessions.
*   **Chokidar:** Robust file watching to detect and sync changes in Project Mode instantly.

#### **System Level**
*   **SSH Integration:** Native integration with `~/.ssh` for identity management without reinventing key storage.
*   **File System:** Direct interaction with the OS file system for atomic writes and secure deletion.

---

## 8. Security Analysis & Limitations

### 8.1 Memory Safety
Sensitive data (decrypted content) exists in RAM during usage.
*   **Risk:** Memory dump attacks.
*   **Mitigation:** The application minimizes the lifespan of keys in memory. However, strict memory-wiping is limited by the JavaScript garbage collector. For high-threat environments, users should ensure their OS swapfile is encrypted.

### 8.2 Temporary Files
Project Mode relies on ephemeral files.
*   **Risk:** Data recovery from disk after unmount.
*   **Mitigation:** The application attempts to `rm -rf` the session directory.
*   **Recommendation:** Users handling classified data should run the application on a RAM-disk or an encrypted volume (BitLocker/FileVault) to ensure deleted temp files are unrecoverable.

---

## 9. Conclusion
Secure Vault represents a paradigm shift in personal data security. By treating encryption not just as a static locker but as a dynamic workspace, it enables secure productivity without reliance on third-party trust. The combination of established cryptographic standards with a novel project-based workflow makes it a robust solution for developers, journalists, and privacy-conscious individuals.

---
*Copyright © 2026 Secure Vault Open Source Project.*
