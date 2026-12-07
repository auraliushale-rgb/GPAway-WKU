const { applyCors, getAuthenticatedUser, supabaseRest, formatBeijingTime, getClientIp } = require('./_lib/supabase');

function parseSuspensionReason(rawReason) {
  const raw = String(rawReason || '');
  if (raw === 'repeat_major_change') {
    return { type: 'repeat_major_change', detail: null };
  }
  if (raw.startsWith('manual_admin:')) {
    return { type: 'manual_admin', detail: raw.slice('manual_admin:'.length).trim() || null };
  }
  if (raw === 'manual_admin') {
    return { type: 'manual_admin', detail: null };
  }
  return { type: 'manual_admin', detail: raw || null };
}

function detectProvider(user) {
  const providers = Array.isArray(user.app_metadata?.providers) ? user.app_metadata.providers : [];
  const primary = user.app_metadata?.provider || '';
  if (primary === 'google' || (providers.includes('google') && !providers.includes('email'))) return 'google';
  if (primary === 'apple') return 'apple';
  if (primary === 'azure') return 'microsoft';
  return 'email';
}

function isPrivateIp(ip) {
  const s = String(ip || '').trim();
  if (!s || s === 'unknown' || s === '::1' || s === '127.0.0.1') return true;
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fe80:|fc00:|fd00:)/i.test(s)) return true;
  return false;
}

function formatVercelGeoHeader(request) {
  const safeDecode = (v) => {
    if (!v) return '';
    try { return decodeURIComponent(String(v)).trim(); } catch { return String(v).trim(); }
  };
  const country = safeDecode(request.headers['x-vercel-ip-country']);
  const region = safeDecode(request.headers['x-vercel-ip-country-region']);
  const city = safeDecode(request.headers['x-vercel-ip-city']);
  const parts = [country, region, city].filter(Boolean);
  return parts.length ? parts.join(' · ') : '';
}

async function resolveCityLocation(ip, request) {
  if (!isPrivateIp(ip)) {
    try {
      const res = await fetch(
        `http://ip-api.com/json/${encodeURIComponent(ip)}?lang=zh-CN&fields=status,country,regionName,city`,
        { signal: AbortSignal.timeout(2200) }
      );
      if (res.ok) {
        const d = await res.json().catch(() => null);
        if (d && d.status === 'success') {
          const parts = [d.country, d.regionName, d.city].filter((p, i, arr) => p && arr.indexOf(p) === i);
          if (parts.length) return parts.join(' · ');
        }
      }
    } catch {}
  }
  return formatVercelGeoHeader(request) || null;
}

module.exports = async function accountStatus(request, response) {
  applyCors(request, response, 'GET, POST, OPTIONS');
  if (request.method === 'OPTIONS') return response.status(204).end();
  if (!['GET', 'POST'].includes(request.method)) {
    response.setHeader('Allow', 'GET, POST, OPTIONS');
    return response.status(405).end();
  }

  const authResult = await getAuthenticatedUser(request);
  if (authResult.error) return response.status(authResult.status).json({ error: authResult.error });
  const { user, env } = authResult;

  if (request.method === 'POST') {
    try {
      const requested = request.body?.eventType === 'register' ? 'register' : 'login';
      const recentRes = await supabaseRest(
        env,
        `/rest/v1/gpaway_login_logs?user_id=eq.${encodeURIComponent(user.id)}&order=created_at.desc&limit=1`
      );
      const latest = recentRes.ok ? (await recentRes.json())?.[0] : null;
      if (latest && latest.event_type === requested && Date.now() - new Date(latest.created_at).getTime() < 15_000) {
        return response.json({ ok: true, deduped: true });
      }
      const ipAddress = getClientIp(request);
      const userAgent = String(request.headers['user-agent'] || '').slice(0, 300);
      const location = await resolveCityLocation(ipAddress, request);
      await supabaseRest(env, '/rest/v1/gpaway_login_logs', {
        method: 'POST',
        body: {
          user_id: user.id,
          email: user.email,
          event_type: requested,
          provider: detectProvider(user),
          ip_address: ipAddress,
          location,
          user_agent: userAgent
        }
      });
      return response.json({ ok: true });
    } catch {
      return response.json({ ok: false });
    }
  }

  try {
    const [suspRes, appealRes] = await Promise.all([
      supabaseRest(
        env,
        `/rest/v1/gpaway_account_suspensions?user_id=eq.${encodeURIComponent(user.id)}&released_at=is.null&order=suspended_at.desc&limit=1`
      ),
      supabaseRest(
        env,
        `/rest/v1/gpaway_appeals?user_id=eq.${encodeURIComponent(user.id)}&order=created_at.desc&limit=5`
      )
    ]);

    const suspensions = suspRes.ok ? await suspRes.json() : [];
    const activeSuspension = Array.isArray(suspensions) ? suspensions[0] || null : null;
    const appeals = appealRes.ok ? await appealRes.json() : [];
    const latestAppeal = Array.isArray(appeals) ? appeals[0] || null : null;
    const googleLinked = Boolean(user.identities?.some(item => item.provider === 'google'));

    const parsed = activeSuspension ? parseSuspensionReason(activeSuspension.reason) : null;

    return response.json({
      user: {
        id: user.id,
        email: user.email,
        googleLinked,
        agreementVersion: user.user_metadata?.gpaway_agreement || null,
        privacyVersion: user.user_metadata?.gpaway_privacy_version || null
      },
      suspension: activeSuspension
        ? {
            suspended: true,
            id: activeSuspension.id,
            reason: activeSuspension.reason,
            type: parsed.type,
            detail: parsed.detail,
            suspendedAt: activeSuspension.suspended_at,
            suspendedAtFormatted: formatBeijingTime(activeSuspension.suspended_at)
          }
        : { suspended: false },
      latestAppeal
    });
  } catch {
    return response.status(503).json({ error: '无法读取账号状态，请稍后重试。' });
  }
};
