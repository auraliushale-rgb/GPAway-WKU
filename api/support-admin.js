const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = async function supportAdmin(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  const { GPAWAY_SUPABASE_URL: url, GPAWAY_SUPABASE_SERVICE_ROLE_KEY: key,
    GPAWAY_SUPABASE_PUBLISHABLE_KEY: publicKey, GPAWAY_RESEND_API_KEY: mailKey,
    GPAWAY_SUPPORT_ADMIN_USER_ID: adminId } = process.env;

  if (!['GET', 'POST'].includes(request.method)) {
    response.setHeader('Allow', 'GET, POST');
    return response.status(405).end();
  }
  if (!url || !key || !publicKey || !mailKey || !uuid.test(adminId || '')) {
    return response.status(503).json({ error: '客服管理暂未开放。' });
  }

  const authorization = request.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) {
    return response.status(401).json({ error: '请先登录管理员帐号。' });
  }
  try {
    const auth = await fetch(new URL('/auth/v1/user', url), {
      headers: { apikey: publicKey, Authorization: authorization },
      signal: AbortSignal.timeout(8000)
    });
    if (!auth.ok) return response.status(401).json({ error: '登录会话已失效，请重新登录。' });
    const user = await auth.json();
    if (user.id !== adminId || !user.email_confirmed_at) {
      return response.status(403).json({ error: '该帐号没有客服管理权限。' });
    }

    const approving = request.body?.action === 'approve-appeal';
    const lookup = new URL('/rest/v1/gpaway_support_requests', url);
    lookup.searchParams.set('select', 'id,email,purpose,reason,details,created_at,suspension_id');
    lookup.searchParams.set('order', 'created_at.desc');
    lookup.searchParams.set('limit', '50');

    if (request.method === 'POST') {
      const { ticket, message, sendId } = request.body || {};
      if (typeof ticket !== 'string' || !uuid.test(ticket) || (!approving && (typeof sendId !== 'string'
        || !uuid.test(sendId) || typeof message !== 'string' || !message.trim() || message.length > 6000))) {
        return response.status(400).json({ error: '请选择申请并填写回复。' });
      }
      lookup.searchParams.set('id', 'eq.' + ticket);
      lookup.searchParams.set('limit', '1');
    }
    const result = await fetch(lookup, {
      headers: { apikey: key, Authorization: 'Bearer ' + key },
      signal: AbortSignal.timeout(8000)
    });
    if (!result.ok) throw new Error('Support lookup failed');
    const tickets = await result.json();
    if (request.method === 'GET') return response.json({ tickets });
    const [ticket] = tickets;
    if (!ticket) return response.status(404).json({ error: '申请不存在。' });

    if (approving) {
      if (ticket.purpose !== 'appeal' || !uuid.test(ticket.suspension_id)) {
        return response.status(400).json({ error: '请选择一项账号暂停申诉。' });
      }
      const release = await fetch(new URL('/rest/v1/rpc/gpaway_release_suspension', url), {
        method: 'POST',
        headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ suspension_id: ticket.suspension_id, reviewed_appeal: ticket.id }),
        signal: AbortSignal.timeout(8000)
      });
      if (!release.ok) throw new Error('Appeal approval failed');
      if (await release.json() !== true) {
        return response.status(409).json({ error: '该帐号已解除暂停，或暂停记录已失效。' });
      }
      return response.json({ ok: true });
    }

    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + mailKey, 'Content-Type': 'application/json',
        'Idempotency-Key': ticket.id + '/' + request.body.sendId },
      body: JSON.stringify({
        from: 'GPAway 支持 <support@gpaway.cn>',
        reply_to: 'support@gpaway.cn',
        to: [ticket.email],
        subject: 'GPAway ' + (ticket.purpose === 'appeal' ? '申诉回复' : '数据导出申请回复') + ' [' + ticket.id + ']',
        text: request.body.message.trim() + '\n\nGPAway 团队'
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!sent.ok) throw new Error('Support reply not accepted');
    return response.json({ ok: true });
  } catch {
    return response.status(503).json({ error: '暂时无法完成操作，请稍后重试。' });
  }
};
