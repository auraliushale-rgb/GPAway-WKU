const { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } = require('node:crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotpSecret() {
  return base32Encode(randomBytes(20));
}

function getEncryptionKey() {
  const raw =
    process.env.GPAWAY_ADMIN_SESSION_SECRET ||
    process.env.GPAWAY_SUSPENDED_CODE_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';
  if (!raw) throw new Error('Missing encryption secret');
  return createHash('sha256').update('gpaway-totp-v1:' + raw).digest();
}

function encryptTotpSecret(plainBase32) {
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plainBase32), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc1$${iv.toString('base64url')}$${tag.toString('base64url')}$${enc.toString('base64url')}`;
}

function decryptTotpSecret(stored) {
  if (typeof stored !== 'string' || !stored.startsWith('enc1$')) return null;
  const parts = stored.split('$');
  if (parts.length !== 4) return null;
  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const enc = Buffer.from(parts[3], 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function computeHotp(secretBuf, counter) {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', secretBuf).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

function verifyTotpCode(secretBase32, rawCode, lastStep = null, window = 1) {
  const cleanCode = String(rawCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return { valid: false };
  const secretBuf = base32Decode(secretBase32);
  if (!secretBuf.length) return { valid: false };

  const currentStep = Math.floor(Date.now() / 30_000);
  const codeBuf = Buffer.from(cleanCode, 'utf8');
  const minAllowedStep = lastStep !== null && lastStep !== undefined ? Number(lastStep) : -1;

  for (let delta = -window; delta <= window; delta++) {
    const step = currentStep + delta;
    if (step < 0 || step <= minAllowedStep) continue;
    const expected = computeHotp(secretBuf, step);
    const expBuf = Buffer.from(expected, 'utf8');
    if (codeBuf.length === expBuf.length && timingSafeEqual(codeBuf, expBuf)) {
      return { valid: true, step };
    }
  }
  return { valid: false };
}

function buildOtpAuthUri({ issuer = 'GPAway Admin', account, secret }) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account || 'Admin')}`;
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

module.exports = {
  generateTotpSecret,
  encryptTotpSecret,
  decryptTotpSecret,
  verifyTotpCode,
  buildOtpAuthUri
};
