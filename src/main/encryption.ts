import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const MAGIC_BYTES = Buffer.from('SVAULT');
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;
const HASH_LENGTH = 32; // SHA-256

export interface DecryptedData {
  data: Buffer;
  checksum: string;
  authorizedKeys: string[];
}

export function encrypt(data: Buffer, password: string, authorizedKeys: string[] = []): Buffer {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = crypto.scryptSync(password, salt, KEY_LENGTH);

  // 1. Calculate SHA-256 Checksum of the original data
  const checksum = crypto.createHash('sha256').update(data).digest();

  // 2. Prepare keys metadata
  const keysJson = Buffer.from(JSON.stringify(authorizedKeys));
  const keysLen = Buffer.alloc(4);
  keysLen.writeUInt32BE(keysJson.length);

  // 3. Prepare payload: Checksum + KeysLength + KeysJson + Original Data
  const payload = Buffer.concat([checksum, keysLen, keysJson, data]);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([MAGIC_BYTES, salt, iv, authTag, encrypted]);
}

export function decrypt(buffer: Buffer, password: string): DecryptedData {
  // Validate magic bytes
  const magic = buffer.subarray(0, MAGIC_BYTES.length);
  if (!magic.equals(MAGIC_BYTES)) {
    throw new Error('Bukan file Secure Vault (.svault) yang valid.');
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

  try {
    const decryptedPayload = Buffer.concat([decipher.update(encrypted), decipher.final()]);

    let pOffset = 0;
    // 1. Extract Checksum
    const storedChecksum = decryptedPayload.subarray(pOffset, pOffset + HASH_LENGTH);
    pOffset += HASH_LENGTH;

    // 2. Extract Keys
    const keysLen = decryptedPayload.readUInt32BE(pOffset);
    pOffset += 4;
    const keysJson = decryptedPayload.subarray(pOffset, pOffset + keysLen).toString();
    pOffset += keysLen;
    const authorizedKeys = JSON.parse(keysJson);

    // 3. Extract Original Data
    const originalData = decryptedPayload.subarray(pOffset);

    // 4. Verify Integrity
    const actualChecksum = crypto.createHash('sha256').update(originalData).digest();

    if (!storedChecksum.equals(actualChecksum)) {
      throw new Error('Kritikal: Checksum tidak cocok! File mungkin telah dimodifikasi atau disusupi backdoor.');
    }

    return {
      data: originalData,
      checksum: actualChecksum.toString('hex'),
      authorizedKeys
    };
  } catch (error: any) {
    if (error.message.includes('Checksum')) throw error;
    throw new Error('Gagal mendekripsi file. Password salah atau data korup (Auth Tag failed).');
  }
}

export function obfuscateFilename(filename: string, password: string): string {
  const key = crypto.createHash('sha256').update(password).digest();
  const iv = Buffer.alloc(16, 0);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  let encrypted = cipher.update(filename, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return encrypted;
}

export function deobfuscateFilename(obfuscated: string, password: string): string {
  const key = crypto.createHash('sha256').update(password).digest();
  const iv = Buffer.alloc(16, 0);
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  let decrypted = decipher.update(obfuscated, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

export function reverseString(str: string): string {
  return str.split('').reverse().join('');
}
