const { applyCors, getAuthenticatedUser, supabaseRest, formatBeijingTime } = require('./_lib/supabase');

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

module.exports = async function accountStatus(request, response) {
  applyCors(request, response, 'GET, OPTIONS');
  if (request.method === 'OPTIONS') return response.status(204).end();
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET, OPTIONS');
    return response.status(405).end();
  }

  const authResult = await getAuthenticatedUser(request);
  if (authResult.error) return response.status(authResult.status).json({ error: authResult.error });
  const { user, env } = authResult;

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
