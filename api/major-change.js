const { createHmac, randomInt } = require('node:crypto');

module.exports = async function majorChange(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).end();
  }
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return response.status(401).json({ error: '请重新登录。' });
  const { GPAWAY_SUPABASE_URL: url, GPAWAY_SUPABASE_SERVICE_ROLE_KEY: key,
    GPAWAY_SUPABASE_PUBLISHABLE_KEY: publicKey, GPAWAY_RESEND_API_KEY: mailKey,
    GPAWAY_SUSPENDED_CODE_SECRET: secret } = process.env;
  if (!url || !key || !publicKey || !mailKey || !secret) return response.status(503).json({ error: '服务暂不可用。' });
  const { step, major, code, next, revision } = request.body || {};
  const issue = step === 'code';
  if (typeof major !== 'string' || !/^[a-z0-9_-]{1,80}$/.test(major) ||
    (!issue && (step !== 'commit' || typeof code !== 'string' || !/^\d{6}$/.test(code) ||
      next?.major !== major || (revision !== null && !Number.isSafeInteger(revision))))) {
    return response.status(400).json({ error: '请检查专业和验证码。' });
  }

  try {
    const auth = await fetch(new URL('/auth/v1/user', url), {
      headers: { apikey: publicKey, Authorization: authorization }, signal: AbortSignal.timeout(8000)
    });
    if (!auth.ok) return response.status(401).json({ error: '请重新登录。' });
    const user = await auth.json();
    if (!user.id || !user.email || !user.email_confirmed_at) {
      return response.status(403).json({ error: '请先验证帐号邮箱。' });
    }

    const token = issue ? String(randomInt(1000000)).padStart(6, '0') : code;
    const proof = createHmac('sha256', secret)
      .update(JSON.stringify(['major-change', user.id, user.email, major, token])).digest('hex');
    const params = { account_id: user.id, address: user.email, proof };
    const change = await fetch(new URL('/rest/v1/rpc/' +
      (issue ? 'gpaway_issue_major_change_code' : 'gpaway_commit_verified_major_change'), url), {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(issue ? { ...params, destination: major } :
        { ...params, next_state: next, expected_revision: revision }),
      signal: AbortSignal.timeout(8000)
    });
    if (!change.ok) throw new Error('Major change RPC failed');
    const result = await change.json();
    if (!issue) return response.json(result);
    if (result !== true) return response.status(429).json({ error: '暂时无法发送验证码，请稍后重试。' });

    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + mailKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'GPAway <no-reply@gpaway.cn>',
        to: [user.email],
        subject: '您的 GPAway 更换专业验证码',
        text: '您正在验证更换专业请求。验证码：' + token + '。验证码 5 分钟内有效，仅用于确认本次专业更换。\n\n如非您本人操作，请忽略此邮件。\n\nGPAway 团队'
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!sent.ok) throw new Error('Major change email rejected');
    return response.json({ ok: true });
  } catch {
    return response.status(503).json({ error: '更换专业服务暂不可用，请稍后重试。' });
  }
};
