import { encrypt, decrypt } from './src/main/encryption.js';
import crypto from 'crypto';

const password = 'super-secret-password';
const originalData = Buffer.from('Halo, ini adalah pesan rahasia yang terenkripsi!');

try {
    console.log('Testing Encryption...');
    const encrypted = encrypt(originalData, password);
    console.log('Encrypted length:', encrypted.length);

    console.log('Testing Decryption...');
    const decrypted = decrypt(encrypted, password);
    console.log('Decrypted content:', decrypted.toString());

    if (originalData.equals(decrypted)) {
        console.log('✅ Success: Data recovered matches original!');
    } else {
        console.error('❌ Failure: Recovered data does not match!');
        process.exit(1);
    }

    console.log('Testing Decryption with wrong password...');
    try {
        decrypt(encrypted, 'wrong-password');
        console.error('❌ Failure: Decrypted with wrong password!');
        process.exit(1);
    } catch (e) {
        console.log('✅ Success: Caught decryption error with wrong password.');
    }

} catch (err) {
    console.error('❌ Test failed with error:', err);
    process.exit(1);
}
