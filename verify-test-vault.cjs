const crypto = require('crypto');
const fs = require('fs');

const ALGORITHM = 'aes-256-gcm';
const MAGIC_BYTES = Buffer.from('SVAULT');
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;

function decryptFunc(buffer, password) {
    const magic = buffer.subarray(0, MAGIC_BYTES.length);
    if (!magic.equals(MAGIC_BYTES)) {
        throw new Error('Not a valid Secure Vault file');
    }

    let offset = MAGIC_BYTES.length;
    const salt = buffer.subarray(offset, offset + SALT_LENGTH);
    offset += SALT_LENGTH;
    const iv = buffer.subarray(offset, offset + IV_LENGTH);
    offset += IV_LENGTH;
    const authTag = buffer.subarray(offset, offset + AUTH_TAG_LENGTH);
    offset += AUTH_TAG_LENGTH;
    const encrypted = buffer.subarray(offset);

    const key = crypto.scryptSync(password, salt, KEY_LENGTH);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

try {
    const data = fs.readFileSync('example_test.svault');
    const decrypted = decryptFunc(data, 'p');
    console.log('Decryption successful!');
    console.log('Content starts with:', decrypted.toString().substring(0, 50));
} catch (err) {
    console.error('Decryption failed:', err.message);
}
