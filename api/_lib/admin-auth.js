const { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } = require('node:crypto');
const { parseCookies, supabaseRest } = require('./supabase');

const ADMIN_APPROVER_EMAIL = 'ximeditor@outlook.com';
const SESSION_COOKIE = 'gpaway_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 8;
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || !/^[a-f0-9]{128}$/i.test(parts[2])) return false;
  const [, salt, hex] = parts;
  const derived = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

function hmacSetupCode(code) {
  const secret = process.env.GPAWAY_ADMIN_SESSION_SECRET || process.env.GPAWAY_SUSPENDED_CODE_SECRET;
  if (!secret) throw new Error('Missing admin secret');
  return createHmac('sha256', secret).update(`admin-setup:${ADMIN_APPROVER_EMAIL}:${code}`).digest('hex');
}

function generateNumericCode() {
  return String(randomInt(1000000)).padStart(6, '0');
}

function setAdminSessionCookie(response, token) {
  const cookie = `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}`;
  response.setHeader('Set-Cookie', cookie);
}

function clearAdminSessionCookie(response) {
  response.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
}

async function createAdminSession(env, admin) {
  const rawToken = randomBytes(32).toString('base64url');
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  const res = await supabaseRest(env, '/rest/v1/gpaway_admin_sessions', {
    method: 'POST',
    body: {
      token_hash: tokenHash,
      admin_id: admin.id,
      username: admin.username,
      expires_at: expiresAt
    }
  });
  if (!res.ok) throw new Error('Failed to create admin session');
  return rawToken;
}

async function getAdminSession(env, request) {
  const cookies = parseCookies(request.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken || rawToken.length < 20) return null;
  const tokenHash = sha256Hex(rawToken);
  const res = await supabaseRest(
    env,
    `/rest/v1/gpaway_admin_sessions?token_hash=eq.${encodeURIComponent(tokenHash)}&limit=1`
  );
  if (!res.ok) return null;
  const rows = await res.json();
  const session = rows?.[0];
  if (!session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await supabaseRest(env, `/rest/v1/gpaway_admin_sessions?token_hash=eq.${encodeURIComponent(tokenHash)}`, {
      method: 'DELETE'
    }).catch(() => {});
    return null;
  }
  return { ...session, tokenHash };
}

async function checkBruteForce(env, key) {
  const res = await supabaseRest(
    env,
    `/rest/v1/gpaway_admin_login_attempts?key=eq.${encodeURIComponent(key)}&limit=1`
  );
  if (!res.ok) return { blocked: false };
  const rows = await res.json();
  const row = rows?.[0];
  if (!row) return { blocked: false };
  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    const minutes = Math.ceil((new Date(row.locked_until).getTime() - Date.now()) / 60000);
    return { blocked: true, minutes };
  }
  return { blocked: false, row };
}

async function recordFailedLogin(env, key, existingRow) {
  const now = Date.now();
  const withinWindow = existingRow && (now - new Date(existingRow.window_start).getTime()) < LOCKOUT_MS;
  const attempts = withinWindow ? (existingRow.attempts || 0) + 1 : 1;
  const windowStart = withinWindow ? existingRow.window_start : new Date(now).toISOString();
  const lockedUntil = attempts >= MAX_LOGIN_ATTEMPTS ? new Date(now + LOCKOUT_MS).toISOString() : null;
  await supabaseRest(env, '/rest/v1/gpaway_admin_login_attempts', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: { key, attempts, window_start: windowStart, locked_until: lockedUntil }
  }).catch(() => {});
  return { attempts, lockedUntil };
}

async function clearFailedLogin(env, key) {
  await supabaseRest(env, `/rest/v1/gpaway_admin_login_attempts?key=eq.${encodeURIComponent(key)}`, {
    method: 'DELETE'
  }).catch(() => {});
}

module.exports = {
  ADMIN_APPROVER_EMAIL,
  hashPassword,
  verifyPassword,
  hmacSetupCode,
  generateNumericCode,
  setAdminSessionCookie,
  clearAdminSessionCookie,
  createAdminSession,
  getAdminSession,
  checkBruteForce,
  recordFailedLogin,
  clearFailedLogin
};
