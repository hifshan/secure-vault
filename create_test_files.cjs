const crypto = require('crypto');
const fs = require('fs');

const ALGORITHM = 'aes-256-gcm';
const MAGIC_BYTES = Buffer.from('SVAULT');
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;
const HASH_LENGTH = 32;

function encrypt(data, password, authorizedKeys = []) {
    const salt = crypto.randomBytes(SALT_LENGTH);
    const iv = crypto.randomBytes(IV_LENGTH);
    const key = crypto.scryptSync(password, salt, KEY_LENGTH);
    const checksum = crypto.createHash('sha256').update(data).digest();
    const keysJson = Buffer.from(JSON.stringify(authorizedKeys));
    const keysLen = Buffer.alloc(4);
    keysLen.writeUInt32BE(keysJson.length);
    const payload = Buffer.concat([checksum, keysLen, keysJson, data]);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return Buffer.concat([MAGIC_BYTES, salt, iv, authTag, encrypted]);
}

const os = require('os');
const path = require('path');

function getLocalUserKey() {
    try {
        const keyPath = path.join(os.homedir(), '.ssh', 'vault_app_key.pub');
        if (fs.existsSync(keyPath)) {
            return fs.readFileSync(keyPath, 'utf8').trim();
        }
    } catch (e) { }
    return 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDummyKeyForTestingOnlyDoNotUseInProduction0000 dummy@example.com';
}

const userKey = getLocalUserKey();
const fakeKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICodeFakeKey1234567890 dummy@test.local';
const password = 'test';

const content = Buffer.from('Halo! Ini adalah file rahasia yang terproteksi identitas.');

// 1. File dengan permission laptop ini
const authFile = encrypt(content, password, [userKey]);
fs.writeFileSync('/Users/automata/Desktop/VaultApp/file_authorized.svault', authFile);

// 2. File TANPA permission laptop ini (Isi kunci orang lain)
const unauthFile = encrypt(content, password, [fakeKey]);
fs.writeFileSync('/Users/automata/Desktop/VaultApp/file_unauthorized.svault', unauthFile);

console.log('Test files created:');
console.log('- file_authorized.svault (Dapat Anda edit & simpan)');
console.log('- file_unauthorized.svault (Dapat Anda buka, tapi GAGAL saat simpan)');
