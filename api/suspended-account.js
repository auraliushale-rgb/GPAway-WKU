const { createHmac, randomInt } = require('node:crypto');

const actions = new Map([['appeal', '提交申诉'], ['export', '申请导出数据'], ['delete', '删除帐号']]);
const from = 'GPAway <no-reply@gpaway.cn>';
const support = 'support@gpaway.cn';

async function sendEmail(message) {
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.GPAWAY_RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, ...message }),
    signal: AbortSignal.timeout(8000)
  });
  if (!result.ok) throw new Error('Email rejected');
}

module.exports = async function suspendedAccount(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).end();
  }
  const { GPAWAY_SUPABASE_URL: url, GPAWAY_SUPABASE_SERVICE_ROLE_KEY: key,
    GPAWAY_SUSPENDED_CODE_SECRET: secret, GPAWAY_RESEND_API_KEY: mailKey } = process.env;
  if (!url || !key || !secret || !mailKey) return response.status(503).json({ error: '服务暂未开放。' });

  const { step, purpose, email, code, reason = '', details = '', confirmed } = request.body || {};
  const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const label = actions.get(purpose);
  const issue = step === 'code';
  if (!label || address.length > 254 || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(address)
    || (!issue && (step !== 'submit' || typeof code !== 'string' || !/^[A-Z]{16}$/.test(code)
      || typeof reason !== 'string' || reason.length > 2000 || typeof details !== 'string' || details.length > 4000
      || (purpose === 'appeal' && !reason.trim()) || (purpose === 'delete' && confirmed !== true)))) {
    return response.status(400).json({ error: '请检查邮箱、验证码和表单内容。' });
  }

  const token = issue ? Array.from({ length: 16 }, () => String.fromCharCode(65 + randomInt(26))).join('') : code;
  const digest = createHmac('sha256', secret).update(JSON.stringify([address, purpose, token])).digest('hex');
  try {
    const result = await fetch(new URL('/rest/v1/rpc/gpaway_suspended_request', url), {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ address, request_purpose: purpose, code_digest: digest, issue_code: issue,
        request_reason: issue ? '' : reason.trim(), request_details: issue ? '' : details.trim() }),
      signal: AbortSignal.timeout(8000)
    });
    if (!result.ok) throw new Error('Request verification unavailable');
    const verified = await result.json();
    if (issue) {
      if (verified) {
        await sendEmail({
          to: [verified.email], subject: 'GPAway ' + label + '验证码',
          text: '您的验证码为 ' + token + '，5 分钟内有效。\n\nGPAway 团队'
        }).catch(() => console.error('Suspended account verification email failed'));
      }
      return response.json({ ok: true });
    }
    if (!verified) return response.status(400).json({ error: '验证码无效、已过期或已使用，请重新获取。' });
    if (purpose === 'delete') {
      await sendEmail({ to: [verified.email], subject: '您的 GPAway 帐号已删除',
        text: '您的 GPAway 帐号已成功删除。\n\nGPAway 团队'
      }).catch(() => console.error('Suspended account deletion confirmation email failed'));
    } else {
      await sendEmail({
        to: [support], reply_to: verified.email,
        subject: 'GPAway ' + label + ' [' + verified.ticket + ']',
        text: ['帐号邮箱：' + verified.email, '暂停记录：' + verified.reference,
          '申诉原因：' + reason.trim(), '补充信息：' + details.trim(),
          '站内回复：https://gpaway.cn/support-admin.html?ticket=' + verified.ticket].join('\n\n')
      }).catch(() => console.error('Support inbox forwarding failed'));
    }
    return response.json({ ok: true });
  } catch {
    return response.status(503).json({ error: '暂时无法处理。请稍后重新获取验证码再试。' });
  }
};
