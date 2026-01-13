const crypto = require('crypto');
const fs = require('fs');

const ALGORITHM = 'aes-256-gcm';
const MAGIC_BYTES = Buffer.from('SVAULT');
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;

function encrypt(data, password) {
    const salt = crypto.randomBytes(SALT_LENGTH);
    const iv = crypto.randomBytes(IV_LENGTH);
    const key = crypto.scryptSync(password, salt, KEY_LENGTH);

    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return Buffer.concat([MAGIC_BYTES, salt, iv, authTag, encrypted]);
}

const htmlContent = `
<!DOCTYPE html>
<html>
<head>
    <style>
        body { font-family: sans-serif; background: #0f172a; color: white; padding: 40px; }
        .card { background: #1e293b; padding: 20px; border-radius: 12px; border: 1px solid #334155; }
        h1 { color: #3b82f6; }
    </style>
</head>
<body>
    <div class="card">
        <h1>Halo dari File Terenkripsi!</h1>
        <p>File ini dibuat secara otomatis untuk mengetes kemampuan dekripsi aplikasi <strong>Secure Vault</strong>.</p>
        <p>Jika Anda bisa membaca ini, berarti sistem enkripsi dan dekripsi berjalan dengan sempurna.</p>
        <hr/>
        <p style="color: #94a3b8; font-size: 0.8em;">Waktu pembuatan: ${new Date().toLocaleString()}</p>
    </div>
</body>
</html>
`;

const password = 'p'; // User asked for easy password or just a simple one
const encryptedData = encrypt(Buffer.from(htmlContent), password);

fs.writeFileSync('example_test.svault', encryptedData);
console.log('File example_test.svault berhasil dibuat dengan password: "p"');
