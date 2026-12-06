const { applyCors, getAuthenticatedUser, supabaseRest, formatBeijingTime } = require('./_lib/supabase');
const { sendAutomatedEmail } = require('./_lib/email');

module.exports = async function appealHandler(request, response) {
  applyCors(request, response, 'GET, POST, OPTIONS');
  if (request.method === 'OPTIONS') return response.status(204).end();
  if (!['GET', 'POST'].includes(request.method)) {
    response.setHeader('Allow', 'GET, POST, OPTIONS');
    return response.status(405).end();
  }

  const authResult = await getAuthenticatedUser(request);
  if (authResult.error) return response.status(authResult.status).json({ error: authResult.error });
  const { user, env } = authResult;

  try {
    const suspRes = await supabaseRest(
      env,
      `/rest/v1/gpaway_account_suspensions?user_id=eq.${encodeURIComponent(user.id)}&released_at=is.null&order=suspended_at.desc&limit=1`
    );
    if (!suspRes.ok) throw new Error('Suspension lookup failed');
    const suspensions = await suspRes.json();
    const activeSuspension = suspensions?.[0] || null;

    const appealsRes = await supabaseRest(
      env,
      `/rest/v1/gpaway_appeals?user_id=eq.${encodeURIComponent(user.id)}&order=created_at.desc&limit=10`
    );
    const appeals = appealsRes.ok ? await appealsRes.json() : [];

    if (request.method === 'GET') {
      return response.json({
        user: { id: user.id, email: user.email },
        suspension: activeSuspension
          ? {
              id: activeSuspension.id,
              reason: activeSuspension.reason,
              suspendedAt: activeSuspension.suspended_at,
              suspendedAtFormatted: formatBeijingTime(activeSuspension.suspended_at)
            }
          : null,
        appeals
      });
    }

    if (!activeSuspension) {
      return response.status(409).json({ error: '当前账号未处于暂停状态，无需提交申诉。' });
    }

    const existingPending = appeals.find(
      item => item.suspension_id === activeSuspension.id && item.status === 'pending'
    );
    if (existingPending) {
      return response.status(409).json({
        error: '您已提交过申诉，正在人工审核中，请勿重复提交。',
        appeal: existingPending
      });
    }

    const rawReason = request.body?.reason;
    const reason = typeof rawReason === 'string' ? rawReason.trim() : '';
    if (reason.length < 10 || reason.length > 4000) {
      return response.status(400).json({ error: '请详细说明申诉原因（10 至 4000 字）。' });
    }

    const insertRes = await supabaseRest(env, '/rest/v1/gpaway_appeals', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: {
        suspension_id: activeSuspension.id,
        user_id: user.id,
        email: user.email,
        suspension_reason: activeSuspension.reason,
        suspended_at: activeSuspension.suspended_at,
        appeal_reason: reason,
        status: 'pending',
        handled_status: 'unprocessed'
      }
    });

    if (insertRes.status === 409) {
      return response.status(409).json({ error: '您已提交过申诉，正在人工审核中，请勿重复提交。' });
    }
    if (!insertRes.ok) throw new Error('Appeal insert failed');
    const createdRows = await insertRes.json();
    const appeal = createdRows?.[0];

    if (appeal) {
      await sendAutomatedEmail(env, {
        eventKey: `appeal_submitted:${appeal.id}`,
        eventType: 'appeal_submitted',
        to: user.email,
        variables: {
          email: user.email,
          appeal_id: appeal.id,
          submitted_at: formatBeijingTime(appeal.created_at),
          suspended_at: formatBeijingTime(activeSuspension.suspended_at),
          appeal_url: 'https://gpaway.cn/account/appeal'
        }
      }).catch(() => {});
    }

    return response.status(201).json({ ok: true, appeal });
  } catch {
    return response.status(503).json({ error: '申诉服务暂不可用，请稍后重试。' });
  }
};
