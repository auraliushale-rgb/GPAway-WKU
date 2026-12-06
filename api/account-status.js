const { applyCors, getAuthenticatedUser, supabaseRest, formatBeijingTime } = require('./_lib/supabase');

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
