const origin = 'https://gpaway.cn';
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store'
};
const reply = (status: number) => new Response(null, { status, headers });

async function hashCode(code: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async request => {
  if (request.headers.get('Origin') !== origin) return reply(403);
  if (request.method === 'OPTIONS') return reply(204);
  if (request.method !== 'POST') return reply(405);
  const auth = request.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return reply(401);
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const resendKey = Deno.env.get('RESEND_API_KEY');
  if (!url || !serviceKey || !resendKey) return reply(503);

  try {
    const result = await fetch(url + '/auth/v1/user', {
      headers: { apikey: serviceKey, Authorization: auth },
      signal: AbortSignal.timeout(8000)
    });
    if (!result.ok) return reply(401);
    const user = await result.json();
    if (!user.id || !user.email || !user.email_confirmed_at) return reply(403);

    const { action, code: submittedCode } = await request.json();
    const rpc = (name: string, body: object) => fetch(url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000)
    });
    const sendEmail = (subject: string, text: string) => fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + resendKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'GPAway <no-reply@gpaway.cn>', to: [user.email], subject, text }),
      signal: AbortSignal.timeout(10000)
    });
    if (action === 'confirm') {
      if (typeof submittedCode !== 'string' || !/^[A-Z]{16}$/.test(submittedCode)) return reply(400);
      const deleted = await rpc('gpaway_delete_own_account', {
        account_id: user.id, submitted_hash: await hashCode(submittedCode)
      });
      if (!deleted.ok) {
        const error = await deleted.json().catch(() => null);
        return reply(error?.code === '42501' ? 403 : 502);
      }

      // Keep the recipient in memory only, after the deletion transaction commits.
      const googleLinked = user.identities?.some((identity: { provider: string }) => identity.provider === 'google');
      const message = '你的 GPAway 账号及其云端学业数据已删除。你之后可以重新创建账号。' +
        (googleLinked ? '\n你可以在 Google 账号的第三方连接中移除 GPAway：https://myaccount.google.com/connections' : '') +
        '\n\nGPAway 团队';
      const notification = await sendEmail('GPAway 账号已删除', message).catch(() => null);
      return Response.json({ notificationSent: notification?.ok === true }, { headers });
    }
    if (action !== 'send') return reply(400);

    // Discard out-of-range bytes to sample all 26 letters uniformly.
    let code = '';
    while (code.length < 16) {
      for (const byte of crypto.getRandomValues(new Uint8Array(24))) {
        if (byte < 234) code += String.fromCharCode(65 + byte % 26);
        if (code.length === 16) break;
      }
    }
    const reserved = await rpc('gpaway_issue_deletion_code', {
      account_id: user.id, account_email: user.email, code_hash: await hashCode(code)
    });
    if (!reserved.ok) return reply(502);
    if (!await reserved.json()) return reply(429);

    const email = await sendEmail('GPAway 账号注销验证码',
      '你的账号注销验证码为：' + code + '\n验证码 5 分钟内有效。\n\nGPAway 团队');
    return reply(email.ok ? 204 : 502);
  } catch {
    return reply(502);
  }
});
