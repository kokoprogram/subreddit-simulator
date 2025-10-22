import crypto from 'crypto';

const algorithm = 'aes-256-gcm';

export function createCipherKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret).digest();
}

export function encrypt(text: string, secret: string): { iv: string; content: string; authTag: string } {
  const iv = crypto.randomBytes(12);
  const key = createCipherKey(secret);
  const cipher = crypto.createCipheriv(algorithm, key, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    iv: iv.toString('base64'),
    content: encrypted.toString('base64'),
    authTag: authTag.toString('base64')
  };
}

export function decrypt(payload: { iv: string; content: string; authTag: string }, secret: string): string {
  const key = createCipherKey(secret);
  const decipher = crypto.createDecipheriv(algorithm, key, Buffer.from(payload.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.content, 'base64')),
    decipher.final()
  ]);
  return decrypted.toString('utf8');
}
