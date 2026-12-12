const ALLOWED_HOSTS = new Set([
  'gpaway.cn',
  'www.gpaway.cn',
  'terms.gpaway.cn',
  'suspended.gpaway.cn',
  'appeal.gpaway.cn',
  'export.gpaway.cn',
  'delete.gpaway.cn',
  'admin.gpaway.cn'
]);

function isAllowedOrigin(origin) {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' || parsed.origin !== origin || parsed.port) return false;
    if (ALLOWED_HOSTS.has(parsed.hostname)) return true;
    const deployments = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL];
    return deployments.includes(parsed.hostname);
  } catch {
    return false;
  }
}

function applyCors(request, response, methods = 'GET, POST, OPTIONS') {
  response.setHeader('Cache-Control', 'no-store');
  const origin = request.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Access-Control-Allow-Credentials', 'true');
    response.setHeader('Vary', 'Origin');
  }
  response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  response.setHeader('Access-Control-Allow-Methods', methods);
}

// Keep preflight and Allow headers in sync with the methods accepted by each route.
function methodResponseStatus(request, response, ...methods) {
  const allow = [...methods, 'OPTIONS'].join(', ');
  applyCors(request, response, allow);
  if (request.method === 'OPTIONS') return 204;
  if (methods.includes(request.method)) return null;
  response.setHeader('Allow', allow);
  return 405;
}

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function getSupabaseEnv() {
  const url = process.env.GPAWAY_SUPABASE_URL;
  const serviceKey = process.env.GPAWAY_SUPABASE_SERVICE_ROLE_KEY;
  const publicKey = process.env.GPAWAY_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !serviceKey || !publicKey) return null;
  return { url, serviceKey, publicKey };
}

async function getAuthenticatedUser(request) {
  const env = getSupabaseEnv();
  if (!env) return { error: '服务配置暂不可用。', status: 503 };
  let bearer = request.headers.authorization;
  if (!bearer?.startsWith('Bearer ')) {
    const cookies = parseCookies(request.headers.cookie);
    if (cookies.gpaway_at) bearer = 'Bearer ' + cookies.gpaway_at;
  }
  if (!bearer?.startsWith('Bearer ')) {
    return { error: '请先登录 GPAway 账号。', status: 401 };
  }
  try {
    const res = await fetch(new URL('/auth/v1/user', env.url), {
      headers: { apikey: env.publicKey, Authorization: bearer },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return { error: '登录会话已失效，请重新登录。', status: 401 };
    const user = await res.json();
    if (!user?.id || !user?.email) {
      return { error: '无法验证当前账号身份。', status: 401 };
    }
    return { user, env, bearer };
  } catch {
    return { error: '身份验证服务暂不可用，请稍后重试。', status: 503 };
  }
}

async function supabaseRest(env, path, options = {}) {
  const { method = 'GET', body, headers = {} } = options;
  const res = await fetch(new URL(path, env.url), {
    method,
    headers: {
      apikey: env.serviceKey,
      Authorization: 'Bearer ' + env.serviceKey,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers
    },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(10000)
  });
  return res;
}

function formatBeijingTime(isoString) {
  if (!isoString) return '未知时间';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(date) + ' (UTC+8)';
}

function getClientIp(request) {
  const fwd = request.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return request.headers['x-real-ip'] || request.socket?.remoteAddress || 'unknown';
}

module.exports = {
  ALLOWED_HOSTS,
  isAllowedOrigin,
  applyCors,
  methodResponseStatus,
  parseCookies,
  getSupabaseEnv,
  getAuthenticatedUser,
  supabaseRest,
  formatBeijingTime,
  getClientIp
};
